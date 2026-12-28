import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatPrice, optimizeImageUrl } from '../utils/format';

export default function ProductCard({
  product,
  wide = false,
  compact = false,
  eager = false,
  cartQty = 0,
  hasMultipleVariants = false,
  onOpen,
  onIncrement,
  onDecrement,
}) {
  const isOutOfStock = !product.in_stock;
  const inCart = cartQty > 0 && !isOutOfStock;
  const baseVolume = product.available_volumes?.[0]?.ml;

  const handleCardClick = () => {
    if (isOutOfStock) return;
    onOpen(product);
  };

  const handleCardKeyDown = (e) => {
    if (isOutOfStock) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen(product);
    }
  };

  const handleStepperDecrement = (e) => {
    e.stopPropagation();
    if (hasMultipleVariants) {
      onOpen(product);
      return;
    }
    onDecrement?.(product.id);
  };

  const handleStepperIncrement = (e) => {
    e.stopPropagation();
    if (hasMultipleVariants) {
      onOpen(product);
      return;
    }
    onIncrement?.(product);
  };

  return (
    <div
      role="button"
      tabIndex={isOutOfStock ? -1 : 0}
      aria-disabled={isOutOfStock}
      onClick={handleCardClick}
      onKeyDown={handleCardKeyDown}
      className={`group relative flex flex-col overflow-hidden rounded-[22px] border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        wide ? 'col-span-2' : ''
      } ${compact ? 'w-[162px] shrink-0 snap-start' : 'w-full'} ${
        isOutOfStock
          ? 'cursor-not-allowed border-white/[0.07] bg-[#161618] opacity-50 grayscale-[45%]'
          : inCart
          ? 'cursor-pointer border-accent/70 bg-[#1A1A1E] shadow-[0_0_24px_var(--accent-glow-soft)]'
          : 'cursor-pointer border-white/[0.07] bg-[#161618] hover:border-white/20 active:scale-[0.98]'
      }`}
    >
      {/* Нейтральный тинт состояния «в корзине», подстраивающийся под любой акцент */}
      {inCart && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-accent/[0.07]"
        />
      )}

      {/* Фото */}
      <div
        className={`relative w-full overflow-hidden bg-[#1E1E22] ${
          wide ? 'h-[190px]' : compact ? 'h-[138px]' : 'aspect-[4/3.6]'
        }`}
      >
        <img
          src={optimizeImageUrl(product.image_url, wide ? 760 : 420, 72)}
          alt={product.name}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className={`h-full w-full object-cover transition duration-500 ${
            isOutOfStock ? '' : 'group-hover:scale-105'
          }`}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#161618]/80 via-transparent to-transparent" />

        {/* Левый бейдж (стоп / хит / протеин) */}
        {isOutOfStock ? (
          <span className="absolute left-2.5 top-2.5 rounded-full border border-white/15 bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-md">
            Закончилось
          </span>
        ) : (
          product.badge_text && (
            <span
              className={`absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md ${
                product.badge_text.toLowerCase().includes('протеин')
                  ? 'border border-emerald-400/30 bg-emerald-500/25 text-emerald-200'
                  : product.badge_text.toLowerCase().includes('хит') ||
                    product.badge_text.toLowerCase().includes('выгодно')
                  ? 'border border-accent/40 bg-accent/90 text-accent-fg'
                  : 'border border-white/15 bg-black/55 text-white/90'
              }`}
            >
              {product.badge_text}
            </span>
          )
        )}

        {/* В компактной карточке объём вынесен на фото, чтобы не резался рядом с 4-значной ценой */}
        {compact && baseVolume && !isOutOfStock && (
          <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium tabular-nums text-white/85 backdrop-blur-sm">
            {baseVolume} мл
          </span>
        )}
      </div>

      {/* Инфо */}
      <div className="relative flex flex-1 flex-col justify-between p-3">
        <div>
          <h3
            className={`font-semibold leading-snug tracking-tight text-white ${
              wide ? 'text-[17px]' : 'line-clamp-2 text-[14px]'
            }`}
          >
            {product.name}
          </h3>
          {wide && product.description && (
            <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-white/60">
              {product.description}
            </p>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
            <span className="whitespace-nowrap text-[15px] font-bold tabular-nums text-white">
              {formatPrice(product.price)}
            </span>
            {!compact && baseVolume && !inCart && (
              <span className="whitespace-nowrap text-[11px] tabular-nums text-white/55">
                {baseVolume} мл
              </span>
            )}
          </div>

          {inCart ? (
            <div
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              className="flex shrink-0 items-center gap-0.5 rounded-full bg-accent p-0.5 text-accent-fg shadow-[0_4px_16px_var(--accent-glow)]"
            >
              <button
                type="button"
                aria-label={
                  hasMultipleVariants
                    ? `Изменить варианты ${product.name}`
                    : `Уменьшить количество ${product.name}`
                }
                onClick={handleStepperDecrement}
                className="relative flex h-7 w-7 items-center justify-center rounded-full bg-black/15 transition hover:bg-black/25 active:scale-90 before:absolute before:-inset-1.5 before:content-['']"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[18px] text-center text-[13px] font-extrabold leading-none tabular-nums">
                {cartQty}
              </span>
              <button
                type="button"
                aria-label={
                  hasMultipleVariants
                    ? `Добавить или изменить вариант ${product.name}`
                    : `Увеличить количество ${product.name}`
                }
                onClick={handleStepperIncrement}
                className="relative flex h-7 w-7 items-center justify-center rounded-full bg-black/15 transition hover:bg-black/25 active:scale-90 before:absolute before:-inset-1.5 before:content-['']"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                isOutOfStock
                  ? 'bg-white/5 text-white/30'
                  : 'bg-white/10 text-white group-hover:bg-accent group-hover:text-accent-fg'
              }`}
            >
              <Plus className="h-4 w-4" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
