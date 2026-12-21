'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Category, Product } from '@/types/store';
import ProductCard from '@/components/ProductCard';
import { SectionHeader } from '@/components/ui/StorePrimitives';
import { formatCategoryName } from '@/lib/defaults';
import {
  sortCategoriesForStorefront,
  sortProductsForStorefront,
} from '@/lib/storefront-order';
import {
  updateUrlQueryParams,
  useBrowserUrlSync,
  buildUrlWithParams,
} from '@/lib/url-sync';

interface BestSellersSectionProps {
  products: Product[];
  categories?: Category[];
}

export default function BestSellersSection({
  products,
  categories = [],
}: BestSellersSectionProps) {
  const [activeFilter, setActiveFilter] = useState<string>('all');

  const onlineProducts = useMemo(
    () => (products || []).filter((p) => p.showOnline !== false),
    [products]
  );

  // Show only active categories that actually have online products, ordered Nuts -> Coffee -> Seeds -> Honey -> Candy
  const filterTabs = useMemo(() => {
    const productCountByCat = new Map<string, number>();
    for (const p of onlineProducts) {
      productCountByCat.set(
        p.categoryId,
        (productCountByCat.get(p.categoryId) || 0) + 1
      );
    }

    const orderedCats = sortCategoriesForStorefront(categories).filter(
      (c) => (productCountByCat.get(c.id) || 0) > 0
    );

    return [
      { id: 'all', label: 'الأكثر مبيعاً' },
      ...orderedCats.map((c) => ({
        id: c.id,
        label: formatCategoryName(c.name),
      })),
    ];
  }, [categories, onlineProducts]);

  useBrowserUrlSync((params) => {
    const catParam = params.get('category') || params.get('cat');
    if (catParam && filterTabs.some((t) => t.id === catParam)) {
      setActiveFilter(catParam);
    } else {
      setActiveFilter('all');
    }
  });

  const displayedProducts = useMemo(() => {
    if (onlineProducts.length === 0) return [];
    const prioritized = sortProductsForStorefront(onlineProducts, categories);
    const inStockFirst = [
      ...prioritized.filter((p) => p.inStock !== false),
      ...prioritized.filter((p) => p.inStock === false),
    ];
    if (activeFilter === 'all') {
      return inStockFirst.slice(0, 8);
    }
    return inStockFirst
      .filter((p) => p.categoryId === activeFilter)
      .slice(0, 8);
  }, [onlineProducts, categories, activeFilter]);

  if (onlineProducts.length === 0) return null;

  return (
    <section
      id="best-sellers"
      className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-7"
    >
      <SectionHeader title="المكسرات والتسالي والعسل الأكثر مبيعاً" />

      {/* Centered Ergonomic Filter Pills (compact on mobile) */}
      <div className="flex items-center justify-start lg:justify-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-1">
        {filterTabs.map((tab) => {
          const href = buildUrlWithParams('/', {
            category: tab.id === 'all' ? null : tab.id,
          });
          const isActive = activeFilter === tab.id;
          return (
            <a
              key={tab.id}
              href={href}
              onClick={(e) => {
                e.preventDefault();
                setActiveFilter(tab.id);
                updateUrlQueryParams({
                  category: tab.id === 'all' ? null : tab.id,
                });
              }}
              className={`min-h-[32px] sm:min-h-[44px] inline-flex items-center px-3 sm:px-4 py-1 sm:py-2 rounded-full text-xs sm:text-[13px] font-cairo font-extrabold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                isActive
                  ? 'bg-[#231710] text-[#FAF6F0] shadow-sm'
                  : 'bg-[#FFFDF9] text-[#5C493C] border border-[#E6DDD0] hover:text-[#231710] hover:border-[#C88A4B]'
              }`}
            >
              {tab.label}
            </a>
          );
        })}
      </div>

      {/* Responsive 2-Col Mobile / 3-Col Tablet / 4-Col Desktop Product Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-5">
        {displayedProducts.map((product, idx) => (
          <ProductCard key={product.id} product={product} priority={idx < 4} />
        ))}
      </div>

      <div className="pt-1 sm:pt-2 text-center">
        <Link
          href={activeFilter === 'all' ? '/shop' : `/shop?cat=${activeFilter}`}
          className="min-h-[38px] sm:min-h-[48px] inline-flex items-center gap-1.5 sm:gap-2 bg-[#FFFDF9] hover:bg-[#231710] text-[#231710] hover:text-[#FAF6F0] border border-[#C88A4B]/60 hover:border-[#231710] font-cairo font-extrabold text-xs sm:text-sm px-5 sm:px-7 py-2 sm:py-3 rounded-full shadow-subtle transition-all duration-200"
        >
          <span>عرض جميع المنتجات في المتجر</span>
          <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </Link>
      </div>
    </section>
  );
}
