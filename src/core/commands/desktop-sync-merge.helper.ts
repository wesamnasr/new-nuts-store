/**
 * Bidirectional Operational Sync & Non-Destructive Bootstrap Merge (`src/core/commands/desktop-sync-merge.helper.ts`)
 */

import type { DatabaseSchema } from '@/types/store';
import {
  CloudOperationalPullSlice,
  isOnlineStorefrontOrder,
  isSyncIdDeleted,
  mergeDeletedSyncIds,
} from './desktop-sync-types.helper';
import {
  applyCatalogAndStaffPullToLocalDb,
  extractSanitizedSettingsForPull,
  hasPendingCatalogOrStaffPullChanges,
} from './desktop-sync-catalog.helper';

type IdRecord = { id: string; [key: string]: unknown };

export function getRecordCreatedIso(rec: unknown): string {
  if (!rec || typeof rec !== 'object') return '';
  const r = rec as Record<string, unknown>;
  for (const k of ['createdAt', 'openedAt', 'startTime', 'receivedAt', 'joinedAt']) {
    if (typeof r[k] === 'string' && r[k]) return r[k] as string;
  }
  return '';
}

export function getRecordTimestampMs(rec: unknown): number {
  if (!rec || typeof rec !== 'object') return 0;
  const r = rec as Record<string, unknown>;
  let best = 0;
  for (const k of [
    'updatedAt', 'statusUpdatedAt', 'reviewedAt', 'closedAt', 'endTime', 'reversedAt',
    'deliveredAt', 'receivedAt', 'openedAt', 'startTime', 'joinedAt', 'createdAt',
  ]) {
    if (typeof r[k] === 'string' && r[k]) {
      const ms = Date.parse(r[k] as string) || 0;
      if (ms > best) best = ms;
    }
  }
  return best;
}

export function mergeCollectionBidirectional<T extends { id: string }>(params: {
  collection: string;
  baseList: T[] | undefined;
  incomingList: T[] | undefined;
  tombstones?: Record<string, string> | null;
  resetCutoffMs?: number;
  preferIncomingOnTie?: boolean;
  sortDescending?: boolean;
}): { merged: T[]; addedOrUpdatedCount: number } {
  const {
    collection,
    baseList,
    incomingList,
    tombstones,
    resetCutoffMs = 0,
    preferIncomingOnTie = true,
    sortDescending = false,
  } = params;

  const isAllowed = (item: T | undefined): boolean => {
    if (!item || typeof item.id !== 'string' || !item.id) return false;
    const createdIso = getRecordCreatedIso(item);
    if (isSyncIdDeleted(tombstones, collection, item.id, createdIso)) return false;
    if (resetCutoffMs > 0) {
      const ts = getRecordTimestampMs(item);
      if (ts > 0 && ts < resetCutoffMs) return false;
    }
    return true;
  };

  const map = new Map<string, T>();
  let removedFromBase = 0;
  for (const item of baseList || []) {
    if (!item || !isAllowed(item)) {
      if (item?.id) removedFromBase += 1;
      continue;
    }
    map.set(item.id, structuredClone(item));
  }

  let addedOrUpdatedCount = removedFromBase;
  for (const inc of incomingList || []) {
    if (!isAllowed(inc)) continue;
    const existing = map.get(inc.id);
    if (!existing) {
      map.set(inc.id, structuredClone(inc));
      addedOrUpdatedCount += 1;
      continue;
    }

    const incRec = inc as unknown as IdRecord;
    const exRec = existing as unknown as IdRecord;
    if (incRec.reversed === true && exRec.reversed !== true) {
      map.set(inc.id, structuredClone(inc));
      addedOrUpdatedCount += 1;
      continue;
    }
    if (exRec.reversed === true && incRec.reversed !== true) {
      continue;
    }

    const incTs = getRecordTimestampMs(inc);
    const exTs = getRecordTimestampMs(existing);
    if (incTs > exTs || (incTs === exTs && preferIncomingOnTie)) {
      if (JSON.stringify(inc) !== JSON.stringify(existing)) {
        addedOrUpdatedCount += 1;
      }
      map.set(inc.id, structuredClone(inc));
    }
  }

  const out = Array.from(map.values());
  if (sortDescending) {
    out.sort((a, b) => getRecordTimestampMs(b) - getRecordTimestampMs(a));
  }
  return { merged: out, addedOrUpdatedCount };
}

