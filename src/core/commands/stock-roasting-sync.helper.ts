/**
 * Roasting Batch, Warehouse Transfer & Catalog Stock Sync Helpers (`src/core/commands/stock-roasting-sync.helper.ts`)
 * Invoked exclusively by `executeStockOps`. Closes Pre-Launch Gaps #2 & #5.
 */

import type {
  AdminRole,
  DatabaseSchema,
  InventoryAdjustment,
  InventoryAdjustmentReason,
  Product,
  RoastingBatch,
  WarehouseTransfer,
} from '@/types/store';
import { isUnitProduct } from '@/lib/pricing';
import {
  applyStockMovement,
  ensureOpeningBalanceAnchor,
  getProductEffectiveWac,
  nextDocumentSequence,
} from '@/lib/inventory-ledger';
import { createInventoryBatch } from '@/lib/batch-fefo';
import { COA_CODES } from '@/lib/accounting-coa';
import { postInventoryAdjustmentJournal, postJournalEntry } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import { CommandActor, CommandError, assertAccountingPeriodOpen } from './pipeline';

export const ADJUSTMENT_REASON_LABELS: Record<InventoryAdjustmentReason, string> = {
  physical_count_discrepancy: 'تسوية جرد دوري (عجز / زيادة)',
  roasting_shrinkage: 'هالك تحميص طبيعي (تبخر رطوبة)',
  damaged_spoilage: 'تالف / كسر / منتهي الصلاحية',
  sample_hospitality: 'ضيافة وتذوق بالفرع',
  correction: 'تصحيح خطأ إدخال رصيد سابق',
};

