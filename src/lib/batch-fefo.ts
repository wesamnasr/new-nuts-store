/**
 * Certified FEFO (First Expired, First Out) Lot & Batch Traceability Engine
 *
 * Solves the roastery freshness blind spot:
 * - Every approved supply receipt and roasting batch creates a distinct `InventoryBatchRecord`.
 * - Outbound consumption depletes the earliest-expiring / oldest active batch first (`FEFO`).
 * - The 10-day freshness traffic light checks the OLDEST active batch with `remainingQty > 0`,
 *   so receiving fresh nuts today NEVER masks older stock still sitting on the shelf.
 */

import type { DatabaseSchema, InventoryBatchRecord, Product } from '@/types/store';
import { nextDocumentSequence } from '@/lib/inventory-ledger';

function r3(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

function r2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function createInventoryBatch(
  db: DatabaseSchema,
  params: {
    product: Product;
    warehouseId?: string;
    sourceType: InventoryBatchRecord['sourceType'];
    sourceReferenceId: string;
    qty: number;
    unitCost: number;
    receivedAt?: string;
    roastedAt?: string;
    expiryDate?: string;
    notes?: string;
  }
): InventoryBatchRecord | null {
  const cleanQty = r3(Math.max(0, Number(params.qty) || 0));
  if (cleanQty <= 0) return null;

  if (!Array.isArray(db.inventoryBatches)) {
    db.inventoryBatches = [];
  }

  const nowIso = params.receivedAt || new Date().toISOString();
  const batch: InventoryBatchRecord = {
    id: `lot-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
    batchCode: nextDocumentSequence(db, 'inventory_batch', 'LOT'),
    productId: params.product.id,
    productName: params.product.name,
    warehouseId: params.warehouseId || 'wh-pos',
    sourceType: params.sourceType,
    sourceReferenceId: params.sourceReferenceId,
    receivedAt: nowIso,
    roastedAt: params.roastedAt,
    expiryDate: params.expiryDate,
    initialQty: cleanQty,
    remainingQty: cleanQty,
    unitCost: r2(Math.max(0, Number(params.unitCost) || 0)),
    status: 'active',
    notes: params.notes,
    createdAt: nowIso,
  };

  db.inventoryBatches.push(batch);
  return batch;
}

/**
 * Consumes `qtyToConsume` from a product's active lots in strict FEFO order:
 * 1. Lots with earliest `expiryDate` first (non-null expiry comes before null expiry).
 * 2. Tie-broken by oldest `receivedAt` (FIFO).
 */
export function consumeBatchesFefo(
  db: DatabaseSchema,
  productId: string,
  qtyToConsume: number,
  warehouseId?: string,
  preferredSourceReferenceId?: string
): Array<{ batchId: string; batchCode: string; consumedQty: number; unitCost: number }> {
  let remainingNeed = r3(Math.max(0, Number(qtyToConsume) || 0));
  if (remainingNeed <= 0 || !Array.isArray(db.inventoryBatches) || db.inventoryBatches.length === 0) {
    return [];
  }

  const prefRef = preferredSourceReferenceId?.trim() || '';
  const candidates = db.inventoryBatches
    .filter(
      (b) =>
        b.productId === productId &&
        b.status === 'active' &&
        b.remainingQty > 0 &&
        (!warehouseId || !b.warehouseId || b.warehouseId === warehouseId)
    )
    .sort((a, b) => {
      if (prefRef) {
        const aMatch = a.sourceReferenceId === prefRef ? 1 : 0;
        const bMatch = b.sourceReferenceId === prefRef ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
      }
      if (a.expiryDate && b.expiryDate && a.expiryDate !== b.expiryDate) {
        return a.expiryDate.localeCompare(b.expiryDate);
      }
      if (a.expiryDate && !b.expiryDate) return -1;
      if (!a.expiryDate && b.expiryDate) return 1;
      return String(a.receivedAt || a.createdAt).localeCompare(String(b.receivedAt || b.createdAt));
    });

  const allocations: Array<{ batchId: string; batchCode: string; consumedQty: number; unitCost: number }> = [];

  for (const batch of candidates) {
    if (remainingNeed <= 0.0005) break;
    const take = r3(Math.min(batch.remainingQty, remainingNeed));
    if (take <= 0) continue;
    batch.remainingQty = r3(Math.max(0, batch.remainingQty - take));
    if (batch.remainingQty <= 0.0005) {
      batch.remainingQty = 0;
      batch.status = 'depleted';
    }
    remainingNeed = r3(remainingNeed - take);
    allocations.push({
      batchId: batch.id,
      batchCode: batch.batchCode,
      consumedQty: take,
      unitCost: batch.unitCost,
    });
  }

  return allocations;
}

export interface ProductFreshnessReport {
  productId: string;
  activeBatchesCount: number;
  oldestActiveBatchCode: string | null;
  oldestActiveReceivedAt: string | null;
  oldestAgeDays: number;
  isStaleOver10Days: boolean;
  staleRemainingQty: number;
  nearestExpiryDate: string | null;
  isExpiringWithin7Days: boolean;
}

/**
 * Evaluates true product freshness by inspecting the OLDEST active batch with remainingQty > 0.
 * Never fooled by a newer supply delivery landing on top of older shelf inventory!
 */
export function evaluateProductBatchFreshness(
  db: DatabaseSchema,
  product: Product,
  nowMs: number = Date.now(),
  staleThresholdDays = 10
): ProductFreshnessReport {
  const activeLots = (db.inventoryBatches || [])
    .filter((b) => b.productId === product.id && b.status === 'active' && b.remainingQty > 0)
    .sort((a, b) => String(a.receivedAt || a.createdAt).localeCompare(String(b.receivedAt || b.createdAt)));

  if (activeLots.length === 0) {
    const fallbackMs = product.lastRestockedAt ? Date.parse(product.lastRestockedAt) : NaN;
    const ageDays = Number.isFinite(fallbackMs)
      ? Math.max(0, Math.floor((nowMs - fallbackMs) / (24 * 60 * 60 * 1000)))
      : 0;
    const hasPositiveStock = (product.stockKg ?? 0) > 0;
    return {
      productId: product.id,
      activeBatchesCount: 0,
      oldestActiveBatchCode: null,
      oldestActiveReceivedAt: product.lastRestockedAt || null,
      oldestAgeDays: ageDays,
      isStaleOver10Days: hasPositiveStock && ageDays >= staleThresholdDays,
      staleRemainingQty: hasPositiveStock && ageDays >= staleThresholdDays ? r3(product.stockKg || 0) : 0,
      nearestExpiryDate: null,
      isExpiringWithin7Days: false,
    };
  }

  const oldest = activeLots[0];
  const oldestMs = Date.parse(oldest.roastedAt || oldest.receivedAt || oldest.createdAt);
  const oldestAgeDays = Number.isFinite(oldestMs)
    ? Math.max(0, Math.floor((nowMs - oldestMs) / (24 * 60 * 60 * 1000)))
    : 0;

  let staleRemainingQty = 0;
  let nearestExpiryDate: string | null = null;
  for (const lot of activeLots) {
    const lotMs = Date.parse(lot.roastedAt || lot.receivedAt || lot.createdAt);
    const lotAge = Number.isFinite(lotMs)
      ? Math.floor((nowMs - lotMs) / (24 * 60 * 60 * 1000))
      : 0;
    if (lotAge >= staleThresholdDays) {
      staleRemainingQty = r3(staleRemainingQty + lot.remainingQty);
    }
    if (lot.expiryDate && (!nearestExpiryDate || lot.expiryDate < nearestExpiryDate)) {
      nearestExpiryDate = lot.expiryDate;
    }
  }

  const isExpiringWithin7Days = Boolean(
    nearestExpiryDate &&
      Date.parse(nearestExpiryDate) - nowMs <= 7 * 24 * 60 * 60 * 1000
  );

  return {
    productId: product.id,
    activeBatchesCount: activeLots.length,
    oldestActiveBatchCode: oldest.batchCode,
    oldestActiveReceivedAt: oldest.roastedAt || oldest.receivedAt || oldest.createdAt,
    oldestAgeDays,
    isStaleOver10Days: staleRemainingQty > 0,
    staleRemainingQty,
    nearestExpiryDate,
    isExpiringWithin7Days,
  };
}
