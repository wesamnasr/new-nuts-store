/**
 * Local-First Desktop Hub <-> Cloud Bidirectional Sync Engine (`src/core/commands/desktop-sync.helper.ts`)
 *
 * Single-Master + Bidirectional Operational Safety Matrix:
 *  - Shop PC (Desktop Hub): Master of Catalog, Prices, Barcodes, PLUs, Promos, Coupons, Staff,
 *    POS Sales/Returns, Shifts, Expenses, Supply, Stocktake, Roasting, Treasury, GL.
 *  - Cloud (`hafsahnuts.com` + Neon): Master of incoming Online Storefront Orders, Upsells,
 *    Customer Reviews, Online VIP signups + Mobile Monitor + Storefront CMS (`cmsUpdatedAt`),
 *    while bidirectionally preserving any operational records created on Web-Admin or sibling Desktops.
 */

import type { DatabaseSchema, Order } from '@/types/store';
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
  extractCmsSnapshot,
  getOrderTimestampMs,
  isOnlineStorefrontOrder,
} from './desktop-sync-types.helper';
import {
  applyCloudOperationalPullToLocalDb,
  buildCloudOperationalPullSlice,
  hasPendingOperationalPullChanges,
  mergeLocalUnsyncedIntoBootstrapSnapshot,
} from './desktop-sync-merge.helper';

export * from './desktop-sync-types.helper';
export { applyDesktopPushBatchToCloud } from './desktop-sync-push.helper';
export { mergeLocalUnsyncedIntoBootstrapSnapshot };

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
    operationalSlice: buildCloudOperationalPullSlice(cloudDb, effectiveSince),
  };
}

export function hasPendingCloudPullChanges(
  localDb: DatabaseSchema,
  pull: CloudPullPayload,
  opts?: { hadLocalChangesBeforePull?: boolean }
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

  return hasPendingOperationalPullChanges(
    localDb,
    pull.operationalSlice,
    Boolean(opts?.hadLocalChangesBeforePull)
  );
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
  pull: CloudPullPayload,
  opts?: { localLastPushAtIso?: string; hadLocalChangesBeforePull?: boolean }
): {
  newlyPulledOnlineOrders: Array<{ id: string; orderNumber: string; customerName: string; total: number }>;
  updatedOnlineOrdersCount: number;
  cmsApplied: boolean;
  reviewsMergedCount: number;
  operationalMergedCount: number;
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

  const operationalMergedCount = applyCloudOperationalPullToLocalDb(
    localDb,
    pull.operationalSlice,
    opts
  );

  return {
    newlyPulledOnlineOrders,
    updatedOnlineOrdersCount,
    cmsApplied,
    reviewsMergedCount,
    operationalMergedCount,
  };
}