export function mergeMasterCollectionOnPush<T extends { id: string }>(
  collection: string,
  cloudList: T[] | undefined,
  pushList: T[] | undefined,
  tombstones?: Record<string, string> | null
): T[] {
  const cloudMap = new Map<string, T>();
  for (const c of cloudList || []) {
    if (c?.id && !isSyncIdDeleted(tombstones, collection, c.id, getRecordCreatedIso(c))) {
      cloudMap.set(c.id, c);
    }
  }
  const pushIds = new Set<string>();
  const result: T[] = [];
  for (const item of pushList || []) {
    if (!item?.id) continue;
    if (isSyncIdDeleted(tombstones, collection, item.id, getRecordCreatedIso(item))) continue;
    pushIds.add(item.id);
    const cloudExisting = cloudMap.get(item.id);
    if (cloudExisting && getRecordTimestampMs(cloudExisting) > getRecordTimestampMs(item)) {
      result.push(structuredClone(cloudExisting));
      continue;
    }
    result.push(structuredClone(item));
  }
  for (const cloudItem of cloudList || []) {
    if (!cloudItem?.id || pushIds.has(cloudItem.id)) continue;
    if (isSyncIdDeleted(tombstones, collection, cloudItem.id, getRecordCreatedIso(cloudItem))) continue;
    result.push(structuredClone(cloudItem));
  }
  return result;
}

export function buildCloudOperationalPullSlice(
  cloudDb: DatabaseSchema,
  effectiveSinceMs: number
): CloudOperationalPullSlice {
  const filterSince = <T>(list: T[] | undefined): T[] => {
    const arr = Array.isArray(list) ? list : [];
    if (effectiveSinceMs <= 0) return arr;
    return arr.filter((it) => {
      const ts = getRecordTimestampMs(it);
      return ts === 0 || ts >= effectiveSinceMs;
    });
  };

  const posOrders = (cloudDb.orders || []).filter((o) => {
    if (isOnlineStorefrontOrder(o)) return false;
    if (effectiveSinceMs <= 0) return true;
    return getRecordTimestampMs(o) >= effectiveSinceMs;
  });

  return {
    deletedSyncIds: cloudDb.settings?.deletedSyncIds || {},
    lastTransactionsResetAt: cloudDb.settings?.lastTransactionsResetAt || '',
    posExpenses: cloudDb.posExpenses || [],
    posShifts: filterSince(cloudDb.posShifts),
    posReturns: filterSince(cloudDb.posReturns),
    posOrders,
    supplyInvoices: cloudDb.supplyInvoices || [],
    supplierPayments: cloudDb.supplierPayments || [],
    supplyReturns: cloudDb.supplyReturns || [],
    treasuryTransactions: cloudDb.treasuryTransactions || [],
    inventoryAdjustments: filterSince(cloudDb.inventoryAdjustments),
    roastingBatches: filterSince(cloudDb.roastingBatches),
    warehouseTransfers: filterSince(cloudDb.warehouseTransfers),
    partnerWithdrawals: cloudDb.partnerWithdrawals || [],
    stockMovements: filterSince(cloudDb.stockMovements),
    inventoryBatches: filterSince(cloudDb.inventoryBatches),
    journalEntries: filterSince(cloudDb.journalEntries),
    expenseCategories: cloudDb.expenseCategories || [],
    suppliers: cloudDb.suppliers || [],
    coupons: cloudDb.coupons || [],
    promotions: cloudDb.promotions || cloudDb.flashPromotions || [],
    employees: cloudDb.employees || [],
    deliveryCompanies: cloudDb.deliveryCompanies || [],
    products: cloudDb.products || [],
    categories: cloudDb.categories || [],
    staffAccounts: cloudDb.staffAccounts || [],
    settingsUpdatedAt: cloudDb.settings?.settingsUpdatedAt || '',
    cloudSettings: extractSanitizedSettingsForPull(cloudDb.settings),
  };
}

