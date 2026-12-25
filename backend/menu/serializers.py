from rest_framework import serializers

from .models import CafeSettings, Category, Modifier, Product, PromoBanner, SubCategory


class CafeSettingsSerializer(serializers.ModelSerializer):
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
        ]


class ModifierSerializer(serializers.ModelSerializer):
    class Meta:
        model = Modifier
        fields = ["id", "name", "price_delta", "calories_delta", "icon_type", "is_available"]


class ProductSerializer(serializers.ModelSerializer):
    category_slug = serializers.CharField(source="subcategory.category.slug", read_only=True)
    category_name = serializers.CharField(source="subcategory.category.name", read_only=True)
    subcategory_slug = serializers.CharField(source="subcategory.slug", read_only=True)
    subcategory_name = serializers.CharField(source="subcategory.name", read_only=True)
    available_modifier_ids = serializers.PrimaryKeyRelatedField(
        source="available_modifiers",
        many=True,
        read_only=True,
    )

    class Meta:
        model = Product
        fields = [
            "id",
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
            "category_slug",
            "category_name",
            "subcategory_slug",
            "subcategory_name",
        ]


class SubCategorySerializer(serializers.ModelSerializer):
    products = ProductSerializer(many=True, read_only=True)

    class Meta:
        model = SubCategory
        fields = ["id", "name", "slug", "order", "products"]


class CategorySerializer(serializers.ModelSerializer):
    subcategories = SubCategorySerializer(many=True, read_only=True)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "order", "subcategories"]


class PromoBannerSerializer(serializers.ModelSerializer):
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
