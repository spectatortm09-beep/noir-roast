from datetime import timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import re

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from menu.models import Modifier, Product, PromoBanner
from .models import Order, OrderItem, OrderStatus, OrderType
from .telegram_notifier import notify_new_order_async
from .push_service import notify_order_status_push_async


MAX_PICKUP_MINUTES = 240


def format_pickup_time_with_clock(raw_pickup_time: str, base_dt) -> str:
    """Превращает «Через 30 мин» в «к 06:22 (через 30 мин)» на основе времени заказа."""
    text = str(raw_pickup_time or "Как можно скорее").strip() or "Как можно скорее"
    if re.search(r"\b\d{1,2}:\d{2}\b", text):
        return text
    match = re.search(r"через\s+(\d+)\s*мин", text, flags=re.IGNORECASE)
    if not match:
        return text
    minutes = int(match.group(1))
    if minutes < 0 or minutes > MAX_PICKUP_MINUTES:
        raise ValidationError(
            {"pickup_time": f"Укажи время готовности не более чем через {MAX_PICKUP_MINUTES} мин."}
        )
    target_dt = timezone.localtime(base_dt) + timedelta(minutes=minutes)
    return f"к {target_dt.strftime('%H:%M')} (через {minutes} мин)"


class OrderCreationService:
    """Сервис создания заказа с полным серверным пересчётом стоимости и валидацией."""

    ALLOWED_TRANSITIONS = {
        OrderStatus.NEW: {OrderStatus.PREPARING, OrderStatus.CANCELLED},
        OrderStatus.PREPARING: {OrderStatus.READY, OrderStatus.CANCELLED, OrderStatus.NEW},
        OrderStatus.READY: {OrderStatus.COMPLETED, OrderStatus.CANCELLED, OrderStatus.PREPARING},
        OrderStatus.COMPLETED: set(),
        OrderStatus.CANCELLED: set(),
    }

    @classmethod
    def create_order(cls, validated_data: dict) -> Order:
        """Создаёт заказ в атомарной транзакции с серверным расчётом цены."""
        items_data = validated_data["items"]
        if not items_data:
            raise ValidationError({"items": "Корзина пуста — добавьте хотя бы одну позицию."})

        order_type = validated_data.get("order_type", OrderType.DINE_IN)
        table_number = str(validated_data.get("table_number", "")).strip()
        pickup_time = str(validated_data.get("pickup_time", "Как можно скорее")).strip() or "Как можно скорее"
        guest_comment = str(validated_data.get("guest_comment", "")).strip()
        promo_applied = bool(validated_data.get("promo_applied", False))

        with transaction.atomic():
            product_ids = [item["product_id"] for item in items_data]
            products_map = {
                p.id: p
                for p in Product.objects.prefetch_related("available_modifiers").filter(id__in=product_ids)
            }

            all_modifier_ids = {
                mod_id
                for item in items_data
                for mod_id in item.get("modifier_ids", [])
            }
            modifiers_map = {
                m.id: m
                for m in Modifier.objects.filter(id__in=all_modifier_ids)
            }

            prepared_items: list[dict] = []
            subtotal = Decimal("0.00")

            for idx, item in enumerate(items_data):
                product_id = item["product_id"]
                product = products_map.get(product_id)
                if product is None:
                    raise ValidationError({"items": f"Позиция #{idx + 1}: товар с ID {product_id} не найден."})
                if not product.in_stock:
                    raise ValidationError(
                        {"items": f"Позиция «{product.name}» сейчас в стоп-листе. Уберите её из корзины."}
                    )

                quantity = int(item.get("quantity", 1))
                if quantity < 1 or quantity > 99:
                    raise ValidationError({"items": f"Некорректное количество для «{product.name}»."})

                # Проверка и расчёт объёма
                volume_ml = item.get("volume_ml")
                volume_delta = Decimal("0.00")
                resolved_volume_ml = None
                if product.available_volumes:
                    volume_option = product.get_volume_option(volume_ml)
                    if volume_option is None:
                        raise ValidationError(
                            {"items": f"Выбранный объём ({volume_ml} мл) недоступен для «{product.name}»."}
                        )
                    resolved_volume_ml = int(volume_option["ml"])
                    try:
                        volume_delta = Decimal(str(volume_option.get("price_delta", 0)))
                    except InvalidOperation as exc:
                        raise ValidationError(
                            {"items": f"Некорректная цена объёма для «{product.name}»."}
                        ) from exc
                    if not volume_delta.is_finite() or volume_delta < 0:
                        volume_delta = Decimal("0.00")

                # Проверка и расчёт модификаторов
                allowed_mod_ids = set(product.available_modifiers.values_list("id", flat=True))
                seen_mods: set[int] = set()
                modifiers_snapshot: list[dict] = []
                modifiers_delta = Decimal("0.00")

                for mod_id in item.get("modifier_ids", []):
                    if mod_id in seen_mods:
                        continue
                    seen_mods.add(mod_id)
                    modifier = modifiers_map.get(mod_id)
                    if modifier is None or not modifier.is_available:
                        raise ValidationError(
                            {"items": f"Выбранный модификатор (ID {mod_id}) сейчас недоступен."}
                        )
                    if mod_id not in allowed_mod_ids:
                        raise ValidationError(
                            {"items": f"Модификатор «{modifier.name}» нельзя добавить к «{product.name}»."}
                        )
                    mod_price = max(Decimal("0.00"), modifier.price_delta)
                    modifiers_delta += mod_price
                    modifiers_snapshot.append(
                        {
                            "id": modifier.id,
                            "name": modifier.name,
                            "price_delta": float(mod_price),
                            "calories_delta": modifier.calories_delta,
                        }
                    )

                base_price = max(Decimal("0.00"), product.price)
                unit_price = max(
                    Decimal("0.00"),
                    (base_price + volume_delta + modifiers_delta).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    ),
                )
                subtotal += unit_price * quantity

                prepared_items.append(
                    {
                        "product": product,
                        "product_name": product.name,
                        "volume_ml": resolved_volume_ml,
                        "modifiers_snapshot": modifiers_snapshot,
                        "quantity": quantity,
                        "unit_price": unit_price,
                    }
                )

            active_promo = (
                PromoBanner.objects.filter(is_active=True, discount_percent__gt=0)
                .order_by("-discount_percent", "id")
                .first()
            )
            effective_promo_applied = bool(promo_applied and active_promo is not None)
            if effective_promo_applied:
                promo_discount_percent = max(0, min(100, int(active_promo.discount_percent)))
                discount_percent = Decimal(str(promo_discount_percent))
                discounted = subtotal * (Decimal("100") - discount_percent) / Decimal("100")
                total_price = max(Decimal("0"), discounted.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            else:
                promo_discount_percent = 0
                total_price = max(Decimal("0"), subtotal.quantize(Decimal("1"), rounding=ROUND_HALF_UP))

            now = timezone.now()
            resolved_pickup = (
                format_pickup_time_with_clock(pickup_time, now)
                if order_type == OrderType.TAKEAWAY
                else "К столу"
            )

            order = None
            for attempt in range(10):
                candidate_number = Order.generate_next_number()
                try:
                    with transaction.atomic():
                        order = Order.objects.create(
                            order_number=candidate_number,
                            order_type=order_type,
                            table_number=table_number if order_type == OrderType.DINE_IN else "",
                            pickup_time=resolved_pickup,
                            status=OrderStatus.NEW,
                            guest_comment=guest_comment,
                            promo_applied=effective_promo_applied,
                            promo_discount_percent=promo_discount_percent,
                            total_price=total_price,
                        )
                    break
                except IntegrityError:
                    if attempt == 9:
                        raise

            OrderItem.objects.bulk_create(
                [OrderItem(order=order, **payload) for payload in prepared_items]
            )
            transaction.on_commit(lambda oid=order.id: notify_new_order_async(oid))

        return order

    @classmethod
    def update_status(cls, order: Order, new_status: str) -> Order:
        """Проверяет и применяет смену статуса заказа."""
        if new_status not in OrderStatus.values:
            raise ValidationError({"status": f"Неизвестный статус: {new_status}."})
        if order.status == new_status:
            return order
        allowed = cls.ALLOWED_TRANSITIONS.get(order.status, set())
        if new_status not in allowed:
            raise ValidationError(
                {
                    "status": (
                        f"Нельзя перевести заказ #{order.order_number} из «{order.get_status_display()}» "
                        f"в «{OrderStatus(new_status).label}»."
                    )
                }
            )
        order.status = new_status
        update_fields = ["status"]
        now = timezone.now()
        if new_status == OrderStatus.PREPARING and order.preparing_at is None:
            order.preparing_at = now
            update_fields.append("preparing_at")
        elif new_status == OrderStatus.READY and order.ready_at is None:
            order.ready_at = now
            update_fields.append("ready_at")
        elif new_status == OrderStatus.COMPLETED and order.completed_at is None:
            order.completed_at = now
            update_fields.append("completed_at")
        order.save(update_fields=update_fields)
        if new_status in (OrderStatus.PREPARING, OrderStatus.READY):
            transaction.on_commit(lambda oid=order.id: notify_order_status_push_async(oid))
        return order
