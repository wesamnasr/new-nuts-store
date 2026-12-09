/**
 * Catalog Product Stock & Opening Balance Sync Helper (`src/core/commands/stock-catalog-sync.helper.ts`)
 * Invoked exclusively by `executeStockOps` & `PUT /api/store`. Closes Pre-Launch Gap #5.
 */

import type { DatabaseSchema, InventoryAdjustment, Product } from '@/types/store';
import { applyStockMovement, getProductEffectiveWac, nextDocumentSequence } from '@/lib/inventory-ledger';
import { isUnitProduct } from '@/lib/pricing';
import { COA_CODES } from '@/lib/accounting-coa';
import { postInventoryAdjustmentJournal, postJournalEntry } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import {
  getAllProductBarcodes,
  isBarcodeDirectMatch,
  productHasBarcode,
  sanitizeProductBarcodes,
} from '@/lib/product-barcodes';
import { lookupIdempotencyKey, registerIdempotencyKey } from '@/lib/pg-targeted-tx';
import { autoAssignScalePlusAndBarcodes } from '@/lib/scale-plu';
import { CommandActor, CommandError, asAdminRole, assertAccountingPeriodOpen } from './pipeline';
import { hasProductCatalogChanged } from './desktop-sync-catalog.helper';

function assertNoNewBarcodeCollisions(
  incomingProds: Product[],
  prevStockMap: Map<string, Product>
): void {
  const seen: Array<{ code: string; prod: Product; changed: boolean }> = [];
  for (const prod of incomingProds) {
    const prev = prevStockMap.get(prod.id);
    const nextCodes = getAllProductBarcodes(prod);
    const prevCodes = prev ? getAllProductBarcodes(prev) : [];
    for (const code of nextCodes) {
      const codeWasPresentBefore = prevCodes.some((pc) => isBarcodeDirectMatch(pc, code));
      const changed = !prev || !codeWasPresentBefore;
      const existing = seen.find(
        (entry) => entry.prod.id !== prod.id && isBarcodeDirectMatch(entry.code, code)
      );
      if (existing && (changed || existing.changed)) {
        throw new CommandError(
          `تعارض باركود مكرر (${code}): مسجل بالفعل للصنف «${existing.prod.name}» ولا يمكن ربطه بنفس الوقت بالصنف «${prod.name}»`,
          409
        );
      }
      seen.push({ code, prod, changed });
    }
  }
}

