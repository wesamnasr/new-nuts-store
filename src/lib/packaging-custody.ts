import type { CartItem, PosPackagingCounterEntry, PosShift, Product } from '@/types/store';

export type PackagingCategoryKey =
  | 'turkish_cup'
  | 'espresso_cold_cup'
  | 'snacks_cup'
  | 'gift_box';

export interface PackagingCategorySpec {
  key: PackagingCategoryKey;
  label: string;
  shortLabel: string;
  defaultUnitValueEgp: number;
}

export const PACKAGING_CATEGORY_SPECS: PackagingCategorySpec[] = [
  {
    key: 'turkish_cup',
    label: 'أكواب قهوة تركي وفرنساوي',
    shortLabel: 'أكواب تركي',
    defaultUnitValueEgp: 25,
  },
  {
    key: 'espresso_cold_cup',
    label: 'أكواب إسبريسو ومشروبات باردة',
    shortLabel: 'إسبريسو وبارد',
    defaultUnitValueEgp: 40,
  },
  {
    key: 'snacks_cup',
    label: 'كوبايات تسالي وكاندي',
    shortLabel: 'كوبايات تسالي',
    defaultUnitValueEgp: 35,
  },
  {
    key: 'gift_box',
    label: 'علب وبوكسات هدايا مقسمة',
    shortLabel: 'علب وبوكسات',
    defaultUnitValueEgp: 25,
  },
];

/**
 * Classifies a single CartItem into its matching packaging custody bucket (or null if loose bag by weight).
 */
export function classifyCartItemPackaging(
  item: CartItem,
  product?: Product | null
): PackagingCategoryKey | null {
  const qty = Number(item.quantity) || 0;
  if (qty <= 0) return null;

  if (item.isPartitionedBox || item.isCustomMix) {
    return 'gift_box';
  }

  // Ground/whole coffee blends sold by weight in bags are NOT drink cups
  if (item.isCoffeeBlend) {
    return null;
  }

  const name = `${item.productName || ''} ${item.weightLabel || ''} ${product?.unitLabel || ''}`.toLowerCase();

  // Exclude retail candy, bonbons, chocolates, and sealed retail bags from cup custody
  const isSealedCandyOrRetailBag =
    name.includes('بونبون') ||
    name.includes('شوكولات') ||
    name.includes('شوكولا') ||
    name.includes('كيس') ||
    name.includes('باكت') ||
    name.includes('كبسول') ||
    name.includes('توليفة') ||
    name.includes('(بالوزن)');

  if (
    name.includes('بوكس') ||
    name.includes('صندوق') ||
    name.includes('هدية') ||
    (name.includes('علبة') && !isSealedCandyOrRetailBag)
  ) {
    return 'gift_box';
  }

  if (isSealedCandyOrRetailBag) {
    return null;
  }

  const hasExplicitCupWord =
    name.includes('كوب') ||
    name.includes('كوباية') ||
    name.includes('كأس') ||
    name.includes('فنجان');

  if (
    name.includes('إسبريسو') ||
    name.includes('اسبريسو') ||
    name.includes('لاتيه') ||
    name.includes('كابتشينو') ||
    name.includes('آيس') ||
    name.includes('ايس') ||
    name.includes('موكا') ||
    name.includes('ميكاتو') ||
    name.includes('امريكانو') ||
    name.includes('أمريكانو') ||
    name.includes('بارد') ||
    name.includes('فرابيه')
  ) {
    return 'espresso_cold_cup';
  }

  if (
    hasExplicitCupWord ||
    name.includes('كاندي') ||
    name.includes('مارشميلو') ||
    name.includes('تسالي')
  ) {
    if (
      name.includes('قهوة') ||
      name.includes('تركي') ||
      name.includes('فرنساوي') ||
      name.includes('بندق') ||
      name.includes('شاي') ||
      name.includes('نسكافيه') ||
      name.includes('سحلب')
    ) {
      return 'turkish_cup';
    }
    return 'snacks_cup';
  }

  if (
    product?.sellingMode === 'unit' &&
    (product.categoryId === 'cat-coffee-bar' ||
      product.categoryId === 'cat-quick-cups' ||
      (product.unitLabel && /كوب|كوباية|فنجان/.test(product.unitLabel)))
  ) {
    return 'turkish_cup';
  }

  return null;
}

