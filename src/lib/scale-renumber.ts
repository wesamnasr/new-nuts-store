/**
 * Category-Grouped Sequential Electronic Scale Renumbering Engine
 * (`src/lib/scale-renumber.ts`)
 *
 * Assigns clean, gap-free sequential PLU codes (`1..N`) grouped by canonical roastery
 * category order (Coffee -> Luxury Nuts -> Honey & Dried -> Seeds & Snacks -> Chocolate -> Candy & Jelly),
 * keeps System Barcode === Scale Barcode (`20XXXX` / `29XXXX`), and preserves custom EAN-13 carton codes.
 */

import type { Product } from '@/types/store';
import { isUnitProduct } from '@/lib/pricing';
import {
  formatCanonicalScaleBarcode,
  isCanonicalScalePrefixBarcode,
  isScalePieceUnitProduct,
} from '@/lib/scale-plu';

export const CANONICAL_SCALE_CATEGORY_ORDER: readonly string[] = [
  'cat-coffee-espresso',
  'cat-luxury-nuts',
  'cat-honey-spices',
  'cat-snacks',
  'cat-choco-candy',
  'cat-candy-jelly',
];

const EXCLUDED_NON_RETAIL_SCALE_IDS = new Set<string>(['prod-krm-5034']);

function isExcludedPackagingSupply(product: Product): boolean {
  if (EXCLUDED_NON_RETAIL_SCALE_IDS.has(product.id)) return true;
  const cleanName = (product.name || '').trim();
  return cleanName.includes('أكياس تغليف');
}

function getCategoryRank(categoryId?: string): number {
  if (!categoryId) return CANONICAL_SCALE_CATEGORY_ORDER.length + 1;
  const idx = CANONICAL_SCALE_CATEGORY_ORDER.indexOf(categoryId);
  return idx === -1 ? CANONICAL_SCALE_CATEGORY_ORDER.length : idx;
}

function isLegacyScaleOrShortPluBarcode(barcode?: string | null): boolean {
  const raw = String(barcode || '').trim();
  if (!raw) return true;
  if (isCanonicalScalePrefixBarcode(raw)) return true;
  // Legacy 13-digit printed scale stickers saved as barcode (e.g. 2000019010005)
  return /^(20|29)\d{11}$/.test(raw);
}

/**
 * Renumbers all scale-eligible POS products sequentially from `1..N` grouped cleanly by category.
 * - Weight products (`showInPos !== false`) get prefix `20` (`200001..20XXXX`).
 * - Scale-linked piece products (e.g. Honey jars with existing `pluCode`) get prefix `29` (`2900XX`).
 * - Internal packaging supplies (`أكياس تغليف شفافة`) are excluded from the scale (`showInPos: false`, `pluCode: undefined`).
 * - Preserves every product's stock, pricing, images, and supplier carton EAN-13 barcodes (`622...`, `899...`).
 */
export function renumberScaleProductsByCategory(products: Product[]): {
  products: Product[];
  assignedCount: number;
} {
  const list = Array.isArray(products) ? products : [];

  const eligibleEntries: Array<{
    idx: number;
    product: Product;
    catRank: number;
    pieceRank: number;
    prevPlu: number;
  }> = [];

  for (let i = 0; i < list.length; i += 1) {
    const p = list[i];
    if (!p || isExcludedPackagingSupply(p)) continue;
    const unitMode = isUnitProduct(p);
    const eligibleWeight = !unitMode && p.showInPos !== false;
    const eligiblePiece = unitMode && isScalePieceUnitProduct(p);
    if (!eligibleWeight && !eligiblePiece) continue;

    eligibleEntries.push({
      idx: i,
      product: p,
      catRank: getCategoryRank(p.categoryId),
      // Keep scale-linked piece items (Honey jars prefix 29) grouped consecutively before weight items inside cat-honey-spices
      pieceRank: unitMode ? 0 : 1,
      prevPlu:
        typeof p.pluCode === 'number' && Number.isFinite(p.pluCode) && p.pluCode > 0
          ? Math.trunc(p.pluCode)
          : 999999,
    });
  }

  // Deterministic category-grouped order; within each category keep scale piece items grouped and preserve familiar PLU order
  eligibleEntries.sort((a, b) => {
    if (a.catRank !== b.catRank) return a.catRank - b.catRank;
    if (a.pieceRank !== b.pieceRank) return a.pieceRank - b.pieceRank;
    if (a.prevPlu !== b.prevPlu) return a.prevPlu - b.prevPlu;
    return a.idx - b.idx;
  });

  const newPluByIdx = new Map<number, number>();
  eligibleEntries.forEach((entry, seqIdx) => {
    newPluByIdx.set(entry.idx, seqIdx + 1);
  });

  const nextProducts = list.map((orig, idx) => {
    if (!orig) return orig;
    if (isExcludedPackagingSupply(orig)) {
      const cleanedExtras = (orig.additionalBarcodes || []).filter(
        (bc) => !isCanonicalScalePrefixBarcode(bc)
      );
      return {
        ...orig,
        showInPos: false,
        pluCode: undefined,
        ...(orig.additionalBarcodes ? { additionalBarcodes: cleanedExtras } : {}),
      };
    }

    const assignedPlu = newPluByIdx.get(idx);
    if (!assignedPlu) return orig;

    const unitMode = isUnitProduct(orig);
    const canonicalScaleCode = formatCanonicalScaleBarcode(assignedPlu, unitMode);
    const curPrimary = (orig.barcode || '').trim();
    const cleanedExtras = (orig.additionalBarcodes || []).filter(
      (bc) => bc && bc.trim() !== '' && !isCanonicalScalePrefixBarcode(bc)
    );

    let nextPrimary = curPrimary;
    const nextExtras = [...cleanedExtras];

    if (!curPrimary || isLegacyScaleOrShortPluBarcode(curPrimary)) {
      nextPrimary = canonicalScaleCode;
    } else if (!nextExtras.includes(canonicalScaleCode)) {
      nextExtras.push(canonicalScaleCode);
    }

    return {
      ...orig,
      pluCode: assignedPlu,
      barcode: nextPrimary,
      ...(nextExtras.length > 0 ? { additionalBarcodes: nextExtras } : { additionalBarcodes: undefined }),
    };
  });

  return {
    products: nextProducts,
    assignedCount: eligibleEntries.length,
  };
}
