/**
 * Offline-Safe Catalog Import Outbox & Auto-Cloud Sync (`src/lib/catalog-offline-outbox.ts`)
 *
 * Allows Admins to import new products from Excel/CSV (or save rapid barcode batches)
 * BOTH while online (direct atomic PostgreSQL save via `PUT /api/store`) AND while offline
 * or in Desktop `local_failover` mode:
 * - Queues pending batches in BOTH Electron's shared crash-safe SQLite WAL (`offline_ops`
 *   with `opType: 'catalog_import'`) AND browser `localStorage` so batches survive origin
 *   transitions (`127.0.0.1:3456` -> `https://hafsahnuts.com`) and sudden power loss.
 * - Immediately updates the local POS catalog snapshot so cashiers can scan & sell newly
 *   imported products with their real printed barcodes while still offline.
 * - Automatically uploads pending batches to Cloud PostgreSQL with strict `clientIdempotencyKey`
 *   deduplication as soon as internet returns (and BEFORE offline POS invoices replay!).
 */

import type { Category, Product } from '@/types/store';
import {
  detectDesktopLocalFailover,
  enqueuePosOfflineOp,
  hydratePosOfflineOpsFromDesktop,
  removePosOfflineOpsAsync,
  type PosOfflineOpRecord,
} from './pos-offline-ops';
import { loadPosOfflineSnapshot, savePosOfflineSnapshot } from './pos-offline';
import { notifyOfflineOutboxChanged } from './pos-offline-returns';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

export const CATALOG_OFFLINE_BATCHES_STORAGE_KEY = 'hafsa_catalog_offline_batches_v1';

export interface CatalogOfflineBatchItem {
  clientIdempotencyKey: string;
  createdAt: string;
  source: 'excel_import' | 'rapid_barcode' | 'product_edit';
  products: Product[];
}

export function generateCatalogImportIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem-cat-${crypto.randomUUID()}`;
  }
  return `idem-cat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readLocalCatalogBatches(): CatalogOfflineBatchItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CATALOG_OFFLINE_BATCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalCatalogBatches(batches: CatalogOfflineBatchItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CATALOG_OFFLINE_BATCHES_STORAGE_KEY, JSON.stringify(batches));
  } catch {}
}

function extractBatchFromOp(op: PosOfflineOpRecord): CatalogOfflineBatchItem | null {
  if (!op || String(op.opType) !== 'catalog_import') return null;
  const payload = op.payload || {};
  const products = Array.isArray(payload.products) ? (payload.products as Product[]) : [];
  if (products.length === 0) return null;
  return {
    clientIdempotencyKey: op.clientIdempotencyKey || op.id,
    createdAt: op.createdAt || op.queuedAt || new Date().toISOString(),
    source:
      payload.source === 'rapid_barcode' || payload.source === 'product_edit'
        ? payload.source
        : 'excel_import',
    products,
  };
}

/**
 * Hydrates all pending offline catalog import batches from BOTH Electron SQLite WAL
 * (`offline_ops` where `opType === 'catalog_import'`) and browser `localStorage`.
 */
