/**
 * Catalog Product Stock & Opening Balance Sync Helper (`src/core/commands/stock-catalog-sync.helper.ts`)
 * Invoked exclusively by `executeStockOps` & `PUT /api/store`. Closes Pre-Launch Gap #5.
 */

import type { DatabaseSchema, InventoryAdjustment, Product } from '@/types/store';
import { applyStockMovement, nextDocumentSequence } from '@/lib/inventory-ledger';
import { COA_CODES } from '@/lib/accounting-coa';
import { postInventoryAdjustmentJournal, postJournalEntry } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import { sanitizeProductBarcodes } from '@/lib/product-barcodes';
import { CommandActor, asAdminRole, assertAccountingPeriodOpen } from './pipeline';

export function syncCatalogProductsStockInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  rawIncomingProds: Product[]
): void {
  const incomingProds = (rawIncomingProds || []).map((p) => sanitizeProductBarcodes(p));
  const prevStockMap = new Map((db.products || []).map((p) => [p.id, p]));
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
    const unitCost =
      typeof nextP.costPerKg === 'number' && nextP.costPerKg > 0
        ? nextP.costPerKg
        : typeof nextP.unitCost === 'number' && nextP.unitCost > 0
          ? nextP.unitCost
          : Math.max(1, Math.round((Number(nextP.pricePerKg || nextP.unitPrice) || 200) * 0.65));

    if (!prevP) {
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
