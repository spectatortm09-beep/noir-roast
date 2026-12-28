import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ban,
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  ExternalLink,
  History,
  MessageSquare,
  PackageX,
  Search,
  SearchX,
  ShieldCheck,
  ShoppingBag,
  Store,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../api/client';
import {
  formatPrice,
  formatRelativeTime,
  formatTimeShort,
  getPickupMeta,
  optimizeImageUrl,
} from '../utils/format';
import { playNewOrderChime, unlockAudio } from '../utils/sound';
import { applyPageSeo } from '../utils/seo';

const SOUND_KEY = 'noir_roast_staff_sound_v1';

function loadSoundPref() {
  try {
    const raw = localStorage.getItem(SOUND_KEY);
    if (raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

function formatPromoSuffix(order) {
  if (!order?.promo_applied) return '';
  const pct = Number(order.promo_discount_percent);
  return pct > 0 ? ` · промо −${pct}%` : ' · промо';
}

const ORDER_FILTERS = [
  { key: 'all', label: 'Активные' },
  { key: 'new', label: 'Новые' },
  { key: 'preparing', label: 'Готовятся' },
  { key: 'ready', label: 'Готовы к выдаче' },
  { key: 'history', label: 'История за день' },
];

function OrderCard({
  order,
  nowMs,
  onChangeStatus,
  onRequestCancel,
  pendingCancelOrder,
  onUndoCancel,
  busyId,
}) {
  const isNew = order.status === 'new';
  const isPreparing = order.status === 'preparing';
  const isReady = order.status === 'ready';
  const isCompleted = order.status === 'completed';
  const isCancelled = order.status === 'cancelled';
  const isBusy = busyId === order.id;
  const isPendingCancel = pendingCancelOrder?.id === order.id;

  return (
    <article
      className={`flex flex-col rounded-[22px] border p-4 transition ${
        isPendingCancel
          ? 'border-rose-400/70 bg-gradient-to-b from-rose-500/20 to-[#161618]'
          : isNew
          ? 'border-accent/70 bg-gradient-to-b from-accent/15 to-[#161618] shadow-[0_0_28px_var(--accent-glow)]'
          : isReady
          ? 'border-emerald-400/45 bg-gradient-to-b from-emerald-500/10 to-[#161618]'
          : 'border-white/[0.08] bg-[#161618]'
      }`}
    >
      {/* Шапка карточки */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {isNew && !isPendingCancel && (
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-soft opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-accent" />
            </span>
          )}
          <span className="text-[24px] font-extrabold leading-none tracking-tight tabular-nums text-white">
            #{order.order_number}
          </span>
        </div>

        <div className="flex flex-col items-end tabular-nums">
          <span className="text-[12px] font-medium text-white/65">
            {formatRelativeTime(order.created_at, nowMs)}
          </span>
          <span className="text-[11px] text-white/50">{formatTimeShort(order.created_at)}</span>
        </div>
      </div>

      {/* Бейдж типа заказа */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {order.order_type === 'dine_in' ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/20 px-3 py-1 text-[12px] font-extrabold uppercase tracking-wide text-accent-soft">
            <Store className="h-3.5 w-3.5" />
            СТОЛ №{order.table_number || '—'}
          </span>
        ) : (
          (() => {
            const pickupMeta = getPickupMeta(
              order.pickup_time,
              order.created_at,
              nowMs,
              isCompleted || isCancelled
            );
            return (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-extrabold uppercase tracking-wide tabular-nums ${
                  pickupMeta.overdue
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                    : pickupMeta.urgent
                    ? 'border-amber-300/55 bg-amber-400/25 text-amber-100'
                    : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                С СОБОЙ · {pickupMeta.label}
              </span>
            );
          })()
        )}

        {(isCompleted || isCancelled) && (
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
              isCompleted ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            {order.status_label}
          </span>
        )}
      </div>

      {/* Список позиций */}
      <div className="mt-3.5 flex-1 space-y-2.5 border-y border-white/[0.06] py-3">
        {order.items.map((item) => {
          const modNames = (item.modifiers_snapshot || []).map((m) => m.name);
          const details = [item.volume_ml ? `${item.volume_ml} мл` : null, ...modNames]
            .filter(Boolean)
            .join(', ');

          return (
            <div key={item.id} className="text-[13.5px]">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-white">
                  {item.product_name}
                  {item.quantity > 1 && (
                    <span className="ml-1.5 rounded-md bg-white/10 px-1.5 py-0.5 text-[12px] font-extrabold tabular-nums text-accent-soft">
                      ×{item.quantity}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-white/65">
                  {formatPrice(item.line_total)}
                </span>
              </div>
              {details && (
                <div className="mt-0.5 text-[12.5px] font-bold text-accent-soft">{details}</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Комментарий гостя */}
      {order.guest_comment && (
        <div className="mt-3 flex items-start gap-2 rounded-[14px] border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-100">
          <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>{order.guest_comment}</span>
        </div>
      )}

      {/* Сумма */}
      <div className="mt-3 flex items-center justify-between">
        <span className="text-[12px] text-white/55">
          Сумма{formatPromoSuffix(order)}
        </span>
        <span className="text-[18px] font-extrabold tabular-nums text-white">
          {formatPrice(order.total_price)}
        </span>
      </div>

      {/* Кнопки смены статуса с защитой от случайной отмены + «Шаг назад» */}
      {!isCompleted && !isCancelled && (
        isPendingCancel ? (
          <div className="mt-3.5 flex items-center justify-between gap-2 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-2">
            <span className="pl-1 text-[12.5px] font-semibold text-rose-100">
              Отменяем через {pendingCancelOrder.secondsLeft} с...
            </span>
            <button
              type="button"
              onClick={onUndoCancel}
              className="rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-bold text-[#0A0A0A] active:scale-95"
            >
              Вернуть
            </button>
          </div>
        ) : (
          <div className="mt-3.5 flex items-center gap-2">
            {(isPreparing || isReady) && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onChangeStatus(order.id, isPreparing ? 'new' : 'preparing')}
                title={isPreparing ? 'Вернуть в «Новые»' : 'Вернуть в «Готовятся»'}
                aria-label={isPreparing ? 'Вернуть в новые' : 'Вернуть в готовятся'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.12] bg-[#0E0E10] text-white/60 transition hover:border-white/30 hover:text-white active:scale-95 disabled:opacity-40"
              >
                <Undo2 className="h-4 w-4" />
              </button>
            )}

            {isNew && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onChangeStatus(order.id, 'preparing')}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-accent py-3 text-[14px] font-bold text-accent-fg shadow-[0_6px_20px_var(--accent-glow)] transition hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
              >
                <ChefHat className="h-4 w-4" />
                Взять в работу
              </button>
            )}
            {isPreparing && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onChangeStatus(order.id, 'ready')}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-emerald-500 py-3 text-[14px] font-bold text-[#052014] shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                Готово
              </button>
            )}
            {isReady && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onChangeStatus(order.id, 'completed')}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white py-3 text-[14px] font-bold text-[#0A0A0A] transition hover:bg-white/90 active:scale-[0.98] disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                Выдан
              </button>
            )}

            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRequestCancel(order)}
              title="Отменить заказ"
              aria-label={`Отменить заказ ${order.order_number}`}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.12] bg-[#0E0E10] text-white/55 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300 active:scale-95 disabled:opacity-40"
            >
              <Ban className="h-4 w-4" />
            </button>
          </div>
        )
      )}
    </article>
  );
}

export default function StaffPage() {
  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'stoplist'
  const [orderFilter, setOrderFilter] = useState('all');

  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [stockSearch, setStockSearch] = useState('');

  const [soundEnabled, setSoundEnabled] = useState(() => loadSoundPref());
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [liveOk, setLiveOk] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [busyProductId, setBusyProductId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingCancel, setPendingCancel] = useState(null); // { id, orderNumber, secondsLeft }

  const seenNewIdsRef = useRef(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const ordersSeqRef = useRef(0);
  const cancelTimerRef = useRef(null);
  const cancelIntervalRef = useRef(null);

  // Сохраняем настройку звука
  useEffect(() => {
    try {
      localStorage.setItem(SOUND_KEY, soundEnabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, [soundEnabled]);

  // Разблокировка AudioContext при первом клике
  useEffect(() => {
    const onFirstGesture = () => {
      unlockAudio();
      setAudioUnlocked(true);
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    return () => window.removeEventListener('pointerdown', onFirstGesture);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(cancelTimerRef.current);
      window.clearInterval(cancelIntervalRef.current);
    },
    []
  );

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 10000);
    return () => window.clearInterval(t);
  }, []);

  const fetchOrders = useCallback(async () => {
    const seq = ++ordersSeqRef.current;
    try {
      const data = await api.getStaffOrders();
      if (seq !== ordersSeqRef.current) return;
      setOrders(data);
      setLiveOk(true);
      setErrorMsg('');

      const newIds = data.filter((o) => o.status === 'new').map((o) => o.id);
      if (seenNewIdsRef.current === null) {
        seenNewIdsRef.current = new Set(newIds);
      } else {
        let hasBrandNew = false;
        for (const id of newIds) {
          if (!seenNewIdsRef.current.has(id)) {
            hasBrandNew = true;
            seenNewIdsRef.current.add(id);
          }
        }
        if (hasBrandNew && soundEnabledRef.current) {
          playNewOrderChime();
        }
      }
    } catch (err) {
      if (seq !== ordersSeqRef.current) return;
      setLiveOk(false);
      setErrorMsg(err.message || 'Потеряна связь с сервером заказов.');
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      const data = await api.getMenu();
      const flat = [];
      for (const cat of data.categories || []) {
        for (const sub of cat.subcategories || []) {
          for (const p of sub.products || []) {
            flat.push(p);
          }
        }
      }
      setProducts(flat);
    } catch {
      // ignore silent product refresh errors
    }
  }, []);

  useEffect(() => {
    fetchOrders();
    fetchProducts();
    const ordersInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchOrders();
      }
    }, 3000);
    return () => window.clearInterval(ordersInterval);
  }, [fetchOrders, fetchProducts]);

  // Периодически освежаем стоп-лист, пока открыта вкладка «Стоп-лист»
  useEffect(() => {
    if (activeTab !== 'stoplist') return undefined;
    fetchProducts();
    const prodInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchProducts();
      }
    }, 10000);
    return () => window.clearInterval(prodInterval);
  }, [activeTab, fetchProducts]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      unlockAudio();
      setAudioUnlocked(true);
      playNewOrderChime();
    }
  };

  const handleChangeStatus = useCallback(async (orderId, nextStatus) => {
    setBusyOrderId(orderId);
    setErrorMsg('');
    try {
      const updated = await api.updateOrderStatus(orderId, nextStatus);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    } catch (err) {
      setErrorMsg(err.message || 'Не удалось обновить статус заказа.');
    } finally {
      setBusyOrderId(null);
    }
  }, []);

  // Безопасная отмена с 5-секундным Undo
  const handleUndoCancel = useCallback(() => {
    window.clearTimeout(cancelTimerRef.current);
    window.clearInterval(cancelIntervalRef.current);
    setPendingCancel(null);
  }, []);

  const handleRequestCancel = useCallback(
    (order) => {
      // Если уже ждала отмена другого заказа — сразу доводим её
      if (pendingCancel && pendingCancel.id !== order.id) {
        window.clearTimeout(cancelTimerRef.current);
        window.clearInterval(cancelIntervalRef.current);
        handleChangeStatus(pendingCancel.id, 'cancelled');
      }
      setPendingCancel({ id: order.id, orderNumber: order.order_number, secondsLeft: 5 });
      window.clearInterval(cancelIntervalRef.current);
      window.clearTimeout(cancelTimerRef.current);

      cancelIntervalRef.current = window.setInterval(() => {
        setPendingCancel((prev) =>
          prev && prev.id === order.id
            ? { ...prev, secondsLeft: Math.max(1, prev.secondsLeft - 1) }
            : prev
        );
      }, 1000);

      cancelTimerRef.current = window.setTimeout(() => {
        window.clearInterval(cancelIntervalRef.current);
        setPendingCancel(null);
        handleChangeStatus(order.id, 'cancelled');
      }, 5000);
    },
    [pendingCancel, handleChangeStatus]
  );

  const handleToggleStock = async (product) => {
    const nextInStock = !product.in_stock;
    setBusyProductId(product.id);
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, in_stock: nextInStock } : p))
    );
    try {
      const updated = await api.toggleProductStock(product.id, nextInStock);
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, in_stock: product.in_stock } : p))
      );
      setErrorMsg(err.message || 'Не удалось переключить наличие товара.');
    } finally {
      setBusyProductId(null);
    }
  };

  const grouped = useMemo(() => {
    return {
      new: orders.filter((o) => o.status === 'new'),
      preparing: orders.filter((o) => o.status === 'preparing'),
      ready: orders.filter((o) => o.status === 'ready'),
      history: orders.filter((o) => o.status === 'completed' || o.status === 'cancelled'),
    };
  }, [orders]);

  useEffect(() => {
    applyPageSeo({
      title: 'Экран бариста — NOIR ROAST',
      description: 'Панель обработки заказов и стоп-листа.',
      robots: 'noindex, nofollow',
      canonicalPath: '/staff',
    });
  }, []);

  const activeCount = grouped.new.length + grouped.preparing.length + grouped.ready.length;
  const outOfStockCount = products.filter((p) => !p.in_stock).length;

  const filteredProducts = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q) ||
        (p.subcategory_name || '').toLowerCase().includes(q)
    );
  }, [products, stockSearch]);

  const visibleOrdersForFilter = useMemo(() => {
    if (orderFilter === 'all') return [...grouped.new, ...grouped.preparing, ...grouped.ready];
    return grouped[orderFilter] || [];
  }, [orderFilter, grouped]);

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white">
      {/* Шапка панели бариста */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0A0A0A]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="text-[18px] font-extrabold tracking-tight sm:text-[20px]">
                NOIR ROAST · Экран заказов
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-[12px] text-white/55">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      liveOk ? 'animate-pulse bg-emerald-400' : 'bg-rose-500'
                    }`}
                  />
                  {liveOk ? 'Live' : 'Нет связи'}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  Активных: <strong className="text-white">{activeCount}</strong>
                </span>
                {grouped.new.length > 0 && (
                  <span className="rounded-full bg-accent/25 px-2 py-0.5 text-[11px] font-bold tabular-nums text-accent-soft">
                    +{grouped.new.length} нов.
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition active:scale-95 ${
                soundEnabled
                  ? 'border-accent/50 bg-accent/15 text-accent-soft'
                  : 'border-white/10 bg-[#161618] text-white/55 hover:text-white'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              <span className="hidden sm:inline">{soundEnabled ? 'Звук вкл' : 'Звук выкл'}</span>
            </button>

            <Link
              to="/admin"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-[#161618] px-3.5 text-[13px] font-semibold text-white/85 transition hover:bg-white/10 hover:text-white active:scale-95"
            >
              <ShieldCheck className="h-4 w-4 text-accent-soft" />
              <span className="hidden sm:inline">Админка</span>
            </Link>

            <Link
              to="/"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-[#161618] px-3.5 text-[13px] font-semibold text-white transition hover:bg-white/10 active:scale-95"
            >
              <ExternalLink className="h-4 w-4" />
              <span className="hidden sm:inline">Открыть витрину гостя</span>
              <span className="sm:hidden">Витрина</span>
            </Link>
          </div>
        </div>

        {/* Переключатель вкладок */}
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-2 sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-bold transition ${
                activeTab === 'orders'
                  ? 'bg-white text-[#0A0A0A]'
                  : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Clock className="h-4 w-4" />
              Заказы
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                  activeTab === 'orders' ? 'bg-black/15 text-black' : 'bg-white/10 text-white/80'
                }`}
              >
                {activeCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('stoplist')}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-bold transition ${
                activeTab === 'stoplist'
                  ? 'bg-white text-[#0A0A0A]'
                  : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <PackageX className="h-4 w-4" />
              Стоп-лист
              {outOfStockCount > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] tabular-nums text-white">
                  {outOfStockCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {soundEnabled && !audioUnlocked && (
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              setAudioUnlocked(true);
              playNewOrderChime();
            }}
            className="mb-4 flex w-full items-center justify-center gap-2 rounded-[16px] border border-accent/40 bg-accent/15 px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-accent/25"
          >
            <BellRing className="h-4 w-4 text-accent-soft" />
            Нажми сюда один раз, чтобы браузер разрешил звук новых заказов
          </button>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-[16px] border border-rose-500/30 bg-rose-500/15 px-4 py-2.5 text-[13px] text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        {activeTab === 'orders' ? (
          <div>
            {/* Фильтры статусов */}
            <div className="no-scrollbar mb-5 flex items-center gap-2 overflow-x-auto">
              {ORDER_FILTERS.map((f) => {
                const count = f.key === 'all' ? activeCount : (grouped[f.key] || []).length;
                const active = orderFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setOrderFilter(f.key)}
                    className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition ${
                      active
                        ? 'border-accent bg-accent/20 text-white'
                        : 'border-white/[0.08] bg-[#161618] text-white/65 hover:text-white'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className="text-[11.5px] tabular-nums opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Канбан: 3 колонки на десктопе, 2 на планшете, 1 на мобильном */}
            {orderFilter === 'all' ? (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {[
                  { key: 'new', title: 'Новые', accent: 'bg-accent' },
                  { key: 'preparing', title: 'Готовятся', accent: 'bg-amber-400' },
                  { key: 'ready', title: 'Готовы к выдаче', accent: 'bg-emerald-400' },
                ].map((col) => (
                  <section key={col.key} className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${col.accent}`} />
                        <h2 className="text-[15px] font-bold text-white">{col.title}</h2>
                      </div>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[12px] font-bold tabular-nums text-white/80">
                        {grouped[col.key].length}
                      </span>
                    </div>

                    {grouped[col.key].length === 0 ? (
                      <div className="flex h-36 items-center justify-center rounded-[22px] border border-dashed border-white/10 bg-[#161618]/40 text-[13px] text-white/50">
                        Пока пусто
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {grouped[col.key].map((order) => (
                          <OrderCard
                            key={order.id}
                            order={order}
                            nowMs={nowMs}
                            busyId={busyOrderId}
                            pendingCancelOrder={pendingCancel}
                            onChangeStatus={handleChangeStatus}
                            onRequestCancel={handleRequestCancel}
                            onUndoCancel={handleUndoCancel}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                ))}
              </div>
            ) : visibleOrdersForFilter.length === 0 ? (
              <div className="flex h-52 flex-col items-center justify-center rounded-[24px] border border-dashed border-white/10 bg-[#161618]/40 text-center text-white/55">
                <History className="mb-2 h-8 w-8 opacity-60" />
                <p className="text-[14px]">В этом разделе пока нет заказов</p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {visibleOrdersForFilter.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    nowMs={nowMs}
                    busyId={busyOrderId}
                    pendingCancelOrder={pendingCancel}
                    onChangeStatus={handleChangeStatus}
                    onRequestCancel={handleRequestCancel}
                    onUndoCancel={handleUndoCancel}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Вкладка «Стоп-лист» */
          <div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full max-w-[420px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45" />
                <input
                  type="search"
                  enterKeyHint="search"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Поиск позиции в стоп-листе..."
                  className="h-11 w-full rounded-full border border-white/[0.12] bg-[#161618] pl-10 pr-4 text-base text-white placeholder:text-white/50 focus:border-accent focus:outline-none sm:text-sm"
                />
              </div>
              <div className="text-[13px] tabular-nums text-white/60">
                Всего: <strong className="text-white">{products.length}</strong> · В стопе:{' '}
                <strong className={outOfStockCount > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                  {outOfStockCount}
                </strong>
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center rounded-[24px] border border-dashed border-white/10 bg-[#161618]/40 text-center text-white/55">
                <SearchX className="mb-2 h-8 w-8 opacity-60" />
                <p className="text-[14px]">По запросу «{stockSearch}» ничего не найдено</p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProducts.map((product) => {
                  const isBusy = busyProductId === product.id;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleStock(product)}
                      aria-pressed={product.in_stock}
                      aria-label={
                        product.in_stock
                          ? `Убрать ${product.name} в стоп-лист`
                          : `Вернуть ${product.name} в наличие`
                      }
                      className={`flex w-full items-center justify-between gap-3 rounded-[20px] border p-3 text-left transition active:scale-[0.99] disabled:opacity-60 ${
                        product.in_stock
                          ? 'border-white/[0.07] bg-[#161618] hover:border-white/20'
                          : 'border-rose-500/35 bg-rose-500/10 hover:border-rose-400/50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={optimizeImageUrl(product.image_url, 160, 70)}
                          alt={product.name}
                          loading="lazy"
                          decoding="async"
                          className={`h-14 w-14 shrink-0 rounded-[14px] object-cover ${
                            product.in_stock ? '' : 'opacity-60 grayscale'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-[14px] font-bold text-white">
                            {product.name}
                          </div>
                          <div className="mt-0.5 text-[12px] tabular-nums text-white/55">
                            {product.category_name} · {formatPrice(product.price)}
                          </div>
                          <div
                            className={`mt-1 text-[11px] font-semibold ${
                              product.in_stock ? 'text-emerald-400' : 'text-rose-300'
                            }`}
                          >
                            {product.in_stock ? 'В наличии' : 'В стопе'}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`relative flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition ${
                          product.in_stock ? 'bg-emerald-500' : 'bg-white/15'
                        }`}
                      >
                        <span
                          className={`h-6 w-6 rounded-full bg-white shadow transition ${
                            product.in_stock ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Тост с быстрой отменой удаления */}
      {pendingCancel && (
        <div
          role="status"
          aria-live="polite"
          className="mb-safe fixed inset-x-0 bottom-5 z-50 mx-auto flex max-w-[420px] items-center justify-between gap-3 rounded-full border border-rose-400/45 bg-[#161618]/95 px-5 py-3 text-[13.5px] shadow-2xl backdrop-blur-xl"
        >
          <span className="text-white">
            Заказ <strong className="tabular-nums">#{pendingCancel.orderNumber}</strong> будет отменён ({pendingCancel.secondsLeft} с)
          </span>
          <button
            type="button"
            onClick={handleUndoCancel}
            className="shrink-0 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-bold text-[#0A0A0A] active:scale-95"
          >
            Отмена
          </button>
        </div>
      )}
    </div>
  );
}
