from django.db.models import Case, IntegerField, Q, Value, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Order, OrderStatus, PushSubscription
from .push_service import get_vapid_keys, validate_push_endpoint
from .serializers import OrderCreateSerializer, OrderSerializer, OrderStatusUpdateSerializer
from .services import OrderCreationService


class PushPublicKeyView(APIView):
    """Отдаёт публичный VAPID-ключ для подписки браузера на Web Push."""

    def get(self, request):
        pub_key, _ = get_vapid_keys()
        return Response({"public_key": pub_key}, status=status.HTTP_200_OK)


class PushSubscribeView(APIView):
    """Сохраняет подписку на Web Push для одного или нескольких номеров заказов."""

    MAX_ORDERS_PER_REQUEST = 20
    MAX_SUBSCRIPTIONS_PER_ORDER = 20

    def post(self, request):
        raw_endpoint = request.data.get("endpoint")
        if not isinstance(raw_endpoint, str):
            return Response(
                {"detail": "Некорректный endpoint push-подписки."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            endpoint = validate_push_endpoint(raw_endpoint)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        keys = request.data.get("keys")
        if not isinstance(keys, dict):
            return Response(
                {"detail": "Поле keys должно быть объектом."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        raw_p256dh = keys.get("p256dh")
        raw_auth = keys.get("auth")
        if not isinstance(raw_p256dh, str) or not isinstance(raw_auth, str):
            return Response(
                {"detail": "Ключи p256dh и auth должны быть строками."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        p256dh = raw_p256dh.strip()
        auth = raw_auth.strip()
        if not p256dh or not auth or len(p256dh) > 255 or len(auth) > 255:
            return Response(
                {"detail": "Некорректные данные push-подписки."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_order_numbers = request.data.get("order_numbers")
        if raw_order_numbers is None:
            order_numbers = []
        elif isinstance(raw_order_numbers, list):
            if len(raw_order_numbers) > self.MAX_ORDERS_PER_REQUEST:
                return Response(
                    {"detail": f"Максимум {self.MAX_ORDERS_PER_REQUEST} заказов за один запрос."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if not all(isinstance(x, str) for x in raw_order_numbers):
                return Response(
                    {"detail": "order_numbers должен быть списком строк."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            order_numbers = list(raw_order_numbers)
        else:
            return Response(
                {"detail": "order_numbers должен быть списком строк."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_single = request.data.get("order_number")
        if raw_single is not None:
            if not isinstance(raw_single, str):
                return Response(
                    {"detail": "order_number должен быть строкой."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if raw_single.strip():
                order_numbers = [raw_single, *order_numbers]

        cleaned = []
        for raw_num in order_numbers:
            code = raw_num.strip().upper()
            if code and code not in cleaned:
                cleaned.append(code)

        if not cleaned:
            return Response(
                {"detail": "Укажи хотя бы один номер заказа."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(cleaned) > self.MAX_ORDERS_PER_REQUEST:
            return Response(
                {"detail": f"Максимум {self.MAX_ORDERS_PER_REQUEST} заказов за один запрос."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing_orders = {
            code.upper()
            for code in Order.objects.filter(order_number__in=cleaned).values_list(
                "order_number", flat=True
            )
        }
        missing = [code for code in cleaned if code not in existing_orders]
        if missing:
            return Response(
                {"detail": f"Заказ не найден: {', '.join(missing)}."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Сохраняем подписку для каждого активного номера заказа с лимитом подписок
        for code in cleaned:
            already = PushSubscription.objects.filter(order_number=code, endpoint=endpoint).exists()
            if not already:
                count = PushSubscription.objects.filter(order_number=code).count()
                if count >= self.MAX_SUBSCRIPTIONS_PER_ORDER:
                    return Response(
                        {"detail": f"Превышен лимит подписок для заказа #{code}."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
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
