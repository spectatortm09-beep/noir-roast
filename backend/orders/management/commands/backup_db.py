"""
Безопасный онлайн-бэкап SQLite (через Connection.backup) с gzip-сжатием,
ротацией локальных копий (хранит последние 7) и отправкой файликом в Telegram.

Использование:
    python manage.py backup_db
    python manage.py backup_db --dry-run
    python manage.py backup_db --chat-id -1001234567890
"""

import gzip
import os
from pathlib import Path
import shutil
import sqlite3
import tempfile

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone
import requests

from menu.models import CafeSettings


class Command(BaseCommand):
    help = "Создаёт сжатый онлайн-бэкап db.sqlite3 и отправляет его в Telegram."

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Только создать локальный .sqlite3.gz без отправки в Telegram.",
        )
        parser.add_argument(
            "--chat-id",
            type=str,
            default="",
            help="Явный ID чата/канала Telegram для бэкапов (иначе берётся из настроек).",
        )
        parser.add_argument(
            "--keep",
            type=int,
            default=7,
            help="Сколько последних локальных копий хранить в backend/backups/.",
        )

    def handle(self, *args, **options):
        db_conf = settings.DATABASES["default"]
        if "sqlite" not in db_conf["ENGINE"]:
            self.stderr.write("Команда backup_db поддерживает только SQLite.")
            return

        db_path = Path(db_conf["NAME"])
        if not db_path.exists():
            self.stderr.write(f"Файл базы данных не найден: {db_path}")
            return
        if db_path.stat().st_size == 0:
            self.stderr.write(f"Файл базы данных пуст (0 байт): {db_path}")
            return

        backups_dir = Path(settings.BASE_DIR) / "backups"
        backups_dir.mkdir(parents=True, exist_ok=True)

        now_local = timezone.localtime(timezone.now())
        stamp = now_local.strftime("%Y-%m-%d_%H-%M")
        gz_path = backups_dir / f"noir_roast_{stamp}.sqlite3.gz"

        # Онлайн-снимок через SQLite backup API (корректно работает с WAL-режимом)
        with tempfile.NamedTemporaryFile(suffix=".sqlite3", delete=False) as tmp:
            tmp_path = Path(tmp.name)

        try:
            src_conn = sqlite3.connect(str(db_path))
            dst_conn = sqlite3.connect(str(tmp_path))
            try:
                src_conn.execute("SELECT name FROM sqlite_master LIMIT 1").fetchall()
                src_conn.backup(dst_conn)
                quick_check = dst_conn.execute("PRAGMA quick_check;").fetchone()
                if not quick_check or quick_check[0] != "ok":
                    raise sqlite3.DatabaseError(f"integrity check failed: {quick_check}")
                tables = dst_conn.execute(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table';"
                ).fetchone()[0]
                if tables == 0:
                    raise sqlite3.DatabaseError("empty schema (no tables)")
            finally:
                dst_conn.close()
                src_conn.close()

            with open(tmp_path, "rb") as f_in, gzip.open(gz_path, "wb", compresslevel=6) as f_out:
                shutil.copyfileobj(f_in, f_out)
        except sqlite3.DatabaseError as exc:
            gz_path.unlink(missing_ok=True)
            self.stderr.write(f"База данных повреждена или невалидна ({db_path}): {exc}")
            return
        finally:
            tmp_path.unlink(missing_ok=True)

        size_kb = gz_path.stat().st_size / 1024
        self.stdout.write(self.style.SUCCESS(f"Бэкап создан: {gz_path} ({size_kb:.1f} КБ)"))

        # Ротация локальных файлов
        keep = max(1, int(options.get("keep", 7)))
        existing = sorted(backups_dir.glob("noir_roast_*.sqlite3.gz"), reverse=True)
        for old_file in existing[keep:]:
            old_file.unlink(missing_ok=True)

        if options.get("dry_run"):
            self.stdout.write("dry-run: отправка в Telegram пропущена.")
            return

        cafe = CafeSettings.get_solo()
        token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip() or cafe.telegram_bot_token.strip()
        chat_id = (
            str(options.get("chat_id", "")).strip()
            or os.environ.get("TELEGRAM_BACKUP_CHAT_ID", "").strip()
            or cafe.telegram_chat_id.strip()
        )
        if not token or not chat_id:
            self.stderr.write("Не задан токен бота или ID чата Telegram — бэкап сохранён только локально.")
            return

        url = f"https://api.telegram.org/bot{token}/sendDocument"
        caption = (
            f"🗄 Бэкап БД {cafe.name}\n"
            f"Дата: {now_local.strftime('%d.%m.%Y %H:%M')}\n"
            f"Размер: {size_kb:.1f} КБ"
        )
        with open(gz_path, "rb") as doc:
            resp = requests.post(
                url,
                data={"chat_id": chat_id, "caption": caption},
                files={"document": (gz_path.name, doc, "application/gzip")},
                timeout=30,
            )
        if resp.status_code != 200 or not resp.json().get("ok"):
            self.stderr.write(f"Ошибка отправки бэкапа в Telegram: {resp.text}")
            return

        self.stdout.write(self.style.SUCCESS("Бэкап успешно отправлен в Telegram!"))
