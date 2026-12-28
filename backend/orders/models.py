from django.db import models
from django.db.models import Max

from menu.models import Product


class OrderType(models.TextChoices):
    DINE_IN = "dine_in", "В кофейне"
    TAKEAWAY = "takeaway", "С собой"


class OrderStatus(models.TextChoices):
    NEW = "new", "Новый"
    PREPARING = "preparing", "Готовится"
    READY = "ready", "Готов"
    COMPLETED = "completed", "Выдан"
    CANCELLED = "cancelled", "Отменён"


class Order(models.Model):
    """Гостевой заказ в кофейне NOIR ROAST."""

    order_number = models.CharField("Номер заказа", max_length=20, unique=True, editable=False)
    order_type = models.CharField(
        "Тип заказа",
        max_length=20,
        choices=OrderType.choices,
        default=OrderType.DINE_IN,
    )
    table_number = models.CharField("Номер стола", max_length=20, blank=True, default="")
    pickup_time = models.CharField("Время готовности", max_length=60, blank=True, default="Как можно скорее")
    status = models.CharField(
        "Статус",
        max_length=20,
        choices=OrderStatus.choices,
        default=OrderStatus.NEW,
        db_index=True,
    )
    guest_comment = models.TextField("Комментарий гостя", blank=True, default="")
    promo_applied = models.BooleanField("Применена промо-скидка", default=False)
    promo_discount_percent = models.PositiveIntegerField("Скидка по промо, %", default=0)
    total_price = models.DecimalField("Итоговая сумма, ₽", max_digits=10, decimal_places=2, default=0)
    created_at = models.DateTimeField("Создан", auto_now_add=True, db_index=True)
    preparing_at = models.DateTimeField("Начат в работу", null=True, blank=True)
    ready_at = models.DateTimeField("Готов к выдаче", null=True, blank=True)
    completed_at = models.DateTimeField("Выдан", null=True, blank=True)

    class Meta:
        verbose_name = "Заказ"
        verbose_name_plural = "Заказы"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"#{self.order_number} ({self.get_status_display()})"

    @classmethod
    def generate_next_number(cls) -> str:
        """Генерирует следующий короткий номер заказа формата A-101."""
        existing = cls.objects.filter(order_number__startswith="A-").values_list("order_number", flat=True)
        max_num = 100
        for code in existing:
            suffix = code.split("-", 1)[1] if "-" in code else ""
            if suffix.isdigit():
                max_num = max(max_num, int(suffix))
        return f"A-{max_num + 1}"

    def save(self, *args, **kwargs):
        if not self.order_number:
            self.order_number = self.generate_next_number()
        super().save(*args, **kwargs)


class OrderItem(models.Model):
    """Позиция внутри заказа с зафиксированными названием, объёмом и модификаторами."""

    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name="items",
        verbose_name="Заказ",
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="order_items",
        verbose_name="Товар",
    )
    product_name = models.CharField("Название (снимок)", max_length=140)
    volume_ml = models.PositiveIntegerField("Объём, мл", null=True, blank=True)
    modifiers_snapshot = models.JSONField("Выбранные модификаторы", default=list, blank=True)
    quantity = models.PositiveIntegerField("Количество", default=1)
    unit_price = models.DecimalField("Цена за единицу, ₽", max_digits=10, decimal_places=2)

    class Meta:
        verbose_name = "Позиция заказа"
        verbose_name_plural = "Позиции заказов"
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.product_name} × {self.quantity}"


class PushSubscription(models.Model):
    """Web Push подписка гостя для уведомления о готовности конкретного заказа."""

    order_number = models.CharField("Номер заказа", max_length=20, db_index=True)
    endpoint = models.URLField("Push Endpoint", max_length=800)
    p256dh = models.CharField("Ключ p256dh", max_length=255)
    auth = models.CharField("Ключ auth", max_length=255)
    created_at = models.DateTimeField("Создана", auto_now_add=True)

    class Meta:
        verbose_name = "Push-подписка"
        verbose_name_plural = "Push-подписки"
        unique_together = ("order_number", "endpoint")

    def __str__(self) -> str:
        return f"Push #{self.order_number} ({self.id})"
