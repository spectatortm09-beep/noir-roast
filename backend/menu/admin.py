from django.contrib import admin

from .models import CafeSettings, Category, Modifier, Product, PromoBanner, SubCategory


@admin.register(CafeSettings)
class CafeSettingsAdmin(admin.ModelAdmin):
    list_display = ("name", "address", "working_hours", "is_open", "accent_color")


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "order")
    prepopulated_fields = {"slug": ("name",)}


@admin.register(SubCategory)
class SubCategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "slug", "order")
    list_filter = ("category",)
    prepopulated_fields = {"slug": ("name",)}


@admin.register(Modifier)
class ModifierAdmin(admin.ModelAdmin):
    list_display = ("name", "price_delta", "calories_delta", "icon_type", "is_available")
    list_editable = ("is_available", "price_delta")


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("name", "subcategory", "price", "in_stock", "is_popular", "is_hero_promo", "is_wide_card")
    list_filter = ("in_stock", "is_popular", "is_hero_promo", "subcategory__category")
    list_editable = ("in_stock", "price")
    search_fields = ("name", "description")
    filter_horizontal = ("available_modifiers",)


@admin.register(PromoBanner)
class PromoBannerAdmin(admin.ModelAdmin):
    list_display = ("title", "discount_percent", "promo_code", "is_active")
    list_editable = ("is_active",)
