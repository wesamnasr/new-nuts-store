/**
 * Unified Admin Offline Mutation Outbox & Hybrid Smart Sync Engine (`src/lib/admin-offline-outbox.ts`)
 *
 * Allows Admin, Accountant, and Procurement Officers to keep mutating data seamlessly while offline:
 * - Queues HTTP mutations (`PUT /api/store`, `PATCH /api/orders`, `POST /api/admin/erp-modules`,
 *   `POST/PATCH /api/supply-invoices`, `POST/PATCH /api/admin/treasury`, `POST /api/admin/inventory-adjustments`, etc.)
 *   durably in localStorage + IndexedDB with deterministic idempotency keys.
 * - Strips plaintext secrets before queuing (never persists passwords to offline disk).
 * - Replays strictly FIFO when internet returns (instant on `online` event + calm 3-minute safety check).
 * - Computes combined pending count across POS + Catalog + Admin queues for the single top status bar.
 */

import { getPosOfflineQueue, syncPosOfflineQueue } from './pos-offline';
import {
  getPosOfflineReturnsQueue,
  OFFLINE_OUTBOX_CHANGED_EVENT,
} from './pos-offline-returns';
import type { AdminRole, DatabaseSchema } from '@/types/store';
import { getLastOfflineStaffSession, getPosOfflineOpsQueue } from './pos-offline-ops';
import { syncPendingCatalogBatches } from './catalog-offline-outbox';
import {
  markNetworkConnectivityState,
  readOfflineCache,
  writeOfflineCache,
} from './offline-data-cache';
import { broadcastLiveSync } from './live-sync';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

export const ADMIN_OFFLINE_OUTBOX_KEY = 'hafsa_admin_offline_outbox_v1';
const ADMIN_OUTBOX_IDB_KEY = 'admin_offline_outbox_mirror';

/** Hybrid Smart Sync intervals (saves ~85–90% bandwidth while keeping recovery instant) */
export const HYBRID_SYNC_CONFIG = {
  /** Fallback background refresh when online & SSE is already active (3 minutes) */
  ONLINE_FALLBACK_POLL_MS: 180_000,
  /** Calm safety sync interval for pending offline uploads (3 minutes) */
  OFFLINE_UPLOAD_SAFETY_MS: 180_000,
  /** Adaptive connectivity probe backoff ladder while offline (15s -> 30s -> 60s -> 120s -> 180s) */
  OFFLINE_PROBE_BACKOFF_STEPS_MS: [15_000, 30_000, 60_000, 120_000, 180_000] as const,
} as const;

export interface AdminOfflineMutation {
  id: string;
  clientIdempotencyKey: string;
  endpoint: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body: Record<string, unknown>;
  label: string;
  createdAt: string;
}

export interface AdminOutboxSyncResult {
  success: boolean;
  syncedCount: number;
  remainingCount: number;
  requiresRelogin?: boolean;
  networkError?: boolean;
  error?: string;
}

const FORBIDDEN_OFFLINE_BODY_KEYS = new Set([
  'adminPassword',
  'supplierPassword',
  'cashierPassword',
  'accountantPassword',
  'riderPassword',
  'password',
  'newPassword',
]);

function stripSecretsDeep(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(stripSecretsDeep);
  if (!input || typeof input !== 'object') return input;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_OFFLINE_BODY_KEYS.has(k)) continue;
    out[k] = stripSecretsDeep(v);
  }
  return out;
}

function notifyOutboxChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_OUTBOX_CHANGED_EVENT));
  }
}

export function getAdminOfflineOutbox(): AdminOfflineMutation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ADMIN_OFFLINE_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function hydrateAdminOutboxFromIdb(): Promise<AdminOfflineMutation[]> {
  const local = getAdminOfflineOutbox();
  if (local.length > 0) return local;
  const mirrored = await readOfflineCache<AdminOfflineMutation[]>(ADMIN_OUTBOX_IDB_KEY);
  if (Array.isArray(mirrored) && mirrored.length > 0) {
    try {
      localStorage.setItem(ADMIN_OFFLINE_OUTBOX_KEY, JSON.stringify(mirrored));
    } catch {}
    return mirrored;
  }
  return [];
}

