'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Product } from '@/types/store';
import ProductCard from '@/components/ProductCard';
import { SectionHeader } from '@/components/ui/StorePrimitives';
import {
  updateUrlQueryParams,
  useBrowserUrlSync,
  buildUrlWithParams,
} from '@/lib/url-sync';

interface BestSellersSectionProps {
  products: Product[];
}

const FILTER_TABS = [
  { id: 'all', label: 'الأكثر مبيعاً' },
  { id: 'cat-luxury-nuts', label: 'المكسرات الفاخرة' },
  { id: 'cat-coffee-bar', label: 'ركن القهوة والبار' },
  { id: 'cat-snacks', label: 'اللب والتسالي' },
  { id: 'cat-coffee-espresso', label: 'البن والمحمصة' },
  { id: 'cat-quick-cups', label: 'كوبايات التسلية' },
  { id: 'cat-honey-spices', label: 'العسل والتمور' },
  { id: 'cat-choco-candy', label: 'الشوكولاتة والكاندي' },
];

export default function BestSellersSection({
  products,
}: BestSellersSectionProps) {
  const [activeFilter, setActiveFilter] = useState<string>('all');

  useBrowserUrlSync((params) => {
    const catParam = params.get('category') || params.get('cat');
    if (catParam && FILTER_TABS.some((t) => t.id === catParam)) {
      setActiveFilter(catParam);
    } else {
      setActiveFilter('all');
    }
  });

  const displayedProducts = useMemo(() => {
    if (!products || products.length === 0) return [];
    const onlineProds = products.filter((p) => p.showOnline !== false);
    if (activeFilter === 'all') {
      const nutsFirst = onlineProds.filter(
        (p) => p.categoryId === 'cat-luxury-nuts'
      );
      const featured = onlineProds.filter((p) => p.featured);
      const merged = Array.from(new Set([...nutsFirst, ...featured, ...onlineProds]));
      return merged.slice(0, 8);
    }
    return onlineProds
      .filter((p) => p.categoryId === activeFilter)
      .slice(0, 8);
  }, [products, activeFilter]);

  if (!products || products.length === 0) return null;

  return (
    <section
      id="best-sellers"
      className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-5 sm:space-y-8"
    >
      <SectionHeader
        title="المكسرات والأكثر مبيعاً"
        subtitle="اختر الوزن المناسب لك مباشرة وأضف للسلة بضغطة واحدة"
      />

      {/* Centered 44px Ergonomic Filter Pills */}
      <div className="flex items-center justify-start lg:justify-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {FILTER_TABS.map((tab) => {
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
              className={`min-h-[44px] inline-flex items-center px-4 py-2 rounded-full text-xs sm:text-[13px] font-cairo font-extrabold whitespace-nowrap transition-all duration-200 cursor-pointer ${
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
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
        {displayedProducts.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>

      <div className="pt-2 text-center">
        <Link
          href={activeFilter === 'all' ? '/shop' : `/shop?cat=${activeFilter}`}
          className="min-h-[48px] inline-flex items-center gap-2 bg-[#FFFDF9] hover:bg-[#231710] text-[#231710] hover:text-[#FAF6F0] border border-[#C88A4B]/60 hover:border-[#231710] font-cairo font-extrabold text-sm px-7 py-3 rounded-full shadow-subtle transition-all duration-200"
        >
          <span>عرض جميع المنتجات في المتجر</span>
          <ArrowLeft className="w-4 h-4" />
        </Link>
      </div>
    </section>
  );
}
