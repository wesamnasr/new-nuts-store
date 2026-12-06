/**
 * Local-First Desktop Hub <-> Cloud Bidirectional Sync Engine (`src/core/commands/desktop-sync.helper.ts`)
 *
 * Single-Master Ownership Matrix (0% Conflicts):
 *  - Shop PC (Desktop Hub): Master of Catalog, Prices, Barcodes, PLUs, Promos, Coupons, Staff,
 *    POS Sales/Returns, Shifts, Expenses, Supply, Stocktake, Roasting, Treasury, GL.
 *  - Cloud (`hafsahnuts.com` + Neon): Master of incoming Online Storefront Orders, Upsells,
 *    Customer Reviews, Online VIP signups + Read-Only Mobile Monitor + Storefront CMS (`cmsUpdatedAt`).
 */

import type { CartItem, DatabaseSchema, Order, Product } from '@/types/store';
import { depletePosItemsStock } from './sale-items.helper';
import {
  awardPendingVipCashback,
  reapplyOrderEffects,
  reverseOrderEffects,
} from '@/lib/order-reversal';
import { recordOrderElectronicTreasury } from '@/lib/treasury';
import { postSaleOrderJournal } from '@/lib/journal-engine';
import { recalculateProductRating } from '@/lib/reviews';
import {
  applyCmsSnapshotToDb,
  CloudPullPayload,
  DesktopPushPayload,
  extractCmsSnapshot,
  getOrderTimestampMs,
  isOnlineStorefrontOrder,
} from './desktop-sync-types.helper';

export * from './desktop-sync-types.helper';

export function buildCloudPullPayloadForDesktop(
  cloudDb: DatabaseSchema,
  sinceIso?: string
): CloudPullPayload {
  const sinceMs = sinceIso ? Date.parse(sinceIso) : 0;
  const effectiveSince = Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs - 60_000 : 0;

  const onlineOrders = (cloudDb.orders || []).filter((o) => {
    if (!isOnlineStorefrontOrder(o)) return false;
    if (effectiveSince <= 0) return true;
    return getOrderTimestampMs(o) >= effectiveSince;
  });

  const productReviews = (cloudDb.products || [])
    .filter((p) => Array.isArray(p.reviews) && p.reviews.length > 0)
    .map((p) => ({
      productId: p.id,
      reviews: p.reviews || [],
      rating: p.rating,
      reviewsCount: p.reviewsCount,
    }));

  return {
    serverNow: new Date().toISOString(),
    onlineOrders,
    productReviews,
    vipMembers: cloudDb.vipMembers || [],
    cmsSnapshot: extractCmsSnapshot(cloudDb),
  };
}

export function hasPendingCloudPullChanges(
  localDb: DatabaseSchema,
  pull: CloudPullPayload
): boolean {
  const localOrders = localDb.orders || [];
  for (const inc of pull.onlineOrders || []) {
    if (!inc?.id) continue;
    const existing = localOrders.find(
      (o) => o.id === inc.id || o.orderNumber === inc.orderNumber
    );
    if (!existing) return true;
    if (inc.upsellAdded && !existing.upsellAdded) return true;
    if (getOrderTimestampMs(inc) > getOrderTimestampMs(existing)) return true;
  }

  const cloudCmsTs = pull.cmsSnapshot?.cmsUpdatedAt || '';
  const localCmsTs = localDb.settings?.cmsUpdatedAt || '';
  if (cloudCmsTs && (!localCmsTs || Date.parse(cloudCmsTs) > Date.parse(localCmsTs))) {
    return true;
  }

  for (const revBundle of pull.productReviews || []) {
    const prod = (localDb.products || []).find((p) => p.id === revBundle.productId);
    if (!prod) continue;
    const seen = new Set((prod.reviews || []).map((r) => r.id));
    if ((revBundle.reviews || []).some((r) => r?.id && !seen.has(r.id))) return true;
  }

  const localPhones = new Map((localDb.vipMembers || []).map((m) => [m.phone, m]));
  for (const incVip of pull.vipMembers || []) {
    if (!incVip?.phone) continue;
    const existing = localPhones.get(incVip.phone);
    if (!existing || (!existing.pinHash && Boolean(incVip.pinHash))) return true;
  }

  return false;
}

