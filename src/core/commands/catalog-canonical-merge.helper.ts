/**
 * Non-Destructive Canonical Catalog & U-POS Scale PLU Merge Helper
 * (`src/core/commands/catalog-canonical-merge.helper.ts`)
 *
 * Safely brings a live production database up to the canonical 91-product / 6-category /
 * 59-PLU catalog WITHOUT touching live orders, live shifts, live treasury, live credentials,
 * or live stock balances on already-sold existing products.
 */

import type { Category, DatabaseSchema, Product } from '@/types/store';
import { createNormalizedSeedDatabase } from '@/infra/db/seed';
import { applyStockMovement, getProductEffectiveWac } from '@/lib/inventory-ledger';
import { COA_CODES } from '@/lib/accounting-coa';
import { postJournalEntry } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import { isUnitProduct } from '@/lib/pricing';
import type { CommandActor } from './pipeline';

export interface CanonicalCatalogMergeSummary {
  addedCount: number;
  updatedCount: number;
  categoriesCount: number;
  allowOutOfStockSaleEnabled: boolean;
}

export function runMergeCanonicalCatalogInTx(
  db: DatabaseSchema,
  actor: CommandActor
): CanonicalCatalogMergeSummary {
  const canonical = createNormalizedSeedDatabase();
  const nowIso = new Date().toISOString();
  const actorName = actor.displayName || actor.username || 'الإدارة';

  // 1. Merge canonical categories (update names/meta, add missing categories, keep custom ones)
  const existingCats = Array.isArray(db.categories) ? db.categories : [];
  const existingCatMap = new Map<string, Category>(existingCats.map((c) => [c.id, c]));
  const mergedCategories: Category[] = canonical.categories.map((canCat) => {
    const prev = existingCatMap.get(canCat.id);
    return prev ? { ...prev, ...canCat } : structuredClone(canCat);
  });
  const canonicalCatIds = new Set(canonical.categories.map((c) => c.id));
  for (const prev of existingCats) {
    if (!canonicalCatIds.has(prev.id)) {
      mergedCategories.push(prev);
    }
  }
  db.categories = mergedCategories;

  // 2. Non-destructive product merge: preserve live stock/batches/reviews on existing products,
  //    sync barcodes/PLUs/categories/clean names, and append any missing canonical products.
  const existingProds = Array.isArray(db.products) ? db.products : [];
  const existingById = new Map<string, Product>(existingProds.map((p) => [p.id, p]));
  const existingBySlug = new Map<string, Product>(existingProds.map((p) => [p.slug, p]));

  let addedCount = 0;
  let updatedCount = 0;
  const mergedPublicProds: Product[] = [];
  const mergedHiddenProds: Product[] = [];
  const matchedExistingIds = new Set<string>();

  for (const canProd of canonical.products) {
    const existing = existingById.get(canProd.id) || existingBySlug.get(canProd.slug);
    if (existing) {
      matchedExistingIds.add(existing.id);
      const nextProd: Product = {
        ...existing,
        name: canProd.name,
        subtitle: canProd.subtitle || existing.subtitle,
        categoryId: canProd.categoryId,
        sellingMode: canProd.sellingMode,
        unitLabel: canProd.unitLabel,
        barcode: canProd.barcode,
        additionalBarcodes: Array.isArray(canProd.additionalBarcodes)
          ? [...canProd.additionalBarcodes]
          : undefined,
        image: canProd.image || existing.image,
        showInPos: canProd.showInPos,
        showOnline: canProd.showOnline,
        allowPieceSale: canProd.allowPieceSale ?? existing.allowPieceSale,
        piecesPerKg: canProd.piecesPerKg ?? existing.piecesPerKg,
        piecePriceOverride: canProd.piecePriceOverride ?? existing.piecePriceOverride,
      };
      if (typeof canProd.pluCode === 'number' && Number.isFinite(canProd.pluCode) && canProd.pluCode > 0) {
        nextProd.pluCode = canProd.pluCode;
      } else {
        delete nextProd.pluCode;
      }
      if (nextProd.showInPos === false) mergedHiddenProds.push(nextProd);
      else mergedPublicProds.push(nextProd);
      updatedCount += 1;
      continue;
    }

    // Missing canonical product -> insert with clean opening stock movement + balanced GL
    const freshProd: Product = structuredClone(canProd);
    const openingStock =
      typeof freshProd.stockKg === 'number' && Number.isFinite(freshProd.stockKg) && freshProd.stockKg > 0
        ? Math.round(freshProd.stockKg * 1000) / 1000
        : 0;
    const wac = getProductEffectiveWac(freshProd);
    const fallbackRetail = isUnitProduct(freshProd)
      ? Number(freshProd.unitPrice || freshProd.pricePerKg || 0)
      : Number(freshProd.pricePerKg || freshProd.unitPrice || 0);
    const unitCost = wac > 0 ? wac : Math.max(0, Math.round(fallbackRetail * 0.65));

    if (openingStock > 0.0005) {
      freshProd.stockKg = 0;
      applyStockMovement(db, {
        product: freshProd,
        warehouseId: 'wh-pos',
        movementType: 'opening_balance',
        qtyDelta: openingStock,
        inboundUnitCost: unitCost,
        referenceType: 'system',
        referenceId: freshProd.id,
        actorUsername: actor.username || 'admin',
        notes: `مزامنة الكتالوج المعتمد — رصيد افتتاحي (${freshProd.name})`,
        createdAt: nowIso,
      });
      const openingValue = Math.round(openingStock * unitCost * 100) / 100;
      if (openingValue >= 0.01) {
        postJournalEntry(db, {
          referenceType: 'inventory_adjustment',
          referenceId: freshProd.id,
          description: `قيد رصيد افتتاحي عند مزامنة الكتالوج لصنف «${freshProd.name}» (${openingStock})`,
          lines: [
            { accountCode: COA_CODES.INVENTORY, debit: openingValue },
            { accountCode: COA_CODES.OWNER_EQUITY, credit: openingValue },
          ],
          postedBy: actorName,
          createdAt: nowIso,
        });
      }
    }

    if (freshProd.showInPos === false) mergedHiddenProds.push(freshProd);
    else mergedPublicProds.push(freshProd);
    addedCount += 1;
  }

  // Keep any custom products manually created on live outside canonical seed
  for (const prev of existingProds) {
    if (!matchedExistingIds.has(prev.id)) {
      if (prev.showInPos === false) mergedHiddenProds.push(prev);
      else mergedPublicProds.push(prev);
    }
  }

  db.products = [...mergedPublicProds, ...mergedHiddenProds];

  // 3. Ensure allowOutOfStockSale is enabled so cashiers are never blocked by zero-stock items
  db.settings = {
    ...db.settings,
    allowOutOfStockSale: true,
  };

  appendAuditLog(db, {
    action: 'product_update',
    actorUsername: actor.username || 'admin',
    actorDisplayName: actorName,
    actorRole: actor.role,
    targetType: 'products',
    summary: `مزامنة آمنة لكتالوج v1.4.1 وأكواد الميزان الـ ٥٩: إضافة ${addedCount} صنف وتحديث ${updatedCount} صنف مع الحفاظ الكامل على المبيعات والأرصدة الفعلية`,
    afterValue: {
      addedCount,
      updatedCount,
      totalProducts: db.products.length,
      categoriesCount: db.categories.length,
      allowOutOfStockSale: true,
    },
  });

  return {
    addedCount,
    updatedCount,
    categoriesCount: db.categories.length,
    allowOutOfStockSaleEnabled: true,
  };
}