export function runRoastingBatchInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const rawProductId = typeof body.rawProductId === 'string' ? body.rawProductId.trim() : '';
  const roastedProductId =
    typeof body.roastedProductId === 'string' && body.roastedProductId.trim()
      ? body.roastedProductId.trim()
      : rawProductId;
  const rawInputKg = Math.round((Number(body.rawInputKg) || 0) * 1000) / 1000;
  const roastedOutputKg = Math.round((Number(body.roastedOutputKg) || 0) * 1000) / 1000;
  const extraRoastingCostEgp = Math.max(
    0,
    Math.round((Number(body.extraRoastingCostEgp) || 0) * 100) / 100
  );
  const roastLevel = typeof body.roastLevel === 'string' ? body.roastLevel.trim() : undefined;
  const notes = typeof body.notes === 'string' ? body.notes.trim() : undefined;

  if (!rawProductId || rawInputKg <= 0 || roastedOutputKg <= 0) {
    throw new CommandError(
      'يرجى تحديد الصنف الخام وإدخال الوزن الخام الداخل والوزن المحمص الناتج (> 0)',
      400
    );
  }
  if (roastedOutputKg > rawInputKg) {
    throw new CommandError(
      'الوزن المحمص الناتج لا يمكن أن يتجاوز الوزن الخام الداخل إلى المحمصة',
      400
    );
  }

  const nowIso = new Date().toISOString();
  assertAccountingPeriodOpen(nowIso, db.settings, 'أمر التحميص الإنتاجي');

  const rawProd = db.products.find((p) => p.id === rawProductId);
  const roastedProd = db.products.find((p) => p.id === roastedProductId);
  if (!rawProd || !roastedProd) {
    throw new CommandError('الصنف الخام أو الصنف المحمص غير موجود', 404);
  }

  const prevRawStock = typeof rawProd.stockKg === 'number' ? Math.max(0, rawProd.stockKg) : 0;
  if (prevRawStock + 1e-6 < rawInputKg) {
    throw new CommandError(
      `رصيد الصنف الخام «${rawProd.name}» الحالي (${prevRawStock} كجم) أقل من كمية التحميص المطلوبة (${rawInputKg} كجم)`,
      400
    );
  }

  const rawUnitCostPerKg =
    typeof rawProd.costPerKg === 'number' && rawProd.costPerKg > 0
      ? rawProd.costPerKg
      : typeof rawProd.pricePerKg === 'number'
        ? Math.round(rawProd.pricePerKg * 0.65)
        : 300;
  const shrinkageKg = Math.round((rawInputKg - roastedOutputKg) * 1000) / 1000;
  const shrinkagePercent = Math.round((shrinkageKg / rawInputKg) * 1000) / 10;
  const rawMaterialValue = Math.round(rawInputKg * rawUnitCostPerKg * 100) / 100;
  const totalBatchInputCost = Math.round((rawMaterialValue + extraRoastingCostEgp) * 100) / 100;
  const effectiveRoastedCostPerKg = Math.round((totalBatchInputCost / roastedOutputKg) * 100) / 100;

  const performedBy = actor.displayName || actor.username || 'إدارة المحمصة';
  const batchNumber = nextDocumentSequence(db, 'roasting_batch', 'RST');

  applyStockMovement(db, {
    product: rawProd,
    movementType: 'roasting_raw_out',
    qtyDelta: -rawInputKg,
    referenceType: 'roasting_batch',
    referenceId: batchNumber,
    actorUsername: actor.username || performedBy,
    notes: `سحب خام لأمر تحميص #${batchNumber}`,
    createdAt: nowIso,
  });

  const roastedLot = createInventoryBatch(db, {
    product: roastedProd,
    warehouseId: 'wh-pos',
    sourceType: 'roasting',
    sourceReferenceId: batchNumber,
    qty: roastedOutputKg,
    unitCost: effectiveRoastedCostPerKg,
    receivedAt: nowIso,
    roastedAt: nowIso,
    notes: `إنتاج محمص لأمر تحميص #${batchNumber} (فاقد ${shrinkagePercent}%)`,
  });

  applyStockMovement(db, {
    product: roastedProd,
    movementType: 'roasting_output_in',
    qtyDelta: roastedOutputKg,
    inboundUnitCost: effectiveRoastedCostPerKg,
    referenceType: 'roasting_batch',
    referenceId: batchNumber,
    batchId: roastedLot?.id,
    actorUsername: actor.username || performedBy,
    notes: `إنتاج محمص لأمر تحميص #${batchNumber} (فاقد ${shrinkagePercent}%)`,
    createdAt: nowIso,
  });

  // Atomic GL Posting for Roasting Conversion Cost & Valuation Rounding Delta
  const outputValuation = Math.round(roastedOutputKg * effectiveRoastedCostPerKg * 100) / 100;
  const netInventoryDelta = Math.round((outputValuation - rawMaterialValue) * 100) / 100;
  if (extraRoastingCostEgp > 0 || Math.abs(netInventoryDelta) >= 0.01) {
    const roundingDelta = Math.round((netInventoryDelta - extraRoastingCostEgp) * 100) / 100;
    const glLines: Array<{ accountCode: string; debit?: number; credit?: number; memo?: string }> =
      [];
    if (netInventoryDelta > 0) {
      glLines.push({
        accountCode: COA_CODES.INVENTORY,
        debit: netInventoryDelta,
        memo: `رسملة تكلفة تشغيل تحميص دفعة #${batchNumber}`,
      });
    } else if (netInventoryDelta < 0) {
      glLines.push({
        accountCode: COA_CODES.INVENTORY,
        credit: Math.abs(netInventoryDelta),
        memo: `فرق تقريب تقييم دفعة تحميص #${batchNumber}`,
      });
    }
    if (extraRoastingCostEgp > 0) {
      glLines.push({
        accountCode: COA_CODES.OPERATING_EXPENSES,
        credit: extraRoastingCostEgp,
        memo: `تحميل مصروف تحميص مباشر على تكلفة المخزون (#${batchNumber})`,
      });
    }
    if (Math.abs(roundingDelta) >= 0.01) {
      glLines.push(
        roundingDelta > 0
          ? {
              accountCode: COA_CODES.INVENTORY_SHRINKAGE,
              credit: roundingDelta,
              memo: `تسوية تقريب تكلفة الكيلو المحمص (#${batchNumber})`,
            }
          : {
              accountCode: COA_CODES.INVENTORY_SHRINKAGE,
              debit: Math.abs(roundingDelta),
              memo: `تسوية تقريب تكلفة الكيلو المحمص (#${batchNumber})`,
            }
      );
    }
    if (glLines.length >= 2) {
      postJournalEntry(db, {
        referenceType: 'inventory_adjustment',
        referenceId: batchNumber,
        description: `قيد تكلفة التحويل والتحميص الإنتاجي #${batchNumber} (${rawProd.name} ← ${roastedProd.name})`,
        lines: glLines,
        postedBy: performedBy,
        createdAt: nowIso,
      });
    }
  }

  const newBatch: RoastingBatch = {
    id: `rst-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    batchNumber,
    rawProductId: rawProd.id,
    rawProductName: rawProd.name,
    rawInputKg,
    rawUnitCostPerKg,
    roastedProductId: roastedProd.id,
    roastedProductName: roastedProd.name,
    roastedOutputKg,
    shrinkageKg,
    shrinkagePercent,
    extraRoastingCostEgp: extraRoastingCostEgp > 0 ? extraRoastingCostEgp : undefined,
    effectiveRoastedCostPerKg,
    roastLevel,
    notes,
    performedBy,
    createdAt: nowIso,
  };

  if (!Array.isArray(db.roastingBatches)) db.roastingBatches = [];
  db.roastingBatches.unshift(newBatch);

  if (shrinkageKg > 0) {
    if (!Array.isArray(db.inventoryAdjustments)) db.inventoryAdjustments = [];
    db.inventoryAdjustments.unshift({
      id: `adj-rst-${Date.now()}`,
      adjustmentNumber: batchNumber,
      productId: rawProd.id,
      productName: rawProd.name,
      previousStockKg: prevRawStock,
      newStockKg: typeof rawProd.stockKg === 'number' ? rawProd.stockKg : 0,
      differenceKg: -shrinkageKg,
      unitCostPerKg: rawUnitCostPerKg,
      totalCostImpact: Math.round(-shrinkageKg * rawUnitCostPerKg * 100) / 100,
      reason: 'roasting_shrinkage',
      reasonLabel: 'فاقد وهالك تحميص (فقد رطوبة طبيعي)',
      notes: `فاقد تحميص دفعة #${batchNumber} (${rawInputKg} كجم خام ← ${roastedOutputKg} كجم محمص | فاقد ${shrinkagePercent}%)`,
      adjustedBy: performedBy,
      adjustedByRole: (actor.role as AdminRole) || 'super_admin',
      createdAt: nowIso,
    });
  }

  appendAuditLog(db, {
    action: 'roasting_batch',
    actorUsername: actor.username || 'admin',
    actorDisplayName: performedBy,
    actorRole: actor.role || 'super_admin',
    targetType: 'roasting_batch',
    targetId: batchNumber,
    summary: `أمر تحميص #${batchNumber}: ${rawInputKg} كجم «${rawProd.name}» ← ${roastedOutputKg} كجم «${roastedProd.name}» (فاقد ${shrinkageKg} كجم / ${shrinkagePercent}% • التكلفة الحقيقية: ${effectiveRoastedCostPerKg} ج.م/كجم)`,
    afterValue: {
      batchNumber,
      rawInputKg,
      roastedOutputKg,
      shrinkageKg,
      shrinkagePercent,
      effectiveRoastedCostPerKg,
    },
  });

  return {
    status: 201,
    payload: {
      success: true,
      batch: newBatch,
      message: `تم اعتماد أمر التحميص #${batchNumber}: صافي المحمص ${roastedOutputKg} كجم بفاقد ${shrinkagePercent}% وتكلفة حقيقية ${effectiveRoastedCostPerKg} ج.م/كجم`,
    },
  };
}

