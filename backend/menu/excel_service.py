"""
Сервис экспорта и импорта меню NOIR ROAST в формате Excel (.xlsx).

Поддерживает три листа:
- «Позиции»
- «Модификаторы»
- «Категории»

При импорте также работает с упрощёнными файлами, содержащими только лист «Позиции»:
недостающие категории, подкатегории и модификаторы создаются автоматически.
"""

from decimal import Decimal, InvalidOperation
from io import BytesIO
import json
import posixpath
import re
from typing import Any
from urllib.parse import urlparse
from xml.etree import ElementTree as ET
import zipfile

from django.conf import settings as dj_settings
from django.db import transaction
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.utils.exceptions import InvalidFileException

from .models import Category, Modifier, Product, SubCategory

MAX_EXCEL_BYTES = 3 * 1024 * 1024  # 3 МБ
MAX_EXCEL_UNCOMPRESSED_BYTES = 30 * 1024 * 1024  # 30 МБ (защита от zip-bomb)
MAX_EXCEL_ARCHIVE_ENTRIES = 500
MAX_EXCEL_ROWS = 2000
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _excel_safe(value: Any) -> Any:
    """Нейтрализует Excel Formula Injection в строковых ячейках при экспорте."""
    if isinstance(value, str) and value and value.startswith(_FORMULA_PREFIXES):
        return f"'{value}"
    return value


def validate_image_path_or_url_value(value: str) -> str:
    """Проверяет URL изображения: https:// (или http:// при DEBUG) либо /media/uploads/... без traversal."""
    raw = str(value or "").strip()
    if not raw:
        return raw
    if any(ch.isspace() or ord(ch) < 32 for ch in raw):
        raise ValueError("URL изображения не должен содержать пробелы или управляющие символы.")
    if "\\" in raw or ".." in raw:
        raise ValueError("Недопустимый путь изображения.")

    if raw.startswith("/"):
        if "?" in raw or "#" in raw:
            raise ValueError("Локальный путь изображения не должен содержать query/fragment.")
        normalized = posixpath.normpath(raw)
        if not normalized.startswith("/media/uploads/") or normalized != raw:
            raise ValueError("Локальное фото должно находиться в /media/uploads/.")
        return normalized

    parsed = urlparse(raw)
    allowed_schemes = ("https", "http") if dj_settings.DEBUG else ("https",)
    if parsed.scheme.lower() not in allowed_schemes or not parsed.netloc:
        hint = "https:// (или http:// в dev)" if dj_settings.DEBUG else "https://"
        raise ValueError(f"Укажи безопасную ссылку {hint} или загрузи файл с устройства.")
    if parsed.username or parsed.password:
        raise ValueError("Ссылка на изображение не должна содержать учётные данные.")
    return raw


def _validate_xlsx_archive(file_obj) -> None:
    """Проверяет целостность .xlsx ZIP-архива и защищает от zip-bomb."""
    if hasattr(file_obj, "seek"):
        file_obj.seek(0)
    try:
        with zipfile.ZipFile(file_obj) as zf:
            infos = zf.infolist()
            if len(infos) > MAX_EXCEL_ARCHIVE_ENTRIES:
                raise ValueError("Excel-файл содержит слишком много внутренних элементов.")
            total_size = sum(info.file_size for info in infos)
            if total_size > MAX_EXCEL_UNCOMPRESSED_BYTES:
                raise ValueError("Распакованный Excel-файл слишком большой (максимум 30 МБ).")
    except zipfile.BadZipFile as exc:
        raise ValueError("Файл повреждён или не является корректным .xlsx.") from exc
    finally:
        if hasattr(file_obj, "seek"):
            file_obj.seek(0)


TRANSLIT_MAP = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}


