import React from 'react';
import { getDbAsync } from '@/lib/db';
import { sanitizePublicStoreData } from '@/lib/auth';
import {
  sortCategoriesForStorefront,
  sortProductsForStorefront,
} from '@/lib/storefront-order';
import HomePageClient from '@/components/home/HomePageClient';

export const revalidate = 60;

export default async function HomePage() {
  const db = await getDbAsync();
  const pub = sanitizePublicStoreData(db);

  const allCategories = pub.categories || [];
  const hiddenCategoryIds = new Set(
    allCategories.filter((c) => c.showOnline === false).map((c) => c.id)
  );
  const initialCategories = sortCategoriesForStorefront(
    allCategories.filter((c) => c.showOnline !== false)
  );
  const initialProducts = sortProductsForStorefront(
    (pub.products || []).filter(
      (p) => p.showOnline !== false && !hiddenCategoryIds.has(p.categoryId)
    ),
    initialCategories
  );
  const initialPromotions = (pub.promotions || []).filter((p) => p.active);

  return (
    <HomePageClient
      initialCategories={initialCategories}
      initialProducts={initialProducts}
      initialPromotions={initialPromotions}
      initialSettings={pub.settings}
    />
  );
}