export function runWarehouseTransferInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const nowIso = new Date().toISOString();
  assertAccountingPeriodOpen(nowIso, db.settings, 'التحويل المخزني');

  const fromWarehouseId = String(body.fromWarehouseId || '');
  const toWarehouseId = String(body.toWarehouseId || '');
  const productId = String(body.productId || '');
  const qty = Number(body.quantityKg || 0);
  const notes = String(body.notes || '').trim();

  if (
    !fromWarehouseId || !toWarehouseId ||
    fromWarehouseId === toWarehouseId || !productId || qty <= 0
  ) {
    throw new CommandError('يرجى تحديد مخزنين مختلفين وصنف وكمية صحيحة أكبر من صفر', 400);
  }
  const warehouses = db.warehouses || [];
  const fromWh = warehouses.find((w) => w.id === fromWarehouseId);
  const toWh = warehouses.find((w) => w.id === toWarehouseId);
  const prod = db.products.find((p) => p.id === productId);
  if (!fromWh || !toWh || !prod) throw new CommandError('المخزن أو الصنف غير موجود', 404);

  const totalStock = typeof prod.stockKg === 'number' ? prod.stockKg : 0;
  const stocks: Record<string, number> = { ...(prod.warehouseStocks || {}) };
  if (Object.keys(stocks).length === 0) {
    const posWh = warehouses.find((w) => w.isPosBranch) || warehouses[0];
    if (posWh) stocks[posWh.id] = totalStock;
  }
  const fromBefore = Number(stocks[fromWarehouseId] || 0);
  if (db.settings?.allowOutOfStockSale === false && fromBefore + 1e-6 < qty) {
    throw new CommandError(`رصيد «${prod.name}» في «${fromWh.name}» (${fromBefore}) لا يكفي لتحويل (${qty})`, 400);
  }
  const toBefore = Number(stocks[toWarehouseId] || 0);
  stocks[fromWarehouseId] = Math.round((fromBefore - qty) * 1000) / 1000;
  stocks[toWarehouseId] = Math.round((toBefore + qty) * 1000) / 1000;
  prod.warehouseStocks = stocks;

  const transferNumber = nextDocumentSequence(db, 'warehouse_transfer', 'TRF');
  const transfer: WarehouseTransfer = {
    id: `trf-${Date.now()}`, transferNumber,
    fromWarehouseId: fromWh.id, fromWarehouseName: fromWh.name,
    toWarehouseId: toWh.id, toWarehouseName: toWh.name,
    productId: prod.id, productName: prod.name, quantityKg: qty,
    unitLabel: isUnitProduct(prod) ? prod.unitLabel || 'قطعة' : 'كجم',
    notes, transferredBy: actor.displayName || actor.username || 'الإدارة', createdAt: nowIso,
  };
  if (!Array.isArray(db.stockMovements)) db.stockMovements = [];
  ensureOpeningBalanceAnchor(db, prod, fromWh.id, nowIso);
  const unitWac = getProductEffectiveWac(prod);
  const costVal = Math.round(qty * unitWac * 100) / 100;
  db.stockMovements.unshift(
    {
      id: `sm-trf-in-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      movementNumber: nextDocumentSequence(db, 'stock_movement', 'SM'),
      productId: prod.id, productName: prod.name, warehouseId: toWh.id,
      movementType: 'warehouse_transfer_in', qtyDelta: qty,
      balanceBefore: toBefore, balanceAfter: stocks[toWarehouseId],
      unitCostWac: unitWac, totalCostValue: costVal, referenceType: 'transfer',
      referenceId: transferNumber, notes: `تحويل مخزني وارد من ${fromWh.name}`,
      actorUsername: actor.username || 'admin', createdAt: nowIso,
    },
    {
      id: `sm-trf-out-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      movementNumber: nextDocumentSequence(db, 'stock_movement', 'SM'),
      productId: prod.id, productName: prod.name, warehouseId: fromWh.id,
      movementType: 'warehouse_transfer_out', qtyDelta: -qty,
      balanceBefore: fromBefore, balanceAfter: stocks[fromWarehouseId],
      unitCostWac: unitWac, totalCostValue: -costVal, referenceType: 'transfer',
      referenceId: transferNumber, notes: `تحويل مخزني صادر إلى ${toWh.name}`,
      actorUsername: actor.username || 'admin', createdAt: nowIso,
    }
  );
  db.warehouseTransfers = [transfer, ...(db.warehouseTransfers || [])];
  appendAuditLog(db, {
    action: 'warehouse_transfer', actorUsername: actor.username || 'admin',
    actorDisplayName: actor.displayName || 'الإدارة', actorRole: actor.role,
    targetType: 'product', targetId: prod.id,
    summary: `تحويل مخزني #${transfer.transferNumber}: نقل ${qty} ${transfer.unitLabel} من «${prod.name}» من (${fromWh.name}) إلى (${toWh.name})`,
  });
  return { status: 200, payload: { success: true, transfer, warehouseTransfers: db.warehouseTransfers, product: prod } };
}

export { syncCatalogProductsStockInTx } from './stock-catalog-sync.helper';
