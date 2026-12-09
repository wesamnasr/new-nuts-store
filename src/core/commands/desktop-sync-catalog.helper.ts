/**
 * Timestamp-Aware Bidirectional Catalog, Staff & Settings Sync Helper
 * (`src/core/commands/desktop-sync-catalog.helper.ts`)
 *
 * Enables safe editing from BOTH Cloud Web-Admin (`hafsahnuts.com/admin`) and Shop Desktop Hub:
 * - Newer `updatedAt` wins on `products`, `categories`, and `staffAccounts`.
 * - Newer `settingsUpdatedAt` wins on `settings` (including `rolePermissions` & `customRoles`).
 * - Algebraic Offline Stock Preservation: when pulling a newer product edit from Cloud while
 *   the Shop Desktop has unsynced local `stockMovements` (e.g. offline POS sales), Desktop takes
 *   Cloud's updated product fields/stock and algebraically applies its unsynced local `qtyDelta`.
 */

import type { Category, DatabaseSchema, FlashPromotion, Product, StaffAccount, StoreSettings } from '@/types/store';
import { getProductCostForWeight } from '@/lib/pricing';
import {
  CloudOperationalPullSlice,
  CMS_SETTING_KEYS,
  isSyncIdDeleted,
} from './desktop-sync-types.helper';

const MIN_SAFE_PROMO_MARGIN_PCT = 18;

export function validatePromotionsMarginSafety(
  incomingPromos: FlashPromotion[],
  products: Product[]
): { ok: true } | { ok: false; error: string; suggestedSafePrice?: number } {
  for (const promo of incomingPromos) {
    if (!promo || promo.active === false) continue;
    const promoPrice = Number(promo.promoPrice ?? promo.discountedPrice ?? 0);
    if (!Number.isFinite(promoPrice) || promoPrice <= 0) {
      return { ok: false, error: `سعر العرض «${promo.title || 'بدون اسم'}» يجب أن يكون أكبر من صفر` };
    }
    let computedCost = 0;
    if (Array.isArray(promo.items) && promo.items.length > 0) {
      const itemsCost = promo.items.reduce((sum, it) => {
        const prod = products.find((p) => p.id === it.productId);
        const grams = Number(it.weightGrams) || 250;
        const qty = Math.max(1, Number(it.quantity) || 1);
        const unitCost = prod ? getProductCostForWeight(prod, grams) : Math.max(0, Number(it.unitCost) || 0);
        return sum + unitCost * qty;
      }, 0);
      computedCost = Math.round((itemsCost + Math.max(0, Number(promo.packagingCost) || 0)) * 100) / 100;
    } else if (typeof promo.totalRawCost === 'number' && promo.totalRawCost > 0) {
      computedCost = promo.totalRawCost;
    } else if (typeof promo.costPrice === 'number' && promo.costPrice > 0) {
      computedCost = promo.costPrice;
    }
    if (computedCost > 0) {
      const marginPct = ((promoPrice - computedCost) / promoPrice) * 100;
      if (marginPct + 0.05 < MIN_SAFE_PROMO_MARGIN_PCT) {
        const suggestedSafePrice = Math.ceil(computedCost / (1 - MIN_SAFE_PROMO_MARGIN_PCT / 100));
        return {
          ok: false,
          suggestedSafePrice,
          error: `قفل حماية الأرباح: العرض «${promo.title}» يحقق هامش ربح (${Math.round(marginPct * 10) / 10}%) أقل من الحد الآمن (${MIN_SAFE_PROMO_MARGIN_PCT}%). السعر الأدنى الآمن للنشر هو ${suggestedSafePrice} ج.م.`,
        };
      }
    }
  }
  return { ok: true };
}

function getEntityTs(rec: unknown): number {
  if (!rec || typeof rec !== 'object') return 0;
  const r = rec as Record<string, unknown>;
  for (const k of ['updatedAt', 'lastRestockedAt', 'createdAt']) {
    if (typeof r[k] === 'string' && r[k]) {
      const ms = Date.parse(r[k] as string) || 0;
      if (ms > 0) return ms;
    }
  }
  return 0;
}

