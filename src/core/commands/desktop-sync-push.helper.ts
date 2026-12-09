/**
 * Cloud Push Reconciliation Engine (`src/core/commands/desktop-sync-push.helper.ts`)
 *
 * Merges Desktop Hub push batches into Cloud PostgreSQL without wiping Cloud/Web-Admin
 * or sibling-Desktop operational records (Expenses, Shifts, Treasury, Supply, Returns,
 * Stock Adjustments, Roasting, GL), while honoring explicit deletion tombstones and resets.
 */

import type { CartItem, DatabaseSchema, Product } from '@/types/store';
import { depletePosItemsStock } from './sale-items.helper';
import {
  applyCmsSnapshotToDb,
  DesktopPushPayload,
  extractCmsSnapshot,
  isOnlineStorefrontOrder,
  mergeDeletedSyncIds,
} from './desktop-sync-types.helper';
import {
  getRecordTimestampMs,
  mergeCollectionBidirectional,
  mergeMasterCollectionOnPush,
} from './desktop-sync-merge.helper';

function mergeById<T extends { id: string }>(existing: T[] | undefined, incoming: T[] | undefined): T[] {
  const map = new Map<string, T>();
  for (const item of existing || []) if (item?.id) map.set(item.id, item);
  for (const item of incoming || []) if (item?.id) map.set(item.id, structuredClone(item));
  return Array.from(map.values());
}

