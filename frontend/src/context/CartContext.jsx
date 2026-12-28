import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { buildCartKey, computeVolumeScale } from '../utils/format';

const CartContext = createContext(null);
const STORAGE_KEY = 'noir_roast_cart_v1';
const TRACKED_ORDERS_KEY = 'noir_roast_tracked_orders_v1';
const TABLE_TTL_MS = 6 * 60 * 60 * 1000; // 6 часов — не залипаем на старом столе на следующий день

function sanitizeCartItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const productId = Number(raw.productId);
  if (!Number.isFinite(productId) || productId <= 0) return null;
  const quantity = Math.min(99, Math.max(1, Math.round(Number(raw.quantity) || 1)));
  const unitPrice = Math.max(0, Number(raw.unitPrice) || 0);
  const volumeMl = raw.volumeMl === null || raw.volumeMl === undefined ? null : Number(raw.volumeMl);
  const validVolumeMl = volumeMl !== null && Number.isFinite(volumeMl) && volumeMl > 0 ? volumeMl : null;

  const modifiers = Array.isArray(raw.modifiers)
    ? raw.modifiers
        .filter((m) => m && typeof m === 'object' && Number.isFinite(Number(m.id)))
        .map((m) => ({
          id: Number(m.id),
          name: String(m.name || ''),
          price_delta: Math.max(0, Number(m.price_delta) || 0),
        }))
    : [];

  const modifierIds = Array.from(
    new Set(
      (Array.isArray(raw.modifierIds) ? raw.modifierIds : modifiers.map((m) => m.id))
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id) && id > 0)
    )
  );

  const key =
    typeof raw.key === 'string' && raw.key.trim()
      ? raw.key
      : buildCartKey(productId, validVolumeMl, modifierIds);

  return {
    key,
    productId,
    name: String(raw.name || 'Позиция'),
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : '',
    volumeMl: validVolumeMl,
    modifiers,
    modifierIds,
    unitPrice,
    unitCalories: Math.max(0, Number(raw.unitCalories) || 0),
    unitProteins: Math.max(0, Number(raw.unitProteins) || 0),
    unitFats: Math.max(0, Number(raw.unitFats) || 0),
    unitCarbs: Math.max(0, Number(raw.unitCarbs) || 0),
    unitCaffeine: Math.max(0, Number(raw.unitCaffeine) || 0),
    quantity,
    inStock: typeof raw.inStock === 'boolean' ? raw.inStock : true,
    removed: Boolean(raw.removed),
    priceChanged: Boolean(raw.priceChanged),
    prevUnitPrice: raw.prevUnitPrice !== undefined ? Number(raw.prevUnitPrice) : undefined,
  };
}

function loadTrackedOrders() {
  try {
    const raw = localStorage.getItem(TRACKED_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? Array.from(new Set(parsed.filter((x) => typeof x === 'string' && x.trim())))
      : [];
  } catch {
    return [];
  }
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    const items = Array.isArray(parsed.items)
      ? parsed.items.map(sanitizeCartItem).filter(Boolean)
      : [];

    const orderType = parsed.orderType === 'takeaway' ? 'takeaway' : 'dine_in';

    const savedAt = Number(parsed.tableUpdatedAt || 0);
    const isTableExpired = savedAt > 0 && Date.now() - savedAt > TABLE_TTL_MS;
    const rawTable = typeof parsed.tableNumber === 'string' ? parsed.tableNumber.trim() : '';
    const tableNumber = isTableExpired ? '' : rawTable;
    const tableUpdatedAt = tableNumber ? savedAt || Date.now() : 0;

    const pickupTime =
      typeof parsed.pickupTime === 'string' && parsed.pickupTime.trim()
        ? parsed.pickupTime
        : 'Как можно скорее';
    const guestComment = typeof parsed.guestComment === 'string' ? parsed.guestComment : '';
    const promoApplied = Boolean(parsed.promoApplied);

    return {
      items,
      orderType,
      tableNumber,
      tableUpdatedAt,
      pickupTime,
      guestComment,
      promoApplied,
    };
  } catch {
    return null;
  }
}