export function hasPendingOperationalPullChanges(
  localDb: DatabaseSchema,
  slice?: CloudOperationalPullSlice,
  hadLocalChangesBeforePull = false
): boolean {
  if (!slice) return false;

  const cloudResetMs = Date.parse(slice.lastTransactionsResetAt || '') || 0;
  const localResetMs = Date.parse(localDb.settings?.lastTransactionsResetAt || '') || 0;
  if (cloudResetMs > localResetMs) return true;

  const localTombstones = localDb.settings?.deletedSyncIds || {};
  for (const [key, ts] of Object.entries(slice.deletedSyncIds || {})) {
    if (!localTombstones[key] || ts > localTombstones[key]) return true;
  }

  const checkDiff = <T extends { id: string }>(
    col: string,
    localArr: T[] | undefined,
    cloudArr: T[] | undefined
  ): boolean => {
    if (!Array.isArray(cloudArr)) return false;
    const localMap = new Map((localArr || []).map((x) => [x.id, x]));
    for (const item of cloudArr) {
      if (!item?.id) continue;
      if (isSyncIdDeleted(localTombstones, col, item.id, getRecordCreatedIso(item))) continue;
      const ex = localMap.get(item.id);
      if (!ex) return true;
      if (getRecordTimestampMs(item) > getRecordTimestampMs(ex)) return true;
      if ((item as unknown as IdRecord).reversed === true && (ex as unknown as IdRecord).reversed !== true) {
        return true;
      }
    }
    return false;
  };

  return (
    checkDiff('posExpenses', localDb.posExpenses, slice.posExpenses) ||
    checkDiff('treasuryTransactions', localDb.treasuryTransactions, slice.treasuryTransactions) ||
    checkDiff('supplyInvoices', localDb.supplyInvoices, slice.supplyInvoices) ||
    checkDiff('supplierPayments', localDb.supplierPayments, slice.supplierPayments) ||
    checkDiff('supplyReturns', localDb.supplyReturns, slice.supplyReturns) ||
    checkDiff('posShifts', localDb.posShifts, slice.posShifts) ||
    checkDiff('posReturns', localDb.posReturns, slice.posReturns) ||
    checkDiff('orders', localDb.orders, slice.posOrders) ||
    checkDiff('inventoryAdjustments', localDb.inventoryAdjustments, slice.inventoryAdjustments) ||
    checkDiff('roastingBatches', localDb.roastingBatches, slice.roastingBatches) ||
    checkDiff('warehouseTransfers', localDb.warehouseTransfers, slice.warehouseTransfers) ||
    checkDiff('partnerWithdrawals', localDb.partnerWithdrawals, slice.partnerWithdrawals) ||
    checkDiff('journalEntries', localDb.journalEntries, slice.journalEntries) ||
    checkDiff('stockMovements', localDb.stockMovements, slice.stockMovements) ||
    checkDiff('expenseCategories', localDb.expenseCategories, slice.expenseCategories) ||
    checkDiff('suppliers', localDb.suppliers, slice.suppliers) ||
    hasPendingCatalogOrStaffPullChanges(localDb, slice, hadLocalChangesBeforePull)
  );
}

function applyStockDeltaToProduct(localDb: DatabaseSchema, productId: string, qtyDelta: number): void {
  if (!qtyDelta || !Array.isArray(localDb.products)) return;
  const prod = localDb.products.find((p) => p.id === productId);
  if (!prod) return;
  const isUnit = prod.sellingMode === 'unit';
  const rawNext = (Number(prod.stockKg) || 0) + Number(qtyDelta);
  prod.stockKg = isUnit ? Math.round(rawNext) : Math.round(rawNext * 1000) / 1000;
  prod.inStock = prod.stockKg > 0;
  const activeWh = (localDb.warehouses || []).filter((w) => w.active !== false);
  if (activeWh.length === 1 && prod.warehouseStocks && typeof prod.warehouseStocks === 'object') {
    prod.warehouseStocks = { [activeWh[0].id]: prod.stockKg };
  }
}

