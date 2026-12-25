from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from menu.models import CafeSettings, Category, Modifier, Product, PromoBanner, SubCategory
from orders.models import Order, OrderItem, OrderStatus, OrderType


DRINK_VOLUMES = [
    {"ml": 250, "price_delta": 0},
    {"ml": 350, "price_delta": 60},
    {"ml": 450, "price_delta": 110},
]

FILTER_VOLUMES = [
    {"ml": 250, "price_delta": 0},
    {"ml": 350, "price_delta": 50},
]

TEA_VOLUMES = [
    {"ml": 300, "price_delta": 0},
    {"ml": 450, "price_delta": 70},
]

# Проверенные прямые ссылки images.unsplash.com (будут проверены HTTP-запросом)
IMAGES = {
    "hero_winter_latte": "https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=1000&q=80",
    "raf_caramel": "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80",
    "bumble_orange": "https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=800&q=80",
    "spiced_cappuccino": "https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=800&q=80",
    "cappuccino": "https://images.unsplash.com/photo-1534778101976-62847782c213?auto=format&fit=crop&w=800&q=80",
    "latte": "https://images.unsplash.com/photo-1570968915860-54d5c301fa9f?auto=format&fit=crop&w=800&q=80",
    "flat_white": "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80",
    "americano": "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80",
    "pourover": "https://images.unsplash.com/photo-1498804103079-a6351b050096?auto=format&fit=crop&w=800&q=80",
    "filter_coffee": "https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=800&q=80",
    "decaf_cappuccino": "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80",
    "iced_latte": "https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=800&q=80",
    "matcha_latte": "https://images.unsplash.com/photo-1536256263959-770b48d82b0a?auto=format&fit=crop&w=800&q=80",
    "iced_matcha": "https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=800&q=80",
    "cocoa": "https://images.unsplash.com/photo-1542990253-0d0f5be5f0ed?auto=format&fit=crop&w=800&q=80",
    "sea_buckthorn_tea": "https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=800&q=80",
    "berry_tea": "https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=800&q=80",
    "croissant": "https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80",
    "almond_croissant": "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80",
    "syrniki": "https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?auto=format&fit=crop&w=800&q=80",
    "brioche_salmon": "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=800&q=80",
    "combo_morning": "https://images.unsplash.com/photo-1497935586351-b67a49e012bf?auto=format&fit=crop&w=900&q=80",
    "promo_1": "https://images.unsplash.com/photo-1447933601403-0c6688de566e?auto=format&fit=crop&w=900&q=80",
    "promo_2": "https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=900&q=80",
}


