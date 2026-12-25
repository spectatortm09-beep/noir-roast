from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from menu.owner_views import (
    OwnerCategoryViewSet,
    OwnerLoginView,
    OwnerLogoutView,
    OwnerMenuExportExcelView,
    OwnerMenuImportExcelView,
    OwnerMeView,
    OwnerModifierViewSet,
    OwnerProductViewSet,
    OwnerPromoBannerViewSet,
    OwnerSettingsView,
    OwnerStatsResetView,
    OwnerStatsView,
    OwnerSubCategoryViewSet,
    OwnerTelegramTestView,
    OwnerUploadImageView,
)
from menu.views import CafeSettingsPublicView, MenuView, ToggleProductStockView
from orders.views import (
    CreateOrderView,
    OrderDetailByNumberView,
    PushPublicKeyView,
    PushSubscribeView,
    StaffOrderListView,
    StaffOrderStatusUpdateView,
)

owner_router = DefaultRouter()
owner_router.register("categories", OwnerCategoryViewSet, basename="owner-categories")
owner_router.register("subcategories", OwnerSubCategoryViewSet, basename="owner-subcategories")
owner_router.register("modifiers", OwnerModifierViewSet, basename="owner-modifiers")
owner_router.register("products", OwnerProductViewSet, basename="owner-products")
owner_router.register("banners", OwnerPromoBannerViewSet, basename="owner-banners")

urlpatterns = [
    path("admin/", admin.site.urls),
    # Web Push API (уведомления о готовности заказа)
    path("api/push/public-key/", PushPublicKeyView.as_view(), name="api-push-public-key"),
    path("api/push/subscribe/", PushSubscribeView.as_view(), name="api-push-subscribe"),
    # Guest API
    path("api/settings/", CafeSettingsPublicView.as_view(), name="api-settings"),
    path("api/menu/", MenuView.as_view(), name="api-menu"),
    path("api/orders/", CreateOrderView.as_view(), name="api-orders-create"),
    path(
        "api/orders/<str:order_number>/",
        OrderDetailByNumberView.as_view(),
        name="api-order-detail",
    ),
    # Staff API (экран бариста и стоп-лист)
    path("api/staff/orders/", StaffOrderListView.as_view(), name="api-staff-orders"),
    path(
        "api/staff/orders/<int:pk>/status/",
        StaffOrderStatusUpdateView.as_view(),
        name="api-staff-order-status",
    ),
    path(
        "api/staff/products/<int:pk>/toggle-stock/",
        ToggleProductStockView.as_view(),
        name="api-staff-product-toggle-stock",
    ),
    # Owner Admin API (защищено Token-авторизацией)
    path("api/owner/auth/login/", OwnerLoginView.as_view(), name="api-owner-login"),
    path("api/owner/auth/logout/", OwnerLogoutView.as_view(), name="api-owner-logout"),
    path("api/owner/auth/me/", OwnerMeView.as_view(), name="api-owner-me"),
    path("api/owner/stats/", OwnerStatsView.as_view(), name="api-owner-stats"),
    path("api/owner/stats/reset/", OwnerStatsResetView.as_view(), name="api-owner-stats-reset"),
    path("api/owner/settings/", OwnerSettingsView.as_view(), name="api-owner-settings"),
    path("api/owner/telegram/test/", OwnerTelegramTestView.as_view(), name="api-owner-telegram-test"),
    path("api/owner/upload-image/", OwnerUploadImageView.as_view(), name="api-owner-upload-image"),
    path(
        "api/owner/menu/export-excel/",
        OwnerMenuExportExcelView.as_view(),
        name="api-owner-export-excel",
    ),
    path(
        "api/owner/menu/import-excel/",
        OwnerMenuImportExcelView.as_view(),
        name="api-owner-import-excel",
    ),
    path("api/owner/", include(owner_router.urls)),
]

# В локальном режиме отдаём /media/ напрямую через Django (на проде — Nginx)
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
