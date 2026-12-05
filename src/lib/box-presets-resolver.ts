import type { PartitionedBoxSize, Product } from '@/types/store';

export interface BoxSlotTargetSpec {
  preferredIds: string[];
  fallbackKeywords: string[];
}

export interface PosReadyBoxDefinition {
  id: string;
  name: string;
  tierId: PartitionedBoxSize;
  slots: BoxSlotTargetSpec[];
}

const EXCLUDED_BOX_CATEGORIES = new Set([
  'cat-coffee',
  'cat-coffee-espresso',
  'cat-coffee-bar',
  'cat-mixed-boxes',
  'cat-partitioned-boxes',
  'cat-quick-cups',
]);

export function isEligibleBoxWeightProduct(product: Product): boolean {
  if (!product) return false;
  if (product.sellingMode === 'unit') return false;
  if (product.showInPos === false) return false;
  if (EXCLUDED_BOX_CATEGORIES.has(product.categoryId)) return false;
  return true;
}

/**
 * Resolves a single box slot product deterministically using stable IDs first,
 * then semantic Arabic keyword fallbacks across eligible weighable items —
 * NEVER relying on fragile `products[index]` positions.
 */
export function resolveBoxSlotProduct(
  products: Product[],
  target: BoxSlotTargetSpec,
  usedIds: Set<string>
): Product | null {
  const pool = (products || []).filter(isEligibleBoxWeightProduct);
  const fallbackPool = pool.length > 0 ? pool : products || [];
  if (fallbackPool.length === 0) return null;

  for (const id of target.preferredIds) {
    const exact = fallbackPool.find((p) => p.id === id);
    if (exact) {
      usedIds.add(exact.id);
      return exact;
    }
  }

  for (const kw of target.fallbackKeywords) {
    const unusedMatch = fallbackPool.find((p) => !usedIds.has(p.id) && p.name.includes(kw));
    if (unusedMatch) {
      usedIds.add(unusedMatch.id);
      return unusedMatch;
    }
  }

  for (const kw of target.fallbackKeywords) {
    const anyMatch = fallbackPool.find((p) => p.name.includes(kw));
    if (anyMatch) {
      usedIds.add(anyMatch.id);
      return anyMatch;
    }
  }

  const nextUnused = fallbackPool.find((p) => !usedIds.has(p.id)) || fallbackPool[0];
  usedIds.add(nextUnused.id);
  return nextUnused;
}

