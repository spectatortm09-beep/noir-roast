from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase
from openpyxl import load_workbook
from rest_framework.test import APIClient

from menu.models import CafeSettings, Category, Modifier, Product


class OwnerAdminAndExcelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_data")

    def setUp(self):
        self.client = APIClient()

    def _login(self):
        res = self.client.post(
            "/api/owner/auth/login/",
            {"username": "admin", "password": "admin"},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)
        token = res.json()["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        return token

    def test_owner_endpoints_require_auth(self):
        self.assertEqual(self.client.get("/api/owner/stats/").status_code, 401)
        self.assertEqual(self.client.get("/api/owner/products/").status_code, 401)
        self.assertEqual(self.client.get("/api/owner/menu/export-excel/").status_code, 401)

    def test_crud_modifier_and_product_and_settings(self):
        self._login()

        # Настройки
        r_set = self.client.patch(
            "/api/owner/settings/",
            {"working_hours": "07:30 – 23:00"},
            format="json",
        )
        self.assertEqual(r_set.status_code, 200)
        self.assertEqual(CafeSettings.get_solo().working_hours, "07:30 – 23:00")

        # Модификатор CRUD
        r_mod = self.client.post(
            "/api/owner/modifiers/",
            {
                "name": "Миндальное молоко",
                "price_delta": 75,
                "calories_delta": 30,
                "icon_type": "grain",
                "is_available": True,
            },
            format="json",
        )
        self.assertEqual(r_mod.status_code, 201, r_mod.content)
        mod_id = r_mod.json()["id"]

        # Товар CRUD
        sub_id = Product.objects.first().subcategory_id
        r_prod = self.client.post(
            "/api/owner/products/",
            {
                "subcategory": sub_id,
                "name": "Тестовый бамбл манго",
                "description": "Сочный микс",
                "price": 395,
                "image_url": "https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=800&q=80",
                "available_volumes": [{"ml": 300, "price_delta": 0}, {"ml": 400, "price_delta": 60}],
                "available_modifier_ids": [mod_id],
                "in_stock": True,
            },
            format="json",
        )
        self.assertEqual(r_prod.status_code, 201, r_prod.content)
        prod_id = r_prod.json()["id"]

        r_del = self.client.delete(f"/api/owner/products/{prod_id}/")
        self.assertEqual(r_del.status_code, 204)
        self.assertEqual(self.client.delete(f"/api/owner/modifiers/{mod_id}/").status_code, 204)

    def test_excel_export_and_import_round_trip(self):
        self._login()

        # 1. Экспорт
        export_res = self.client.get("/api/owner/menu/export-excel/")
        self.assertEqual(export_res.status_code, 200)
        self.assertIn("spreadsheetml", export_res["Content-Type"])

        wb = load_workbook(BytesIO(export_res.content))
        self.assertEqual(wb.sheetnames, ["Позиции", "Модификаторы", "Категории"])
        ws = wb["Позиции"]
        self.assertEqual(ws.max_row, 23)  # 1 шапка + 22 товара

        # 2. Добавляем новую строку и правим цену существующей
        ws.cell(row=2, column=6, value=399)  # новая цена первой позиции
        ws.append(
            [
                "",
                "зима ✨",
                "авторский",
                "Раф Лаванда Excel",
                "Добавлен через Excel импорт",
                410,
                "новое",
                "https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=800&q=80",
                "Да",
                "Да",
                "Нет",
                "Нет",
                120,
                260,
                5,
                12,
                30,
                "250:0; 350:60",
                "Овсяное молоко; Ванильный сироп",
            ]
        )
        out = BytesIO()
        wb.save(out)
        out.seek(0)

        upload = SimpleUploadedFile(
            "menu_update.xlsx",
            out.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        imp_res = self.client.post(
            "/api/owner/menu/import-excel/",
            {"file": upload, "mode": "upsert"},
            format="multipart",
        )
        self.assertEqual(imp_res.status_code, 200, imp_res.content)
        report = imp_res.json()
        self.assertEqual(report["errors"], [])
        self.assertEqual(report["products_created"], 1)
        self.assertEqual(Product.objects.count(), 23)
        self.assertTrue(Product.objects.filter(name="Раф Лаванда Excel").exists())
        self.assertTrue(Modifier.objects.filter(name="Ванильный сироп").exists())
        self.assertEqual(Category.objects.count(), 6)

    def test_owner_stats(self):
        from datetime import timedelta
        from django.utils import timezone
        from orders.models import Order, OrderStatus

        self._login()
        now = timezone.now()
        order = Order.objects.create(total_price=350, status=OrderStatus.COMPLETED)
        Order.objects.filter(pk=order.pk).update(
            created_at=now - timedelta(minutes=6),
            preparing_at=now - timedelta(minutes=4, seconds=30),  # 90 сек до старта
            ready_at=now - timedelta(minutes=1, seconds=30),  # 180 сек варка
            completed_at=now,  # 360 сек до выдачи
        )

        res = self.client.get("/api/owner/stats/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["products_total"], 22)
        self.assertEqual(data["modifiers_total"], 6)
        self.assertEqual(data["categories_total"], 6)
        self.assertEqual(data["avg_to_preparing_sec"], 90)
        self.assertEqual(data["avg_cooking_sec"], 180)
        self.assertEqual(data["avg_to_completed_sec"], 360)
        self.assertEqual(data["preparing_sample_count"], 1)
        self.assertEqual(data["completed_sample_count"], 1)

        # Проверяем фильтр по периоду и точному диапазону дата+время
        period_res = self.client.get("/api/owner/stats/?period=7d").json()
        self.assertEqual(period_res["orders_count"], 1)
        self.assertEqual(period_res["revenue"], 350)

        local_created = timezone.localtime(now - timedelta(minutes=6))
        dt_from = (local_created - timedelta(minutes=2)).strftime("%Y-%m-%dT%H:%M")
        dt_to = (local_created + timedelta(minutes=2)).strftime("%Y-%m-%dT%H:%M")
        in_range = self.client.get(
            f"/api/owner/stats/?period=custom&date_from={dt_from}&date_to={dt_to}"
        ).json()
        self.assertEqual(in_range["orders_count"], 1)

        out_from = (local_created + timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M")
        out_range = self.client.get(
            f"/api/owner/stats/?period=custom&date_from={out_from}"
        ).json()
        self.assertEqual(out_range["orders_count"], 0)

    def test_upload_image_converts_to_webp_and_resizes(self):
        from pathlib import Path
        from django.conf import settings as dj_settings
        from PIL import Image

        self._login()
        buf = BytesIO()
        Image.new("RGB", (1400, 1400), color=(41, 98, 255)).save(buf, format="PNG")
        buf.seek(0)

        upload = SimpleUploadedFile("latte.png", buf.getvalue(), content_type="image/png")
        res = self.client.post(
            "/api/owner/upload-image/",
            {"file": upload, "kind": "product"},
            format="multipart",
        )
        self.assertEqual(res.status_code, 201, res.content)
        data = res.json()
        self.assertTrue(data["url"].startswith("/media/uploads/product_"))
        self.assertTrue(data["url"].endswith(".webp"))
        self.assertEqual(data["width"], 900)
        self.assertEqual(data["height"], 900)

        # Проверяем, что созданный относительный путь /media/... принимается в PromoBanner
        b_res = self.client.post(
            "/api/owner/banners/",
            {
                "title": "Собственное фото",
                "subtitle": "Тест",
                "image_url": data["url"],
                "discount_percent": 0,
                "is_active": True,
            },
            format="json",
        )
        self.assertEqual(b_res.status_code, 201, b_res.content)

        # Убираем тестовый файл
        saved_file = Path(dj_settings.MEDIA_ROOT) / data["url"].replace("/media/", "", 1)
        saved_file.unlink(missing_ok=True)

    def test_upload_image_rejects_disallowed_format(self):
        from PIL import Image

        self._login()
        buf = BytesIO()
        Image.new("RGB", (64, 64), color=(10, 10, 10)).save(buf, format="BMP")
        buf.seek(0)
        upload = SimpleUploadedFile("test.bmp", buf.getvalue(), content_type="image/bmp")
        res = self.client.post(
            "/api/owner/upload-image/",
            {"file": upload, "kind": "product"},
            format="multipart",
        )
        self.assertEqual(res.status_code, 400)

    def test_owner_settings_validation_and_token_masking(self):
        self._login()

        # Валидация плохих значений
        self.assertEqual(
            self.client.patch("/api/owner/settings/", {"table_count": 0}, format="json").status_code,
            400,
        )
        self.assertEqual(
            self.client.patch("/api/owner/settings/", {"accent_color": "red"}, format="json").status_code,
            400,
        )
        self.assertEqual(
            self.client.patch("/api/owner/settings/", {"open_time": "25:99"}, format="json").status_code,
            400,
        )
        self.assertEqual(
            self.client.patch("/api/owner/settings/", {"close_time": "8:00"}, format="json").status_code,
            400,
        )

        # Сохранение токена -> возвращается только маска, сам токен не утекает
        r_save = self.client.patch(
            "/api/owner/settings/",
            {"telegram_bot_token": "123456:ABCDEF_XYZ9", "telegram_chat_id": "-100123"},
            format="json",
        )
        self.assertEqual(r_save.status_code, 200, r_save.content)
        data = r_save.json()
        self.assertNotIn("telegram_bot_token", data)
        self.assertTrue(data["has_telegram_bot_token"])
        self.assertEqual(data["telegram_bot_token_masked"], "••••••XYZ9")

        # Пустая строка при PATCH НЕ должна затирать сохранённый токен
        r_keep = self.client.patch(
            "/api/owner/settings/",
            {"telegram_bot_token": "", "name": "NOIR ROAST 2"},
            format="json",
        )
        self.assertEqual(r_keep.status_code, 200)
        self.assertEqual(CafeSettings.get_solo().telegram_bot_token, "123456:ABCDEF_XYZ9")
        self.assertTrue(r_keep.json()["has_telegram_bot_token"])

        # Явная очистка токена
        r_clear = self.client.patch(
            "/api/owner/settings/",
            {"clear_telegram_bot_token": True},
            format="json",
        )
        self.assertEqual(r_clear.status_code, 200)
        self.assertEqual(CafeSettings.get_solo().telegram_bot_token, "")
        self.assertFalse(r_clear.json()["has_telegram_bot_token"])
        self.assertEqual(r_clear.json()["telegram_bot_token_masked"], "")

    def test_telegram_test_view_escapes_cafe_name_and_uses_saved_token(self):
        from unittest.mock import patch

        self._login()
        cafe = CafeSettings.get_solo()
        cafe.name = "NOIR <script>&\"test\""
        cafe.telegram_bot_token = "999999:SAVED_TOK"
        cafe.telegram_chat_id = "-100555"
        cafe.save()

        with patch("orders.telegram_notifier.send_telegram_message") as mock_send:
            res = self.client.post(
                "/api/owner/telegram/test/",
                {"telegram_bot_token": "", "telegram_chat_id": ""},
                format="json",
            )
            self.assertEqual(res.status_code, 200, res.content)
            mock_send.assert_called_once()
            sent_token, sent_chat, sent_html = mock_send.call_args.args
            self.assertEqual(sent_token, "999999:SAVED_TOK")
            self.assertEqual(sent_chat, "-100555")
            self.assertNotIn("<script>", sent_html)
            self.assertIn("&lt;script&gt;", sent_html)

    def test_negative_prices_and_invalid_volumes_and_urls_rejected(self):
        self._login()
        sub_id = Product.objects.first().subcategory_id

        # Отрицательная цена товара
        self.assertEqual(
            self.client.post(
                "/api/owner/products/",
                {
                    "subcategory": sub_id,
                    "name": "Минус цена",
                    "price": -10,
                    "image_url": "https://images.unsplash.com/photo-1517701604599-bb29b565090c",
                },
                format="json",
            ).status_code,
            400,
        )
        # Дубли ml и отрицательная доплата за объём
        self.assertEqual(
            self.client.post(
                "/api/owner/products/",
                {
                    "subcategory": sub_id,
                    "name": "Дубль ml",
                    "price": 100,
                    "image_url": "https://images.unsplash.com/photo-1517701604599-bb29b565090c",
                    "available_volumes": [
                        {"ml": 250, "price_delta": 0},
                        {"ml": 250, "price_delta": 50},
                    ],
                },
                format="json",
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/owner/products/",
                {
                    "subcategory": sub_id,
                    "name": "Минус объём",
                    "price": 100,
                    "image_url": "https://images.unsplash.com/photo-1517701604599-bb29b565090c",
                    "available_volumes": [{"ml": 250, "price_delta": -20}],
                },
                format="json",
            ).status_code,
            400,
        )
        # Опасные URL: javascript:, data:, /media/../
        for bad_url in [
            "javascript:alert(1)",
            "data:image/svg+xml,<svg/>",
            "/media/../settings.py",
            "/media/uploads/../x.webp",
        ]:
            self.assertEqual(
                self.client.post(
                    "/api/owner/products/",
                    {
                        "subcategory": sub_id,
                        "name": "Bad URL",
                        "price": 100,
                        "image_url": bad_url,
                    },
                    format="json",
                ).status_code,
                400,
                f"Expected 400 for {bad_url}",
            )
        # Отрицательный модификатор
        self.assertEqual(
            self.client.post(
                "/api/owner/modifiers/",
                {"name": "Минус сироп", "price_delta": -50},
                format="json",
            ).status_code,
            400,
        )
        # Скидка > 100%
        self.assertEqual(
            self.client.post(
                "/api/owner/banners/",
                {
                    "title": "Банкрот",
                    "image_url": "https://images.unsplash.com/photo-1517701604599-bb29b565090c",
                    "discount_percent": 150,
                },
                format="json",
            ).status_code,
            400,
        )

    def test_excel_formula_injection_and_import_security_checks(self):
        from openpyxl import Workbook

        self._login()
        sub = Product.objects.first().subcategory
        Product.objects.create(
            subcategory=sub,
            name="=CMD|' /C calc'!A0",
            description="+1+1",
            price=100,
            image_url="https://images.unsplash.com/photo-1509042239860-f550ce710b93",
        )
        export_res = self.client.get("/api/owner/menu/export-excel/")
        wb_exp = load_workbook(BytesIO(export_res.content))
        ws_exp = wb_exp["Позиции"]
        exported_names = [row[3] for row in ws_exp.iter_rows(min_row=2, values_only=True)]
        exported_descs = [row[4] for row in ws_exp.iter_rows(min_row=2, values_only=True)]
        self.assertIn("'=CMD|' /C calc'!A0", exported_names)
        self.assertIn("'+1+1", exported_descs)

        # Битый xlsx не должен ронять 500 или отдавать внутренние детали
        bad_file = SimpleUploadedFile("broken.xlsx", b"not a zip archive", content_type="application/octet-stream")
        r_bad = self.client.post(
            "/api/owner/menu/import-excel/",
            {"file": bad_file},
            format="multipart",
        )
        self.assertEqual(r_bad.status_code, 400)

        # Импорт с javascript: URL, отрицательным модификатором и дублем slug категории
        wb = Workbook()
        ws_cat = wb.active
        ws_cat.title = "Категории"
        ws_cat.append(["Категория", "Slug категории", "Порядок категории"])
        ws_cat.append(["Чужая категория", "coffee", 9])

        ws_mod = wb.create_sheet("Модификаторы")
        ws_mod.append(["Название", "Цена +"])
        ws_mod.append(["Плохой мод", -15])

        ws_prod = wb.create_sheet("Позиции")
        ws_prod.append(["Название", "Категория", "Подкатегория", "Цена", "Фото URL", "Объёмы"])
        ws_prod.append(["XSS Латте", "кофе", "классика", 250, "javascript:alert(1)", "250:0"])
        ws_prod.append(["Дубль объём", "кофе", "классика", 250, "https://images.unsplash.com/photo-1509042239860-f550ce710b93", "250:0; 250:60; 350:90"])
        ws_prod.append(["Минус объём", "кофе", "классика", 250, "https://images.unsplash.com/photo-1509042239860-f550ce710b93", "250:-10"])
        out = BytesIO()
        wb.save(out)
        out.seek(0)

        upload = SimpleUploadedFile(
            "sec.xlsx",
            out.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        imp = self.client.post(
            "/api/owner/menu/import-excel/",
            {"file": upload, "mode": "upsert"},
            format="multipart",
        )
        self.assertEqual(imp.status_code, 200, imp.content)
        report = imp.json()
        self.assertEqual(len(report["errors"]), 4)
        self.assertEqual(Category.objects.get(slug="coffee").name, "кофе")
        self.assertFalse(Modifier.objects.filter(name="Плохой мод").exists())
        self.assertFalse(Product.objects.filter(name="XSS Латте").exists())
        dedup_prod = Product.objects.get(name="Дубль объём")
        self.assertEqual(
            dedup_prod.available_volumes,
            [{"ml": 250, "price_delta": 60}, {"ml": 350, "price_delta": 90}],
        )

    def test_owner_stats_rejects_invalid_custom_dates(self):
        self._login()
        self.assertEqual(
            self.client.get("/api/owner/stats/?period=custom&date_from=not-a-date").status_code,
            400,
        )
        self.assertEqual(
            self.client.get("/api/owner/stats/?period=custom&date_to=2026-99-99").status_code,
            400,
        )
        self.assertEqual(
            self.client.get(
                "/api/owner/stats/?period=custom&date_from=2026-12-20&date_to=2026-12-10"
            ).status_code,
            400,
        )
