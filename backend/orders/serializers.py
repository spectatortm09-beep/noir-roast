from rest_framework import serializers

from .models import Order, OrderItem, OrderStatus, OrderType


class OrderItemSerializer(serializers.ModelSerializer):
    line_total = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = [
            "id",
            "product",
            "product_name",
            "volume_ml",
            "modifiers_snapshot",
            "quantity",
            "unit_price",
            "line_total",
        ]

    def get_line_total(self, obj: OrderItem) -> float:
        return float(obj.unit_price * obj.quantity)


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    order_type_label = serializers.CharField(source="get_order_type_display", read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "order_number",
            "order_type",
            "order_type_label",
            "table_number",
            "pickup_time",
            "status",
            "status_label",
            "guest_comment",
            "promo_applied",
            "promo_discount_percent",
            "total_price",
            "created_at",
            "preparing_at",
            "ready_at",
            "completed_at",
            "items",
        ]


class OrderItemCreateSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(min_value=1)
    volume_ml = serializers.IntegerField(required=False, allow_null=True)
    modifier_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
        max_length=20,
    )
    quantity = serializers.IntegerField(min_value=1, max_value=99, default=1)


class OrderCreateSerializer(serializers.Serializer):
    order_type = serializers.ChoiceField(choices=OrderType.choices, default=OrderType.DINE_IN)
    table_number = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    pickup_time = serializers.CharField(
        max_length=60,
        required=False,
        allow_blank=True,
        default="Как можно скорее",
    )
    guest_comment = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    promo_applied = serializers.BooleanField(required=False, default=False)
    items = OrderItemCreateSerializer(many=True, allow_empty=False, max_length=50)


class OrderStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=OrderStatus.choices)
