'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft, Coffee, Gift } from 'lucide-react';
import { Category, Product } from '@/types/store';
import { useStore } from '@/context/StoreContext';
import {
  formatCategoryName,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getSafeImageUrl,
} from '@/lib/defaults';
import { sortCategoriesForStorefront } from '@/lib/storefront-order';
import { SectionHeader } from '@/components/ui/StorePrimitives';

interface CategoriesGridSectionProps {
  categories: Category[];
  products?: Product[];
}

const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
  'cat-luxury-nuts': '/images/products/pistachio.webp',
  'cat-snacks': '/images/products/savory-snacks.webp',
  'cat-coffee-espresso': '/images/products/arabic-coffee.webp',
  'cat-coffee-bar': '/images/branch/store-interior.webp',
  'cat-choco-candy': '/images/products/purchase-2026-12/21-fancy-rocher-nuts-chocolate.jpg',
  'cat-candy-jelly': '/images/products/supplied/18_bonart_gummy_bears.webp',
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
  const { storeData } = useStore();
  const featureFlags = getResolvedFeatureFlags(storeData?.settings);
  const pageContent = getResolvedPageContent(storeData?.settings);
  const showCoffeeCard =
    featureFlags.enableCoffeeBlender &&
    pageContent.showCoffeeBlenderBanner !== false;
  const showBoxCard =
    featureFlags.enableCustomBoxes &&
    pageContent.showCustomBoxBanner !== false;

  const orderedCategories = useMemo(
    () =>
      sortCategoriesForStorefront(
        categories.filter(
          (c) =>
            c.showOnline !== false &&
            (products.length === 0 ||
              products.some((p) => p.categoryId === c.id && p.showOnline !== false))
        )
      ),
    [categories, products]
  );

  if (orderedCategories.length === 0) return null;

  return (
    <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3.5 sm:space-y-8">
      <SectionHeader title="أقسام محمصة حفصة" />

      {/* Circular Photographic Category Thumbnails (compact on mobile, generous on desktop) */}
      <div className="flex items-start justify-start sm:justify-center gap-3 sm:gap-7 lg:gap-8 overflow-x-auto no-scrollbar py-1.5 sm:py-2 px-1">
        {orderedCategories.map((cat) => {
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
          const itemCount = products.filter(
            (p) => p.categoryId === cat.id && p.showOnline !== false
          ).length;

          return (
            <Link
              key={cat.id}
              href={targetHref}
              className="group flex flex-col items-center text-center gap-1.5 sm:gap-2 shrink-0 w-[68px] sm:w-[116px] lg:w-[126px]"
            >
              <div className="w-[60px] h-[60px] sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-full overflow-hidden bg-[#F3ECE1] ring-2 ring-[#E6DDD0] ring-offset-2 ring-offset-[#FAF6F0] group-hover:ring-[#D4AF37] shadow-card transition-all duration-300 ease-out group-hover:-translate-y-1">
                <img
                  src={resolvedImg}
                  alt={cleanName}
                  width={112}
                  height={112}
                  loading="eager"
                  decoding="async"
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (!img.dataset.fallbackApplied) {
                      img.dataset.fallbackApplied = '1';
                      img.src =
                        CATEGORY_FALLBACK_IMAGES[cat.id] ||
                        '/images/products/royal-mix.webp';
                    }
                  }}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                />
              </div>

              <div className="space-y-0.5">
                <h3 className="font-cairo font-extrabold text-xs sm:text-sm text-[#231710] group-hover:text-[#9A6836] leading-snug line-clamp-2 transition-colors">
                  {cleanName}
                </h3>
                {itemCount > 0 && (
                  <span className="hidden sm:inline-block text-[11px] font-cairo font-bold text-[#7A6859] tabular-nums">
                    {itemCount} صنف
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Compact 2-Card Custom Experience Strip (Titles Only — Zero Explanatory Blurbs) */}
      {(showBoxCard || showCoffeeCard) && (
        <div className="grid grid-cols-2 gap-2 sm:gap-4">
          {showCoffeeCard && (
            <Link
              href="/coffee-blender"
              className="group bg-[#FFFDF9] rounded-xl sm:rounded-card p-2.5 sm:p-5 border border-[#E6DDD0] hover:border-[#C88A4B] shadow-subtle hover:shadow-card transition-all flex items-center justify-between gap-2 sm:gap-4"
            >
              <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
                <span className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
                  <Coffee className="w-4 h-4 sm:w-5 sm:h-5" />
                </span>
                <h3 className="font-cairo text-xs sm:text-base font-black text-[#231710] group-hover:text-[#9A6836] transition-colors leading-snug">
                  {featureFlags.blenderModuleLabel || 'معمل توليفة البن'}
                </h3>
              </div>
              <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836] shrink-0 group-hover:-translate-x-1 transition-transform" />
            </Link>
          )}

          {showBoxCard && (
            <Link
              href="/build-box"
              className="group bg-[#FFFDF9] rounded-xl sm:rounded-card p-2.5 sm:p-5 border border-[#E6DDD0] hover:border-[#C88A4B] shadow-subtle hover:shadow-card transition-all flex items-center justify-between gap-2 sm:gap-4"
            >
              <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
                <span className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
                  <Gift className="w-4 h-4 sm:w-5 sm:h-5" />
                </span>
                <h3 className="font-cairo text-xs sm:text-base font-black text-[#231710] group-hover:text-[#9A6836] transition-colors leading-snug">
                  {featureFlags.boxesModuleLabel || 'صمّم بوكس السهرة'}
                </h3>
              </div>
              <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836] shrink-0 group-hover:-translate-x-1 transition-transform" />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
