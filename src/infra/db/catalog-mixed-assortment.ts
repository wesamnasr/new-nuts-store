import type { DatabaseSchema, Product } from '@/core/domain/types';
import { renumberScaleProductsByCategory } from '@/lib/scale-renumber';

function buildStandardWeightTiers(pricePerKg: number) {
  return [
    {
      id: 'w-125',
      label: 'ثمن 125 جم',
      weightGrams: 125,
      grams: 125,
      price: Math.round(pricePerKg * 0.125),
    },
    {
      id: 'w-250',
      label: 'ربع 250 جم',
      weightGrams: 250,
      grams: 250,
      price: Math.round(pricePerKg * 0.25),
    },
    {
      id: 'w-500',
      label: 'نصف 500 جم',
      weightGrams: 500,
      grams: 500,
      price: Math.round(pricePerKg * 0.5),
    },
    {
      id: 'w-1000',
      label: 'كيلو 1000 جم',
      weightGrams: 1000,
      grams: 1000,
      price: pricePerKg,
    },
  ];
}

export function buildCanonicalMixedWeightProducts(activeWhId = 'wh-pos'): Product[] {
  const nowIso = '2026-12-10T00:00:00.000Z';
  return [
    {
      id: 'prod-mix-01-luxury-nuts',
      slug: 'hafsa-luxury-mixed-nuts',
      name: 'مكسرات مشكلة',
      subtitle: 'توليفة فاخرة متوازنة من الكاجو واللوز والفستق وعين الجمل',
      categoryId: 'cat-luxury-nuts',
      subCategoryName: 'مكسرات مشكلة',
      subCategory: 'مكسرات مشكلة',
      description:
        'خلطة محمصة حفصة الفاخرة المكونة من الكاجو المحمص واللوز والفستق وعين الجمل بنسب متوازنة وتحميص يومي طازج.',
      image: '/images/products/real-2026/mix-01-luxury-mixed-nuts.webp',
      gallery: [],
      origin: 'محمصة حفصة',
      nutritionalHighlight: 'تعبئة طازجة بالوزن بدقة الميزان الإلكتروني في محمصة حفصة',
      caloriesPer100g: 575,
      proteinPer100g: '18 جم',
      sellingMode: 'weight',
      pricePerKg: 750,
      costPerKg: 660,
      lastPurchaseCostPerKg: 660,
      packagingCost: 10,
      stockKg: 10,
      warehouseStocks: { [activeWhId]: 10 },
      roastOptions: ['محمص مملح', 'بدون ملح (صحي)'],
      weights: buildStandardWeightTiers(750),
      showOnline: true,
      showInPos: true,
      inStock: true,
      featured: true,
      isSuperVipItem: true,
      rating: 5,
      reviewsCount: 0,
      reviews: [],
      pluCode: 19,
      barcode: '200019',
      lastRestockedAt: nowIso,
      badge: 'خلطة حفصة',
    },
    {
      id: 'prod-mix-02-assorted-jelly',
      slug: 'hafsa-assorted-jelly-weight',
      name: 'مشكل جيلي',
      subtitle: 'تشكيلة جيلي فواكه وكولا ودببة وحلقات مشكلة',
      categoryId: 'cat-candy-jelly',
      subCategoryName: 'كاندي وجيلي',
      subCategory: 'كاندي وجيلي',
      description:
        'تشكيلة متنوعة من أجود أصناف الجيلي المستورد بنكهات الفواكه والكولا والدببة تُعبأ طازجة بالوزن.',
      image: '/images/products/real-2026/mix-02-assorted-jelly-bulk.webp',
      gallery: [],
      origin: 'مستورد فاخر',
      nutritionalHighlight: 'تعبئة طازجة بالوزن بدقة الميزان الإلكتروني في محمصة حفصة',
      caloriesPer100g: 340,
      proteinPer100g: '5 جم',
      sellingMode: 'weight',
      pricePerKg: 275,
      costPerKg: 188,
      lastPurchaseCostPerKg: 188,
      packagingCost: 8,
      stockKg: 10,
      warehouseStocks: { [activeWhId]: 10 },
      roastOptions: ['طازج بالوزن'],
      weights: buildStandardWeightTiers(275),
      showOnline: true,
      showInPos: true,
      inStock: true,
      featured: true,
      isSuperVipItem: false,
      rating: 4.9,
      reviewsCount: 0,
      reviews: [],
      pluCode: 73,
      barcode: '200073',
      lastRestockedAt: nowIso,
      badge: 'الأكثر طلباً',
    },
    {
      id: 'prod-mix-03-assorted-marshmallow',
      slug: 'hafsa-assorted-marshmallow-weight',
      name: 'مشكل مارشميلو',
      subtitle: 'تشكيلة مارشميلو فواكه وضفائر ورولز محشوة',
      categoryId: 'cat-candy-jelly',
      subCategoryName: 'كاندي وجيلي',
      subCategory: 'كاندي وجيلي',
      description:
        'تشكيلة مارشميلو طرية وملونة بأشكال الضفائر والرولز المحشوة والمكعبات تُعبأ طازجة بالوزن.',
      image: '/images/products/real-2026/mix-03-assorted-marshmallow-bulk.webp',
      gallery: [],
      origin: 'مستورد فاخر',
      nutritionalHighlight: 'تعبئة طازجة بالوزن بدقة الميزان الإلكتروني في محمصة حفصة',
      caloriesPer100g: 325,
      proteinPer100g: '2 جم',
      sellingMode: 'weight',
      pricePerKg: 265,
      costPerKg: 215,
      lastPurchaseCostPerKg: 215,
      packagingCost: 8,
      stockKg: 10,
      warehouseStocks: { [activeWhId]: 10 },
      roastOptions: ['طازج بالوزن'],
      weights: buildStandardWeightTiers(265),
      showOnline: true,
      showInPos: true,
      inStock: true,
      featured: true,
      isSuperVipItem: false,
      rating: 4.9,
      reviewsCount: 0,
      reviews: [],
      pluCode: 74,
      barcode: '200074',
      lastRestockedAt: nowIso,
      badge: 'تشكيلة جديدة',
    },
  ];
}

