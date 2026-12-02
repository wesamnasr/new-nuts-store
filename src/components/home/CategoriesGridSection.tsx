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
    () => sortCategoriesForStorefront(categories),
    [categories]
  );

  if (orderedCategories.length === 0) return null;

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
      <SectionHeader
        eyebrow="تصفح حسب القسم"
        title="أقسام محمصة حفصة"
      />

      {/* Circular Photographic Category Thumbnails (lazy-loaded & WebP for village mobile data savings) */}
      <div className="flex items-start justify-start sm:justify-center gap-4 sm:gap-7 lg:gap-8 overflow-x-auto no-scrollbar py-2 px-1">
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

          return (
            <Link
              key={cat.id}
              href={targetHref}
              className="group flex flex-col items-center text-center gap-2.5 shrink-0 w-[88px] sm:w-[116px] lg:w-[126px]"
            >
              <div className="w-20 h-20 sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-full overflow-hidden bg-[#F3ECE1] ring-2 ring-[#E6DDD0] ring-offset-2 ring-offset-[#FAF6F0] group-hover:ring-[#D4AF37] shadow-card transition-all duration-300 ease-out group-hover:-translate-y-1">
                <img
                  src={resolvedImg}
                  alt={cleanName}
                  width={112}
                  height={112}
                  loading="lazy"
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

      {/* Compact 2-Card Custom Experience Strip (Replaces heavy stacked banners) */}
      {(showBoxCard || showCoffeeCard) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {showCoffeeCard && (
            <Link
              href="/coffee-blender"
              className="group bg-[#FFFDF9] rounded-card p-5 border border-[#E6DDD0] hover:border-[#C88A4B] shadow-subtle hover:shadow-card transition-all flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="w-11 h-11 rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
                  <Coffee className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-cairo text-sm sm:text-base font-black text-[#231710] group-hover:text-[#9A6836] transition-colors">
                    {featureFlags.blenderModuleLabel || 'معمل توليفة البن'}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#5C493C] mt-0.5">
                    ركّب توليفة قهوتك بالجرام ودرجة التحميص والتحويجة اللي تحبها
                  </p>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 text-[#9A6836] shrink-0 group-hover:-translate-x-1 transition-transform" />
            </Link>
          )}

          {showBoxCard && (
            <Link
              href="/build-box"
              className="group bg-[#FFFDF9] rounded-card p-5 border border-[#E6DDD0] hover:border-[#C88A4B] shadow-subtle hover:shadow-card transition-all flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="w-11 h-11 rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
                  <Gift className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-cairo text-sm sm:text-base font-black text-[#231710] group-hover:text-[#9A6836] transition-colors">
                    {featureFlags.boxesModuleLabel || 'صمّم بوكس السهرة'}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#5C493C] mt-0.5">
                    اختار بوكس ٤ أو ٦ خانات واملاه بمكسراتك وتسالي السهرة على ذوقك
                  </p>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 text-[#9A6836] shrink-0 group-hover:-translate-x-1 transition-transform" />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
