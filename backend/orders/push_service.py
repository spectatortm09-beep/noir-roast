"""
Сервис Web Push уведомлений гостю о статусе заказа (preparing / ready).

VAPID-ключи берутся из переменных окружения (`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`)
либо автоматически генерируются один раз и сохраняются в `backend/vapid_keys.json`
(файл в `.gitignore`), чтобы пережить перезапуски Gunicorn без ручной настройки.
"""

import base64
import ipaddress
import json
import logging
import os
import threading
from pathlib import Path
from urllib.parse import urlparse

from cryptography.hazmat.primitives import serialization
from django.conf import settings
from py_vapid import Vapid, Vapid02
from pywebpush import WebPushException, webpush

from .models import Order, OrderStatus, PushSubscription

logger = logging.getLogger(__name__)
_vapid_lock = threading.Lock()

ALLOWED_PUSH_EXACT_HOSTS = {
    "fcm.googleapis.com",
    "updates.push.services.mozilla.com",
}
ALLOWED_PUSH_SUFFIXES = (
    ".push.apple.com",
    ".notify.windows.com",
)


def validate_push_endpoint(endpoint: str) -> str:
    """Проверяет, что Web Push endpoint использует HTTPS и принадлежит известному push-провайдеру."""
    raw = str(endpoint or "").strip()
    if not raw or len(raw) > 800:
        raise ValueError("Некорректный endpoint push-подписки.")
    if any(ch.isspace() or ord(ch) < 32 for ch in raw):
        raise ValueError("Некорректный endpoint push-подписки.")

    parsed = urlparse(raw)
    if parsed.scheme.lower() != "https" or not parsed.hostname:
        raise ValueError("Push endpoint должен использовать https://.")
    if parsed.username or parsed.password:
        raise ValueError("Push endpoint не должен содержать учётные данные.")

    host = parsed.hostname.lower().rstrip(".")
    try:
        ipaddress.ip_address(host)
        raise ValueError("IP-адреса запрещены для push endpoint.")
    except ValueError as exc:
        if "IP-адреса" in str(exc):
            raise

    allowed = host in ALLOWED_PUSH_EXACT_HOSTS or any(
        host.endswith(suffix) and len(host) > len(suffix) for suffix in ALLOWED_PUSH_SUFFIXES
    )
    if not allowed:
        raise ValueError("Неподдерживаемый push-сервис endpoint.")
    return raw


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def get_vapid_keys() -> tuple[str, str]:
    """Возвращает пару (public_key_b64url, private_key_pem_str)."""
    env_pub = os.environ.get("VAPID_PUBLIC_KEY", "").strip()
    env_priv = os.environ.get("VAPID_PRIVATE_KEY", "").strip()
    if env_pub and env_priv:
        return env_pub, env_priv

    keys_file = Path(getattr(settings, "VAPID_KEYS_FILE", settings.BASE_DIR / "vapid_keys.json"))
    with _vapid_lock:
        if keys_file.exists():
            try:
                data = json.loads(keys_file.read_text(encoding="utf-8"))
                if data.get("public_key") and data.get("private_key"):
                    return data["public_key"], data["private_key"]
            except Exception:
                logger.warning("Не удалось прочитать %s, пересоздаю ключи VAPID.", keys_file)

        vapid = Vapid02()
        vapid.generate_keys()
        raw_pub = vapid.public_key.public_bytes(
            encoding=serialization.Encoding.X962,
            format=serialization.PublicFormat.UncompressedPoint,
        )
        public_b64 = _b64url_encode(raw_pub)
        private_pem = vapid.private_pem().decode("utf-8")

        payload_json = json.dumps({"public_key": public_b64, "private_key": private_pem}, indent=2)
        fd = os.open(keys_file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(payload_json)
        except Exception:
            raise
        try:
            os.chmod(keys_file, 0o600)
        except OSError:
            pass
        return public_b64, private_pem


def _build_status_payload(order: Order) -> dict | None:
    if order.status == OrderStatus.PREPARING:
        return {
            "title": f"NOIR ROAST · #{order.order_number}",
            "body": "Бариста уже начал готовить твой заказ ☕",
            "url": f"/order/{order.order_number}",
            "tag": f"order-{order.order_number}",
        }
    if order.status == OrderStatus.READY:
        where = (
            f"Несём к столу №{order.table_number}"
            if order.order_type == "dine_in" and order.table_number
            else "Ждём тебя у стойки выдачи!"
        )
        return {
            "title": f"Заказ #{order.order_number} готов! ✨",
            "body": where,
            "url": f"/order/{order.order_number}",
            "tag": f"order-{order.order_number}",
        }
    return None


def load_vapid_instance(private_key_str: str) -> Vapid02 | Vapid:
    """Парсит приватный ключ VAPID из PEM-строки или raw base64url в объект py_vapid."""
    raw = str(private_key_str or "").strip()
    if "BEGIN" in raw:
        # pywebpush.webpush() при передаче PEM-строки вызывает Vapid.from_string(),
        # который падает с ASN.1 ValueError — поэтому передаём готовый объект Vapid02.
        return Vapid02.from_pem(raw.encode("utf-8"))
    return Vapid.from_string(private_key=raw)


def _send_push_sync(order_id: int) -> None:
    try:
        order = Order.objects.filter(pk=order_id).first()
        if order is None:
            return
        payload = _build_status_payload(order)
        if payload is None:
            return

        subs = list(PushSubscription.objects.filter(order_number__iexact=order.order_number))
        if not subs:
            return

        _, private_pem = get_vapid_keys()
        vapid_instance = load_vapid_instance(private_pem)
        claims_email = getattr(settings, "VAPID_CLAIMS_EMAIL", "mailto:admin@noir-roast.makreev.ru")
        body = json.dumps(payload, ensure_ascii=False)

        for sub in subs:
            sub_info = {
                "endpoint": sub.endpoint,
                "keys": {
                    "p256dh": sub.p256dh,
                    "auth": sub.auth,
                },
            }
            # Отдельный dict на каждую подписку: pywebpush мутирует claims['aud'] на месте,
            # и при разных провайдерах (FCM + Apple + Mozilla) общий dict ломал бы 2-ю отправку.
            claims = {"sub": claims_email}
            try:
                webpush(
                    subscription_info=sub_info,
                    data=body,
                    vapid_private_key=vapid_instance,
                    vapid_claims=claims,
                    ttl=3600,
                    timeout=10,
                )
            except WebPushException as exc:
                status_code = getattr(exc.response, "status_code", None)
                if status_code in (404, 410):
                    sub.delete()
                else:
                    logger.warning("Ошибка Web Push для #%s: %s", order.order_number, exc)
            except Exception as exc:
                logger.warning("Ошибка Web Push для #%s: %s", order.order_number, exc)
    except Exception as exc:
        logger.warning("Не удалось отправить push по заказу %s: %s", order_id, exc)


def notify_order_status_push_async(order_id: int) -> None:
    """Отправляет Web Push в фоновом daemon-потоке."""
    thread = threading.Thread(target=_send_push_sync, args=(order_id,), daemon=True)
    thread.start()
