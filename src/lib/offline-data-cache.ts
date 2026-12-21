/**
 * Unified Client-Side Offline Data Mirror (`src/lib/offline-data-cache.ts`)
 *
 * Persists sanitized, read-only snapshots of Admin, Accounting, HR, Procurement & POS
 * datasets inside IndexedDB (`hafsa_offline_mirror_v1`, with lightweight metadata in localStorage)
 * so EVERY screen and table renders completely offline with zero empty tables and zero repetitive
 * "failed to load" alerts.
 *
 * Security Invariant: NEVER persists plaintext passwords, scrypt hashes, manager PINs,
 * API tokens, or backup secrets to browser storage.
 */

import type { DatabaseSchema, Product, StockMovementRecord } from '@/types/store';
import { LOCKED_NOTIFICATION_SETTINGS_KEYS } from '@/lib/notification-config';

const IDB_NAME = 'hafsa_offline_mirror_v1';
const IDB_STORE = 'snapshots';
const IDB_VERSION = 1;
const META_STORAGE_KEY = 'hafsa_offline_mirror_meta_v1';
const LAST_ONLINE_FAILURE_EVENT = 'hafsa-connectivity-changed';

export const OFFLINE_MIRROR_KEYS = {
  STAFF_STORE: 'staff_store_snapshot',
  SUPPLY_INVOICES: 'supply_invoices',
  ERP_MODULES: 'erp_modules',
  TREASURY_CREDIT: 'treasury_credit',
  AUDIT_LOGS: 'audit_logs',
  STAFF_ACCOUNTS: 'staff_accounts',
  INVENTORY_ADJUSTMENTS: 'inventory_adjustments',
  accounting: (preset: string, startDate = '', endDate = '') =>
    `accounting:${preset || 'all'}:${startDate}:${endDate}`,
  stockCard: (productId: string, preset: string) =>
    `stock_card:${productId || 'all'}:${preset || 'all'}`,
} as const;

const SECRET_SETTINGS_KEYS = [
  'adminPassword',
  'supplierPassword',
  'cashierPassword',
  'accountantPassword',
  'riderPassword',
  'customerPassword',
  'managerPassword',
  'promoPartnerPassword',
  'wesamAdminPassword',
  'managerPin',
  'desktopBackupSecret',
  'metaCapiAccessToken',
  ...LOCKED_NOTIFICATION_SETTINGS_KEYS,
];

let softOfflineFlag = false;
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openMirrorDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;

  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

export function sanitizeStoreSnapshotForOfflineCache(
  raw: DatabaseSchema
): DatabaseSchema {
  const safeSettings = raw.settings ? { ...raw.settings } : ({} as DatabaseSchema['settings']);
  const settingsRecord = safeSettings as unknown as Record<string, unknown>;
  for (const key of SECRET_SETTINGS_KEYS) {
    delete settingsRecord[key];
  }

  const safeVipMembers = Array.isArray(raw.vipMembers)
    ? raw.vipMembers.map((member) => {
        if (!member || typeof member !== 'object') return member;
        const clone = { ...member } as unknown as Record<string, unknown>;
        delete clone.pinHash;
        return clone as unknown as typeof member;
      })
    : [];

  return {
    ...raw,
    settings: safeSettings,
    vipMembers: safeVipMembers,
    staffAccounts: [],
  };
}

export function getOfflineMirrorMeta(): { lastSyncedAt: string | null } {
  if (typeof window === 'undefined') return { lastSyncedAt: null };
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return { lastSyncedAt: null };
    const parsed = JSON.parse(raw);
    return {
      lastSyncedAt: typeof parsed?.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return { lastSyncedAt: null };
  }
}

export function touchOfflineMirrorSyncedAt(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({ lastSyncedAt: new Date().toISOString() })
    );
  } catch {}
}

export async function writeOfflineCache<T>(key: string, data: T): Promise<void> {
  if (typeof window === 'undefined' || !key) return;
  const record = { key, updatedAt: new Date().toISOString(), data };
  const db = await openMirrorDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } else {
    try {
      localStorage.setItem(`hafsa_mirror_${key}`, JSON.stringify(record));
    } catch {}
  }
  touchOfflineMirrorSyncedAt();
}

