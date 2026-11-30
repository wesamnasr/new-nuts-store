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

  const initialCategories = sortCategoriesForStorefront(pub.categories || []);
  const initialProducts = sortProductsForStorefront(
    (pub.products || []).filter((p) => p.showOnline !== false),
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
