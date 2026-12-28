"""
Отправка уведомлений о новых заказах в Telegram-канал / чат через Bot API.

Использует только стандартную библиотеку (urllib), поэтому не требует доп. пакетов.
Отправка при создании заказа выполняется в фоновом daemon-потоке после commit,
чтобы не тормозить и не ломать оформление заказа гостем.
"""

from html import escape
import json
import logging
import re
import threading
import urllib.error
import urllib.request
from datetime import timedelta

from django.utils import timezone

from menu.models import CafeSettings
from .models import Order, OrderType

logger = logging.getLogger(__name__)


def _format_rub(value) -> str:
    num = int(round(float(value or 0)))
    return f"{num:,}".replace(",", " ") + " ₽"


def format_order_message(order: Order) -> str:
    """Формирует аккуратное HTML-сообщение с составом нового заказа."""
    if order.order_type == OrderType.DINE_IN:
        table = escape(order.table_number or "—")
        where_line = f"🪑 <b>За столом №{table}</b>"
    else:
        raw_pickup = (order.pickup_time or "Как можно скорее").strip()
        if not re.search(r"\b\d{1,2}:\d{2}\b", raw_pickup):
            match = re.search(r"через\s+(\d+)\s*мин", raw_pickup, flags=re.IGNORECASE)
            if match:
                minutes = int(match.group(1))
                if 0 <= minutes <= 240:
                    target_dt = timezone.localtime(order.created_at) + timedelta(minutes=minutes)
                    raw_pickup = f"к {target_dt.strftime('%H:%M')} (через {minutes} мин)"
        pickup = escape(raw_pickup)
        where_line = f"🥡 <b>С собой</b> · {pickup}"

    lines = [
        f"☕ <b>Новый заказ #{escape(order.order_number)}</b>",
        where_line,
        "",
    ]

    for item in order.items.all():
        name = escape(item.product_name)
        qty = f" × {item.quantity}" if item.quantity > 1 else ""
        line_sum = _format_rub(item.unit_price * item.quantity)
        lines.append(f"• {name}{qty} — <b>{line_sum}</b>")

        details = []
        if item.volume_ml:
            details.append(f"{item.volume_ml} мл")
        for mod in item.modifiers_snapshot or []:
            mod_name = str(mod.get("name", "")).strip()
            if mod_name:
                details.append(mod_name)
        if details:
            lines.append(f"  <i>{escape(', '.join(details))}</i>")

    if order.guest_comment:
        lines.append("")
        lines.append(f"💬 <i>{escape(order.guest_comment)}</i>")

    lines.append("")
    if order.promo_applied:
        lines.append("🎁 Применена промо-скидка")
    lines.append(f"💰 Итого: <b>{_format_rub(order.total_price)}</b>")
    return "\n".join(lines)


def send_telegram_message(bot_token: str, chat_id: str, html_text: str, timeout: int = 8) -> dict:
    """Отправляет сообщение в Telegram Bot API. Возвращает ответ API или кидает RuntimeError."""
    token = str(bot_token or "").strip()
    target_chat = str(chat_id or "").strip()
    if not token or not target_chat:
        raise RuntimeError("Не указан токен бота или ID чата/канала Telegram.")

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = json.dumps(
        {
            "chat_id": target_chat,
            "text": html_text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=payload,
        method="POST",
        headers={"Content-Type": "application/json"},
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            err_json = json.loads(body)
            desc = err_json.get("description", body)
        except Exception:
            desc = body
        raise RuntimeError(f"Telegram API ({exc.code}): {desc}") from exc
    except Exception as exc:
        raise RuntimeError(f"Не удалось связаться с Telegram API: {exc}") from exc

    if not data.get("ok"):
        raise RuntimeError(f"Telegram API: {data.get('description', 'неизвестная ошибка')}")
    return data


def _send_order_sync(order_id: int) -> None:
    try:
        cafe = CafeSettings.get_solo()
        if not cafe.telegram_notifications_enabled:
            return
        if not cafe.telegram_bot_token.strip() or not cafe.telegram_chat_id.strip():
            return
        order = Order.objects.prefetch_related("items").filter(pk=order_id).first()
        if order is None:
            return
        text = format_order_message(order)
        send_telegram_message(cafe.telegram_bot_token, cafe.telegram_chat_id, text)
    except Exception as exc:
        logger.warning("Ошибка отправки заказа #%s в Telegram: %s", order_id, exc)


def notify_new_order_async(order_id: int) -> None:
    """Запускает отправку уведомления в фоновом daemon-потоке."""
    thread = threading.Thread(target=_send_order_sync, args=(order_id,), daemon=True)
    thread.start()
