'use client';

import React, { useMemo } from 'react';
import { useStore } from '@/context/StoreContext';
import type {
  Category,
  Coupon,
  FlashPromotion,
  Product,
  StoreSettings,
} from '@/types/store';
import HeroSection from '@/components/home/HeroSection';
import CategoriesGridSection from '@/components/home/CategoriesGridSection';
import BestSellersSection from '@/components/home/BestSellersSection';
import CategoryShowcaseStrips from '@/components/home/CategoryShowcaseStrips';
import SpecialOffersAndBoxesSection from '@/components/home/SpecialOffersAndBoxesSection';
import StoreBranchAndVipSection from '@/components/home/StoreBranchAndVipSection';
import ZainLandingSections from '@/modules/storefront/ZainLandingSections';

interface HomePageClientProps {
  initialCategories: Category[];
  initialProducts: Product[];
  initialPromotions: FlashPromotion[];
  initialSettings?: StoreSettings;
  previewFallbackCoupons?: Coupon[];
}

export default function HomePageClient({
  initialCategories,
  initialProducts,
  initialPromotions,
  initialSettings,
  previewFallbackCoupons,
}: HomePageClientProps) {
  const { storeData } = useStore();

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
    () => rawCategories.filter((c) => c.showOnline !== false),
    [rawCategories]
  );

  const products = useMemo(
    () =>
      (storeData?.products?.length ? storeData.products : initialProducts).filter(
        (p) => p.showOnline !== false && !hiddenCategoryIds.has(p.categoryId)
      ),
    [storeData?.products, initialProducts, hiddenCategoryIds]
  );

  const activePromotions = useMemo(() => {
    const source = storeData?.promotions?.length
      ? storeData.promotions
      : initialPromotions;
    return source.filter((promo) => promo.active !== false);
  }, [storeData?.promotions, initialPromotions]);

  return (
    <div className="bg-[#FAF6F0] text-[#231710] space-y-5 sm:space-y-14 pb-28 lg:pb-24">
      <HeroSection initialSettings={initialSettings} />
      <CategoriesGridSection categories={categories} products={products} />
      <BestSellersSection products={products} categories={categories} />
      <CategoryShowcaseStrips categories={categories} products={products} />
      <SpecialOffersAndBoxesSection
        promotions={activePromotions}
        products={products}
        previewFallbackCoupons={previewFallbackCoupons}
      />
      <StoreBranchAndVipSection />
      <ZainLandingSections products={products} />
    </div>
  );
}