export async function listPendingCatalogBatches(): Promise<CatalogOfflineBatchItem[]> {
  if (typeof window === 'undefined') return [];
  const localList = readLocalCatalogBatches();
  const desktopOps = await hydratePosOfflineOpsFromDesktop().catch(() => []);
  const map = new Map<string, CatalogOfflineBatchItem>();

  for (const op of desktopOps) {
    const extracted = extractBatchFromOp(op);
    if (extracted) map.set(extracted.clientIdempotencyKey, extracted);
  }
  for (const item of localList) {
    if (item?.clientIdempotencyKey && Array.isArray(item.products) && item.products.length > 0) {
      map.set(item.clientIdempotencyKey, item);
    }
  }

  const merged = Array.from(map.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  writeLocalCatalogBatches(merged);
  return merged;
}

export async function getPendingCatalogProductsCount(): Promise<{
  batchesCount: number;
  productsCount: number;
}> {
  const batches = await listPendingCatalogBatches();
  const uniqueIds = new Set<string>();
  for (const b of batches) {
    for (const p of b.products) {
      uniqueIds.add(p.id || p.barcode || p.name);
    }
  }
  return { batchesCount: batches.length, productsCount: uniqueIds.size };
}

/**
 * Saves an offline catalog batch into crash-safe SQLite WAL + localStorage
 * and merges the new/updated products immediately into the local POS offline snapshot.
 */
export async function enqueueOfflineCatalogBatch(params: {
  touchedProducts: Product[];
  allMergedProducts?: Product[];
  categories?: Category[];
  source?: CatalogOfflineBatchItem['source'];
  clientIdempotencyKey?: string;
}): Promise<CatalogOfflineBatchItem> {
  const key = params.clientIdempotencyKey || generateCatalogImportIdempotencyKey();
  const createdAt = new Date().toISOString();
  const batch: CatalogOfflineBatchItem = {
    clientIdempotencyKey: key,
    createdAt,
    source: params.source || 'excel_import',
    products: params.touchedProducts,
  };

  // 1. Persist in browser localStorage
  const existing = readLocalCatalogBatches().filter((b) => b.clientIdempotencyKey !== key);
  existing.push(batch);
  writeLocalCatalogBatches(existing);

  // 2. Mirror into shared Electron SQLite WAL (`offline_ops` with `opType: 'catalog_import'`)
  // so it survives origin switch from `127.0.0.1:3456` (`local_failover`) to `https://hafsahnuts.com`
  enqueuePosOfflineOp({
    id: key,
    clientIdempotencyKey: key,
    opType: 'catalog_import' as PosOfflineOpRecord['opType'],
    createdAt,
    registerId: 'admin-catalog',
    clientShiftId: 'catalog-import',
    payload: {
      source: batch.source,
      products: batch.products,
    },
  });

  // 3. Immediately update the local POS snapshot so offline cashiers can sell these barcodes right away
  try {
    const currentSnap = await loadPosOfflineSnapshot();
    const mergedForSnapshot =
      Array.isArray(params.allMergedProducts) && params.allMergedProducts.length > 0
        ? params.allMergedProducts
        : (() => {
            const base = currentSnap?.products || [];
            const byId = new Map(base.map((p) => [p.id, p]));
            for (const p of params.touchedProducts) byId.set(p.id, p);
            return Array.from(byId.values());
          })();

    await savePosOfflineSnapshot({
      products: mergedForSnapshot,
      categories:
        params.categories && params.categories.length > 0
          ? params.categories
          : currentSnap?.categories || [],
      coupons: currentSnap?.coupons || [],
      vipMembers: currentSnap?.vipMembers || [],
      activeShift: currentSnap?.activeShift || null,
      posRegisters: currentSnap?.posRegisters || [],
      recentPosOrders: currentSnap?.recentPosOrders || [],
      posReturns: currentSnap?.posReturns || [],
      offlinePinVerifier: currentSnap?.offlinePinVerifier ?? null,
      settings: currentSnap?.settings,
    });
  } catch {
    // Snapshot mirror is best-effort; SQLite WAL + localStorage already hold the authoritative batch
  }

  notifyOfflineOutboxChanged();
  return batch;
}

export async function removeSyncedCatalogBatches(keys: string[]): Promise<void> {
  if (!keys || keys.length === 0) return;
  const targets = new Set(keys.map(String));
  const remaining = readLocalCatalogBatches().filter(
    (b) => !targets.has(b.clientIdempotencyKey)
  );
  writeLocalCatalogBatches(remaining);
  await removePosOfflineOpsAsync(Array.from(targets)).catch(() => {});
  notifyOfflineOutboxChanged();
}

/**
 * Uploads a single catalog batch to `PUT /api/store` (`catalogImportBatch`)
 * or queues it offline automatically if disconnected / in Desktop `local_failover`.
 */
export async function commitCatalogBatchOrQueueOffline(params: {
  touchedProducts: Product[];
  allMergedProducts: Product[];
  categories: Category[];
  token?: string;
  source?: CatalogOfflineBatchItem['source'];
}): Promise<
  | { ok: true; mode: 'online'; snapshot: Record<string, unknown> | null; syncedProductsCount: number }
  | { ok: true; mode: 'offline_queued'; queuedProductsCount: number; clientIdempotencyKey: string }
  | { ok: false; unauthorized?: boolean; error: string }
> {
  const { touchedProducts, allMergedProducts, categories, token, source = 'excel_import' } = params;
  const key = generateCatalogImportIdempotencyKey();

  const isLocalFailover = await detectDesktopLocalFailover();
  const isOfflineNow = isBrowserNetworkOffline();

  if (isLocalFailover || isOfflineNow) {
    await enqueueOfflineCatalogBatch({
      touchedProducts,
      allMergedProducts,
      categories,
      source,
      clientIdempotencyKey: key,
    });
    return {
      ok: true,
      mode: 'offline_queued',
      queuedProductsCount: touchedProducts.length,
      clientIdempotencyKey: key,
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['x-admin-token'] = token;
  }

  try {
    const res = await fetch('/api/store', {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        catalogImportBatch: {
          clientIdempotencyKey: key,
          source,
          products: touchedProducts,
        },
      }),
    });

    if (res.ok) {
      const snapshot = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      return {
        ok: true,
        mode: 'online',
        snapshot,
        syncedProductsCount: touchedProducts.length,
      };
    }

    if (res.status === 401) {
      return {
        ok: false,
        unauthorized: true,
        error: 'انتهت صلاحية الجلسة — يرجى تسجيل الدخول مجدداً',
      };
    }

    if (res.status >= 500) {
      // Transient server/network outage — preserve offline cleanly instead of losing work
      await enqueueOfflineCatalogBatch({
        touchedProducts,
        allMergedProducts,
        categories,
        source,
        clientIdempotencyKey: key,
      });
      return {
        ok: true,
        mode: 'offline_queued',
        queuedProductsCount: touchedProducts.length,
        clientIdempotencyKey: key,
      };
    }

    const errData = await res.json().catch(() => ({}));
    return {
      ok: false,
      error: errData.error || 'تعذر حفظ المنتجات المستوردة، يرجى مراجعة البيانات والمحاولة مجدداً',
    };
  } catch {
    // Pure network failure — queue safely in SQLite WAL + localStorage for automatic cloud upload
    await enqueueOfflineCatalogBatch({
      touchedProducts,
      allMergedProducts,
      categories,
      source,
      clientIdempotencyKey: key,
    });
    return {
      ok: true,
      mode: 'offline_queued',
      queuedProductsCount: touchedProducts.length,
      clientIdempotencyKey: key,
    };
  }
}