export function syncCatalogProductsStockInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  rawIncomingProds: Product[]
): void {
  const incomingProds = autoAssignScalePlusAndBarcodes(
    (rawIncomingProds || []).map((p) => sanitizeProductBarcodes(p))
  );
  const prevStockMap = new Map((db.products || []).map((p) => [p.id, p]));
  assertNoNewBarcodeCollisions(incomingProds, prevStockMap);
  const hasAnyStockMutation = incomingProds.some((nextP) => {
    const prevP = prevStockMap.get(nextP.id);
    const nextStock =
      typeof nextP.stockKg === 'number' && Number.isFinite(nextP.stockKg) ? nextP.stockKg : 0;
    if (!prevP) return nextStock > 0.0005;
    const prevStock = typeof prevP.stockKg === 'number' ? prevP.stockKg : 0;
    return Math.abs(nextStock - prevStock) > 0.0005;
  });

  const nowIso = new Date().toISOString();
  if (hasAnyStockMutation) {
    assertAccountingPeriodOpen(nowIso, db.settings, 'تعديل أرصدة المخزون بالكتالوج');
  }

  if (!Array.isArray(db.inventoryAdjustments)) db.inventoryAdjustments = [];
  const adjustedBy = actor.displayName || actor.username || 'إدارة المتجر';
  const priceChanges: Array<{ id: string; name: string; from?: number; to?: number }> = [];

  for (const nextP of incomingProds) {
    const prevP = prevStockMap.get(nextP.id);
    const nextStock =
      typeof nextP.stockKg === 'number' && Number.isFinite(nextP.stockKg) ? nextP.stockKg : 0;
    const wac = getProductEffectiveWac(nextP);
    const fallbackRetail = isUnitProduct(nextP)
      ? Number(nextP.unitPrice || nextP.pricePerKg || 0)
      : Number(nextP.pricePerKg || nextP.unitPrice || 0);
    const unitCost =
      wac > 0 ? wac : Math.max(1, Math.round((fallbackRetail || 200) * 0.65));

    if (!prevP) {
      nextP.updatedAt = nowIso;
      if (nextStock > 0.0005) {
        const cleanOpening = Math.round(nextStock * 1000) / 1000;
        nextP.stockKg = 0;
        applyStockMovement(db, {
          product: nextP,
          warehouseId: 'wh-pos',
          movementType: 'opening_balance',
          qtyDelta: cleanOpening,
          inboundUnitCost: unitCost,
          referenceType: 'system',
          referenceId: nextP.id,
          actorUsername: actor.username || 'admin',
          notes: `رصيد افتتاحي لصنف جديد بالكتالوج (${nextP.name})`,
          createdAt: nowIso,
        });
        const openingValue = Math.round(cleanOpening * unitCost * 100) / 100;
        if (openingValue >= 0.01) {
          postJournalEntry(db, {
            referenceType: 'inventory_adjustment',
            referenceId: nextP.id,
            description: `قيد رصيد مخزون افتتاحي لصنف جديد «${nextP.name}» (${cleanOpening})`,
            lines: [
              { accountCode: COA_CODES.INVENTORY, debit: openingValue },
              { accountCode: COA_CODES.OWNER_EQUITY, credit: openingValue },
            ],
            postedBy: adjustedBy,
            createdAt: nowIso,
          });
        }
      }
      continue;
    }

    if (
      Number(prevP.pricePerKg || 0) !== Number(nextP.pricePerKg || 0) ||
      Number(prevP.unitPrice || 0) !== Number(nextP.unitPrice || 0)
    ) {
      priceChanges.push({
        id: nextP.id,
        name: nextP.name,
        from: prevP.unitPrice || prevP.pricePerKg,
        to: nextP.unitPrice || nextP.pricePerKg,
      });
    }

    const prevStock = typeof prevP.stockKg === 'number' ? prevP.stockKg : 0;
    const diff = Math.round((nextStock - prevStock) * 1000) / 1000;
    if (Math.abs(diff) > 0.0005) {
      const adjNumber = nextDocumentSequence(db, 'inventory_adjustment', 'ADJ');
      nextP.stockKg = prevStock;
      applyStockMovement(db, {
        product: nextP,
        warehouseId: 'wh-pos',
        movementType: 'stock_adjustment',
        qtyDelta: diff,
        referenceType: 'adjustment',
        referenceId: adjNumber,
        actorUsername: actor.username || 'admin',
        notes: `تعديل مباشر لرصيد المخزون من لوحة المنتجات (${prevStock} ← ${nextStock})`,
        createdAt: nowIso,
      });

      const costImpact = Math.round(diff * unitCost * 100) / 100;
      const adj: InventoryAdjustment = {
        id: `adj-cat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        adjustmentNumber: adjNumber,
        productId: nextP.id,
        productName: nextP.name,
        previousStockKg: prevStock,
        newStockKg: Math.round((prevStock + diff) * 1000) / 1000,
        differenceKg: diff,
        unitCostPerKg: unitCost,
        totalCostImpact: costImpact,
        reason: 'correction',
        reasonLabel: 'تصحيح خطأ إدخال رصيد سابق',
        notes: 'تعديل رصيد المخزون من شاشة الكتالوج',
        adjustedBy,
        adjustedByRole: asAdminRole(actor.role),
        createdAt: nowIso,
      };
      db.inventoryAdjustments.unshift(adj);
      postInventoryAdjustmentJournal(db, adj, adjustedBy);
      appendAuditLog(db, {
        action: 'inventory_adjustment',
        actorUsername: actor.username || 'admin',
        actorDisplayName: adjustedBy,
        actorRole: actor.role,
        targetType: 'product',
        targetId: nextP.id,
        summary: `${diff > 0 ? 'زيادة مخزون يدوياً' : 'خصم مخزون يدوياً'} لصنف «${nextP.name}» (${prevStock} ← ${adj.newStockKg} | الفرق: ${diff > 0 ? `+${diff}` : diff} | الأثر: ${costImpact} ج.م)`,
        beforeValue: { stockKg: prevStock },
        afterValue: { stockKg: adj.newStockKg, differenceKg: diff, totalCostImpact: costImpact },
      });
    }

    if (hasProductCatalogChanged(prevP, nextP)) {
      nextP.updatedAt = nowIso;
    } else if (prevP.updatedAt && !nextP.updatedAt) {
      nextP.updatedAt = prevP.updatedAt;
    }
  }

  db.products = incomingProds;
  if (priceChanges.length > 0) {
    appendAuditLog(db, {
      action: 'price_change',
      actorUsername: actor.username || 'admin',
      actorDisplayName: adjustedBy,
      actorRole: actor.role,
      targetType: 'products',
      targetId: priceChanges[0].id,
      summary: `تعديل أسعار البيع لعدد (${priceChanges.length}) صنف — منها «${priceChanges[0].name}» (${priceChanges[0].from} ← ${priceChanges[0].to} ج.م)`,
      afterValue: priceChanges.slice(0, 10),
    });
  } else {
    appendAuditLog(db, {
      action: 'product_update',
      actorUsername: actor.username || 'admin',
      actorDisplayName: adjustedBy,
      actorRole: actor.role,
      targetType: 'products',
      summary: `تحديث كتالوج المنتجات (إجمالي ${incomingProds.length} صنف)`,
    });
  }
}

export interface CatalogImportBatchPayload {
  clientIdempotencyKey?: string;
  source?: string;
  products: Product[];
}

/**
 * Atomic, idempotent incremental catalog import (`PUT /api/store` -> `catalogImportBatch`).
 * Merges ONLY the imported/touched products into live `db.products` so concurrent online
 * sales on untouched products are NEVER overwritten, then delegates stock & opening balance
 * ledger/GL posting to `syncCatalogProductsStockInTx`.
 */
export function syncCatalogImportBatchInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  batch: CatalogImportBatchPayload
): { deduplicated: boolean; createdCount: number; updatedCount: number } {
  const idemKey = String(batch.clientIdempotencyKey || '').trim().slice(0, 120);
  if (idemKey && lookupIdempotencyKey(db, idemKey)) {
    return { deduplicated: true, createdCount: 0, updatedCount: 0 };
  }

  const incomingItems = Array.isArray(batch.products)
    ? batch.products.map((p) => sanitizeProductBarcodes(p))
    : [];
  if (incomingItems.length === 0) {
    return { deduplicated: false, createdCount: 0, updatedCount: 0 };
  }

  const working: Product[] = [...(db.products || [])];
  let createdCount = 0;
  let updatedCount = 0;

  for (const inc of incomingItems) {
    const cleanPrimary = String(inc.barcode || '').trim();
    const extraCodes = Array.isArray(inc.additionalBarcodes) ? inc.additionalBarcodes : [];
    const cleanName = String(inc.name || '').trim();

    const matchIdx = working.findIndex((existing) => {
      if (inc.id && existing.id === inc.id) return true;
      if (cleanPrimary && productHasBarcode(existing, cleanPrimary)) return true;
      if (extraCodes.some((c) => productHasBarcode(existing, c))) return true;
      if (!cleanPrimary && cleanName && existing.name.trim() === cleanName) return true;
      return false;
    });

    if (matchIdx !== -1) {
      const prev = working[matchIdx];
      working[matchIdx] = sanitizeProductBarcodes({
        ...prev,
        ...inc,
        id: prev.id,
      });
      updatedCount += 1;
    } else {
      working.unshift(inc);
      createdCount += 1;
    }
  }

  syncCatalogProductsStockInTx(db, actor, working);

  if (idemKey) {
    registerIdempotencyKey(db, idemKey, {
      referenceId: idemKey,
      referenceNumber: `CAT-IMP-${createdCount + updatedCount}`,
      scope: 'catalog_import_batch',
    });
  }

  return { deduplicated: false, createdCount, updatedCount };
}
