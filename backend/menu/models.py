from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


def default_work_days() -> list[str]:
    return ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]


WEEKDAYS_ORDER = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]


def format_work_days_label(days: list[str] | None) -> str:
    """Форматирует список рабочих дней в короткую русскую подпись (Пн–Вс, Пн–Пт и т.д.)."""
    if not days:
        return "Выходной"
    ordered = [d for d in WEEKDAYS_ORDER if d in days]
    if not ordered:
        return "Выходной"
    if len(ordered) == 7:
        return "Пн–Вс"
    # Группируем подряд идущие диапазоны
    indices = [WEEKDAYS_ORDER.index(d) for d in ordered]
    ranges: list[str] = []
    start = prev = indices[0]
    for idx in indices[1:]:
        if idx == prev + 1:
            prev = idx
        else:
            ranges.append(
                WEEKDAYS_ORDER[start]
                if start == prev
                else (
                    f"{WEEKDAYS_ORDER[start]}, {WEEKDAYS_ORDER[prev]}"
                    if prev == start + 1
                    else f"{WEEKDAYS_ORDER[start]}–{WEEKDAYS_ORDER[prev]}"
                )
            )
            start = prev = idx
    ranges.append(
        WEEKDAYS_ORDER[start]
        if start == prev
        else (
            f"{WEEKDAYS_ORDER[start]}, {WEEKDAYS_ORDER[prev]}"
            if prev == start + 1
            else f"{WEEKDAYS_ORDER[start]}–{WEEKDAYS_ORDER[prev]}"
        )
    )
    return ", ".join(ranges)


class CafeSettings(models.Model):
    """Основные настройки кофейни NOIR ROAST (синглтон на уровне приложения)."""

    name = models.CharField("Название заведения", max_length=120, default="NOIR ROAST")
    address = models.CharField("Адрес", max_length=255, default="ул. Центральная, 14")
    table_count = models.PositiveIntegerField("Количество столов", default=10)
    work_days = models.JSONField("Рабочие дни", default=default_work_days, blank=True)
    open_time = models.CharField("Открытие (ЧЧ:ММ)", max_length=5, default="08:00")
    close_time = models.CharField("Закрытие (ЧЧ:ММ)", max_length=5, default="22:00")
    working_hours = models.CharField("График работы", max_length=120, default="Пн–Вс · 08:00 – 22:00")
    is_open = models.BooleanField("Открыто", default=True)
    accent_color = models.CharField("Акцентный цвет", max_length=20, default="#2962FF")
    # Соцсети, карты и отзывы (если поле пустое — не отображается гостю)
    yandex_maps_url = models.URLField("Яндекс Карты", max_length=500, blank=True, default="")
    dgis_url = models.URLField("2ГИС", max_length=500, blank=True, default="")
    telegram_url = models.URLField("Telegram", max_length=500, blank=True, default="")
    instagram_url = models.URLField("Instagram", max_length=500, blank=True, default="")
    vk_url = models.URLField("ВКонтакте", max_length=500, blank=True, default="")
    website_url = models.URLField("Сайт / прочее", max_length=500, blank=True, default="")
    review_url = models.URLField("Ссылка на отзыв", max_length=500, blank=True, default="")
    review_text = models.CharField(
        "Текст просьбы об отзыве",
        max_length=180,
        blank=True,
        default="Понравился кофе? Оставь пару строк — нам очень важно ✨",
    )
    stats_reset_at = models.DateTimeField("Точка сброса статистики", null=True, blank=True)
    # Интеграция с Telegram-ботом для уведомлений о новых заказах (НЕ отдаётся в публичном API)
    telegram_notifications_enabled = models.BooleanField(
        "Отправлять заказы в Telegram",
        default=False,
    )
    telegram_bot_token = models.CharField(
        "Токен Telegram-бота",
        max_length=255,
        blank=True,
        default="",
    )
    telegram_chat_id = models.CharField(
        "ID чата / канала Telegram",
        max_length=120,
        blank=True,
        default="",
    )

    class Meta:
        verbose_name = "Настройки кофейни"
        verbose_name_plural = "Настройки кофейни"

    def __str__(self) -> str:
        status = "открыто" if self.is_open else "закрыто"
        return f"{self.name} ({status})"

    def build_working_hours_string(self) -> str:
        days_label = format_work_days_label(self.work_days)
        if days_label == "Выходной":
            return "Выходной"
        return f"{days_label} · {self.open_time} – {self.close_time}"

    @classmethod
    def get_solo(cls) -> "CafeSettings":
        """Возвращает текущие настройки кофейни или создаёт значения по умолчанию."""
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class Category(models.Model):
    """Верхнеуровневая категория меню («тебе», «зима ✨», «кофе» и т.д.)."""

    name = models.CharField("Название", max_length=80)
    slug = models.SlugField("Slug", max_length=80, unique=True)
    order = models.PositiveIntegerField("Порядок", default=0)

    class Meta:
        verbose_name = "Категория"
        verbose_name_plural = "Категории"
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return self.name