export const POS_READY_BOX_DEFINITIONS: PosReadyBoxDefinition[] = [
  {
    id: 'ready-roqan-4',
    name: 'بوكس الروقان الجاهز (4 خانات)',
    tierId: 'roqan_4',
    slots: [
      { preferredIds: ['prod-b2-09', 'prod-super-seed-1'], fallbackKeywords: ['لب سوبر', 'لب أبيض', 'لب'] },
      { preferredIds: ['prod-hf-36', 'prod-b2-06', 'prod-aswani-peanut-1'], fallbackKeywords: ['فول سوداني', 'فول أسواني', 'فول'] },
      { preferredIds: ['prod-b2-26', 'prod-hf-35', 'prod-hf-34'], fallbackKeywords: ['مقرمشات', 'كريك كراك', 'ذرة'] },
      { preferredIds: ['prod-b2-02', 'prod-b2-03', 'prod-cashew-1'], fallbackKeywords: ['كاجو', 'لوز', 'بندق'] },
    ],
  },
  {
    id: 'ready-sahra-4',
    name: 'بوكس السهرة والتسالي (4 خانات)',
    tierId: 'roqan_4',
    slots: [
      { preferredIds: ['prod-b2-01', 'prod-hf-s7'], fallbackKeywords: ['لب قرع', 'لب أبيض', 'لب'] },
      { preferredIds: ['prod-b2-04', 'prod-b2-15'], fallbackKeywords: ['لب بطيخ', 'لب سوري', 'لب'] },
      { preferredIds: ['prod-b2-06', 'prod-hf-36'], fallbackKeywords: ['فول أسواني', 'فول سوداني', 'فول'] },
      { preferredIds: ['prod-hf-34', 'prod-hf-35', 'prod-b2-26'], fallbackKeywords: ['ذرة', 'كريك كراك', 'مقرمشات'] },
    ],
  },
  {
    id: 'ready-family-6',
    name: 'بوكس لمة العيلة (6 خانات)',
    tierId: 'family_6',
    slots: [
      { preferredIds: ['prod-b2-09', 'prod-super-seed-1'], fallbackKeywords: ['لب سوبر', 'لب'] },
      { preferredIds: ['prod-b2-10', 'prod-b2-01'], fallbackKeywords: ['لب كوسة', 'لب قرع', 'لب'] },
      { preferredIds: ['prod-b2-06', 'prod-hf-36'], fallbackKeywords: ['فول أسواني', 'فول'] },
      { preferredIds: ['prod-b2-02', 'prod-cashew-1'], fallbackKeywords: ['كاجو'] },
      { preferredIds: ['prod-b2-07', 'prod-hf-s5', 'prod-almond-1'], fallbackKeywords: ['لوز'] },
      { preferredIds: ['prod-b2-19', 'prod-b2-20', 'prod-hf-32'], fallbackKeywords: ['شوكولا', 'شوكولاتة', 'جيلي'] },
    ],
  },
  {
    id: 'ready-vip-6',
    name: 'بوكس الملوك VIP الفاخر (6 خانات)',
    tierId: 'vip_6',
    slots: [
      { preferredIds: ['prod-b2-12', 'prod-hf-s6', 'prod-pistachio-1'], fallbackKeywords: ['فستق'] },
      { preferredIds: ['prod-b2-02', 'prod-b2-03', 'prod-cashew-1'], fallbackKeywords: ['كاجو'] },
      { preferredIds: ['prod-b2-17', 'prod-hazelnut-1'], fallbackKeywords: ['بندق'] },
      { preferredIds: ['prod-b2-07', 'prod-b2-08', 'prod-hf-s5', 'prod-almond-1'], fallbackKeywords: ['لوز'] },
      { preferredIds: ['prod-b2-16', 'prod-b2-11', 'prod-walnut-1'], fallbackKeywords: ['عين جمل', 'مكاديميا'] },
      { preferredIds: ['prod-b2-21', 'prod-b2-18', 'prod-b2-11'], fallbackKeywords: ['روشر', 'شوكولا', 'مكاديميا'] },
    ],
  },
];

export function resolveReadyBoxProducts(
  products: Product[],
  slotTargets: BoxSlotTargetSpec[]
): Product[] {
  const usedIds = new Set<string>();
  return slotTargets
    .map((target) => resolveBoxSlotProduct(products, target, usedIds))
    .filter((p): p is Product => Boolean(p));
}

export function resolveStorefrontDefaultBoxTargets(size: PartitionedBoxSize): BoxSlotTargetSpec[] {
  const map: Record<PartitionedBoxSize, string> = {
    roqan_4: 'ready-roqan-4',
    family_6: 'ready-family-6',
    vip_6: 'ready-vip-6',
  };
  const def =
    POS_READY_BOX_DEFINITIONS.find((b) => b.id === map[size]) || POS_READY_BOX_DEFINITIONS[0];
  return def.slots;
}

export function resolveCustomMixStarterProducts(availableNuts: Product[]): {
  pistachio?: Product;
  cashew?: Product;
  hazelnut?: Product;
  almond?: Product;
} {
  const used = new Set<string>();
  const pistachio =
    resolveBoxSlotProduct(
      availableNuts,
      { preferredIds: ['prod-b2-12', 'prod-hf-s6', 'prod-b2-13', 'prod-pistachio-1'], fallbackKeywords: ['فستق'] },
      used
    ) || undefined;
  const cashew =
    resolveBoxSlotProduct(
      availableNuts,
      { preferredIds: ['prod-b2-02', 'prod-b2-03', 'prod-cashew-1'], fallbackKeywords: ['كاجو'] },
      used
    ) || undefined;
  const hazelnut =
    resolveBoxSlotProduct(
      availableNuts,
      { preferredIds: ['prod-b2-17', 'prod-hazelnut-1'], fallbackKeywords: ['بندق'] },
      used
    ) || undefined;
  const almond =
    resolveBoxSlotProduct(
      availableNuts,
      { preferredIds: ['prod-b2-07', 'prod-hf-s5', 'prod-b2-08', 'prod-almond-1'], fallbackKeywords: ['لوز'] },
      used
    ) || undefined;
  return { pistachio, cashew, hazelnut, almond };
}
