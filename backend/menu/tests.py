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
