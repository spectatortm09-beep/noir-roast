#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/noir-roast"
cd "$APP_DIR"

echo "==> [1/4] Pull latest main..."
git fetch origin main
git reset --hard origin/main

echo "==> [2/4] Load env..."
if [ -f "$APP_DIR/.env" ]; then
  set -a
  source "$APP_DIR/.env"
  set +a
fi

echo "==> [3/4] Update Python backend & migrate..."
cd "$APP_DIR/backend"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi
.venv/bin/pip install --quiet -r requirements.txt
.venv/bin/python manage.py migrate --noinput

echo "==> [4/4] Restart Gunicorn..."
systemctl restart noir-roast
systemctl is-active --quiet noir-roast

echo "==> Deploy done! (frontend/dist uploaded from GitHub Actions)"