class SubCategory(models.Model):
    """Подкатегория меню внутри главной категории («классика», «авторский» и т.д.)."""

    category = models.ForeignKey(
        Category,
        on_delete=models.CASCADE,
        related_name="subcategories",
        verbose_name="Категория",
    )
    name = models.CharField("Название", max_length=80)
    slug = models.SlugField("Slug", max_length=80, unique=True)
    order = models.PositiveIntegerField("Порядок", default=0)

    class Meta:
        verbose_name = "Подкатегория"
        verbose_name_plural = "Подкатегории"
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return f"{self.category.name} → {self.name}"


class Modifier(models.Model):
    """Модификатор / добавка к напитку (молоко, сироп, доп. шот и т.п.)."""

    name = models.CharField("Название", max_length=100, unique=True)
    price_delta = models.DecimalField(
        "Надбавка к цене, ₽",
        max_digits=8,
        decimal_places=2,
        default=0,
        validators=[MinValueValidator(0)],
    )
    calories_delta = models.IntegerField("Изменение калорий, ккал", default=0)
    icon_type = models.CharField("Тип иконки", max_length=40, default="sparkles")
    is_available = models.BooleanField("Доступен", default=True)

    class Meta:
        verbose_name = "Модификатор"
        verbose_name_plural = "Модификаторы"
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.name} (+{self.price_delta} ₽)"


class Product(models.Model):
    """Товар меню (напиток, еда или комбо)."""

    subcategory = models.ForeignKey(
        SubCategory,
        on_delete=models.CASCADE,
        related_name="products",
        verbose_name="Подкатегория",
    )
    name = models.CharField("Название", max_length=140)
    description = models.TextField("Описание", blank=True)
    price = models.DecimalField(
        "Базовая цена, ₽",
        max_digits=8,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )
    image_url = models.CharField("URL изображения", max_length=500)
    badge_text = models.CharField("Бейдж", max_length=60, blank=True, default="")
    is_hero_promo = models.BooleanField("Hero-промо наверху", default=False)
    is_wide_card = models.BooleanField("Широкая карточка (2 колонки)", default=False)
    is_popular = models.BooleanField("Популярное", default=False)
    in_stock = models.BooleanField("В наличии", default=True)
    caffeine_mg = models.PositiveIntegerField("Кофеин, мг", default=0)
    calories = models.PositiveIntegerField("Калории, ккал", default=0)
    proteins = models.DecimalField("Белки, г", max_digits=5, decimal_places=1, default=0)
    fats = models.DecimalField("Жиры, г", max_digits=5, decimal_places=1, default=0)
    carbs = models.DecimalField("Углеводы, г", max_digits=5, decimal_places=1, default=0)
    available_volumes = models.JSONField(
        "Доступные объёмы",
        default=list,
        blank=True,
        help_text='Список объектов вида [{"ml": 250, "price_delta": 0}]',
    )
    available_modifiers = models.ManyToManyField(
        Modifier,
        related_name="products",
        blank=True,
        verbose_name="Доступные модификаторы",
    )

    class Meta:
        verbose_name = "Товар"
        verbose_name_plural = "Товары"
        ordering = ["subcategory__category__order", "subcategory__order", "id"]

    def __str__(self) -> str:
        return self.name

    def get_volume_option(self, volume_ml: int | None) -> dict | None:
        """Находит конфигурацию выбранного объёма среди доступных вариантов."""
        volumes = self.available_volumes or []
        if not volumes:
            return None
        if volume_ml is None:
            return volumes[0]
        for option in volumes:
            if int(option.get("ml", 0)) == int(volume_ml):
                return option
        return None


class PromoBanner(models.Model):
    """Промо-баннер в разделе «тебе»."""

    title = models.CharField("Заголовок", max_length=140)
    subtitle = models.CharField("Подзаголовок", max_length=255, blank=True)
    image_url = models.CharField("URL изображения", max_length=500)
    discount_percent = models.PositiveIntegerField(
        "Скидка, %",
        default=0,
        validators=[MaxValueValidator(100)],
    )
    promo_code = models.CharField("Промокод", max_length=40, blank=True)
    target_category = models.ForeignKey(
        Category,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="promo_banners",
        verbose_name="Якорь на категорию",
    )
    is_active = models.BooleanField("Активен", default=True)

    class Meta:
        verbose_name = "Промо-баннер"
        verbose_name_plural = "Промо-баннеры"
        ordering = ["id"]

    def __str__(self) -> str:
        return self.title
