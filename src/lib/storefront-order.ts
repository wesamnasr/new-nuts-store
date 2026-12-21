import type { Category, Product } from '@/types/store';

/**
 * Deterministic storefront display priority matching Hafsa Roastery's core identity:
 * 1. Luxury Nuts -> 2. Fresh Coffee -> 3. Roasted Seeds & Snacks ->
 * 4. Natural Honey & Dates -> 5. Fine Chocolate & Hospitality -> 6. Candy & Jelly ->
 * 7. Gift Boxes -> 8. Quick Cups.
 */
const CATEGORY_ID_PRIORITY: Record<string, number> = {
  'cat-luxury-nuts': 10,
  'cat-coffee-espresso': 20,
  'cat-coffee-bar': 25,
  'cat-snacks': 30,
  'cat-honey-spices': 40,
  'cat-choco-candy': 50,
  'cat-candy-jelly': 60,
  'cat-mixed-boxes': 70,
  'cat-quick-cups': 80,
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
  if (/شوكولات|شيكولات|موتشي|بروتين|معمول|ملبس|ضيافة|choco/.test(text)) return 50;
  if (/كاندي|جيلي|مارشميلو|مصاص|candy|jelly/.test(text)) return 60;
  if (/بوكس|هدايا|box/.test(text)) return 70;
  if (/كوبايات|cups/.test(text)) return 80;
  return 75;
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
  if (baseCatPriority !== 75) return baseCatPriority;

  const prodText = `${product.name || ''} ${product.subCategory || ''}`.toLowerCase();
  if (/فستق|لوز|كاجو|بندق|عين جمل|مكاديميا|مكسرات/.test(prodText)) return 10;
  if (/بن |قهوة|إسبريسو|اسبريسو/.test(prodText)) return 20;
  if (/لب |سوداني|ذرة|قضامة|حمص|مقرمش|تسالي/.test(prodText)) return 30;
  if (/عسل|سدر|موالح|زبيب|تمر/.test(prodText)) return 40;
  if (/شيكولات|شوكولات|موتشي|بروتين|معمول|ملبس/.test(prodText)) return 50;
  if (/كاندي|جيلي|مارشميلو|مصاص|بينجو/.test(prodText)) return 60;
  return 75;
}

function getEffectiveDisplayPrice(product: Product): number {
  if (typeof product.unitPrice === 'number' && product.unitPrice > 0) {
    return product.unitPrice;
  }
  if (typeof product.pricePerKg === 'number' && product.pricePerKg > 0) {
    return product.pricePerKg;
  }
  if (Array.isArray(product.weights) && product.weights.length > 0) {
    return Math.max(...product.weights.map((w) => Number(w.price) || 0));
  }
  return 0;
}

function isBulkWeightProduct(product: Product): boolean {
  return !(typeof product.unitPrice === 'number' && product.unitPrice > 0);
}

/**
 * Commercial intra-category merchandising order so flagship classics lead
 * and product families (Fancy chocolate, gift boxes, mochi, protein bars,
 * bulk jelly vs single pieces) stay neatly grouped instead of scattered.
 */
