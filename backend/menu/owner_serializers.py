from rest_framework import serializers

from .excel_service import make_slug, unique_slug
from .models import CafeSettings, Category, Modifier, Product, PromoBanner, SubCategory


def validate_image_path_or_url(value: str) -> str:
    raw = str(value or "").strip()
    if not raw:
        return raw
    if raw.startswith("/media/") or raw.startswith("http://") or raw.startswith("https://"):
        return raw
    raise serializers.ValidationError("Укажи ссылку http(s)://... или загрузи файл с устройства.")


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
    class Meta:
        model = Modifier
        fields = ["id", "name", "price_delta", "calories_delta", "icon_type", "is_available"]


class OwnerProductSerializer(serializers.ModelSerializer):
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
            "telegram_chat_id",
        ]

    def update(self, instance, validated_data):
        schedule_touched = any(
            k in validated_data for k in ("work_days", "open_time", "close_time")
        )
        instance = super().update(instance, validated_data)
        if schedule_touched and "working_hours" not in validated_data:
            instance.working_hours = instance.build_working_hours_string()
            instance.save(update_fields=["working_hours"])
        return instance
