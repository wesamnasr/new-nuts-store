import React from 'react';
import type { Metadata } from 'next';
import { queryStorefrontDirect } from '@/lib/relational-queries';
import { sanitizePublicStoreData } from '@/lib/auth';
import { SITE_URL } from '@/lib/seo';
import {
  sortCategoriesForStorefront,
  sortProductsForStorefront,
} from '@/lib/storefront-order';
import HomePageClient from '@/components/home/HomePageClient';

export const revalidate = 21600;

export const metadata: Metadata = {
  alternates: {
    canonical: SITE_URL,
    languages: {
      'ar-EG': SITE_URL,
      ar: SITE_URL,
      'x-default': SITE_URL,
    },
  },
};

export default async function HomePage() {
  const db = await queryStorefrontDirect();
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
