from datetime import date, datetime, time, timedelta
from html import escape
import logging
import warnings

from django.contrib.auth import authenticate
from django.db.models import Count, Sum
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from orders.models import Order, OrderItem, OrderStatus
from .excel_service import MAX_EXCEL_BYTES, MenuExcelService

logger = logging.getLogger(__name__)
from .models import CafeSettings, Category, Modifier, Product, PromoBanner, SubCategory
from .owner_serializers import (
    OwnerCafeSettingsSerializer,
    OwnerCategorySerializer,
    OwnerModifierSerializer,
    OwnerProductSerializer,
    OwnerPromoBannerSerializer,
    OwnerSubCategorySerializer,
)


class OwnerLoginView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        from django.conf import settings as dj_settings

        return Response({"demo_auth_enabled": bool(getattr(dj_settings, "OWNER_DEMO_AUTH", False))})

    def post(self, request):
        from django.conf import settings as dj_settings
        from django.contrib.auth import get_user_model

        demo_enabled = bool(getattr(dj_settings, "OWNER_DEMO_AUTH", False))
        demo_access = bool(request.data.get("demo_access", False))

        if demo_enabled and demo_access:
            User = get_user_model()
            user = User.objects.filter(is_staff=True).order_by("id").first()
            if user is None:
                user = User.objects.create_superuser("admin", "admin@noirroast.local", "admin")
        else:
            username = str(request.data.get("username", "")).strip()
            password = str(request.data.get("password", ""))
            user = authenticate(request=request, username=username, password=password)
            if user is None or not user.is_staff:
                return Response(
                    {"detail": "Неверный логин или пароль администратора."},
                    status=status.HTTP_401_UNAUTHORIZED,
                )

        token, _ = Token.objects.get_or_create(user=user)
        return Response(
            {
                "token": token.key,
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "is_superuser": user.is_superuser,
                },
            }
        )


class OwnerLogoutView(APIView):
    permission_classes = [permissions.IsAdminUser]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response({"ok": True})


class OwnerMeView(APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, request):
        return Response(
            {
                "id": request.user.id,
                "username": request.user.username,
                "is_superuser": request.user.is_superuser,
            }
        )


