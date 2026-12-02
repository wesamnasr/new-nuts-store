'use client';

import React, { useMemo } from 'react';
import { useStore } from '@/context/StoreContext';
import type {
  Category,
  FlashPromotion,
  Product,
  StoreSettings,
} from '@/types/store';
import HeroSection from '@/components/home/HeroSection';
import CategoriesGridSection from '@/components/home/CategoriesGridSection';
import BestSellersSection from '@/components/home/BestSellersSection';
import SpecialOffersAndBoxesSection from '@/components/home/SpecialOffersAndBoxesSection';
import StoreBranchAndVipSection from '@/components/home/StoreBranchAndVipSection';
import ZainLandingSections from '@/modules/storefront/ZainLandingSections';

interface HomePageClientProps {
  initialCategories: Category[];
  initialProducts: Product[];
  initialPromotions: FlashPromotion[];
  initialSettings?: StoreSettings;
}

export default function HomePageClient({
  initialCategories,
  initialProducts,
  initialPromotions,
  initialSettings,
}: HomePageClientProps) {
  const { storeData } = useStore();

  const categories = storeData?.categories?.length
    ? storeData.categories
    : initialCategories;

  const products = useMemo(
    () =>
      (storeData?.products?.length ? storeData.products : initialProducts).filter(
        (p) => p.showOnline !== false
      ),
    [storeData?.products, initialProducts]
  );

  const activePromotions = useMemo(() => {
    const source = storeData?.promotions?.length
      ? storeData.promotions
      : initialPromotions;
    return source.filter((promo) => promo.active !== false);
  }, [storeData?.promotions, initialPromotions]);

  return (
    <div className="bg-[#FAF6F0] text-[#231710] space-y-10 sm:space-y-14 pb-36 lg:pb-12">
      <HeroSection initialSettings={initialSettings} />
      <CategoriesGridSection categories={categories} products={products} />
      <BestSellersSection products={products} categories={categories} />
      <SpecialOffersAndBoxesSection
        promotions={activePromotions}
        products={products}
      />
      <StoreBranchAndVipSection />
      <ZainLandingSections products={products} />
    </div>
  );
}
