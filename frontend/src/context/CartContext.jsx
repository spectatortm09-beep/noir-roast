import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { buildCartKey, computeVolumeScale } from '../utils/format';

const CartContext = createContext(null);
const STORAGE_KEY = 'noir_roast_cart_v1';
const TRACKED_ORDERS_KEY = 'noir_roast_tracked_orders_v1';

function loadTrackedOrders() {
  try {
    const raw = localStorage.getItem(TRACKED_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function CartProvider({ children }) {
  const initial = useMemo(() => loadInitialState(), []);

  const [items, setItems] = useState(initial?.items || []);
  const [orderType, setOrderType] = useState(initial?.orderType || 'dine_in');
  const [tableNumber, setTableNumber] = useState(initial?.tableNumber || '');
  const [pickupTime, setPickupTime] = useState(initial?.pickupTime || 'Как можно скорее');
  const [guestComment, setGuestComment] = useState(initial?.guestComment || '');
  const [promoApplied, setPromoApplied] = useState(Boolean(initial?.promoApplied));
  const [activePromo, setActivePromo] = useState(null); // { discount_percent, promo_code, title }
  const [trackedOrderNumbers, setTrackedOrderNumbers] = useState(() => loadTrackedOrders());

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

  // Автоподхват ?table=N из QR-кода на столе
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tableFromUrl = params.get('table');
    if (tableFromUrl && tableFromUrl.trim()) {
      setOrderType('dine_in');
      setTableNumber(tableFromUrl.trim());
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          items,
          orderType,
          tableNumber,
          pickupTime,
          guestComment,
          promoApplied,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [items, orderType, tableNumber, pickupTime, guestComment, promoApplied]);

  const addItem = ({ product, volumeOption = null, selectedModifiers = [], quantity = 1 }) => {
    if (!product || !product.in_stock) return;
    const resolvedVolume =
      volumeOption ||
      (Array.isArray(product.available_volumes) && product.available_volumes.length > 0
        ? product.available_volumes[0]
        : null);

    const volumeMl = resolvedVolume ? Number(resolvedVolume.ml) : null;
    const volumeDelta = resolvedVolume ? Number(resolvedVolume.price_delta || 0) : 0;
    const modifierIds = selectedModifiers.map((m) => m.id);
    const modifiersDelta = selectedModifiers.reduce((acc, m) => acc + Number(m.price_delta || 0), 0);
    const modifiersCalories = selectedModifiers.reduce(
      (acc, m) => acc + Number(m.calories_delta || 0),
      0
    );

    const scale = computeVolumeScale(volumeMl, product.available_volumes);
    const unitPrice = Math.round(Number(product.price) + volumeDelta + modifiersDelta);
    const unitCalories = Math.round(Number(product.calories || 0) * scale + modifiersCalories);
    const unitProteins = Number(((Number(product.proteins || 0) * scale)).toFixed(1));
    const unitFats = Number(((Number(product.fats || 0) * scale)).toFixed(1));
    const unitCarbs = Number(((Number(product.carbs || 0) * scale)).toFixed(1));
    const unitCaffeine = Math.round(
      selectedModifiers.some((m) => m.name.toLowerCase().includes('без кофеина'))
        ? Math.min(Number(product.caffeine_mg || 0), 5)
        : Number(product.caffeine_mg || 0)
    );

    const key = buildCartKey(product.id, volumeMl, modifierIds);

    setItems((prev) => {
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        return prev.map((it) =>
          it.key === key ? { ...it, quantity: Math.min(99, it.quantity + quantity) } : it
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
          modifiers: selectedModifiers.map((m) => ({
            id: m.id,
            name: m.name,
            price_delta: Number(m.price_delta || 0),
          })),
          modifierIds,
          unitPrice,
          unitCalories,
          unitProteins,
          unitFats,
          unitCarbs,
          unitCaffeine,
          quantity,
        },
      ];
    });
  };

  const updateQuantity = (key, delta) => {
    setItems((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0)
    );
  };

  const removeItem = (key) => {
    setItems((prev) => prev.filter((it) => it.key !== key));
  };

  // Быстрый подсчёт количества и +- прямо с витрины для всех вариантов товара
  const quantityByProductId = useMemo(() => {
    const map = {};
    for (const it of items) {
      map[it.productId] = (map[it.productId] || 0) + it.quantity;
    }
    return map;
  }, [items]);

  const incrementProductQuick = useCallback(
    (product) => {
      if (!product || !product.in_stock) return;
      setItems((prev) => {
        for (let i = prev.length - 1; i >= 0; i--) {
          if (prev[i].productId === product.id) {
            return prev.map((it, idx) =>
              idx === i ? { ...it, quantity: Math.min(99, it.quantity + 1) } : it
            );
          }
        }
        return prev;
      });
    },
    []
  );

  const decrementProductQuick = useCallback((productId) => {
    setItems((prev) => {
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].productId === productId) {
          const nextQty = prev[i].quantity - 1;
          if (nextQty <= 0) {
            return prev.filter((_, idx) => idx !== i);
          }
          return prev.map((it, idx) => (idx === i ? { ...it, quantity: nextQty } : it));
        }
      }
      return prev;
    });
  }, []);

  const clearCart = () => {
    setItems([]);
    setGuestComment('');
  };

  const syncWithMenu = useCallback((productsMap) => {
    if (!productsMap) return;
    setItems((prev) => {
      let changed = false;
      const next = prev.map((it) => {
        const fresh = productsMap.get(it.productId);
        if (!fresh) return it;
        if (it.inStock === fresh.in_stock) return it;
        changed = true;
        return { ...it, inStock: fresh.in_stock };
      });
      return changed ? next : prev;
    });
  }, []);

  const promoPercent = activePromo ? Number(activePromo.discount_percent) : 0;
  const effectivePromoApplied = Boolean(promoApplied && promoPercent > 0);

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