class OwnerStatsView(APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, request):
        now = timezone.now()
        today = timezone.localdate()
        tz = timezone.get_current_timezone()
        cafe_settings = CafeSettings.get_solo()

        period = str(request.query_params.get("period", "today")).strip().lower()
        date_from_str = str(request.query_params.get("date_from", "")).strip()
        date_to_str = str(request.query_params.get("date_to", "")).strip()
        ignore_reset = str(request.query_params.get("ignore_reset", "0")).strip() in {"1", "true", "yes"}

        base_orders = Order.objects.exclude(status=OrderStatus.CANCELLED)

        # Всегда считаем базовые итоги для обратной совместимости
        total_revenue = base_orders.aggregate(s=Sum("total_price"))["s"] or 0
        today_orders_all = base_orders.filter(created_at__date=today)
        today_revenue_all = today_orders_all.aggregate(s=Sum("total_price"))["s"] or 0

        # Применение периода
        period_orders = base_orders
        if period == "today":
            period_orders = period_orders.filter(created_at__date=today)
        elif period == "7d":
            start_dt = timezone.make_aware(datetime.combine(today - timedelta(days=6), time.min), tz)
            period_orders = period_orders.filter(created_at__gte=start_dt)
        elif period == "30d":
            start_dt = timezone.make_aware(datetime.combine(today - timedelta(days=29), time.min), tz)
            period_orders = period_orders.filter(created_at__gte=start_dt)
        elif period == "custom":
            start_dt = None
            end_dt = None
            if date_from_str:
                try:
                    if "T" in date_from_str or " " in date_from_str:
                        parsed_from = datetime.fromisoformat(date_from_str.replace(" ", "T"))
                        start_dt = (
                            timezone.make_aware(parsed_from, tz)
                            if timezone.is_naive(parsed_from)
                            else parsed_from
                        )
                    else:
                        d_from = date.fromisoformat(date_from_str)
                        start_dt = timezone.make_aware(datetime.combine(d_from, time.min), tz)
                    period_orders = period_orders.filter(created_at__gte=start_dt)
                except ValueError:
                    return Response(
                        {"detail": "Некорректная дата начала периода (date_from)."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            if date_to_str:
                try:
                    if "T" in date_to_str or " " in date_to_str:
                        parsed_to = datetime.fromisoformat(date_to_str.replace(" ", "T"))
                        # Включаем всю указанную минуту
                        parsed_to = parsed_to.replace(second=59, microsecond=999999)
                        end_dt = (
                            timezone.make_aware(parsed_to, tz)
                            if timezone.is_naive(parsed_to)
                            else parsed_to
                        )
                    else:
                        d_to = date.fromisoformat(date_to_str)
                        end_dt = timezone.make_aware(datetime.combine(d_to, time.max), tz)
                    period_orders = period_orders.filter(created_at__lte=end_dt)
                except ValueError:
                    return Response(
                        {"detail": "Некорректная дата окончания периода (date_to)."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            if start_dt is not None and end_dt is not None and start_dt > end_dt:
                return Response(
                    {"detail": "Дата начала периода не может быть позже даты окончания."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            period = "all"

        # Точка сброса больше не применяется в интерфейсе (статистика считается честно за период)
        reset_at = None

        period_revenue = period_orders.aggregate(s=Sum("total_price"))["s"] or 0
        period_count = period_orders.count()
        dine_in_count = period_orders.filter(order_type="dine_in").count()
        takeaway_count = period_orders.filter(order_type="takeaway").count()
        avg_check = round(float(period_revenue) / period_count) if period_count > 0 else 0

        active_new_count = Order.objects.filter(status=OrderStatus.NEW).count()
        active_preparing_count = Order.objects.filter(status=OrderStatus.PREPARING).count()
        active_ready_count = Order.objects.filter(status=OrderStatus.READY).count()
        active_total_count = active_new_count + active_preparing_count + active_ready_count

        status_counts_raw = Order.objects.values("status").annotate(cnt=Count("id"))
        status_counts = {row["status"]: row["cnt"] for row in status_counts_raw}

        top_items = (
            OrderItem.objects.filter(order__in=period_orders)
            .values("product_name")
            .annotate(total_qty=Sum("quantity"))
            .order_by("-total_qty")[:5]
        )

        def _avg_seconds(pairs):
            diffs = [
                max(0.0, (end - start).total_seconds())
                for start, end in pairs
                if start is not None and end is not None
            ]
            if not diffs:
                return None, 0
            return round(sum(diffs) / len(diffs)), len(diffs)

        period_rows = list(
            period_orders.values_list("created_at", "preparing_at", "ready_at", "completed_at")
        )
        avg_to_preparing_sec, preparing_sample = _avg_seconds(
            [(c, p) for c, p, _, _ in period_rows]
        )
        avg_cooking_sec, cooking_sample = _avg_seconds(
            [(p, r) for _, p, r, _ in period_rows]
        )
        avg_to_completed_sec, completed_sample = _avg_seconds(
            [(c, done) for c, _, _, done in period_rows]
        )

        return Response(
            {
                "period": period,
                "date_from": date_from_str,
                "date_to": date_to_str,
                "stats_reset_at": reset_at.isoformat() if reset_at else None,
                "ignore_reset": ignore_reset,
                "revenue": float(period_revenue),
                "orders_count": period_count,
                "dine_in_orders_count": dine_in_count,
                "takeaway_orders_count": takeaway_count,
                "avg_check": avg_check,
                # Обратная совместимость
                "today_revenue": float(today_revenue_all),
                "total_revenue": float(total_revenue),
                "today_orders_count": today_orders_all.count(),
                "total_orders_count": base_orders.count(),
                "active_orders_count": active_total_count,
                "active_new_count": active_new_count,
                "active_preparing_count": active_preparing_count,
                "active_ready_count": active_ready_count,
                "products_total": Product.objects.count(),
                "products_in_stock": Product.objects.filter(in_stock=True).count(),
                "products_out_of_stock": Product.objects.filter(in_stock=False).count(),
                "modifiers_total": Modifier.objects.count(),
                "categories_total": Category.objects.count(),
                "status_counts": status_counts,
                "top_products": list(top_items),
                "avg_to_preparing_sec": avg_to_preparing_sec,
                "preparing_sample_count": preparing_sample,
                "avg_cooking_sec": avg_cooking_sec,
                "cooking_sample_count": cooking_sample,
                "avg_to_completed_sec": avg_to_completed_sec,
                "completed_sample_count": completed_sample,
                "generated_at": now.isoformat(),
            }
        )


class OwnerStatsResetView(APIView):
    """Устанавливает или снимает точку сброса статистики (заказы в БД не удаляются)."""

    permission_classes = [permissions.IsAdminUser]

    def post(self, request):
        cafe_settings = CafeSettings.get_solo()
        clear = bool(request.data.get("clear", False))
        cafe_settings.stats_reset_at = None if clear else timezone.now()
        cafe_settings.save(update_fields=["stats_reset_at"])
        return Response(
            {
                "stats_reset_at": (
                    cafe_settings.stats_reset_at.isoformat()
                    if cafe_settings.stats_reset_at
                    else None
                )
            }
        )


class OwnerSettingsView(APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, request):
        settings_obj = CafeSettings.get_solo()
        return Response(OwnerCafeSettingsSerializer(settings_obj).data)

    def patch(self, request):
        settings_obj = CafeSettings.get_solo()
        serializer = OwnerCafeSettingsSerializer(settings_obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class OwnerCategoryViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAdminUser]
    queryset = Category.objects.order_by("order", "id")
    serializer_class = OwnerCategorySerializer


class OwnerSubCategoryViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAdminUser]
    queryset = SubCategory.objects.select_related("category").order_by("category__order", "order", "id")
    serializer_class = OwnerSubCategorySerializer


class OwnerModifierViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAdminUser]
    queryset = Modifier.objects.order_by("id")
    serializer_class = OwnerModifierSerializer


class OwnerProductViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAdminUser]
    queryset = (
        Product.objects.select_related("subcategory", "subcategory__category")
        .prefetch_related("available_modifiers")
        .order_by("subcategory__category__order", "subcategory__order", "id")
    )
    serializer_class = OwnerProductSerializer


class OwnerPromoBannerViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAdminUser]
    queryset = PromoBanner.objects.select_related("target_category").order_by("id")
    serializer_class = OwnerPromoBannerSerializer


class OwnerTelegramTestView(APIView):
    """Отправляет тестовое сообщение в указанный Telegram-канал/чат."""

    permission_classes = [permissions.IsAdminUser]

    def post(self, request):
        from orders.telegram_notifier import send_telegram_message

        cafe = CafeSettings.get_solo()
        raw_token = str(request.data.get("telegram_bot_token") or "").strip()
        raw_chat_id = str(request.data.get("telegram_chat_id") or "").strip()
        token = raw_token or (cafe.telegram_bot_token or "").strip()
        chat_id = raw_chat_id or (cafe.telegram_chat_id or "").strip()

        if not token or not chat_id:
            return Response(
                {"detail": "Укажи токен бота (от @BotFather) и ID чата/канала."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        html_text = (
            f"✅ <b>{escape(cafe.name)}</b> — тестовое уведомление!\n"
            f"Бот подключён и готов присылать новые заказы сюда."
        )
        try:
            send_telegram_message(token, chat_id, html_text)
        except RuntimeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"ok": True})


class OwnerUploadImageView(APIView):
    """Загружает фото с телефона/ПК, поворачивает по EXIF, ресайзит и сохраняет в WebP."""

    permission_classes = [permissions.IsAdminUser]
    parser_classes = [MultiPartParser, FormParser]

    MAX_FILE_BYTES = 12 * 1024 * 1024  # 12 МБ
    MAX_PIXELS = 20_000_000  # 20 Мп (защита от decompression bomb)
    ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}

    def post(self, request):
        from pathlib import Path
        import uuid

        from django.conf import settings as dj_settings
        from PIL import Image, ImageOps

        upload = request.FILES.get("file")
        if upload is None:
            return Response(
                {"detail": "Выбери файл изображения."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if upload.size > self.MAX_FILE_BYTES:
            return Response(
                {"detail": "Файл слишком большой (максимум 12 МБ)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        kind = str(request.data.get("kind", "product")).strip().lower()
        if kind not in {"product", "banner"}:
            kind = "product"

        max_size = (1280, 720) if kind == "banner" else (900, 900)
        quality = 82 if kind == "banner" else 80

        prev_max_pixels = Image.MAX_IMAGE_PIXELS
        Image.MAX_IMAGE_PIXELS = self.MAX_PIXELS
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                img = Image.open(upload)
                if img.format not in self.ALLOWED_FORMATS:
                    return Response(
                        {"detail": "Поддерживаются только изображения JPEG, PNG или WebP."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if img.width * img.height > self.MAX_PIXELS:
                    return Response(
                        {"detail": "Разрешение изображения слишком велико (максимум 20 Мп)."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                img = ImageOps.exif_transpose(img)
        except (Image.DecompressionBombError, Image.DecompressionBombWarning):
            return Response(
                {"detail": "Разрешение изображения слишком велико (максимум 20 Мп)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception:
            return Response(
                {"detail": "Не удалось прочитать изображение. Подойдёт JPEG, PNG или WebP."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        finally:
            Image.MAX_IMAGE_PIXELS = prev_max_pixels

        # Конвертация в RGB (прозрачный фон аккуратно ложится на тёмную карточку #161618)
        if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
            rgba = img.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (22, 22, 24))
            bg.paste(rgba, mask=rgba.split()[-1])
            img = bg
        elif img.mode != "RGB":
            img = img.convert("RGB")

        img.thumbnail(max_size, Image.Resampling.LANCZOS)

        uploads_dir = Path(dj_settings.MEDIA_ROOT) / "uploads"
        uploads_dir.mkdir(parents=True, exist_ok=True)
        filename = f"{kind}_{uuid.uuid4().hex[:16]}.webp"
        dest_path = uploads_dir / filename

        img.save(dest_path, format="WEBP", quality=quality, method=6)
        size_kb = round(dest_path.stat().st_size / 1024, 1)

        rel_url = f"{dj_settings.MEDIA_URL.rstrip('/')}/uploads/{filename}"
        return Response(
            {
                "url": rel_url,
                "width": img.width,
                "height": img.height,
                "size_kb": size_kb,
            },
            status=status.HTTP_201_CREATED,
        )


class OwnerMenuExportExcelView(APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, request):
        buffer = MenuExcelService.export_workbook()
        response = HttpResponse(
            buffer.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        response["Content-Disposition"] = 'attachment; filename="NOIR_ROAST_menu.xlsx"'
        return response


class OwnerMenuImportExcelView(APIView):
    permission_classes = [permissions.IsAdminUser]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get("file")
        if upload is None:
            return Response(
                {"detail": "Прикрепите Excel-файл (.xlsx)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not upload.name.lower().endswith(".xlsx"):
            return Response(
                {"detail": "Поддерживаются только файлы формата .xlsx."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if upload.size > MAX_EXCEL_BYTES:
            return Response(
                {"detail": "Excel-файл слишком большой (максимум 3 МБ)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        mode = str(request.data.get("mode", "upsert")).strip().lower()
        if mode not in {"upsert", "replace"}:
            mode = "upsert"
        try:
            report = MenuExcelService.import_workbook(upload, mode=mode)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            logger.exception("Ошибка импорта Excel-файла")
            return Response(
                {"detail": "Не удалось прочитать Excel-файл. Проверь, что это корректный .xlsx."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(report, status=status.HTTP_200_OK)