def make_slug(value: str, fallback: str = "item") -> str:
    """Формирует безопасный slug с транслитерацией кириллицы."""
    raw = str(value or "").strip().lower()
    transliterated = "".join(TRANSLIT_MAP.get(ch, ch) for ch in raw)
    slug = re.sub(r"[^a-z0-9]+", "-", transliterated).strip("-")
    return slug[:75] or fallback


def unique_slug(model_cls, base_slug: str, exclude_id: int | None = None) -> str:
    """Подбирает уникальный slug для указанной модели."""
    slug = base_slug[:75] or "item"
    candidate = slug
    counter = 2
    while True:
        qs = model_cls.objects.filter(slug=candidate)
        if exclude_id is not None:
            qs = qs.exclude(pk=exclude_id)
        if not qs.exists():
            return candidate
        suffix = f"-{counter}"
        candidate = f"{slug[: 75 - len(suffix)]}{suffix}"
        counter += 1


def _to_bool(value: Any, default: bool = False) -> bool:
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    s = str(value).strip().lower()
    if s in {"1", "true", "yes", "да", "y", "в наличии", "активен"}:
        return True
    if s in {"0", "false", "no", "нет", "n", "в стопе", "выкл"}:
        return False
    return default


def _to_decimal(value: Any, default: Decimal = Decimal("0")) -> Decimal:
    if value is None or str(value).strip() == "":
        return default
    raw = str(value).strip().replace(",", ".").replace("₽", "").replace(" ", "")
    try:
        dec = Decimal(raw)
    except InvalidOperation as exc:
        raise ValueError(f"Некорректное число: «{value}»") from exc
    if not dec.is_finite():
        raise ValueError(f"Некорректное число: «{value}»")
    return dec


def _to_int(value: Any, default: int = 0) -> int:
    if value is None or str(value).strip() == "":
        return default
    return int(round(float(_to_decimal(value, Decimal(default)))))


def _format_volumes(volumes: list | None) -> str:
    if not volumes:
        return ""
    parts = []
    for opt in volumes:
        ml = int(opt.get("ml", 0))
        delta = opt.get("price_delta", 0)
        parts.append(f"{ml}:{int(delta) if float(delta).is_integer() else delta}")
    return "; ".join(parts)


def _parse_volumes(value: Any) -> list[dict]:
    if value is None or str(value).strip() == "":
        return []
    raw = str(value).strip()
    dedup: dict[int, int | float] = {}

    if raw.startswith("["):
        data = json.loads(raw)
        if not isinstance(data, list):
            raise ValueError("Объёмы в JSON должны быть списком.")
        for opt in data:
            if not isinstance(opt, dict):
                raise ValueError("Каждый объём в JSON должен быть объектом.")
            ml_val = opt.get("ml")
            if isinstance(ml_val, bool):
                raise ValueError("Объём (мл) должен быть числом.")
            ml = int(ml_val)
            if ml <= 0:
                raise ValueError("Объём (мл) должен быть больше 0.")
            delta_dec = _to_decimal(opt.get("price_delta", 0), Decimal("0"))
            if delta_dec < 0:
                raise ValueError("Доплата за объём не может быть отрицательной.")
            delta = int(delta_dec) if delta_dec == int(delta_dec) else float(delta_dec)
            dedup[ml] = delta
        return [{"ml": ml, "price_delta": delta} for ml, delta in dedup.items()]

    for chunk in re.split(r"[;,]+", raw):
        token = chunk.strip()
        if not token:
            continue
        if ":" in token:
            ml_str, delta_str = token.split(":", 1)
            ml = int(ml_str.strip())
            delta_dec = _to_decimal(delta_str, Decimal("0"))
            if delta_dec < 0:
                raise ValueError("Доплата за объём не может быть отрицательной.")
            delta = int(delta_dec) if delta_dec == int(delta_dec) else float(delta_dec)
        else:
            ml = int(token)
            delta = 0
        if ml <= 0:
            raise ValueError("Объём (мл) должен быть больше 0.")
        dedup[ml] = delta
    return [{"ml": ml, "price_delta": delta} for ml, delta in dedup.items()]


