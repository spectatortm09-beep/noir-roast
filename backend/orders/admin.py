from django.contrib import admin

from .models import Order, OrderItem


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ("product", "product_name", "volume_ml", "modifiers_snapshot", "quantity", "unit_price")


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("order_number", "status", "order_type", "table_number", "total_price", "promo_applied", "created_at")
    list_filter = ("status", "order_type", "promo_applied")
    search_fields = ("order_number", "table_number", "guest_comment")
    inlines = [OrderItemInline]
