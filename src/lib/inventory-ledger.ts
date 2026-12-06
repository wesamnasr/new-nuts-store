/**
 * Immutable Stock Movement Ledger (كارت الصنف الثابت) & Monotonic Document Sequences
 *
 * Certified ERP Invariants:
 * 1. Every inventory mutation (sale, return, cancel, supply, roasting, transfer, adjustment)
 *    produces an append-only `StockMovementRecord` with exact balanceBefore / balanceAfter / unitCostWac.
 * 2. Negative stock is tracked algebraically (NEVER clamped silently to 0) so subsequent supply
 *    invoices net prior shortages with 100% gram/unit precision.
 * 3. Certified Weighted Average Cost (WAC): only averages with positive prior stock; when prior stock <= 0,
 *    the incoming supply unit cost becomes the clean new WAC.
 * 4. Legacy products receive a one-time `opening_balance` anchor entry on first movement so
 *    `SUM(qtyDelta) === product.stockKg` ALWAYS holds mathematically.
 */

import type {
  DatabaseSchema,
  Product,
  StockMovementRecord,
  StockMovementType,
} from '@/types/store';
import { getCairoTodaySlug } from '@/lib/cairo-time';
import { consumeBatchesFefo } from '@/lib/batch-fefo';

function round3(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

/**
 * Generates collision-free, monotonic sequential document numbers (e.g., "SM-2026-000001")
 * backed by `db.sequences` (and aligned with PostgreSQL SEQUENCE counters in Phase 3).
 */
export function nextDocumentSequence(
  db: DatabaseSchema,
  sequenceKey: string,
  prefix: string,
  padLength = 6
): string {
  if (!db.sequences || typeof db.sequences !== 'object') {
    db.sequences = {};
  }
  const current = Number(db.sequences[sequenceKey]) || 0;
  const next = current + 1;
  db.sequences[sequenceKey] = next;
  const year = getCairoTodaySlug().slice(0, 4);
  return `${prefix}-${year}-${String(next).padStart(padLength, '0')}`;
}

export function getProductEffectiveWac(product: Product): number {
  if (product.sellingMode === 'unit') {
    if (typeof product.unitCost === 'number' && product.unitCost > 0) return round2(product.unitCost);
    if (typeof product.costPerKg === 'number' && product.costPerKg > 0) return round2(product.costPerKg);
    return 0;
  }
  if (typeof product.costPerKg === 'number' && product.costPerKg > 0) return round2(product.costPerKg);
  return 0;
}

export interface ApplyStockMovementInput {
  product: Product;
  warehouseId?: string;
  movementType: StockMovementType;
  /** Signed delta: positive for inbound, negative for outbound */
  qtyDelta: number;
  referenceType: StockMovementRecord['referenceType'];
  referenceId: string;
  actorUsername: string;
  /** When receiving stock (supply / roasting output), pass incoming unit cost to recompute WAC cleanly */
  inboundUnitCost?: number;
  /** When returning stock to a supplier, pass the invoice unit cost so inventory valuation deducts the exact returned monetary amount */
  outboundUnitCost?: number;
  /** Optional batch source reference (e.g. supply invoiceNumber) to deduct first before general FEFO */
  preferredBatchSourceRef?: string;
  batchId?: string;
  notes?: string;
  createdAt?: string;
}

export function ensureOpeningBalanceAnchor(
  db: DatabaseSchema,
  product: Product,
  warehouseId: string,
  createdAt?: string
): StockMovementRecord | null {
  if (!Array.isArray(db.stockMovements)) {
    db.stockMovements = [];
  }
  const nowIso = createdAt || new Date().toISOString();
  const prevStock = round3(typeof product.stockKg === 'number' ? product.stockKg : 0);
  const prevWac = getProductEffectiveWac(product);
  const hasPriorMovements = db.stockMovements.some((m) => m.productId === product.id);
  if (hasPriorMovements || Math.abs(prevStock) < 0.0005) {
    return null;
  }
  const anchorRecord: StockMovementRecord = {
    id: `sm-open-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
    movementNumber: nextDocumentSequence(db, 'stock_movement', 'SM'),
    productId: product.id,
    productName: product.name,
    warehouseId,
    movementType: 'opening_balance',
    qtyDelta: prevStock,
    balanceBefore: 0,
    balanceAfter: prevStock,
    unitCostWac: prevWac,
    totalCostValue: round2(prevStock * prevWac),
    referenceType: 'system',
    referenceId: 'OPENING-ANCHOR',
    notes: 'رصيد افتتاحي تلقائي لبدء كارت الصنف الثابت',
    actorUsername: 'system',
    createdAt: new Date(Date.parse(nowIso) - 1000).toISOString(),
  };
  db.stockMovements.unshift(anchorRecord);
  return anchorRecord;
}

/**
 * Single authoritative inventory mutation gateway:
 * - Anchors legacy stock with a one-time `opening_balance` ledger entry if needed.
 * - Updates `product.stockKg`, `product.warehouseStocks[warehouseId]`, `product.inStock`, and optional WAC.
 * - Appends an immutable `StockMovementRecord` to `db.stockMovements`.
 */
export function applyStockMovement(
  db: DatabaseSchema,
  input: ApplyStockMovementInput
): StockMovementRecord | null {
  const { product } = input;
  const cleanDelta = round3(Number(input.qtyDelta) || 0);
  if (Math.abs(cleanDelta) < 0.0005) return null;

  if (!Array.isArray(db.stockMovements)) {
    db.stockMovements = [];
  }

  const warehouseId =
    input.warehouseId?.trim() ||
    (db.warehouses || []).find((w) => w.isPosBranch && w.active !== false)?.id ||
    (db.warehouses || [])[0]?.id ||
    'wh-pos';

  const nowIso = input.createdAt || new Date().toISOString();
  const prevStock = round3(typeof product.stockKg === 'number' ? product.stockKg : 0);
  const prevWac = getProductEffectiveWac(product);

  // Anchor legacy product stock once so SUM(qtyDelta) === product.stockKg ALWAYS holds
  ensureOpeningBalanceAnchor(db, product, warehouseId, nowIso);

  // Exact algebraic stock update — NEVER clamp negative shortages to 0
  const nextStock = round3(prevStock + cleanDelta);
  product.stockKg = nextStock;
  product.inStock = nextStock > 0;

  if (product.warehouseStocks && typeof product.warehouseStocks === 'object') {
    const prevWh =
      typeof product.warehouseStocks[warehouseId] === 'number'
        ? product.warehouseStocks[warehouseId]
        : prevStock;
    product.warehouseStocks[warehouseId] = round3(prevWh + cleanDelta);
  }

  // Certified WAC recalculation on inbound receipts (supply / roasting output / free gift bonuses)
  let effectiveUnitCost = prevWac;
  if (
    cleanDelta > 0 &&
    typeof input.inboundUnitCost === 'number' &&
    Number.isFinite(input.inboundUnitCost) &&
    input.inboundUnitCost >= 0
  ) {
    const incomingCost = round2(input.inboundUnitCost);
    effectiveUnitCost = incomingCost;
    if (prevStock > 0 && prevWac > 0) {
      const combinedVal = prevStock * prevWac + cleanDelta * incomingCost;
      const combinedQty = prevStock + cleanDelta;
      const nextWac = combinedQty > 0 ? round2(combinedVal / combinedQty) : incomingCost;
      product.costPerKg = nextWac;
      if (product.sellingMode === 'unit') product.unitCost = nextWac;
    } else {
      // Prior stock <= 0: adopt incoming cost cleanly without distorting WAC via negative stock
      product.costPerKg = incomingCost;
      if (product.sellingMode === 'unit') product.unitCost = incomingCost;
    }
    if (incomingCost > 0) {
      product.lastPurchaseCostPerKg = incomingCost;
    }
    product.lastRestockedAt = nowIso;
  } else if (
    cleanDelta < 0 &&
    input.movementType === 'supply_return_out' &&
    typeof input.outboundUnitCost === 'number' &&
    input.outboundUnitCost > 0
  ) {
    // Re-align WAC so remaining inventory value drops by the EXACT returned invoice amount (0.00 EGP drift vs GL 1140)
    const returnedUnitCost = round2(input.outboundUnitCost);
    effectiveUnitCost = returnedUnitCost;
    const returnedQty = Math.abs(cleanDelta);
    const returnedVal = round2(returnedQty * returnedUnitCost);
    if (nextStock > 0.0005 && prevStock > 0 && prevWac > 0) {
      const prevInventoryVal = round2(prevStock * prevWac);
      const nextInventoryVal = Math.max(0, round2(prevInventoryVal - returnedVal));
      const nextWac = round2(nextInventoryVal / nextStock);
      if (nextWac > 0) {
        product.costPerKg = nextWac;
        if (product.sellingMode === 'unit') product.unitCost = nextWac;
      }
    }
  }

  // Consume active FEFO lots automatically on outbound stock movements (preferring the exact returned supply invoice lot when given)
  let resolvedBatchId = input.batchId;
  if (cleanDelta < 0 && Array.isArray(db.inventoryBatches) && db.inventoryBatches.length > 0) {
    const consumedLots = consumeBatchesFefo(
      db,
      product.id,
      Math.abs(cleanDelta),
      warehouseId,
      input.preferredBatchSourceRef
    );
    if (!resolvedBatchId && consumedLots.length > 0) {
      resolvedBatchId = consumedLots[0].batchId;
    }
  }

  const record: StockMovementRecord = {
    id: `sm-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
    movementNumber: nextDocumentSequence(db, 'stock_movement', 'SM'),
    productId: product.id,
    productName: product.name,
    warehouseId,
    movementType: input.movementType,
    qtyDelta: cleanDelta,
    balanceBefore: prevStock,
    balanceAfter: nextStock,
    unitCostWac: effectiveUnitCost,
    totalCostValue: round2(cleanDelta * effectiveUnitCost),
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    batchId: resolvedBatchId,
    notes: input.notes,
    actorUsername: input.actorUsername || 'system',
    createdAt: nowIso,
  };

  db.stockMovements.unshift(record);
  return record;
}

/**
 * Verifies the sacred ERP inventory invariant:
 * For every product with recorded movements, SUM(qtyDelta) === product.stockKg (within 0.002 kg rounding tolerance).
 */
export function verifyInventoryLedgerParity(db: DatabaseSchema): {
  ok: boolean;
  checkedProducts: number;
  mismatches: Array<{
    productId: string;
    productName: string;
    ledgerSum: number;
    productStockKg: number;
    diff: number;
  }>;
} {
  const movements = Array.isArray(db.stockMovements) ? db.stockMovements : [];
  const sumsByProduct = new Map<string, number>();

  for (const m of movements) {
    sumsByProduct.set(m.productId, round3((sumsByProduct.get(m.productId) || 0) + (Number(m.qtyDelta) || 0)));
  }

  const mismatches: Array<{
    productId: string;
    productName: string;
    ledgerSum: number;
    productStockKg: number;
    diff: number;
  }> = [];

  for (const [productId, ledgerSum] of sumsByProduct.entries()) {
    const prod = (db.products || []).find((p) => p.id === productId);
    if (!prod) continue;
    const stockKg = round3(typeof prod.stockKg === 'number' ? prod.stockKg : 0);
    const diff = round3(stockKg - ledgerSum);
    if (Math.abs(diff) > 0.002) {
      mismatches.push({
        productId,
        productName: prod.name,
        ledgerSum,
        productStockKg: stockKg,
        diff,
      });
    }
  }

  return {
    ok: mismatches.length === 0,
    checkedProducts: sumsByProduct.size,
    mismatches,
  };
}