function saveAdminOfflineOutbox(list: AdminOfflineMutation[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ADMIN_OFFLINE_OUTBOX_KEY, JSON.stringify(list));
  } catch {}
  void writeOfflineCache(ADMIN_OUTBOX_IDB_KEY, list);
  notifyOutboxChanged();
}

export function enqueueAdminOfflineMutation(params: {
  endpoint: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body: Record<string, unknown>;
  label: string;
  clientIdempotencyKey?: string;
}): AdminOfflineMutation {
  const nowIso = new Date().toISOString();
  const id = `adm-off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const key = params.clientIdempotencyKey || id;
  const safeBody = stripSecretsDeep({
    ...params.body,
    clientIdempotencyKey: key,
  }) as Record<string, unknown>;

  const entry: AdminOfflineMutation = {
    id,
    clientIdempotencyKey: key,
    endpoint: params.endpoint,
    method: params.method,
    body: safeBody,
    label: params.label,
    createdAt: nowIso,
  };

  const current = getAdminOfflineOutbox();
  // Coalesce identical consecutive `PUT /api/store` full-key updates for the exact same top-level key
  // (e.g. saving settings twice offline) so only latest state is replayed without bloat.
  if (params.endpoint === '/api/store' && params.method === 'PUT') {
    const incomingKeys = Object.keys(params.body)
      .filter((k) => k !== 'clientIdempotencyKey')
      .sort()
      .join(',');
    if (incomingKeys) {
      const prevIdx = current.findIndex(
        (m) =>
          m.endpoint === '/api/store' &&
          m.method === 'PUT' &&
          Object.keys(m.body)
            .filter((k) => k !== 'clientIdempotencyKey')
            .sort()
            .join(',') === incomingKeys
      );
      if (prevIdx >= 0) {
        current[prevIdx] = entry;
        saveAdminOfflineOutbox(current);
        return entry;
      }
    }
  }

  saveAdminOfflineOutbox([...current, entry]);
  return entry;
}

const TEMP_ID_PREFIXES = ['off-exp-', 'off-sup-', 'off-tx-'] as const;

function extractKeyFromTempId(tempId: string): string | null {
  for (const prefix of TEMP_ID_PREFIXES) {
    if (tempId.startsWith(prefix)) {
      const key = tempId.slice(prefix.length).trim();
      return key || null;
    }
  }
  return null;
}

export function updatePendingOfflineAdminMutationByTempId(
  tempId: string,
  updater: (body: Record<string, unknown>) => Record<string, unknown>
): boolean {
  const key = extractKeyFromTempId(tempId);
  if (!key) return false;
  const current = getAdminOfflineOutbox();
  const idx = current.findIndex((m) => m.clientIdempotencyKey === key);
  if (idx < 0) return false;
  const existing = current[idx];
  const updatedBody = stripSecretsDeep({
    ...updater(existing.body || {}),
    clientIdempotencyKey: key,
  }) as Record<string, unknown>;
  const next = [...current];
  next[idx] = { ...existing, body: updatedBody };
  saveAdminOfflineOutbox(next);
  return true;
}

export function removePendingOfflineAdminMutationByTempId(tempId: string): boolean {
  const key = extractKeyFromTempId(tempId);
  if (!key) return false;
  const current = getAdminOfflineOutbox();
  const next = current.filter((m) => m.clientIdempotencyKey !== key);
  if (next.length === current.length) return false;
  saveAdminOfflineOutbox(next);
  return true;
}

export function getCombinedOfflinePendingCount(): {
  posInvoices: number;
  posReturns: number;
  posOps: number;
  catalogBatches: number;
  adminMutations: number;
  total: number;
} {
  if (typeof window === 'undefined') {
    return { posInvoices: 0, posReturns: 0, posOps: 0, catalogBatches: 0, adminMutations: 0, total: 0 };
  }
  const posInvoices = getPosOfflineQueue().length;
  const posReturns = getPosOfflineReturnsQueue().length;
  const allOps = getPosOfflineOpsQueue();
  const posOps = allOps.filter((op) => op.opType !== 'catalog_import').length;
  let catalogBatches = allOps.filter((op) => op.opType === 'catalog_import').length;
  try {
    const rawCat = localStorage.getItem('hafsa_catalog_offline_batches_v1');
    if (rawCat) {
      const parsed = JSON.parse(rawCat);
      if (Array.isArray(parsed)) catalogBatches = Math.max(catalogBatches, parsed.length);
    }
  } catch {}
  const adminMutations = getAdminOfflineOutbox().length;
  return {
    posInvoices,
    posReturns,
    posOps,
    catalogBatches,
    adminMutations,
    total: posInvoices + posReturns + posOps + catalogBatches + adminMutations,
  };
}

let adminSyncLock: Promise<AdminOutboxSyncResult> | null = null;

export async function syncPendingAdminMutations(
  token?: string
): Promise<AdminOutboxSyncResult> {
  if (adminSyncLock) return adminSyncLock;

  adminSyncLock = (async () => {
    const queue = await hydrateAdminOutboxFromIdb();
    if (queue.length === 0) {
      return { success: true, syncedCount: 0, remainingCount: 0 };
    }
    if (isBrowserNetworkOffline()) {
      return {
        success: false,
        syncedCount: 0,
        remainingCount: queue.length,
        networkError: true,
      };
    }

    const activeToken =
      token ||
      (typeof window !== 'undefined'
        ? sessionStorage.getItem('admin_token') ||
          localStorage.getItem('admin_token') ||
          sessionStorage.getItem('hafsa_pos_token_v1') ||
          ''
        : '');

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (activeToken) {
      headers['Authorization'] = `Bearer ${activeToken}`;
      headers['x-admin-token'] = activeToken;
    }

    let syncedCount = 0;
    const remaining = [...queue];

    while (remaining.length > 0) {
      const next = remaining[0];
      try {
        const fetchInit: RequestInit = {
          method: next.method,
          credentials: 'include',
          headers: {
            ...headers,
            'x-idempotency-key': next.clientIdempotencyKey,
          },
        };
        if (next.method !== 'DELETE') {
          fetchInit.body = JSON.stringify(next.body);
        }
        const res = await fetch(next.endpoint, fetchInit);

        markNetworkConnectivityState(true);

        if (res.ok || res.status === 409) {
          remaining.shift();
          syncedCount += 1;
          saveAdminOfflineOutbox(remaining);
          continue;
        }

        if (res.status === 401) {
          return {
            success: false,
            syncedCount,
            remainingCount: remaining.length,
            requiresRelogin: true,
            error: 'انتهت جلسة الدخول — سجّل الدخول أونلاين لاستكمال رفع تعديلاتك المحفوظة تلقائياً.',
          };
        }

        // Server validation error (400/403/404/423): drop stale invalid entry after preserving count
        // only if 404/409; keep 5xx for retry later.
        if (res.status >= 500) {
          return {
            success: false,
            syncedCount,
            remainingCount: remaining.length,
            networkError: true,
            error: 'السيرفر مشغول مؤقتاً — سيُعاد الرفع تلقائياً',
          };
        }

        const errData = await res.json().catch(() => ({}));
        return {
          success: false,
          syncedCount,
          remainingCount: remaining.length,
          error: errData.error || `تعذر مزامنة «${next.label}»`,
        };
      } catch {
        markNetworkConnectivityState(false);
        return {
          success: false,
          syncedCount,
          remainingCount: remaining.length,
          networkError: true,
        };
      }
    }

    if (syncedCount > 0) {
      broadcastLiveSync('all');
    }

    return { success: true, syncedCount, remainingCount: 0 };
  })();

  try {
    return await adminSyncLock;
  } finally {
    adminSyncLock = null;
  }
}

/**
 * Replays ALL offline queues across the entire system in deterministic order:
 * 1. Catalog product imports (so new barcodes exist on Cloud first)
 * 2. Admin mutations (settings, orders, ERP collections, supply, treasury)
 * 3. POS chronological timeline (shifts, invoices, expenses, cash movements, returns)
 */
export async function syncAllOfflineQueuesUnified(token?: string): Promise<{
  totalSynced: number;
  remaining: number;
  requiresRelogin: boolean;
  networkError: boolean;
  error?: string;
}> {
  const catRes = await syncPendingCatalogBatches(token);
  const catFailedNetwork = !catRes.success && !catRes.requiresRelogin && catRes.remainingBatchesCount > 0;
  if (catRes.requiresRelogin || catFailedNetwork) {
    return {
      totalSynced: catRes.syncedProductsCount || 0,
      remaining: getCombinedOfflinePendingCount().total,
      requiresRelogin: Boolean(catRes.requiresRelogin),
      networkError: catFailedNetwork,
      error: catRes.error,
    };
  }

  const admRes = await syncPendingAdminMutations(token);
  if (admRes.requiresRelogin || admRes.networkError) {
    return {
      totalSynced: (catRes.syncedProductsCount || 0) + admRes.syncedCount,
      remaining: getCombinedOfflinePendingCount().total,
      requiresRelogin: Boolean(admRes.requiresRelogin),
      networkError: Boolean(admRes.networkError),
      error: admRes.error,
    };
  }

  const posCounts = getCombinedOfflinePendingCount();
  let posSynced = 0;
  let posRelogin = false;
  let posNetErr = false;
  let posErr: string | undefined;

  if (posCounts.posInvoices > 0 || posCounts.posReturns > 0 || posCounts.posOps > 0) {
    const posRes = await syncPosOfflineQueue(token);
    posSynced = (posRes.syncedCount || 0) + (posRes.syncedReturnsCount || 0) + (posRes.syncedOpsCount || 0);
    posRelogin = Boolean(posRes.requiresRelogin);
    posNetErr = Boolean(posRes.networkError);
    posErr = posRes.error;
  }

  const totalSynced = (catRes.syncedProductsCount || 0) + admRes.syncedCount + posSynced;
  if (totalSynced > 0) {
    broadcastLiveSync('all');
  }
  return {
    totalSynced,
    remaining: getCombinedOfflinePendingCount().total,
    requiresRelogin: posRelogin,
    networkError: posNetErr,
    error: posErr || admRes.error || catRes.error,
  };
}

/**
 * Applies an optimistic `PUT /api/store` payload patch directly onto the local `DatabaseSchema`
 * snapshot so Admin changes (products, categories, settings, coupons, promotions, shipping)
 * appear immediately in every table while offline.
 */
export function applyOptimisticStorePayloadPatch(
  current: DatabaseSchema | null,
  payload: Record<string, unknown>
): DatabaseSchema | null {
  if (!current) return null;
  const next: DatabaseSchema = { ...current };
  if (Array.isArray(payload.products)) next.products = payload.products as DatabaseSchema['products'];
  if (Array.isArray(payload.categories)) next.categories = payload.categories as DatabaseSchema['categories'];
  if (Array.isArray(payload.coupons)) next.coupons = payload.coupons as DatabaseSchema['coupons'];
  if (Array.isArray(payload.promotions)) next.promotions = payload.promotions as DatabaseSchema['promotions'];
  if (Array.isArray(payload.shippingRates)) next.shippingRates = payload.shippingRates as DatabaseSchema['shippingRates'];
  if (Array.isArray(payload.vipMembers)) next.vipMembers = payload.vipMembers as DatabaseSchema['vipMembers'];
  if (payload.settings && typeof payload.settings === 'object') {
    next.settings = {
      ...current.settings,
      ...(payload.settings as Partial<DatabaseSchema['settings']>),
    };
  }
  return next;
}

/**
 * Restores cached Admin session identity while offline (preserving token/role/username
 * so page reloads or tab opens during a multi-day outage never kick staff to login).
 */
export async function restoreOfflineAdminSessionFallback(): Promise<{
  token: string;
  role: AdminRole;
  username: string;
} | null> {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('nuts_admin_session');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.role && parsed.role !== 'cashier' && parsed.role !== 'delivery_rider') {
        return {
          token: String(parsed.token || localStorage.getItem('admin_token') || ''),
          role: parsed.role as AdminRole,
          username: String(parsed.username || ''),
        };
      }
    }
  } catch {}

  const cachedStaff = await getLastOfflineStaffSession();
  if (cachedStaff && cachedStaff.role !== 'cashier' && cachedStaff.role !== 'delivery_rider') {
    return {
      token:
        sessionStorage.getItem('admin_token') ||
        localStorage.getItem('admin_token') ||
        '',
      role: (cachedStaff.role as AdminRole) || 'super_admin',
      username: cachedStaff.username,
    };
  }
  return null;
}

