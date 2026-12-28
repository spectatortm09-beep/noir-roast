from decimal import Decimal, InvalidOperation
import re

from rest_framework import serializers

from .excel_service import make_slug, unique_slug, validate_image_path_or_url_value
from .models import CafeSettings, Category, Modifier, Product, PromoBanner, SubCategory

_HEX_COLOR_RE = re.compile(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
_TIME_HHMM_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def validate_image_path_or_url(value: str) -> str:
    try:
        return validate_image_path_or_url_value(value)
    except ValueError as exc:
        raise serializers.ValidationError(str(exc)) from exc


class OwnerCategorySerializer(serializers.ModelSerializer):
    slug = serializers.CharField(required=False, allow_blank=True)
    subcategories_count = serializers.IntegerField(source="subcategories.count", read_only=True)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "order", "subcategories_count"]

    def validate(self, attrs):
        slug = attrs.get("slug", "")
        name = attrs.get("name", getattr(self.instance, "name", ""))
        exclude_id = self.instance.id if self.instance else None
        if not slug:
            base = make_slug(name, "cat")
            attrs["slug"] = unique_slug(Category, base, exclude_id=exclude_id)
        else:
            attrs["slug"] = unique_slug(Category, make_slug(slug, "cat"), exclude_id=exclude_id)
        return attrs


