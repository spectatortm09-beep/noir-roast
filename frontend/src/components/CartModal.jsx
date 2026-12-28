import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Minus,
  Percent,
  Plus,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../api/client';
import { useCart } from '../context/CartContext';
import { formatMacro, formatPrice, optimizeImageUrl } from '../utils/format';

const PICKUP_OPTIONS = ['Как можно скорее', 'Через 15 мин', 'Через 30 мин'];

export default function CartModal({
  open,
  onClose,
  allProducts,
  tableCount = 10,
  cafeSettings = null,
  onNotify = null,
}) {
  const navigate = useNavigate();
  const tableSectionRef = useRef(null);
  const resolvedTableCount = cafeSettings?.table_count || tableCount || 10;
  const isClosed = cafeSettings?.is_open === false;
  const openTime =
    cafeSettings?.open_time ||
    cafeSettings?.working_hours?.split(/[–-]/)[0]?.trim() ||
    '08:00';

  const tableNumbers = useMemo(
    () =>
      Array.from(
        { length: Math.max(1, Math.min(100, Number(resolvedTableCount) || 10)) },
        (_, i) => String(i + 1)
      ),
    [resolvedTableCount]
  );

  const {
    items,
    orderType,
    setOrderType,
    tableNumber,
    setTableNumber,
    pickupTime,
    setPickupTime,
    guestComment,
    setGuestComment,
    promoApplied,
    setPromoApplied,
    activePromo,
    promoPercent,
    hasOutOfStockItems,
    hasUpdatedItems,
    dismissPriceNotices,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
    trackOrder,
    totals,
  } = useCart();

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [tableError, setTableError] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setErrorMsg('');
    setTableError(false);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (tableNumber.trim() && tableError) {
      setTableError(false);
      setErrorMsg('');
    }
  }, [tableNumber, tableError]);

  // Блок апсейла: популярные позиции в наличии, которых ещё нет в корзине
  const upsellProducts = useMemo(() => {
    const inCartIds = new Set(items.map((it) => it.productId));
    return (allProducts || [])
      .filter((p) => p.in_stock && p.is_popular && !inCartIds.has(p.id))
      .slice(0, 3);
  }, [allProducts, items]);

  const handleAddUpsell = (p) => {
    const vols = Array.isArray(p.available_volumes) ? p.available_volumes : [];
    const defaultVol = vols[1] || vols[0] || null;
    addItem({ product: p, volumeOption: defaultVol, quantity: 1 });
    onNotify?.(`Добавлено: ${p.name}`);
  };

  const handleCheckout = async () => {
    if (items.length === 0 || submitting) return;
    setErrorMsg('');
    setTableError(false);

    if (isClosed) {
      setErrorMsg(`Кофейня сейчас закрыта. Откроемся в ${openTime}.`);
      return;
    }

    if (hasOutOfStockItems) {
      setErrorMsg('Убери из корзины позиции, которые закончились или изменились.');
      return;
    }

    if (orderType === 'dine_in' && !tableNumber.trim()) {
      setTableError(true);
      setErrorMsg('Выбери номер стола, чтобы мы принесли заказ прямо к тебе.');
      tableSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        order_type: orderType,
        table_number: orderType === 'dine_in' ? tableNumber.trim() : '',
        pickup_time: orderType === 'takeaway' ? pickupTime : 'К столу',
        guest_comment: guestComment.trim(),
        promo_applied: promoApplied,
        items: items.map((it) => ({
          product_id: it.productId,
          volume_ml: it.volumeMl,
          modifier_ids: it.modifierIds || [],
          quantity: it.quantity,
        })),
      };

      const order = await api.createOrder(payload);
      trackOrder(order.order_number);
      clearCart();
      onClose();
      navigate(`/order/${order.order_number}`);
    } catch (err) {
      setErrorMsg(err.message || 'Не удалось оформить заказ. Попробуй ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  const checkoutDisabled = submitting || hasOutOfStockItems || isClosed;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Ваш заказ"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
            className="relative z-10 flex h-[95dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#0E0E10] shadow-2xl sm:h-[90vh] sm:rounded-[28px]"
          >
            {/* Шапка корзины */}
            <div className="pt-safe-4 flex items-center justify-between border-b border-white/[0.07] px-5 pb-3.5">
              <div className="min-w-0 pr-2">
                <h2 className="text-[20px] font-extrabold tracking-tight text-white">Ваш заказ</h2>
                <p className="truncate text-[12px] text-white/55">
                  {cafeSettings?.name || 'NOIR ROAST'} · {cafeSettings?.address || 'ул. Центральная, 14'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть корзину"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#161618] text-white/80 hover:text-white active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Скроллируемое тело */}
            <div className="no-scrollbar flex-1 overflow-y-auto px-5 pb-48 pt-4">
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[#161618] text-white/35">
                    <ShoppingBag className="h-7 w-7" />
                  </div>
                  <p className="text-[16px] font-semibold text-white">Корзина пока пуста</p>
                  <p className="mt-1 text-[13px] text-white/55">
                    Выбери любимый кофе или выпечку из меню
                  </p>
                </div>
              ) : (
                <>
                  {/* Баннер, если кофейня закрыта */}
                  {isClosed && (
                    <div className="mb-3 flex items-start gap-2.5 rounded-[18px] border border-amber-400/35 bg-amber-500/15 px-3.5 py-2.5 text-[12.5px] text-amber-100">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                      <span>
                        Кофейня сейчас закрыта — оформление откроется в {openTime}. Корзина
                        сохранится.
                      </span>
                    </div>
                  )}

                  {/* Баннер, если цены обновились с момента добавления */}
                  {hasUpdatedItems && (
                    <div className="mb-3 flex items-start justify-between gap-2 rounded-[18px] border border-accent/40 bg-accent/15 px-3.5 py-2.5 text-[12.5px] text-white/90">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-accent-soft" />
                        <span>Цены или состав позиций обновились согласно актуальному меню.</span>
                      </div>
                      <button
                        type="button"
                        onClick={dismissPriceNotices}
                        className="shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold text-accent-soft hover:bg-white/10"
                      >
                        Ок
                      </button>
                    </div>
                  )}

                  {/* Переключатель В кофейне / С собой */}
                  <div
                    ref={tableSectionRef}
                    className={`rounded-[20px] border bg-[#161618] p-1.5 transition ${
                      tableError ? 'border-rose-500/70 shadow-[0_0_20px_rgba(244,63,94,0.2)]' : 'border-transparent'
                    }`}
                  >
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setOrderType('dine_in')}
                        className={`flex items-center justify-center gap-1.5 rounded-[15px] py-2.5 text-[13.5px] font-semibold transition ${
                          orderType === 'dine_in'
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-white/65 hover:text-white'
                        }`}
                      >
                        <Store className="h-4 w-4" />
                        За столом
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOrderType('takeaway');
                          setTableError(false);
                          setErrorMsg('');
                        }}
                        className={`flex items-center justify-center gap-1.5 rounded-[15px] py-2.5 text-[13.5px] font-semibold transition ${
                          orderType === 'takeaway'
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-white/65 hover:text-white'
                        }`}
                      >
                        <ShoppingBag className="h-4 w-4" />
                        С собой
                      </button>
                    </div>

                    {orderType === 'dine_in' ? (
                      <div className="mt-2.5 px-1.5 pb-1">
                        <div className="mb-2 flex items-center justify-between px-0.5">
                          <span
                            className={`text-[12.5px] ${
                              tableError ? 'font-semibold text-rose-300' : 'text-white/65'
                            }`}
                          >
                            {tableError ? 'Выбери номер стола!' : 'Выбери номер стола'}
                          </span>
                          {tableNumber.trim() && (
                            <span className="text-[12.5px] font-bold text-accent-soft">
                              Стол №{tableNumber.trim()}
                            </span>
                          )}
                        </div>
                        <div className="no-scrollbar max-h-[144px] overflow-y-auto">
                          <div className="grid grid-cols-5 gap-1.5">
                            {tableNumbers.map((num) => {
                              const active = tableNumber.trim() === num;
                              return (
                                <button
                                  key={num}
                                  type="button"
                                  onClick={() => setTableNumber(num)}
                                  className={`flex h-10 items-center justify-center rounded-xl text-[13.5px] font-bold tabular-nums transition active:scale-95 ${
                                    active
                                      ? 'bg-accent text-accent-fg shadow-[0_4px_14px_var(--accent-glow)]'
                                      : 'border border-white/[0.08] bg-[#0E0E10] text-white/75 hover:border-white/25 hover:text-white'
                                  }`}
                                >
                                  {num}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 px-1 pb-1">
                        {PICKUP_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setPickupTime(opt)}
                            className={`rounded-full px-3.5 py-2 text-[12.5px] font-medium transition ${
                              pickupTime === opt
                                ? 'bg-accent text-accent-fg'
                                : 'bg-[#0E0E10] text-white/65 hover:text-white'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Список позиций */}
                  <div className="mt-4 space-y-2.5">
                    {items.map((item) => {
                      const unavailable = item.inStock === false || item.removed;
                      return (
                        <div
                          key={item.key}
                          className={`flex gap-3 rounded-[20px] border p-3 ${
                            unavailable
                              ? 'border-rose-500/45 bg-rose-500/10'
                              : 'border-white/[0.06] bg-[#161618]'
                          }`}
                        >
                          <img
                            src={optimizeImageUrl(item.imageUrl, 180, 70)}
                            alt={item.name}
                            loading="lazy"
                            decoding="async"
                            className={`h-16 w-16 shrink-0 rounded-[14px] object-cover ${
                              unavailable ? 'opacity-50 grayscale' : ''
                            }`}
                          />
                          <div className="flex min-w-0 flex-1 flex-col justify-between">
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <div className="truncate text-[14px] font-semibold text-white">
                                  {item.name}
                                </div>
                                <div className="mt-0.5 text-[11.5px] leading-snug text-white/55">
                                  {[
                                    item.volumeMl ? `${item.volumeMl} мл` : null,
                                    ...item.modifiers.map((m) => m.name),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                                {unavailable && (
                                  <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10.5px] font-bold text-rose-200">
                                    {item.removed
                                      ? 'Удалено из меню — убери'
                                      : 'Закончилось — убери'}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => removeItem(item.key)}
                                aria-label={`Удалить ${item.name}`}
                                className="-mr-1.5 -mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/45 transition hover:bg-white/[0.06] hover:text-rose-400 active:scale-95"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>

                            <div className="mt-2 flex items-center justify-between gap-2">
                              <div className="flex items-baseline gap-1.5 tabular-nums">
                                <span
                                  className={`text-[14px] font-bold ${
                                    unavailable ? 'text-white/50 line-through' : 'text-white'
                                  }`}
                                >
                                  {formatPrice(item.unitPrice * item.quantity)}
                                </span>
                                {item.priceChanged &&
                                  item.prevUnitPrice !== undefined &&
                                  item.prevUnitPrice !== item.unitPrice && (
                                    <span className="text-[11px] text-white/45 line-through">
                                      {formatPrice(item.prevUnitPrice * item.quantity)}
                                    </span>
                                  )}
                              </div>

                              <div className="flex items-center gap-1.5 rounded-full bg-[#0E0E10] p-1">
                                <button
                                  type="button"
                                  aria-label={`Уменьшить ${item.name}`}
                                  onClick={() => updateQuantity(item.key, -1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white active:scale-90"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="min-w-[20px] text-center text-[13.5px] font-bold tabular-nums">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={unavailable}
                                  aria-label={`Увеличить ${item.name}`}
                                  onClick={() => updateQuantity(item.key, 1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white active:scale-90 disabled:opacity-40"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Общий КБЖУ */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[16px] border border-white/[0.06] bg-[#161618]/80 px-4 py-2.5 text-[12px] tabular-nums">
                    <span className="text-white/55">Итого КБЖУ</span>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-semibold text-white/90">
                      <span>{totals.calories} ккал</span>
                      <span className="text-white/30">·</span>
                      <span>Б {formatMacro(totals.proteins)}</span>
                      <span>Ж {formatMacro(totals.fats)}</span>
                      <span>У {formatMacro(totals.carbs)}</span>
                      {totals.caffeine > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-accent-soft">
                          <Zap className="h-3 w-3" />
                          {totals.caffeine} мг
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Блок апсейла */}
                  {upsellProducts.length > 0 && (
                    <div className="mt-5">
                      <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-white/80">
                        <Sparkles className="h-3.5 w-3.5 text-accent-soft" />
                        Добавить к заказу?
                      </div>
                      <div className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
                        {upsellProducts.map((p) => {
                          const vols = Array.isArray(p.available_volumes) ? p.available_volumes : [];
                          const defVol = vols[1] || vols[0] || null;
                          const defPrice =
                            Math.round(Number(p.price) + Number(defVol?.price_delta || 0));
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleAddUpsell(p)}
                              className="flex w-[166px] shrink-0 items-center gap-2.5 rounded-[18px] border border-white/[0.07] bg-[#161618] p-2 text-left transition hover:border-white/20 active:scale-95"
                            >
                              <img
                                src={optimizeImageUrl(p.image_url, 140, 70)}
                                alt={p.name}
                                loading="lazy"
                                decoding="async"
                                className="h-11 w-11 shrink-0 rounded-[12px] object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="line-clamp-2 text-[11.5px] font-semibold leading-tight text-white">
                                  {p.name}
                                </div>
                                <div className="mt-0.5 text-[11.5px] font-bold tabular-nums text-accent-soft">
                                  +{formatPrice(defPrice)}
                                  {defVol?.ml ? (
                                    <span className="ml-1 font-normal text-white/50">
                                      {defVol.ml} мл
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Тоггл промо-скидки (показывается только если в админке активен скидочный баннер) */}
                  {activePromo && promoPercent > 0 && (
                    <button
                      type="button"
                      onClick={() => setPromoApplied(!promoApplied)}
                      className={`mt-4 flex w-full items-center justify-between rounded-[20px] border p-3.5 transition ${
                        promoApplied
                          ? 'border-accent/70 bg-accent/15'
                          : 'border-white/[0.07] bg-[#161618]'
                      }`}
                    >
                      <div className="flex items-center gap-3 text-left">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                            promoApplied
                              ? 'bg-accent text-accent-fg'
                              : 'bg-white/10 text-white/70'
                          }`}
                        >
                          <Percent className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="text-[13.5px] font-semibold text-white">
                            Промо-скидка {promoPercent}%
                          </div>
                          <div className="text-[11.5px] tabular-nums text-white/55">
                            {promoApplied
                              ? `Экономия ${formatPrice(totals.discountAmount)}`
                              : activePromo.promo_code
                              ? `Нажми, чтобы применить ${activePromo.promo_code}`
                              : 'Нажми, чтобы применить скидку'}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${
                          promoApplied ? 'bg-accent' : 'bg-white/15'
                        }`}
                      >
                        <span
                          className={`h-5 w-5 rounded-full bg-white shadow transition ${
                            promoApplied ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  )}

                  {/* Комментарий бариста */}
                  <div className="mt-4">
                    <label
                      htmlFor="guest-comment-input"
                      className="mb-1.5 block text-[12.5px] font-medium text-white/65"
                    >
                      Комментарий для бариста
                    </label>
                    <textarea
                      id="guest-comment-input"
                      rows={2}
                      value={guestComment}
                      onChange={(e) => setGuestComment(e.target.value)}
                      placeholder="Например: погорячее, без корицы, крышку отдельно..."
                      className="w-full resize-none rounded-[18px] border border-white/10 bg-[#161618] px-3.5 py-2.5 text-base text-white placeholder:text-white/45 focus:border-accent focus:outline-none sm:text-sm"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Нижний блок оформления с фиксированным выводом ошибки */}
            {items.length > 0 && (
              <div className="pb-safe-4 absolute inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#0E0E10]/95 px-5 pt-3 backdrop-blur-xl">
                {errorMsg && (
                  <div
                    role="alert"
                    className="mb-2.5 flex items-start gap-2 rounded-[14px] border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-[12.5px] text-rose-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="mb-2.5 flex items-center justify-between text-[13px]">
                  <span className="text-white/60">
                    {promoApplied
                      ? `Скидка ${promoPercent}% (−${formatPrice(totals.discountAmount)})`
                      : 'К оплате'}
                  </span>
                  <div className="flex items-baseline gap-2 tabular-nums">
                    {promoApplied && (
                      <span className="text-[12.5px] text-white/45 line-through">
                        {formatPrice(totals.subtotal)}
                      </span>
                    )}
                    <span className="text-[19px] font-extrabold text-white">
                      {formatPrice(totals.totalPrice)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={checkoutDisabled}
                  onClick={handleCheckout}
                  className="flex w-full items-center justify-center rounded-full bg-gradient-to-r from-accent-deep to-accent py-3.5 text-[15.5px] font-bold text-accent-fg shadow-[0_10px_28px_var(--accent-glow)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {isClosed
                    ? `Закрыты до ${openTime}`
                    : hasOutOfStockItems
                    ? 'Убери недоступные позиции'
                    : submitting
                    ? 'Отправляем бариста...'
                    : 'Оформить заказ'}
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
