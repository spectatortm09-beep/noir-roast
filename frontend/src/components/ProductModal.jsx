import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coffee,
  Droplet,
  Flame,
  Moon,
  Sparkles,
  Wheat,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { computeVolumeScale, formatMacro, formatPrice, optimizeImageUrl } from '../utils/format';

function ModifierIcon({ iconType, className = 'h-5 w-5' }) {
  switch (iconType) {
    case 'grain':
      return <Wheat className={className} />;
    case 'coconut':
      return <Droplet className={className} />;
    case 'droplet':
      return <Droplet className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'moon':
      return <Moon className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

export default function ProductModal({ product, allModifiers, onClose, onAddToCart }) {
  const [selectedVolume, setSelectedVolume] = useState(null);
  const [selectedModIds, setSelectedModIds] = useState([]);

  useEffect(() => {
    if (!product) return;
    const volumes = product.available_volumes || [];
    setSelectedVolume(volumes[1] || volumes[0] || null);
    setSelectedModIds([]);
    // Сбрасываем выбор только при открытии нового товара (не при фоновом рефреше меню)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [product, onClose]);

  const availableModifiers = useMemo(() => {
    if (!product) return [];
    const allowed = new Set(product.available_modifier_ids || []);
    return (allModifiers || []).filter((m) => allowed.has(m.id) && m.is_available);
  }, [product, allModifiers]);

  const selectedModifiers = useMemo(
    () => availableModifiers.filter((m) => selectedModIds.includes(m.id)),
    [availableModifiers, selectedModIds]
  );

  const toggleModifier = (modId) => {
    setSelectedModIds((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const calculated = useMemo(() => {
    if (!product) return null;
    const volumeDelta = selectedVolume ? Number(selectedVolume.price_delta || 0) : 0;
    const modsDelta = selectedModifiers.reduce((sum, m) => sum + Number(m.price_delta || 0), 0);
    const modsCalories = selectedModifiers.reduce(
      (sum, m) => sum + Number(m.calories_delta || 0),
      0
    );
    const scale = computeVolumeScale(selectedVolume?.ml, product.available_volumes);
    const isDecafSelected = selectedModifiers.some((m) =>
      m.name.toLowerCase().includes('без кофеина')
    );

    return {
      price: Math.round(Number(product.price) + volumeDelta + modsDelta),
      calories: Math.round(Number(product.calories || 0) * scale + modsCalories),
      proteins: formatMacro(Number(product.proteins || 0) * scale),
      fats: formatMacro(Number(product.fats || 0) * scale),
      carbs: formatMacro(Number(product.carbs || 0) * scale),
      caffeine: isDecafSelected
        ? Math.min(Number(product.caffeine_mg || 0), 5)
        : Number(product.caffeine_mg || 0),
    };
  }, [product, selectedVolume, selectedModifiers]);

  const handleAdd = () => {
    if (!product || !product.in_stock) return;
    onAddToCart({
      product,
      volumeOption: selectedVolume,
      selectedModifiers,
      quantity: 1,
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {product && calculated && (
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
            aria-label={product.name}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
            className="relative z-10 flex h-[94dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#0E0E10] shadow-2xl sm:h-[88vh] sm:rounded-[28px]"
          >
            {/* Верхняя панель с закрытием */}
            <div className="pt-safe-4 absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4">
              <div className="rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-md">
                {product.subcategory_name}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-md transition hover:bg-black/75 active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Скроллируемый контент */}
            <div className="no-scrollbar flex-1 overflow-y-auto pb-28">
              {/* Крупное фото */}
              <div className="relative h-[245px] w-full bg-[#161618] sm:h-[280px]">
                <img
                  src={optimizeImageUrl(product.image_url, 820, 76)}
                  alt={product.name}
                  decoding="async"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-transparent to-black/30" />
              </div>

              <div className="-mt-6 relative z-10 px-5">
                <h2 className="text-[26px] font-extrabold leading-tight tracking-tight text-white">
                  {product.name}
                </h2>
                {product.description && (
                  <p className="mt-2 text-[14px] leading-relaxed text-white/60">
                    {product.description}
                  </p>
                )}

                {/* Строка КБЖУ и кофеина */}
                <div className="mt-4 grid grid-cols-5 gap-1.5 rounded-[18px] border border-white/[0.07] bg-[#161618] p-3 text-center tabular-nums">
                  <div>
                    <div className="text-[13px] font-bold text-white">{calculated.calories}</div>
                    <div className="text-[10px] text-white/55">ккал</div>
                  </div>
                  <div>
                    <div className="text-[13px] font-bold text-white">{calculated.proteins} г</div>
                    <div className="text-[10px] text-white/55">белки</div>
                  </div>
                  <div>
                    <div className="text-[13px] font-bold text-white">{calculated.fats} г</div>
                    <div className="text-[10px] text-white/55">жиры</div>
                  </div>
                  <div>
                    <div className="text-[13px] font-bold text-white">{calculated.carbs} г</div>
                    <div className="text-[10px] text-white/55">углеводы</div>
                  </div>
                  <div className="border-l border-white/10">
                    <div className="inline-flex items-center justify-center gap-0.5 text-[13px] font-bold text-accent-soft">
                      <Zap className="h-3 w-3" />
                      {calculated.caffeine}
                    </div>
                    <div className="text-[10px] text-white/55">мг коф.</div>
                  </div>
                </div>

                {/* Выбор объёма */}
                {Array.isArray(product.available_volumes) && product.available_volumes.length > 0 && (
                  <div className="mt-5">
                    <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-semibold text-white/80">
                      <Coffee className="h-4 w-4 text-accent-soft" />
                      Объём
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-[18px] bg-[#161618] p-1.5">
                      {product.available_volumes.map((opt) => {
                        const isSelected = Number(selectedVolume?.ml) === Number(opt.ml);
                        return (
                          <button
                            key={opt.ml}
                            type="button"
                            onClick={() => setSelectedVolume(opt)}
                            className={`flex flex-col items-center justify-center rounded-[14px] py-2.5 tabular-nums transition active:scale-95 ${
                              isSelected
                                ? 'bg-accent text-accent-fg shadow-[0_6px_18px_var(--accent-glow)]'
                                : 'text-white/70 hover:bg-white/[0.05] hover:text-white'
                            }`}
                          >
                            <span className="text-[14px] font-bold">{opt.ml} мл</span>
                            <span
                              className={`text-[11px] ${
                                isSelected ? 'text-accent-fg/80' : 'text-white/50'
                              }`}
                            >
                              {Number(opt.price_delta) > 0 ? `+${opt.price_delta} ₽` : 'база'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Горизонтальные плитки модификаторов */}
                {availableModifiers.length > 0 && (
                  <div className="mt-5">
                    <div className="mb-2.5 text-[13px] font-semibold text-white/80">
                      Сделать вкуснее
                    </div>
                    <div className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
                      {availableModifiers.map((mod) => {
                        const active = selectedModIds.includes(mod.id);
                        return (
                          <button
                            key={mod.id}
                            type="button"
                            onClick={() => toggleModifier(mod.id)}
                            className={`relative flex w-[112px] shrink-0 flex-col items-start rounded-[20px] border p-3 text-left transition active:scale-95 ${
                              active
                                ? 'border-accent bg-accent/15 text-white'
                                : 'border-white/[0.08] bg-[#161618] text-white/80 hover:border-white/20'
                            }`}
                          >
                            {active && (
                              <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-fg">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                            <div
                              className={`mb-2.5 flex h-10 w-10 items-center justify-center rounded-[14px] ${
                                active ? 'bg-accent/30 text-accent-soft' : 'bg-white/[0.06] text-white/75'
                              }`}
                            >
                              <ModifierIcon iconType={mod.icon_type} />
                            </div>
                            <span className="line-clamp-2 text-[12.5px] font-semibold leading-tight">
                              {mod.name}
                            </span>
                            <span className="mt-1.5 text-[12px] font-bold tabular-nums text-accent-soft">
                              +{Math.round(Number(mod.price_delta))} ₽
                            </span>
                            {mod.calories_delta > 0 && (
                              <span className="text-[10px] tabular-nums text-white/50">
                                +{mod.calories_delta} ккал
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Нижняя фиксированная кнопка добавления */}
            <div className="pb-safe-4 absolute inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#0E0E10]/95 px-5 pt-3 backdrop-blur-xl">
              {!product.in_stock && (
                <div className="mb-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-center text-[12px] font-semibold text-rose-200">
                  Позиция только что попала в стоп-лист
                </div>
              )}
              <button
                type="button"
                disabled={!product.in_stock}
                onClick={handleAdd}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-accent-deep to-accent py-3.5 text-[16px] font-bold tabular-nums text-accent-fg shadow-[0_10px_28px_var(--accent-glow)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
              >
                {product.in_stock ? `+ ${formatPrice(calculated.price)}` : 'Нет в наличии'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
