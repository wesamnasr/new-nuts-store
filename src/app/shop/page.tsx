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
import ProductCard from '@/components/ProductCard';
import { formatCategoryName } from '@/lib/defaults';
import {
  sortCategoriesForStorefront,
  sortProductsForStorefront,
} from '@/lib/storefront-order';
import { updateUrlQueryParams, useBrowserUrlSync, buildUrlWithParams } from '@/lib/url-sync';

function normalizeSubCategoryLabel(raw: string): string {
  return raw
    .trim()
    .replace(/بيكان ومكاديميا/g, 'بيكان وماكاديميا')
    .replace(/بوكس هدايا\s*450\s*VIP\s*ج/gi, 'بوكس هدايا VIP 450 ج')
    .replace(/\s{2,}/g, ' ');
}

function ShopCatalogContent() {
  const { storeData } = useStore();
  const searchParams = useSearchParams();

  const settingsDefaultSort = storeData?.settings?.storefrontDefaultSort;
  const mappedSettingsSort: 'popular' | 'price_asc' | 'price_desc' | 'rating' =
    settingsDefaultSort === 'price_asc'
      ? 'price_asc'
      : settingsDefaultSort === 'price_desc'
        ? 'price_desc'
        : 'popular';

  const initialCat = searchParams.get('cat') || searchParams.get('category') || 'all';
  const initialSub = searchParams.get('sub') || 'all';
  const initialQuery = searchParams.get('q') || '';
  const urlSortParam = searchParams.get('sort') as
    | 'popular'
    | 'price_asc'
    | 'price_desc'
    | 'rating'
    | null;
  const initialSort = urlSortParam || mappedSettingsSort;

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCat);
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>(initialSub);
  const [searchQuery, setSearchQuery] = useState<string>(initialQuery);
  const [sortBy, setSortBy] = useState<'popular' | 'price_asc' | 'price_desc' | 'rating'>(initialSort);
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
    const s = (params.get('sort') as 'popular' | 'price_asc' | 'price_desc' | 'rating') || 'popular';
    setSelectedCategory(c);
    setSelectedSubCategory(sub);
    setSearchQuery(q);
    setSortBy(s);
  });

  const categories = useMemo(
    () => sortCategoriesForStorefront(storeData?.categories || []),
    [storeData?.categories]
  );
  const products = useMemo(
    () =>
      sortProductsForStorefront(
        (storeData?.products || []).filter((p) => p.showOnline !== false),
        categories
      ),
    [storeData?.products, categories]
  );

  // Clean UX: only display contextual sub-categories when a specific main category is selected
  // (Eliminates the 7-row wall of 44 pills that pushed the catalog below the fold!)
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

  const showOutOfStockOnStore = storeData?.settings?.storefrontShowOutOfStock !== false;
  const allowOutOfStockSale = storeData?.settings?.allowOutOfStockSale === true;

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
          if (!p.inStock || (p.stockKg ?? 1) <= 0) return false;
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
          const q = searchQuery.trim().toLowerCase();
          const matchName = p.name.toLowerCase().includes(q);
          const matchSub = (p.subtitle || '').toLowerCase().includes(q);
          const matchDesc = (p.description || '').toLowerCase().includes(q);
          const matchSubCat = (p.subCategory || '').toLowerCase().includes(q);
          return matchName || matchSub || matchDesc || matchSubCat;
        }
        return true;
      })
      .sort((a, b) => {
        const priceA = a.weights?.[1]?.price || a.weights?.[0]?.price || 0;
        const priceB = b.weights?.[1]?.price || b.weights?.[0]?.price || 0;
        if (sortBy === 'price_asc') return priceA - priceB;
        if (sortBy === 'price_desc') return priceB - priceA;
        if (sortBy === 'rating') return (b.rating || 5) - (a.rating || 5);
        // 'popular' already preserves sortProductsForStorefront (Nuts -> Coffee -> Seeds -> Honey -> Candy)
        return 0;
      });
  }, [products, selectedCategory, selectedSubCategory, searchQuery, sortBy, quickFilter, showOutOfStockOnStore, allowOutOfStockSale]);

  const activeCategoryName = useMemo(() => {
    if (selectedCategory === 'all') return 'جميع الأصناف الطازجة';
    const found = categories.find((c) => c.id === selectedCategory);
    return found ? formatCategoryName(found.name) : 'جميع الأصناف الطازجة';
  }, [categories, selectedCategory]);

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-40 lg:pb-16">
      {/* Compact Editorial Page Header */}
      <div className="bg-[#FFFDF9] border-b border-[#E6DDD0] py-4 sm:py-6 px-3 sm:px-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="text-xs font-cairo font-bold text-[#9A6836]">كتالوج المتجر</span>
            <h1 className="font-cairo text-xl sm:text-2xl font-black text-[#231710] tabular-nums">
              {activeCategoryName} ({filteredProducts.length})
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/build-box"
              className="min-h-[44px] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] hover:border-[#C88A4B] font-cairo font-bold text-xs sm:text-sm px-4 py-2 rounded-control flex items-center gap-2 transition"
            >
              <Gift className="w-4 h-4 text-[#9A6836]" />
              <span>بوكس السهرة</span>
            </Link>
            <Link
              href="/coffee-blender"
              className="min-h-[44px] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] hover:border-[#C88A4B] font-cairo font-bold text-xs sm:text-sm px-4 py-2 rounded-control flex items-center gap-2 transition"
            >
              <Coffee className="w-4 h-4 text-[#9A6836]" />
              <span>معمل توليفة البن</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Sticky Main Category Tabs (44px ergonomic pills) */}
      <div
        style={{ top: 'var(--navbar-height, 60px)' }}
        className="sticky z-30 bg-[#FAF6F0]/95 backdrop-blur-md border-b border-[#E6DDD0]"
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <a
            href="/shop"
            onClick={(e) => {
              e.preventDefault();
              setSelectedCategory('all');
              setSelectedSubCategory('all');
              updateUrlQueryParams({ cat: null, category: null, sub: null });
            }}
            className={`min-h-[44px] inline-flex items-center px-4 py-2 rounded-full text-xs sm:text-[13px] font-cairo font-extrabold whitespace-nowrap transition-all duration-200 cursor-pointer shrink-0 ${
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
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs sm:text-[13px] font-cairo font-extrabold whitespace-nowrap transition-all duration-200 cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  isSelected
                    ? 'bg-[#231710] text-[#FAF6F0] shadow-subtle'
                    : 'bg-[#FFFDF9] text-[#5C493C] border border-[#E6DDD0] hover:text-[#231710] hover:border-[#C88A4B]'
                }`}
              >
                <span>{cleanCatName}</span>
                <span className="text-xs opacity-75 tabular-nums">({count})</span>
              </a>
            );
          })}
        </div>
      </div>

      {/* Search, Contextual Sub-Category Strip & Product Grid */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-4 sm:space-y-5">
        <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between bg-[#FFFDF9] p-3 sm:p-3.5 rounded-card border border-[#E6DDD0] shadow-subtle">
          <div className="relative flex-1">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                updateUrlQueryParams({ q: val.trim() || null }, { replace: true });
              }}
              placeholder="ابحث بالاسم: فستق، كاجو، لب، بن، عسل..."
              aria-label="ابحث في منتجات المتجر"
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E6DDD0] focus:border-[#C88A4B] focus:bg-white rounded-control py-2.5 pr-10 pl-9 text-sm text-[#231710] placeholder-[#7A6859] focus:outline-none transition"
            />
            <Search className="w-4 h-4 text-[#9A6836] absolute right-3.5 top-3.5 pointer-events-none" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  updateUrlQueryParams({ q: null }, { replace: true });
                }}
                aria-label="مسح البحث"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-[#7A6859] hover:text-[#231710] absolute left-1.5 top-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SlidersHorizontal className="w-4 h-4 text-[#9A6836]" />
            <span className="text-xs sm:text-sm font-bold text-[#5C493C]">ترتيب:</span>
            <select
              value={sortBy}
              aria-label="ترتيب المنتجات"
              onChange={(e) => {
                const val = e.target.value as 'popular' | 'price_asc' | 'price_desc' | 'rating';
                setSortBy(val);
                updateUrlQueryParams({ sort: val === 'popular' ? null : val });
              }}
              className="min-h-[44px] flex-1 md:flex-initial bg-[#FAF6F0] border border-[#E6DDD0] rounded-control px-3.5 py-2 text-xs sm:text-sm font-bold text-[#231710] focus:outline-none focus:border-[#C88A4B]"
            >
              <option value="popular">الأكثر طلباً</option>
              <option value="price_asc">السعر: من الأقل للأعلى</option>
              <option value="price_desc">السعر: من الأعلى للأقل</option>
              <option value="rating">الأعلى تقييماً</option>
            </select>
          </div>
        </div>

        {/* Fast Decision Chips: Offers, In Stock, Under 150, Unsalted/Raw */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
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
                className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-cairo font-extrabold whitespace-nowrap border transition cursor-pointer shrink-0 ${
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

        {/* Clean Single-Row Contextual Sub-Category Strip (only shown inside a chosen category) */}
        {subCategories.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <a
              href={buildUrlWithParams('/shop', { cat: selectedCategory })}
              onClick={(e) => {
                e.preventDefault();
                setSelectedSubCategory('all');
                updateUrlQueryParams({ sub: null });
              }}
              className={`min-h-[44px] inline-flex items-center px-4 py-2 rounded-control text-xs sm:text-[13px] font-cairo font-bold whitespace-nowrap border transition cursor-pointer shrink-0 ${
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
                className={`min-h-[44px] inline-flex items-center px-4 py-2 rounded-control text-xs sm:text-[13px] font-cairo font-bold whitespace-nowrap border transition cursor-pointer shrink-0 ${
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

        {/* Responsive 2-Col Mobile / 3-Col Tablet / 4-Col Desktop Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-[#FFFDF9] rounded-card p-12 text-center border border-[#E6DDD0] space-y-4">
            <div className="w-14 h-14 rounded-card bg-[#FAF6F0] border border-[#E6DDD0] flex items-center justify-center mx-auto text-[#9A6836]">
              <Package className="w-6 h-6" />
            </div>
            <h3 className="font-cairo text-base font-extrabold text-[#231710]">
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
              className="min-h-[46px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black px-6 py-2.5 rounded-control text-sm cursor-pointer transition"
            >
              عرض كل المنتجات
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {filteredProducts.map((product, idx) => (
              <ProductCard key={product.id} product={product} priority={idx < 4} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ShopPage() {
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
      <ShopCatalogContent />
    </Suspense>
  );
}
