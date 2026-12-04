import React from 'react';
import type { Metadata } from 'next';
import { getDbAsync } from '@/lib/db';
import { sanitizePublicStoreData } from '@/lib/auth';
import {
  sortCategoriesForStorefront,
  sortProductsForStorefront,
} from '@/lib/storefront-order';
import ShopCatalogClient from '@/features/storefront/ShopCatalogClient';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'المتجر وجميع الأصناف | محمصة حفصة للبن والمكسرات',
  description:
    'تصفح جميع أصناف محمصة حفصة الطازجة: مكسرات محمصة يومياً، بن تركي ومحوج، تسالي ولب، عسل نحل طبيعي، وبوكسات السهرة بأوزان مرنة وتوصيل سريع.',
};

export default async function ShopPage() {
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

  return (
    <ShopCatalogClient
      initialCategories={initialCategories}
      initialProducts={initialProducts}
      initialSettings={pub.settings}
    />
  );
}