/**
 * One-time non-destructive seeding of the 3 mixed weight assortments (`مكسرات مشكلة`, `مشكل جيلي`, `مشكل مارشميلو`)
 * into existing Shop Desktop SQLite databases, guarded by `settings.mixedWeightAssortmentSeededV1`.
 */
export function ensureMixedWeightAssortmentSeededOnce(parsed: DatabaseSchema): void {
  const settingsBag = (parsed.settings || {}) as unknown as Record<string, unknown>;
  const products = Array.isArray(parsed.products) ? parsed.products : [];
  if (settingsBag.mixedWeightAssortmentSeededV1) return;

  const hasLiveCatalog = products.some(
    (p) => p.categoryId === 'cat-luxury-nuts' || p.categoryId === 'cat-candy-jelly'
  );
  if (!hasLiveCatalog) return;

  const activeWhId = parsed.warehouses?.find((w) => w.active !== false)?.id || 'wh-pos';
  const usedPlus = new Set<number>();
  const usedBarcodes = new Set<string>();
  const existingNames = new Set<string>();

  for (const p of products) {
    if (typeof p.pluCode === 'number' && p.pluCode > 0) usedPlus.add(Math.trunc(p.pluCode));
    if (p.barcode) usedBarcodes.add(String(p.barcode).trim().toLowerCase());
    if (p.name) existingNames.add(p.name.trim());
  }

  for (const candidate of buildCanonicalMixedWeightProducts(activeWhId)) {
    if (
      products.some((p) => p.id === candidate.id || p.slug === candidate.slug) ||
      existingNames.has(candidate.name.trim())
    ) {
      continue;
    }

    let plu = candidate.pluCode || 111;
    while (usedPlus.has(plu)) plu += 1;
    let bc = `20${String(plu).padStart(4, '0')}`;
    while (usedBarcodes.has(bc.toLowerCase())) {
      plu += 1;
      bc = `20${String(plu).padStart(4, '0')}`;
    }
    usedPlus.add(plu);
    usedBarcodes.add(bc.toLowerCase());

    const itemToInsert: Product = {
      ...candidate,
      pluCode: plu,
      barcode: bc,
    };

    // Place right at the top of its matching category so cashiers spot it immediately
    const firstCatIdx = products.findIndex((p) => p.categoryId === candidate.categoryId);
    if (firstCatIdx !== -1) {
      products.splice(firstCatIdx, 0, itemToInsert);
    } else {
      products.push(itemToInsert);
    }
  }

  if (parsed.settings) {
    (parsed.settings as unknown as Record<string, unknown>).mixedWeightAssortmentSeededV1 = true;
  }
}

/**
 * One-time automatic category-grouped sequential renumbering (`1..N`) for existing Shop PC SQLite databases,
 * guarded by `settings.scaleSequentialRenumberV232` and the empty-catalog non-resurrection invariant (`SMK-31`).
 */
export function ensureScaleSequentialRenumberV232Once(parsed: DatabaseSchema): void {
  const settingsBag = (parsed.settings || {}) as unknown as Record<string, unknown>;
  const products = Array.isArray(parsed.products) ? parsed.products : [];
  if (settingsBag.scaleSequentialRenumberV232) return;

  const hasLiveCatalog = products.some(
    (p) => p.categoryId === 'cat-luxury-nuts' || p.categoryId === 'cat-candy-jelly'
  );
  if (!hasLiveCatalog) return;

  const { products: renumbered } = renumberScaleProductsByCategory(products);
  products.splice(0, products.length, ...renumbered);

  if (parsed.settings) {
    (parsed.settings as unknown as Record<string, unknown>).scaleSequentialRenumberV232 = true;
  }
}
