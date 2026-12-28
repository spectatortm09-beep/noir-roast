import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  ChevronDown,
  Coffee,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderTree,
  Link2,
  LogOut,
  Pencil,
  Percent,
  Plus,
  QrCode,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { getOwnerToken, ownerApi, setOwnerToken } from '../api/ownerClient';
import { formatPrice, optimizeImageUrl } from '../utils/format';
import { applyAccentTheme } from '../utils/theme';
import { applyPageSeo } from '../utils/seo';
import ProductEditorModal from '../components/owner/ProductEditorModal';
import ExcelPanel from '../components/owner/ExcelPanel';
import TableQrModal from '../components/owner/TableQrModal';
import ImageUploadField from '../components/owner/ImageUploadField';

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) return '—';
  const total = Math.max(0, Math.round(Number(seconds)));
  if (total < 60) return `${total} сек`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins < 60) return secs > 0 ? `${mins} мин ${secs} сек` : `${mins} мин`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours} ч ${remMins} мин` : `${hours} ч`;
}

function getSpeedTone(seconds, goodLimit, warnLimit) {
  if (seconds === null || seconds === undefined) return 'text-white/50';
  if (seconds <= goodLimit) return 'text-emerald-400';
  if (seconds <= warnLimit) return 'text-amber-300';
  return 'text-rose-400';
}

const PERIOD_OPTIONS = [
  { key: 'today', label: 'Сегодня' },
  { key: '7d', label: '7 дней' },
  { key: '30d', label: '30 дней' },
  { key: 'all', label: 'Всё время' },
  { key: 'custom', label: 'Свой период' },
];

function toDateTimeLocalStr(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function getPresetRange(periodKey) {
  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 0, 0);
  const start = new Date(now);
  if (periodKey === 'today') {
    start.setHours(0, 0, 0, 0);
    return { from: toDateTimeLocalStr(start), to: toDateTimeLocalStr(end) };
  }
  if (periodKey === '7d') {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    return { from: toDateTimeLocalStr(start), to: toDateTimeLocalStr(end) };
  }
  if (periodKey === '30d') {
    start.setDate(start.getDate() - 29);
    start.setHours(0, 0, 0, 0);
    return { from: toDateTimeLocalStr(start), to: toDateTimeLocalStr(end) };
  }
  return { from: '', to: '' };
}

const ACCENT_PRESETS = [
  { hex: '#2962FF', label: 'Синий' },
  { hex: '#10B981', label: 'Изумруд' },
  { hex: '#E11D48', label: 'Вишня' },
  { hex: '#F59E0B', label: 'Янтарь' },
  { hex: '#8B5CF6', label: 'Лаванда' },
];

const MENU_SUBTABS = [
  { key: 'products', label: 'Позиции', desc: 'Блюда, напитки и цены', icon: Coffee },
  { key: 'modifiers', label: 'Модификаторы', desc: 'Молоко, сиропы, доп. шот', icon: Sparkles },
  { key: 'categories', label: 'Категории', desc: 'Разделы и подкатегории', icon: FolderTree },
];

const MENU_TAB_KEYS = new Set(MENU_SUBTABS.map((t) => t.key));

const PRIMARY_TABS = [
  { key: 'overview', label: 'Обзор', icon: BarChart3 },
  { key: 'menu-group', label: 'Меню', icon: UtensilsCrossed, isDropdown: true },
  { key: 'banners', label: 'Акции и баннеры', icon: Percent },
  { key: 'settings', label: 'Настройки кофейни', icon: Settings },
  { key: 'excel', label: 'Excel', icon: FileSpreadsheet },
];

const ICON_OPTIONS = [
  { value: 'grain', label: 'Зерно / Овсяное' },
  { value: 'coconut', label: 'Капля / Кокос' },
  { value: 'droplet', label: 'Сироп / Карамель' },
  { value: 'sparkles', label: 'Мусс / Авторское' },
  { value: 'flame', label: 'Шот / Крепость' },
  { value: 'moon', label: 'Декаф / Без кофеина' },
];

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function timeToHalfHours(timeStr, fallback = 16) {
  if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return fallback;
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallback;
  if (h === 23 && m >= 59) return 48;
  return Math.max(0, Math.min(48, h * 2 + (m >= 30 ? 1 : 0)));
}

function halfHoursToTime(val) {
  const clamped = Math.max(0, Math.min(48, Number(val) || 0));
  if (clamped === 48) return '23:59';
  const h = Math.floor(clamped / 2);
  const m = clamped % 2 === 1 ? '30' : '00';
  return `${String(h).padStart(2, '0')}:${m}`;
}

function formatWorkDaysPreview(days) {
  if (!Array.isArray(days) || days.length === 0) return 'Выходной';
  const ordered = WEEKDAYS.filter((d) => days.includes(d));
  if (ordered.length === 7) return 'Пн–Вс';
  const idxs = ordered.map((d) => WEEKDAYS.indexOf(d));
  const ranges = [];
  let start = idxs[0];
  let prev = idxs[0];
  for (let i = 1; i < idxs.length; i++) {
    if (idxs[i] === prev + 1) {
      prev = idxs[i];
    } else {
      ranges.push(
        start === prev
          ? WEEKDAYS[start]
          : prev === start + 1
          ? `${WEEKDAYS[start]}, ${WEEKDAYS[prev]}`
          : `${WEEKDAYS[start]}–${WEEKDAYS[prev]}`
      );
      start = prev = idxs[i];
    }
  }
  ranges.push(
    start === prev
      ? WEEKDAYS[start]
      : prev === start + 1
      ? `${WEEKDAYS[start]}, ${WEEKDAYS[prev]}`
      : `${WEEKDAYS[start]}–${WEEKDAYS[prev]}`
  );
  return ranges.join(', ');
}

export default function OwnerAdminPage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(null);

  // Форма логина (по умолчанию false — при сбое запроса не показываем демо-кнопку)
  const [demoAuthEnabled, setDemoAuthEnabled] = useState(false);
  const [authConfigLoaded, setAuthConfigLoaded] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  useEffect(() => {
    applyPageSeo({
      title: 'Панель владельца — NOIR ROAST',
      description: 'Управление меню, акциями и настройками заведения.',
      robots: 'noindex, nofollow',
      canonicalPath: '/admin',
    });
  }, []);

  // Данные админки
  const [activeTab, setActiveTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const initialRange = useMemo(() => getPresetRange('today'), []);
  const [statsPeriod, setStatsPeriod] = useState('today');
  const [statsDateFrom, setStatsDateFrom] = useState(initialRange.from);
  const [statsDateTo, setStatsDateTo] = useState(initialRange.to);
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [modifiers, setModifiers] = useState([]);
  const [products, setProducts] = useState([]);
  const [banners, setBanners] = useState([]);
  const [cafeSettings, setCafeSettings] = useState(null);
  const [savedSettingsSnapshot, setSavedSettingsSnapshot] = useState(null);
  const [tableCountInput, setTableCountInput] = useState('10');
  const [tgTokenInput, setTgTokenInput] = useState('');
  const [clearTgToken, setClearTgToken] = useState(false);

  const [toast, setToast] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [showBotToken, setShowBotToken] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [telegramTestStatus, setTelegramTestStatus] = useState(null); // { ok, msg }
  const [menuDropdownOpen, setMenuDropdownOpen] = useState(false);
  const [menuDropdownPos, setMenuDropdownPos] = useState({ top: 0, left: 0 });
  const menuBtnRef = React.useRef(null);
  const menuPopupRef = React.useRef(null);
  const modFormRef = React.useRef(null);
  const catFormRef = React.useRef(null);
  const subFormRef = React.useRef(null);
  const bannerFormRef = React.useRef(null);

  const scrollToForm = (ref) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    if (!menuDropdownOpen) return undefined;
    const handleOutside = (e) => {
      if (menuBtnRef.current?.contains(e.target) || menuPopupRef.current?.contains(e.target)) {
        return;
      }
      setMenuDropdownOpen(false);
    };
    const handleClose = () => setMenuDropdownOpen(false);
    const handleKey = (e) => {
      if (e.key === 'Escape') setMenuDropdownOpen(false);
    };
    window.addEventListener('pointerdown', handleOutside);
    window.addEventListener('resize', handleClose);
    window.addEventListener('scroll', handleClose, true);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuDropdownOpen]);

  const toggleMenuDropdown = () => {
    if (menuDropdownOpen) {
      setMenuDropdownOpen(false);
      return;
    }
    const rect = menuBtnRef.current?.getBoundingClientRect();
    if (rect) {
      const popupWidth = 250;
      const maxLeft = Math.max(12, window.innerWidth - popupWidth - 12);
      setMenuDropdownPos({
        top: rect.bottom + 8,
        left: Math.min(Math.max(12, rect.left), maxLeft),
      });
    }
    setMenuDropdownOpen(true);
  };

  // Фильтры позиций
  const [prodSearch, setProdSearch] = useState('');
  const [prodCategoryFilter, setProdCategoryFilter] = useState('all');
  const [editingProduct, setEditingProduct] = useState(null);
  const [productModalOpen, setProductModalOpen] = useState(false);

  // Форма модификатора
  const [modForm, setModForm] = useState({
    id: null,
    name: '',
    price_delta: 50,
    calories_delta: 0,
    icon_type: 'sparkles',
    is_available: true,
  });

  // Формы категорий и подкатегорий
  const [catForm, setCatForm] = useState({ id: null, name: '', slug: '', order: 0 });
  const [subForm, setSubForm] = useState({ id: null, category: '', name: '', slug: '', order: 0 });

  // Форма баннера
  const [bannerForm, setBannerForm] = useState({
    id: null,
    title: '',
    subtitle: '',
    image_url: '',
    discount_percent: 0,
    promo_code: '',
    target_category: '',
    is_active: true,
  });

  const notify = useCallback((msg) => {
    setToast(msg);
    window.clearTimeout(notify._t);
    notify._t = window.setTimeout(() => setToast(''), 2500);
  }, []);

  const loadStats = useCallback(
    async (overrides = {}) => {
      try {
        const st = await ownerApi.getStats({
          period: overrides.period ?? statsPeriod,
          dateFrom: overrides.dateFrom ?? statsDateFrom,
          dateTo: overrides.dateTo ?? statsDateTo,
        });
        setStats(st);
      } catch {
        // ignore silent stats refresh
      }
    },
    [statsPeriod, statsDateFrom, statsDateTo]
  );

  const statsQueryRef = React.useRef({
    period: 'today',
    dateFrom: '',
    dateTo: '',
  });
  statsQueryRef.current = {
    period: statsPeriod,
    dateFrom: statsDateFrom,
    dateTo: statsDateTo,
  };

  const loadAll = useCallback(async () => {
    const results = await Promise.allSettled([
      ownerApi.getStats(statsQueryRef.current),
      ownerApi.listCategories(),
      ownerApi.listSubCategories(),
      ownerApi.listModifiers(),
      ownerApi.listProducts(),
      ownerApi.listBanners(),
      ownerApi.getSettings(),
    ]);

    const rejected = results.filter((r) => r.status === 'rejected').map((r) => r.reason);
    const authErr = rejected.find((err) => err?.status === 401 || err?.status === 403);
    if (authErr) {
      setOwnerToken('');
      setUser(null);
      return;
    }

    const [stRes, catsRes, subsRes, modsRes, prodsRes, bansRes, setsRes] = results;
    if (stRes.status === 'fulfilled') setStats(stRes.value);
    if (catsRes.status === 'fulfilled') {
      setCategories(catsRes.value);
      setSubForm((prev) => ({
        ...prev,
        category: prev.category || (catsRes.value[0]?.id ? String(catsRes.value[0].id) : ''),
      }));
    }
    if (subsRes.status === 'fulfilled') setSubcategories(subsRes.value);
    if (modsRes.status === 'fulfilled') setModifiers(modsRes.value);
    if (prodsRes.status === 'fulfilled') setProducts(prodsRes.value);
    if (bansRes.status === 'fulfilled') setBanners(bansRes.value);
    if (setsRes.status === 'fulfilled') {
      const sets = setsRes.value;
      setCafeSettings(sets);
      setSavedSettingsSnapshot(sets);
      setTableCountInput(String(sets?.table_count ?? 10));
      if (sets?.accent_color) applyAccentTheme(sets.accent_color);
    }

    if (rejected.length > 0) {
      setErrorBanner(
        rejected[0]?.message || 'Часть данных админки не загрузилась. Попробуй обновить.'
      );
    } else {
      setErrorBanner('');
    }
  }, []);

  // Проверка сохранённого токена и режима демо-входа
  useEffect(() => {
    ownerApi
      .getAuthConfig()
      .then((cfg) => {
        if (typeof cfg?.demo_auth_enabled === 'boolean') {
          setDemoAuthEnabled(cfg.demo_auth_enabled);
        }
      })
      .catch(() => {})
      .finally(() => setAuthConfigLoaded(true));

    const token = getOwnerToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    ownerApi
      .me()
      .then((u) => {
        setUser(u);
      })
      .catch(() => {
        setOwnerToken('');
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (user) loadAll();
  }, [user, loadAll]);

  const parsedTableCount = useMemo(() => {
    const num = Number(tableCountInput);
    if (!Number.isFinite(num) || tableCountInput.trim() === '') return null;
    return Math.max(1, Math.min(100, Math.round(num)));
  }, [tableCountInput]);

  const isSettingsDirty = useMemo(() => {
    if (!cafeSettings || !savedSettingsSnapshot) return false;
    if (tgTokenInput.trim() || clearTgToken) return true;
    if (
      parsedTableCount !== null &&
      parsedTableCount !== Number(savedSettingsSnapshot.table_count ?? 10)
    ) {
      return true;
    }
    const keys = [
      'name',
      'address',
      'open_time',
      'close_time',
      'is_open',
      'accent_color',
      'yandex_maps_url',
      'dgis_url',
      'telegram_url',
      'instagram_url',
      'vk_url',
      'website_url',
      'review_url',
      'review_text',
      'telegram_notifications_enabled',
      'telegram_chat_id',
    ];
    for (const k of keys) {
      if ((cafeSettings[k] ?? '') !== (savedSettingsSnapshot[k] ?? '')) return true;
    }
    const curDays = (cafeSettings.work_days || WEEKDAYS).join(',');
    const savedDays = (savedSettingsSnapshot.work_days || WEEKDAYS).join(',');
    return curDays !== savedDays;
  }, [cafeSettings, savedSettingsSnapshot, tgTokenInput, clearTgToken, parsedTableCount]);

  const isDirtyTableCount = useMemo(() => {
    if (!savedSettingsSnapshot) return false;
    if (parsedTableCount === null) return false;
    return parsedTableCount !== Number(savedSettingsSnapshot.table_count ?? 10);
  }, [parsedTableCount, savedSettingsSnapshot]);

  // Предупреждение о несохранённых правках при закрытии вкладки
  useEffect(() => {
    if (!isSettingsDirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isSettingsDirty]);

  const handleResetSettings = () => {
    if (!savedSettingsSnapshot) return;
    setCafeSettings(savedSettingsSnapshot);
    setTableCountInput(String(savedSettingsSnapshot.table_count ?? 10));
    setTgTokenInput('');
    setClearTgToken(false);
    setTelegramTestStatus(null);
    if (savedSettingsSnapshot.accent_color) {
      applyAccentTheme(savedSettingsSnapshot.accent_color);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError('');
    try {
      const res = demoAuthEnabled
        ? await ownerApi.loginDemo()
        : await ownerApi.login(username.trim(), password);
      setOwnerToken(res.token);
      setUser(res.user);
      setPassword('');
    } catch (err) {
      setLoginError(err.message || 'Неверный логин или пароль.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await ownerApi.logout();
    } catch {
      // ignore
    }
    setOwnerToken('');
    setUser(null);
    setStats(null);
    setCategories([]);
    setSubcategories([]);
    setModifiers([]);
    setProducts([]);
    setBanners([]);
    setCafeSettings(null);
    setSavedSettingsSnapshot(null);
    setTgTokenInput('');
    setClearTgToken(false);
    setTelegramTestStatus(null);
    setErrorBanner('');
  };

  // --- CRUD Позиции ---
  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodCategoryFilter !== 'all' && String(p.category_id) !== prodCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.subcategory_name || '').toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q)
      );
    });
  }, [products, prodSearch, prodCategoryFilter]);

  const handleSaveProduct = async (payload, productId) => {
    if (productId) {
      await ownerApi.updateProduct(productId, payload);
      notify('Позиция обновлена');
    } else {
      await ownerApi.createProduct(payload);
      notify('Позиция добавлена в меню');
    }
    await loadAll();
  };

  const handleToggleProductStock = async (prod) => {
    try {
      await ownerApi.updateProduct(prod.id, { in_stock: !prod.in_stock });
      await loadAll();
      notify(!prod.in_stock ? 'Возвращено в наличие' : 'Отправлено в стоп-лист');
    } catch (err) {
      setErrorBanner(err.message || 'Не удалось изменить наличие позиции.');
    }
  };

  const handleDeleteProduct = async (prod) => {
    if (!window.confirm(`Удалить позицию «${prod.name}»?`)) return;
    try {
      await ownerApi.deleteProduct(prod.id);
      await loadAll();
      notify('Позиция удалена');
    } catch (err) {
      setErrorBanner(err.message || 'Не удалось удалить позицию.');
    }
  };

  // --- CRUD Модификаторы ---
  const resetModForm = () =>
    setModForm({
      id: null,
      name: '',
      price_delta: 50,
      calories_delta: 0,
      icon_type: 'sparkles',
      is_available: true,
    });

  const handleSaveModifier = async (e) => {
    e.preventDefault();
    if (!modForm.name.trim()) return;
    const payload = {
      name: modForm.name.trim(),
      price_delta: Number(modForm.price_delta) || 0,
      calories_delta: Number(modForm.calories_delta) || 0,
      icon_type: modForm.icon_type,
      is_available: Boolean(modForm.is_available),
    };
    try {
      if (modForm.id) {
        await ownerApi.updateModifier(modForm.id, payload);
        notify('Модификатор обновлён');
      } else {
        await ownerApi.createModifier(payload);
        notify('Модификатор создан');
      }
      resetModForm();
      await loadAll();
    } catch (err) {
      setErrorBanner(err.message);
    }
  };

  const handleDeleteModifier = async (mod) => {
    if (!window.confirm(`Удалить модификатор «${mod.name}»?`)) return;
    try {
      await ownerApi.deleteModifier(mod.id);
      await loadAll();
      notify('Модификатор удалён');
    } catch (err) {
      setErrorBanner(err.message || 'Не удалось удалить модификатор.');
    }
  };

  // --- CRUD Категории / Подкатегории ---
  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!catForm.name.trim()) return;
    const payload = {
      name: catForm.name.trim(),
      slug: catForm.slug.trim(),
      order: Number(catForm.order) || 0,
    };
    try {
      if (catForm.id) {
        await ownerApi.updateCategory(catForm.id, payload);
        notify('Категория обновлена');
      } else {
        await ownerApi.createCategory(payload);
        notify('Категория создана');
      }
      setCatForm({ id: null, name: '', slug: '', order: categories.length + 1 });
      await loadAll();
    } catch (err) {
      setErrorBanner(err.message);
    }
  };

  const handleDeleteCategory = async (cat) => {
    if (
      !window.confirm(
        `Удалить категорию «${cat.name}» вместе со всеми её подкатегориями и позициями?`
      )
    )
      return;
    try {
      await ownerApi.deleteCategory(cat.id);
      await loadAll();
      notify('Категория удалена');
    } catch (err) {
      setErrorBanner(err.message || 'Не удалось удалить категорию.');
    }
  };

  const handleSaveSubCategory = async (e) => {
    e.preventDefault();
    if (!subForm.name.trim() || !subForm.category) return;
    const payload = {
      category: Number(subForm.category),
      name: subForm.name.trim(),
      slug: subForm.slug.trim(),
      order: Number(subForm.order) || 0,
    };
    try {
      if (subForm.id) {
        await ownerApi.updateSubCategory(subForm.id, payload);
        notify('Подкатегория обновлена');
      } else {
        await ownerApi.createSubCategory(payload);
        notify('Подкатегория создана');
      }
      setSubForm({
        id: null,
        category: String(categories[0]?.id || ''),
        name: '',
        slug: '',
        order: 0,
      });
      await loadAll();
    } catch (err) {
      setErrorBanner(err.message);
    }
  };

  const handleDeleteSubCategory = async (sub) => {
    if (!window.confirm(`Удалить подкатегорию «${sub.name}» и все её позиции?`)) return;
    try {
      await ownerApi.deleteSubCategory(sub.id);
      await loadAll();
      notify('Подкатегория удалена');
    } catch (err) {
      setErrorBanner(err.message || 'Не удалось удалить подкатегорию.');
    }
  };

  // --- Настройки и Баннеры ---
  const handleToggleWorkDay = (day) => {
    setCafeSettings((prev) => {
      if (!prev) return prev;
      const current = Array.isArray(prev.work_days) ? prev.work_days : WEEKDAYS;
      const exists = current.includes(day);
      const nextDays = exists ? current.filter((d) => d !== day) : [...current, day];
      const ordered = WEEKDAYS.filter((d) => nextDays.includes(d));
      return { ...prev, work_days: ordered };
    });
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!cafeSettings) return;
    try {
      const safeTableCount = parsedTableCount ?? 10;
      const payload = {
        name: cafeSettings.name,
        address: cafeSettings.address,
        table_count: safeTableCount,
        work_days: Array.isArray(cafeSettings.work_days) ? cafeSettings.work_days : WEEKDAYS,
        open_time: cafeSettings.open_time || '08:00',
        close_time: cafeSettings.close_time || '22:00',
        is_open: Boolean(cafeSettings.is_open),
        accent_color: cafeSettings.accent_color || '#2962FF',
        yandex_maps_url: (cafeSettings.yandex_maps_url || '').trim(),
        dgis_url: (cafeSettings.dgis_url || '').trim(),
        telegram_url: (cafeSettings.telegram_url || '').trim(),
        instagram_url: (cafeSettings.instagram_url || '').trim(),
        vk_url: (cafeSettings.vk_url || '').trim(),
        website_url: (cafeSettings.website_url || '').trim(),
        review_url: (cafeSettings.review_url || '').trim(),
        review_text: (cafeSettings.review_text || '').trim(),
        telegram_notifications_enabled: Boolean(cafeSettings.telegram_notifications_enabled),
        telegram_chat_id: (cafeSettings.telegram_chat_id || '').trim(),
      };
      // Токен write_only: шлём только если пользователь ввёл новый или явно нажал «Очистить»
      if (clearTgToken) {
        payload.clear_telegram_bot_token = true;
      } else if (tgTokenInput.trim()) {
        payload.telegram_bot_token = tgTokenInput.trim();
      }
      const updated = await ownerApi.updateSettings(payload);
      setCafeSettings(updated);
      setSavedSettingsSnapshot(updated);
      setTableCountInput(String(updated.table_count ?? safeTableCount));
      setTgTokenInput('');
      setClearTgToken(false);
      applyAccentTheme(updated.accent_color);
      setErrorBanner('');
      notify('Настройки сохранены');
    } catch (err) {
      setErrorBanner(err.message || 'Не удалось сохранить настройки.');
    }
  };

  const handleTestTelegram = async () => {
    if (!cafeSettings || testingTelegram) return;
    setTestingTelegram(true);
    setTelegramTestStatus(null);
    try {
      await ownerApi.testTelegram(
        tgTokenInput.trim(),
        (cafeSettings.telegram_chat_id || '').trim()
      );
      setTelegramTestStatus({
        ok: true,
        msg: 'Тестовое сообщение отправлено в Telegram!',
      });
    } catch (err) {
      setTelegramTestStatus({
        ok: false,
        msg: err.message || 'Не удалось отправить сообщение.',
      });
    } finally {
      setTestingTelegram(false);
    }
  };

  const handleSaveBanner = async (e) => {
    e.preventDefault();
    if (!bannerForm.title.trim()) return;
    const payload = {
      title: bannerForm.title.trim(),
      subtitle: bannerForm.subtitle.trim(),
      image_url:
        bannerForm.image_url.trim() ||
        'https://images.unsplash.com/photo-1447933601403-0c6688de566e?auto=format&fit=crop&w=900&q=80',
      discount_percent: Number(bannerForm.discount_percent) || 0,
      promo_code: bannerForm.promo_code.trim(),
      target_category: bannerForm.target_category ? Number(bannerForm.target_category) : null,
      is_active: Boolean(bannerForm.is_active),
    };
    try {
      if (bannerForm.id) {
        await ownerApi.updateBanner(bannerForm.id, payload);
        notify('Баннер обновлён');
      } else {
        await ownerApi.createBanner(payload);
        notify('Баннер создан');
      }
      setBannerForm({
        id: null,
        title: '',
        subtitle: '',
        image_url: '',
        discount_percent: 0,
        promo_code: '',
        target_category: '',
        is_active: true,
      });
      await loadAll();
    } catch (err) {
      setErrorBanner(err.message);
    }
  };

  const handleDeleteBanner = async (b) => {
    if (!window.confirm(`Удалить баннер «${b.title}»?`)) return;
    try {
      await ownerApi.deleteBanner(b.id);
      await loadAll();
      notify('Баннер удалён');
    } catch (err) {
      setErrorBanner(err.message || 'Не удалось удалить баннер.');
    }
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] text-white/50">
        Загрузка...
      </div>
    );
  }

  // Экран входа
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-[390px] rounded-[28px] border border-white/10 bg-[#141416] p-7 shadow-2xl"
        >
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/20 text-accent-soft">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-[20px] font-extrabold text-white">NOIR ROAST</h1>
              <p className="text-[12.5px] text-white/45">Панель владельца и администратора</p>
            </div>
          </div>

          {loginError && (
            <div className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-[13px] text-rose-200">
              {loginError}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[12px] text-white/55">Логин</label>
              <input
                type="text"
                autoComplete="username"
                disabled={demoAuthEnabled}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={
                  demoAuthEnabled ? 'Тут будет вводиться логин' : 'admin'
                }
                className="h-11 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3.5 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none disabled:opacity-60 sm:text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] text-white/60">Пароль</label>
              <input
                type="password"
                autoComplete="current-password"
                disabled={demoAuthEnabled}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  demoAuthEnabled ? 'Тут будет вводиться пароль' : '••••••••'
                }
                className="h-11 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3.5 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none disabled:opacity-60 sm:text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loggingIn || !authConfigLoaded}
            className="mt-5 flex w-full items-center justify-center rounded-full bg-accent py-3 text-[14.5px] font-bold text-accent-fg shadow-[0_8px_24px_var(--accent-glow)] hover:bg-accent-hover disabled:opacity-50"
          >
            {!authConfigLoaded
              ? 'Загрузка...'
              : loggingIn
              ? 'Входим...'
              : demoAuthEnabled
              ? 'Войти (демо-режим)'
              : 'Войти'}
          </button>

          {demoAuthEnabled && (
            <p className="mt-3.5 text-center text-[11.5px] leading-snug text-white/55">
              Демо-режим: вход открыт без логина и пароля. Перед запуском на реальную точку
              выключим флагом <code className="text-white/75">OWNER_DEMO_AUTH=0</code>.
            </p>
          )}

          <div className="mt-5 flex justify-center gap-4 border-t border-white/[0.06] pt-4 text-[12.5px] text-white/50">
            <Link to="/" className="hover:text-white">
              Витрина
            </Link>
            <Link to="/staff" className="hover:text-white">
              Экран бариста
            </Link>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white">
      {/* Шапка */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0A0A0A]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/20 text-accent-soft">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-[18px] font-extrabold tracking-tight">
                {cafeSettings?.name || 'NOIR ROAST'} · Админка
              </h1>
              <p className="text-[11.5px] text-white/45">Владелец: {user.username}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/staff"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#161618] px-3.5 text-[12.5px] font-semibold text-white/85 hover:text-white"
            >
              Бариста
            </Link>
            <Link
              to="/"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#161618] px-3.5 text-[12.5px] font-semibold text-white/85 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Витрина
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Выйти"
              aria-label="Выйти из админки"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.12] bg-[#161618] text-white/65 hover:border-rose-500/40 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Навигация вкладок */}
        <div className="no-scrollbar mx-auto flex max-w-[1440px] items-center gap-1.5 overflow-x-auto border-t border-white/[0.06] px-4 py-2 sm:px-6">
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            if (tab.isDropdown) {
              const isMenuActive = MENU_TAB_KEYS.has(activeTab);
              const activeSub = MENU_SUBTABS.find((s) => s.key === activeTab);
              return (
                <button
                  key={tab.key}
                  ref={menuBtnRef}
                  type="button"
                  onClick={toggleMenuDropdown}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-bold transition ${
                    isMenuActive || menuDropdownOpen
                      ? 'bg-white text-[#0A0A0A]'
                      : 'text-white/60 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{activeSub ? `Меню · ${activeSub.label}` : 'Меню'}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      menuDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              );
            }

            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setMenuDropdownOpen(false);
                  setActiveTab(tab.key);
                }}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-bold transition ${
                  active
                    ? 'bg-white text-[#0A0A0A]'
                    : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
                {tab.key === 'settings' && isSettingsDirty && (
                  <span
                    className="h-2 w-2 rounded-full bg-amber-400"
                    title="Есть несохранённые изменения"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Выпадающее меню «Меню» (fixed, чтобы не обрезалось горизонтальным скроллом) */}
        {menuDropdownOpen && (
          <div
            ref={menuPopupRef}
            style={{ top: menuDropdownPos.top, left: menuDropdownPos.left }}
            className="fixed z-50 w-[250px] overflow-hidden rounded-[20px] border border-white/15 bg-[#141418] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.85)]"
          >
            {MENU_SUBTABS.map((sub) => {
              const SubIcon = sub.icon;
              const isSelected = activeTab === sub.key;
              return (
                <button
                  key={sub.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(sub.key);
                    setMenuDropdownOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition ${
                    isSelected
                      ? 'bg-accent/20 text-white'
                      : 'text-white/75 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      isSelected ? 'bg-accent text-accent-fg' : 'bg-white/[0.06] text-white/65'
                    }`}
                  >
                    <SubIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold leading-tight">{sub.label}</div>
                    <div className="text-[11px] text-white/45">{sub.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {errorBanner && (
          <div className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-2.5 text-[13px] text-rose-200">
            {errorBanner}
          </div>
        )}

        {/* 1. ОБЗОР */}
        {activeTab === 'overview' && !stats && (
          <div className="space-y-3.5">
            <div className="h-14 animate-pulse rounded-[18px] bg-[#161618]" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-[18px] bg-[#161618]" />
              ))}
            </div>
            <div className="grid gap-3.5 lg:grid-cols-2">
              <div className="h-56 animate-pulse rounded-[20px] bg-[#161618]" />
              <div className="h-56 animate-pulse rounded-[20px] bg-[#161618]" />
            </div>
          </div>
        )}

        {activeTab === 'overview' && stats && (
          <div className="space-y-3.5">
            {/* Панель: Период статистики (фиксированная высота, без дёргания) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[18px] border border-white/[0.08] bg-[#161618] px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                  Период статистики
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PERIOD_OPTIONS.map((opt) => {
                    const active = statsPeriod === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setStatsPeriod(opt.key);
                          if (opt.key === 'custom') {
                            const fallback =
                              statsDateFrom || statsDateTo
                                ? { from: statsDateFrom, to: statsDateTo }
                                : getPresetRange('today');
                            setStatsDateFrom(fallback.from);
                            setStatsDateTo(fallback.to);
                            loadStats({
                              period: 'custom',
                              dateFrom: fallback.from,
                              dateTo: fallback.to,
                            });
                          } else {
                            const range = getPresetRange(opt.key);
                            setStatsDateFrom(range.from);
                            setStatsDateTo(range.to);
                            loadStats({ period: opt.key, dateFrom: '', dateTo: '' });
                          }
                        }}
                        className={`rounded-full px-3 py-1 text-[12px] font-bold transition ${
                          active
                            ? 'bg-accent text-accent-fg shadow-[0_3px_12px_var(--accent-glow)]'
                            : 'bg-[#0E0E10] text-white/65 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Поля даты и времени всегда вёрстке — блок никогда не прыгает */}
              <div
                className={`flex flex-wrap items-center gap-1.5 transition-opacity ${
                  statsPeriod === 'custom' ? 'opacity-100' : 'opacity-65 hover:opacity-100'
                }`}
              >
                <input
                  type="datetime-local"
                  value={statsDateFrom}
                  aria-label="Начало периода"
                  onChange={(e) => {
                    const val = e.target.value;
                    setStatsPeriod('custom');
                    setStatsDateFrom(val);
                    loadStats({ period: 'custom', dateFrom: val, dateTo: statsDateTo });
                  }}
                  className="h-9 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-2.5 text-[12.5px] text-white [color-scheme:dark] focus:border-accent focus:outline-none"
                />
                <span className="text-white/50">—</span>
                <input
                  type="datetime-local"
                  value={statsDateTo}
                  aria-label="Конец периода"
                  onChange={(e) => {
                    const val = e.target.value;
                    setStatsPeriod('custom');
                    setStatsDateTo(val);
                    loadStats({ period: 'custom', dateFrom: statsDateFrom, dateTo: val });
                  }}
                  className="h-9 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-2.5 text-[12.5px] text-white [color-scheme:dark] focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {/* Верхние KPI: Выручка / Средний чек / Заказов за период / Активных */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[18px] border border-white/[0.08] bg-[#161618] px-4 py-3.5 tabular-nums">
                <div className="text-[11.5px] text-white/55">
                  Выручка · {PERIOD_OPTIONS.find((p) => p.key === statsPeriod)?.label}
                </div>
                <div className="mt-1 text-[26px] font-extrabold leading-tight text-white">
                  {formatPrice(stats.revenue)}
                </div>
                <div className="mt-1 text-[11.5px] text-white/50">
                  За всё время: {formatPrice(stats.total_revenue)}
                </div>
              </div>

              <div className="rounded-[18px] border border-white/[0.08] bg-[#161618] px-4 py-3.5 tabular-nums">
                <div className="text-[11.5px] text-white/55">Средний чек</div>
                <div className="mt-1 text-[26px] font-extrabold leading-tight text-white">
                  {formatPrice(stats.avg_check)}
                </div>
                <div className="mt-1 text-[11.5px] text-white/50">
                  За период: {PERIOD_OPTIONS.find((p) => p.key === statsPeriod)?.label}
                </div>
              </div>

              <div className="rounded-[18px] border border-white/[0.08] bg-[#161618] px-4 py-3.5 tabular-nums">
                <div className="text-[11.5px] text-white/55">Заказов за период</div>
                <div className="mt-1 text-[26px] font-extrabold leading-tight text-white">
                  {stats.orders_count}
                </div>
                <div className="mt-1 text-[11.5px] text-white/60">
                  На вынос: <strong className="text-white">{stats.takeaway_orders_count ?? 0}</strong>
                  {' · '}
                  За столом: <strong className="text-white">{stats.dine_in_orders_count ?? 0}</strong>
                </div>
              </div>

              <div className="rounded-[18px] border border-white/[0.08] bg-[#161618] px-4 py-3.5 tabular-nums">
                <div className="text-[11.5px] text-white/55">Активных заказов</div>
                <div className="mt-1 text-[26px] font-extrabold leading-tight text-accent-soft">
                  {stats.active_orders_count}
                </div>
                <div className="mt-1 text-[11.5px] text-white/55">
                  Нов.: <strong className="text-white">{stats.active_new_count ?? 0}</strong>
                  {' · '}
                  В раб.: <strong className="text-amber-300">{stats.active_preparing_count ?? 0}</strong>
                  {' · '}
                  Гот.: <strong className="text-emerald-400">{stats.active_ready_count ?? 0}</strong>
                </div>
              </div>
            </div>

            {/* Компактная полоска состава меню */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-[16px] border border-white/[0.08] bg-[#161618] px-4 py-2.5 text-[13px]">
              <div className="flex items-center gap-2">
                <span className="text-white/45">Позиций в меню:</span>
                <strong className="text-[15px] font-extrabold text-white">
                  {stats.products_total}
                </strong>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    stats.products_out_of_stock > 0
                      ? 'bg-rose-500/15 text-rose-400'
                      : 'bg-emerald-500/10 text-emerald-400'
                  }`}
                >
                  стоп-лист: {stats.products_out_of_stock}
                </span>
              </div>

              <span className="hidden h-4 w-px bg-white/10 sm:inline-block" />

              <div className="flex items-center gap-2">
                <span className="text-white/45">Модификаторов:</span>
                <strong className="text-[15px] font-extrabold text-white">
                  {stats.modifiers_total}
                </strong>
              </div>

              <span className="hidden h-4 w-px bg-white/10 sm:inline-block" />

              <div className="flex items-center gap-2">
                <span className="text-white/45">Категорий:</span>
                <strong className="text-[15px] font-extrabold text-white">
                  {stats.categories_total}
                </strong>
              </div>
            </div>

            <div className="grid gap-3.5 lg:grid-cols-2">
              <div className="rounded-[20px] border border-white/[0.08] bg-[#161618] p-4">
                <h2 className="mb-3 text-[15px] font-bold text-white">Топ-5 заказываемых позиций</h2>
                {stats.top_products?.length > 0 ? (
                  <div className="space-y-1.5">
                    {stats.top_products.map((item, idx) => (
                      <div
                        key={item.product_name}
                        className="flex items-center justify-between rounded-xl bg-[#0E0E10] px-3.5 py-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent/20 text-[11px] font-bold text-accent-soft">
                            {idx + 1}
                          </span>
                          <span className="text-[13.5px] font-semibold text-white">
                            {item.product_name}
                          </span>
                        </div>
                        <span className="text-[12.5px] font-bold text-white/70">
                          {item.total_qty} шт.
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13px] text-white/55">Пока недостаточно заказов для топа.</p>
                )}
              </div>

              <div className="rounded-[20px] border border-white/[0.08] bg-[#161618] p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent-soft">
                      <Timer className="h-3.5 w-3.5" />
                    </span>
                    <h2 className="text-[15px] font-bold text-white">Скорость обслуживания</h2>
                  </div>
                  <span className="text-[11px] text-white/50">среднее время</span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-xl bg-[#0E0E10] px-3.5 py-2.5">
                    <div>
                      <div className="text-[13px] font-semibold text-white">
                        До начала готовки
                      </div>
                      <div className="text-[11px] text-white/50">
                        {stats.preparing_sample_count > 0
                          ? `принят → в работе · по ${stats.preparing_sample_count} зак.`
                          : 'появится после перевода заказа в работу'}
                      </div>
                    </div>
                    <div
                      className={`shrink-0 text-[17px] font-extrabold ${getSpeedTone(
                        stats.avg_to_preparing_sec,
                        120,
                        300
                      )}`}
                    >
                      {formatDuration(stats.avg_to_preparing_sec)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-[#0E0E10] px-3.5 py-2.5">
                    <div>
                      <div className="text-[13px] font-semibold text-white">
                        Время приготовления
                      </div>
                      <div className="text-[11px] text-white/50">
                        {stats.cooking_sample_count > 0
                          ? `в работе → готов · по ${stats.cooking_sample_count} зак.`
                          : 'появится после отметки «Готово»'}
                      </div>
                    </div>
                    <div
                      className={`shrink-0 text-[17px] font-extrabold ${getSpeedTone(
                        stats.avg_cooking_sec,
                        240,
                        480
                      )}`}
                    >
                      {formatDuration(stats.avg_cooking_sec)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-[#0E0E10] px-3.5 py-2.5">
                    <div>
                      <div className="text-[13px] font-semibold text-white">
                        До выдачи гостю
                      </div>
                      <div className="text-[11px] text-white/50">
                        {stats.completed_sample_count > 0
                          ? `принят → выдан · по ${stats.completed_sample_count} зак.`
                          : 'появится после выдачи заказа'}
                      </div>
                    </div>
                    <div
                      className={`shrink-0 text-[17px] font-extrabold ${getSpeedTone(
                        stats.avg_to_completed_sec,
                        420,
                        720
                      )}`}
                    >
                      {formatDuration(stats.avg_to_completed_sec)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. ПОЗИЦИИ МЕНЮ */}
        {activeTab === 'products' && (
          <div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative w-full max-w-[340px]">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45" />
                  <input
                    type="search"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Поиск по названию..."
                    className="h-10 w-full rounded-full border border-white/[0.12] bg-[#161618] pl-10 pr-4 text-base text-white placeholder:text-white/50 focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>
                <select
                  value={prodCategoryFilter}
                  onChange={(e) => setProdCategoryFilter(e.target.value)}
                  aria-label="Фильтр по категории"
                  className="h-10 rounded-full border border-white/[0.12] bg-[#161618] px-4 text-[13px] text-white focus:border-accent focus:outline-none"
                >
                  <option value="all">Все категории ({products.length})</option>
                  {categories.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  setProductModalOpen(true);
                }}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-[13.5px] font-bold text-accent-fg shadow-[0_6px_20px_var(--accent-glow)] hover:bg-accent-hover"
              >
                <Plus className="h-4 w-4" />
                Новая позиция
              </button>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center rounded-[22px] border border-dashed border-white/10 bg-[#161618]/40 text-center text-white/55">
                <Search className="mb-2 h-8 w-8 opacity-50" />
                <p className="text-[14px]">Позиции не найдены — попробуй сбросить поиск или фильтр</p>
              </div>
            ) : (
              <>

            {/* Мобильные карточки позиций (чтобы с телефона удобно редактировать в 1 тап) */}
            <div className="space-y-3 md:hidden">
              {filteredProducts.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-[20px] border p-3.5 ${
                    p.in_stock
                      ? 'border-white/[0.08] bg-[#161618]'
                      : 'border-rose-500/35 bg-rose-500/10'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={optimizeImageUrl(p.image_url, 180, 70)}
                      alt={p.name}
                      loading="lazy"
                      decoding="async"
                      className={`h-16 w-16 shrink-0 rounded-[14px] object-cover ${
                        p.in_stock ? '' : 'grayscale opacity-55'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-[15px] font-bold leading-snug text-white">
                          {p.name}
                        </div>
                        <span className="shrink-0 text-[15px] font-extrabold text-white">
                          {formatPrice(p.price)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[12px] text-white/50">
                        {p.category_name} → {p.subcategory_name}
                      </div>
                      <div className="mt-1 text-[11.5px] tabular-nums text-white/50">
                        {p.calories} ккал · {p.caffeine_mg} мг коф.
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2 border-t border-white/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={() => handleToggleProductStock(p)}
                      className={`shrink-0 rounded-full px-3 py-2 text-[12px] font-bold ${
                        p.in_stock
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {p.in_stock ? 'В наличии' : 'В стопе'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(p);
                        setProductModalOpen(true);
                      }}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-accent px-3 text-[13px] font-bold text-accent-fg active:scale-[0.98]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Изменить
                    </button>

                    <button
                      type="button"
                      aria-label={`Удалить ${p.name}`}
                      onClick={() => handleDeleteProduct(p)}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#0E0E10] text-white/55 hover:text-rose-300 active:scale-95"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Таблица для планшетов и десктопа */}
            <div className="hidden overflow-x-auto rounded-[22px] border border-white/[0.08] bg-[#161618] md:block">
              <table className="w-full min-w-[780px] text-left text-[13.5px]">
                <thead className="border-b border-white/[0.08] text-[11.5px] uppercase tracking-wider text-white/45">
                  <tr>
                    <th className="px-4 py-3">Позиция</th>
                    <th className="px-4 py-3">Раздел</th>
                    <th className="px-4 py-3">Цена</th>
                    <th className="px-4 py-3">Ккал / Кофеин</th>
                    <th className="px-4 py-3">Наличие</th>
                    <th className="px-4 py-3 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={optimizeImageUrl(p.image_url, 120, 70)}
                            alt={p.name}
                            loading="lazy"
                            decoding="async"
                            className={`h-11 w-11 shrink-0 rounded-xl object-cover ${
                              p.in_stock ? '' : 'grayscale opacity-50'
                            }`}
                          />
                          <div>
                            <div className="font-bold text-white">{p.name}</div>
                            <div className="mt-0.5 flex flex-wrap gap-1 text-[10.5px]">
                              {p.is_hero_promo && (
                                <span className="rounded bg-accent/25 px-1.5 py-0.5 text-accent-soft">
                                  hero
                                </span>
                              )}
                              {p.is_popular && (
                                <span className="rounded bg-white/10 px-1.5 py-0.5 text-white/75">
                                  хит
                                </span>
                              )}
                              {p.is_wide_card && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">
                                  wide
                                </span>
                              )}
                              {p.badge_text && (
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                                  {p.badge_text}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-white/65">
                        {p.category_name} → {p.subcategory_name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-bold text-white">{formatPrice(p.price)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-white/55">
                        {p.calories} ккал · {p.caffeine_mg} мг
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleToggleProductStock(p)}
                          className={`whitespace-nowrap rounded-full px-3 py-1 text-[11.5px] font-bold transition ${
                            p.in_stock
                              ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                              : 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                          }`}
                        >
                          {p.in_stock ? 'В наличии' : 'В стопе'}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            aria-label={`Редактировать ${p.name}`}
                            onClick={() => {
                              setEditingProduct(p);
                              setProductModalOpen(true);
                            }}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0E0E10] text-white/75 hover:border-accent/50 hover:text-white"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Удалить ${p.name}`}
                            onClick={() => handleDeleteProduct(p)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0E0E10] text-white/55 hover:border-rose-500/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              </>
            )}
          </div>
        )}

        {/* 3. МОДИФИКАТОРЫ */}
        {activeTab === 'modifiers' && (
          <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
            <form
              ref={modFormRef}
              onSubmit={handleSaveModifier}
              className="h-fit scroll-mt-28 rounded-[24px] border border-white/[0.08] bg-[#161618] p-5"
            >
              <h2 className="mb-4 text-[17px] font-extrabold text-white">
                {modForm.id ? 'Редактировать модификатор' : 'Новый модификатор'}
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[12px] text-white/60">Название</label>
                  <input
                    type="text"
                    required
                    value={modForm.name}
                    onChange={(e) => setModForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Напр. Миндальное молоко"
                    className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] text-white/60">Доплата, ₽</label>
                    <input
                      type="number"
                      min="0"
                      value={modForm.price_delta}
                      onChange={(e) => setModForm((f) => ({ ...f, price_delta: e.target.value }))}
                      className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white focus:border-accent focus:outline-none sm:text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-white/60">Калории, ккал</label>
                    <input
                      type="number"
                      value={modForm.calories_delta}
                      onChange={(e) =>
                        setModForm((f) => ({ ...f, calories_delta: e.target.value }))
                      }
                      className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white focus:border-accent focus:outline-none sm:text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-white/60">Иконка</label>
                  <select
                    value={modForm.icon_type}
                    onChange={(e) => setModForm((f) => ({ ...f, icon_type: e.target.value }))}
                    className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-[13px] text-white focus:border-accent focus:outline-none"
                  >
                    {ICON_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-[13px] text-white/80">
                  <input
                    type="checkbox"
                    checked={modForm.is_available}
                    onChange={(e) => setModForm((f) => ({ ...f, is_available: e.target.checked }))}
                    className="h-4 w-4 accent-accent"
                  />
                  Доступен для выбора гостям
                </label>
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-full bg-accent py-2.5 text-[13.5px] font-bold text-accent-fg hover:bg-accent-hover"
                >
                  {modForm.id ? 'Сохранить' : 'Добавить'}
                </button>
                {modForm.id && (
                  <button
                    type="button"
                    onClick={resetModForm}
                    className="rounded-full border border-white/15 px-4 py-2.5 text-[13px] text-white/75"
                  >
                    Отмена
                  </button>
                )}
              </div>
            </form>

            <div className="grid gap-3 sm:grid-cols-2">
              {modifiers.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-center justify-between gap-3 rounded-[20px] border p-4 ${
                    m.is_available
                      ? 'border-white/[0.08] bg-[#161618]'
                      : 'border-rose-500/30 bg-rose-500/10'
                  }`}
                >
                  <div>
                    <div className="text-[15px] font-bold text-white">{m.name}</div>
                    <div className="mt-1 text-[12.5px] tabular-nums text-white/60">
                      +{formatPrice(m.price_delta)} · +{m.calories_delta} ккал ·{' '}
                      <span className={m.is_available ? 'text-emerald-400' : 'text-rose-300'}>
                        {m.is_available ? 'доступен' : 'выкл'}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      aria-label={`Редактировать ${m.name}`}
                      onClick={() => {
                        setModForm({
                          id: m.id,
                          name: m.name,
                          price_delta: m.price_delta,
                          calories_delta: m.calories_delta,
                          icon_type: m.icon_type,
                          is_available: m.is_available,
                        });
                        scrollToForm(modFormRef);
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0E0E10] text-white/75 hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Удалить ${m.name}`}
                      onClick={() => handleDeleteModifier(m)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0E0E10] text-white/55 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. КАТЕГОРИИ И ПОДКАТЕГОРИИ */}
        {activeTab === 'categories' && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Категории */}
            <div className="space-y-4">
              <form
                ref={catFormRef}
                onSubmit={handleSaveCategory}
                className="scroll-mt-28 rounded-[24px] border border-white/[0.08] bg-[#161618] p-5"
              >
                <h2 className="mb-3 text-[16px] font-extrabold text-white">
                  {catForm.id ? 'Редактировать категорию' : 'Новая категория'}
                </h2>
                <div className="grid gap-2.5 sm:grid-cols-[1fr_130px_80px]">
                  <input
                    type="text"
                    required
                    value={catForm.name}
                    onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Название"
                    className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                  />
                  <input
                    type="text"
                    value={catForm.slug}
                    onChange={(e) => setCatForm((f) => ({ ...f, slug: e.target.value }))}
                    placeholder="slug (авто)"
                    className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                  />
                  <input
                    type="number"
                    value={catForm.order}
                    onChange={(e) => setCatForm((f) => ({ ...f, order: e.target.value }))}
                    placeholder="#"
                    className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="submit"
                    className="rounded-full bg-accent px-5 py-2 text-[13px] font-bold text-accent-fg hover:bg-accent-hover"
                  >
                    {catForm.id ? 'Сохранить' : 'Добавить'}
                  </button>
                  {catForm.id && (
                    <button
                      type="button"
                      onClick={() => setCatForm({ id: null, name: '', slug: '', order: 0 })}
                      className="rounded-full border border-white/15 px-4 py-2 text-[12.5px] text-white/75"
                    >
                      Отмена
                    </button>
                  )}
                </div>
              </form>

              <div className="space-y-2">
                {categories.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-[18px] border border-white/[0.07] bg-[#161618] px-4 py-3"
                  >
                    <div>
                      <div className="font-bold text-white">
                        <span className="tabular-nums">{c.order}.</span> {c.name}
                      </div>
                      <div className="text-[11.5px] text-white/50">
                        slug: {c.slug} · подкат.: {c.subcategories_count}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        aria-label={`Редактировать категорию ${c.name}`}
                        onClick={() => {
                          setCatForm({ id: c.id, name: c.name, slug: c.slug, order: c.order });
                          scrollToForm(catFormRef);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E0E10] text-white/70 hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Удалить категорию ${c.name}`}
                        onClick={() => handleDeleteCategory(c)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E0E10] text-white/55 hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Подкатегории */}
            <div className="space-y-4">
              <form
                ref={subFormRef}
                onSubmit={handleSaveSubCategory}
                className="scroll-mt-28 rounded-[24px] border border-white/[0.08] bg-[#161618] p-5"
              >
                <h2 className="mb-3 text-[16px] font-extrabold text-white">
                  {subForm.id ? 'Редактировать подкатегорию' : 'Новая подкатегория'}
                </h2>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <select
                    value={subForm.category}
                    onChange={(e) => setSubForm((f) => ({ ...f, category: e.target.value }))}
                    className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-[13px] text-white focus:border-accent focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={subForm.name}
                    onChange={(e) => setSubForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Название подкатегории"
                    className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                  />
                  <input
                    type="text"
                    value={subForm.slug}
                    onChange={(e) => setSubForm((f) => ({ ...f, slug: e.target.value }))}
                    placeholder="slug (авто)"
                    className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                  />
                  <input
                    type="number"
                    value={subForm.order}
                    onChange={(e) => setSubForm((f) => ({ ...f, order: e.target.value }))}
                    placeholder="Порядок"
                    className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="submit"
                    className="rounded-full bg-accent px-5 py-2 text-[13px] font-bold text-accent-fg hover:bg-accent-hover"
                  >
                    {subForm.id ? 'Сохранить' : 'Добавить'}
                  </button>
                  {subForm.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setSubForm({
                          id: null,
                          category: String(categories[0]?.id || ''),
                          name: '',
                          slug: '',
                          order: 0,
                        })
                      }
                      className="rounded-full border border-white/15 px-4 py-2 text-[12.5px] text-white/75"
                    >
                      Отмена
                    </button>
                  )}
                </div>
              </form>

              <div className="space-y-2">
                {subcategories.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-[18px] border border-white/[0.07] bg-[#161618] px-4 py-3"
                  >
                    <div>
                      <div className="font-bold text-white">
                        {s.category_name} → {s.name}
                      </div>
                      <div className="text-[11.5px] text-white/50">
                        slug: {s.slug} · позиций: {s.products_count}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        aria-label={`Редактировать подкатегорию ${s.name}`}
                        onClick={() => {
                          setSubForm({
                            id: s.id,
                            category: String(s.category),
                            name: s.name,
                            slug: s.slug,
                            order: s.order,
                          });
                          scrollToForm(subFormRef);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E0E10] text-white/70 hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Удалить подкатегорию ${s.name}`}
                        onClick={() => handleDeleteSubCategory(s)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E0E10] text-white/55 hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 5. АКЦИИ И БАННЕРЫ */}
        {activeTab === 'banners' && (
          <div className="space-y-4">
            <form
              ref={bannerFormRef}
              onSubmit={handleSaveBanner}
              className="scroll-mt-28 rounded-[24px] border border-white/[0.08] bg-[#161618] p-5"
            >
              <h2 className="mb-3 text-[17px] font-extrabold text-white">
                {bannerForm.id ? 'Редактировать баннер' : 'Новый промо-баннер'}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  required
                  value={bannerForm.title}
                  onChange={(e) => setBannerForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Заголовок"
                  className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                />
                <input
                  type="text"
                  value={bannerForm.subtitle}
                  onChange={(e) => setBannerForm((f) => ({ ...f, subtitle: e.target.value }))}
                  placeholder="Подзаголовок"
                  className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={bannerForm.discount_percent}
                  onChange={(e) =>
                    setBannerForm((f) => ({ ...f, discount_percent: e.target.value }))
                  }
                  placeholder="Скидка, %"
                  className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white focus:border-accent focus:outline-none sm:text-sm"
                />
                <input
                  type="text"
                  value={bannerForm.promo_code}
                  onChange={(e) => setBannerForm((f) => ({ ...f, promo_code: e.target.value }))}
                  placeholder="Промокод"
                  className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                />
                <div className="sm:col-span-2 lg:col-span-2">
                  <ImageUploadField
                    value={bannerForm.image_url}
                    onChange={(url) => setBannerForm((f) => ({ ...f, image_url: url }))}
                    kind="banner"
                    label=""
                    placeholder="URL картинки или загрузи фото"
                  />
                </div>
                <select
                  value={bannerForm.target_category}
                  onChange={(e) =>
                    setBannerForm((f) => ({ ...f, target_category: e.target.value }))
                  }
                  aria-label="Якорь на категорию"
                  className="h-10 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-[13px] text-white focus:border-accent focus:outline-none sm:col-span-2 lg:col-span-2"
                >
                  <option value="">Без перехода на категорию</option>
                  {categories.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      Якорь → {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {bannerForm.image_url && (
                <div className="mt-3 overflow-hidden rounded-[16px] border border-white/10 bg-[#0E0E10] sm:max-w-[300px]">
                  <div className="relative h-28 w-full">
                    <img
                      src={optimizeImageUrl(bannerForm.image_url, 600, 72)}
                      alt={bannerForm.title || 'Превью баннера'}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 truncate text-[13px] font-bold text-white">
                      {bannerForm.title || 'Превью баннера'}
                    </div>
                  </div>
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-[13px] text-white/80">
                  <input
                    type="checkbox"
                    checked={bannerForm.is_active}
                    onChange={(e) =>
                      setBannerForm((f) => ({ ...f, is_active: e.target.checked }))
                    }
                    className="h-4 w-4 accent-accent"
                  />
                  Активен на витрине
                </label>
                <div className="flex items-center gap-2">
                  {bannerForm.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setBannerForm({
                          id: null,
                          title: '',
                          subtitle: '',
                          image_url: '',
                          discount_percent: 0,
                          promo_code: '',
                          target_category: '',
                          is_active: true,
                        })
                      }
                      className="rounded-full border border-white/15 px-4 py-2 text-[13px] font-semibold text-white/70 hover:text-white"
                    >
                      Отмена
                    </button>
                  )}
                  <button
                    type="submit"
                    className="rounded-full bg-accent px-5 py-2 text-[13px] font-bold text-accent-fg hover:bg-accent-hover"
                  >
                    {bannerForm.id ? 'Сохранить баннер' : 'Добавить баннер'}
                  </button>
                </div>
              </div>
            </form>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {banners.map((b) => (
                <div
                  key={b.id}
                  className="overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#161618]"
                >
                  <div className="relative h-32">
                    <img
                      src={optimizeImageUrl(b.image_url, 600, 72)}
                      alt={b.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 to-transparent" />
                    <span
                      className={`absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        b.is_active ? 'bg-emerald-500/80 text-white' : 'bg-black/70 text-white/65'
                      }`}
                    >
                      {b.is_active ? 'Активен' : 'Скрыт'}
                    </span>
                    {Number(b.discount_percent) > 0 && (
                      <span className="absolute right-3 top-3 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-accent-fg">
                        −{b.discount_percent}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-start justify-between gap-2 p-3.5">
                    <div>
                      <div className="text-[14px] font-bold text-white">{b.title}</div>
                      <div className="mt-0.5 text-[12px] text-white/55">{b.subtitle}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {b.promo_code && (
                          <span className="font-mono text-[11px] text-accent-soft">
                            {b.promo_code}
                          </span>
                        )}
                        {b.target_category_name && (
                          <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10.5px] font-semibold text-white/75">
                            → {b.target_category_name}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label={`Редактировать баннер ${b.title}`}
                        onClick={() => {
                          setBannerForm({
                            id: b.id,
                            title: b.title,
                            subtitle: b.subtitle,
                            image_url: b.image_url,
                            discount_percent: b.discount_percent,
                            promo_code: b.promo_code,
                            target_category: b.target_category ? String(b.target_category) : '',
                            is_active: b.is_active,
                          });
                          scrollToForm(bannerFormRef);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0E0E10] text-white/70 hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Удалить баннер ${b.title}`}
                        onClick={() => handleDeleteBanner(b)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0E0E10] text-white/55 hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6. НАСТРОЙКИ КОФЕЙНИ */}
        {activeTab === 'settings' && (
          <div className="space-y-5">
            {cafeSettings && (
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div className="grid gap-5 lg:grid-cols-2">
                  {/* Блок 1: Основные настройки кофейни */}
                  <div className="flex flex-col justify-between rounded-[24px] border border-white/[0.08] bg-[#161618] p-5">
                    <div className="space-y-3">
                      <h2 className="text-[17px] font-extrabold text-white">Настройки кофейни</h2>
                      <div>
                        <label className="mb-1 block text-[12px] text-white/60">Название</label>
                        <input
                          type="text"
                          value={cafeSettings.name}
                          onChange={(e) => setCafeSettings((s) => ({ ...s, name: e.target.value }))}
                          className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white focus:border-accent focus:outline-none sm:text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12px] text-white/60">Адрес</label>
                        <input
                          type="text"
                          value={cafeSettings.address}
                          onChange={(e) =>
                            setCafeSettings((s) => ({ ...s, address: e.target.value }))
                          }
                          className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 text-base text-white focus:border-accent focus:outline-none sm:text-sm"
                        />
                      </div>

                      {/* Количество столов + генератор QR-кодов */}
                      <div className="rounded-[18px] border border-white/[0.07] bg-[#0E0E10] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div>
                            <label className="block text-[12px] text-white/60">
                              Количество столов в зале
                            </label>
                            <div className="mt-1 flex items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={tableCountInput}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setTableCountInput(raw);
                                  const num = Number(raw);
                                  if (raw.trim() !== '' && Number.isFinite(num)) {
                                    setCafeSettings((s) => ({
                                      ...s,
                                      table_count: Math.max(1, Math.min(100, Math.round(num))),
                                    }));
                                  }
                                }}
                                onBlur={() => {
                                  const safe = parsedTableCount ?? 10;
                                  setTableCountInput(String(safe));
                                  setCafeSettings((s) => ({ ...s, table_count: safe }));
                                }}
                                className="h-10 w-24 rounded-xl border border-white/[0.12] bg-[#161618] px-3 text-center text-base font-bold tabular-nums text-white focus:border-accent focus:outline-none sm:text-sm"
                              />
                              <span className="text-[11.5px] tabular-nums text-white/50">
                                столов (1–{parsedTableCount ?? 10})
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setQrModalOpen(true)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-accent/45 bg-accent/15 px-3.5 py-2 text-[12.5px] font-bold text-accent-soft transition hover:bg-accent/25 active:scale-95"
                          >
                            <QrCode className="h-4 w-4" />
                            QR-коды столов
                          </button>
                        </div>
                      </div>
                      <div>
                        <div className="mb-2 flex items-center justify-between">
                          <label className="text-[12px] text-white/55">Дни работы</label>
                          <div className="flex gap-1.5">
                            {[
                              { label: 'Все', days: WEEKDAYS },
                              { label: 'Будни', days: WEEKDAYS.slice(0, 5) },
                              { label: 'Вых.', days: WEEKDAYS.slice(5) },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() =>
                                  setCafeSettings((s) => ({ ...s, work_days: [...preset.days] }))
                                }
                                className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10.5px] font-semibold text-white/65 hover:bg-white/15 hover:text-white"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="grid grid-cols-7 gap-1.5">
                          {WEEKDAYS.map((day) => {
                            const active = (cafeSettings.work_days || WEEKDAYS).includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() => handleToggleWorkDay(day)}
                                className={`flex h-9 items-center justify-center rounded-xl text-[12px] font-bold transition active:scale-95 ${
                                  active
                                    ? 'bg-accent text-accent-fg shadow-[0_4px_12px_var(--accent-glow)]'
                                    : 'border border-white/10 bg-[#0E0E10] text-white/55 hover:text-white'
                                }`}
                              >
                                {day}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Ползунки времени работы С — ПО */}
                      <div className="rounded-[18px] border border-white/[0.07] bg-[#0E0E10] p-3.5">
                        <div className="mb-3 flex items-center justify-between">
                          <span className="text-[12px] text-white/55">Часы работы</span>
                          <span className="text-[14px] font-extrabold text-white">
                            {cafeSettings.open_time || '08:00'} –{' '}
                            {cafeSettings.close_time || '22:00'}
                          </span>
                        </div>

                        <div className="space-y-3">
                          <div>
                            <div className="mb-1 flex justify-between text-[11.5px]">
                              <span className="text-white/50">Открытие (С)</span>
                              <span className="font-bold text-accent-soft">
                                {cafeSettings.open_time || '08:00'}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={47}
                              step={1}
                              value={timeToHalfHours(cafeSettings.open_time, 16)}
                              onChange={(e) => {
                                const nextOpenVal = Number(e.target.value);
                                const currentCloseVal = timeToHalfHours(
                                  cafeSettings.close_time,
                                  44
                                );
                                setCafeSettings((s) => ({
                                  ...s,
                                  open_time: halfHoursToTime(nextOpenVal),
                                  close_time:
                                    nextOpenVal >= currentCloseVal
                                      ? halfHoursToTime(Math.min(48, nextOpenVal + 2))
                                      : s.close_time,
                                }));
                              }}
                              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-accent"
                            />
                          </div>

                          <div>
                            <div className="mb-1 flex justify-between text-[11.5px]">
                              <span className="text-white/50">Закрытие (ПО)</span>
                              <span className="font-bold text-accent-soft">
                                {cafeSettings.close_time || '22:00'}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={48}
                              step={1}
                              value={timeToHalfHours(cafeSettings.close_time, 44)}
                              onChange={(e) => {
                                const nextCloseVal = Number(e.target.value);
                                const currentOpenVal = timeToHalfHours(cafeSettings.open_time, 16);
                                setCafeSettings((s) => ({
                                  ...s,
                                  close_time: halfHoursToTime(nextCloseVal),
                                  open_time:
                                    nextCloseVal <= currentOpenVal
                                      ? halfHoursToTime(Math.max(0, nextCloseVal - 2))
                                      : s.open_time,
                                }));
                              }}
                              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-accent"
                            />
                          </div>
                        </div>

                        <div className="mt-3 border-t border-white/[0.06] pt-2 text-[11.5px] text-white/45">
                          Превью для гостя:{' '}
                          <strong className="text-white/80">
                            {formatWorkDaysPreview(cafeSettings.work_days || WEEKDAYS)}
                            {(cafeSettings.work_days || WEEKDAYS).length > 0
                              ? ` · ${cafeSettings.open_time || '08:00'} – ${
                                  cafeSettings.close_time || '22:00'
                                }`
                              : ''}
                          </strong>
                        </div>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label className="text-[12px] text-white/60">Акцентный цвет</label>
                          <span className="text-[10.5px] text-white/50">
                            меняет кнопки и акценты
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="relative flex h-10 w-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#0E0E10] p-1">
                            <span
                              className="h-full w-full rounded-lg"
                              style={{ backgroundColor: cafeSettings.accent_color || '#2962FF' }}
                            />
                            <input
                              type="color"
                              aria-label="Выбрать акцентный цвет"
                              value={cafeSettings.accent_color || '#2962FF'}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCafeSettings((s) => ({ ...s, accent_color: val }));
                                applyAccentTheme(val);
                              }}
                              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                            />
                          </label>
                          <input
                            type="text"
                            value={cafeSettings.accent_color}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCafeSettings((s) => ({ ...s, accent_color: val }));
                              applyAccentTheme(val);
                            }}
                            className="h-10 flex-1 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 font-mono text-base text-white focus:border-accent focus:outline-none sm:text-sm"
                          />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {ACCENT_PRESETS.map((preset) => {
                            const selected =
                              (cafeSettings.accent_color || '').toLowerCase() ===
                              preset.hex.toLowerCase();
                            return (
                              <button
                                key={preset.hex}
                                type="button"
                                onClick={() => {
                                  setCafeSettings((s) => ({ ...s, accent_color: preset.hex }));
                                  applyAccentTheme(preset.hex);
                                }}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                  selected
                                    ? 'border-white/50 bg-white/10 text-white'
                                    : 'border-white/10 bg-[#0E0E10] text-white/55 hover:text-white'
                                }`}
                              >
                                <span
                                  className="h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: preset.hex }}
                                />
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-[13.5px] text-white/85">
                        <input
                          type="checkbox"
                          checked={Boolean(cafeSettings.is_open)}
                          onChange={(e) =>
                            setCafeSettings((s) => ({ ...s, is_open: e.target.checked }))
                          }
                          className="h-4 w-4 accent-emerald-500"
                        />
                        Кофейня открыта для заказов
                      </label>
                    </div>
                  </div>

                  {/* Правая колонка: 2 отдельных блока — Ссылки/Отзывы и Telegram-бот */}
                  <div className="space-y-5">
                    {/* Блок 2: Ссылки, соцсети и отзывы */}
                    <div className="rounded-[24px] border border-white/[0.08] bg-[#161618] p-5">
                      <div className="mb-3.5 flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/15 text-accent-soft">
                          <Link2 className="h-4 w-4" />
                        </span>
                        <div>
                          <h2 className="text-[16px] font-extrabold text-white">
                            Ссылки, соцсети и отзывы
                          </h2>
                          <p className="text-[11.5px] text-white/55">
                            Пустые поля посетителям не показываются
                          </p>
                        </div>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {[
                          {
                            key: 'yandex_maps_url',
                            label: 'Яндекс Карты',
                            placeholder: 'https://yandex.ru/maps/...',
                          },
                          {
                            key: 'dgis_url',
                            label: '2ГИС',
                            placeholder: 'https://2gis.ru/...',
                          },
                          {
                            key: 'telegram_url',
                            label: 'Telegram канал / группа',
                            placeholder: 'https://t.me/...',
                          },
                          {
                            key: 'instagram_url',
                            label: 'Instagram',
                            placeholder: 'https://instagram.com/...',
                          },
                          {
                            key: 'vk_url',
                            label: 'ВКонтакте',
                            placeholder: 'https://vk.com/...',
                          },
                          {
                            key: 'website_url',
                            label: 'Сайт / прочее',
                            placeholder: 'https://...',
                          },
                        ].map((field) => (
                          <div key={field.key}>
                            <label className="mb-1 block text-[11px] text-white/50">
                              {field.label}
                            </label>
                            <input
                              type="text"
                              value={cafeSettings[field.key] || ''}
                              onChange={(e) =>
                                setCafeSettings((s) => ({ ...s, [field.key]: e.target.value }))
                              }
                              placeholder={field.placeholder}
                              className="h-9 w-full rounded-xl border border-white/10 bg-[#0E0E10] px-3 text-[12.5px] text-white placeholder:text-white/45 focus:border-accent focus:outline-none"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="mt-3.5 space-y-2.5 border-t border-white/[0.06] pt-3.5">
                        <div className="text-[12.5px] font-bold text-white/85">Сбор отзывов</div>
                        <div>
                          <label className="mb-1 block text-[11px] text-white/50">
                            Ссылка на отзыв (Яндекс / 2ГИС / форма)
                          </label>
                          <input
                            type="text"
                            value={cafeSettings.review_url || ''}
                            onChange={(e) =>
                              setCafeSettings((s) => ({ ...s, review_url: e.target.value }))
                            }
                            placeholder="https://yandex.ru/maps/org/.../reviews"
                            className="h-9 w-full rounded-xl border border-white/10 bg-[#0E0E10] px-3 text-[12.5px] text-white placeholder:text-white/45 focus:border-accent focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-white/50">
                            Текст просьбы об отзыве
                          </label>
                          <input
                            type="text"
                            value={cafeSettings.review_text || ''}
                            onChange={(e) =>
                              setCafeSettings((s) => ({ ...s, review_text: e.target.value }))
                            }
                            placeholder="Понравился кофе? Оставь пару строк — нам очень важно ✨"
                            className="h-9 w-full rounded-xl border border-white/10 bg-[#0E0E10] px-3 text-[12.5px] text-white placeholder:text-white/45 focus:border-accent focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Блок 3: Telegram-бот уведомлений о заказах */}
                    <div className="rounded-[24px] border border-white/[0.08] bg-[#161618] p-5">
                      <div className="mb-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                            <Send className="h-4 w-4" />
                          </span>
                          <div>
                            <h2 className="text-[16px] font-extrabold text-white">
                              Telegram-бот заказов
                            </h2>
                            <p className="text-[11.5px] text-white/55">
                              Дублирует каждый новый заказ в твой чат или канал
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setCafeSettings((s) => ({
                              ...s,
                              telegram_notifications_enabled: !s.telegram_notifications_enabled,
                            }))
                          }
                          aria-label="Включить отправку в Telegram"
                          className={`relative flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition ${
                            cafeSettings.telegram_notifications_enabled
                              ? 'bg-emerald-500'
                              : 'bg-white/15'
                          }`}
                        >
                          <span
                            className={`h-6 w-6 rounded-full bg-white shadow transition ${
                              cafeSettings.telegram_notifications_enabled
                                ? 'translate-x-5'
                                : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="block text-[11.5px] text-white/60">
                              Токен / ID бота (от @BotFather)
                            </label>
                            {cafeSettings.has_telegram_bot_token && !clearTgToken && (
                              <button
                                type="button"
                                onClick={() => {
                                  setClearTgToken(true);
                                  setTgTokenInput('');
                                }}
                                className="text-[11px] font-semibold text-rose-300 hover:underline"
                              >
                                Очистить токен
                              </button>
                            )}
                            {clearTgToken && (
                              <button
                                type="button"
                                onClick={() => setClearTgToken(false)}
                                className="text-[11px] font-semibold text-accent-soft hover:underline"
                              >
                                Не удалять
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              type={showBotToken ? 'text' : 'password'}
                              value={tgTokenInput}
                              disabled={clearTgToken}
                              onChange={(e) => setTgTokenInput(e.target.value)}
                              placeholder={
                                clearTgToken
                                  ? 'Токен будет удалён при сохранении'
                                  : cafeSettings.has_telegram_bot_token
                                  ? `Сохранён: ${cafeSettings.telegram_bot_token_masked || '••••'}`
                                  : '1234567890:AAH...'
                              }
                              className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#0E0E10] pl-3 pr-10 font-mono text-[12.5px] text-white placeholder:text-white/45 focus:border-accent focus:outline-none disabled:opacity-60"
                            />
                            <button
                              type="button"
                              onClick={() => setShowBotToken((v) => !v)}
                              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-white/50 hover:text-white"
                              aria-label="Показать или скрыть токен"
                            >
                              {showBotToken ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11.5px] text-white/60">
                            ID канала / чата
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={cafeSettings.telegram_chat_id || ''}
                              onChange={(e) =>
                                setCafeSettings((s) => ({
                                  ...s,
                                  telegram_chat_id: e.target.value,
                                }))
                              }
                              placeholder="-1001234567890 или @my_channel"
                              className="h-10 min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-[#0E0E10] px-3 font-mono text-[12.5px] text-white placeholder:text-white/45 focus:border-accent focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={testingTelegram}
                              onClick={handleTestTelegram}
                              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-4 text-[13px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              {testingTelegram ? '...' : 'Тест'}
                            </button>
                          </div>
                          <p className="mt-1.5 text-[11px] leading-snug text-white/50">
                            Добавь бота администратором в канал или чат с правом отправки сообщений.
                            Оставь поле токена пустым, чтобы не менять уже сохранённый.
                          </p>
                        </div>
                      </div>

                      {telegramTestStatus && (
                        <div
                          className={`mt-3 rounded-xl border px-3 py-2 text-[12px] ${
                            telegramTestStatus.ok
                              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                              : 'border-rose-500/35 bg-rose-500/15 text-rose-200'
                          }`}
                        >
                          {telegramTestStatus.msg}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Sticky-панель сохранения с индикатором несохранённых правок */}
                <div
                  className={`sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-2.5 rounded-[22px] border p-3 backdrop-blur-xl ${
                    isSettingsDirty
                      ? 'border-amber-400/45 bg-[#161618]/95 shadow-[0_12px_36px_rgba(0,0,0,0.65)]'
                      : 'border-white/[0.08] bg-[#161618]/90'
                  }`}
                >
                  <span
                    className={`pl-1.5 text-[12.5px] font-medium ${
                      isSettingsDirty ? 'text-amber-200' : 'text-white/55'
                    }`}
                  >
                    {isSettingsDirty ? 'Есть несохранённые изменения' : 'Все настройки сохранены'}
                  </span>
                  <div className="flex items-center gap-2">
                    {isSettingsDirty && (
                      <button
                        type="button"
                        onClick={handleResetSettings}
                        className="rounded-full border border-white/15 bg-[#0E0E10] px-4 py-2.5 text-[13px] font-semibold text-white/80 hover:text-white"
                      >
                        Сбросить
                      </button>
                    )}
                    <button
                      type="submit"
                      className="rounded-full bg-accent px-6 py-2.5 text-[13.5px] font-bold text-accent-fg shadow-[0_8px_24px_var(--accent-glow)] transition hover:bg-accent-hover active:scale-[0.99]"
                    >
                      Сохранить настройки
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}

        {/* 7. EXCEL ИМПОРТ / ЭКСПОРТ (держим смонтированным через hidden, чтобы не терять отчёт) */}
        <div className={activeTab === 'excel' ? '' : 'hidden'}>
          <ExcelPanel onImported={loadAll} />
        </div>
      </main>

      {/* Тост (на мобилке сверху, чтобы не перекрывать кнопку сохранения внизу) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-4 right-4 top-20 z-50 text-center sm:bottom-6 sm:left-auto sm:right-6 sm:top-auto sm:text-left"
        >
          <span className="inline-block rounded-full border border-emerald-400/35 bg-[#161618]/95 px-5 py-2.5 text-[13.5px] font-semibold text-emerald-200 shadow-2xl backdrop-blur-xl">
            {toast}
          </span>
        </div>
      )}

      {/* Модалка позиции */}
      <ProductEditorModal
        open={productModalOpen}
        product={editingProduct}
        subcategories={subcategories}
        modifiers={modifiers}
        onClose={() => setProductModalOpen(false)}
        onSave={handleSaveProduct}
      />

      {/* Генератор QR-кодов столов */}
      <TableQrModal
        open={qrModalOpen}
        tableCount={parsedTableCount ?? 10}
        cafeName={cafeSettings?.name || 'NOIR ROAST'}
        isDirtyTableCount={isDirtyTableCount}
        onClose={() => setQrModalOpen(false)}
      />
    </div>
  );
}
