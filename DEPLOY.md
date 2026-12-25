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