function ensureOnlineSaleJournalOnce(db: DatabaseSchema, order: Order): void {
  if (order.status !== 'delivered') return;
  const alreadyPosted = (db.journalEntries || []).some(
    (je) =>
      (je.referenceType === 'online_sale_delivered' || je.referenceType === 'pos_sale') &&
      je.referenceId === order.orderNumber
  );
  if (!alreadyPosted) {
    awardPendingVipCashback(db, order);
    recordOrderElectronicTreasury(db, order, 'cloud_sync');
    postSaleOrderJournal(db, order, 'cloud_sync');
  }
}

export function applyCloudPullToLocalDb(
  localDb: DatabaseSchema,
  pull: CloudPullPayload
): {
  newlyPulledOnlineOrders: Array<{ id: string; orderNumber: string; customerName: string; total: number }>;
  updatedOnlineOrdersCount: number;
  cmsApplied: boolean;
  reviewsMergedCount: number;
} {
  if (!Array.isArray(localDb.orders)) localDb.orders = [];
  if (!localDb.idempotencyKeys || typeof localDb.idempotencyKeys !== 'object') {
    localDb.idempotencyKeys = {};
  }

  const newlyPulledOnlineOrders: Array<{
    id: string;
    orderNumber: string;
    customerName: string;
    total: number;
  }> = [];
  let updatedOnlineOrdersCount = 0;

  for (const incoming of pull.onlineOrders || []) {
    if (!incoming?.id) continue;
    const existing = localDb.orders.find(
      (o) => o.id === incoming.id || o.orderNumber === incoming.orderNumber
    );

    if (!existing) {
      const idemKey = `cloud_online:${incoming.id}`;
      const cloned = structuredClone(incoming);
      cloned.orderSource = 'online';
      localDb.orders.unshift(cloned);

      if (
        !localDb.idempotencyKeys[idemKey] &&
        cloned.status !== 'cancelled' &&
        cloned.status !== 'delivery_failed' &&
        !cloned.inventoryReversed
      ) {
        depletePosItemsStock(
          localDb,
          cloned.items || [],
          [],
          cloned.warehouseId || 'wh-pos',
          cloned.orderNumber,
          'cloud_sync'
        );
        localDb.idempotencyKeys[idemKey] = {
          referenceId: cloned.id,
          referenceNumber: cloned.orderNumber,
          scope: 'cloud_online_pull',
          createdAt: new Date().toISOString(),
        };
      }
      ensureOnlineSaleJournalOnce(localDb, cloned);
      newlyPulledOnlineOrders.push({
        id: cloned.id,
        orderNumber: cloned.orderNumber,
        customerName: cloned.customerName,
        total: cloned.total,
      });
      continue;
    }

    if (incoming.upsellAdded && !existing.upsellAdded && Array.isArray(incoming.items)) {
      const existingItemIds = new Set((existing.items || []).map((it) => it.cartItemId));
      const extraItems = incoming.items.filter((it) => !existingItemIds.has(it.cartItemId));
      if (extraItems.length > 0 && !existing.inventoryReversed) {
        depletePosItemsStock(
          localDb,
          extraItems,
          [],
          existing.warehouseId || 'wh-pos',
          `${existing.orderNumber}-UPSELL`,
          'cloud_sync'
        );
        existing.items = [...(existing.items || []), ...structuredClone(extraItems)];
        existing.subtotal = incoming.subtotal;
        existing.total = incoming.total;
        existing.upsellAdded = true;
        updatedOnlineOrdersCount += 1;
      }
    }

    if (getOrderTimestampMs(incoming) > getOrderTimestampMs(existing)) {
      const prevStatus = existing.status;
      if (incoming.status !== prevStatus) {
        if (
          (incoming.status === 'cancelled' || incoming.status === 'delivery_failed') &&
          prevStatus !== 'cancelled' &&
          prevStatus !== 'delivery_failed' &&
          !existing.inventoryReversed
        ) {
          reverseOrderEffects(localDb, existing);
        } else if (
          incoming.status !== 'cancelled' &&
          incoming.status !== 'delivery_failed' &&
          (prevStatus === 'cancelled' || prevStatus === 'delivery_failed') &&
          existing.inventoryReversed
        ) {
          reapplyOrderEffects(localDb, existing);
        }
        existing.status = incoming.status;
      }
      existing.statusUpdatedAt =
        incoming.statusUpdatedAt || incoming.deliveredAt || existing.statusUpdatedAt;
      if (incoming.deliveredAt) existing.deliveredAt = incoming.deliveredAt;
      if (incoming.riderId !== undefined) existing.riderId = incoming.riderId;
      if (incoming.riderName !== undefined) existing.riderName = incoming.riderName;
      if (incoming.riderNotes !== undefined) existing.riderNotes = incoming.riderNotes;
      if (incoming.notes !== undefined) existing.notes = incoming.notes;
      ensureOnlineSaleJournalOnce(localDb, existing);
      updatedOnlineOrdersCount += 1;
    }
  }

  let cmsApplied = false;
  const cloudCmsTs = pull.cmsSnapshot?.cmsUpdatedAt || '';
  const localCmsTs = localDb.settings?.cmsUpdatedAt || '';
  if (cloudCmsTs && (!localCmsTs || Date.parse(cloudCmsTs) > Date.parse(localCmsTs))) {
    applyCmsSnapshotToDb(localDb, pull.cmsSnapshot!);
    cmsApplied = true;
  }

  let reviewsMergedCount = 0;
  for (const revBundle of pull.productReviews || []) {
    const prod = (localDb.products || []).find((p) => p.id === revBundle.productId);
    if (!prod) continue;
    const existingIds = new Set((prod.reviews || []).map((r) => r.id));
    for (const r of revBundle.reviews || []) {
      if (!r?.id || existingIds.has(r.id)) continue;
      if (!Array.isArray(prod.reviews)) prod.reviews = [];
      const recalc = recalculateProductRating(prod.rating || 5, prod.reviewsCount || 0, r.rating);
      prod.reviews.unshift(structuredClone(r));
      prod.rating = recalc.newRating;
      prod.reviewsCount = recalc.newCount;
      existingIds.add(r.id);
      reviewsMergedCount += 1;
    }
  }

  if (!Array.isArray(localDb.vipMembers)) localDb.vipMembers = [];
  const localPhones = new Map(localDb.vipMembers.map((m) => [m.phone, m]));
  for (const incVip of pull.vipMembers || []) {
    if (!incVip?.phone) continue;
    const existingVip = localPhones.get(incVip.phone);
    if (!existingVip) {
      localDb.vipMembers.push(structuredClone(incVip));
      localPhones.set(incVip.phone, incVip);
    } else if (!existingVip.pinHash && incVip.pinHash) {
      existingVip.pinHash = incVip.pinHash;
    }
  }

  return { newlyPulledOnlineOrders, updatedOnlineOrdersCount, cmsApplied, reviewsMergedCount };
}

