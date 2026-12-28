import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  ChefHat,
  ChevronUp,
  Clock,
  Share,
  ShoppingBag,
  Store,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../api/client';
import { useCart } from '../context/CartContext';
import { formatPickupLabel, formatPrice, formatTimeShort } from '../utils/format';
import { isPushSupported, subscribeOrdersToPush } from '../utils/push';
import { ReviewPromptCard } from './SocialAndReviewLinks';

const PUSH_SUBSCRIBED_KEY = 'noir_roast_push_orders_v1';

function loadSubscribedOrders() {
  try {
    const raw = localStorage.getItem(PUSH_SUBSCRIBED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveSubscribedOrders(list) {
  try {
    localStorage.setItem(PUSH_SUBSCRIBED_KEY, JSON.stringify(list.slice(-30)));
  } catch {
    // ignore storage errors
  }
}

function isIosOutsidePwa() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  return isIos && !standalone;
}

function formatPromoSuffix(order) {
  if (!order?.promo_applied) return '';
  const pct = Number(order.promo_discount_percent);
  return pct > 0 ? ` · −${pct}%` : ' · скидка';
}

const STATUS_META = {
  new: {
    short: 'Скоро начнут готовить',
    badge: 'Принят',
    dotClass: 'bg-accent animate-pulse',
    textClass: 'text-accent-soft',
    borderClass: 'border-accent/45',
    step: 1,
    icon: Clock,
  },
  preparing: {
    short: 'Готовят',
    badge: 'Готовится',
    dotClass: 'bg-amber-400 animate-pulse',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-400/40',
    step: 2,
    icon: ChefHat,
  },
  ready: {
    short: 'Готов, можно забирать! ✨',
    badge: 'Готов!',
    dotClass: 'bg-emerald-400 animate-pulse',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-400/55',
    step: 3,
    icon: CheckCircle2,
  },
  completed: {
    short: 'Выдан',
    badge: 'Выдан',
    dotClass: 'bg-white/40',
    textClass: 'text-white/60',
    borderClass: 'border-white/10',
    step: 3,
    icon: CheckCircle2,
  },
  cancelled: {
    short: 'Отменён',
    badge: 'Отменён',
    dotClass: 'bg-rose-400',
    textClass: 'text-rose-300',
    borderClass: 'border-rose-500/35',
    step: 0,
    icon: XCircle,
  },
};

const SORT_WEIGHT = { ready: 0, preparing: 1, new: 2, completed: 3, cancelled: 4 };

export default function ActiveOrdersDock({
  hasCartItems = false,
  settings = null,
  stacked = false,
  onVisibilityChange = null,
}) {
  const { trackedOrderNumbers, untrackOrder } = useCart();
  const [orders, setOrders] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [pushState, setPushState] = useState('idle'); // idle | loading | done | error
  const [pushMsg, setPushMsg] = useState('');
  const [subscribedOrders, setSubscribedOrders] = useState(() => loadSubscribedOrders());
  const [browserSubscribed, setBrowserSubscribed] = useState(false);

  const fetchSeqRef = useRef(0);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 10000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!isPushSupported()) return;
    navigator.serviceWorker
      .getRegistration('/sw.js')
      .then((reg) => reg?.pushManager?.getSubscription())
      .then((sub) => setBrowserSubscribed(Boolean(sub)))
      .catch(() => {});
  }, []);

  const fetchAll = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    if (!trackedOrderNumbers.length) {
      setOrders([]);
      return;
    }
    const results = await Promise.all(
      trackedOrderNumbers.map(async (num) => {
        try {
          return await api.getOrderByNumber(num);
        } catch (err) {
          if (err.status === 404) {
            untrackOrder(num);
          }
          return null;
        }
      })
    );
    if (seq !== fetchSeqRef.current) return;
    setOrders(results.filter(Boolean));
  }, [trackedOrderNumbers, untrackOrder]);

  useEffect(() => {
    fetchAll();
    if (!trackedOrderNumbers.length) return undefined;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchAll();
      }
    }, 4000);
    return () => window.clearInterval(interval);
  }, [fetchAll, trackedOrderNumbers.length]);

  useEffect(() => {
    if (!expanded) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  const sortedOrders = useMemo(() => {
    return [...orders].sort((a, b) => {
      const wa = SORT_WEIGHT[a.status] ?? 9;
      const wb = SORT_WEIGHT[b.status] ?? 9;
      if (wa !== wb) return wa - wb;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [orders]);

  // Активные + недавно выданные/отменённые (теперь честно пересчитывается по nowMs)
  const visibleOrders = useMemo(() => {
    const COMPLETED_TTL_MS = 15 * 60 * 1000;
    return sortedOrders.filter((o) => {
      if (o.status === 'new' || o.status === 'preparing' || o.status === 'ready') return true;
      const refTime = o.completed_at || o.ready_at || o.created_at;
      const ageMs = nowMs - new Date(refTime).getTime();
      return ageMs < COMPLETED_TTL_MS;
    });
  }, [sortedOrders, nowMs]);

  useEffect(() => {
    onVisibilityChange?.(visibleOrders.length > 0);
  }, [visibleOrders.length, onVisibilityChange]);

  const activeOrderNumbers = useMemo(
    () =>
      visibleOrders
        .filter((o) => o.status === 'new' || o.status === 'preparing')
        .map((o) => o.order_number),
    [visibleOrders]
  );

  const allActiveSubscribed = useMemo(
    () =>
      browserSubscribed &&
      activeOrderNumbers.length > 0 &&
      activeOrderNumbers.every((num) => subscribedOrders.includes(num)),
    [activeOrderNumbers, subscribedOrders, browserSubscribed]
  );

  useEffect(() => {
    if (allActiveSubscribed) {
      setPushState('done');
    } else if (pushState === 'done') {
      setPushState('idle');
      setPushMsg('');
    }
  }, [allActiveSubscribed, pushState]);

  const handleEnablePush = async () => {
    setPushState('loading');
    setPushMsg('');
    try {
      await subscribeOrdersToPush(activeOrderNumbers);
      setBrowserSubscribed(true);
      setSubscribedOrders((prev) => {
        const next = Array.from(new Set([...prev, ...activeOrderNumbers]));
        saveSubscribedOrders(next);
        return next;
      });
      setPushState('done');
      setPushMsg('Пуш-уведомления включены — скажем, как будет готово!');
    } catch (err) {
      setPushState('error');
      setPushMsg(err.message || 'Не удалось включить уведомления.');
    }
  };

  if (visibleOrders.length === 0) return null;

  const primary = visibleOrders[0];
  const primaryMeta = STATUS_META[primary.status] || STATUS_META.new;
  const PrimaryIcon = primaryMeta.icon;
  const hasReady = visibleOrders.some((o) => o.status === 'ready');
  const activeCount = visibleOrders.filter(
    (o) => o.status === 'new' || o.status === 'preparing' || o.status === 'ready'
  ).length;
  const showIosPushHint = activeOrderNumbers.length > 0 && !isPushSupported() && isIosOutsidePwa();

  return (
    <>
      {/* Плавающая компактная пилюля снизу (или элемент flex-стека при stacked=true) */}
      <motion.div
        initial={{ y: 70, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 70, opacity: 0 }}
        className={
          stacked
            ? 'pointer-events-auto w-full'
            : `mb-safe fixed inset-x-0 z-40 mx-auto w-full max-w-[440px] px-4 transition-[bottom] duration-300 ${
                hasCartItems ? 'bottom-[82px]' : 'bottom-4'
              }`
        }
      >
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className={`flex w-full items-center justify-between gap-3 rounded-full border bg-[#141418]/95 px-4 py-2.5 text-left shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-xl transition active:scale-[0.98] ${
            hasReady
              ? 'border-emerald-400/55 shadow-[0_10px_28px_rgba(16,185,129,0.25)]'
              : primaryMeta.borderClass
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${primaryMeta.dotClass}`} />
            <div className="min-w-0">
              {visibleOrders.length === 1 ? (
                <div className="flex items-center gap-1.5 truncate text-[13px] font-bold text-white">
                  <span className="tabular-nums">#{primary.order_number}</span>
                  <span className="text-white/35">·</span>
                  <span className={`truncate ${primaryMeta.textClass}`}>{primaryMeta.short}</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 truncate text-[13px] font-bold text-white">
                  <span className="tabular-nums">
                    {activeCount > 0
                      ? `Заказы (${activeCount})`
                      : `Заказы (${visibleOrders.length})`}
                  </span>
                  <span className="text-white/35">·</span>
                  <span className={`truncate tabular-nums ${primaryMeta.textClass}`}>
                    #{primary.order_number} {primaryMeta.badge}
                  </span>
                </div>
              )}
              <div className="truncate text-[11px] text-white/55">
                {primary.items
                  ?.map((i) => `${i.product_name}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`)
                  .join(', ')}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.08] text-white/80">
              <PrimaryIcon className="h-3.5 w-3.5" />
            </span>
            <ChevronUp className="h-4 w-4 text-white/55" />
          </div>
        </button>
      </motion.div>

      {/* Раскрывающаяся шторка со всеми заказами гостя */}
      <AnimatePresence>
        {expanded && (
          <div className="pointer-events-auto fixed inset-0 z-50 flex items-end justify-center sm:items-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setExpanded(false)}
              className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Твои заказы"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 32, stiffness: 320 }}
              className="relative z-10 flex max-h-[86dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#0E0E10] shadow-2xl sm:rounded-[28px]"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
                <div>
                  <h2 className="text-[19px] font-extrabold text-white">
                    Твои заказы ({visibleOrders.length})
                  </h2>
                  <p className="text-[12px] text-white/55">
                    Статус обновляется автоматически каждые 4 сек
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Закрыть"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#161618] text-white/80 hover:text-white active:scale-95"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="no-scrollbar pb-safe-4 flex-1 space-y-3 overflow-y-auto px-5 pt-4">
                {activeOrderNumbers.length > 0 && isPushSupported() && (
                  <div className="rounded-[18px] border border-white/[0.08] bg-[#161618] p-3">
                    <button
                      type="button"
                      disabled={pushState === 'loading' || pushState === 'done'}
                      onClick={handleEnablePush}
                      className={`flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-[13px] font-bold transition active:scale-[0.98] ${
                        pushState === 'done'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-accent text-accent-fg hover:bg-accent-hover disabled:opacity-60'
                      }`}
                    >
                      {pushState === 'done' ? (
                        <>
                          <BellRing className="h-4 w-4" />
                          Уведомления включены
                        </>
                      ) : (
                        <>
                          <Bell className="h-4 w-4" />
                          {pushState === 'loading'
                            ? 'Подключаем...'
                            : 'Уведомить, когда будет готов'}
                        </>
                      )}
                    </button>
                    {pushMsg && (
                      <p
                        className={`mt-1.5 text-center text-[11.5px] ${
                          pushState === 'error' ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {pushMsg}
                      </p>
                    )}
                  </div>
                )}

                {showIosPushHint && (
                  <div className="flex items-start gap-2.5 rounded-[18px] border border-white/[0.08] bg-[#161618] p-3 text-[12px] leading-snug text-white/65">
                    <Bell className="mt-0.5 h-4 w-4 shrink-0 text-accent-soft" />
                    <span>
                      На iPhone пуш-уведомления работают с иконки на экране «Домой»:{' '}
                      <span className="inline-flex items-center gap-0.5 font-semibold text-white">
                        <Share className="h-3 w-3" /> Поделиться
                      </span>{' '}
                      → «На экран Домой».
                    </span>
                  </div>
                )}

                {visibleOrders.map((order) => {
                  const meta = STATUS_META[order.status] || STATUS_META.new;
                  const canHide = order.status === 'completed' || order.status === 'cancelled';

                  return (
                    <div
                      key={order.order_number}
                      className={`rounded-[22px] border bg-[#161618] p-4 ${meta.borderClass}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} />
                            <span className="text-[20px] font-extrabold tabular-nums text-white">
                              #{order.order_number}
                            </span>
                            <span className={`text-[12.5px] font-bold ${meta.textClass}`}>
                              {meta.short}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] tabular-nums text-white/60">
                            <span>{formatTimeShort(order.created_at)}</span>
                            <span>·</span>
                            {order.order_type === 'dine_in' ? (
                              <span className="inline-flex items-center gap-1">
                                <Store className="h-3 w-3 text-accent-soft" />
                                Стол №{order.table_number || '—'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <ShoppingBag className="h-3 w-3 text-accent-soft" />
                                С собой ·{' '}
                                {formatPickupLabel(
                                  order.pickup_time,
                                  order.created_at,
                                  nowMs,
                                  order.status === 'completed' || order.status === 'cancelled'
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        {canHide && (
                          <button
                            type="button"
                            onClick={() => untrackOrder(order.order_number)}
                            aria-label={`Скрыть заказ ${order.order_number}`}
                            title="Скрыть заказ"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/45 hover:bg-white/10 hover:text-white"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      {/* Мини прогресс-бар */}
                      {order.status !== 'cancelled' && (
                        <div className="mt-3 grid grid-cols-3 gap-1.5">
                          {['Принят', 'Готовят', 'Готов'].map((label, idx) => {
                            const filled = meta.step >= idx + 1;
                            return (
                              <div key={label}>
                                <div
                                  className={`h-1.5 rounded-full transition ${
                                    filled
                                      ? order.status === 'ready' || order.status === 'completed'
                                        ? 'bg-emerald-400'
                                        : 'bg-accent'
                                      : 'bg-white/10'
                                  }`}
                                />
                                <div
                                  className={`mt-1 text-[10px] font-medium ${
                                    filled ? 'text-white/80' : 'text-white/45'
                                  }`}
                                >
                                  {label}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Состав заказа */}
                      <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-2.5 text-[13px]">
                        {order.items.map((item) => (
                          <div key={item.id} className="flex justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-semibold text-white">
                                {item.product_name}
                                {item.quantity > 1 && (
                                  <span className="ml-1 tabular-nums text-white/60">
                                    ×{item.quantity}
                                  </span>
                                )}
                              </span>
                              {(item.volume_ml || item.modifiers_snapshot?.length > 0) && (
                                <div className="text-[11px] text-white/55">
                                  {[
                                    item.volume_ml ? `${item.volume_ml} мл` : null,
                                    ...(item.modifiers_snapshot || []).map((m) => m.name),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 font-semibold tabular-nums text-white/80">
                              {formatPrice(item.line_total)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                        <span className="text-[12px] text-white/55">
                          Итого{formatPromoSuffix(order)}
                        </span>
                        <span className="text-[15.5px] font-extrabold tabular-nums text-white">
                          {formatPrice(order.total_price)}
                        </span>
                      </div>

                      {(order.status === 'ready' || order.status === 'completed') &&
                        settings?.review_url && (
                          <div className="mt-3">
                            <ReviewPromptCard settings={settings} compact />
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