function getWithinCategoryMerchandizingRank(
  product: Product,
  categoryPriority: number
): number {
  const name = `${product.name || ''} ${product.subCategory || ''}`.trim();
  const price = getEffectiveDisplayPrice(product);
  const isBulk = isBulkWeightProduct(product);

  // 1. Luxury Nuts: Mixed Nuts -> Classic Pistachio/Almond/Hazelnut -> Cashew -> Walnut -> Macadamia -> Flavored
  if (categoryPriority === 10) {
    if (/مكسرات مشكلة/.test(name)) return 10;
    if (/فستق/.test(name) && !/ليمون|مدخن|ملح/.test(name)) return 15;
    if (/لوز/.test(name) && !/ليمون|مدخن/.test(name)) return 20;
    if (/بندق/.test(name)) return 25;
    if (/كاجو/.test(name) && !/ليمون/.test(name)) return 30;
    if (/كاجو/.test(name)) return 32;
    if (/عين جمل/.test(name)) return 35;
    if (/مكاديميا|ماكاديميا|بيكان/.test(name)) return 40;
    if (/فستق/.test(name)) return 50;
    if (/لوز/.test(name)) return 55;
    return 65;
  }

  // 2. Coffee & Espresso: Classic -> Special Blend (Makhsoos) -> Special -> Double -> Tea/Other
  if (categoryPriority === 20 || categoryPriority === 25) {
    if (/كلاسيك/.test(name)) return /سادة/.test(name) ? 10 : 12;
    if (/مخصوص/.test(name)) return /سادة/.test(name) ? 20 : 22;
    if (/اسبشيال|اسبيشيال|سبيشيال/.test(name)) return /سادة/.test(name) ? 30 : 32;
    if (/دوبل|حفصة/.test(name)) return 40;
    if (/بن|قهوة|إسبريسو|اسبريسو/.test(name)) return 50;
    return 75;
  }

  // 3. Roasted Seeds & Snacks: Super -> Syrian -> Khashab -> Pumpkin -> Watermelon -> Peanuts -> Chickpeas -> Crunch
  if (categoryPriority === 30) {
    if (/لب سوبر/.test(name) && !/مدخن/.test(name)) return 10;
    if (/لب سوري/.test(name) && !/مدخن|مقرمش/.test(name)) return 15;
    if (/لب خشب/.test(name)) return 20;
    if (/لب سوبر/.test(name)) return 22;
    if (/لب كوسة/.test(name)) return 25;
    if (/لب قرع بقشره/.test(name)) return 27;
    if (/لب قرع مقشر/.test(name)) return 29;
    if (/لب قرع/.test(name)) return 31;
    if (/لب بطيخ/.test(name)) return 33;
    if (/لب سوري/.test(name)) return 35;
    if (/سوداني فلسطيني/.test(name)) return 40;
    if (/فول أسواني|فول اسواني/.test(name)) return 45;
    if (/حمص/.test(name)) return 50;
    if (/مقرمشات مشكلة/.test(name)) return 55;
    if (/كريك كراك|ذرة/.test(name)) return 60;
    return isBulk ? 65 : 75;
  }

  // 4. Natural Honey & Dried Fruits: Sidr -> Black Seed -> Citrus -> Clover -> Dates/Raisins
  if (categoryPriority === 40) {
    if (/سدر/.test(name)) return /500/.test(name) ? 10 : 12;
    if (/حبة بركة/.test(name)) return /1 كجم|كيلو/.test(name) ? 20 : 22;
    if (/موالح/.test(name)) return /500/.test(name) ? 30 : 32;
    if (/برسيم/.test(name)) return /1 كجم|كيلو/.test(name) ? 40 : 42;
    if (/عسل/.test(name)) return 50;
    return 65;
  }

  // 5. Fine Chocolate & Hospitality:
  //    Fancy bulk -> Gift boxes/trays -> Other bulk choco -> Mochi -> Maamoul/Dragee -> Protein bars -> Mid bars -> Small snacks
  if (categoryPriority === 50) {
    if (/روشر/.test(name)) return 10;
    if (/فانسي دارك/.test(name)) return 12;
    if (/فانسي مشكل/.test(name)) return 14;
    if (/فانسي نستلة/.test(name)) return 16;
    if (/فانسي/.test(name)) return 18;
    if (/علبة شوكولاتة|طبق شوكولاتة/.test(name)) return 25;
    if (/إيليت|ايليت|رولانا|حجر ملون/.test(name)) return 32;
    if (/موتشي/.test(name)) return 40;
    if (/معمول تمر|ملبس|سوداني بالشوكولاتة|شوكوبون/.test(name)) return 50;
    if (/بروتين بار/.test(name)) return 60;
    if (price >= 25) return 70;
    return 80;
  }

  // 6. Candy & Jelly:
  //    Bulk mixes -> Bulk imported jelly -> Large boxes/packs (>= 40 EGP) -> Small single pieces
  if (categoryPriority === 60) {
    if (/مشكل جيلي/.test(name)) return 10;
    if (/مشكل مارشميلو/.test(name)) return 12;
    if (/جيلي فواكه 4d|جيلي 4d/i.test(name)) return 15;
    if (isBulk && /جيلي/.test(name)) return 20;
    if (isBulk) return 28;
    if (price >= 40) return 40;
    return 60;
  }

  return 50;
}

/**
 * Sorts products cleanly for `/shop` and per-category listings:
 * 1. Department order (Nuts -> Coffee -> Seeds -> Honey -> Fine Chocolate -> Candy)
 * 2. In-stock products first WITHIN each department (never interleaves departments!)
 * 3. Commercial family/flagship rank within each department
 * 4. Higher-value items before small impulse pieces within the exact same sub-tier
 * 5. Featured flag & original order for ties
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
      const catPriority = getProductStorefrontPriority(product, categoryNameById);
      const withinRank = getWithinCategoryMerchandizingRank(product, catPriority);
      return {
        product,
        index,
        catPriority,
        inStockRank: product.inStock === false ? 1 : 0,
        withinRank,
        price: getEffectiveDisplayPrice(product),
        featuredRank: product.featured ? 0 : 1,
      };
    })
    .sort(
      (a, b) =>
        a.catPriority - b.catPriority ||
        a.inStockRank - b.inStockRank ||
        a.withinRank - b.withinRank ||
        b.price - a.price ||
        a.featuredRank - b.featuredRank ||
        a.index - b.index
    )
    .map((entry) => entry.product);
}

/**
 * Curates a balanced 8-card flagship showcase for the Homepage "الأكثر مبيعاً" grid
 * so shoppers immediately see Hafsa's full identity (Luxury Nuts, Coffee, Branded Honey,
 * Classic Roasted Seeds, and Fine Chocolate) without one category dominating the top fold.
 */
export function pickHomepageBestSellers(
  products: Product[],
  categories?: Category[],
  limit = 8
): Product[] {
  const sorted = sortProductsForStorefront(products, categories);
  const inStock = sorted.filter((p) => p.inStock !== false);
  const pool = inStock.length >= limit ? inStock : sorted;

  const quotas: Array<{ catId: string; count: number }> = [
    { catId: 'cat-luxury-nuts', count: 3 },
    { catId: 'cat-coffee-espresso', count: 1 },
    { catId: 'cat-honey-spices', count: 1 },
    { catId: 'cat-snacks', count: 1 },
    { catId: 'cat-choco-candy', count: 2 },
  ];

  const picked: Product[] = [];
  const pickedIds = new Set<string>();

  for (const { catId, count } of quotas) {
    const matches = pool.filter((p) => p.categoryId === catId && !pickedIds.has(p.id));
    for (const item of matches.slice(0, count)) {
      picked.push(item);
      pickedIds.add(item.id);
    }
  }

  for (const item of pool) {
    if (picked.length >= limit) break;
    if (!pickedIds.has(item.id)) {
      picked.push(item);
      pickedIds.add(item.id);
    }
  }

  return picked.slice(0, limit);
}
