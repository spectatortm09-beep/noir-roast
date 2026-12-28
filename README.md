# NOIR ROAST

Full-stack mobile-first веб-приложение спешелти-кофейни в стиле Drinkit: гостевая витрина с онлайн-заказом и кастомизацией напитков, трекер статуса заказа в реальном времени и панель бариста со стоп-листом и звуковыми уведомлениями.

## Стек
- **Backend:** Python 3.11+, Django 5.2, Django REST Framework, `django-cors-headers`, SQLite (готов к PostgreSQL через переменные окружения `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`).
- **Frontend:** React 18, Vite, Tailwind CSS, Framer Motion, Lucide React, React Router DOM.

## Быстрый запуск

### 1. Backend (Django)
```bash
cd backend
python -m venv .venv

# Windows (PowerShell):
.venv\Scripts\activate
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
python manage.py migrate
python manage.py seed_data
python manage.py runserver
```

> Опционально: `python manage.py seed_data --with-orders` добавит пару тестовых заказов на экран бариста.

API поднимется на `http://127.0.0.1:8000/api/`:
- `GET /api/menu/` — настройки, дерево категорий/подкатегорий/товаров, промо-баннеры, модификаторы
- `POST /api/orders/` — создание заказа с серверным расчётом цены и скидки 15%
- `GET /api/orders/<order_number>/` — трекер статуса заказа для гостя
- `GET /api/staff/orders/` — очередь заказов для бариста
- `PATCH /api/staff/orders/<id>/status/` — смена статуса заказа
- `PATCH /api/staff/products/<id>/toggle-stock/` — мгновенное переключение стоп-листа

### 2. Frontend (React + Vite)
В отдельном терминале:
```bash
cd frontend
npm install
npm run dev
```

Фронт откроется на `http://localhost:5173`. В `frontend/vite.config.js` настроен прокси `/api` → `http://127.0.0.1:8000`, поэтому запросы работают без CORS-проблем локально (и аналогично за Nginx в проде):

```js
proxy: {
  '/api': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
}
```

## Страницы приложения
- `/` — витрина гостя (поддерживает QR-параметр `/?table=4` для автовыбора стола)
- `/order/:orderNumber` — живой трекер заказа (поллинг каждые 3 сек)
- `/staff` — экран бариста / администратора (канбан заказов, звуковой колокольчик Web Audio API, стоп-лист)
- `/admin` — панель владельца (логин по токену, обзор/выручка, CRUD по позициям, модификаторам, категориям, баннерам и настройкам кофейни, импорт и экспорт меню в Excel `.xlsx`)

> Демо-доступ в `/admin` (создаётся командой `seed_data`): логин `admin`, пароль `admin` (пока включён `OWNER_DEMO_AUTH=1`, вход открыт кнопкой демо-режима).

> **Чек-лист перед боевым запуском (вырубить демо-режим!):** перед реальной работой обязательно выставить `OWNER_DEMO_AUTH=0`, `DJANGO_DEBUG=0`, задать свой `DJANGO_SECRET_KEY`, сменить пароль `admin`, закрыть `/api/staff/*` авторизацией, увести Gunicorn с `User=root` на отдельного пользователя `noirroast`, включить `fail2ban` и шифрование + `cron` для `backup_db`. Полный список — в [DEPLOY.md](./DEPLOY.md).

## Проверка тестов бэкенда
```bash
cd backend
python manage.py test menu orders
```