function stripTransientProductFields(p: Product): Record<string, unknown> {
  const clone = { ...(p as unknown as Record<string, unknown>) };
  delete clone.updatedAt;
  delete clone.reviews;
  delete clone.rating;
  delete clone.reviewsCount;
  return clone;
}

export function hasProductCatalogChanged(prev: Product | undefined, next: Product): boolean {
  if (!prev) return true;
  return (
    JSON.stringify(stripTransientProductFields(prev)) !==
    JSON.stringify(stripTransientProductFields(next))
  );
}

export function stampCategoriesUpdatedAt(
  prevCategories: Category[] | undefined,
  nextCategories: Category[],
  nowIso = new Date().toISOString()
): Category[] {
  const prevMap = new Map((prevCategories || []).map((c) => [c.id, c]));
  return nextCategories.map((cat) => {
    const prev = prevMap.get(cat.id);
    if (!prev) {
      return { ...cat, updatedAt: nowIso };
    }
    const prevClean = { ...prev, updatedAt: undefined };
    const nextClean = { ...cat, updatedAt: undefined };
    if (JSON.stringify(prevClean) !== JSON.stringify(nextClean)) {
      return { ...cat, updatedAt: nowIso };
    }
    return { ...cat, updatedAt: cat.updatedAt || prev.updatedAt };
  });
}

export function extractSanitizedSettingsForPull(
  settings: StoreSettings | undefined
): Partial<StoreSettings> | undefined {
  if (!settings) return undefined;
  const clone = structuredClone(settings) as Partial<StoreSettings>;
  delete clone.desktopBackupSecret;
  return clone;
}

export function hasPendingCatalogOrStaffPullChanges(
  localDb: DatabaseSchema,
  slice?: CloudOperationalPullSlice,
  hadLocalChangesBeforePull = false
): boolean {
  if (!slice) return false;
  const localTombstones = localDb.settings?.deletedSyncIds || {};

  const cloudSettingsTs = Date.parse(slice.settingsUpdatedAt || '') || 0;
  const localSettingsTs = Date.parse(localDb.settings?.settingsUpdatedAt || '') || 0;
  if (cloudSettingsTs > localSettingsTs) return true;

  const hasNewerOrAdded = <T extends { id: string }>(
    col: string,
    localArr: T[] | undefined,
    cloudArr: T[] | undefined,
    compareCleanJsonOnZeroTs = false
  ): boolean => {
    if (!Array.isArray(cloudArr)) return false;
    const localMap = new Map((localArr || []).map((x) => [x.id, x]));
    for (const item of cloudArr) {
      if (!item?.id) continue;
      if (isSyncIdDeleted(localTombstones, col, item.id)) continue;
      const ex = localMap.get(item.id);
      if (!ex) return true;
      const cTs = getEntityTs(item);
      const lTs = getEntityTs(ex);
      if (cTs > lTs) return true;
      if (
        compareCleanJsonOnZeroTs &&
        !hadLocalChangesBeforePull &&
        cTs === 0 &&
        lTs === 0 &&
        col === 'products' &&
        hasProductCatalogChanged(ex as unknown as Product, item as unknown as Product)
      ) {
        return true;
      }
    }
    return false;
  };

  return (
    hasNewerOrAdded('staffAccounts', localDb.staffAccounts, slice.staffAccounts) ||
    hasNewerOrAdded('categories', localDb.categories, slice.categories) ||
    hasNewerOrAdded('products', localDb.products, slice.products, true)
  );
}

function mergeProductReviewsUnion(
  baseReviews: Product['reviews'],
  extraReviews: Product['reviews']
): Product['reviews'] {
  const listA = Array.isArray(baseReviews) ? baseReviews : [];
  const listB = Array.isArray(extraReviews) ? extraReviews : [];
  if (listA.length === 0 && listB.length === 0) return baseReviews;
  const seen = new Set<string>();
  const merged: NonNullable<Product['reviews']> = [];
  for (const r of [...listA, ...listB]) {
    if (!r?.id || seen.has(r.id)) continue;
    seen.add(r.id);
    merged.push(structuredClone(r));
  }
  return merged;
}

