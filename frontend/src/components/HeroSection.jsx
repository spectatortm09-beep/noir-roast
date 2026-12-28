import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Settings, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatPrice, optimizeImageUrl } from '../utils/format';

const AUTO_SLIDE_MS = 5500;
const SWIPE_THRESHOLD_PX = 42;

export default function HeroSection({ settings, heroProducts = [], onWantClick }) {
  const slides = heroProducts.length > 0 ? heroProducts : [];
  const hasSlider = slides.length > 1;

  const [activeIndex, setActiveIndex] = useState(0);
  const [tickKey, setTickKey] = useState(0);
  const touchStartXRef = useRef(null);
  const touchStartYRef = useRef(null);

  // Держим индекс в границах при изменении меню (например, стоп-лист)
  useEffect(() => {
    if (activeIndex >= slides.length && slides.length > 0) {
      setActiveIndex(0);
    }
  }, [slides.length, activeIndex]);

  // Предзагрузка следующей картинки для мгновенного переключения на мобильных
  useEffect(() => {
    if (!hasSlider) return;
    const nextIdx = (activeIndex + 1) % slides.length;
    const nextUrl = slides[nextIdx]?.image_url;
    if (!nextUrl) return;
    const img = new Image();
    img.src = optimizeImageUrl(nextUrl, 900, 76);
  }, [activeIndex, hasSlider, slides]);

  const goTo = useCallback(
    (idx) => {
      if (slides.length === 0) return;
      const normalized = ((idx % slides.length) + slides.length) % slides.length;
      setActiveIndex(normalized);
      setTickKey((k) => k + 1);
    },
    [slides.length]
  );

  // Автопереключение слайдов (ставится на паузу, если вкладка скрыта)
  useEffect(() => {
    if (!hasSlider) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setActiveIndex((prev) => (prev + 1) % slides.length);
        setTickKey((k) => k + 1);
      }
    }, AUTO_SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [hasSlider, slides.length, tickKey]);

  const handleTouchStart = (e) => {
    if (!hasSlider) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
  };

  const handleTouchEnd = (e) => {
    if (!hasSlider || touchStartXRef.current === null) return;
    const touch = e.changedTouches?.[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartXRef.current;
    const dy = touch.clientY - (touchStartYRef.current ?? touch.clientY);
    touchStartXRef.current = null;
    touchStartYRef.current = null;

    // Игнорируем вертикальный скролл
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) return;
    if (dx < 0) {
      goTo(activeIndex + 1);
    } else {
      goTo(activeIndex - 1);
    }
  };

  const currentProduct = slides[activeIndex] || slides[0] || null;

  const closeTime =
    settings?.close_time || settings?.working_hours?.split(/[–-]/).pop()?.trim() || '22:00';
  const cafeName = settings?.name || 'NOIR ROAST';
  const statusText = settings?.is_open
    ? `${cafeName} · открыты до ${closeTime}`
    : `${cafeName} · сейчас закрыты`;

  const chipText = currentProduct?.badge_text?.trim() || 'хит сезона';
  const slideHeadline =
    slides.length > 1 && activeIndex > 0 ? currentProduct?.name || 'Сбудется ✨' : 'Сбудется ✨';
  const slideDescription =
    currentProduct?.description?.trim() ||
    (currentProduct?.name
      ? `${currentProduct.name} — фирменный напиток от бариста ${cafeName}`
      : `Авторские напитки и свежая обжарка каждый день в ${cafeName}`);

  return (
    <section
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative h-[56svh] min-h-[420px] max-h-[540px] w-full overflow-hidden bg-[#111] touch-pan-y"
    >
      {/* Фоновое изображение с плавным кроссфейдом */}
      <AnimatePresence mode="sync" initial={false}>
        {currentProduct?.image_url && (
          <motion.img
            key={currentProduct.id}
            src={optimizeImageUrl(currentProduct.image_url, 900, 76)}
            alt={currentProduct.name}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
      </AnimatePresence>

      {/* Усиленный многоступенчатый скрам для читаемости на светлых фото напитков */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(to top, #0A0A0A 0%, rgba(10,10,10,0.92) 22%, rgba(10,10,10,0.62) 48%, rgba(0,0,0,0.22) 74%, rgba(0,0,0,0.62) 100%)',
        }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-[#0A0A0A]/80 via-transparent to-accent/[0.08]" />

      {/* Верхняя строка статуса и скрытый переход в /staff */}
      <div className="pt-safe-3 absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4">
        <div className="inline-flex min-w-0 items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 backdrop-blur-xl">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              settings?.is_open ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-rose-400'
            }`}
          />
          <span className="truncate text-[12px] font-medium tracking-tight text-white/95">
            {statusText}
          </span>
        </div>

        <Link
          to="/staff"
          title="Экран бариста / админка"
          aria-label="Открыть панель бариста"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 backdrop-blur-xl transition hover:bg-black/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-95"
        >
          <Settings className="h-4 w-4" />
        </Link>
      </div>

      {/* Контент промо-блока */}
      <div className="absolute inset-x-0 bottom-14 z-20 px-5">
        {/* Стабильный h1 (не прыгает при переключении слайдов) */}
        <h1 className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/80">
          <span className="text-white">{cafeName}</span>
          <span className="text-white/40">·</span>
          <span className="font-medium tracking-[0.08em] text-white/75">спешелти кофейня</span>
        </h1>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={currentProduct?.id ?? 'default'}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Без backdrop-blur внутри opacity/transform-анимации, чтобы на iOS не мигало */}
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/95">
              <Sparkles className="h-3 w-3 text-accent-soft" />
              {chipText}
            </div>

            <h2 className="line-clamp-2 text-[34px] font-extrabold leading-[1.04] tracking-[-0.03em] text-white drop-shadow-sm sm:text-[40px]">
              {slideHeadline}
            </h2>

            <p className="mt-2 line-clamp-2 max-w-[320px] text-[14px] leading-snug text-white/85">
              {slideDescription}
            </p>
          </motion.div>
        </AnimatePresence>

        {/* Кнопка «Хочу» вынесена из анимируемого контейнера — блюр сидит стабильно и не дёргается */}
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            disabled={!currentProduct || !currentProduct.in_stock}
            onClick={() => currentProduct && onWantClick(currentProduct)}
            className="group inline-flex min-h-[42px] items-center gap-2 rounded-full border border-white/30 bg-white/15 px-5 py-2.5 text-[15px] font-semibold text-white shadow-[0_8px_30px_rgba(0,0,0,0.3)] backdrop-blur-xl transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 active:scale-95 disabled:opacity-50"
          >
            <span>{currentProduct?.in_stock === false ? 'Закончилось' : 'Хочу'}</span>
            {currentProduct?.in_stock !== false && (
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#0A0A0A] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            )}
          </button>

          {currentProduct && (
            <span className="text-[15px] font-semibold tabular-nums text-white/95 drop-shadow-sm">
              от {formatPrice(currentProduct.price)}
            </span>
          )}
        </div>

        {/* Прогресс-полоски сторис (появляются только если hero-промо >= 2) */}
        {hasSlider && (
          <div className="mt-2 flex items-center gap-1.5" role="tablist" aria-label="Слайды промо">
            {slides.map((slide, idx) => {
              const isPast = idx < activeIndex;
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`Слайд ${idx + 1}: ${slide.name}`}
                  onClick={() => goTo(idx)}
                  className="group flex h-10 flex-1 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/30 transition group-hover:bg-white/45">
                    {isPast && <span className="absolute inset-0 bg-white" />}
                    {isCurrent && (
                      <motion.span
                        key={`${slide.id}-${tickKey}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: AUTO_SLIDE_MS / 1000, ease: 'linear' }}
                        className="absolute inset-0 origin-left bg-accent-soft"
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
