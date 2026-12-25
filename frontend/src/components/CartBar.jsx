import React from 'react';
import { ShoppingBag } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatPrice } from '../utils/format';

export default function CartBar({ count, totalPrice, promoApplied, promoPercent = 0, onOpen }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ y: 90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 90, opacity: 0 }}
          transition={{ type: 'spring', damping: 24, stiffness: 300 }}
          className="mb-safe fixed inset-x-0 bottom-4 z-40 mx-auto w-full max-w-[440px] px-4"
        >
          <button
            type="button"
            onClick={onOpen}
            className="flex w-full items-center justify-between rounded-full bg-gradient-to-r from-accent-deep via-accent to-accent-soft px-5 py-3.5 text-white shadow-[0_14px_38px_var(--accent-glow)] transition hover:brightness-110 active:scale-[0.98]"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-[13px] font-bold">
                {count}
              </span>
              <span className="text-[15px] font-semibold">Корзина</span>
              {promoApplied && promoPercent > 0 && (
                <span className="rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-bold">
                  -{promoPercent}%
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-[16px] font-extrabold">
              <span>{formatPrice(totalPrice)}</span>
              <ShoppingBag className="h-4 w-4 opacity-90" />
            </div>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