export function CartProvider({ children }) {
  const location = useLocation();
  const initial = useMemo(() => loadInitialState(), []);

  const [items, setItems] = useState(initial?.items || []);
  const [orderType, setOrderType] = useState(initial?.orderType || 'dine_in');
  const [tableNumber, setTableNumberState] = useState(initial?.tableNumber || '');
  const [tableUpdatedAt, setTableUpdatedAt] = useState(initial?.tableUpdatedAt || 0);
  const [pickupTime, setPickupTime] = useState(initial?.pickupTime || 'Как можно скорее');
  const [guestComment, setGuestComment] = useState(initial?.guestComment || '');
  const [promoApplied, setPromoApplied] = useState(Boolean(initial?.promoApplied));
  const [activePromo, setActivePromo] = useState(null); // { discount_percent, promo_code, title }
  const [trackedOrderNumbers, setTrackedOrderNumbers] = useState(() => loadTrackedOrders());

  const setTableNumber = useCallback((val) => {
    const cleaned = String(val ?? '').trim();
    setTableNumberState(cleaned);
    setTableUpdatedAt(cleaned ? Date.now() : 0);
  }, []);

  const syncPromoBanner = useCallback((banner) => {
    if (banner && Number(banner.discount_percent) > 0) {
      const next = {
        discount_percent: Number(banner.discount_percent),
        promo_code: banner.promo_code || '',
        title: banner.title || '',
      };
      setActivePromo((prev) =>
        prev &&
        prev.discount_percent === next.discount_percent &&
        prev.promo_code === next.promo_code &&
        prev.title === next.title
          ? prev
          : next
      );
    } else {
      setActivePromo((prev) => (prev === null ? prev : null));
      setPromoApplied((prev) => (prev ? false : prev));
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(TRACKED_ORDERS_KEY, JSON.stringify(trackedOrderNumbers));
    } catch {
      // ignore storage errors
    }
  }, [trackedOrderNumbers]);

  const trackOrder = useCallback((orderNumber) => {
    const code = String(orderNumber || '').trim().toUpperCase();
    if (!code) return;
    setTrackedOrderNumbers((prev) => [code, ...prev.filter((c) => c !== code)].slice(0, 10));
  }, []);

  const untrackOrder = useCallback((orderNumber) => {
    const code = String(orderNumber || '').trim().toUpperCase();
    setTrackedOrderNumbers((prev) => prev.filter((c) => c !== code));
  }, []);

  // Автоподхват ?table=N из QR-кода (включая SPA-переходы)
  useEffect(() => {
    const params = new URLSearchParams(location.search || '');
    const tableFromUrl = params.get('table');
    if (tableFromUrl && tableFromUrl.trim()) {
      const cleaned = tableFromUrl.trim();
      if (/^\d{1,3}$/.test(cleaned) && Number(cleaned) >= 1) {
        setOrderType('dine_in');
        setTableNumberState(String(Number(cleaned)));
        setTableUpdatedAt(Date.now());
      }
    }
  }, [location.search]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          items,
          orderType,
          tableNumber,
          tableUpdatedAt,
          pickupTime,
          guestComment,
          promoApplied,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [items, orderType, tableNumber, tableUpdatedAt, pickupTime, guestComment, promoApplied]);

  const addItem = useCallback(
    ({ product, volumeOption = null, selectedModifiers = [], quantity = 1 }) => {
      if (!product || !product.in_stock) return;
      const safeQty = Math.min(99, Math.max(1, Math.round(Number(quantity) || 1)));
      const resolvedVolume =
        volumeOption ||
        (Array.isArray(product.available_volumes) && product.available_volumes.length > 0
          ? product.available_volumes[0]
          : null);

      const volumeMl = resolvedVolume ? Number(resolvedVolume.ml) : null;
      const volumeDelta = resolvedVolume ? Math.max(0, Number(resolvedVolume.price_delta || 0)) : 0;

      // Дедупликация модификаторов по id
      const uniqueModsMap = new Map();
      for (const m of selectedModifiers || []) {
        if (m && m.id !== undefined && !uniqueModsMap.has(Number(m.id))) {
          uniqueModsMap.set(Number(m.id), m);
        }
      }
      const uniqueMods = Array.from(uniqueModsMap.values());
      const modifierIds = uniqueMods.map((m) => Number(m.id));
      const modifiersDelta = uniqueMods.reduce(
        (acc, m) => acc + Math.max(0, Number(m.price_delta || 0)),
        0
      );
      const modifiersCalories = uniqueMods.reduce(
        (acc, m) => acc + Number(m.calories_delta || 0),
        0
      );

      const scale = computeVolumeScale(volumeMl, product.available_volumes);
      const unitPrice = Math.max(0, Math.round(Number(product.price) + volumeDelta + modifiersDelta));
      const unitCalories = Math.max(
        0,
        Math.round(Number(product.calories || 0) * scale + modifiersCalories)
      );
      const unitProteins = Math.max(0, Number((Number(product.proteins || 0) * scale).toFixed(1)));
      const unitFats = Math.max(0, Number((Number(product.fats || 0) * scale).toFixed(1)));
      const unitCarbs = Math.max(0, Number((Number(product.carbs || 0) * scale).toFixed(1)));
      const unitCaffeine = Math.max(
        0,
        Math.round(
          uniqueMods.some((m) => (m.name || '').toLowerCase().includes('без кофеина'))
            ? Math.min(Number(product.caffeine_mg || 0), 5)
            : Number(product.caffeine_mg || 0)
        )
      );

      const key = buildCartKey(product.id, volumeMl, modifierIds);

      setItems((prev) => {
        const existing = prev.find((it) => it.key === key);
        if (existing) {
          return prev.map((it) =>
            it.key === key
              ? {
                  ...it,
                  quantity: Math.min(99, it.quantity + safeQty),
                  inStock: true,
                  removed: false,
                }
              : it
          );
        }
        return [
          ...prev,
          {
            key,
            productId: product.id,
            name: product.name,
            imageUrl: product.image_url,
            volumeMl,
            modifiers: uniqueMods.map((m) => ({
              id: Number(m.id),
              name: m.name,
              price_delta: Math.max(0, Number(m.price_delta || 0)),
            })),
            modifierIds,
            unitPrice,
            unitCalories,
            unitProteins,
            unitFats,
            unitCarbs,
            unitCaffeine,
            quantity: safeQty,
            inStock: true,
            removed: false,
            priceChanged: false,
          },
        ];
      });
    },
    []
  );

  const updateQuantity = useCallback((key, delta) => {
    setItems((prev) =>
      prev
        .map((it) =>
          it.key === key ? { ...it, quantity: Math.min(99, it.quantity + delta) } : it
        )
        .filter((it) => it.quantity > 0)
    );
  }, []);

  const removeItem = useCallback((key) => {
    setItems((prev) => prev.filter((it) => it.key !== key));
  }, []);

  // Подсчёт количества и числа уникальных вариантов по productId
  const { quantityByProductId, variantCountByProductId } = useMemo(() => {
    const qtyMap = {};
    const varMap = {};
    for (const it of items) {
      qtyMap[it.productId] = (qtyMap[it.productId] || 0) + it.quantity;
      varMap[it.productId] = (varMap[it.productId] || 0) + 1;
    }
    return { quantityByProductId: qtyMap, variantCountByProductId: varMap };
  }, [items]);

  const incrementProductQuick = useCallback((product) => {
    if (!product || !product.in_stock) return;
    setItems((prev) => {
      const matches = prev.filter((it) => it.productId === product.id);
      // Если больше одного варианта — не меняем вслепую
      if (matches.length !== 1) return prev;
      return prev.map((it) =>
        it.productId === product.id ? { ...it, quantity: Math.min(99, it.quantity + 1) } : it
      );
    });
  }, []);

  const decrementProductQuick = useCallback((productId) => {
    setItems((prev) => {
      const matches = prev.filter((it) => it.productId === productId);
      if (matches.length !== 1) return prev;
      return prev
        .map((it) =>
          it.productId === productId ? { ...it, quantity: it.quantity - 1 } : it
        )
        .filter((it) => it.quantity > 0);
    });
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setGuestComment('');
  }, []);

  const dismissPriceNotices = useCallback(() => {
    setItems((prev) =>
      prev.map((it) =>
        it.priceChanged ? { ...it, priceChanged: false, prevUnitPrice: undefined } : it
      )
    );
  }, []);

  const syncWithMenu = useCallback((productsMap, modifiersList = null) => {
    if (!productsMap) return;
    const modsMap = Array.isArray(modifiersList)
      ? new Map(modifiersList.map((m) => [Number(m.id), m]))
      : null;

    setItems((prev) => {
      let changed = false;
      const next = prev.map((it) => {
        const fresh = productsMap.get(it.productId);
        if (!fresh) {
          if (!it.removed || it.inStock !== false) {
            changed = true;
            return { ...it, removed: true, inStock: false };
          }
          return it;
        }

        const volumes = Array.isArray(fresh.available_volumes) ? fresh.available_volumes : [];
        let volumeOk = true;
        let volumeDelta = 0;
        if (volumes.length > 0) {
          const matchedVol = volumes.find((v) => Number(v.ml) === Number(it.volumeMl));
          if (!matchedVol) {
            volumeOk = false;
          } else {
            volumeDelta = Math.max(0, Number(matchedVol.price_delta || 0));
          }
        }

        const allowedModIds = new Set((fresh.available_modifier_ids || []).map(Number));
        let modsOk = true;
        let modsDelta = 0;
        const freshMods = (it.modifiers || []).map((m) => {
          const modId = Number(m.id);
          if (!allowedModIds.has(modId)) {
            modsOk = false;
            return m;
          }
          if (modsMap) {
            const fm = modsMap.get(modId);
            if (!fm || !fm.is_available) {
              modsOk = false;
              return m;
            }
            const nextDelta = Math.max(0, Number(fm.price_delta || 0));
            modsDelta += nextDelta;
            return { id: modId, name: fm.name, price_delta: nextDelta };
          }
          modsDelta += Math.max(0, Number(m.price_delta || 0));
          return m;
        });

        const nextInStock = Boolean(fresh.in_stock && volumeOk && modsOk);
        const nextRemoved = false;
        const nextUnitPrice =
          volumeOk && modsOk
            ? Math.max(0, Math.round(Number(fresh.price) + volumeDelta + modsDelta))
            : it.unitPrice;
        const priceDidChange = volumeOk && modsOk && nextUnitPrice !== it.unitPrice;
        const modsChanged =
          freshMods.length !== (it.modifiers || []).length ||
          freshMods.some(
            (m, i) =>
              m.name !== it.modifiers[i]?.name || m.price_delta !== it.modifiers[i]?.price_delta
          );

        if (
          it.inStock === nextInStock &&
          it.removed === nextRemoved &&
          it.name === fresh.name &&
          it.imageUrl === fresh.image_url &&
          it.unitPrice === nextUnitPrice &&
          !modsChanged
        ) {
          return it;
        }

        changed = true;
        return {
          ...it,
          name: fresh.name,
          imageUrl: fresh.image_url,
          inStock: nextInStock,
          removed: nextRemoved,
          modifiers: freshMods,
          unitPrice: nextUnitPrice,
          priceChanged: priceDidChange ? true : it.priceChanged,
          prevUnitPrice: priceDidChange ? it.unitPrice : it.prevUnitPrice,
        };
      });
      return changed ? next : prev;
    });
  }, []);

  const promoPercent = activePromo ? Number(activePromo.discount_percent) : 0;
  const effectivePromoApplied = Boolean(promoApplied && promoPercent > 0);

  const hasOutOfStockItems = useMemo(
    () => items.some((it) => it.inStock === false || it.removed),
    [items]
  );

  const hasUpdatedItems = useMemo(
    () => items.some((it) => it.priceChanged),
    [items]
  );

  const totals = useMemo(() => {
    const count = items.reduce((acc, it) => acc + it.quantity, 0);
    const subtotal = items.reduce((acc, it) => acc + it.unitPrice * it.quantity, 0);
    const totalPrice = effectivePromoApplied
      ? Math.round((subtotal * (100 - promoPercent)) / 100)
      : subtotal;
    const discountAmount = subtotal - totalPrice;
    const calories = Math.round(
      items.reduce((acc, it) => acc + (it.unitCalories || 0) * it.quantity, 0)
    );
    const proteins = Number(
      items.reduce((acc, it) => acc + (it.unitProteins || 0) * it.quantity, 0).toFixed(1)
    );
    const fats = Number(
      items.reduce((acc, it) => acc + (it.unitFats || 0) * it.quantity, 0).toFixed(1)
    );
    const carbs = Number(
      items.reduce((acc, it) => acc + (it.unitCarbs || 0) * it.quantity, 0).toFixed(1)
    );
    const caffeine = Math.round(
      items.reduce((acc, it) => acc + (it.unitCaffeine || 0) * it.quantity, 0)
    );
    return {
      count,
      subtotal,
      discountAmount,
      totalPrice,
      calories,
      proteins,
      fats,
      carbs,
      caffeine,
    };
  }, [items, effectivePromoApplied, promoPercent]);

  const value = {
    items,
    orderType,
    setOrderType,
    tableNumber,
    setTableNumber,
    pickupTime,
    setPickupTime,
    guestComment,
    setGuestComment,
    promoApplied: effectivePromoApplied,
    setPromoApplied,
    activePromo,
    promoPercent,
    syncPromoBanner,
    addItem,
    updateQuantity,
    removeItem,
    quantityByProductId,
    variantCountByProductId,
    hasOutOfStockItems,
    hasUpdatedItems,
    dismissPriceNotices,
    incrementProductQuick,
    decrementProductQuick,
    clearCart,
    syncWithMenu,
    trackedOrderNumbers,
    trackOrder,
    untrackOrder,
    totals,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
