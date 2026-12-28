# Деплой NOIR ROAST на VPS (`noir-roast.makreev.ru`)

Разовая первичная настройка на VPS (выполнить один раз от `root`):

### 1. Клонировать проект и проверить Node.js
```bash
git clone https://github.com/spectatortm09-beep/noir-roast.git /var/www/noir-roast
cd /var/www/noir-roast
chmod +x deploy/deploy.sh
node -v || (curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs)
```

### 2. Создать `/var/www/noir-roast/.env`
```bash
cat <<'EOF' > /var/www/noir-roast/.env
DJANGO_DEBUG=0
DJANGO_SECRET_KEY=сгенерируй-длинную-случайную-строку
DJANGO_ALLOWED_HOSTS=noir-roast.makreev.ru,127.0.0.1,localhost
CORS_ALLOWED_ORIGINS=https://noir-roast.makreev.ru
CSRF_TRUSTED_ORIGINS=https://noir-roast.makreev.ru
EOF
```

### 3. Поднять бэкенд, заполнить демо-меню и собрать фронт
```bash
cd /var/www/noir-roast/backend
python3 -m venv .venv
.venv/bin/pip install --upgrade pip -r requirements.txt
set -a && source /var/www/noir-roast/.env && set +a
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_data

cd /var/www/noir-roast/frontend
npm ci
npm run build
```

> Включить WAL-режим SQLite (повышает параллельность чтения/записи):
> ```bash
> /var/www/noir-roast/backend/.venv/bin/python -c "import sqlite3; c=sqlite3.connect('/var/www/noir-roast/backend/db.sqlite3'); print(c.execute('PRAGMA journal_mode=WAL;').fetchall()); c.close()"
> ```

### 4. Включить systemd-сервис (Gunicorn)
```bash
cp /var/www/noir-roast/deploy/noir-roast.service /etc/systemd/system/noir-roast.service
systemctl daemon-reload
systemctl enable --now noir-roast
systemctl status noir-roast
```

### 5. Включить Nginx и выпустить SSL (Certbot)
```bash
cp /var/www/noir-roast/deploy/nginx-noir-roast.makreev.ru.conf /etc/nginx/sites-available/noir-roast.makreev.ru
ln -sf /etc/nginx/sites-available/noir-roast.makreev.ru /etc/nginx/sites-enabled/noir-roast.makreev.ru
nginx -t && systemctl reload nginx
certbot --nginx -d noir-roast.makreev.ru
```

### 6. Настроить автодеплой в GitHub Actions
В репозитории GitHub: **Settings → Secrets and variables → Actions → New repository secret**:
- `VPS_HOST` — IP адрес VPS
- `VPS_USER` — `root`
- `VPS_SSH_KEY` — приватный SSH-ключ (публичный должен быть в `/root/.ssh/authorized_keys` на VPS)
- `VPS_PORT` — (необязательно, по умолчанию `22`)

После этого каждый `git push origin main` сам прогоняет тесты бэка, собирает фронт и выкатывает свежую версию на `https://noir-roast.makreev.ru`.

> После первичного запуска зайди на `https://noir-roast.makreev.ru/admin` (`admin` / `admin`), смени пароль при необходимости и впиши токен/chat ID Telegram-бота в «Настройки кофейни» (база в `.gitignore`, поэтому токен на прод не уезжает сам).

---

## Чек-лист перед боевым запуском (вырубить демо-режим!)

Сейчас демо-доступ в `/admin` и открытый экран бариста `/api/staff/*` намеренно оставлены включёнными для показа. **Перед запуском на реальную кофейню обязательно выполни всё ниже:**

- [ ] **Выключить демо-авторизацию владельца:** добавить в `/var/www/noir-roast/.env` строку `OWNER_DEMO_AUTH=0` и перезапустить `systemctl restart noir-roast` (а также сменить дефолт в `backend/noir_roast/settings.py` на `"0"`).
- [ ] **Сменить пароль `admin`:** `python manage.py changepassword admin` (и убрать дефолтный пароль `"admin"` из `seed_data.py` / автосоздание в `owner_views.py`).
- [ ] **Закрыть `/api/staff/*` авторизацией:** добавить проверку прав (`IsAdminUser` или отдельную роль бариста / PIN-сессию) на `StaffOrderListView`, `StaffOrderStatusUpdateView` и `ToggleProductStockView`, а также сменить `DEFAULT_PERMISSION_CLASSES` в DRF с `AllowAny` на `IsAuthenticated`.
- [ ] **Проверить `.env` продакшена:**
  - `DJANGO_DEBUG=0` (отключает трассировки и `CORS_ALLOW_ALL_ORIGINS`)
  - длинный случайный `DJANGO_SECRET_KEY` (сгенерировать через `secrets.token_urlsafe(50)`)
  - строгий `DJANGO_ALLOWED_HOSTS` (без `*`)
  - явные `CORS_ALLOWED_ORIGINS` и `CSRF_TRUSTED_ORIGINS` (только `https://noir-roast.makreev.ru`)
- [ ] **Убрать `User=root` у Gunicorn:** создать системного пользователя `noirroast`, перевести `deploy/noir-roast.service` на `User=noirroast`, `UMask=027`, `NoNewPrivileges=true`, `ProtectSystem=strict`, `PrivateTmp=true`; выдать права записи только на `backend/media/`, `backend/backups/` и `db.sqlite3`, а на `backend/vapid_keys.json` — `chmod 600`.
- [ ] **Защитить SSH и CI/CD:** отказаться от `VPS_USER=root` в пользу отдельного deploy-пользователя с узким `sudo` на `systemctl restart noir-roast`; заменить `StrictHostKeyChecking=no` в `.github/workflows/deploy.yml` на проверку `known_hosts` из секрета; поставить `fail2ban` и `limit_req` в Nginx.
- [ ] **Шифровать и автоматизировать бэкапы:** настроить `cron` для `python manage.py backup_db` и шифровать архив (`age` / GPG) перед отправкой в Telegram (либо перенести бэкапы в приватный S3/object storage), т.к. дамп SQLite содержит хэши паролей, токены и токен TG-бота.
- [ ] **Усилить парсинг Excel и трекинг заказов:** добавить `defusedxml` в `requirements.txt` (защита от XML entity-атак в `.xlsx`), настроить `ScopedRateThrottle` в DRF и при необходимости заменить последовательные `A-101` в URL трекера на криптостойкий `tracking_token`.
- [ ] **Включить HTTPS-редирект и HSTS** в Nginx (после выпуска Certbot).