export function buildDesktopPushPayload(
  localDb: DatabaseSchema,
  hubVersion = '2.0.0'
): DesktopPushPayload {
  const safeSettings = structuredClone(localDb.settings);
  delete safeSettings.desktopBackupSecret;
  return {
    hubVersion,
    pushedAt: new Date().toISOString(),
    cmsUpdatedAt: localDb.settings?.cmsUpdatedAt || '',
    settings: safeSettings,
    categories: localDb.categories || [],
    products: localDb.products || [],
    shippingRates: localDb.shippingRates || [],
    coupons: localDb.coupons || [],
    promotions: localDb.promotions || localDb.flashPromotions || [],
    orders: localDb.orders || [],
    vipMembers: localDb.vipMembers || [],
    posShifts: localDb.posShifts || [],
    posExpenses: localDb.posExpenses || [],
    posReturns: localDb.posReturns || [],
    supplyInvoices: localDb.supplyInvoices || [],
    supplierPayments: localDb.supplierPayments || [],
    supplyReturns: localDb.supplyReturns || [],
    treasuryTransactions: localDb.treasuryTransactions || [],
    staffAccounts: localDb.staffAccounts || [],
    inventoryAdjustments: localDb.inventoryAdjustments || [],
    auditLogs: localDb.auditLogs || [],
    warehouses: localDb.warehouses || [],
    warehouseTransfers: localDb.warehouseTransfers || [],
    bomRecipes: localDb.bomRecipes || [],
    prepMethods: localDb.prepMethods || [],
    productAddons: localDb.productAddons || [],
    deliveryCompanies: localDb.deliveryCompanies || [],
    suppliers: localDb.suppliers || [],
    employees: localDb.employees || [],
    diningHalls: localDb.diningHalls || [],
    expenseCategories: localDb.expenseCategories || [],
    partnerWithdrawals: localDb.partnerWithdrawals || [],
    roastingBatches: localDb.roastingBatches || [],
    stockMovements: localDb.stockMovements || [],
    inventoryBatches: localDb.inventoryBatches || [],
    journalEntries: localDb.journalEntries || [],
    sequences: localDb.sequences || {},
    idempotencyKeys: localDb.idempotencyKeys || {},
  };
}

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

  // Race Guard: detect online orders placed on Cloud in the milliseconds between Pull and Push
  const incomingOrderIds = new Set((push.orders || []).map((o) => o.id));
  const incomingOrderNumbers = new Set((push.orders || []).map((o) => o.orderNumber));
  const inFlightCloudOrders = (cloudDb.orders || []).filter(
    (o) =>
      isOnlineStorefrontOrder(o) &&
      !incomingOrderIds.has(o.id) &&
      !incomingOrderNumbers.has(o.orderNumber)
  );

  const existingReviewsMap = new Map<string, NonNullable<Product['reviews']>>();
  for (const p of cloudDb.products || []) {
    if (Array.isArray(p.reviews) && p.reviews.length > 0) existingReviewsMap.set(p.id, p.reviews);
  }

  cloudDb.categories = structuredClone(push.categories || []);
  cloudDb.products = structuredClone(push.products || []).map((prod) => {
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
  cloudDb.coupons = structuredClone(push.coupons || []);
  cloudDb.promotions = structuredClone(push.promotions || []);
  cloudDb.flashPromotions = structuredClone(push.promotions || []);
  cloudDb.warehouses = structuredClone(push.warehouses || []);
  cloudDb.bomRecipes = structuredClone(push.bomRecipes || []);
  cloudDb.prepMethods = structuredClone(push.prepMethods || []);
  cloudDb.productAddons = structuredClone(push.productAddons || []);
  cloudDb.deliveryCompanies = structuredClone(push.deliveryCompanies || []);
  cloudDb.suppliers = structuredClone(push.suppliers || []);
  cloudDb.employees = structuredClone(push.employees || []);
  cloudDb.diningHalls = structuredClone(push.diningHalls || []);
  cloudDb.expenseCategories = structuredClone(push.expenseCategories || []);
  if (Array.isArray(push.staffAccounts) && push.staffAccounts.length > 0) {
    cloudDb.staffAccounts = structuredClone(push.staffAccounts);
  }

  cloudDb.settings = {
    ...cloudDb.settings,
    ...structuredClone(push.settings),
    ...(preservedSecret ? { desktopBackupSecret: preservedSecret } : {}),
    lastDesktopSyncAt: nowIso,
    lastDesktopHubVersion: push.hubVersion || '2.0.0',
    desktopHubPairedAt: cloudDb.settings?.desktopHubPairedAt || nowIso,
  };
  if (cloudCmsIsNewer && cloudCms) {
    applyCmsSnapshotToDb(cloudDb, cloudCms);
  } else if (Array.isArray(push.shippingRates)) {
    cloudDb.shippingRates = structuredClone(push.shippingRates);
  }

  const mergedOrderMap = new Map<string, Order>();
  for (const existing of cloudDb.orders || []) if (existing?.id) mergedOrderMap.set(existing.id, existing);
  for (const inc of push.orders || []) {
    if (!inc?.id) continue;
    const prev = mergedOrderMap.get(inc.id);
    if (prev && isOnlineStorefrontOrder(prev) && getOrderTimestampMs(prev) > getOrderTimestampMs(inc)) {
      continue;
    }
    mergedOrderMap.set(inc.id, structuredClone(inc));
  }
  cloudDb.orders = Array.from(mergedOrderMap.values()).sort(
    (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
  );

  cloudDb.posShifts = mergeById(cloudDb.posShifts, push.posShifts);
  cloudDb.posExpenses = mergeById(cloudDb.posExpenses, push.posExpenses);
  cloudDb.posReturns = mergeById(cloudDb.posReturns, push.posReturns);
  cloudDb.supplyInvoices = mergeById(cloudDb.supplyInvoices, push.supplyInvoices);
  cloudDb.supplierPayments = mergeById(cloudDb.supplierPayments, push.supplierPayments);
  cloudDb.supplyReturns = mergeById(cloudDb.supplyReturns, push.supplyReturns);
  cloudDb.treasuryTransactions = mergeById(cloudDb.treasuryTransactions, push.treasuryTransactions);
  cloudDb.inventoryAdjustments = mergeById(cloudDb.inventoryAdjustments, push.inventoryAdjustments);
  cloudDb.warehouseTransfers = mergeById(cloudDb.warehouseTransfers, push.warehouseTransfers);
  cloudDb.partnerWithdrawals = mergeById(cloudDb.partnerWithdrawals, push.partnerWithdrawals);
  cloudDb.roastingBatches = mergeById(cloudDb.roastingBatches, push.roastingBatches);
  cloudDb.stockMovements = mergeById(cloudDb.stockMovements, push.stockMovements);
  cloudDb.inventoryBatches = mergeById(cloudDb.inventoryBatches, push.inventoryBatches);
  cloudDb.journalEntries = mergeById(cloudDb.journalEntries, push.journalEntries);
  cloudDb.auditLogs = mergeById(cloudDb.auditLogs, push.auditLogs).slice(0, 2000);
  const vipMap = new Map<string, NonNullable<DatabaseSchema['vipMembers']>[number]>();
  for (const m of cloudDb.vipMembers || []) if (m?.phone) vipMap.set(m.phone, m);
  for (const m of push.vipMembers || []) {
    if (!m?.phone) continue;
    const prev = vipMap.get(m.phone);
    vipMap.set(m.phone, { ...structuredClone(m), ...(!m.pinHash && prev?.pinHash ? { pinHash: prev.pinHash } : {}) });
  }
  cloudDb.vipMembers = Array.from(vipMap.values());

  const nextSeq: Record<string, number> = { ...(cloudDb.sequences || {}) };
  for (const [k, v] of Object.entries(push.sequences || {})) {
    nextSeq[k] = Math.max(Number(nextSeq[k]) || 0, Number(v) || 0);
  }
  cloudDb.sequences = nextSeq;
  cloudDb.idempotencyKeys = { ...(cloudDb.idempotencyKeys || {}), ...(push.idempotencyKeys || {}) };

  // Re-apply stock deduction for in-flight Cloud online orders so stock stays 100% accurate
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

  return {
    syncedAt: nowIso,
    inFlightOnlineOrdersPreserved: inFlightCloudOrders.length,
    cloudCmsPreserved: cloudCmsIsNewer,
    productsCount: cloudDb.products.length,
    ordersCount: cloudDb.orders.length,
  };
}