/**
 * Replays all queued offline catalog import batches into Cloud PostgreSQL (`PUT /api/store`)
 * with strict idempotency, clearing each batch ONLY after server confirmation.
 */
export async function syncPendingCatalogBatches(token?: string): Promise<{
  success: boolean;
  syncedBatchesCount: number;
  syncedProductsCount: number;
  remainingBatchesCount: number;
  requiresRelogin?: boolean;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { success: true, syncedBatchesCount: 0, syncedProductsCount: 0, remainingBatchesCount: 0 };
  }
  const isLocalFailover = await detectDesktopLocalFailover();
  if (isLocalFailover || isBrowserNetworkOffline()) {
    const pending = await listPendingCatalogBatches();
    return {
      success: false,
      syncedBatchesCount: 0,
      syncedProductsCount: 0,
      remainingBatchesCount: pending.length,
      error: 'لا يوجد اتصال بالسحابة حالياً — ستتم المزامنة تلقائياً فور عودة الإنترنت',
    };
  }

  const pending = await listPendingCatalogBatches();
  if (pending.length === 0) {
    return { success: true, syncedBatchesCount: 0, syncedProductsCount: 0, remainingBatchesCount: 0 };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['x-admin-token'] = token;
  }

  let syncedBatchesCount = 0;
  let syncedProductsCount = 0;

  try {
    for (const batch of pending) {
      const res = await fetch('/api/store', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          catalogImportBatch: {
            clientIdempotencyKey: batch.clientIdempotencyKey,
            source: batch.source,
            products: batch.products,
          },
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const remaining = await listPendingCatalogBatches();
        return {
          success: false,
          syncedBatchesCount,
          syncedProductsCount,
          remainingBatchesCount: remaining.length,
          requiresRelogin: res.status === 401,
          error:
            res.status === 401
              ? 'انتهت جلسة تسجيل الدخول — سجّل الدخول أونلاين لاستكمال رفع المنتجات المعلقة دون فقدان أي بيانات'
              : errData.error || 'تعذر مزامنة دفعة المنتجات مع السحابة',
        };
      }

      await removeSyncedCatalogBatches([batch.clientIdempotencyKey]);
      syncedBatchesCount += 1;
      syncedProductsCount += batch.products.length;
    }

    return {
      success: true,
      syncedBatchesCount,
      syncedProductsCount,
      remainingBatchesCount: 0,
    };
  } catch (err: unknown) {
    const remaining = await listPendingCatalogBatches();
    return {
      success: false,
      syncedBatchesCount,
      syncedProductsCount,
      remainingBatchesCount: remaining.length,
      error:
        err instanceof Error
          ? err.message
          : 'انقطع الاتصال أثناء رفع المنتجات — ستُستكمل المزامنة تلقائياً فور عودة الإنترنت',
    };
  }
}
