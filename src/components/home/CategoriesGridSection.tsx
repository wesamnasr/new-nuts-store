'use client';

import React from 'react';
import Link from 'next/link';
import { Percent } from 'lucide-react';
import { Category, Product } from '@/types/store';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import { SectionHeader } from '@/components/ui/StorePrimitives';

interface CategoriesGridSectionProps {
  categories: Category[];
  products?: Product[];
}

const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
  'cat-luxury-nuts': '/images/products/pistachio.webp',
  'cat-snacks': '/images/products/savory-snacks.webp',
  'cat-coffee-espresso': '/images/products/espresso-beans.webp',
  'cat-coffee-bar': '/images/branch/store-interior.webp',
  'cat-choco-candy': '/images/products/choco-candy.webp',
  'cat-quick-cups': '/images/products/quick-cup.webp',
  'cat-honey-spices': '/images/products/sidr-honey.webp',
  'cat-mixed-boxes': '/images/products/gift-box.webp',
};

const CATEGORY_CUSTOM_HREF: Record<string, string> = {
  'cat-mixed-boxes': '/build-box',
};

export default function CategoriesGridSection({
  categories,
  products = [],
}: CategoriesGridSectionProps) {
  if (!categories || categories.length === 0) return null;

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-2">
      <SectionHeader
        eyebrow="تصفح حسب التصنيف"
        title="تسوق من الأقسام"
        className="mb-5 sm:mb-8"
      />

      {/* Circular Photographic Category Thumbnails (eager-loaded so RTL horizontal scrollers never paint blank) */}
      <div className="flex items-start justify-start sm:justify-center gap-3.5 sm:gap-6 lg:gap-7 overflow-x-auto no-scrollbar py-2 px-1">
        {/* 1. Harmonious "العروض والخصومات" Circle */}
        <Link
          href="/#special-offers"
          className="group flex flex-col items-center text-center gap-2.5 shrink-0 w-[84px] sm:w-[112px] lg:w-[120px]"
        >
          <div className="relative w-20 h-20 sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-full overflow-hidden bg-gradient-to-br from-[#231710] via-[#422C1E] to-[#9A6836] p-1.5 shadow-card ring-2 ring-[#E6DDD0] ring-offset-2 ring-offset-[#FAF6F0] group-hover:ring-[#D4AF37] transition-all duration-300 ease-out group-hover:-translate-y-1 flex items-center justify-center">
            <div className="w-full h-full rounded-full border border-dashed border-[#D4AF37]/75 flex flex-col items-center justify-center text-[#FAF6F0] gap-0.5">
              <Percent className="w-5 h-5 sm:w-6 sm:h-6 text-[#D4AF37] stroke-[2.4]" />
              <span className="font-cairo text-xs font-extrabold text-[#FAF6F0]">
                خصومات
              </span>
            </div>
          </div>
          <span className="font-cairo font-extrabold text-xs sm:text-sm text-[#231710] group-hover:text-[#9A6836] leading-snug line-clamp-2 transition-colors">
            العروض والخصومات
          </span>
        </Link>

        {/* 2. Dynamic Store Categories with Studio Photography */}
        {categories.map((cat) => {
          const sampleProductImg = products.find(
            (p) => p.categoryId === cat.id && p.image
          )?.image;
          const resolvedImg = getSafeImageUrl(
            cat.image ||
              sampleProductImg ||
              CATEGORY_FALLBACK_IMAGES[cat.id] ||
              '/images/products/royal-mix.webp'
          );
          const targetHref =
            CATEGORY_CUSTOM_HREF[cat.id] || `/shop?cat=${cat.id}`;
          const cleanName = formatCategoryName(cat.name);

          return (
            <Link
              key={cat.id}
              href={targetHref}
              className="group flex flex-col items-center text-center gap-2.5 shrink-0 w-[84px] sm:w-[112px] lg:w-[120px]"
            >
              <div className="w-20 h-20 sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-full overflow-hidden bg-[#F3ECE1] ring-2 ring-[#E6DDD0] ring-offset-2 ring-offset-[#FAF6F0] group-hover:ring-[#D4AF37] shadow-card transition-all duration-300 ease-out group-hover:-translate-y-1">
                <img
                  src={resolvedImg}
                  alt={cleanName}
                  loading="eager"
                  decoding="async"
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (!img.dataset.fallbackApplied) {
                      img.dataset.fallbackApplied = '1';
                      img.src = '/images/products/royal-mix.webp';
                    }
                  }}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                />
              </div>

              <h3 className="font-cairo font-extrabold text-xs sm:text-sm text-[#231710] group-hover:text-[#9A6836] leading-snug line-clamp-2 transition-colors">
                {cleanName}
              </h3>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
