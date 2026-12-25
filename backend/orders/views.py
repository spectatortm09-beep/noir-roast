from django.db.models import Case, IntegerField, Q, Value, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Order, OrderStatus, PushSubscription
from .push_service import get_vapid_keys
from .serializers import OrderCreateSerializer, OrderSerializer, OrderStatusUpdateSerializer
from .services import OrderCreationService


class PushPublicKeyView(APIView):
    """Отдаёт публичный VAPID-ключ для подписки браузера на Web Push."""

    def get(self, request):
        pub_key, _ = get_vapid_keys()
        return Response({"public_key": pub_key}, status=status.HTTP_200_OK)


class PushSubscribeView(APIView):
    """Сохраняет подписку на Web Push для одного или нескольких номеров заказов."""

    def post(self, request):
        endpoint = str(request.data.get("endpoint", "")).strip()
        keys = request.data.get("keys") or {}
        p256dh = str(keys.get("p256dh", "")).strip()
        auth = str(keys.get("auth", "")).strip()
        order_numbers = request.data.get("order_numbers") or []
        single_number = str(request.data.get("order_number", "")).strip()
        if single_number:
            order_numbers = [single_number, *order_numbers]

        if not endpoint or not p256dh or not auth:
            return Response(
                {"detail": "Некорректные данные push-подписки."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cleaned = []
        for raw_num in order_numbers:
            code = str(raw_num or "").strip().upper()
            if code and code not in cleaned:
                cleaned.append(code)

        if not cleaned:
            return Response(
                {"detail": "Укажи хотя бы один номер заказа."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Сохраняем подписку для каждого активного номера заказа
        for code in cleaned:
            PushSubscription.objects.update_or_create(
                order_number=code,
                endpoint=endpoint,
                defaults={"p256dh": p256dh, "auth": auth},
            )

        return Response({"ok": True, "order_numbers": cleaned}, status=status.HTTP_201_CREATED)


class CreateOrderView(APIView):
    """Создаёт новый гостевой заказ с расчётом цены на сервере."""

    def post(self, request):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = OrderCreationService.create_order(serializer.validated_data)
        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)


class OrderDetailByNumberView(APIView):
    """Возвращает актуальный статус заказа по короткому номеру (для трекера гостя)."""

    def get(self, request, order_number: str):
        order = get_object_or_404(
            Order.objects.prefetch_related("items"),
            order_number__iexact=order_number.strip(),
        )
        return Response(OrderSerializer(order).data, status=status.HTTP_200_OK)


class StaffOrderListView(APIView):
    """Список активных и сегодняшних заказов для экрана бариста."""

    def get(self, request):
        today = timezone.localdate()
        status_priority = Case(
            When(status=OrderStatus.NEW, then=Value(0)),
            When(status=OrderStatus.PREPARING, then=Value(1)),
            When(status=OrderStatus.READY, then=Value(2)),
            When(status=OrderStatus.COMPLETED, then=Value(3)),
            When(status=OrderStatus.CANCELLED, then=Value(4)),
            default=Value(5),
            output_field=IntegerField(),
        )
        orders_qs = (
            Order.objects.prefetch_related("items")
            .filter(
                Q(created_at__date=today)
                | Q(status__in=[OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.READY])
            )
            .annotate(priority=status_priority)
            .order_by("priority", "-created_at")
        )
        return Response(OrderSerializer(orders_qs, many=True).data, status=status.HTTP_200_OK)


class StaffOrderStatusUpdateView(APIView):
    """Смена статуса заказа на экране бариста."""

    def patch(self, request, pk: int):
        order = get_object_or_404(Order.objects.prefetch_related("items"), pk=pk)
        serializer = OrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated_order = OrderCreationService.update_status(order, serializer.validated_data["status"])
        return Response(OrderSerializer(updated_order).data, status=status.HTTP_200_OK)