export async function readOfflineCache<T>(key: string): Promise<T | null> {
  if (typeof window === 'undefined' || !key) return null;
  const db = await openMirrorDb();
  if (db) {
    const found = await new Promise<{ data?: T } | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve((req.result as { data?: T } | undefined) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (found && found.data !== undefined) return found.data;
  }
  try {
    const raw = localStorage.getItem(`hafsa_mirror_${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.data !== undefined ? (parsed.data as T) : null;
  } catch {
    return null;
  }
}

export async function clearStaffOfflineMirror(): Promise<void> {
  if (typeof window === 'undefined') return;
  const db = await openMirrorDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

/**
 * True when running inside the Electron Local-First Desktop Hub (`http://127.0.0.1:3456`).
 * The local API server lives on loopback, so it is ALWAYS reachable even with zero internet —
 * browser `navigator.onLine` must never block local login, sales or operations in this mode.
 */
const DESKTOP_LAUNCH_STORAGE_KEY = 'hafsa_desktop_launch_id';

/**
 * Ensures closing & reopening the Electron Desktop App ALWAYS requires a fresh password login:
 * compares Electron's per-launch `launchSessionId` against `sessionStorage` and purges any
 * leftover auth tokens from `localStorage`/`sessionStorage` on a new launch.
 */
export function ensureFreshDesktopLaunchSession(): void {
  if (typeof window === 'undefined') return;
  const bridge = (
    window as unknown as { mizanDesktop?: { isDesktop?: boolean; launchSessionId?: string } }
  ).mizanDesktop;
  const launchId = bridge?.isDesktop ? String(bridge.launchSessionId || '').trim() : '';
  if (!launchId) return;
  try {
    const seen = sessionStorage.getItem(DESKTOP_LAUNCH_STORAGE_KEY);
    if (seen !== launchId) {
      localStorage.removeItem('nuts_admin_session');
      localStorage.removeItem('admin_token');
      sessionStorage.removeItem('admin_token');
      sessionStorage.removeItem('hafsa_pos_token_v1');
      sessionStorage.removeItem('hafsa_pos_role_v1');
      sessionStorage.setItem(DESKTOP_LAUNCH_STORAGE_KEY, launchId);
    }
  } catch {}
}

export function isDesktopLocalHubRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = (window as unknown as { mizanDesktop?: { isDesktop?: boolean } }).mizanDesktop;
  if (!bridge?.isDesktop) return false;
  const host = window.location?.hostname || '';
  return host === '127.0.0.1' || host === 'localhost';
}

export function triggerDesktopShiftCloseVaultBackup(): void {
  if (typeof window === 'undefined') return;
  const bridge = (
    window as unknown as { mizanDesktop?: { runBackupNow?: (reason?: string) => Promise<unknown> } }
  ).mizanDesktop;
  void bridge?.runBackupNow?.('shift_close')?.finally(() => {
    window.dispatchEvent(new CustomEvent('hafsa:desktop-backup-updated'));
  });
}

/** Hub-aware replacement for `!navigator.onLine` (always false on the Desktop Local Hub). */
export function isBrowserNetworkOffline(): boolean {
  if (typeof navigator === 'undefined' || isDesktopLocalHubRuntime()) return false;
  return navigator.onLine === false;
}

export function isAppOfflineNow(): boolean {
  if (typeof window === 'undefined') return false;
  if (isDesktopLocalHubRuntime()) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return softOfflineFlag;
}

export function markNetworkConnectivityState(online: boolean): void {
  const nextSoftOffline = !online;
  if (softOfflineFlag === nextSoftOffline) return;
  softOfflineFlag = nextSoftOffline;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(LAST_ONLINE_FAILURE_EVENT, { detail: { online } })
    );
  }
}

export function isLikelyOfflineError(err?: unknown): boolean {
  if (isAppOfflineNow()) return true;
  if (!err) return false;
  const msg = String(
    err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  ).toLowerCase();
  return (
    err instanceof TypeError ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('err_network_changed') ||
    msg.includes('abort')
  );
}

export const CONNECTIVITY_CHANGED_EVENT = LAST_ONLINE_FAILURE_EVENT;

/**
 * Computes an offline Stock Card directly from cached `storeData.products` & `stockMovements`
 * when a specific product hasn't been fetched online yet.
 */
export function buildOfflineStockCardFallback(
  products: Product[],
  movements: StockMovementRecord[],
  productId: string
) {
  const prod = products.find((p) => p.id === productId) || products[0] || null;
  const filtered = prod
    ? movements.filter((m) => m.productId === prod.id)
    : movements;
  let totalIn = 0;
  let totalOut = 0;
  for (const m of filtered) {
    const qty = Number(m.qtyDelta || 0);
    if (qty >= 0) totalIn += qty;
    else totalOut += Math.abs(qty);
  }
  return {
    product: prod
      ? {
          id: prod.id,
          name: prod.name,
          stockKg: Number(prod.stockKg || 0),
          costPerKg: Number(prod.sellingMode === 'unit' ? prod.unitCost ?? prod.costPerKg : prod.costPerKg || 0),
          unitLabel: prod.sellingMode === 'unit' ? prod.unitLabel || 'قطعة' : 'كجم',
        }
      : null,
    summary: {
      movementsCount: filtered.length,
      totalIn: Math.round(totalIn * 1000) / 1000,
      totalOut: Math.round(totalOut * 1000) / 1000,
      netDelta: Math.round((totalIn - totalOut) * 1000) / 1000,
    },
    movements: filtered.slice(0, 200),
    parity: { ok: true, checkedProducts: products.length, mismatches: [] },
    movementTypeLabels: {
      supply_in: 'توريد مشتريات',
      pos_sale_out: 'بيع كاشير',
      online_sale_out: 'بيع أونلاين',
      return_in: 'مرتجع عميل',
      supply_return_out: 'مرتجع لمورد',
      stocktake_adjustment: 'تسوية جرد',
      roasting_shrinkage: 'هالك تحميص',
      warehouse_transfer: 'تحويل مخزني',
    },
  };
}

let prefetchedForToken = '';

/**
 * Runs ONCE per authenticated admin session (while online) to warm the IndexedDB offline mirror
 * so switching to ANY tab after internet drops shows complete tables immediately.
 */
export async function prefetchAdminOfflineMirrorOnce(
  token: string,
  role: string
): Promise<void> {
  // On Standalone Desktop Local Hub (`127.0.0.1:3456` backed by local SQLite WAL),
  // the local server never drops offline — skip 7 redundant full-history fetches & IndexedDB writes!
  if (typeof window === 'undefined' || !token || isDesktopLocalHubRuntime() || isAppOfflineNow()) return;
  const sig = `${role}:${token.slice(-16)}`;
  if (prefetchedForToken === sig) return;
  prefetchedForToken = sig;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'x-admin-token': token,
  };

  const fetchAndCache = async (url: string, cacheKey: string, transform?: (d: any) => any) => {
    try {
      const res = await fetch(url, { headers, credentials: 'include', cache: 'no-store' });
      if (!res.ok) return null;
      const json = await res.json().catch(() => null);
      if (!json) return null;
      const payload = transform ? transform(json) : json;
      await writeOfflineCache(cacheKey, payload);
      return payload;
    } catch {
      return null;
    }
  };

  const tasks: Array<Promise<unknown>> = [
    fetchAndCache('/api/admin/erp-modules', OFFLINE_MIRROR_KEYS.ERP_MODULES, (j) => ({
      warehouses: j.warehouses || [],
      warehouseTransfers: j.warehouseTransfers || [],
      bomRecipes: j.bomRecipes || [],
      prepMethods: j.prepMethods || [],
      productAddons: j.productAddons || [],
      deliveryCompanies: j.deliveryCompanies || [],
      suppliers: j.suppliers || [],
      employees: j.employees || [],
      diningHalls: j.diningHalls || [],
      expenseCategories: j.expenseCategories || [],
    })),
    fetchAndCache('/api/admin/inventory-adjustments', OFFLINE_MIRROR_KEYS.INVENTORY_ADJUSTMENTS),
  ];

  if (role === 'super_admin' || role === 'admin' || role === 'accountant') {
    tasks.push(
      fetchAndCache('/api/admin/accounting?preset=all', OFFLINE_MIRROR_KEYS.accounting('all')),
      fetchAndCache('/api/admin/audit-logs?limit=200', OFFLINE_MIRROR_KEYS.AUDIT_LOGS),
      (async () => {
        try {
          const [tRes, cRes] = await Promise.all([
            fetch('/api/admin/treasury', { headers, credentials: 'include', cache: 'no-store' }),
            fetch('/api/admin/credit', { headers, credentials: 'include', cache: 'no-store' }),
          ]);
          const trsData = tRes.ok ? await tRes.json().catch(() => null) : null;
          const crdData = cRes.ok ? await cRes.json().catch(() => null) : null;
          if (trsData || crdData) {
            await writeOfflineCache(OFFLINE_MIRROR_KEYS.TREASURY_CREDIT, { trsData, crdData });
          }
        } catch {}
      })()
    );
  }

  if (role === 'super_admin' || role === 'admin') {
    tasks.push(
      fetchAndCache('/api/admin/staff', OFFLINE_MIRROR_KEYS.STAFF_ACCOUNTS, (j) => ({
        staffAccounts: Array.isArray(j.staffAccounts) ? j.staffAccounts : [],
        dbHealth: j.dbHealth || null,
      }))
    );
  }

  await Promise.allSettled(tasks);
}
