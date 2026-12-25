import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Settings, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { formatPrice, optimizeImageUrl } from '../utils/format';

export default function HeroSection({ settings, heroProduct, onWantClick }) {
  const closeTime =
    settings?.close_time || settings?.working_hours?.split(/[–-]/).pop()?.trim() || '22:00';
  const statusText = settings?.is_open
    ? `${settings?.name || 'NOIR ROAST'} · открыты до ${closeTime}`
    : `${settings?.name || 'NOIR ROAST'} · сейчас закрыты`;

  return (
    <section className="relative h-[56svh] min-h-[400px] max-h-[520px] w-full overflow-hidden bg-[#111]">
      {heroProduct?.image_url && (
        <motion.img
          src={optimizeImageUrl(heroProduct.image_url, 900, 76)}
          alt={heroProduct.name}
          loading="eager"
          decoding="async"
          fetchPriority="high"
          initial={{ scale: 1.06 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="h-full w-full object-cover object-center"
        />
      )}

      {/* Многослойный градиент для читаемости текста и бесшовного перехода в шторку */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/15 to-[#0A0A0A]/90" />
      <div className="absolute inset-0 bg-gradient-to-tr from-[#0A0A0A]/80 via-transparent to-accent/20" />

      {/* Верхняя строка статуса и скрытый переход в /staff */}
      <div className="pt-safe-3 absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3 py-1.5 backdrop-blur-xl">
          <span
            className={`h-2 w-2 rounded-full ${
              settings?.is_open ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-rose-400'
            }`}
          />
          <span className="text-[12px] font-medium tracking-tight text-white/95">
            {statusText}
          </span>
        </div>

        <Link
          to="/staff"
          title="Экран бариста / админка"
          aria-label="Открыть панель бариста"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/30 text-white/75 backdrop-blur-xl transition hover:bg-black/55 hover:text-white active:scale-95"
        >
          <Settings className="h-4 w-4" />
        </Link>
      </div>

      {/* Контент промо-блока */}
      <div className="absolute inset-x-0 bottom-12 z-20 px-5">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.1 }}
        >
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/95 backdrop-blur-md">
            <Sparkles className="h-3 w-3 text-accent-soft" />
            зимний запуск
          </div>

          <h1 className="text-[40px] font-extrabold leading-[0.98] tracking-[-0.03em] text-white drop-shadow-sm">
            Сбудется ✨
          </h1>

          <p className="mt-2 max-w-[290px] text-[14px] leading-snug text-white/80">
            {heroProduct?.name || 'Латте Имбирное печенье'} — тёплый спешелти со вкусом зимы
          </p>

          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              disabled={!heroProduct || !heroProduct.in_stock}
              onClick={() => heroProduct && onWantClick(heroProduct)}
              className="group inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/18 px-5 py-2.5 text-[15px] font-semibold text-white shadow-[0_8px_30px_rgba(0,0,0,0.3)] backdrop-blur-xl transition hover:bg-white/25 active:scale-95 disabled:opacity-50"
            >
              <span>{heroProduct?.in_stock === false ? 'Закончилось' : 'Хочу'}</span>
              {heroProduct?.in_stock !== false && (
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-black transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
              )}
            </button>

            {heroProduct && (
              <span className="text-[15px] font-semibold text-white/90">
                от {formatPrice(heroProduct.price)}
              </span>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
