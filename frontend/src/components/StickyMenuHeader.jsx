import React, { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

function centerChipInContainer(container, chipEl) {
  if (!container || !chipEl) return;
  const targetLeft = chipEl.offsetLeft - container.clientWidth / 2 + chipEl.clientWidth / 2;
  container.scrollTo({
    left: Math.max(0, targetLeft),
    behavior: 'smooth',
  });
}

export default function StickyMenuHeader({
  headerRef,
  isStuck = false,
  categories,
  activeCategorySlug,
  activeSubCategorySlug,
  onSelectCategory,
  onSelectSubCategory,
  searchOpen,
  setSearchOpen,
  searchQuery,
  setSearchQuery,
}) {
  const catScrollRef = useRef(null);
  const subScrollRef = useRef(null);
  const catRefs = useRef({});
  const subRefs = useRef({});
  const searchInputRef = useRef(null);

  const activeCategory = categories.find((c) => c.slug === activeCategorySlug) || categories[0];
  const subcategories = activeCategory?.subcategories || [];

  useEffect(() => {
    const el = catRefs.current[activeCategorySlug];
    centerChipInContainer(catScrollRef.current, el);
  }, [activeCategorySlug]);

  useEffect(() => {
    const el = subRefs.current[activeSubCategorySlug];
    centerChipInContainer(subScrollRef.current, el);
  }, [activeSubCategorySlug, activeCategorySlug]);

  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [searchOpen]);

  const handleCloseSearch = () => {
    setSearchQuery('');
    setSearchOpen(false);
  };

  return (
    <div
      ref={headerRef}
      className={`sticky top-0 z-30 border-b border-white/[0.06] px-4 pb-2.5 pt-3 transition-colors duration-150 ${
        isStuck ? 'bg-[#0A0A0A]' : 'bg-[#0A0A0A]/85 backdrop-blur-xl'
      }`}
    >
      {/* Реальный элемент-заглушка (вместо pseudo ::before), чтобы в Telegram/Safari iOS над липкой шапкой ничего не просвечивало */}
      {isStuck && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-full h-[220px] bg-[#0A0A0A]"
        />
      )}

      {/* Первый ряд: прибитая слева лупа + скролл главных категорий или строка поиска */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => (searchOpen ? handleCloseSearch() : setSearchOpen(true))}
          aria-label={searchOpen ? 'Закрыть поиск' : 'Поиск по меню'}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition active:scale-95 ${
            searchOpen
              ? 'border-accent/60 bg-accent/20 text-white'
              : 'border-white/10 bg-[#161618] text-white/80 hover:text-white'
          }`}
        >
          {searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
        </button>

        <AnimatePresence mode="wait" initial={false}>
          {searchOpen ? (
            <motion.div
              key="search-input"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.18 }}
              className="relative flex-1"
            >
              <input
                ref={searchInputRef}
                type="search"
                enterKeyHint="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    handleCloseSearch();
                  } else if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Найти напиток, сырники, матча..."
                className="h-10 w-full rounded-full border border-white/15 bg-[#161618] pl-3.5 pr-10 text-base text-white placeholder:text-white/50 focus:border-accent focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Очистить"
                  className="absolute right-0.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-white/60 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="categories-row"
              ref={catScrollRef}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto scroll-smooth py-0.5"
            >
              {categories.map((cat) => {
                const isActive = cat.slug === activeCategorySlug;
                return (
                  <button
                    key={cat.slug}
                    ref={(el) => {
                      catRefs.current[cat.slug] = el;
                    }}
                    type="button"
                    onClick={() => onSelectCategory(cat.slug)}
                    className={`relative shrink-0 rounded-full px-3.5 py-2 text-[14px] font-semibold tracking-tight transition active:scale-95 ${
                      isActive
                        ? 'bg-white text-[#0A0A0A] shadow-sm'
                        : 'bg-transparent text-white/65 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Второй ряд: динамические подкатегории активной главной категории */}
      {!searchOpen && subcategories.length > 0 && (
        <div
          ref={subScrollRef}
          className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto scroll-smooth"
        >
          {subcategories.map((sub) => {
            const isActive = sub.slug === activeSubCategorySlug;
            return (
              <button
                key={sub.slug}
                ref={(el) => {
                  subRefs.current[sub.slug] = el;
                }}
                type="button"
                onClick={() => onSelectSubCategory(activeCategory.slug, sub.slug)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition active:scale-95 ${
                  isActive
                    ? 'border-accent/70 bg-accent/20 text-accent-soft'
                    : 'border-white/[0.06] bg-[#161618] text-white/60 hover:text-white/90'
                }`}
              >
                {sub.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