export function applyDesktopPushBatchToCloud(
  cloudDb: DatabaseSchema,
  push: DesktopPushPayload
): {
  syncedAt: string;
  inFlightOnlineOrdersPreserved: number;
  cloudCmsPreserved: boolean;
  productsCount: number;
  ordersCount: number;
} {
  const nowIso = new Date().toISOString();
  const preservedSecret = cloudDb.settings?.desktopBackupSecret;
  const cloudCms = extractCmsSnapshot(cloudDb);
  const cloudCmsIsNewer = Boolean(
    cloudCms?.cmsUpdatedAt &&
      (!push.cmsUpdatedAt || Date.parse(cloudCms.cmsUpdatedAt) > Date.parse(push.cmsUpdatedAt))
  );

  const mergedTombstones = mergeDeletedSyncIds(
    cloudDb.settings?.deletedSyncIds,
    push.settings?.deletedSyncIds
  );
  const cloudResetMs = Date.parse(cloudDb.settings?.lastTransactionsResetAt || '') || 0;
  const pushResetMs = Date.parse(push.settings?.lastTransactionsResetAt || '') || 0;
  const effectiveResetMs = Math.max(cloudResetMs, pushResetMs);
  const effectiveResetIso =
    pushResetMs >= cloudResetMs
      ? push.settings?.lastTransactionsResetAt || ''
      : cloudDb.settings?.lastTransactionsResetAt || '';

  const isLegacyFullReset = false;

  // Race Guard: identify online orders & non-online stock movements created on Cloud AFTER Desktop's last Pull
  const lastPullMs = push.lastPullAt ? Date.parse(push.lastPullAt) || 0 : 0;
  const inFlightCutoffMs = lastPullMs > 0 ? lastPullMs - 5_000 : 0;
  const incomingOrderIds = new Set((push.orders || []).map((o) => o.id));
  const incomingOrderNumbers = new Set((push.orders || []).map((o) => o.orderNumber));
  const inFlightCloudOrders = (cloudDb.orders || []).filter((o) => {
    if (!isOnlineStorefrontOrder(o)) return false;
    if (incomingOrderIds.has(o.id) || incomingOrderNumbers.has(o.orderNumber)) return false;
    if (inFlightCutoffMs <= 0) return true;
    return (Date.parse(o.createdAt || '') || 0) >= inFlightCutoffMs;
  });

  const inFlightOrderRefs = new Set<string>();
  for (const ord of inFlightCloudOrders) {
    if (ord.id) inFlightOrderRefs.add(ord.id);
    if (ord.orderNumber) {
      inFlightOrderRefs.add(ord.orderNumber);
      inFlightOrderRefs.add(`${ord.orderNumber}-UPSELL`);
      inFlightOrderRefs.add(`${ord.orderNumber}-INFLIGHT`);
    }
  }
  const pushMovementIds = new Set((push.stockMovements || []).map((m) => m.id));
  const inFlightNonOnlineMovements = isLegacyFullReset
    ? []
    : (cloudDb.stockMovements || []).filter((mv) => {
        if (!mv?.id || pushMovementIds.has(mv.id)) return false;
        if (
          mv.movementType === 'opening_balance' ||
          mv.movementType === 'online_sale_out' ||
          (mv.referenceId ? inFlightOrderRefs.has(mv.referenceId) : false)
        ) {
          return false;
        }
        const ts = getRecordTimestampMs(mv);
        if (effectiveResetMs > 0 && ts > 0 && ts < effectiveResetMs) return false;
        return inFlightCutoffMs > 0 && ts >= inFlightCutoffMs;
      });

  const existingReviewsMap = new Map<string, NonNullable<Product['reviews']>>();
  const cloudProductsBeforePush = new Map<string, Product>();
  for (const p of cloudDb.products || []) {
    cloudProductsBeforePush.set(p.id, p);
    if (Array.isArray(p.reviews) && p.reviews.length > 0) existingReviewsMap.set(p.id, p.reviews);
  }
  const existingCloudMovementIds = new Set((cloudDb.stockMovements || []).map((m) => m.id));
  const cloudNewerProductIds = new Set<string>();
  for (const pushProd of push.products || []) {
    const cloudProd = pushProd?.id ? cloudProductsBeforePush.get(pushProd.id) : undefined;
    if (cloudProd && getRecordTimestampMs(cloudProd) > getRecordTimestampMs(pushProd)) {
      cloudNewerProductIds.add(pushProd.id);
    }
  }

  cloudDb.categories = mergeMasterCollectionOnPush(
    'categories',
    cloudDb.categories,
    push.categories,
    mergedTombstones
  );
  const mergedProducts = mergeMasterCollectionOnPush(
    'products',
    cloudDb.products,
    push.products,
    mergedTombstones
  );
  cloudDb.products = mergedProducts.map((prod) => {
    const cloudRevs = existingReviewsMap.get(prod.id);
    if (!cloudRevs || cloudRevs.length === 0) return prod;
    const seen = new Set((prod.reviews || []).map((r) => r.id));
    const mergedRevs = [...(prod.reviews || [])];
    for (const r of cloudRevs) {
      if (r?.id && !seen.has(r.id)) {
        mergedRevs.unshift(structuredClone(r));
        seen.add(r.id);
      }
    }
    return {
      ...prod,
      reviews: mergedRevs,
      reviewsCount: Math.max(prod.reviewsCount || 0, mergedRevs.length),
    };
  });
  cloudDb.coupons = mergeMasterCollectionOnPush('coupons', cloudDb.coupons, push.coupons, mergedTombstones);
  const nextPromos = mergeMasterCollectionOnPush(
    'promotions',
    cloudDb.promotions,
    push.promotions,
    mergedTombstones
  );
  cloudDb.promotions = nextPromos;
  cloudDb.flashPromotions = structuredClone(nextPromos);
  cloudDb.warehouses = mergeMasterCollectionOnPush(
    'warehouses',
    cloudDb.warehouses,
    push.warehouses,
    mergedTombstones
  );
  cloudDb.bomRecipes = mergeMasterCollectionOnPush(
    'bomRecipes',
    cloudDb.bomRecipes,
    push.bomRecipes,
    mergedTombstones
  );
  cloudDb.prepMethods = mergeMasterCollectionOnPush(
    'prepMethods',
    cloudDb.prepMethods,
    push.prepMethods,
    mergedTombstones
  );
  cloudDb.productAddons = mergeMasterCollectionOnPush(
    'productAddons',
    cloudDb.productAddons,
    push.productAddons,
    mergedTombstones
  );
  cloudDb.deliveryCompanies = mergeMasterCollectionOnPush(
    'deliveryCompanies',
    cloudDb.deliveryCompanies,
    push.deliveryCompanies,
    mergedTombstones
  );
  cloudDb.suppliers = mergeMasterCollectionOnPush(
    'suppliers',
    cloudDb.suppliers,
    push.suppliers,
    mergedTombstones
  );
  cloudDb.employees = mergeMasterCollectionOnPush(
    'employees',
    cloudDb.employees,
    push.employees,
    mergedTombstones
  );
  cloudDb.diningHalls = mergeMasterCollectionOnPush(
    'diningHalls',
    cloudDb.diningHalls,
    push.diningHalls,
    mergedTombstones
  );
  cloudDb.expenseCategories = mergeMasterCollectionOnPush(
    'expenseCategories',
    cloudDb.expenseCategories,
    push.expenseCategories,
    mergedTombstones
  );
  if (Array.isArray(push.staffAccounts)) {
    cloudDb.staffAccounts = mergeMasterCollectionOnPush(
      'staffAccounts',
      cloudDb.staffAccounts,
      push.staffAccounts,
      mergedTombstones
    );
  }

  const cloudSettingsTs = Date.parse(cloudDb.settings?.settingsUpdatedAt || '') || 0;
  const pushSettingsTs = Date.parse(push.settings?.settingsUpdatedAt || '') || 0;
  const baseMergedSettings =
    cloudSettingsTs > pushSettingsTs
      ? { ...structuredClone(push.settings), ...structuredClone(cloudDb.settings) }
      : { ...cloudDb.settings, ...structuredClone(push.settings) };

  cloudDb.settings = {
    ...baseMergedSettings,
    ...(preservedSecret ? { desktopBackupSecret: preservedSecret } : {}),
    deletedSyncIds: mergedTombstones,
    ...(effectiveResetIso ? { lastTransactionsResetAt: effectiveResetIso } : {}),
    lastDesktopSyncAt: nowIso,
    lastDesktopHubVersion: push.hubVersion || '2.1.0',
    desktopHubPairedAt: cloudDb.settings?.desktopHubPairedAt || nowIso,
  };
  if (cloudCmsIsNewer && cloudCms) {
    applyCmsSnapshotToDb(cloudDb, cloudCms);
  } else if (Array.isArray(push.shippingRates)) {
    cloudDb.shippingRates = structuredClone(push.shippingRates);
  }

  if (isLegacyFullReset) {
    cloudDb.orders = structuredClone(inFlightCloudOrders);
    cloudDb.posShifts = [];
    cloudDb.posExpenses = [];
    cloudDb.posReturns = [];
    cloudDb.supplyInvoices = [];
    cloudDb.supplierPayments = [];
    cloudDb.supplyReturns = [];
    cloudDb.treasuryTransactions = [];
    cloudDb.inventoryAdjustments = [];
    cloudDb.warehouseTransfers = [];
    cloudDb.partnerWithdrawals = [];
    cloudDb.roastingBatches = [];
    cloudDb.stockMovements = [];
    cloudDb.inventoryBatches = [];
    cloudDb.journalEntries = [];
  } else {
    const mergeCloudOp = <T extends { id: string }>(
      col: string,
      base: T[] | undefined,
      inc: T[] | undefined,
      sortDescending = true
    ): T[] =>
      mergeCollectionBidirectional({
        collection: col,
        baseList: base,
        incomingList: inc,
        tombstones: mergedTombstones,
        resetCutoffMs: effectiveResetMs,
        preferIncomingOnTie: true,
        sortDescending,
      }).merged;

    const mergedOrders = mergeCloudOp('orders', cloudDb.orders, push.orders);
    const mergedOrderIds = new Set(mergedOrders.map((o) => o.id));
    for (const inFlight of inFlightCloudOrders) {
      if (inFlight?.id && !mergedOrderIds.has(inFlight.id)) {
        mergedOrders.unshift(structuredClone(inFlight));
      }
    }
    cloudDb.orders = mergedOrders.sort(
      (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
    );

    cloudDb.posShifts = mergeCloudOp('posShifts', cloudDb.posShifts, push.posShifts);
    cloudDb.posExpenses = mergeCloudOp('posExpenses', cloudDb.posExpenses, push.posExpenses);
    cloudDb.posReturns = mergeCloudOp('posReturns', cloudDb.posReturns, push.posReturns);
    cloudDb.supplyInvoices = mergeCloudOp('supplyInvoices', cloudDb.supplyInvoices, push.supplyInvoices);
    cloudDb.supplierPayments = mergeCloudOp(
      'supplierPayments',
      cloudDb.supplierPayments,
      push.supplierPayments
    );
    cloudDb.supplyReturns = mergeCloudOp('supplyReturns', cloudDb.supplyReturns, push.supplyReturns);
    cloudDb.treasuryTransactions = mergeCloudOp(
      'treasuryTransactions',
      cloudDb.treasuryTransactions,
      push.treasuryTransactions
    );
    cloudDb.inventoryAdjustments = mergeCloudOp(
      'inventoryAdjustments',
      cloudDb.inventoryAdjustments,
      push.inventoryAdjustments
    );
    cloudDb.warehouseTransfers = mergeCloudOp(
      'warehouseTransfers',
      cloudDb.warehouseTransfers,
      push.warehouseTransfers
    );
    cloudDb.partnerWithdrawals = mergeCloudOp(
      'partnerWithdrawals',
      cloudDb.partnerWithdrawals,
      push.partnerWithdrawals
    );
    cloudDb.roastingBatches = mergeCloudOp('roastingBatches', cloudDb.roastingBatches, push.roastingBatches);
    cloudDb.stockMovements = mergeCloudOp('stockMovements', cloudDb.stockMovements, push.stockMovements);
    cloudDb.inventoryBatches = mergeCloudOp(
      'inventoryBatches',
      cloudDb.inventoryBatches,
      push.inventoryBatches,
      false
    );
    cloudDb.journalEntries = mergeCloudOp('journalEntries', cloudDb.journalEntries, push.journalEntries);
  }
  cloudDb.auditLogs = mergeById(cloudDb.auditLogs, push.auditLogs).slice(0, 2000);

  const vipMap = new Map<string, NonNullable<DatabaseSchema['vipMembers']>[number]>();
  for (const m of cloudDb.vipMembers || []) {
    if (!m?.phone || isLegacyFullReset) continue;
    const mTs =
      Date.parse(
        (m as { joinedAt?: string; createdAt?: string }).joinedAt ||
          (m as { createdAt?: string }).createdAt ||
          ''
      ) || 0;
    if (effectiveResetMs > 0 && mTs > 0 && mTs < effectiveResetMs) continue;
    vipMap.set(m.phone, m);
  }
  for (const m of push.vipMembers || []) {
    if (!m?.phone) continue;
    const prev = vipMap.get(m.phone);
    vipMap.set(m.phone, {
      ...structuredClone(m),
      ...(!m.pinHash && prev?.pinHash ? { pinHash: prev.pinHash } : {}),
    });
  }
  cloudDb.vipMembers = Array.from(vipMap.values());

  if (isLegacyFullReset) {
    cloudDb.sequences = {};
    cloudDb.idempotencyKeys = {};
  } else {
    const nextSeq: Record<string, number> = { ...(cloudDb.sequences || {}) };
    for (const [k, v] of Object.entries(push.sequences || {})) {
      nextSeq[k] = Math.max(Number(nextSeq[k]) || 0, Number(v) || 0);
    }
    cloudDb.sequences = nextSeq;
    cloudDb.idempotencyKeys = { ...(cloudDb.idempotencyKeys || {}), ...(push.idempotencyKeys || {}) };
  }

  // Re-apply stock deduction for in-flight Cloud online orders & in-flight Cloud non-online stock movements
  for (const inFlight of inFlightCloudOrders) {
    if (
      inFlight.status !== 'cancelled' &&
      inFlight.status !== 'delivery_failed' &&
      !inFlight.inventoryReversed &&
      Array.isArray(inFlight.items) &&
      inFlight.items.length > 0
    ) {
      depletePosItemsStock(
        cloudDb,
        inFlight.items as CartItem[],
        [],
        inFlight.warehouseId || 'wh-pos',
        `${inFlight.orderNumber}-INFLIGHT`,
        'cloud_race_guard'
      );
    }
  }
  for (const mv of inFlightNonOnlineMovements) {
    const prod = (cloudDb.products || []).find((p) => p.id === mv.productId);
    if (!prod || !mv.qtyDelta) continue;
    const isU = prod.sellingMode === 'unit';
    const nextQty = (Number(prod.stockKg) || 0) + Number(mv.qtyDelta);
    prod.stockKg = isU ? Math.round(nextQty) : Math.round(nextQty * 1000) / 1000;
    prod.inStock = prod.stockKg > 0;
  }

  // If Cloud kept a newer product edit (`cloudTs > pushTs`), also apply any newly pushed Desktop stock movements for it
  if (cloudNewerProductIds.size > 0) {
    for (const mv of push.stockMovements || []) {
      if (!mv?.id || existingCloudMovementIds.has(mv.id) || mv.movementType === 'opening_balance') {
        continue;
      }
      if (!cloudNewerProductIds.has(mv.productId) || !mv.qtyDelta) continue;
      const prod = (cloudDb.products || []).find((p) => p.id === mv.productId);
      if (!prod) continue;
      const isU = prod.sellingMode === 'unit';
      const nextQty = (Number(prod.stockKg) || 0) + Number(mv.qtyDelta);
      prod.stockKg = isU ? Math.round(nextQty) : Math.round(nextQty * 1000) / 1000;
      prod.inStock = prod.stockKg > 0;
    }
  }

  return {
    syncedAt: nowIso,
    inFlightOnlineOrdersPreserved: inFlightCloudOrders.length,
    cloudCmsPreserved: cloudCmsIsNewer,
    productsCount: cloudDb.products.length,
    ordersCount: cloudDb.orders.length,
  };
}