class MenuExcelService:
    """Экспортирует и импортирует меню кофейни в формате .xlsx."""

    HEADER_FILL = PatternFill(start_color="1E2B4D", end_color="1E2B4D", fill_type="solid")
    HEADER_FONT = Font(color="FFFFFF", bold=True, size=11)
    HEADER_ALIGN = Alignment(horizontal="left", vertical="center", wrap_text=True)

    PRODUCT_HEADERS = [
        "ID",
        "Категория",
        "Подкатегория",
        "Название",
        "Описание",
        "Цена",
        "Бейдж",
        "Фото URL",
        "В наличии",
        "Популярное",
        "Широкая карточка",
        "Hero-промо",
        "Кофеин (мг)",
        "Ккал",
        "Белки",
        "Жиры",
        "Углеводы",
        "Объёмы (мл:доплата; ...)",
        "Модификаторы (через ;)",
    ]

    MODIFIER_HEADERS = [
        "ID",
        "Название",
        "Цена +",
        "Ккал +",
        "Иконка",
        "Доступен",
    ]

    CATEGORY_HEADERS = [
        "Категория",
        "Slug категории",
        "Порядок категории",
        "Подкатегория",
        "Slug подкатегории",
        "Порядок подкатегории",
    ]

    @classmethod
    def _style_sheet(cls, ws, col_widths: dict[int, int]):
        ws.row_dimensions[1].height = 28
        for col_idx in range(1, ws.max_column + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = cls.HEADER_FILL
            cell.font = cls.HEADER_FONT
            cell.alignment = cls.HEADER_ALIGN
            width = col_widths.get(col_idx, 16)
            ws.column_dimensions[get_column_letter(col_idx)].width = width
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = f"A1:{get_column_letter(ws.max_column)}{max(ws.max_row, 1)}"

    @classmethod
    def export_workbook(cls) -> BytesIO:
        """Собирает Excel-файл с текущим меню и возвращает поток байтов."""
        wb = Workbook()

        # Лист 1: Позиции
        ws_products = wb.active
        ws_products.title = "Позиции"
        ws_products.append(cls.PRODUCT_HEADERS)

        products = (
            Product.objects.select_related("subcategory", "subcategory__category")
            .prefetch_related("available_modifiers")
            .order_by("subcategory__category__order", "subcategory__order", "id")
        )
        for p in products:
            mod_names = "; ".join(m.name for m in p.available_modifiers.all())
            ws_products.append(
                [
                    _excel_safe(v)
                    for v in [
                        p.id,
                        p.subcategory.category.name,
                        p.subcategory.name,
                        p.name,
                        p.description,
                        float(p.price),
                        p.badge_text,
                        p.image_url,
                        "Да" if p.in_stock else "Нет",
                        "Да" if p.is_popular else "Нет",
                        "Да" if p.is_wide_card else "Нет",
                        "Да" if p.is_hero_promo else "Нет",
                        p.caffeine_mg,
                        p.calories,
                        float(p.proteins),
                        float(p.fats),
                        float(p.carbs),
                        _format_volumes(p.available_volumes),
                        mod_names,
                    ]
                ]
            )

        cls._style_sheet(
            ws_products,
            {
                1: 7, 2: 14, 3: 16, 4: 28, 5: 42, 6: 10, 7: 16, 8: 38,
                9: 12, 10: 12, 11: 16, 12: 12, 13: 12, 14: 9, 15: 9,
                16: 9, 17: 10, 18: 26, 19: 38,
            },
        )

        # Лист 2: Модификаторы
        ws_mods = wb.create_sheet("Модификаторы")
        ws_mods.append(cls.MODIFIER_HEADERS)
        for m in Modifier.objects.order_by("id"):
            ws_mods.append(
                [
                    _excel_safe(v)
                    for v in [
                        m.id,
                        m.name,
                        float(m.price_delta),
                        m.calories_delta,
                        m.icon_type,
                        "Да" if m.is_available else "Нет",
                    ]
                ]
            )
        cls._style_sheet(ws_mods, {1: 7, 2: 26, 3: 10, 4: 10, 5: 14, 6: 12})

        # Лист 3: Категории
        ws_cats = wb.create_sheet("Категории")
        ws_cats.append(cls.CATEGORY_HEADERS)
        for cat in Category.objects.prefetch_related("subcategories").order_by("order", "id"):
            subs = list(cat.subcategories.all().order_by("order", "id"))
            if not subs:
                ws_cats.append([_excel_safe(cat.name), _excel_safe(cat.slug), cat.order, "", "", ""])
            else:
                for sub in subs:
                    ws_cats.append(
                        [
                            _excel_safe(v)
                            for v in [cat.name, cat.slug, cat.order, sub.name, sub.slug, sub.order]
                        ]
                    )
        cls._style_sheet(ws_cats, {1: 18, 2: 18, 3: 18, 4: 20, 5: 20, 6: 20})

        buffer = BytesIO()
        wb.save(buffer)
        buffer.seek(0)
        return buffer

    @classmethod
    def _build_header_map(cls, sheet) -> dict[str, int]:
        header_map: dict[str, int] = {}
        first_row = next(sheet.iter_rows(min_row=1, max_row=1, values_only=True), ())
        for idx, cell_val in enumerate(first_row):
            if cell_val is None:
                continue
            key = str(cell_val).strip().lower()
            header_map[key] = idx
        return header_map

    @classmethod
    def _pick(cls, row: tuple, hmap: dict[str, int], *aliases: str, default=None):
        for alias in aliases:
            idx = hmap.get(alias.lower())
            if idx is not None and idx < len(row):
                return row[idx]
        return default

    @classmethod
    def import_workbook(cls, file_obj, mode: str = "upsert") -> dict:
        """
        Импортирует меню из .xlsx файла.
        mode="upsert": обновляет существующие позиции и добавляет новые.
        mode="replace": удаляет позиции, отсутствующие в файле (категории/модификаторы обновляет).
        """
        _validate_xlsx_archive(file_obj)
        try:
            wb = load_workbook(filename=file_obj, read_only=True, data_only=True)
        except (zipfile.BadZipFile, InvalidFileException, ET.ParseError, KeyError, OSError) as exc:
            raise ValueError("Файл повреждён или не является корректным .xlsx.") from exc

        stats = {
            "mode": mode,
            "categories_created": 0,
            "categories_updated": 0,
            "subcategories_created": 0,
            "subcategories_updated": 0,
            "modifiers_created": 0,
            "modifiers_updated": 0,
            "products_created": 0,
            "products_updated": 0,
            "products_deleted": 0,
            "errors": [],
        }

        try:
            with transaction.atomic():
                # 1. Лист «Категории» (если присутствует)
                cat_sheet = None
                for name in wb.sheetnames:
                    if name.strip().lower() in {"категории", "categories"}:
                        cat_sheet = wb[name]
                        break

                if cat_sheet is not None:
                    hmap = cls._build_header_map(cat_sheet)
                    for row_num, row in enumerate(cat_sheet.iter_rows(min_row=2, values_only=True), start=2):
                        if row_num > MAX_EXCEL_ROWS:
                            stats["errors"].append(f"Лист «Категории»: превышен лимит {MAX_EXCEL_ROWS} строк.")
                            break
                        if not row or all(v is None or str(v).strip() == "" for v in row):
                            continue
                        try:
                            cat_name = str(cls._pick(row, hmap, "категория", "category", default="") or "").strip()
                            if not cat_name:
                                continue
                            cat_slug_raw = str(cls._pick(row, hmap, "slug категории", "category_slug", default="") or "").strip()
                            cat_order = _to_int(cls._pick(row, hmap, "порядок категории", "category_order"), 0)

                            cat = None
                            if cat_slug_raw:
                                by_slug = Category.objects.filter(slug=cat_slug_raw).first()
                                if by_slug is not None and by_slug.name.strip().lower() != cat_name.lower():
                                    raise ValueError(
                                        f"Slug категории «{cat_slug_raw}» уже занят категорией «{by_slug.name}»."
                                    )
                                cat = by_slug
                            if cat is None:
                                cat = Category.objects.filter(name__iexact=cat_name).first()
                            if cat is None:
                                base = make_slug(cat_slug_raw or cat_name, "cat")
                                cat = Category.objects.create(
                                    name=cat_name,
                                    slug=unique_slug(Category, base),
                                    order=cat_order,
                                )
                                stats["categories_created"] += 1
                            else:
                                cat.name = cat_name
                                cat.order = cat_order
                                cat.save(update_fields=["name", "order"])
                                stats["categories_updated"] += 1

                            sub_name = str(cls._pick(row, hmap, "подкатегория", "subcategory", default="") or "").strip()
                            if sub_name:
                                sub_slug_raw = str(
                                    cls._pick(row, hmap, "slug подкатегории", "subcategory_slug", default="") or ""
                                ).strip()
                                sub_order = _to_int(cls._pick(row, hmap, "порядок подкатегории", "subcategory_order"), 0)

                                sub = None
                                if sub_slug_raw:
                                    by_slug = SubCategory.objects.select_related("category").filter(
                                        slug=sub_slug_raw
                                    ).first()
                                    if by_slug is not None and (
                                        by_slug.category_id != cat.id
                                        or by_slug.name.strip().lower() != sub_name.lower()
                                    ):
                                        raise ValueError(
                                            f"Slug подкатегории «{sub_slug_raw}» уже занят ({by_slug.category.name} → {by_slug.name})."
                                        )
                                    sub = by_slug
                                if sub is None:
                                    sub = SubCategory.objects.filter(category=cat, name__iexact=sub_name).first()
                                if sub is None:
                                    base_sub = make_slug(sub_slug_raw or sub_name, "sub")
                                    SubCategory.objects.create(
                                        category=cat,
                                        name=sub_name,
                                        slug=unique_slug(SubCategory, base_sub),
                                        order=sub_order,
                                    )
                                    stats["subcategories_created"] += 1
                                else:
                                    sub.category = cat
                                    sub.name = sub_name
                                    sub.order = sub_order
                                    sub.save(update_fields=["category", "name", "order"])
                                    stats["subcategories_updated"] += 1
                        except Exception as exc:
                            stats["errors"].append(f"Лист «Категории», строка {row_num}: {exc}")

                # 2. Лист «Модификаторы» (если присутствует)
                mod_sheet = None
                for name in wb.sheetnames:
                    if name.strip().lower() in {"модификаторы", "modifiers"}:
                        mod_sheet = wb[name]
                        break

                if mod_sheet is not None:
                    hmap = cls._build_header_map(mod_sheet)
                    for row_num, row in enumerate(mod_sheet.iter_rows(min_row=2, values_only=True), start=2):
                        if row_num > MAX_EXCEL_ROWS:
                            stats["errors"].append(f"Лист «Модификаторы»: превышен лимит {MAX_EXCEL_ROWS} строк.")
                            break
                        if not row or all(v is None or str(v).strip() == "" for v in row):
                            continue
                        try:
                            mod_name = str(cls._pick(row, hmap, "название", "name", default="") or "").strip()
                            if not mod_name:
                                continue
                            price_delta = _to_decimal(cls._pick(row, hmap, "цена +", "price_delta", "цена"), Decimal("0"))
                            if price_delta < 0:
                                raise ValueError("Надбавка к цене модификатора не может быть отрицательной.")
                            calories_delta = _to_int(cls._pick(row, hmap, "ккал +", "calories_delta", "ккал"), 0)
                            icon_type = str(cls._pick(row, hmap, "иконка", "icon_type", default="sparkles") or "sparkles").strip()
                            is_available = _to_bool(cls._pick(row, hmap, "доступен", "is_available"), True)

                            mod_id_raw = cls._pick(row, hmap, "id")
                            existing = None
                            if mod_id_raw not in (None, ""):
                                try:
                                    existing = Modifier.objects.filter(pk=int(mod_id_raw)).first()
                                except (ValueError, TypeError):
                                    existing = None
                            if existing is None:
                                existing = Modifier.objects.filter(name__iexact=mod_name).first()

                            if existing is None:
                                Modifier.objects.create(
                                    name=mod_name,
                                    price_delta=price_delta,
                                    calories_delta=calories_delta,
                                    icon_type=icon_type,
                                    is_available=is_available,
                                )
                                stats["modifiers_created"] += 1
                            else:
                                existing.name = mod_name
                                existing.price_delta = price_delta
                                existing.calories_delta = calories_delta
                                existing.icon_type = icon_type
                                existing.is_available = is_available
                                existing.save()
                                stats["modifiers_updated"] += 1
                        except Exception as exc:
                            stats["errors"].append(f"Лист «Модификаторы», строка {row_num}: {exc}")

                # 3. Лист «Позиции» (или первый лист по умолчанию)
                prod_sheet = None
                for name in wb.sheetnames:
                    if name.strip().lower() in {"позиции", "товары", "products", "меню", "menu"}:
                        prod_sheet = wb[name]
                        break
                if prod_sheet is None:
                    prod_sheet = wb.worksheets[0]

                hmap = cls._build_header_map(prod_sheet)
                touched_product_ids: set[int] = set()

                for row_num, row in enumerate(prod_sheet.iter_rows(min_row=2, values_only=True), start=2):
                    if row_num > MAX_EXCEL_ROWS:
                        stats["errors"].append(f"Лист «Позиции»: превышен лимит {MAX_EXCEL_ROWS} строк.")
                        break
                    if not row or all(v is None or str(v).strip() == "" for v in row):
                        continue
                    try:
                        prod_name = str(cls._pick(row, hmap, "название", "name", default="") or "").strip()
                        if not prod_name:
                            raise ValueError("Пустое название позиции.")

                        cat_name = str(cls._pick(row, hmap, "категория", "category", default="кофе") or "кофе").strip()
                        sub_name = str(cls._pick(row, hmap, "подкатегория", "subcategory", default="основное") or "основное").strip()

                        cat = Category.objects.filter(name__iexact=cat_name).first()
                        if cat is None:
                            next_order = Category.objects.count() + 1
                            cat = Category.objects.create(
                                name=cat_name,
                                slug=unique_slug(Category, make_slug(cat_name, "cat")),
                                order=next_order,
                            )
                            stats["categories_created"] += 1

                        sub = SubCategory.objects.filter(category=cat, name__iexact=sub_name).first()
                        if sub is None:
                            next_sub_order = cat.subcategories.count() + 1
                            sub = SubCategory.objects.create(
                                category=cat,
                                name=sub_name,
                                slug=unique_slug(SubCategory, make_slug(sub_name, "sub")),
                                order=next_sub_order,
                            )
                            stats["subcategories_created"] += 1

                        price = _to_decimal(cls._pick(row, hmap, "цена", "price"), Decimal("0"))
                        if price < 0:
                            raise ValueError("Цена не может быть отрицательной.")

                        description = str(cls._pick(row, hmap, "описание", "description", default="") or "").strip()
                        badge_text = str(cls._pick(row, hmap, "бейдж", "badge_text", default="") or "").strip()
                        image_url_raw = str(
                            cls._pick(
                                row,
                                hmap,
                                "фото url",
                                "image_url",
                                "фото",
                                default="https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80",
                            )
                            or "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80"
                        ).strip()
                        image_url = validate_image_path_or_url_value(image_url_raw)

                        in_stock = _to_bool(cls._pick(row, hmap, "в наличии", "in_stock"), True)
                        is_popular = _to_bool(cls._pick(row, hmap, "популярное", "is_popular"), False)
                        is_wide_card = _to_bool(cls._pick(row, hmap, "широкая карточка", "is_wide_card"), False)
                        is_hero_promo = _to_bool(cls._pick(row, hmap, "hero-промо", "is_hero_promo"), False)

                        caffeine_mg = max(0, _to_int(cls._pick(row, hmap, "кофеин (мг)", "caffeine_mg", "кофеин"), 0))
                        calories = max(0, _to_int(cls._pick(row, hmap, "ккал", "calories", "калории"), 0))
                        proteins = max(Decimal("0"), _to_decimal(cls._pick(row, hmap, "белки", "proteins"), Decimal("0")))
                        fats = max(Decimal("0"), _to_decimal(cls._pick(row, hmap, "жиры", "fats"), Decimal("0")))
                        carbs = max(Decimal("0"), _to_decimal(cls._pick(row, hmap, "углеводы", "carbs"), Decimal("0")))

                        volumes_raw = cls._pick(
                            row,
                            hmap,
                            "объёмы (мл:доплата; ...)",
                            "объемы (мл:доплата; ...)",
                            "available_volumes",
                            "объёмы",
                            "объемы",
                        )
                        available_volumes = _parse_volumes(volumes_raw)

                        prod_id_raw = cls._pick(row, hmap, "id")
                        product = None
                        if prod_id_raw not in (None, ""):
                            try:
                                product = Product.objects.filter(pk=int(prod_id_raw)).first()
                            except (ValueError, TypeError):
                                product = None
                        if product is None:
                            product = Product.objects.filter(name__iexact=prod_name).first()

                        fields = {
                            "subcategory": sub,
                            "name": prod_name,
                            "description": description,
                            "price": price,
                            "badge_text": badge_text,
                            "image_url": image_url,
                            "in_stock": in_stock,
                            "is_popular": is_popular,
                            "is_wide_card": is_wide_card,
                            "is_hero_promo": is_hero_promo,
                            "caffeine_mg": caffeine_mg,
                            "calories": calories,
                            "proteins": proteins,
                            "fats": fats,
                            "carbs": carbs,
                            "available_volumes": available_volumes,
                        }

                        if product is None:
                            product = Product.objects.create(**fields)
                            stats["products_created"] += 1
                        else:
                            for k, v in fields.items():
                                setattr(product, k, v)
                            product.save()
                            stats["products_updated"] += 1

                        # Привязка модификаторов
                        mods_raw = cls._pick(
                            row,
                            hmap,
                            "модификаторы (через ;)",
                            "модификаторы",
                            "modifiers",
                        )
                        if mods_raw is not None:
                            mod_objs = []
                            for mod_token in str(mods_raw).split(";"):
                                mname = mod_token.strip()
                                if not mname:
                                    continue
                                mod_obj = Modifier.objects.filter(name__iexact=mname).first()
                                if mod_obj is None:
                                    mod_obj = Modifier.objects.create(
                                        name=mname,
                                        price_delta=Decimal("0"),
                                        calories_delta=0,
                                        icon_type="sparkles",
                                        is_available=True,
                                    )
                                    stats["modifiers_created"] += 1
                                mod_objs.append(mod_obj)
                            product.available_modifiers.set(mod_objs)

                        touched_product_ids.add(product.id)
                    except Exception as exc:
                        stats["errors"].append(f"Лист «Позиции», строка {row_num}: {exc}")

                if mode == "replace" and touched_product_ids:
                    deleted_qs = Product.objects.exclude(id__in=touched_product_ids)
                    stats["products_deleted"] = deleted_qs.count()
                    deleted_qs.delete()
        finally:
            wb.close()

        return stats
