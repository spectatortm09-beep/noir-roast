import React from 'react';
import { AlertCircle, ShoppingBag } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatPrice } from '../utils/format';

export default function CartBar({
  count,
  totalPrice,
  promoApplied,
  promoPercent = 0,
  hasOutOfStock = false,
  onOpen,
}) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ y: 90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 90, opacity: 0 }}
          transition={{ type: 'spring', damping: 24, stiffness: 300 }}
          className="w-full"
        >
          <button
            type="button"
            onClick={onOpen}
            className="flex w-full items-center justify-between gap-2 rounded-full bg-gradient-to-r from-accent-deep to-accent px-5 py-3.5 text-accent-fg shadow-[0_14px_38px_var(--accent-glow)] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 active:scale-[0.98]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/15 text-[13px] font-bold tabular-nums">
                {count}
              </span>
              <span className="truncate text-[15px] font-semibold">Корзина</span>
              {promoApplied && promoPercent > 0 && (
                <span className="shrink-0 rounded-full bg-black/20 px-2 py-0.5 text-[11px] font-bold tabular-nums">
                  −{promoPercent}%
                </span>
              )}
              {hasOutOfStock && (
                <span
                  title="В корзине есть позиция из стоп-листа"
                  aria-label="В корзине есть позиция из стоп-листа"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-[#0A0A0A]"
                >
                  <AlertCircle className="h-3 w-3" />
                  проверь
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2 text-[16px] font-extrabold tabular-nums">
              <span>{formatPrice(totalPrice)}</span>
              <ShoppingBag className="h-4 w-4 opacity-90" />
            </div>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