function applyAlgebraicStockDelta(prod: Product, delta: number, localDb: DatabaseSchema): void {
  if (!delta) return;
  const isUnit = prod.sellingMode === 'unit';
  const nextQty = (Number(prod.stockKg) || 0) + Number(delta);
  prod.stockKg = isUnit ? Math.round(nextQty) : Math.round(nextQty * 1000) / 1000;
  prod.inStock = prod.stockKg > 0;
  const activeWh = (localDb.warehouses || []).filter((w) => w.active !== false);
  if (activeWh.length === 1 && prod.warehouseStocks && typeof prod.warehouseStocks === 'object') {
    prod.warehouseStocks = { [activeWh[0].id]: prod.stockKg };
  }
}

export function applyCatalogAndStaffPullToLocalDb(params: {
  localDb: DatabaseSchema;
  slice?: CloudOperationalPullSlice;
  mergedTombstones: Record<string, string>;
  localLastPushAtIso?: string;
  hadLocalChangesBeforePull?: boolean;
}): number {
  const {
    localDb,
    slice,
    mergedTombstones,
    localLastPushAtIso = '',
    hadLocalChangesBeforePull = false,
  } = params;
  if (!slice) return 0;

  let changes = 0;

  // 1. Bidirectional Staff Accounts Merge (`@wesam`, `@ahmed`, `@khalil`, `@mostafa`, `@mohamed`, etc.)
  if (Array.isArray(slice.staffAccounts)) {
    const localMap = new Map<string, StaffAccount>();
    for (const acc of localDb.staffAccounts || []) {
      if (!acc?.id) continue;
      if (isSyncIdDeleted(mergedTombstones, 'staffAccounts', acc.id, acc.createdAt)) {
        changes += 1;
        continue;
      }
      localMap.set(acc.id, structuredClone(acc));
    }
    for (const inc of slice.staffAccounts) {
      if (!inc?.id || isSyncIdDeleted(mergedTombstones, 'staffAccounts', inc.id, inc.createdAt)) {
        continue;
      }
      const ex = localMap.get(inc.id);
      if (!ex || getEntityTs(inc) > getEntityTs(ex)) {
        localMap.set(inc.id, structuredClone(inc));
        changes += 1;
      }
    }
    localDb.staffAccounts = Array.from(localMap.values());
  }

  // 2. Bidirectional Categories Merge
  if (Array.isArray(slice.categories)) {
    const catMap = new Map<string, Category>();
    for (const cat of localDb.categories || []) {
      if (!cat?.id) continue;
      if (isSyncIdDeleted(mergedTombstones, 'categories', cat.id)) {
        changes += 1;
        continue;
      }
      catMap.set(cat.id, structuredClone(cat));
    }
    for (const inc of slice.categories) {
      if (!inc?.id || isSyncIdDeleted(mergedTombstones, 'categories', inc.id)) continue;
      const ex = catMap.get(inc.id);
      if (!ex || getEntityTs(inc) > getEntityTs(ex)) {
        catMap.set(inc.id, structuredClone(inc));
        changes += 1;
      }
    }
    localDb.categories = Array.from(catMap.values());
  }

  // 3. Bidirectional Settings & RolePermissions Merge (preserving local secrets & newer CMS)
  const cloudSettingsTs = Date.parse(slice.settingsUpdatedAt || '') || 0;
  const localSettingsTs = Date.parse(localDb.settings?.settingsUpdatedAt || '') || 0;
  if (cloudSettingsTs > localSettingsTs && slice.cloudSettings && localDb.settings) {
    const preservedSecret = localDb.settings.desktopBackupSecret;
    const localCmsTs = Date.parse(localDb.settings.cmsUpdatedAt || '') || 0;
    const incomingCmsTs = Date.parse(slice.cloudSettings.cmsUpdatedAt || '') || 0;
    const keepLocalCms = localCmsTs > incomingCmsTs;
    const preservedLocalCms: Record<string, unknown> = {};
    if (keepLocalCms) {
      preservedLocalCms.cmsUpdatedAt = localDb.settings.cmsUpdatedAt;
      for (const k of CMS_SETTING_KEYS) {
        preservedLocalCms[k as string] = (localDb.settings as unknown as Record<string, unknown>)[
          k as string
        ];
      }
    }
    localDb.settings = {
      ...localDb.settings,
      ...structuredClone(slice.cloudSettings),
      ...preservedLocalCms,
      ...(preservedSecret ? { desktopBackupSecret: preservedSecret } : {}),
      deletedSyncIds: mergedTombstones,
      settingsUpdatedAt: slice.settingsUpdatedAt,
    } as StoreSettings;
    changes += 1;
  }

  // 4. Bidirectional Products Merge + Algebraic Unsynced Local Stock Delta Preservation
  if (Array.isArray(slice.products)) {
    const cloudMoveIds = new Set((slice.stockMovements || []).map((m) => m?.id).filter(Boolean));
    const lastPushMs = localLastPushAtIso ? Date.parse(localLastPushAtIso) || 0 : 0;
    const unsyncedCutoffMs = lastPushMs > 0 ? Math.max(0, lastPushMs - 2_000) : 0;
    const unsyncedDeltaByProduct = new Map<string, number>();

    if (hadLocalChangesBeforePull) {
      for (const mv of localDb.stockMovements || []) {
        if (!mv?.id || !mv.productId || mv.movementType === 'opening_balance') continue;
        if (cloudMoveIds.has(mv.id)) continue;
        const mvTs = Date.parse(mv.createdAt || '') || 0;
        if (unsyncedCutoffMs > 0 && mvTs > 0 && mvTs < unsyncedCutoffMs) continue;
        const prev = unsyncedDeltaByProduct.get(mv.productId) || 0;
        unsyncedDeltaByProduct.set(mv.productId, prev + (Number(mv.qtyDelta) || 0));
      }
    }

    const cloudMap = new Map<string, Product>();
    for (const cp of slice.products) {
      if (cp?.id && !isSyncIdDeleted(mergedTombstones, 'products', cp.id)) {
        cloudMap.set(cp.id, cp);
      }
    }

    const nextProducts: Product[] = [];
    const seenIds = new Set<string>();

    for (const localP of localDb.products || []) {
      if (!localP?.id) continue;
      if (isSyncIdDeleted(mergedTombstones, 'products', localP.id)) {
        changes += 1;
        continue;
      }
      seenIds.add(localP.id);
      const cloudP = cloudMap.get(localP.id);
      if (!cloudP) {
        nextProducts.push(structuredClone(localP));
        continue;
      }

      const cloudTs = getEntityTs(cloudP);
      const localTs = getEntityTs(localP);
      const cloudWins =
        cloudTs > localTs ||
        (!hadLocalChangesBeforePull &&
          cloudTs === 0 &&
          localTs === 0 &&
          hasProductCatalogChanged(localP, cloudP));

      if (cloudWins) {
        const adopted = structuredClone(cloudP);
        const mergedRevs = mergeProductReviewsUnion(adopted.reviews, localP.reviews);
        if (mergedRevs) {
          adopted.reviews = mergedRevs;
          adopted.reviewsCount = Math.max(adopted.reviewsCount || 0, mergedRevs.length);
        }
        const localDelta = unsyncedDeltaByProduct.get(localP.id) || 0;
        if (localDelta !== 0) {
          applyAlgebraicStockDelta(adopted, localDelta, localDb);
        }
        nextProducts.push(adopted);
        changes += 1;
      } else {
        nextProducts.push(structuredClone(localP));
      }
    }

    for (const cloudP of slice.products) {
      if (!cloudP?.id || seenIds.has(cloudP.id)) continue;
      if (isSyncIdDeleted(mergedTombstones, 'products', cloudP.id)) continue;
      const adopted = structuredClone(cloudP);
      const localDelta = unsyncedDeltaByProduct.get(cloudP.id) || 0;
      if (localDelta !== 0) {
        applyAlgebraicStockDelta(adopted, localDelta, localDb);
      }
      nextProducts.push(adopted);
      changes += 1;
    }

    localDb.products = nextProducts;
  }

  return changes;
}