export function applyCloudOperationalPullToLocalDb(
  localDb: DatabaseSchema,
  slice?: CloudOperationalPullSlice,
  opts?: { localLastPushAtIso?: string; hadLocalChangesBeforePull?: boolean }
): number {
  if (!slice) return 0;

  const mergedTombstones = mergeDeletedSyncIds(
    localDb.settings?.deletedSyncIds,
    slice.deletedSyncIds
  );
  const cloudResetMs = Date.parse(slice.lastTransactionsResetAt || '') || 0;
  const localResetMs = Date.parse(localDb.settings?.lastTransactionsResetAt || '') || 0;
  const effectiveResetMs = Math.max(cloudResetMs, localResetMs);
  const effectiveResetIso =
    cloudResetMs >= localResetMs
      ? slice.lastTransactionsResetAt || ''
      : localDb.settings?.lastTransactionsResetAt || '';

  if (localDb.settings) {
    localDb.settings.deletedSyncIds = mergedTombstones;
    if (effectiveResetIso) {
      localDb.settings.lastTransactionsResetAt = effectiveResetIso;
    }
  }

  let changes = 0;
  const mergeOp = <T extends { id: string }>(
    col: string,
    base: T[] | undefined,
    inc: T[] | undefined,
    sortDescending = true
  ): T[] => {
    const res = mergeCollectionBidirectional({
      collection: col,
      baseList: base,
      incomingList: inc,
      tombstones: mergedTombstones,
      resetCutoffMs: effectiveResetMs,
      preferIncomingOnTie: false,
      sortDescending,
    });
    changes += res.addedOrUpdatedCount;
    return res.merged;
  };

  localDb.posExpenses = mergeOp('posExpenses', localDb.posExpenses, slice.posExpenses);
  localDb.posShifts = mergeOp('posShifts', localDb.posShifts, slice.posShifts);
  localDb.posReturns = mergeOp('posReturns', localDb.posReturns, slice.posReturns);
  localDb.orders = mergeOp('orders', localDb.orders, slice.posOrders);
  localDb.supplyInvoices = mergeOp('supplyInvoices', localDb.supplyInvoices, slice.supplyInvoices);
  localDb.supplierPayments = mergeOp('supplierPayments', localDb.supplierPayments, slice.supplierPayments);
  localDb.supplyReturns = mergeOp('supplyReturns', localDb.supplyReturns, slice.supplyReturns);
  localDb.treasuryTransactions = mergeOp('treasuryTransactions', localDb.treasuryTransactions, slice.treasuryTransactions);
  localDb.inventoryAdjustments = mergeOp('inventoryAdjustments', localDb.inventoryAdjustments, slice.inventoryAdjustments);
  localDb.roastingBatches = mergeOp('roastingBatches', localDb.roastingBatches, slice.roastingBatches);
  localDb.warehouseTransfers = mergeOp('warehouseTransfers', localDb.warehouseTransfers, slice.warehouseTransfers);
  localDb.partnerWithdrawals = mergeOp('partnerWithdrawals', localDb.partnerWithdrawals, slice.partnerWithdrawals);
  localDb.journalEntries = mergeOp('journalEntries', localDb.journalEntries, slice.journalEntries);
  localDb.inventoryBatches = mergeOp('inventoryBatches', localDb.inventoryBatches, slice.inventoryBatches, false);
  localDb.expenseCategories = mergeOp('expenseCategories', localDb.expenseCategories, slice.expenseCategories, false);
  localDb.suppliers = mergeOp('suppliers', localDb.suppliers, slice.suppliers, false);
  localDb.coupons = mergeOp('coupons', localDb.coupons, slice.coupons, false);
  if (Array.isArray(slice.promotions)) {
    const mergedPromos = mergeOp('promotions', localDb.promotions, slice.promotions, false);
    localDb.promotions = mergedPromos;
    localDb.flashPromotions = structuredClone(mergedPromos);
  }
  localDb.employees = mergeOp('employees', localDb.employees, slice.employees, false);
  localDb.deliveryCompanies = mergeOp('deliveryCompanies', localDb.deliveryCompanies, slice.deliveryCompanies, false);
  localDb.stockMovements = mergeOp('stockMovements', localDb.stockMovements, slice.stockMovements);
  changes += applyCatalogAndStaffPullToLocalDb({
    localDb,
    slice,
    mergedTombstones,
    localLastPushAtIso: opts?.localLastPushAtIso,
    hadLocalChangesBeforePull: opts?.hadLocalChangesBeforePull,
  });

  return changes;
}