class OwnerSubCategorySerializer(serializers.ModelSerializer):
    slug = serializers.CharField(required=False, allow_blank=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    products_count = serializers.IntegerField(source="products.count", read_only=True)

    class Meta:
        model = SubCategory
        fields = ["id", "category", "category_name", "name", "slug", "order", "products_count"]

    def validate(self, attrs):
        slug = attrs.get("slug", "")
        name = attrs.get("name", getattr(self.instance, "name", ""))
        exclude_id = self.instance.id if self.instance else None
        if not slug:
            base = make_slug(name, "sub")
            attrs["slug"] = unique_slug(SubCategory, base, exclude_id=exclude_id)
        else:
            attrs["slug"] = unique_slug(SubCategory, make_slug(slug, "sub"), exclude_id=exclude_id)
        return attrs


class OwnerModifierSerializer(serializers.ModelSerializer):
    price_delta = serializers.DecimalField(
        max_digits=8,
        decimal_places=2,
        min_value=Decimal("0"),
        required=False,
    )

    class Meta:
        model = Modifier
        fields = ["id", "name", "price_delta", "calories_delta", "icon_type", "is_available"]


class OwnerProductSerializer(serializers.ModelSerializer):
    price = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=Decimal("0"))
    image_url = serializers.CharField(max_length=500, validators=[validate_image_path_or_url])
    category_id = serializers.IntegerField(source="subcategory.category.id", read_only=True)
    category_name = serializers.CharField(source="subcategory.category.name", read_only=True)
    subcategory_name = serializers.CharField(source="subcategory.name", read_only=True)
    available_modifier_ids = serializers.PrimaryKeyRelatedField(
        source="available_modifiers",
        queryset=Modifier.objects.all(),
        many=True,
        required=False,
    )

    def validate_available_volumes(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError("Список объёмов должен быть массивом.")
        cleaned = []
        seen_ml = set()
        for item in value:
            if not isinstance(item, dict):
                raise serializers.ValidationError("Каждый объём должен быть объектом {ml, price_delta}.")
            raw_ml = item.get("ml")
            if isinstance(raw_ml, bool) or raw_ml is None:
                raise serializers.ValidationError("Объём (мл) должен быть целым числом > 0.")
            try:
                ml_dec = Decimal(str(raw_ml))
            except InvalidOperation as exc:
                raise serializers.ValidationError("Объём (мл) должен быть числом.") from exc
            if not ml_dec.is_finite() or ml_dec <= 0 or ml_dec != int(ml_dec):
                raise serializers.ValidationError("Объём (мл) должен быть целым числом больше 0.")
            ml = int(ml_dec)
            if ml in seen_ml:
                raise serializers.ValidationError(f"Дублирующийся объём: {ml} мл.")
            seen_ml.add(ml)

            raw_delta = item.get("price_delta", 0)
            if isinstance(raw_delta, bool):
                raise serializers.ValidationError("Доплата за объём должна быть числом.")
            try:
                delta_dec = Decimal(str(raw_delta))
            except InvalidOperation as exc:
                raise serializers.ValidationError("Доплата за объём должна быть числом.") from exc
            if not delta_dec.is_finite() or delta_dec < 0:
                raise serializers.ValidationError("Доплата за объём не может быть отрицательной.")
            delta = int(delta_dec) if delta_dec == int(delta_dec) else float(delta_dec)
            cleaned.append({"ml": ml, "price_delta": delta})
        return cleaned

    class Meta:
        model = Product
        fields = [
            "id",
            "subcategory",
            "subcategory_name",
            "category_id",
            "category_name",
            "name",
            "description",
            "price",
            "image_url",
            "badge_text",
            "is_hero_promo",
            "is_wide_card",
            "is_popular",
            "in_stock",
            "caffeine_mg",
            "calories",
            "proteins",
            "fats",
            "carbs",
            "available_volumes",
            "available_modifier_ids",
        ]


class OwnerPromoBannerSerializer(serializers.ModelSerializer):
    image_url = serializers.CharField(max_length=500, validators=[validate_image_path_or_url])
    discount_percent = serializers.IntegerField(min_value=0, max_value=100, required=False)
    target_category_slug = serializers.CharField(
        source="target_category.slug",
        read_only=True,
        default=None,
    )
    target_category_name = serializers.CharField(
        source="target_category.name",
        read_only=True,
        default=None,
    )

    class Meta:
        model = PromoBanner
        fields = [
            "id",
            "title",
            "subtitle",
            "image_url",
            "discount_percent",
            "promo_code",
            "target_category",
            "target_category_slug",
            "target_category_name",
            "is_active",
        ]


class OwnerCafeSettingsSerializer(serializers.ModelSerializer):
    table_count = serializers.IntegerField(min_value=1, required=False)
    telegram_bot_token = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        max_length=255,
    )
    clear_telegram_bot_token = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
    )
    has_telegram_bot_token = serializers.SerializerMethodField()
    telegram_bot_token_masked = serializers.SerializerMethodField()

    class Meta:
        model = CafeSettings
        fields = [
            "name",
            "address",
            "table_count",
            "work_days",
            "open_time",
            "close_time",
            "working_hours",
            "is_open",
            "accent_color",
            "yandex_maps_url",
            "dgis_url",
            "telegram_url",
            "instagram_url",
            "vk_url",
            "website_url",
            "review_url",
            "review_text",
            "telegram_notifications_enabled",
            "telegram_bot_token",
            "clear_telegram_bot_token",
            "has_telegram_bot_token",
            "telegram_bot_token_masked",
            "telegram_chat_id",
        ]

    def get_has_telegram_bot_token(self, obj: CafeSettings) -> bool:
        return bool((obj.telegram_bot_token or "").strip())

    def get_telegram_bot_token_masked(self, obj: CafeSettings) -> str:
        tok = (obj.telegram_bot_token or "").strip()
        if not tok:
            return ""
        if len(tok) <= 4:
            return "••••"
        return f"••••••{tok[-4:]}"

    def validate_accent_color(self, value: str) -> str:
        raw = str(value or "").strip()
        if not _HEX_COLOR_RE.match(raw):
            raise serializers.ValidationError("Укажи акцентный цвет в формате #RGB или #RRGGBB.")
        return raw

    def validate_open_time(self, value: str) -> str:
        raw = str(value or "").strip()
        if not _TIME_HHMM_RE.match(raw):
            raise serializers.ValidationError("Время открытия должно быть в формате ЧЧ:ММ.")
        return raw

    def validate_close_time(self, value: str) -> str:
        raw = str(value or "").strip()
        if not _TIME_HHMM_RE.match(raw):
            raise serializers.ValidationError("Время закрытия должно быть в формате ЧЧ:ММ.")
        return raw

    def update(self, instance, validated_data):
        clear_token = validated_data.pop("clear_telegram_bot_token", False)
        raw_token = validated_data.pop("telegram_bot_token", None)
        schedule_touched = any(
            k in validated_data for k in ("work_days", "open_time", "close_time")
        )
        instance = super().update(instance, validated_data)
        extra_fields = []
        if clear_token:
            instance.telegram_bot_token = ""
            extra_fields.append("telegram_bot_token")
        elif raw_token is not None and str(raw_token).strip() != "":
            instance.telegram_bot_token = str(raw_token).strip()
            extra_fields.append("telegram_bot_token")
        if schedule_touched and "working_hours" not in validated_data:
            instance.working_hours = instance.build_working_hours_string()
            extra_fields.append("working_hours")
        if extra_fields:
            instance.save(update_fields=extra_fields)
        return instance