/**
 * Builds the initial categorized packagingCounts dictionary for a newly opened shift.
 */
export function buildInitialPackagingCounts(
  openingByKey?: Partial<Record<PackagingCategoryKey, number>>,
  fallbackTotalCups = 0
): Record<string, PosPackagingCounterEntry> {
  const result: Record<string, PosPackagingCounterEntry> = {};
  const hasExplicit =
    openingByKey &&
    Object.values(openingByKey).some((v) => typeof v === 'number' && v > 0);

  for (const spec of PACKAGING_CATEGORY_SPECS) {
    const rawOpening = hasExplicit
      ? Math.max(0, Math.round(Number(openingByKey?.[spec.key]) || 0))
      : spec.key === 'turkish_cup'
        ? Math.max(0, Math.round(Number(fallbackTotalCups) || 0))
        : 0;
    result[spec.key] = {
      key: spec.key,
      label: spec.label,
      opening: rawOpening,
      sold: 0,
      expected: rawOpening,
      unitValueEgp: spec.defaultUnitValueEgp,
    };
  }
  return result;
}

/**
 * Applies (+1 for sale, -1 for cancel/return) packaging count deltas for an order's items onto a shift.
 */
export function applyOrderPackagingDeltaToShift(
  shift: PosShift,
  items: CartItem[],
  products: Product[],
  direction: 1 | -1
): number {
  if (!shift.packagingCounts) {
    shift.packagingCounts = buildInitialPackagingCounts(undefined, shift.cupsOpeningCount || 0);
  }
  let totalCupsDelta = 0;
  for (const item of items || []) {
    const qty = Math.max(0, Math.round(Number(item.quantity) || 1));
    if (qty <= 0) continue;
    const prod = products.find((p) => p.id === item.productId);
    const bucket = classifyCartItemPackaging(item, prod);
    if (!bucket) continue;

    const spec = PACKAGING_CATEGORY_SPECS.find((s) => s.key === bucket);
    if (!shift.packagingCounts[bucket] && spec) {
      shift.packagingCounts[bucket] = {
        key: spec.key,
        label: spec.label,
        opening: 0,
        sold: 0,
        expected: 0,
        unitValueEgp: spec.defaultUnitValueEgp,
      };
    }
    const entry = shift.packagingCounts[bucket];
    if (entry) {
      entry.sold = Math.max(0, (entry.sold || 0) + direction * qty);
      entry.expected = Math.max(0, (entry.opening || 0) - entry.sold);
      if (bucket !== 'gift_box') {
        totalCupsDelta += direction * qty;
      }
    }
  }
  return totalCupsDelta;
}

/**
 * Reconciles physical closing packaging counts at shift close and calculates total EGP variance.
 * Negative diff = shortage (missing cups/boxes), Positive diff = surplus.
 */
export function reconcileShiftPackagingOnClose(
  shift: PosShift,
  actualByKey?: Partial<Record<PackagingCategoryKey, number>>
): { totalDiffUnits: number; totalVarianceValueEgp: number } {
  if (!shift.packagingCounts) {
    return { totalDiffUnits: 0, totalVarianceValueEgp: 0 };
  }
  let totalDiffUnits = 0;
  let totalVarianceValueEgp = 0;

  for (const spec of PACKAGING_CATEGORY_SPECS) {
    const entry = shift.packagingCounts[spec.key];
    if (!entry) continue;
    entry.expected = Math.max(0, (entry.opening || 0) - (entry.sold || 0));
    const supplied = actualByKey?.[spec.key];
    if (typeof supplied === 'number' && Number.isFinite(supplied) && supplied >= 0) {
      entry.actual = Math.round(supplied);
      entry.diff = entry.actual - entry.expected;
      totalDiffUnits += entry.diff;
      totalVarianceValueEgp += entry.diff * (entry.unitValueEgp || spec.defaultUnitValueEgp);
    }
  }

  shift.packagingVarianceValueEgp = Math.round(totalVarianceValueEgp * 100) / 100;
  return {
    totalDiffUnits,
    totalVarianceValueEgp: shift.packagingVarianceValueEgp,
  };
}
