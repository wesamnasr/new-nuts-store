'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { Category, Product } from '@/types/store';
import ProductCard from '@/components/ProductCard';
import { formatCategoryName } from '@/lib/defaults';
import {
  pickHomepageBestSellers,
  sortProductsForStorefront,
} from '@/lib/storefront-order';

interface CategoryShowcaseStripsProps {
  categories: Category[];
  products: Product[];
}

const FEATURED_SHOWCASE_CATEGORY_IDS = [
  'cat-luxury-nuts',
  'cat-coffee-espresso',
  'cat-honey-spices',
  'cat-choco-candy',
] as const;

/**
 * Curated department shelves for the homepage:
 * - Mobile: sleek horizontal snap-scroll strips so shoppers browse top departments
 *   without bloating page length.
 * - Desktop: crisp 4-column editorial shelves with live SKU count & direct department CTA.
 */
export default function CategoryShowcaseStrips({
  categories,
  products,
}: CategoryShowcaseStripsProps) {
  const shelves = useMemo(() => {
    const onlineProducts = (products || []).filter((p) => p.showOnline !== false);
    if (onlineProducts.length === 0) return [];

    const catById = new Map<string, Category>();
    for (const c of categories || []) {
      if (c.showOnline !== false) {
        catById.set(c.id, c);
      }
    }

    const bestSellerIds = new Set(
      pickHomepageBestSellers(onlineProducts, categories, 8).map((p) => p.id)
    );

    const result: Array<{
      id: string;
      title: string;
      totalCount: number;
      items: Product[];
    }> = [];

    for (const catId of FEATURED_SHOWCASE_CATEGORY_IDS) {
      const cat = catById.get(catId);
      if (!cat) continue;
      const catProducts = sortProductsForStorefront(
        onlineProducts.filter((p) => p.categoryId === catId),
        categories
      );
      if (catProducts.length === 0) continue;

      const inStockOnly = catProducts.filter((p) => p.inStock !== false);
      const freshInStock = inStockOnly.filter((p) => !bestSellerIds.has(p.id));
      // Avoid repeating cards already shown directly above in Best Sellers when enough variety exists
      const selected =
        freshInStock.length >= 4
          ? freshInStock.slice(0, 4)
          : inStockOnly.length >= 4
            ? inStockOnly.slice(0, 4)
            : catProducts.slice(0, 4);

      result.push({
        id: cat.id,
        title: formatCategoryName(cat.name),
        totalCount: catProducts.length,
        items: selected,
      });
    }

    return result;
  }, [categories, products]);

  if (shelves.length === 0) return null;

  return (
    <div className="space-y-6 sm:space-y-12">
      {shelves.map((shelf) => (
        <section
          key={shelf.id}
          className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E6DDD0] pb-2.5 sm:pb-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <span className="w-1 h-5 sm:h-7 rounded-full bg-gradient-to-b from-[#D4AF37] to-[#9A6836] shrink-0" />
              <h2 className="font-cairo text-base sm:text-2xl font-black text-[#231710] truncate">
                {shelf.title}
              </h2>
              <span className="font-cairo text-[11px] sm:text-xs font-extrabold text-[#9A6836] bg-[#F3ECE1] border border-[#E6DDD0] px-2 sm:px-2.5 py-0.5 rounded-full tabular-nums shrink-0">
                {shelf.totalCount} صنف
              </span>
            </div>

            <Link
              href={`/shop?cat=${shelf.id}`}
              className="min-h-[34px] sm:min-h-[40px] inline-flex items-center gap-1 sm:gap-1.5 text-xs sm:text-sm font-cairo font-extrabold text-[#9A6836] hover:text-[#231710] transition-colors shrink-0 whitespace-nowrap"
            >
              <span>عرض الكل</span>
              <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </Link>
          </div>

          <div className="flex lg:grid lg:grid-cols-4 gap-2 sm:gap-5 overflow-x-auto lg:overflow-visible snap-x snap-mandatory no-scrollbar pb-1 lg:pb-0">
            {shelf.items.map((product) => (
              <div
                key={product.id}
                className="w-[47.5%] sm:w-[32%] lg:w-auto shrink-0 snap-start flex flex-col [&>article]:flex-1"
              >
                <ProductCard product={product} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