export function mergeLocalUnsyncedIntoBootstrapSnapshot(params: {
  cloudSnapshot: DatabaseSchema;
  localDb: DatabaseSchema;
  localMeta: {
    localRevision: number;
    lastPushedRevision: number;
    lastPushAt: string;
    bootstrapCompletedAt: string;
  };
  seedDb: DatabaseSchema;
}): { mergedSnapshot: DatabaseSchema; preservedRecordsCount: number } {
  const { cloudSnapshot, localDb, localMeta, seedDb } = params;
  const merged = structuredClone(cloudSnapshot);
  const tombstones = mergeDeletedSyncIds(
    merged.settings?.deletedSyncIds,
    localDb.settings?.deletedSyncIds
  );
  if (merged.settings) {
    merged.settings.deletedSyncIds = tombstones;
  }

  const cloudResetMs = Date.parse(merged.settings?.lastTransactionsResetAt || '') || 0;
  const lastPushMs = localMeta.lastPushAt ? Date.parse(localMeta.lastPushAt) || 0 : 0;
  // If previously pushed, only preserve local records created/updated after `lastPushAt - 10s`.
  // If never pushed (e.g. worked offline before first pairing), preserve ALL non-seed local records!
  const cutoffMs = Math.max(cloudResetMs, lastPushMs > 0 ? Math.max(0, lastPushMs - 10_000) : 0);

  let preservedRecordsCount = 0;

  const preserveOperational = <T extends { id: string }>(
    col: keyof DatabaseSchema & string,
    sortDescending = true
  ) => {
    const seedIds = new Set(
      ((seedDb[col] as unknown as Array<{ id?: string }>) || [])
        .map((x) => x?.id)
        .filter((x): x is string => Boolean(x))
    );
    const cloudList = ((merged[col] as unknown as T[]) || []).filter(
      (item) => !isSyncIdDeleted(tombstones, col, item?.id, getRecordCreatedIso(item))
    );
    const cloudIds = new Set(cloudList.map((x) => x.id));
    const localList = (localDb[col] as unknown as T[]) || [];

    const extras: T[] = [];
    for (const item of localList) {
      if (!item?.id || cloudIds.has(item.id) || seedIds.has(item.id)) continue;
      if (isSyncIdDeleted(tombstones, col, item.id, getRecordCreatedIso(item))) continue;
      const ts = getRecordTimestampMs(item);
      if (cutoffMs > 0 && ts > 0 && ts < cutoffMs) continue;
      extras.push(structuredClone(item));
      preservedRecordsCount += 1;
    }

    if (extras.length > 0 || cloudList.length !== ((merged[col] as unknown as T[]) || []).length) {
      const next = [...extras, ...cloudList];
      if (sortDescending) {
        next.sort((a, b) => getRecordTimestampMs(b) - getRecordTimestampMs(a));
      }
      (merged as unknown as Record<string, unknown>)[col] = next;
    }
    return extras;
  };

  preserveOperational('posExpenses');
  preserveOperational('orders');
  preserveOperational('posShifts');
  preserveOperational('posReturns');
  preserveOperational('treasuryTransactions');
  preserveOperational('supplyInvoices');
  preserveOperational('supplierPayments');
  preserveOperational('supplyReturns');
  preserveOperational('inventoryAdjustments');
  preserveOperational('roastingBatches');
  preserveOperational('warehouseTransfers');
  preserveOperational('partnerWithdrawals');
  preserveOperational('journalEntries');
  preserveOperational('inventoryBatches', false);
  preserveOperational('auditLogs');
  preserveOperational('expenseCategories', false);
  preserveOperational('suppliers', false);

  // Re-apply stock delta for any preserved offline non-opening local stock movements
  const preservedMovements = preserveOperational<{
    id: string;
    productId: string;
    movementType?: string;
    qtyDelta: number;
  }>('stockMovements');
  for (const mv of preservedMovements) {
    if (mv.movementType === 'opening_balance') continue;
    applyStockDeltaToProduct(merged, mv.productId, Number(mv.qtyDelta) || 0);
  }

  // Preserve newly registered local VIP members by phone
  const seedPhones = new Set((seedDb.vipMembers || []).map((v) => v?.phone).filter(Boolean));
  const cloudPhones = new Set((merged.vipMembers || []).map((v) => v?.phone).filter(Boolean));
  for (const vip of localDb.vipMembers || []) {
    if (!vip?.phone || cloudPhones.has(vip.phone) || seedPhones.has(vip.phone)) continue;
    const ts = getRecordTimestampMs(vip);
    if (cutoffMs > 0 && ts > 0 && ts < cutoffMs) continue;
    if (!Array.isArray(merged.vipMembers)) merged.vipMembers = [];
    merged.vipMembers.push(structuredClone(vip));
    cloudPhones.add(vip.phone);
    preservedRecordsCount += 1;
  }

  // Merge sequences & idempotency keys so offline IDs never collide
  const nextSeq: Record<string, number> = { ...(merged.sequences || {}) };
  for (const [k, v] of Object.entries(localDb.sequences || {})) {
    nextSeq[k] = Math.max(Number(nextSeq[k]) || 0, Number(v) || 0);
  }
  merged.sequences = nextSeq;
  merged.idempotencyKeys = {
    ...(merged.idempotencyKeys || {}),
    ...(localDb.idempotencyKeys || {}),
  };

  return { mergedSnapshot: merged, preservedRecordsCount };
}
