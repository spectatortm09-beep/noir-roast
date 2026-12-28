from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import CafeSettings, Category, Modifier, Product, PromoBanner, SubCategory
from .serializers import (
    CafeSettingsSerializer,
    CategorySerializer,
    ModifierSerializer,
    ProductSerializer,
    PromoBannerSerializer,
)


class MenuView(APIView):
    """Отдаёт одним запросом настройки, дерево меню, промо-баннеры и модификаторы."""

    def get(self, request):
        settings_obj = CafeSettings.get_solo()
        products_qs = (
            Product.objects.select_related("subcategory", "subcategory__category")
            .prefetch_related("available_modifiers")
            .order_by("id")
        )
        subcategories_qs = SubCategory.objects.prefetch_related(
            Prefetch("products", queryset=products_qs)
        ).order_by("order", "id")
        categories_qs = Category.objects.prefetch_related(
            Prefetch("subcategories", queryset=subcategories_qs)
        ).order_by("order", "id")
        banners_qs = (
            PromoBanner.objects.select_related("target_category")
            .filter(is_active=True)
            .order_by("id")
        )
        modifiers_qs = Modifier.objects.order_by("id")

        payload = {
            "settings": CafeSettingsSerializer(settings_obj).data,
            "categories": CategorySerializer(categories_qs, many=True).data,
            "promo_banners": PromoBannerSerializer(banners_qs, many=True).data,
            "modifiers": ModifierSerializer(modifiers_qs, many=True).data,
        }
        return Response(payload, status=status.HTTP_200_OK)


class CafeSettingsPublicView(APIView):
    """Публичные настройки кофейни (акцентный цвет, соцсети, ссылка на отзыв)."""

    def get(self, request):
        settings_obj = CafeSettings.get_solo()
        return Response(CafeSettingsSerializer(settings_obj).data, status=status.HTTP_200_OK)


def _parse_bool_flag(raw_value):
    if isinstance(raw_value, bool):
        return raw_value
    if isinstance(raw_value, int):
        if raw_value in (0, 1):
            return bool(raw_value)
        return None
    if isinstance(raw_value, str):
        val = raw_value.strip().lower()
        if val in {"true", "1", "yes", "да"}:
            return True
        if val in {"false", "0", "no", "нет"}:
            return False
    return None


class ToggleProductStockView(APIView):
    """Мгновенно переключает статус наличия товара (стоп-лист)."""

    def patch(self, request, pk: int):
        product = get_object_or_404(
            Product.objects.select_related("subcategory", "subcategory__category").prefetch_related(
                "available_modifiers"
            ),
            pk=pk,
        )
        # Позволяем передать явное булево значение in_stock (bool, 0/1 или "true"/"false") либо инвертировать.
        if "in_stock" in request.data and request.data["in_stock"] is not None:
            parsed = _parse_bool_flag(request.data["in_stock"])
            if parsed is None:
                return Response(
                    {"detail": "Поле in_stock должно быть булевым значением."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            product.in_stock = parsed
        else:
            product.in_stock = not product.in_stock
        product.save(update_fields=["in_stock"])
        return Response(ProductSerializer(product).data, status=status.HTTP_200_OK)
