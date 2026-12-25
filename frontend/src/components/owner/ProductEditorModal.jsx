import React, { useEffect, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

const DEFAULT_VOLUMES = [
  { ml: 250, price_delta: 0 },
  { ml: 350, price_delta: 60 },
  { ml: 450, price_delta: 110 },
];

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

  useEffect(() => {
    if (!open) return;
    setError('');
    if (product) {
      setForm({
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
              ml: Number(v.ml || 0),
              price_delta: Number(v.price_delta || 0),
            }))
          : [],
        available_modifier_ids: Array.isArray(product.available_modifier_ids)
          ? [...product.available_modifier_ids]
          : [],
      });
    } else {
      setForm({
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
      });
    }
  }, [open, product, subcategories]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleModifier = (modId) => {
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
    setForm((prev) => ({
      ...prev,
      available_volumes: prev.available_volumes.map((v, i) =>
        i === idx ? { ...v, [key]: Number(val) || 0 } : v
      ),
    }));
  };

  const addVolume = () => {
    setForm((prev) => ({
      ...prev,
      available_volumes: [...prev.available_volumes, { ml: 350, price_delta: 0 }],
    }));
  };

  const removeVolume = (idx) => {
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
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        subcategory: Number(form.subcategory),
        price: Number(form.price) || 0,
        caffeine_mg: Number(form.caffeine_mg) || 0,
        calories: Number(form.calories) || 0,
        proteins: Number(form.proteins) || 0,
        fats: Number(form.fats) || 0,
        carbs: Number(form.carbs) || 0,
        available_volumes: form.available_volumes.filter((v) => v.ml > 0),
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
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            className="relative z-10 flex h-[94dvh] w-full max-w-[740px] flex-col overflow-hidden rounded-t-[26px] border border-white/10 bg-[#101012] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-[26px]"
          >
            {/* Шапка */}
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div>
                <h2 className="text-[19px] font-extrabold text-white">
                  {product ? `Редактировать: ${product.name}` : 'Новая позиция меню'}
                </h2>
                <p className="text-[12px] text-white/45">
                  Изменения сразу попадут на гостевую витрину
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#161618] text-white/70 hover:text-white"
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
                      className="h-10 w-full rounded-xl border border-white/12 bg-[#161618] px-3 text-[14px] text-white focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-white/55">Подкатегория *</label>
                    <select
                      value={form.subcategory}
                      onChange={(e) => updateField('subcategory', e.target.value)}
                      className="h-10 w-full rounded-xl border border-white/12 bg-[#161618] px-3 text-[13.5px] text-white focus:border-accent focus:outline-none"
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
                      className="h-10 w-full rounded-xl border border-white/12 bg-[#161618] px-3 text-[14px] text-white focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                <div>
                  <label className="mb-1 block text-[12px] text-white/55">URL фото</label>
                  <input
                    type="url"
                    value={form.image_url}
                    onChange={(e) => updateField('image_url', e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    className="h-10 w-full rounded-xl border border-white/12 bg-[#161618] px-3 text-[13px] text-white focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-white/55">Бейдж (необяз.)</label>
                  <input
                    type="text"
                    value={form.badge_text}
                    onChange={(e) => updateField('badge_text', e.target.value)}
                    placeholder="хит / протеин 28 г"
                    className="h-10 w-full rounded-xl border border-white/12 bg-[#161618] px-3 text-[13px] text-white focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-white/55">Описание</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => updateField('description', e.target.value)}
                  className="w-full resize-none rounded-xl border border-white/12 bg-[#161618] px-3 py-2 text-[13.5px] text-white focus:border-accent focus:outline-none"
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
                        className="h-9 w-full rounded-xl border border-white/12 bg-[#161618] px-2.5 text-[13px] text-white focus:border-accent focus:outline-none"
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
                          className="h-9 w-24 rounded-xl border border-white/12 bg-[#161618] px-3 text-[13px] text-white focus:border-accent focus:outline-none sm:w-28"
                        />
                        <span className="text-[12px] text-white/45">мл · +</span>
                        <input
                          type="number"
                          min="0"
                          value={v.price_delta}
                          onChange={(e) => updateVolume(idx, 'price_delta', e.target.value)}
                          placeholder="₽"
                          className="h-9 w-24 rounded-xl border border-white/12 bg-[#161618] px-3 text-[13px] text-white focus:border-accent focus:outline-none sm:w-28"
                        />
                        <span className="text-[12px] text-white/45">₽</span>
                        <button
                          type="button"
                          onClick={() => removeVolume(idx)}
                          className="ml-auto rounded-lg p-1.5 text-white/40 hover:bg-rose-500/15 hover:text-rose-300"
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
            <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.08] bg-[#101012] px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-white/12 bg-[#161618] px-5 py-2.5 text-[13.5px] font-semibold text-white/80 hover:text-white"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-accent px-6 py-2.5 text-[13.5px] font-bold text-white shadow-[0_6px_20px_var(--accent-glow)] hover:bg-accent-hover disabled:opacity-50"
              >
                {saving ? 'Сохраняем...' : product ? 'Сохранить изменения' : 'Создать позицию'}
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