class Command(BaseCommand):
    help = "Наполняет базу данных демо-меню кофейни NOIR ROAST (идемпотентно)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--with-orders",
            action="store_true",
            help="Также создать несколько демо-заказов для экрана бариста.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        CafeSettings.objects.update_or_create(
            pk=1,
            defaults={
                "name": "NOIR ROAST",
                "address": "ул. Центральная, 14",
                "table_count": 10,
                "work_days": ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
                "open_time": "08:00",
                "close_time": "22:00",
                "working_hours": "Пн–Вс · 08:00 – 22:00",
                "is_open": True,
                "accent_color": "#2962FF",
            },
        )

        # Категории верхнего уровня
        categories_spec = [
            ("for-you", "тебе", 1),
            ("winter", "зима ✨", 2),
            ("coffee", "кофе", 3),
            ("non-coffee", "не кофе", 4),
            ("food", "еда", 5),
            ("combo", "комбо", 6),
        ]
        categories: dict[str, Category] = {}
        for slug, name, order in categories_spec:
            cat, _ = Category.objects.update_or_create(
                slug=slug,
                defaults={"name": name, "order": order},
            )
            categories[slug] = cat

        # Подкатегории
        subcategories_spec = [
            ("for-you", "popular", "хиты", 1),
            ("for-you", "promos", "акции", 2),
            ("winter", "seasonal", "авторский", 1),
            ("coffee", "classic", "классика", 1),
            ("coffee", "pour-over", "воронка", 2),
            ("coffee", "decaf", "без кофеина", 3),
            ("non-coffee", "matcha", "матча", 1),
            ("non-coffee", "cocoa", "какао", 2),
            ("non-coffee", "tea", "чай", 3),
            ("food", "bakery", "выпечка", 1),
            ("food", "breakfast", "завтраки", 2),
            ("combo", "sets", "наборы", 1),
        ]
        subcategories: dict[str, SubCategory] = {}
        for cat_slug, slug, name, order in subcategories_spec:
            sub, _ = SubCategory.objects.update_or_create(
                slug=slug,
                defaults={
                    "category": categories[cat_slug],
                    "name": name,
                    "order": order,
                },
            )
            subcategories[slug] = sub

        # 6 модификаторов
        modifiers_spec = [
            ("Овсяное молоко", Decimal("60.00"), 35, "grain"),
            ("Кокосовое молоко", Decimal("70.00"), 55, "coconut"),
            ("Соленая карамель", Decimal("50.00"), 65, "droplet"),
            ("Имбирный мусс", Decimal("80.00"), 75, "sparkles"),
            ("Доп. шот эспрессо", Decimal("70.00"), 5, "flame"),
            ("Без кофеина", Decimal("40.00"), 0, "moon"),
        ]
        modifiers: dict[str, Modifier] = {}
        for name, price_delta, calories_delta, icon_type in modifiers_spec:
            mod, _ = Modifier.objects.update_or_create(
                name=name,
                defaults={
                    "price_delta": price_delta,
                    "calories_delta": calories_delta,
                    "icon_type": icon_type,
                    "is_available": True,
                },
            )
            modifiers[name] = mod

        milk_coffee_mods = [
            "Овсяное молоко",
            "Кокосовое молоко",
            "Соленая карамель",
            "Имбирный мусс",
            "Доп. шот эспрессо",
            "Без кофеина",
        ]
        black_coffee_mods = ["Доп. шот эспрессо", "Без кофеина", "Соленая карамель"]
        decaf_mods = ["Овсяное молоко", "Кокосовое молоко", "Соленая карамель", "Имбирный мусс"]
        matcha_mods = ["Овсяное молоко", "Кокосовое молоко", "Соленая карамель"]
        tea_mods = ["Имбирный мусс"]

        # 22 реалистичных товара
        products_spec = [
            # ЗИМА ✨ (4)
            {
                "name": "Латте Имбирное печенье",
                "subcategory": "seasonal",
                "description": "Фирменный эспрессо, бархатное молоко, сироп пряного печенья и воздушный имбирный мусс сверху.",
                "price": Decimal("360.00"),
                "image_url": IMAGES["hero_winter_latte"],
                "badge_text": "хит",
                "is_hero_promo": True,
                "is_wide_card": True,
                "is_popular": True,
                "caffeine_mg": 85,
                "calories": 245,
                "proteins": Decimal("7.4"),
                "fats": Decimal("8.9"),
                "carbs": Decimal("33.5"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": milk_coffee_mods,
            },
            {
                "name": "Раф Солёная карамель & Хвоя",
                "subcategory": "seasonal",
                "description": "Сливочный раф на двойном эспрессо с домашней солёной карамелью и тонкой нотой сибирской пихты.",
                "price": Decimal("390.00"),
                "image_url": IMAGES["raf_caramel"],
                "badge_text": "зима",
                "is_popular": True,
                "caffeine_mg": 140,
                "calories": 310,
                "proteins": Decimal("6.2"),
                "fats": Decimal("17.5"),
                "carbs": Decimal("31.0"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": milk_coffee_mods,
            },
            {
                "name": "Бамбл Зимний апельсин",
                "subcategory": "seasonal",
                "description": "Тёплый слоистый микс свежевыжатого сицилийского апельсина, карамели и плотного эспрессо.",
                "price": Decimal("370.00"),
                "image_url": IMAGES["bumble_orange"],
                "badge_text": "",
                "caffeine_mg": 95,
                "calories": 195,
                "proteins": Decimal("1.8"),
                "fats": Decimal("0.5"),
                "carbs": Decimal("45.2"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": black_coffee_mods,
            },
            {
                "name": "Пряный капучино Корица",
                "subcategory": "seasonal",
                "description": "Классический капучино на бленде спешелти арабики с цейлонской корицей и мускатным орехом.",
                "price": Decimal("330.00"),
                "image_url": IMAGES["spiced_cappuccino"],
                "badge_text": "",
                "caffeine_mg": 90,
                "calories": 175,
                "proteins": Decimal("6.8"),
                "fats": Decimal("7.2"),
                "carbs": Decimal("19.5"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": milk_coffee_mods,
            },
            # КОФЕ — классика (4)
            {
                "name": "Капучино",
                "subcategory": "classic",
                "description": "Плотный эспрессо на зерне средней обжарки с глянцевой молочной пенкой и сладким послевкусием.",
                "price": Decimal("290.00"),
                "image_url": IMAGES["cappuccino"],
                "badge_text": "хит",
                "is_popular": True,
                "caffeine_mg": 90,
                "calories": 148,
                "proteins": Decimal("7.1"),
                "fats": Decimal("7.5"),
                "carbs": Decimal("12.4"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": milk_coffee_mods,
            },
            {
                "name": "Латте",
                "subcategory": "classic",
                "description": "Мягкий молочный напиток с деликатным балансом эспрессо и нежной микропены.",
                "price": Decimal("310.00"),
                "image_url": IMAGES["latte"],
                "badge_text": "",
                "caffeine_mg": 80,
                "calories": 172,
                "proteins": Decimal("8.2"),
                "fats": Decimal("8.4"),
                "carbs": Decimal("15.6"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": milk_coffee_mods,
            },
            {
                "name": "Флэт уайт",
                "subcategory": "classic",
                "description": "Двойной ристретто и тонкий слой бархатистого молока для насыщенного кофейного вкуса.",
                "price": Decimal("300.00"),
                "image_url": IMAGES["flat_white"],
                "badge_text": "",
                "is_popular": True,
                "caffeine_mg": 150,
                "calories": 128,
                "proteins": Decimal("5.9"),
                "fats": Decimal("6.3"),
                "carbs": Decimal("10.1"),
                "available_volumes": FILTER_VOLUMES,
                "modifiers": milk_coffee_mods,
            },
            {
                "name": "Американо",
                "subcategory": "classic",
                "description": "Чистый двойной эспрессо, разбавленный горячей водой — ноты тёмного шоколада и жареного фундука.",
                "price": Decimal("240.00"),
                "image_url": IMAGES["americano"],
                "badge_text": "",
                "caffeine_mg": 140,
                "calories": 10,
                "proteins": Decimal("0.3"),
                "fats": Decimal("0.1"),
                "carbs": Decimal("1.5"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": black_coffee_mods,
            },
            # КОФЕ — воронка (2)
            {
                "name": "Эфиопия Иргачефф V60",
                "subcategory": "pour-over",
                "description": "Ручное заваривание светлой обжарки: жасмин, бергамот, спелый персик и цитрусовая кислинка.",
                "price": Decimal("340.00"),
                "image_url": IMAGES["pourover"],
                "badge_text": "воронка",
                "caffeine_mg": 165,
                "calories": 5,
                "proteins": Decimal("0.2"),
                "fats": Decimal("0.0"),
                "carbs": Decimal("0.8"),
                "available_volumes": FILTER_VOLUMES,
                "modifiers": [],
            },
            {
                "name": "Кения АА фильтр-кофе",
                "subcategory": "pour-over",
                "description": "Яркий фильтр с нотами чёрной смородины, грейпфрута и красных ягод. Готов за 30 секунд.",
                "price": Decimal("290.00"),
                "image_url": IMAGES["filter_coffee"],
                "badge_text": "",
                "caffeine_mg": 170,
                "calories": 5,
                "proteins": Decimal("0.2"),
                "fats": Decimal("0.0"),
                "carbs": Decimal("0.9"),
                "available_volumes": FILTER_VOLUMES,
                "modifiers": ["Овсяное молоко", "Кокосовое молоко"],
            },
            # КОФЕ — без кофеина (2)
            {
                "name": "Декаф капучино",
                "subcategory": "decaf",
                "description": "Колумбийская арабика без кофеина (водная декофеинизация) с нежной молочной пеной.",
                "price": Decimal("320.00"),
                "image_url": IMAGES["decaf_cappuccino"],
                "badge_text": "без кофеина",
                "caffeine_mg": 4,
                "calories": 146,
                "proteins": Decimal("7.0"),
                "fats": Decimal("7.3"),
                "carbs": Decimal("12.2"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": decaf_mods,
            },
            {
                "name": "Айс-латте декаф",
                "subcategory": "decaf",
                "description": "Освежающий латте со льдом на зерне без кофеина — идеально на вечер без ущерба для сна.",
                "price": Decimal("340.00"),
                "image_url": IMAGES["iced_latte"],
                "badge_text": "без кофеина",
                "is_popular": True,
                "caffeine_mg": 4,
                "calories": 152,
                "proteins": Decimal("6.8"),
                "fats": Decimal("6.5"),
                "carbs": Decimal("14.9"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": decaf_mods,
            },
            # НЕ КОФЕ — матча (2)
            {
                "name": "Матча-латте",
                "subcategory": "matcha",
                "description": "Церемониальная японская матча из Удзи, взбитая бамбуковым венчиком с горячим молоком.",
                "price": Decimal("350.00"),
                "image_url": IMAGES["matcha_latte"],
                "badge_text": "хит",
                "is_popular": True,
                "caffeine_mg": 68,
                "calories": 165,
                "proteins": Decimal("7.8"),
                "fats": Decimal("6.9"),
                "carbs": Decimal("18.2"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": matcha_mods,
            },
            {
                "name": "Айс-матча кокос",
                "subcategory": "matcha",
                "description": "Слоистый освежающий напиток с церемониальной матчей, льдом и нежным кокосовым молоком.",
                "price": Decimal("380.00"),
                "image_url": IMAGES["iced_matcha"],
                "badge_text": "веган",
                "caffeine_mg": 65,
                "calories": 140,
                "proteins": Decimal("2.4"),
                "fats": Decimal("6.1"),
                "carbs": Decimal("17.8"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": matcha_mods,
            },
            # НЕ КОФЕ — какао (1)
            {
                "name": "Какао с маршмеллоу",
                "subcategory": "cocoa",
                "description": "Насыщенное бельгийское какао 22% на цельном молоке с горстью воздушных маршмеллоу.",
                "price": Decimal("330.00"),
                "image_url": IMAGES["cocoa"],
                "badge_text": "без кофеина",
                "caffeine_mg": 12,
                "calories": 285,
                "proteins": Decimal("9.4"),
                "fats": Decimal("10.8"),
                "carbs": Decimal("36.5"),
                "available_volumes": DRINK_VOLUMES,
                "modifiers": decaf_mods,
            },
            # НЕ КОФЕ — чай (2)
            {
                "name": "Чай облепиха & имбирь",
                "subcategory": "tea",
                "description": "Яркий согревающий сбор из протёртой облепихи, свежего корня имбиря, мёда и розмарина.",
                "price": Decimal("310.00"),
                "image_url": IMAGES["sea_buckthorn_tea"],
                "badge_text": "витамины",
                "caffeine_mg": 0,
                "calories": 120,
                "proteins": Decimal("0.6"),
                "fats": Decimal("1.1"),
                "carbs": Decimal("27.4"),
                "available_volumes": TEA_VOLUMES,
                "modifiers": tea_mods,
            },
            {
                "name": "Чай малина & мята",
                "subcategory": "tea",
                "description": "Лёгкий ягодный чай с цельной малиной, свежей мятой и долькой лайма без кофеина.",
                "price": Decimal("300.00"),
                "image_url": IMAGES["berry_tea"],
                "badge_text": "без кофеина",
                "caffeine_mg": 0,
                "calories": 95,
                "proteins": Decimal("0.5"),
                "fats": Decimal("0.2"),
                "carbs": Decimal("22.8"),
                "available_volumes": TEA_VOLUMES,
                "modifiers": tea_mods,
            },
            # ЕДА — выпечка (2)
            {
                "name": "Круассан сливочный",
                "subcategory": "bakery",
                "description": "Слоёное тесто на французском сливочном масле, выпекаем каждое утро до хрустящей корочки.",
                "price": Decimal("250.00"),
                "image_url": IMAGES["croissant"],
                "badge_text": "",
                "is_popular": True,
                "caffeine_mg": 0,
                "calories": 340,
                "proteins": Decimal("6.5"),
                "fats": Decimal("19.2"),
                "carbs": Decimal("35.4"),
                "available_volumes": [],
                "modifiers": [],
            },
            {
                "name": "Круассан миндальный",
                "subcategory": "bakery",
                "description": "Классический круассан с кремом франжипан, ромовой пропиткой и лепестками жареного миндаля.",
                "price": Decimal("290.00"),
                "image_url": IMAGES["almond_croissant"],
                "badge_text": "",
                "caffeine_mg": 0,
                "calories": 430,
                "proteins": Decimal("9.8"),
                "fats": Decimal("24.6"),
                "carbs": Decimal("42.1"),
                "available_volumes": [],
                "modifiers": [],
            },
            # ЕДА — завтраки (2)
            {
                "name": "Сырники со сметаной",
                "subcategory": "breakfast",
                "description": "Три нежных сырника из фермерского творога с ванилью, фермерской сметаной и ягодным соусом.",
                "price": Decimal("390.00"),
                "image_url": IMAGES["syrniki"],
                "badge_text": "протеин 28 г",
                "is_popular": True,
                "caffeine_mg": 0,
                "calories": 410,
                "proteins": Decimal("28.0"),
                "fats": Decimal("16.5"),
                "carbs": Decimal("34.2"),
                "available_volumes": [],
                "modifiers": [],
            },
            {
                "name": "Бриошь с лососем",
                "subcategory": "breakfast",
                "description": "Поджаренная бриошь, слабосолёный лосось, сливочный крем-чиз, авокадо и яйцо пашот.",
                "price": Decimal("460.00"),
                "image_url": IMAGES["brioche_salmon"],
                "badge_text": "протеин 24 г",
                "caffeine_mg": 0,
                "calories": 480,
                "proteins": Decimal("24.2"),
                "fats": Decimal("26.0"),
                "carbs": Decimal("36.5"),
                "available_volumes": [],
                "modifiers": [],
            },
            # КОМБО — наборы (1)
            {
                "name": "Комбо Утро NOIR",
                "subcategory": "sets",
                "description": "Капучино 350 мл на классическом молоке + тёплый сливочный круассан со скидкой 10%.",
                "price": Decimal("490.00"),
                "image_url": IMAGES["combo_morning"],
                "badge_text": "выгодно",
                "is_wide_card": True,
                "is_popular": True,
                "caffeine_mg": 90,
                "calories": 488,
                "proteins": Decimal("13.6"),
                "fats": Decimal("26.7"),
                "carbs": Decimal("47.8"),
                "available_volumes": DRINK_VOLUMES[:2],
                "modifiers": ["Овсяное молоко", "Кокосовое молоко", "Соленая карамель"],
            },
        ]

        for item in products_spec:
            mod_names = item["modifiers"]
            product, _ = Product.objects.update_or_create(
                name=item["name"],
                defaults={
                    "subcategory": subcategories[item["subcategory"]],
                    "description": item["description"],
                    "price": item["price"],
                    "image_url": item["image_url"],
                    "badge_text": item.get("badge_text", ""),
                    "is_hero_promo": item.get("is_hero_promo", False),
                    "is_wide_card": item.get("is_wide_card", False),
                    "is_popular": item.get("is_popular", False),
                    "in_stock": True,
                    "caffeine_mg": item["caffeine_mg"],
                    "calories": item["calories"],
                    "proteins": item["proteins"],
                    "fats": item["fats"],
                    "carbs": item["carbs"],
                    "available_volumes": item["available_volumes"],
                },
            )
            product.available_modifiers.set([modifiers[m] for m in mod_names])

        # 2 промо-баннера
        promos_spec = [
            {
                "title": "Скидка 15% на первый онлайн-заказ",
                "subtitle": "Включается прямо в корзине — без ввода кода",
                "image_url": IMAGES["promo_1"],
                "discount_percent": 15,
                "promo_code": "NOIR15",
                "is_active": True,
            },
            {
                "title": "Зимнее меню уже на баре ✨",
                "subtitle": "Имбирный мусс, хвоя и карамель до конца февраля",
                "image_url": IMAGES["promo_2"],
                "discount_percent": 0,
                "promo_code": "WINTER",
                "target_category": categories.get("winter"),
                "is_active": True,
            },
        ]
        for promo in promos_spec:
            PromoBanner.objects.update_or_create(
                title=promo["title"],
                defaults=promo,
            )

        if options.get("with_orders") and not Order.objects.exists():
            latte = Product.objects.get(name="Латте Имбирное печенье")
            syrniki = Product.objects.get(name="Сырники со сметаной")
            o1 = Order.objects.create(
                order_type=OrderType.DINE_IN,
                table_number="4",
                pickup_time="К столу",
                status=OrderStatus.NEW,
                guest_comment="Погорячее, пожалуйста",
                promo_applied=True,
                total_price=Decimal("425.00"),
            )
            OrderItem.objects.create(
                order=o1,
                product=latte,
                product_name=latte.name,
                volume_ml=350,
                modifiers_snapshot=[{"id": modifiers["Овсяное молоко"].id, "name": "Овсяное молоко", "price_delta": 60, "calories_delta": 35}],
                quantity=1,
                unit_price=Decimal("480.00"),
            )
            o2 = Order.objects.create(
                order_type=OrderType.TAKEAWAY,
                table_number="",
                pickup_time="Через 15 мин",
                status=OrderStatus.PREPARING,
                guest_comment="",
                promo_applied=False,
                total_price=Decimal("390.00"),
            )
            OrderItem.objects.create(
                order=o2,
                product=syrniki,
                product_name=syrniki.name,
                volume_ml=None,
                modifiers_snapshot=[],
                quantity=1,
                unit_price=Decimal("390.00"),
            )

        # Владелец по умолчанию для панели /admin (создаётся только если отсутствует)
        User = get_user_model()
        if not User.objects.filter(username="admin").exists():
            User.objects.create_superuser("admin", "admin@noirroast.local", "admin")

        self.stdout.write(
            self.style.SUCCESS(
                f"NOIR ROAST заполнен: категорий={Category.objects.count()}, "
                f"подкатегорий={SubCategory.objects.count()}, "
                f"модификаторов={Modifier.objects.count()}, "
                f"товаров={Product.objects.count()}, "
                f"баннеров={PromoBanner.objects.count()}."
            )
        )
