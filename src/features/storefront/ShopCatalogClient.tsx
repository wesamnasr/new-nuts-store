'use client';

import React, { useState, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Search,
  SlidersHorizontal,
  Gift,
  Coffee,
  Package,
  X,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import type { Category, Product, StoreSettings } from '@/types/store';
import ProductCard from '@/components/ProductCard';
import { formatCategoryName, getResolvedFeatureFlags } from '@/lib/defaults';
import { matchesArabicQuery } from '@/lib/arabic-search';
import {
  sortCategoriesForStorefront,
  sortProductsForStorefront,
} from '@/lib/storefront-order';
import { updateUrlQueryParams, useBrowserUrlSync, buildUrlWithParams } from '@/lib/url-sync';

export interface ShopCatalogClientProps {
  initialCategories: Category[];
  initialProducts: Product[];
  initialSettings?: StoreSettings;
}

function normalizeSubCategoryLabel(raw: string): string {
  return raw
    .trim()
    .replace(/بيكان ومكاديميا/g, 'بيكان وماكاديميا')
    .replace(/بوكس هدايا\s*450\s*VIP\s*ج/gi, 'بوكس هدايا VIP 450 ج')
    .replace(/\s{2,}/g, ' ');
}

function ShopCatalogContent({
  initialCategories,
  initialProducts,
  initialSettings,
}: ShopCatalogClientProps) {
  const { storeData } = useStore();
  const searchParams = useSearchParams();

  const resolvedSettings = storeData?.settings || initialSettings;
  const featureFlags = getResolvedFeatureFlags(resolvedSettings);
  const settingsDefaultSort = resolvedSettings?.storefrontDefaultSort;
  const mappedSettingsSort: 'popular' | 'price_asc' | 'price_desc' | 'rating' | 'newest' =
    settingsDefaultSort === 'price_asc'
      ? 'price_asc'
      : settingsDefaultSort === 'price_desc'
        ? 'price_desc'
        : settingsDefaultSort === 'newest'
          ? 'newest'
          : 'popular';

  const initialCat = searchParams.get('cat') || searchParams.get('category') || 'all';
  const initialSub = searchParams.get('sub') || 'all';
  const initialQuery = searchParams.get('q') || '';
  const urlSortParam = searchParams.get('sort') as
    | 'popular'
    | 'price_asc'
    | 'price_desc'
    | 'rating'
    | 'newest'
    | null;
  const initialSort = urlSortParam || mappedSettingsSort;

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCat);
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>(initialSub);
  const [searchQuery, setSearchQuery] = useState<string>(initialQuery);
  const [sortBy, setSortBy] = useState<'popular' | 'price_asc' | 'price_desc' | 'rating' | 'newest'>(initialSort);
  const [quickFilter, setQuickFilter] = useState<'all' | 'offers' | 'in_stock' | 'under_150' | 'raw_unsalted'>('all');

  React.useEffect(() => {
    if (!urlSortParam && settingsDefaultSort) {
      setSortBy(mappedSettingsSort);
    }
  }, [urlSortParam, settingsDefaultSort, mappedSettingsSort]);

  useBrowserUrlSync((params) => {
    const c = params.get('cat') || params.get('category') || 'all';
    const sub = params.get('sub') || 'all';
    const q = params.get('q') || '';
    const s =
      (params.get('sort') as 'popular' | 'price_asc' | 'price_desc' | 'rating' | 'newest') ||
      mappedSettingsSort;
    setSelectedCategory(c);
    setSelectedSubCategory(sub);
    setSearchQuery(q);
    setSortBy(s);
  });

  const rawCategories = storeData?.categories?.length
    ? storeData.categories
    : initialCategories;

  const hiddenCategoryIds = useMemo(
    () =>
      new Set(
        rawCategories
          .filter((c) => c.showOnline === false)
          .map((c) => c.id)
      ),
    [rawCategories]
  );

  const categories = useMemo(
    () =>
      sortCategoriesForStorefront(
        rawCategories.filter((c) => c.showOnline !== false)
      ),
    [rawCategories]
  );

  const rawProducts = storeData?.products?.length ? storeData.products : initialProducts;
  const products = useMemo(
    () =>
      sortProductsForStorefront(
        rawProducts.filter(
          (p) => p.showOnline !== false && !hiddenCategoryIds.has(p.categoryId)
        ),
        categories
      ),
    [rawProducts, hiddenCategoryIds, categories]
  );

  const subCategories = useMemo(() => {
    if (selectedCategory === 'all') return [];
    const relevant = products.filter((p) => p.categoryId === selectedCategory);
    const seen = new Map<string, string>();
    relevant.forEach((p) => {
      if (p.subCategory && p.subCategory.trim()) {
        const normalized = normalizeSubCategoryLabel(p.subCategory);
        if (!seen.has(normalized)) {
          seen.set(normalized, normalized);
        }
      }
    });
    return Array.from(seen.values());
  }, [products, selectedCategory]);

  const showOutOfStockOnStore = resolvedSettings?.storefrontShowOutOfStock !== false;
  const allowOutOfStockSale = resolvedSettings?.allowOutOfStockSale !== false;

  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        if (!showOutOfStockOnStore && !allowOutOfStockSale && (!p.inStock || (p.stockKg ?? 1) <= 0)) {
          return false;
        }
        if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
        if (selectedSubCategory !== 'all') {
          const prodSub = p.subCategory ? normalizeSubCategoryLabel(p.subCategory) : '';
          if (prodSub !== normalizeSubCategoryLabel(selectedSubCategory)) return false;
        }
        if (quickFilter === 'offers') {
          const hasDiscount = p.weights?.some(
            (w) => Boolean(w.originalPrice && w.originalPrice > w.price)
          );
          if (!hasDiscount) return false;
        } else if (quickFilter === 'in_stock') {
          if (!allowOutOfStockSale && (!p.inStock || (p.stockKg ?? 1) <= 0)) return false;
        } else if (quickFilter === 'under_150') {
          const minPrice = p.weights?.length
            ? Math.min(...p.weights.map((w) => w.price))
            : typeof p.unitPrice === 'number' && p.unitPrice > 0
              ? p.unitPrice
              : 9999;
          if (minPrice > 150) return false;
        } else if (quickFilter === 'raw_unsalted') {
          const text = `${p.name} ${p.description || ''} ${(p.roastOptions || []).join(' ')}`;
          const isUnsalted =
            text.includes('بدون ملح') || text.includes('نيء') || text.includes('نيئ') || text.includes('طبيعي');
          if (!isUnsalted) return false;
        }
        if (searchQuery.trim()) {
          return matchesArabicQuery(
            searchQuery,
            p.name,
            p.subtitle,
            p.description,
            p.subCategory,
            p.origin
          );
        }
        return true;
      })
      .sort((a, b) => {
        const priceA = a.weights?.[1]?.price || a.weights?.[0]?.price || a.pricePerKg || 0;
        const priceB = b.weights?.[1]?.price || b.weights?.[0]?.price || b.pricePerKg || 0;
        if (sortBy === 'price_asc') return priceA - priceB;
        if (sortBy === 'price_desc') return priceB - priceA;
        if (sortBy === 'rating') return (b.rating || 5) - (a.rating || 5);
        if (sortBy === 'newest') return String(b.id).localeCompare(String(a.id));
        return 0;
      });
  }, [
    products,
    selectedCategory,
    selectedSubCategory,
    searchQuery,
    sortBy,
    quickFilter,
    showOutOfStockOnStore,
    allowOutOfStockSale,
  ]);

  const activeCategoryName = useMemo(() => {
    if (selectedCategory === 'all') return 'جميع الأصناف الطازجة';
    const found = categories.find((c) => c.id === selectedCategory);
    return found ? formatCategoryName(found.name) : 'جميع الأصناف الطازجة';
  }, [categories, selectedCategory]);

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-28 lg:pb-28">
      <div className="bg-[#FFFDF9] border-b border-[#E6DDD0] py-2.5 sm:py-6 px-2.5 sm:px-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <h1 className="font-cairo text-lg sm:text-2xl font-black text-[#231710] tabular-nums">
            {activeCategoryName} ({filteredProducts.length})
          </h1>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            {featureFlags.enableCustomBoxes && (
              <Link
                href="/build-box"
                className="min-h-[34px] sm:min-h-[44px] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] hover:border-[#C88A4B] font-cairo font-bold text-xs sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2 rounded-control flex items-center gap-1.5 sm:gap-2 transition"
              >
                <Gift className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836]" />
                <span>{featureFlags.boxesModuleLabel || 'بوكس السهرة'}</span>
              </Link>
            )}
            {featureFlags.enableCoffeeBlender && (
              <Link
                href="/coffee-blender"
                className="min-h-[34px] sm:min-h-[44px] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] hover:border-[#C88A4B] font-cairo font-bold text-xs sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2 rounded-control flex items-center gap-1.5 sm:gap-2 transition"
              >
                <Coffee className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836]" />
                <span>{featureFlags.blenderModuleLabel || 'معمل توليفة البن'}</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      <div
        style={{ top: 'var(--navbar-height, 56px)' }}
        className="sticky z-30 bg-[#FAF6F0]/95 backdrop-blur-md border-b border-[#E6DDD0]"
      >
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 py-1.5 sm:py-2.5 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar">
          <a
            href="/shop"
            onClick={(e) => {
              e.preventDefault();
              setSelectedCategory('all');
              setSelectedSubCategory('all');
              updateUrlQueryParams({ cat: null, category: null, sub: null });
            }}
            className={`min-h-[32px] sm:min-h-[44px] inline-flex items-center px-3 sm:px-4 py-1 sm:py-2 rounded-full text-xs sm:text-[13px] font-cairo font-extrabold whitespace-nowrap transition-all duration-200 cursor-pointer shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-[#231710] text-[#FAF6F0] shadow-subtle'
                : 'bg-[#FFFDF9] text-[#5C493C] border border-[#E6DDD0] hover:text-[#231710] hover:border-[#C88A4B]'
            }`}
          >
            كل الأصناف ({products.length})
          </a>

          {categories.map((cat) => {
            const count = products.filter((p) => p.categoryId === cat.id).length;
            const isSelected = selectedCategory === cat.id;
            const cleanCatName = formatCategoryName(cat.name);
            const catHref = buildUrlWithParams('/shop', {
              cat: cat.id,
              sort: sortBy === 'popular' ? null : sortBy,
            });
            return (
              <a
                key={cat.id}
                href={catHref}
                onClick={(e) => {
                  e.preventDefault();
                  setSelectedCategory(cat.id);
                  setSelectedSubCategory('all');
                  updateUrlQueryParams({ cat: cat.id, category: null, sub: null });
                }}
                className={`min-h-[32px] sm:min-h-[44px] px-3 sm:px-4 py-1 sm:py-2 rounded-full text-xs sm:text-[13px] font-cairo font-extrabold whitespace-nowrap transition-all duration-200 cursor-pointer flex items-center gap-1 shrink-0 ${
                  isSelected
                    ? 'bg-[#231710] text-[#FAF6F0] shadow-subtle'
                    : 'bg-[#FFFDF9] text-[#5C493C] border border-[#E6DDD0] hover:text-[#231710] hover:border-[#C88A4B]'
                }`}
              >
                <span>{cleanCatName}</span>
                <span className="text-[11px] opacity-75 tabular-nums">({count})</span>
              </a>
            );
          })}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-2.5 sm:pt-6 space-y-2.5 sm:space-y-5">
        <div className="flex flex-row gap-1.5 sm:gap-2.5 items-center justify-between bg-[#FFFDF9] p-2 sm:p-3.5 rounded-xl sm:rounded-card border border-[#E6DDD0] shadow-subtle">
          <div className="relative flex-1 min-w-0">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                updateUrlQueryParams({ q: val.trim() || null }, { replace: true });
              }}
              placeholder="ابحث: فستق، كاجو، لب، بن، عسل..."
              aria-label="ابحث في منتجات المتجر"
              className="w-full min-h-[36px] sm:min-h-[44px] bg-[#FAF6F0] border border-[#E6DDD0] focus:border-[#C88A4B] focus:bg-white rounded-lg sm:rounded-control py-1.5 sm:py-2.5 pr-8 sm:pr-10 pl-7 sm:pl-9 text-xs sm:text-sm text-[#231710] placeholder-[#7A6859] focus:outline-none transition"
            />
            <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836] absolute right-2.5 sm:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  updateUrlQueryParams({ q: null }, { replace: true });
                }}
                aria-label="مسح البحث"
                className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-[#7A6859] hover:text-[#231710] absolute left-1 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <SlidersHorizontal className="hidden sm:block w-4 h-4 text-[#9A6836]" />
            <span className="hidden sm:inline text-xs sm:text-sm font-bold text-[#5C493C]">ترتيب:</span>
            <select
              value={sortBy}
              aria-label="ترتيب المنتجات"
              onChange={(e) => {
                const val = e.target.value as
                  | 'popular'
                  | 'price_asc'
                  | 'price_desc'
                  | 'rating'
                  | 'newest';
                setSortBy(val);
                updateUrlQueryParams({ sort: val === 'popular' ? null : val });
              }}
              className="min-h-[36px] sm:min-h-[44px] bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg sm:rounded-control px-2 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-bold text-[#231710] focus:outline-none focus:border-[#C88A4B]"
            >
              <option value="popular">الأكثر طلباً</option>
              <option value="price_asc">الأقل سعراً</option>
              <option value="price_desc">الأعلى سعراً</option>
              <option value="rating">الأعلى تقييماً</option>
              <option value="newest">الأحدث إضافة</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'offers', label: 'عروض وتخفيضات' },
              { id: 'in_stock', label: 'متوفر فقط' },
              { id: 'under_150', label: 'أقل من ١٥٠ ج.م' },
              { id: 'raw_unsalted', label: 'بدون ملح / نيء' },
            ] as const
          ).map((chip) => {
            const active = quickFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setQuickFilter(chip.id)}
                className={`min-h-[30px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full text-xs font-cairo font-extrabold whitespace-nowrap border transition cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#D4AF37] text-[#231710] border-[#C39A24] shadow-subtle'
                    : 'bg-[#FFFDF9] text-[#5C493C] border-[#E6DDD0] hover:border-[#C88A4B] hover:text-[#231710]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {subCategories.length > 1 && (
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5">
            <a
              href={buildUrlWithParams('/shop', { cat: selectedCategory })}
              onClick={(e) => {
                e.preventDefault();
                setSelectedSubCategory('all');
                updateUrlQueryParams({ sub: null });
              }}
              className={`min-h-[30px] sm:min-h-[44px] inline-flex items-center px-3 sm:px-4 py-1 sm:py-2 rounded-lg sm:rounded-control text-xs sm:text-[13px] font-cairo font-bold whitespace-nowrap border transition cursor-pointer shrink-0 ${
                selectedSubCategory === 'all'
                  ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                  : 'bg-[#FFFDF9] text-[#5C493C] border-[#E6DDD0] hover:border-[#C88A4B]'
              }`}
            >
              كل فئات {activeCategoryName}
            </a>
            {subCategories.map((sub) => (
              <a
                key={sub}
                href={buildUrlWithParams('/shop', { cat: selectedCategory, sub })}
                onClick={(e) => {
                  e.preventDefault();
                  setSelectedSubCategory(sub);
                  updateUrlQueryParams({ sub });
                }}
                className={`min-h-[30px] sm:min-h-[44px] inline-flex items-center px-3 sm:px-4 py-1 sm:py-2 rounded-lg sm:rounded-control text-xs sm:text-[13px] font-cairo font-bold whitespace-nowrap border transition cursor-pointer shrink-0 ${
                  normalizeSubCategoryLabel(selectedSubCategory) === sub
                    ? 'bg-[#D4AF37] text-[#231710] border-[#C39A24] font-black'
                    : 'bg-[#FFFDF9] text-[#5C493C] border-[#E6DDD0] hover:border-[#C88A4B]'
                }`}
              >
                {sub}
              </a>
            ))}
          </div>
        )}

        {filteredProducts.length === 0 ? (
          <div className="bg-[#FFFDF9] rounded-card p-8 sm:p-12 text-center border border-[#E6DDD0] space-y-3 sm:space-y-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-card bg-[#FAF6F0] border border-[#E6DDD0] flex items-center justify-center mx-auto text-[#9A6836]">
              <Package className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <h3 className="font-cairo text-sm sm:text-base font-extrabold text-[#231710]">
              لا توجد أصناف مطابقة لبحثك حالياً
            </h3>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSelectedSubCategory('all');
                setSearchQuery('');
                setQuickFilter('all');
                updateUrlQueryParams({ cat: null, category: null, sub: null, q: null });
              }}
              className="min-h-[40px] sm:min-h-[46px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black px-5 sm:px-6 py-2 sm:py-2.5 rounded-control text-xs sm:text-sm cursor-pointer transition"
            >
              عرض كل المنتجات
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-5">
            {filteredProducts.map((product, idx) => (
              <ProductCard key={product.id} product={product} priority={idx < 4} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ShopCatalogClient(props: ShopCatalogClientProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center bg-[#FAF6F0]">
          <div className="text-sm font-cairo font-bold text-[#5C493C]">
            جاري تحميل الكتالوج...
          </div>
        </div>
      }
    >
      <ShopCatalogContent {...props} />
    </Suspense>
  );
}
