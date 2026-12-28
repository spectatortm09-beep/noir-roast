import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Coffee, Percent, SearchX, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { useCart } from '../context/CartContext';
import HeroSection from '../components/HeroSection';
import StickyMenuHeader from '../components/StickyMenuHeader';
import ProductCard from '../components/ProductCard';
import ProductModal from '../components/ProductModal';
import CartBar from '../components/CartBar';
import CartModal from '../components/CartModal';
import ActiveOrdersDock from '../components/ActiveOrdersDock';
import InstallAppBanner from '../components/InstallAppBanner';
import { ReviewPromptCard, SocialLinksRow } from '../components/SocialAndReviewLinks';
import { applyAccentTheme } from '../utils/theme';
import { applyPageSeo, updateCafeJsonLd } from '../utils/seo';
import { optimizeImageUrl } from '../utils/format';

export default function GuestMenuPage() {
  const {
    addItem,
    quantityByProductId,
    variantCountByProductId,
    hasOutOfStockItems,
    incrementProductQuick,
    decrementProductQuick,
    syncWithMenu,
    syncPromoBanner,
    setPromoApplied,
    promoApplied,
    promoPercent,
    totals,
  } = useCart();

  const [menuData, setMenuData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeCategorySlug, setActiveCategorySlug] = useState('for-you');
  const [activeSubCategorySlug, setActiveSubCategorySlug] = useState('popular');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedProductId, setSelectedProductId] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [dockVisible, setDockVisible] = useState(false);

  const headerRef = useRef(null);
  const headerSentinelRef = useRef(null);
  const [headerStuck, setHeaderStuck] = useState(false);
  const sectionRefs = useRef({});
  const isProgrammaticScrollRef = useRef(false);
  const scrollTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2200);
  }, []);

  useEffect(() => () => window.clearTimeout(toastTimerRef.current), []);

  const loadMenu = useCallback(
    async (silent = false) => {
      try {
        const data = await api.getMenu();
        setMenuData(data);
        if (data?.settings?.accent_color) {
          applyAccentTheme(data.settings.accent_color);
        }
        if (data?.settings) {
          const name = data.settings.name || 'NOIR ROAST';
          const addr = data.settings.address || 'ул. Центральная, 14';
          applyPageSeo({
            title: `${name} — Спешелти кофейня | Онлайн-заказ кофе`,
            description: `${name} (${addr}) — спешелти кофейня: авторский кофе, матча, выпечка и комбо. Онлайн-заказ к столу или с собой без очереди.`,
            robots: 'index, follow',
            canonicalPath: '/',
          });
          updateCafeJsonLd(data.settings);
        }
        setError('');

        const map = new Map();
        for (const cat of data.categories || []) {
          for (const sub of cat.subcategories || []) {
            for (const prod of sub.products || []) {
              map.set(prod.id, prod);
            }
          }
        }
        syncWithMenu(map, data.modifiers || []);
        const bestDiscountBanner = [...(data.promo_banners || [])]
          .filter((b) => b.is_active && Number(b.discount_percent) > 0)
          .sort((a, b) => Number(b.discount_percent) - Number(a.discount_percent))[0];
        syncPromoBanner(bestDiscountBanner || null);
      } catch (err) {
        if (!silent) {
          setError(err.message || 'Не удалось загрузить меню кофейни.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [syncWithMenu, syncPromoBanner]
  );

  useEffect(() => {
    loadMenu(false);
    // Мягкий фоновый рефреш для мгновенного отражения стоп-листа
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadMenu(true);
      }
    }, 6000);
    return () => window.clearInterval(interval);
  }, [loadMenu]);

  const categories = menuData?.categories || [];
  const promoBanners = menuData?.promo_banners || [];
  const modifiers = menuData?.modifiers || [];
  const cafeSettings = menuData?.settings;

  const isClosed = cafeSettings?.is_open === false;
  const openTime =
    cafeSettings?.open_time ||
    cafeSettings?.working_hours?.split(/[–-]/)[0]?.trim() ||
    '08:00';

  const allProducts = useMemo(() => {
    const list = [];
    for (const cat of categories) {
      for (const sub of cat.subcategories || []) {
        for (const p of sub.products || []) {
          list.push(p);
        }
      }
    }
    return list;
  }, [categories]);

  // Синхронизируем выбранную позицию с живыми данными (чтобы модалка сразу видела стоп-лист)
  const selectedProduct = useMemo(
    () =>
      selectedProductId !== null
        ? allProducts.find((p) => p.id === selectedProductId) || null
        : null,
    [allProducts, selectedProductId]
  );

  // Фильтруем пустые подкатегории для шапки, чтобы клик по чипсу всегда вёл в секцию
  const headerCategories = useMemo(() => {
    return categories.map((cat) => {
      if (cat.slug === 'for-you') {
        return {
          ...cat,
          subcategories: (cat.subcategories || []).filter((sub) => {
            if (sub.slug === 'promos') return promoBanners.length > 0;
            return true;
          }),
        };
      }
      return {
        ...cat,
        subcategories: (cat.subcategories || []).filter((sub) => (sub.products || []).length > 0),
      };
    });
  }, [categories, promoBanners.length]);

  const popularProducts = useMemo(
    () => allProducts.filter((p) => p.is_popular),
    [allProducts]
  );

  const heroProducts = useMemo(() => {
    const flagged = allProducts.filter((p) => p.is_hero_promo);
    if (flagged.length === 0) {
      return allProducts[0] ? [allProducts[0]] : [];
    }
    const available = flagged.filter((p) => p.in_stock);
    return available.length > 0 ? available : flagged;
  }, [allProducts]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.subcategory_name || '').toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q) ||
        (p.badge_text || '').toLowerCase().includes(q)
    );
  }, [allProducts, searchQuery]);

  // Следим за прилипанием шапки ВСЕГДА (даже когда открыт поиск!)
  useEffect(() => {
    if (!categories.length) return undefined;

    const orderedSubSections = [];
    for (const cat of headerCategories) {
      for (const sub of cat.subcategories || []) {
        orderedSubSections.push({ catSlug: cat.slug, subSlug: sub.slug });
      }
    }

    let rafId = null;
    const updateActiveByScroll = () => {
      rafId = null;
      if (headerRef.current && headerSentinelRef.current) {
        const stuckNow =
          headerRef.current.getBoundingClientRect().top -
            headerSentinelRef.current.getBoundingClientRect().top >
          2;
        setHeaderStuck((prev) => (prev === stuckNow ? prev : stuckNow));
      }
      if (searchOpen || isProgrammaticScrollRef.current || orderedSubSections.length === 0) return;

      const headerHeight = headerRef.current?.offsetHeight || 104;
      const probeY = headerHeight + 32;

      let chosen = orderedSubSections[0];

      const docEl = document.documentElement;
      const remaining = docEl.scrollHeight - (window.scrollY + window.innerHeight);
      // Проверяем реальный конец страницы, а не короткую секцию
      if (window.scrollY > 120 && remaining <= 12) {
        for (let i = orderedSubSections.length - 1; i >= 0; i--) {
          const item = orderedSubSections[i];
          if (sectionRefs.current[`sub:${item.subSlug}`]) {
            chosen = item;
            break;
          }
        }
      } else {
        for (const item of orderedSubSections) {
          const el = sectionRefs.current[`sub:${item.subSlug}`];
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (rect.top <= probeY) {
            chosen = item;
          } else {
            break;
          }
        }
      }

      setActiveCategorySlug((prev) => (prev === chosen.catSlug ? prev : chosen.catSlug));
      setActiveSubCategorySlug((prev) => (prev === chosen.subSlug ? prev : chosen.subSlug));
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateActiveByScroll);
      }
    };

    const cancelProgrammaticScroll = () => {
      if (isProgrammaticScrollRef.current) {
        isProgrammaticScrollRef.current = false;
        window.clearTimeout(scrollTimerRef.current);
      }
    };

    updateActiveByScroll();

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    window.addEventListener('wheel', cancelProgrammaticScroll, { passive: true });
    window.addEventListener('touchmove', cancelProgrammaticScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('wheel', cancelProgrammaticScroll);
      window.removeEventListener('touchmove', cancelProgrammaticScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [categories.length, headerCategories, searchOpen]);

  const scrollToElement = (el) => {
    if (!el) return;
    const headerHeight = headerRef.current?.offsetHeight || 104;
    const top = el.getBoundingClientRect().top + window.scrollY - headerHeight - 8;
    isProgrammaticScrollRef.current = true;
    window.clearTimeout(scrollTimerRef.current);
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    scrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 650);
  };

  const handleSelectCategory = (catSlug) => {
    const cat = headerCategories.find((c) => c.slug === catSlug);
    if (!cat) return;
    if (searchOpen) {
      setSearchOpen(false);
      setSearchQuery('');
    }
    setActiveCategorySlug(catSlug);
    const firstSub = cat.subcategories?.[0];
    if (firstSub) {
      setActiveSubCategorySlug(firstSub.slug);
      scrollToElement(
        sectionRefs.current[`sub:${firstSub.slug}`] || sectionRefs.current[`cat:${catSlug}`]
      );
    } else {
      scrollToElement(sectionRefs.current[`cat:${catSlug}`]);
    }
  };

  const handleSelectSubCategory = (catSlug, subSlug) => {
    setActiveCategorySlug(catSlug);
    setActiveSubCategorySlug(subSlug);
    scrollToElement(sectionRefs.current[`sub:${subSlug}`]);
  };

  const handleOpenProduct = useCallback((prod) => {
    if (!prod) return;
    setSelectedProductId(prod.id);
  }, []);

  const handleAddToCart = (payload) => {
    addItem(payload);
    showToast(`Добавлено: ${payload.product.name}`);
  };

  const handleBannerClick = (banner) => {
    if (banner.discount_percent > 0) {
      setPromoApplied(true);
      showToast(`Скидка ${banner.discount_percent}% включена в корзине`);
    }
    if (banner.target_category_slug) {
      handleSelectCategory(banner.target_category_slug);
    }
  };

  // Считаем реальное число плавающих нижних панелей для футера
  const floatingCount = (totals.count > 0 ? 1 : 0) + (dockVisible ? 1 : 0);

  if (loading) {
    return (
      <div className="mx-auto min-h-screen w-full max-w-[440px] border-x border-white/10 bg-[#0A0A0A] px-5 pt-16">
        <div className="h-[46vh] animate-pulse rounded-[28px] bg-[#161618]" />
        <div className="mt-5 flex gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-8 w-20 animate-pulse rounded-full bg-[#161618]" />
          ))}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-52 animate-pulse rounded-[22px] bg-[#161618]" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-[440px] flex-col items-center justify-center border-x border-white/10 bg-[#0A0A0A] px-6 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#161618] text-rose-400">
          <Coffee className="h-7 w-7" />
        </div>
        <h1 className="text-[20px] font-bold text-white">Не удалось загрузить меню</h1>
        <p className="mt-2 text-[13.5px] text-white/60">{error}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadMenu(false);
          }}
          className="mt-5 rounded-full bg-accent px-6 py-2.5 text-[14px] font-semibold text-accent-fg active:scale-95"
        >
          Повторить
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-[440px] border-x border-white/[0.08] bg-[#0A0A0A] shadow-[0_0_80px_rgba(0,0,0,0.85)]">
      {/* Стартовый Hero-блок */}
      <HeroSection
        settings={cafeSettings}
        heroProducts={heroProducts}
        onWantClick={handleOpenProduct}
      />

      {/* Наезжающая чёрная шторка меню */}
      <div className="relative z-10 -mt-7 min-h-[60vh] rounded-t-[28px] bg-[#0A0A0A]">
        {/* Визуальный хэндл шторки */}
        <div className="flex justify-center pt-2.5">
          <span className="h-1 w-10 rounded-full bg-white/15" />
        </div>

        {/* Невидимый маркер для точного определения прилипания шапки */}
        <div ref={headerSentinelRef} className="h-px w-full" aria-hidden="true" />

        {/* Двухуровневая липкая шапка со Scroll Spy */}
        <StickyMenuHeader
          headerRef={headerRef}
          isStuck={headerStuck}
          categories={headerCategories}
          activeCategorySlug={activeCategorySlug}
          activeSubCategorySlug={activeSubCategorySlug}
          onSelectCategory={handleSelectCategory}
          onSelectSubCategory={handleSelectSubCategory}
          searchOpen={searchOpen}
          setSearchOpen={setSearchOpen}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
        />

        {/* Лента контента */}
        <main
          className={`px-4 pt-5 ${
            floatingCount >= 2
              ? 'pb-safe-footer-2'
              : floatingCount === 1
              ? 'pb-safe-footer-1'
              : 'pb-safe-footer'
          }`}
        >
          {/* Баннер закрытой кофейни */}
          {isClosed && (
            <div className="mb-4 flex items-center gap-3 rounded-[20px] border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-100">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-amber-300">
                <Clock className="h-4 w-4" />
              </span>
              <div>
                <div className="font-bold text-white">Сейчас мы закрыты</div>
                <div className="text-[12px] text-white/65">
                  Откроемся в {openTime}. Можно посмотреть меню и собрать корзину заранее.
                </div>
              </div>
            </div>
          )}

          {searchOpen ? (
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[18px] font-bold text-white">
                  {searchQuery.trim() ? 'Результаты поиска' : 'Популярное сейчас'}
                </h2>
                {searchQuery.trim() && (
                  <span aria-live="polite" className="text-[12px] tabular-nums text-white/55">
                    {searchResults.length} поз.
                  </span>
                )}
              </div>

              {searchQuery.trim() ? (
                searchResults.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3">
                    {searchResults.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        cartQty={quantityByProductId[product.id] || 0}
                        hasMultipleVariants={(variantCountByProductId[product.id] || 0) > 1}
                        onOpen={handleOpenProduct}
                        onIncrement={incrementProductQuick}
                        onDecrement={decrementProductQuick}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center py-16 text-center">
                    <SearchX className="mb-3 h-10 w-10 text-white/30" />
                    <p className="text-[15px] font-semibold text-white/85">Ничего не нашлось</p>
                    <p className="mt-1 text-[13px] text-white/55">
                      Попробуй «латте», «матча» или «сырники»
                    </p>
                  </div>
                )
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {popularProducts.map((product, idx) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      eager={idx < 4}
                      cartQty={quantityByProductId[product.id] || 0}
                      hasMultipleVariants={(variantCountByProductId[product.id] || 0) > 1}
                      onOpen={handleOpenProduct}
                      onIncrement={incrementProductQuick}
                      onDecrement={decrementProductQuick}
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            <div className="space-y-9">
              {categories.map((category) => {
                if (category.slug === 'for-you') {
                  return (
                    <section
                      key={category.slug}
                      ref={(el) => {
                        sectionRefs.current[`cat:${category.slug}`] = el;
                      }}
                      data-cat-slug={category.slug}
                      data-sub-slug="popular"
                      className="space-y-6"
                    >
                      <div
                        ref={(el) => {
                          sectionRefs.current['sub:popular'] = el;
                        }}
                        data-cat-slug={category.slug}
                        data-sub-slug="popular"
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <h2 className="text-[20px] font-extrabold tracking-tight text-white">
                            Хиты для тебя
                          </h2>
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-accent-soft">
                            <Sparkles className="h-3.5 w-3.5" />
                            выбор гостей
                          </span>
                        </div>
                        <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
                          {popularProducts.map((product, idx) => (
                            <ProductCard
                              key={product.id}
                              product={product}
                              compact
                              eager={idx < 4}
                              cartQty={quantityByProductId[product.id] || 0}
                              hasMultipleVariants={(variantCountByProductId[product.id] || 0) > 1}
                              onOpen={handleOpenProduct}
                              onIncrement={incrementProductQuick}
                              onDecrement={decrementProductQuick}
                            />
                          ))}
                        </div>
                      </div>

                      {promoBanners.length > 0 && (
                        <div
                          ref={(el) => {
                            sectionRefs.current['sub:promos'] = el;
                          }}
                          data-cat-slug={category.slug}
                          data-sub-slug="promos"
                        >
                          <div className="mb-3 flex items-center justify-between">
                            <h3 className="text-[17px] font-bold tracking-tight text-white">
                              Акции и бонусы
                            </h3>
                            {promoApplied && promoPercent > 0 && (
                              <span className="rounded-full bg-accent/20 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-accent-soft">
                                −{promoPercent}% активно
                              </span>
                            )}
                          </div>
                          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
                            {promoBanners.map((banner) => (
                              <button
                                key={banner.id}
                                type="button"
                                onClick={() => handleBannerClick(banner)}
                                className="group relative h-[152px] w-[290px] shrink-0 snap-start overflow-hidden rounded-[22px] border border-white/10 bg-[#161618] text-left transition active:scale-[0.98]"
                              >
                                <img
                                  src={optimizeImageUrl(banner.image_url, 620, 72)}
                                  alt={banner.title}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15" />
                                <div className="absolute inset-0 flex flex-col justify-between p-4">
                                  <div className="flex items-center justify-between">
                                    {banner.discount_percent > 0 ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-accent-fg">
                                        <Percent className="h-3 w-3" />−{banner.discount_percent}%
                                      </span>
                                    ) : (
                                      <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md">
                                        сезон
                                      </span>
                                    )}
                                    {banner.promo_code && (
                                      <span className="font-mono text-[11px] font-semibold text-white/80">
                                        {banner.promo_code}
                                      </span>
                                    )}
                                  </div>
                                  <div>
                                    <div className="text-[16px] font-extrabold leading-tight text-white">
                                      {banner.title}
                                    </div>
                                    <div className="mt-1 line-clamp-2 text-[12px] text-white/75">
                                      {banner.subtitle}
                                    </div>
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>
                  );
                }

                return (
                  <section
                    key={category.slug}
                    ref={(el) => {
                      sectionRefs.current[`cat:${category.slug}`] = el;
                    }}
                    data-cat-slug={category.slug}
                    className="space-y-6"
                  >
                    <div className="flex items-baseline justify-between">
                      <h2 className="text-[22px] font-extrabold tracking-tight text-white">
                        {category.name}
                      </h2>
                    </div>

                    {(category.subcategories || []).map((sub) => {
                      const products = sub.products || [];
                      if (products.length === 0) return null;

                      return (
                        <div
                          key={sub.slug}
                          ref={(el) => {
                            sectionRefs.current[`sub:${sub.slug}`] = el;
                          }}
                          data-cat-slug={category.slug}
                          data-sub-slug={sub.slug}
                        >
                          {category.subcategories.length > 1 && (
                            <h3 className="mb-3 text-[14px] font-semibold uppercase tracking-wider text-white/55">
                              {sub.name}
                            </h3>
                          )}

                          <div className="grid grid-cols-2 gap-3">
                            {products.map((product, index) => {
                              const isWide =
                                product.is_wide_card ||
                                (category.slug === 'winter' && index === 0);
                              return (
                                <ProductCard
                                  key={product.id}
                                  product={product}
                                  wide={isWide}
                                  cartQty={quantityByProductId[product.id] || 0}
                                  hasMultipleVariants={
                                    (variantCountByProductId[product.id] || 0) > 1
                                  }
                                  onOpen={handleOpenProduct}
                                  onIncrement={incrementProductQuick}
                                  onDecrement={decrementProductQuick}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          )}

          {/* Ненавязчивый блок отзыва */}
          {cafeSettings?.review_url && (
            <div className="mt-10">
              <ReviewPromptCard settings={cafeSettings} />
            </div>
          )}

          {/* Подвал витрины */}
          <footer className="mt-8 space-y-4 border-t border-white/[0.06] pt-6 text-center text-[12px] text-white/50">
            <SocialLinksRow settings={cafeSettings} />
            <InstallAppBanner />
            <div>
              <div className="font-semibold text-white/70">{cafeSettings?.name || 'NOIR ROAST'}</div>
              <div className="mt-1">
                {cafeSettings?.address || 'ул. Центральная, 14'} ·{' '}
                {cafeSettings?.working_hours || '08:00 – 22:00'}
              </div>
            </div>
          </footer>
        </main>
      </div>

      {/* Единый нижний стек: статус заказов + корзина (+ тост над ним, не перекрывая шапку) */}
      <div className="pointer-events-none mb-safe fixed inset-x-0 bottom-4 z-40 mx-auto flex w-full max-w-[440px] flex-col gap-2 px-4">
        {toast && !cartOpen && (
          <div className="flex justify-center pb-0.5" role="status" aria-live="polite">
            <div className="rounded-full border border-white/15 bg-[#161618]/95 px-4 py-2 text-[13px] font-medium text-white shadow-xl backdrop-blur-xl">
              {toast}
            </div>
          </div>
        )}

        <ActiveOrdersDock
          stacked
          hasCartItems={totals.count > 0}
          settings={cafeSettings}
          onVisibilityChange={setDockVisible}
        />

        <div className="pointer-events-auto empty:hidden">
          <CartBar
            count={totals.count}
            totalPrice={totals.totalPrice}
            promoApplied={promoApplied}
            promoPercent={promoPercent}
            hasOutOfStock={hasOutOfStockItems}
            onOpen={() => setCartOpen(true)}
          />
        </div>
      </div>

      {/* Тост поверх открытой корзины (например при добавлении апсейла) */}
      {toast && cartOpen && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-16 z-[60] mx-auto flex w-full max-w-[440px] justify-center px-4"
        >
          <div className="rounded-full border border-white/15 bg-[#161618]/95 px-4 py-2 text-[13px] font-medium text-white shadow-xl backdrop-blur-xl">
            {toast}
          </div>
        </div>
      )}

      {/* Полноэкранный кастомайзер напитка */}
      <ProductModal
        product={selectedProduct}
        allModifiers={modifiers}
        onClose={() => setSelectedProductId(null)}
        onAddToCart={handleAddToCart}
      />

      {/* Полноэкранная корзина */}
      <CartModal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        allProducts={allProducts}
        tableCount={cafeSettings?.table_count || 10}
        cafeSettings={cafeSettings}
        onNotify={showToast}
      />
    </div>
  );
}
