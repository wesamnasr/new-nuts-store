import type { Category, Product } from '@/types/store';

/**
 * Deterministic storefront display priority so Hafsa Roastery's core identity
 * (freshly roasted nuts, coffee, roasted seeds, and natural honey) ALWAYS
 * leads before imported chocolates, mochi, protein bars, and candies —
 * regardless of database row order.
 */
const CATEGORY_ID_PRIORITY: Record<string, number> = {
  'cat-luxury-nuts': 10,
  'cat-coffee-espresso': 20,
  'cat-coffee-bar': 25,
  'cat-snacks': 30,
  'cat-honey-spices': 40,
  'cat-mixed-boxes': 50,
  'cat-quick-cups': 60,
  'cat-choco-candy': 90,
};

export function getCategoryStorefrontPriority(
  categoryId?: string | null,
  categoryName?: string | null
): number {
  if (categoryId && CATEGORY_ID_PRIORITY[categoryId] !== undefined) {
    return CATEGORY_ID_PRIORITY[categoryId];
  }
  const text = `${categoryId || ''} ${categoryName || ''}`.toLowerCase();
  if (/مكسرات|فستق|لوز|كاجو|بندق|عين جمل|nuts/.test(text)) return 10;
  if (/بن|قهوة|إسبريسو|اسبريسو|coffee|espresso/.test(text)) return 20;
  if (/لب|تسالي|مقرمش|سوداني|ذرة|حمص|snacks/.test(text)) return 30;
  if (/عسل|تمور|مجفف|زبيب|honey|dates/.test(text)) return 40;
  if (/بوكس|هدايا|box/.test(text)) return 50;
  if (/كوبايات|cups/.test(text)) return 60;
  if (/شوكولات|شيكولات|كاندي|جيلي|موتشي|مارشميلو|بروتين|choco|candy/.test(text)) return 90;
  return 70;
}

export function sortCategoriesForStorefront(categories: Category[]): Category[] {
  if (!Array.isArray(categories) || categories.length === 0) return [];
  return [...categories]
    .map((cat, index) => ({
      cat,
      index,
      priority: getCategoryStorefrontPriority(cat.id, cat.name),
    }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map((entry) => entry.cat);
}

export function getProductStorefrontPriority(
  product: Product,
  categoryNameById?: Map<string, string>
): number {
  const catName = categoryNameById?.get(product.categoryId) || '';
  const baseCatPriority = getCategoryStorefrontPriority(product.categoryId, catName);
  if (baseCatPriority !== 70) return baseCatPriority;

  const prodText = `${product.name || ''} ${product.subCategory || ''}`.toLowerCase();
  if (/فستق|لوز|كاجو|بندق|عين جمل|مكسرات/.test(prodText)) return 10;
  if (/بن |قهوة|إسبريسو|اسبريسو/.test(prodText)) return 20;
  if (/لب |سوداني|ذرة|قضامة|حمص|مقرمش|تسالي/.test(prodText)) return 30;
  if (/عسل|سدر|موالح|زبيب|تمر/.test(prodText)) return 40;
  if (/موتشي|بروتين|جيلي|مارشميلو|شيكولات|شوكولات|كاندي|ملبس/.test(prodText)) return 90;
  return 70;
}

/**
 * Sorts products for customer-facing grids (Homepage Best Sellers, Shop default view,
 * and Checkout quick-add suggestions):
 * 1. In-stock products before out-of-stock
 * 2. Core roastery products (Nuts, Coffee, Roasted Seeds, Natural Honey) BEFORE Boxes/Cups and BEFORE imported candy
 * 3. Featured items first within the same roastery group (so Nuts + Coffee + Featured Seeds + Featured Honey lead the Hero grid!)
 * 4. Category priority (Nuts -> Coffee -> Seeds -> Honey -> Boxes -> Candy)
 * 5. Original order preserved for ties
 */
export function sortProductsForStorefront(
  products: Product[],
  categories?: Category[]
): Product[] {
  if (!Array.isArray(products) || products.length === 0) return [];
  const categoryNameById = new Map<string, string>();
  if (Array.isArray(categories)) {
    for (const c of categories) {
      if (c?.id) categoryNameById.set(c.id, c.name || '');
    }
  }

  return [...products]
    .map((product, index) => {
      const tier = getProductStorefrontPriority(product, categoryNameById);
      const groupRank = tier <= 40 ? 0 : tier < 90 ? 1 : 2;
      return {
        product,
        index,
        inStockRank: product.inStock === false ? 1 : 0,
        groupRank,
        featuredRank: product.featured ? 0 : 1,
        tier,
      };
    })
    .sort(
      (a, b) =>
        a.inStockRank - b.inStockRank ||
        a.groupRank - b.groupRank ||
        a.featuredRank - b.featuredRank ||
        a.tier - b.tier ||
        a.index - b.index
    )
    .map((entry) => entry.product);
}
