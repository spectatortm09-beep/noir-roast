import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import ImageUploadField from './ImageUploadField';

const DEFAULT_VOLUMES = [
  { ml: '250', price_delta: '0' },
  { ml: '350', price_delta: '60' },
  { ml: '450', price_delta: '110' },
];

function serializeForm(form) {
  if (!form) return '';
  return JSON.stringify({
    ...form,
    available_volumes: (form.available_volumes || []).map((v) => ({
      ml: String(v.ml ?? ''),
      price_delta: String(v.price_delta ?? ''),
    })),
    available_modifier_ids: [...(form.available_modifier_ids || [])].sort((a, b) => a - b),
  });
}

export default function ProductEditorModal({
  open,
  product,
  subcategories,
  modifiers,
  onClose,
  onSave,
}) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const initialSnapshotRef = useRef('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDiscard(false);
    const nextForm = product
      ? {
          name: product.name || '',
          subcategory: product.subcategory || subcategories[0]?.id || '',
          description: product.description || '',
          price: product.price ?? 0,
          image_url: product.image_url || '',
          badge_text: product.badge_text || '',
          in_stock: Boolean(product.in_stock),
          is_popular: Boolean(product.is_popular),
          is_wide_card: Boolean(product.is_wide_card),
          is_hero_promo: Boolean(product.is_hero_promo),
          caffeine_mg: product.caffeine_mg ?? 0,
          calories: product.calories ?? 0,
          proteins: product.proteins ?? 0,
          fats: product.fats ?? 0,
          carbs: product.carbs ?? 0,
          available_volumes: Array.isArray(product.available_volumes)
            ? product.available_volumes.map((v) => ({
                ml: v.ml === null || v.ml === undefined ? '' : String(v.ml),
                price_delta:
                  v.price_delta === null || v.price_delta === undefined
                    ? ''
                    : String(v.price_delta),
              }))
            : [],
          available_modifier_ids: Array.isArray(product.available_modifier_ids)
            ? [...product.available_modifier_ids]
            : [],
        }
      : {
          name: '',
          subcategory: subcategories[0]?.id || '',
          description: '',
          price: 300,
          image_url:
            'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80',
          badge_text: '',
          in_stock: true,
          is_popular: false,
          is_wide_card: false,
          is_hero_promo: false,
          caffeine_mg: 90,
          calories: 150,
          proteins: 6,
          fats: 7,
          carbs: 15,
          available_volumes: DEFAULT_VOLUMES,
          available_modifier_ids: [],
        };
    setForm(nextForm);
    initialSnapshotRef.current = serializeForm(nextForm);
  }, [open, product, subcategories]);

  const isDirty = useMemo(() => {
    if (!open || !form) return false;
    return serializeForm(form) !== initialSnapshotRef.current;
  }, [open, form]);

  const requestClose = useCallback(() => {
    if (saving) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [saving, isDirty, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmDiscard) {
          setConfirmDiscard(false);
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, confirmDiscard, requestClose]);

  const updateField = (key, value) => {
    setConfirmDiscard(false);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleModifier = (modId) => {
    setConfirmDiscard(false);
    setForm((prev) => {
      const exists = prev.available_modifier_ids.includes(modId);
      return {
        ...prev,
        available_modifier_ids: exists
          ? prev.available_modifier_ids.filter((id) => id !== modId)
          : [...prev.available_modifier_ids, modId],
      };
    });
  };

  const updateVolume = (idx, key, val) => {
    setConfirmDiscard(false);
    setForm((prev) => ({
      ...prev,
      available_volumes: prev.available_volumes.map((v, i) =>
        i === idx ? { ...v, [key]: val } : v
      ),
    }));
  };

  const addVolume = () => {
    setConfirmDiscard(false);
    setForm((prev) => ({
      ...prev,
      available_volumes: [...prev.available_volumes, { ml: '350', price_delta: '0' }],
    }));
  };

  const removeVolume = (idx) => {
    setConfirmDiscard(false);
    setForm((prev) => ({
      ...prev,
      available_volumes: prev.available_volumes.filter((_, i) => i !== idx),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Укажи название позиции.');
      return;
    }
    if (!form.subcategory) {
      setError('Выбери подкатегорию.');
      return;
    }
    const parsedVolumes = form.available_volumes
      .map((v) => ({
        ml: Number(v.ml),
        price_delta: Math.max(0, Number(v.price_delta) || 0),
      }))
      .filter((v) => Number.isFinite(v.ml) && v.ml > 0);
    const uniqueMls = new Set(parsedVolumes.map((v) => v.ml));
    if (uniqueMls.size !== parsedVolumes.length) {
      setError('У объёмов не должно быть одинаковых значений (мл).');
      return;
    }

    setSaving(true);
    setError('');
    setConfirmDiscard(false);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        subcategory: Number(form.subcategory),
        price: Math.max(0, Number(form.price) || 0),
        caffeine_mg: Math.max(0, Number(form.caffeine_mg) || 0),
        calories: Math.max(0, Number(form.calories) || 0),
        proteins: Math.max(0, Number(form.proteins) || 0),
        fats: Math.max(0, Number(form.fats) || 0),
        carbs: Math.max(0, Number(form.carbs) || 0),
        available_volumes: parsedVolumes,
      };
      await onSave(payload, product?.id);
      onClose();
    } catch (err) {
      setError(err.message || 'Не удалось сохранить позицию.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && form && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-editor-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={requestClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            className="relative z-10 flex h-[94dvh] w-full max-w-[740px] flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#101012] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-[28px]"
          >
            {/* Шапка */}
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div className="min-w-0 pr-3">
                <h2 id="product-editor-title" className="truncate text-[19px] font-extrabold text-white">
                  {product ? `Редактировать: ${product.name}` : 'Новая позиция меню'}
                </h2>
                <p className="text-[12px] text-white/50">
                  Изменения сразу попадут на гостевую витрину
                </p>
              </div>
              <button
                type="button"
                onClick={requestClose}
                aria-label="Закрыть окно редактирования"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#161618] text-white/75 transition hover:text-white active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Тело формы */}
            <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {error && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-[13px] text-rose-200">
                  {error}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
                <div className="h-[120px] w-[120px] overflow-hidden rounded-[18px] border border-white/10 bg-[#161618]">
                  {form.image_url ? (
                    <img
                      src={form.image_url}
                      alt="preview"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[11px] text-white/30">
                      Нет фото
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[12px] text-white/55">Название *</label>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) => updateField('name', e.target.value)}
                      placeholder="Напр. Раф Лаванда"
                      className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#161618] px-3 text-[14px] text-white focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-white/55">Подкатегория *</label>
                    <select
                      value={form.subcategory}
                      onChange={(e) => updateField('subcategory', e.target.value)}
                      className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#161618] px-3 text-[13.5px] text-white focus:border-accent focus:outline-none"
                    >
                      {subcategories.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.category_name} → {sub.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-white/55">Базовая цена, ₽ *</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.price}
                      onChange={(e) => updateField('price', e.target.value)}
                      className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#161618] px-3 text-[14px] text-white focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                <ImageUploadField
                  value={form.image_url}
                  onChange={(url) => updateField('image_url', url)}
                  kind="product"
                  label="Фото (URL или загрузка в WebP)"
                  placeholder="https://... или загрузи фото"
                />
                <div>
                  <label className="mb-1 block text-[12px] text-white/55">Бейдж (необяз.)</label>
                  <input
                    type="text"
                    value={form.badge_text}
                    onChange={(e) => updateField('badge_text', e.target.value)}
                    placeholder="хит / протеин 28 г"
                    className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#161618] px-3 text-[13px] text-white focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-white/55">Описание</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => updateField('description', e.target.value)}
                  className="w-full resize-none rounded-xl border border-white/[0.12] bg-[#161618] px-3 py-2 text-[13.5px] text-white focus:border-accent focus:outline-none"
                />
              </div>

              {/* Флаги */}
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'in_stock', label: 'В наличии' },
                  { key: 'is_popular', label: 'Популярное (в «тебе»)' },
                  { key: 'is_wide_card', label: 'Широкая карточка (2 кол.)' },
                  { key: 'is_hero_promo', label: 'Hero-промо наверху' },
                ].map((flag) => {
                  const active = Boolean(form[flag.key]);
                  return (
                    <button
                      key={flag.key}
                      type="button"
                      onClick={() => updateField(flag.key, !active)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition ${
                        active
                          ? 'border-accent bg-accent/20 text-accent-soft'
                          : 'border-white/10 bg-[#161618] text-white/55 hover:text-white'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      {flag.label}
                    </button>
                  );
                })}
              </div>

              {/* КБЖУ и кофеин */}
              <div>
                <div className="mb-2 text-[12.5px] font-semibold text-white/75">
                  КБЖУ и кофеин (на базовый объём / порцию)
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {[
                    { key: 'calories', label: 'Ккал', step: '1' },
                    { key: 'proteins', label: 'Белки, г', step: '0.1' },
                    { key: 'fats', label: 'Жиры, г', step: '0.1' },
                    { key: 'carbs', label: 'Углев., г', step: '0.1' },
                    { key: 'caffeine_mg', label: 'Коф., мг', step: '1' },
                  ].map((field) => (
                    <div key={field.key}>
                      <label className="mb-1 block text-[11px] text-white/45">{field.label}</label>
                      <input
                        type="number"
                        min="0"
                        step={field.step}
                        value={form[field.key]}
                        onChange={(e) => updateField(field.key, e.target.value)}
                        className="h-9 w-full rounded-xl border border-white/[0.12] bg-[#161618] px-2.5 text-[13px] text-white focus:border-accent focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Объёмы */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-white/75">
                    Доступные объёмы (пусто для еды)
                  </span>
                  <button
                    type="button"
                    onClick={addVolume}
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#161618] px-2.5 py-1 text-[11.5px] font-semibold text-white/80 hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Добавить объём
                  </button>
                </div>
                {form.available_volumes.length === 0 ? (
                  <p className="text-[12px] text-white/40">Без выбора объёма (фиксированная порция)</p>
                ) : (
                  <div className="space-y-2">
                    {form.available_volumes.map((v, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          value={v.ml}
                          onChange={(e) => updateVolume(idx, 'ml', e.target.value)}
                          placeholder="мл"
                          className="h-9 w-24 rounded-xl border border-white/[0.12] bg-[#161618] px-3 text-[13px] text-white focus:border-accent focus:outline-none sm:w-28"
                        />
                        <span className="text-[12px] text-white/45">мл · +</span>
                        <input
                          type="number"
                          min="0"
                          value={v.price_delta}
                          onChange={(e) => updateVolume(idx, 'price_delta', e.target.value)}
                          placeholder="₽"
                          className="h-9 w-24 rounded-xl border border-white/[0.12] bg-[#161618] px-3 text-[13px] text-white focus:border-accent focus:outline-none sm:w-28"
                        />
                        <span className="text-[12px] text-white/45">₽</span>
                        <button
                          type="button"
                          onClick={() => removeVolume(idx)}
                          aria-label={`Удалить объём ${v.ml || idx + 1} мл`}
                          className="ml-auto rounded-lg p-1.5 text-white/50 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Модификаторы */}
              <div>
                <div className="mb-2 text-[12.5px] font-semibold text-white/75">
                  Доступные модификаторы
                </div>
                <div className="flex flex-wrap gap-2">
                  {modifiers.map((mod) => {
                    const active = form.available_modifier_ids.includes(mod.id);
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => toggleModifier(mod.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition ${
                          active
                            ? 'border-accent bg-accent/20 text-white'
                            : 'border-white/10 bg-[#161618] text-white/60 hover:text-white'
                        }`}
                      >
                        {active && <Check className="h-3.5 w-3.5 text-accent-soft" />}
                        <span>{mod.name}</span>
                        <span className="text-[11px] opacity-65">
                          +{Math.round(Number(mod.price_delta))} ₽
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Подвал */}
            <div className="pb-safe-4 border-t border-white/[0.08] bg-[#101012] px-6 pt-4">
              {confirmDiscard ? (
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-[13px] font-medium text-amber-200">
                    Закрыть без сохранения изменений?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDiscard(false)}
                      className="rounded-full border border-white/[0.12] bg-[#161618] px-4 py-2 text-[13px] font-semibold text-white/85 hover:text-white"
                    >
                      Остаться
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDiscard(false);
                        onClose();
                      }}
                      className="rounded-full bg-rose-500 px-4 py-2 text-[13px] font-bold text-white hover:bg-rose-400"
                    >
                      Закрыть без сохранения
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={requestClose}
                    className="rounded-full border border-white/[0.12] bg-[#161618] px-5 py-2.5 text-[13.5px] font-semibold text-white/80 hover:text-white"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-full bg-accent px-6 py-2.5 text-[13.5px] font-bold text-accent-fg shadow-[0_6px_20px_var(--accent-glow)] hover:bg-accent-hover disabled:opacity-50"
                  >
                    {saving ? 'Сохраняем...' : product ? 'Сохранить изменения' : 'Создать позицию'}
                  </button>
                </div>
              )}
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
