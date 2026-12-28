from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from menu.models import Modifier, Product
from orders.models import Order, OrderStatus


class NoirRoastAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_data")

    def setUp(self):
        self.client = APIClient()

    def test_menu_endpoint_returns_full_tree(self):
        res = self.client.get("/api/menu/")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["settings"]["name"], "NOIR ROAST")
        self.assertEqual(len(data["categories"]), 6)
        self.assertEqual(len(data["modifiers"]), 6)
        self.assertEqual(len(data["promo_banners"]), 2)
        total_products = sum(
            len(sub["products"])
            for cat in data["categories"]
            for sub in cat["subcategories"]
        )
        self.assertEqual(total_products, 22)

    def test_create_order_calculates_price_and_promo_on_server(self):
        latte = Product.objects.get(name="Латте Имбирное печенье")  # 360 ₽
        oat_milk = Modifier.objects.get(name="Овсяное молоко")  # +60 ₽
        ginger_mousse = Modifier.objects.get(name="Имбирный мусс")  # +80 ₽

        # 360 + 60 (350 мл) + 60 + 80 = 560 ₽; × 2 = 1120 ₽; -15% = 952 ₽
        res = self.client.post(
            "/api/orders/",
            {
                "order_type": "dine_in",
                "table_number": "4",
                "guest_comment": "Без корицы",
                "promo_applied": True,
                "items": [
                    {
                        "product_id": latte.id,
                        "volume_ml": 350,
                        "modifier_ids": [oat_milk.id, ginger_mousse.id],
                        "quantity": 2,
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.content)
        order = res.json()
        self.assertEqual(order["order_number"], "A-101")
        self.assertEqual(order["total_price"], 952)
        self.assertEqual(order["promo_discount_percent"], 15)
        self.assertEqual(order["items"][0]["unit_price"], 560)
        self.assertEqual(len(order["items"][0]["modifiers_snapshot"]), 2)

        # Проверка гостевого трекера
        track = self.client.get(f"/api/orders/{order['order_number']}/")
        self.assertEqual(track.status_code, 200)
        self.assertEqual(track.json()["status"], OrderStatus.NEW)

        # Смена статуса бариста
        patch = self.client.patch(
            f"/api/staff/orders/{order['id']}/status/",
            {"status": "preparing"},
            format="json",
        )
        self.assertEqual(patch.status_code, 200)
        self.assertEqual(patch.json()["status"], OrderStatus.PREPARING)

    def test_toggle_stock_blocks_order_creation(self):
        cappuccino = Product.objects.get(name="Капучино")
        toggle = self.client.patch(f"/api/staff/products/{cappuccino.id}/toggle-stock/")
        self.assertEqual(toggle.status_code, 200)
        self.assertFalse(toggle.json()["in_stock"])

        res = self.client.post(
            "/api/orders/",
            {
                "order_type": "takeaway",
                "pickup_time": "Через 15 мин",
                "items": [{"product_id": cappuccino.id, "volume_ml": 250, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(res.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)

    def test_staff_orders_sorting(self):
        latte = Product.objects.get(name="Латте")
        r1 = self.client.post(
            "/api/orders/",
            {"items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}]},
            format="json",
        ).json()
        r2 = self.client.post(
            "/api/orders/",
            {"items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}]},
            format="json",
        ).json()
        r3 = self.client.post(
            "/api/orders/",
            {"items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}]},
            format="json",
        ).json()
        self.client.patch(f"/api/staff/orders/{r1['id']}/status/", {"status": "preparing"}, format="json")
        self.client.patch(f"/api/staff/orders/{r1['id']}/status/", {"status": "ready"}, format="json")
        self.client.patch(f"/api/staff/orders/{r1['id']}/status/", {"status": "completed"}, format="json")
        self.client.patch(f"/api/staff/orders/{r2['id']}/status/", {"status": "preparing"}, format="json")

        listing = self.client.get("/api/staff/orders/").json()
        statuses = [o["status"] for o in listing]
        self.assertEqual(statuses, ["new", "preparing", "completed"])
        self.assertEqual(listing[0]["id"], r3["id"])

    def test_disabled_promo_banner_blocks_discount_on_server(self):
        from menu.models import PromoBanner

        PromoBanner.objects.update(is_active=False)
        latte = Product.objects.get(name="Латте")  # 310 ₽
        res = self.client.post(
            "/api/orders/",
            {
                "promo_applied": True,
                "items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertFalse(data["promo_applied"])
        self.assertEqual(data["total_price"], 310)

    def test_telegram_token_hidden_in_public_api_and_message_formatted(self):
        from menu.models import CafeSettings
        from orders.models import Order
        from orders.telegram_notifier import format_order_message

        cafe = CafeSettings.get_solo()
        cafe.telegram_bot_token = "123456:SECRET_TOKEN"
        cafe.telegram_chat_id = "-100999888"
        cafe.save()

        pub_settings = self.client.get("/api/settings/").json()
        self.assertNotIn("telegram_bot_token", pub_settings)
        self.assertNotIn("telegram_chat_id", pub_settings)

        latte = Product.objects.get(name="Латте")
        created = self.client.post(
            "/api/orders/",
            {
                "order_type": "dine_in",
                "table_number": "5",
                "guest_comment": "Погорячее",
                "items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 2}],
            },
            format="json",
        ).json()
        order = Order.objects.prefetch_related("items").get(pk=created["id"])
        msg = format_order_message(order)
        self.assertIn(order.order_number, msg)
        self.assertIn("За столом №5", msg)
        self.assertIn("Латте × 2", msg)
        self.assertIn("Погорячее", msg)
        self.assertNotIn("🕒", msg)

        # Проверяем конкретное время для заказа «С собой»
        takeaway = self.client.post(
            "/api/orders/",
            {
                "order_type": "takeaway",
                "pickup_time": "Через 30 мин",
                "items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}],
            },
            format="json",
        ).json()
        self.assertRegex(takeaway["pickup_time"], r"к \d{2}:\d{2} \(через 30 мин\)")
        tw_order = Order.objects.prefetch_related("items").get(pk=takeaway["id"])
        tw_msg = format_order_message(tw_order)
        self.assertIn(takeaway["pickup_time"], tw_msg)
        self.assertNotIn("🕒", tw_msg)

    def test_push_endpoints_and_multi_order_subscription(self):
        from orders.models import PushSubscription

        latte = Product.objects.get(name="Латте")
        o1 = self.client.post(
            "/api/orders/",
            {"items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}]},
            format="json",
        ).json()
        o2 = self.client.post(
            "/api/orders/",
            {"items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}]},
            format="json",
        ).json()

        key_res = self.client.get("/api/push/public-key/")
        self.assertEqual(key_res.status_code, 200)
        self.assertTrue(len(key_res.json()["public_key"]) > 20)

        sub_res = self.client.post(
            "/api/push/subscribe/",
            {
                "order_numbers": [o1["order_number"], o2["order_number"]],
                "endpoint": "https://fcm.googleapis.com/fcm/send/123",
                "keys": {"p256dh": "abc123", "auth": "xyz789"},
            },
            format="json",
        )
        self.assertEqual(sub_res.status_code, 201, sub_res.content)
        self.assertEqual(PushSubscription.objects.count(), 2)

        # Защита от SSRF и кривых типов
        for bad_payload in [
            {
                "order_numbers": [o1["order_number"]],
                "endpoint": "http://127.0.0.1:8000/internal",
                "keys": {"p256dh": "a", "auth": "b"},
            },
            {
                "order_numbers": [o1["order_number"]],
                "endpoint": "https://169.254.169.254/latest/meta-data",
                "keys": {"p256dh": "a", "auth": "b"},
            },
            {
                "order_numbers": [o1["order_number"]],
                "endpoint": "https://evil.example.com/hook",
                "keys": {"p256dh": "a", "auth": "b"},
            },
            {
                "order_numbers": "A-101",
                "endpoint": "https://fcm.googleapis.com/fcm/send/123",
                "keys": {"p256dh": "a", "auth": "b"},
            },
            {
                "order_numbers": [o1["order_number"]],
                "endpoint": "https://fcm.googleapis.com/fcm/send/123",
                "keys": ["not-a-dict"],
            },
        ]:
            self.assertEqual(
                self.client.post("/api/push/subscribe/", bad_payload, format="json").status_code,
                400,
                f"Expected 400 for {bad_payload}",
            )

        # Несуществующий заказ -> 404
        missing_res = self.client.post(
            "/api/push/subscribe/",
            {
                "order_numbers": ["A-9999"],
                "endpoint": "https://fcm.googleapis.com/fcm/send/123",
                "keys": {"p256dh": "a", "auth": "b"},
            },
            format="json",
        )
        self.assertEqual(missing_res.status_code, 404)

    def test_push_signing_uses_vapid_object_and_isolated_audience(self):
        import base64
        import json
        from unittest.mock import MagicMock, patch
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec
        from orders.models import PushSubscription
        from orders.push_service import _send_push_sync

        # Генерируем валидные клиентские ключи P-256 + auth, чтобы pywebpush выполнил полную подпись и шифрование
        priv_key = ec.generate_private_key(ec.SECP256R1())
        pub_bytes = priv_key.public_key().public_bytes(
            serialization.Encoding.X962,
            serialization.PublicFormat.UncompressedPoint,
        )
        p256dh = base64.urlsafe_b64encode(pub_bytes).rstrip(b"=").decode("ascii")
        auth = base64.urlsafe_b64encode(b"0123456789abcdef").rstrip(b"=").decode("ascii")

        latte = Product.objects.get(name="Латте")
        created = self.client.post(
            "/api/orders/",
            {"items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}]},
            format="json",
        ).json()
        order = Order.objects.get(pk=created["id"])
        order.status = OrderStatus.READY
        order.save(update_fields=["status"])

        PushSubscription.objects.create(
            order_number=order.order_number,
            endpoint="https://fcm.googleapis.com/fcm/send/device-1",
            p256dh=p256dh,
            auth=auth,
        )
        PushSubscription.objects.create(
            order_number=order.order_number,
            endpoint="https://web.push.apple.com/device-2",
            p256dh=p256dh,
            auth=auth,
        )

        captured_auds = []

        def fake_send(data, headers, **kwargs):
            auth_header = headers.get("Authorization", "")
            token = auth_header.split("t=", 1)[1].split(",", 1)[0]
            payload_b64 = token.split(".")[1]
            payload_b64 += "=" * (-len(payload_b64) % 4)
            jwt_payload = json.loads(base64.urlsafe_b64decode(payload_b64).decode("utf-8"))
            captured_auds.append(jwt_payload["aud"])
            resp = MagicMock()
            resp.status_code = 201
            return resp

        with patch("pywebpush.WebPusher.send", side_effect=fake_send):
            _send_push_sync(order.id)

        self.assertEqual(
            sorted(captured_auds),
            ["https://fcm.googleapis.com", "https://web.push.apple.com"],
        )

    def test_owner_demo_auth_and_table_count(self):
        cfg = self.client.get("/api/owner/auth/login/").json()
        self.assertTrue(cfg["demo_auth_enabled"])

        login_res = self.client.post(
            "/api/owner/auth/login/",
            {"demo_access": True},
            format="json",
        )
        self.assertEqual(login_res.status_code, 200)
        token = login_res.json()["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")

        patch_res = self.client.patch("/api/owner/settings/", {"table_count": 14}, format="json")
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.json()["table_count"], 14)

        pub = self.client.get("/api/settings/").json()
        self.assertEqual(pub["table_count"], 14)

    def test_toggle_stock_parses_string_false_and_rejects_garbage(self):
        cappuccino = Product.objects.get(name="Капучино")
        self.assertTrue(cappuccino.in_stock)

        # Строка "false" должна ставить False, а не инвертировать повторно
        r1 = self.client.patch(
            f"/api/staff/products/{cappuccino.id}/toggle-stock/",
            {"in_stock": "false"},
            format="json",
        )
        self.assertEqual(r1.status_code, 200)
        self.assertFalse(r1.json()["in_stock"])

        r2 = self.client.patch(
            f"/api/staff/products/{cappuccino.id}/toggle-stock/",
            {"in_stock": "false"},
            format="json",
        )
        self.assertEqual(r2.status_code, 200)
        self.assertFalse(r2.json()["in_stock"])

        r3 = self.client.patch(
            f"/api/staff/products/{cappuccino.id}/toggle-stock/",
            {"in_stock": "maybe"},
            format="json",
        )
        self.assertEqual(r3.status_code, 400)

    def test_order_creation_pickup_overflow_and_number_retry(self):
        from unittest.mock import patch
        from django.db import IntegrityError

        latte = Product.objects.get(name="Латте")

        # Огромный pickup_time не должен вызывать OverflowError 500
        res_overflow = self.client.post(
            "/api/orders/",
            {
                "order_type": "takeaway",
                "pickup_time": "Через 99999999 мин",
                "items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(res_overflow.status_code, 400)

        # Гонка generate_next_number: первый вызов возвращает дубль, второй — свободный номер
        o1 = self.client.post(
            "/api/orders/",
            {"items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}]},
            format="json",
        ).json()
        with patch.object(
            Order,
            "generate_next_number",
            side_effect=[o1["order_number"], "A-102"],
        ):
            r_retry = self.client.post(
                "/api/orders/",
                {"items": [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}]},
                format="json",
            )
        self.assertEqual(r_retry.status_code, 201, r_retry.content)
        self.assertEqual(r_retry.json()["order_number"], "A-102")

        # Не больше 50 позиций в одном заказе
        big_items = [{"product_id": latte.id, "volume_ml": 250, "quantity": 1}] * 51
        self.assertEqual(
            self.client.post("/api/orders/", {"items": big_items}, format="json").status_code,
            400,
        )

    def test_backup_db_handles_empty_sqlite_file(self):
        from io import StringIO
        from pathlib import Path
        import tempfile
        from django.test import override_settings

        with tempfile.TemporaryDirectory() as tmpdir:
            empty_db = Path(tmpdir) / "empty.sqlite3"
            empty_db.write_bytes(b"")
            err_buf = StringIO()
            with override_settings(
                BASE_DIR=Path(tmpdir),
                DATABASES={
                    "default": {
                        "ENGINE": "django.db.backends.sqlite3",
                        "NAME": empty_db,
                    }
                },
            ):
                call_command("backup_db", "--dry-run", stderr=err_buf)
            self.assertIn("пуст", err_buf.getvalue())
