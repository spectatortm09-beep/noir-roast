import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  RefreshCw,
  Share,
  ShoppingBag,
  Store,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { api } from '../api/client';
import { useCart } from '../context/CartContext';
import { formatPickupLabel, formatPrice, formatTimeShort } from '../utils/format';
import { isPushSupported, subscribeOrdersToPush } from '../utils/push';
import { applyAccentTheme } from '../utils/theme';
import { applyPageSeo } from '../utils/seo';
import { ReviewPromptCard, SocialLinksRow } from '../components/SocialAndReviewLinks';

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

function saveSubscribedOrder(code) {
  try {
    const list = loadSubscribedOrders();
    const next = Array.from(new Set([...list, code])).slice(-30);
    localStorage.setItem(PUSH_SUBSCRIBED_KEY, JSON.stringify(next));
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

function formatPromoLabel(order) {
  if (!order?.promo_applied) return '';
  const pct = Number(order.promo_discount_percent);
  return pct > 0 ? ` (скидка ${pct}%)` : ' (со скидкой)';
}

const STEPS = [
  {
    key: 'new',
    title: 'Заказ принят',
    subtitle: 'Уже видим его на баре',
    icon: Clock,
  },
  {
    key: 'preparing',
    title: 'Бариста готовит',
    subtitle: 'Варим эспрессо и взбиваем молоко',
    icon: ChefHat,
  },
  {
    key: 'ready',
    title: 'Готово, можно забирать!',
    subtitle: 'Ждём тебя у выдачи или уже несём к столу',
    icon: CheckCircle2,
  },
];

function getStepIndex(status) {
  switch (status) {
    case 'new':
      return 0;
    case 'preparing':
      return 1;
    case 'ready':
    case 'completed':
      return 2;
    default:
      return -1;
  }
}

export default function OrderTrackerPage() {
  const { orderNumber } = useParams();
  const { trackOrder, untrackOrder } = useCart();

  const [order, setOrder] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState('');
  const [connectionLost, setConnectionLost] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [pushState, setPushState] = useState('idle');
  const [pushMsg, setPushMsg] = useState('');

  const fetchSeqRef = useRef(0);
  const isTerminalRef = useRef(false);
  const notFoundRef = useRef(false);
  const orderRef = useRef(null);
  orderRef.current = order;

  const normalizedCode = String(orderNumber || '').trim().toUpperCase();

  // Сбрасываем состояние при переходе на другой :orderNumber
  useEffect(() => {
    fetchSeqRef.current += 1;
    isTerminalRef.current = false;
    notFoundRef.current = false;
    setOrder(null);
    setLoading(true);
    setNotFoundError('');
    setConnectionLost(false);
    setPushState('idle');
    setPushMsg('');

    if (isPushSupported() && normalizedCode) {
      const saved = loadSubscribedOrders().includes(normalizedCode);
      if (saved) {
        navigator.serviceWorker
          .getRegistration('/sw.js')
          .then((reg) => reg?.pushManager?.getSubscription())
          .then((sub) => {
            if (sub) setPushState('done');
          })
          .catch(() => {});
      }
    }
  }, [normalizedCode]);

  const handleEnablePush = async () => {
    if (!order) return;
    setPushState('loading');
    setPushMsg('');
    try {
      await subscribeOrdersToPush([order.order_number]);
      saveSubscribedOrder(String(order.order_number).toUpperCase());
      setPushState('done');
      setPushMsg('Пуш придёт, как только заказ будет готов ✨');
    } catch (err) {
      setPushState('error');
      setPushMsg(err.message || 'Не удалось включить уведомления.');
    }
  };

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 10000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    applyPageSeo({
      title: `Заказ #${orderNumber} — NOIR ROAST`,
      description: 'Отслеживание статуса готовности заказа.',
      robots: 'noindex, nofollow',
      canonicalPath: `/order/${orderNumber}`,
    });
  }, [orderNumber]);

  useEffect(() => {
    api
      .getSettings()
      .then((data) => {
        setSettings(data);
        if (data?.accent_color) applyAccentTheme(data.accent_color);
      })
      .catch(() => {});
  }, []);

  const fetchOrder = useCallback(async () => {
    if (!orderNumber) return;
    const seq = ++fetchSeqRef.current;
    try {
      const data = await api.getOrderByNumber(orderNumber);
      if (seq !== fetchSeqRef.current) return;
      setOrder(data);
      trackOrder(data.order_number);
      setNotFoundError('');
      setConnectionLost(false);
      notFoundRef.current = false;
      isTerminalRef.current = data.status === 'completed' || data.status === 'cancelled';
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      if (err.status === 404) {
        notFoundRef.current = true;
        isTerminalRef.current = true;
        untrackOrder(orderNumber);
        setOrder(null);
        setNotFoundError(err.message || 'Заказ не найден.');
        setConnectionLost(false);
      } else if (orderRef.current) {
        // Сохраняем последний загруженный заказ — не пугаем экраном 404 при лаге сети
        setConnectionLost(true);
      } else {
        setNotFoundError(err.message || 'Не удалось загрузить заказ. Проверь интернет.');
        setConnectionLost(true);
      }
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [orderNumber, trackOrder, untrackOrder]);

  useEffect(() => {
    fetchOrder();
    const interval = window.setInterval(() => {
      if (isTerminalRef.current || notFoundRef.current) return;
      if (document.visibilityState === 'visible') {
        fetchOrder();
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, [fetchOrder]);

  const stepIdx = getStepIndex(order?.status);
  const isCancelled = order?.status === 'cancelled';
  const isCompleted = order?.status === 'completed';
  const isFinal = isCompleted || isCancelled;
  const showIosPushHint =
    (order?.status === 'new' || order?.status === 'preparing') &&
    !isPushSupported() &&
    isIosOutsidePwa();

  return (
    <div className="mx-auto min-h-screen w-full max-w-[440px] border-x border-white/[0.08] bg-[#0A0A0A] px-5 pb-10 pt-5 shadow-[0_0_80px_rgba(0,0,0,0.85)]">
      {/* Верхняя шапка */}
      <div className="pt-safe flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/10 bg-[#161618] px-4 text-[13px] font-medium text-white/85 transition hover:text-white active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" />
          В меню
        </Link>

        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold ${
            connectionLost
              ? 'border-rose-500/35 bg-rose-500/15 text-rose-200'
              : isFinal
              ? 'border-white/15 bg-white/[0.06] text-white/65'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              connectionLost
                ? 'bg-rose-400'
                : isFinal
                ? 'bg-white/45'
                : 'animate-pulse bg-emerald-400'
            }`}
          />
          {connectionLost ? 'Нет связи' : isFinal ? 'Завершён' : 'Live'}
        </div>
      </div>

      {loading ? (
        <div className="mt-10 space-y-4">
          <div className="h-32 animate-pulse rounded-[26px] bg-[#161618]" />
          <div className="h-52 animate-pulse rounded-[26px] bg-[#161618]" />
        </div>
      ) : notFoundError || !order ? (
        <div className="mt-16 flex flex-col items-center text-center">
          <Coffee className="mb-3 h-10 w-10 text-white/35" />
          <h1 className="text-[20px] font-bold text-white">
            {connectionLost ? 'Нет связи с сервером' : `Заказ #${orderNumber} не найден`}
          </h1>
          <p className="mt-1.5 text-[13.5px] text-white/55">{notFoundError}</p>
          <div className="mt-5 flex items-center gap-2.5">
            {connectionLost && (
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  fetchOrder();
                }}
                className="rounded-full bg-accent px-5 py-2.5 text-[14px] font-semibold text-accent-fg active:scale-95"
              >
                Повторить
              </button>
            )}
            <Link
              to="/"
              className="rounded-full border border-white/15 bg-[#161618] px-5 py-2.5 text-[14px] font-semibold text-white"
            >
              К меню
            </Link>
          </div>
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6 space-y-4"
        >
          {connectionLost && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-[18px] border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-[12.5px] text-rose-100"
            >
              <span className="inline-flex items-center gap-2">
                <WifiOff className="h-4 w-4 shrink-0 text-rose-300" />
                Нет связи — показываем последний статус
              </span>
              <button
                type="button"
                onClick={fetchOrder}
                className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-white/20"
              >
                Повторить
              </button>
            </div>
          )}

          {/* Карточка номера заказа */}
          <div
            className={`relative overflow-hidden rounded-[28px] border p-5 ${
              isCancelled
                ? 'border-rose-500/30 bg-rose-500/10'
                : order.status === 'ready'
                ? 'border-emerald-400/40 bg-gradient-to-br from-emerald-500/20 to-[#161618]'
                : 'border-accent/35 bg-gradient-to-br from-accent/20 via-[#161618] to-[#161618]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[12px] font-semibold uppercase tracking-wider text-white/60">
                  Твой заказ
                </div>
                <h1 className="mt-1 text-[44px] font-extrabold leading-none tracking-tight tabular-nums text-white">
                  #{order.order_number}
                </h1>
              </div>
              <span className="rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[12px] font-semibold tabular-nums text-white/90">
                {formatTimeShort(order.created_at)}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {order.order_type === 'dine_in' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12.5px] font-semibold text-white">
                  <Store className="h-3.5 w-3.5 text-accent-soft" />
                  Стол №{order.table_number || '—'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12.5px] font-semibold tabular-nums text-white">
                  <ShoppingBag className="h-3.5 w-3.5 text-accent-soft" />
                  С собой ·{' '}
                  {formatPickupLabel(
                    order.pickup_time,
                    order.created_at,
                    nowMs,
                    isCompleted || isCancelled
                  )}
                </span>
              )}

              <span className="rounded-full bg-black/30 px-3 py-1 text-[12.5px] font-semibold text-white/90">
                {isCompleted ? 'Выдан ✨' : order.status_label}
              </span>
            </div>
          </div>

          {/* Прогресс-бар статусов */}
          {isCancelled ? (
            <div className="flex items-center gap-3 rounded-[24px] border border-rose-500/25 bg-[#161618] p-5 text-rose-200">
              <XCircle className="h-8 w-8 shrink-0 text-rose-400" />
              <div>
                <div className="text-[16px] font-bold">Заказ отменён</div>
                <p className="mt-0.5 text-[13px] text-white/60">
                  Если это ошибка — подойди, пожалуйста, к бариста на баре.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-[26px] border border-white/[0.07] bg-[#161618] p-5">
              <div className="mb-5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  initial={false}
                  animate={{ width: `${((stepIdx + 1) / STEPS.length) * 100}%` }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className={`h-full rounded-full ${
                    stepIdx === 2
                      ? 'bg-gradient-to-r from-accent to-emerald-400'
                      : 'bg-gradient-to-r from-accent-deep to-accent-soft'
                  }`}
                />
              </div>

              <div className="space-y-4">
                {STEPS.map((step, idx) => {
                  const Icon = step.icon;
                  const done =
                    idx < stepIdx || (idx === 2 && (order.status === 'ready' || isCompleted));
                  const active = idx === stepIdx && !isCompleted;

                  return (
                    <div key={step.key} className="flex items-start gap-3.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${
                          done
                            ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                            : active
                            ? 'border-accent bg-accent text-accent-fg shadow-[0_0_20px_var(--accent-glow)]'
                            : 'border-white/10 bg-[#0E0E10] text-white/35'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="pt-0.5">
                        <div
                          className={`text-[15px] font-bold ${
                            done || active ? 'text-white' : 'text-white/50'
                          }`}
                        >
                          {step.title}
                        </div>
                        <div className="mt-0.5 text-[12.5px] text-white/55">{step.subtitle}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Состав заказа */}
          <div className="rounded-[26px] border border-white/[0.07] bg-[#161618] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-white">Состав заказа</h2>
              <button
                type="button"
                onClick={fetchOrder}
                className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] text-white/60 hover:bg-white/[0.06] hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Обновить
              </button>
            </div>

            <div className="space-y-3">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 border-b border-white/[0.06] pb-3 last:border-b-0 last:pb-0"
                >
                  <div>
                    <div className="text-[14px] font-semibold text-white">
                      {item.product_name}{' '}
                      <span className="tabular-nums text-white/55">× {item.quantity}</span>
                    </div>
                    {(item.volume_ml || item.modifiers_snapshot?.length > 0) && (
                      <div className="mt-0.5 text-[12px] text-white/55">
                        {[
                          item.volume_ml ? `${item.volume_ml} мл` : null,
                          ...(item.modifiers_snapshot || []).map((m) => m.name),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-[14px] font-bold tabular-nums text-white">
                    {formatPrice(item.line_total)}
                  </div>
                </div>
              ))}
            </div>

            {order.guest_comment && (
              <div className="mt-3 rounded-[14px] bg-[#0E0E10] px-3 py-2 text-[12.5px] text-white/75">
                <span className="text-white/50">Комментарий: </span>
                {order.guest_comment}
              </div>
            )}

            <div className="mt-4 flex items-center justify-between border-t border-white/[0.08] pt-3">
              <span className="text-[13.5px] text-white/60">
                Итого{formatPromoLabel(order)}
              </span>
              <span className="text-[20px] font-extrabold tabular-nums text-white">
                {formatPrice(order.total_price)}
              </span>
            </div>
          </div>

          {(order.status === 'new' || order.status === 'preparing') && isPushSupported() && (
            <div className="rounded-[22px] border border-white/[0.08] bg-[#161618] p-3.5">
              <button
                type="button"
                disabled={pushState === 'loading' || pushState === 'done'}
                onClick={handleEnablePush}
                className={`flex w-full items-center justify-center gap-2 rounded-full py-3 text-[14px] font-bold transition active:scale-[0.98] ${
                  pushState === 'done'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-accent text-accent-fg shadow-[0_8px_22px_var(--accent-glow)] hover:bg-accent-hover disabled:opacity-60'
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
                  className={`mt-2 text-center text-[12px] ${
                    pushState === 'error' ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  {pushMsg}
                </p>
              )}
            </div>
          )}

          {showIosPushHint && (
            <div className="flex items-start gap-2.5 rounded-[22px] border border-white/[0.08] bg-[#161618] p-3.5 text-[12.5px] leading-snug text-white/65">
              <Bell className="mt-0.5 h-4 w-4 shrink-0 text-accent-soft" />
              <span>
                Чтобы получать пуш на iPhone, открой меню с иконки на экране «Домой»:{' '}
                <span className="inline-flex items-center gap-0.5 font-semibold text-white">
                  <Share className="h-3 w-3" /> Поделиться
                </span>{' '}
                → «На экран Домой».
              </span>
            </div>
          )}

          {(order.status === 'ready' || isCompleted) && (
            <ReviewPromptCard settings={settings} compact />
          )}

          <Link
            to="/"
            className="flex w-full items-center justify-center rounded-full border border-white/10 bg-[#161618] py-3.5 text-[14.5px] font-semibold text-white transition hover:bg-white/10 active:scale-[0.98]"
          >
            Заказать ещё
          </Link>

          <div className="pt-2">
            <SocialLinksRow settings={settings} />
          </div>
        </motion.div>
      )}
    </div>
  );
}
