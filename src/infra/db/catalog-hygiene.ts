import type { DatabaseSchema } from '@/core/domain/types';
import {
  ensureMixedWeightAssortmentSeededOnce,
  ensureScaleSequentialRenumberV232Once,
} from './catalog-mixed-assortment';

/**
 * Non-destructive operational catalog & staff hygiene (`src/infra/db/catalog-hygiene.ts`):
 * 1. One-time completion of missing 1kg Honey SKUs (`prod-hf-h1-1kg` & `prod-hf-h2-1kg`)
 *    guarded by `sequences.honey1kgSeededV1` so future user edits/deletions remain 100% permanent.
 * 2. Assigns non-colliding PLU barcodes (`20xxxx` / `29xxxx`) to explicit-PLU products missing a barcode.
 * 3. Deduplicates accidental repeated word in legacy seeded admin `displayName`.
 */
export function applyOperationalCatalogAndStaffHygiene(parsed: DatabaseSchema): void {
  const settingsBag = (parsed.settings || {}) as unknown as Record<string, unknown>;
  const products = Array.isArray(parsed.products) ? parsed.products : [];

  const usedBarcodes = new Set<string>();
  let maxPlu = 0;
  for (const p of products) {
    if (p.barcode) usedBarcodes.add(String(p.barcode).trim().toLowerCase());
    if (Array.isArray(p.additionalBarcodes)) {
      for (const bc of p.additionalBarcodes) {
        if (bc) usedBarcodes.add(String(bc).trim().toLowerCase());
      }
    }
    if (typeof p.pluCode === 'number' && Number.isFinite(p.pluCode) && p.pluCode > maxPlu) {
      maxPlu = Math.trunc(p.pluCode);
    }
  }

  const allocUnitPluAndBarcode = (): { pluCode: number; barcode: string } => {
    maxPlu += 1;
    let bc = String(290000 + maxPlu);
    while (usedBarcodes.has(bc.toLowerCase())) {
      maxPlu += 1;
      bc = String(290000 + maxPlu);
    }
    usedBarcodes.add(bc.toLowerCase());
    return { pluCode: maxPlu, barcode: bc };
  };

  const sidr500Idx = products.findIndex((p) => p.id === 'prod-hf-h1');
  const citrus500Idx = products.findIndex((p) => p.id === 'prod-hf-h2');
  if (!settingsBag.honey1kgSeededV1 && (sidr500Idx !== -1 || citrus500Idx !== -1)) {
    const activeWhId = parsed.warehouses?.find((w) => w.active !== false)?.id || 'wh-pos';

    if (
      sidr500Idx !== -1 &&
      !products.some((p) => p.id === 'prod-hf-h1-1kg' || p.slug === 'hafsa-sidr-honey-1kg')
    ) {
      const base = products[sidr500Idx];
      const uCost = Math.round((base.unitCost ?? base.costPerKg ?? 384) * 2 * 100) / 100;
      const uPrice = Math.max(
        uCost + 20,
        Math.round((base.unitPrice ?? base.pricePerKg ?? 480) * 2 - 10)
      );
      const { pluCode, barcode } = allocUnitPluAndBarcode();
      products.splice(sidr500Idx + 1, 0, {
        ...structuredClone(base),
        id: 'prod-hf-h1-1kg',
        slug: 'hafsa-sidr-honey-1kg',
        name: 'عسل سدر جبلي 1 كجم',
        subtitle: 'برطمان زجاجي عائلي مختوم بملصق وشريط أمان محمصة حفصة — 1 كجم',
        description:
          'عسل سدر جبلي طبيعي 100% في البرطمان العائلي المختوم بشريط ضمان محمصة حفصة — وزن صافي 1 كجم.',
        sellingMode: 'unit',
        unitLabel: 'برطمان 1 كجم',
        unitPrice: uPrice,
        unitCost: uCost,
        pricePerKg: uPrice,
        costPerKg: uCost,
        lastPurchaseCostPerKg: uCost,
        packagingCost: 10,
        stockKg: 0,
        warehouseStocks: { [activeWhId]: 0 },
        inStock: false,
        weights: [
          {
            id: 'u-1',
            label: 'برطمان 1 كجم',
            unitsCount: 1,
            weightGrams: 1000,
            grams: 1000,
            price: uPrice,
          },
        ],
        additionalBarcodes: undefined,
        reviews: [],
        reviewsCount: 0,
        pluCode,
        barcode,
        badge: 'ملكي عائلي',
      });
    }

    const updatedCitrusIdx = products.findIndex((p) => p.id === 'prod-hf-h2');
    if (
      updatedCitrusIdx !== -1 &&
      !products.some((p) => p.id === 'prod-hf-h2-1kg' || p.slug === 'hafsa-citrus-honey-1kg')
    ) {
      const base = products[updatedCitrusIdx];
      const uCost = Math.round((base.unitCost ?? base.costPerKg ?? 99) * 2 * 100) / 100;
      const uPrice = Math.max(
        uCost + 20,
        Math.round((base.unitPrice ?? base.pricePerKg ?? 150) * 2 - 10)
      );
      const { pluCode, barcode } = allocUnitPluAndBarcode();
      products.splice(updatedCitrusIdx + 1, 0, {
        ...structuredClone(base),
        id: 'prod-hf-h2-1kg',
        slug: 'hafsa-citrus-honey-1kg',
        name: 'عسل موالح 1 كجم',
        subtitle: 'عسل موالح ذهبي صافي مختوم بشريط أمان حفصة — برطمان عائلي 1 كجم',
        description:
          'عسل زهور الموالح الذهبي الفاتح بطعمه العطري النقي في البرطمان العائلي المختوم — وزن صافي 1 كجم.',
        sellingMode: 'unit',
        unitLabel: 'برطمان 1 كجم',
        unitPrice: uPrice,
        unitCost: uCost,
        pricePerKg: uPrice,
        costPerKg: uCost,
        lastPurchaseCostPerKg: uCost,
        packagingCost: 10,
        stockKg: 0,
        warehouseStocks: { [activeWhId]: 0 },
        inStock: false,
        weights: [
          {
            id: 'u-1',
            label: 'برطمان 1 كجم',
            unitsCount: 1,
            weightGrams: 1000,
            grams: 1000,
            price: uPrice,
          },
        ],
        additionalBarcodes: undefined,
        reviews: [],
        reviewsCount: 0,
        pluCode,
        barcode,
        badge: 'عائلي 100%',
      });
    }

    if (parsed.settings) {
      (parsed.settings as unknown as Record<string, unknown>).honey1kgSeededV1 = true;
    }
  }

  ensureMixedWeightAssortmentSeededOnce(parsed);
  ensureScaleSequentialRenumberV232Once(parsed);

  for (const prod of products) {
    if (
      !prod.barcode &&
      typeof prod.pluCode === 'number' &&
      Number.isFinite(prod.pluCode) &&
      prod.pluCode > 0
    ) {
      const candidate = String(
        (prod.sellingMode === 'unit' ? 290000 : 200000) + Math.trunc(prod.pluCode)
      );
      if (!usedBarcodes.has(candidate.toLowerCase())) {
        prod.barcode = candidate;
        usedBarcodes.add(candidate.toLowerCase());
      }
    }
  }

  if (Array.isArray(parsed.staffAccounts)) {
    for (const acc of parsed.staffAccounts) {
      if (acc.displayName === 'إدارة إدارة المتجر (المدير العام)') {
        acc.displayName = 'إدارة المتجر (المدير العام)';
      }
    }
  }
}
