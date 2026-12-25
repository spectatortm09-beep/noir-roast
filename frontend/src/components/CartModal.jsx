import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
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

export default function CartModal({ open, onClose, allProducts, tableCount = 10 }) {
  const navigate = useNavigate();
  const tableNumbers = useMemo(
    () => Array.from({ length: Math.max(1, Math.min(100, Number(tableCount) || 10)) }, (_, i) => String(i + 1)),
    [tableCount]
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
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
    trackOrder,
    totals,
  } = useCart();

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setErrorMsg('');
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Блок апсейла: популярные позиции в наличии, которых ещё нет в корзине
  const upsellProducts = useMemo(() => {
    const inCartIds = new Set(items.map((it) => it.productId));
    return (allProducts || [])
      .filter((p) => p.in_stock && p.is_popular && !inCartIds.has(p.id))
      .slice(0, 3);
  }, [allProducts, items]);

  const handleCheckout = async () => {
    if (items.length === 0 || submitting) return;
    setErrorMsg('');

    if (orderType === 'dine_in' && !tableNumber.trim()) {
      setErrorMsg('Укажи номер стола, чтобы мы принесли заказ прямо к тебе.');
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
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
            className="relative z-10 flex h-[95dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[30px] border border-white/10 bg-[#0E0E10] shadow-2xl sm:h-[90vh] sm:rounded-[30px]"
          >
            {/* Шапка корзины */}
            <div className="pt-safe-4 flex items-center justify-between border-b border-white/[0.07] px-5 pb-3.5">
              <div>
                <h2 className="text-[20px] font-extrabold tracking-tight text-white">Ваш заказ</h2>
                <p className="text-[12px] text-white/45">NOIR ROAST · ул. Центральная, 14</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть корзину"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#161618] text-white/80 hover:text-white active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Скроллируемое тело */}
            <div className="no-scrollbar flex-1 overflow-y-auto px-5 pb-36 pt-4">
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[#161618] text-white/30">
                    <ShoppingBag className="h-7 w-7" />
                  </div>
                  <p className="text-[16px] font-semibold text-white">Корзина пока пуста</p>
                  <p className="mt-1 text-[13px] text-white/45">
                    Выбери любимый кофе или выпечку из меню
                  </p>
                </div>
              ) : (
                <>
                  {/* Переключатель В кофейне / С собой */}
                  <div className="rounded-[20px] bg-[#161618] p-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setOrderType('dine_in')}
                        className={`flex items-center justify-center gap-1.5 rounded-[15px] py-2.5 text-[13.5px] font-semibold transition ${
                          orderType === 'dine_in'
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        <Store className="h-4 w-4" />
                        За столом
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderType('takeaway')}
                        className={`flex items-center justify-center gap-1.5 rounded-[15px] py-2.5 text-[13.5px] font-semibold transition ${
                          orderType === 'takeaway'
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        <ShoppingBag className="h-4 w-4" />
                        С собой
                      </button>
                    </div>

                    {orderType === 'dine_in' ? (
                      <div className="mt-2.5 px-1.5 pb-1">
                        <div className="mb-2 flex items-center justify-between px-0.5">
                          <span className="text-[12.5px] text-white/65">Выбери номер стола</span>
                          {tableNumber.trim() && (
                            <span className="text-[12.5px] font-bold text-accent-soft">
                              Стол №{tableNumber.trim()}
                            </span>
                          )}
                        </div>
                        <div className="no-scrollbar max-h-[132px] overflow-y-auto">
                          <div className="grid grid-cols-5 gap-1.5">
                            {tableNumbers.map((num) => {
                            const active = tableNumber.trim() === num;
                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() => setTableNumber(num)}
                                className={`flex h-9 items-center justify-center rounded-xl text-[13.5px] font-bold transition active:scale-95 ${
                                  active
                                    ? 'bg-accent text-white shadow-[0_4px_14px_var(--accent-glow)]'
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
                            className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                              pickupTime === opt
                                ? 'bg-accent text-white'
                                : 'bg-[#0E0E10] text-white/60 hover:text-white'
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
                    {items.map((item) => (
                      <div
                        key={item.key}
                        className="flex gap-3 rounded-[20px] border border-white/[0.06] bg-[#161618] p-3"
                      >
                        <img
                          src={optimizeImageUrl(item.imageUrl, 180, 70)}
                          alt={item.name}
                          loading="lazy"
                          decoding="async"
                          className="h-16 w-16 shrink-0 rounded-[14px] object-cover"
                        />
                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate text-[14px] font-semibold text-white">
                                {item.name}
                              </div>
                              <div className="mt-0.5 text-[11.5px] leading-snug text-white/45">
                                {[
                                  item.volumeMl ? `${item.volumeMl} мл` : null,
                                  ...item.modifiers.map((m) => m.name),
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeItem(item.key)}
                              aria-label="Удалить позицию"
                              className="text-white/30 transition hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="mt-2 flex items-center justify-between">
                            <span className="text-[14px] font-bold text-white">
                              {formatPrice(item.unitPrice * item.quantity)}
                            </span>

                            <div className="flex items-center gap-2 rounded-full bg-[#0E0E10] px-1.5 py-1">
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.key, -1)}
                                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white active:scale-90"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[18px] text-center text-[13px] font-bold">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.key, 1)}
                                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white active:scale-90"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Общий КБЖУ */}
                  <div className="mt-4 flex items-center justify-between rounded-[16px] border border-white/[0.06] bg-[#161618]/80 px-4 py-2.5 text-[12px]">
                    <span className="text-white/50">Итого КБЖУ</span>
                    <div className="flex items-center gap-2.5 font-semibold text-white/90">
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
                      <div className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5">
                        {upsellProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => addItem({ product: p, quantity: 1 })}
                            className="flex w-[156px] shrink-0 items-center gap-2.5 rounded-[18px] border border-white/[0.07] bg-[#161618] p-2 text-left transition hover:border-white/20 active:scale-95"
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
                              <div className="mt-0.5 text-[11.5px] font-bold text-accent-soft">
                                +{formatPrice(p.price)}
                              </div>
                            </div>
                          </button>
                        ))}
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
                          className={`flex h-9 w-9 items-center justify-center rounded-full ${
                            promoApplied ? 'bg-accent text-white' : 'bg-white/10 text-white/70'
                          }`}
                        >
                          <Percent className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="text-[13.5px] font-semibold text-white">
                            Промо-скидка {promoPercent}%
                          </div>
                          <div className="text-[11.5px] text-white/50">
                            {promoApplied
                              ? `Экономия ${formatPrice(totals.discountAmount)}`
                              : activePromo.promo_code
                              ? `Нажми, чтобы применить ${activePromo.promo_code}`
                              : 'Нажми, чтобы применить скидку'}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`flex h-6 w-11 items-center rounded-full p-0.5 transition ${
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
                    <label className="mb-1.5 block text-[12.5px] font-medium text-white/60">
                      Комментарий для бариста
                    </label>
                    <textarea
                      rows={2}
                      value={guestComment}
                      onChange={(e) => setGuestComment(e.target.value)}
                      placeholder="Например: погорячее, без корицы, крышку отдельно..."
                      className="w-full resize-none rounded-[18px] border border-white/10 bg-[#161618] px-3.5 py-2.5 text-[13.5px] text-white placeholder:text-white/30 focus:border-accent focus:outline-none"
                    />
                  </div>

                  {errorMsg && (
                    <div className="mt-3 flex items-start gap-2 rounded-[16px] border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-[12.5px] text-rose-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Нижний блок оформления */}
            {items.length > 0 && (
              <div className="pb-safe absolute inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#0E0E10]/95 px-5 pb-4 pt-3 backdrop-blur-xl">
                <div className="mb-2.5 flex items-center justify-between text-[13px]">
                  <span className="text-white/55">
                    {promoApplied
                      ? `Скидка ${promoPercent}% (−${formatPrice(totals.discountAmount)})`
                      : 'К оплате'}
                  </span>
                  <div className="flex items-baseline gap-2">
                    {promoApplied && (
                      <span className="text-[12.5px] text-white/40 line-through">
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
                  disabled={submitting}
                  onClick={handleCheckout}
                  className="flex w-full items-center justify-center rounded-full bg-gradient-to-r from-accent to-accent-soft py-3.5 text-[15.5px] font-bold text-white shadow-[0_10px_28px_var(--accent-glow)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
                >
                  {submitting ? 'Отправляем бариста...' : 'Оформить заказ'}
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
