import {
  Category,
  Coupon,
  Order,
  PosRegisterConfig,
  PosReturnRecord,
  PosShift,
  Product,
  StoreSettings,
  VipMember,
} from '@/types/store';
import {
  hydratePosOfflineReturnsFromDesktop,
  notifyOfflineOutboxChanged,
  removePosOfflineReturnsAsync,
  type OfflineManagerPinVerifier,
} from './pos-offline-returns';

export const POS_OFFLINE_QUEUE_STORAGE_KEY = 'nuts_pos_offline_queue';
export const POS_IDB_NAME = 'mizan_pos_offline_db';
export const POS_IDB_VERSION = 1;

export interface PosOfflineQueueItem extends Order {
  queuedAt: string;
  offlineSyncStatus?: 'pending' | 'syncing' | 'failed';
}

export interface PosOfflineCatalogSnapshot {
  id: 'active_snapshot';
  updatedAt: string;
  products: Product[];
  categories: Category[];
  coupons: Coupon[];
  vipMembers: VipMember[];
  activeShift: PosShift | null;
  posRegisters: PosRegisterConfig[];
  recentPosOrders?: Order[];
  posReturns?: PosReturnRecord[];
  offlinePinVerifier?: OfflineManagerPinVerifier | null;
  settings?: StoreSettings;
}

interface DesktopOfflineQueueBridge {
  getInfo: () => Promise<{ engine: string; dir: string; pendingCount: number }>;
  list: () => Promise<PosOfflineQueueItem[]>;
  enqueue: (invoice: PosOfflineQueueItem) => Promise<PosOfflineQueueItem[]>;
  remove: (keysOrNumbers: string[]) => Promise<PosOfflineQueueItem[]>;
  clear: () => Promise<PosOfflineQueueItem[]>;
  saveSnapshot: (snapshot: Omit<PosOfflineCatalogSnapshot, 'id' | 'updatedAt'>) => Promise<{ ok: boolean }>;
  loadSnapshot: () => Promise<PosOfflineCatalogSnapshot | null>;
}

function getDesktopOfflineBridge(): DesktopOfflineQueueBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { mizanDesktop?: { offlineQueue?: DesktopOfflineQueueBridge } })
    .mizanDesktop?.offlineQueue;
  return api && typeof api.enqueue === 'function' ? api : null;
}

export function generateOfflineIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem-${crypto.randomUUID()}`;
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function openPosIndexedDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(POS_IDB_NAME, POS_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('catalog_snapshots')) {
          db.createObjectStore('catalog_snapshots', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('offline_invoices')) {
          db.createObjectStore('offline_invoices', { keyPath: 'orderNumber' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Persists the complete POS catalog, barcodes, VIP balances, coupons, and active shift in IndexedDB
 * so the POS continues operating after a full page reload without internet.
 */
export async function savePosOfflineSnapshot(
  snapshot: Omit<PosOfflineCatalogSnapshot, 'id' | 'updatedAt'>
): Promise<void> {
  const desktopBridge = getDesktopOfflineBridge();
  if (desktopBridge) {
    try {
      await desktopBridge.saveSnapshot(snapshot);
    } catch {}
  }
  const idb = await openPosIndexedDb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction('catalog_snapshots', 'readwrite');
      const store = tx.objectStore('catalog_snapshots');
      store.put({
        ...snapshot,
        id: 'active_snapshot',
        updatedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      idb.close();
      resolve();
    }
  });
}

/**
 * Loads the cached POS catalog & shift snapshot from IndexedDB when offline.
 */
export async function loadPosOfflineSnapshot(): Promise<PosOfflineCatalogSnapshot | null> {
  const desktopBridge = getDesktopOfflineBridge();
  if (desktopBridge) {
    try {
      const desktopSnap = await desktopBridge.loadSnapshot();
      if (desktopSnap && Array.isArray(desktopSnap.products)) {
        return desktopSnap;
      }
    } catch {}
  }
  const idb = await openPosIndexedDb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction('catalog_snapshots', 'readonly');
      const store = tx.objectStore('catalog_snapshots');
      const getReq = store.get('active_snapshot');
      getReq.onsuccess = () => {
        const result = (getReq.result as PosOfflineCatalogSnapshot | undefined) || null;
        idb.close();
        resolve(result);
      };
      getReq.onerror = () => {
        idb.close();
        resolve(null);
      };
    } catch {
      idb.close();
      resolve(null);
    }
  });
}

async function mirrorOfflineInvoiceToIdb(item: PosOfflineQueueItem): Promise<void> {
  const idb = await openPosIndexedDb();
  if (!idb) return;
  try {
    const tx = idb.transaction('offline_invoices', 'readwrite');
    tx.objectStore('offline_invoices').put(item);
    tx.oncomplete = () => idb.close();
    tx.onerror = () => idb.close();
  } catch {
    idb.close();
  }
}

async function deleteOfflineInvoicesFromIdb(idsOrNumbers: string[]): Promise<void> {
  const idb = await openPosIndexedDb();
  if (!idb) return;
  try {
    const tx = idb.transaction('offline_invoices', 'readwrite');
    const store = tx.objectStore('offline_invoices');
    for (const key of idsOrNumbers) {
      store.delete(key);
    }
    tx.oncomplete = () => idb.close();
    tx.onerror = () => idb.close();
  } catch {
    idb.close();
  }
}

/**
 * Retrieves the current offline queue from localStorage safely.
 */
export function getPosOfflineQueue(): PosOfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(POS_OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed to read POS offline queue:', err);
    return [];
  }
}

/**
 * Hydrates localStorage from the crash-safe Electron WAL / SQLite store on desktop boot
 * so zero offline invoices are lost even after sudden power loss or browser cache reset.
 */
export async function hydratePosOfflineQueueFromDesktop(): Promise<PosOfflineQueueItem[]> {
  if (typeof window === 'undefined') return [];
  const desktopBridge = getDesktopOfflineBridge();
  const localQueue = getPosOfflineQueue();
  if (!desktopBridge) return localQueue;
  try {
    const desktopList = await desktopBridge.list();
    if (!Array.isArray(desktopList)) return localQueue;
    const mergedMap = new Map<string, PosOfflineQueueItem>();
    for (const item of [...desktopList, ...localQueue]) {
      const key = String(item.clientIdempotencyKey || item.orderNumber || item.id);
      mergedMap.set(key, item);
    }
    const merged = Array.from(mergedMap.values());
    localStorage.setItem(POS_OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return localQueue;
  }
}

/**
 * Adds an offline invoice with a guaranteed UUID v4 `clientIdempotencyKey` to
 * localStorage + IndexedDB + Electron Desktop Crash-Safe WAL/SQLite store.
 */
export function enqueuePosOfflineInvoice(order: Order): PosOfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const queue = getPosOfflineQueue();
    const idempotencyKey = order.clientIdempotencyKey || generateOfflineIdempotencyKey();
    const item: PosOfflineQueueItem = {
      ...order,
      clientIdempotencyKey: idempotencyKey,
      queuedAt: new Date().toISOString(),
      offlineSyncStatus: 'pending',
    };
    const existingIndex = queue.findIndex(
      (q) =>
        (q.clientIdempotencyKey && q.clientIdempotencyKey === idempotencyKey) ||
        q.id === item.id ||
        q.orderNumber === item.orderNumber
    );
    if (existingIndex >= 0) {
      queue[existingIndex] = item;
    } else {
      queue.push(item);
    }
    localStorage.setItem(POS_OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(queue));
    void mirrorOfflineInvoiceToIdb(item);
    const desktopBridge = getDesktopOfflineBridge();
    if (desktopBridge) {
      void desktopBridge.enqueue(item).catch(() => {});
    }
    notifyOfflineOutboxChanged();
    return queue;
  } catch (err) {
    console.error('Failed to enqueue POS offline invoice:', err);
    return [];
  }
}

/**
 * Removes one or more invoices from the offline queue by idempotency key, ID, or orderNumber.
 */
export function removePosOfflineInvoices(idsOrNumbers: string[]): PosOfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const queue = getPosOfflineQueue();
    const remaining = queue.filter(
      (item) =>
        !idsOrNumbers.includes(item.id) &&
        !idsOrNumbers.includes(item.orderNumber) &&
        !(item.clientIdempotencyKey && idsOrNumbers.includes(item.clientIdempotencyKey))
    );
    localStorage.setItem(POS_OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(remaining));
    void deleteOfflineInvoicesFromIdb(idsOrNumbers);
    const desktopBridge = getDesktopOfflineBridge();
    if (desktopBridge) {
      void desktopBridge.remove(idsOrNumbers).catch(() => {});
    }
    return remaining;
  } catch (err) {
    console.error('Failed to remove synced invoices from offline queue:', err);
    return [];
  }
}

/**
 * Clears the entire offline queue across localStorage, IndexedDB, and Desktop WAL store.
 */
export function clearPosOfflineQueue(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(POS_OFFLINE_QUEUE_STORAGE_KEY);
    void openPosIndexedDb().then((idb) => {
      if (!idb) return;
      const tx = idb.transaction('offline_invoices', 'readwrite');
      tx.objectStore('offline_invoices').clear();
      tx.oncomplete = () => idb.close();
    });
    const desktopBridge = getDesktopOfflineBridge();
    if (desktopBridge) {
      void desktopBridge.clear().catch(() => {});
    }
    notifyOfflineOutboxChanged();
  } catch (err) {
    console.error('Failed to clear POS offline queue:', err);
  }
}

/**
 * Removes one or more invoices from localStorage, IndexedDB, and Desktop SQLite WAL store,
 * awaiting Desktop IPC persistence so rapid reloads never resurrect already-synced invoices.
 */
export async function removePosOfflineInvoicesAsync(
  idsOrNumbers: string[]
): Promise<PosOfflineQueueItem[]> {
  if (typeof window === 'undefined') return [];
  try {
    const queue = getPosOfflineQueue();
    const remaining = queue.filter(
      (item) =>
        !idsOrNumbers.includes(item.id) &&
        !idsOrNumbers.includes(item.orderNumber) &&
        !(item.clientIdempotencyKey && idsOrNumbers.includes(item.clientIdempotencyKey))
    );
    localStorage.setItem(POS_OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(remaining));
    await Promise.allSettled([
      deleteOfflineInvoicesFromIdb(idsOrNumbers),
      (async () => {
        const desktopBridge = getDesktopOfflineBridge();
        if (desktopBridge) await desktopBridge.remove(idsOrNumbers);
      })(),
    ]);
    notifyOfflineOutboxChanged();
    return remaining;
  } catch (err) {
    console.error('Failed to remove synced invoices from offline queue:', err);
    return [];
  }
}

/**
 * Synchronizes all pending offline invoices to POST /api/pos (`action: 'sync_offline_invoices'`)
 * which routes directly into the unified `executeSale({ channel: 'offline_sync' })` command
 * with strict `clientIdempotencyKey` deduplication.
 */
export async function syncPosOfflineQueue(
  token?: string,
  context?: { registerId?: string; shiftId?: string }
): Promise<{
  success: boolean;
  syncedCount: number;
  syncedReturnsCount: number;
  remainingCount: number;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return {
      success: false,
      syncedCount: 0,
      syncedReturnsCount: 0,
      remainingCount: 0,
      error: 'Window not available',
    };
  }

  const queue = await hydratePosOfflineQueueFromDesktop();
  const returnsQueue = await hydratePosOfflineReturnsFromDesktop();
  if (queue.length === 0 && returnsQueue.length === 0) {
    return { success: true, syncedCount: 0, syncedReturnsCount: 0, remainingCount: 0 };
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['x-admin-token'] = token;
    }

    let syncedCount = 0;
    let remainingInvoices = queue;

    // Step A: Replay offline sales FIRST so offline returns referencing them find their parent order
    if (queue.length > 0) {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'sync_offline_invoices',
          registerId: context?.registerId || undefined,
          shiftId: context?.shiftId || undefined,
          invoices: queue,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return {
          success: false,
          syncedCount: 0,
          syncedReturnsCount: 0,
          remainingCount: queue.length + returnsQueue.length,
          error: errData.error || 'فشلت مزامنة فواتير الطوارئ',
        };
      }

      const data = await res.json();
      const syncedOrders: Order[] = data.syncedOrders || [];
      const syncedIdentifiers: string[] = [];
      for (const o of syncedOrders) {
        if (o.orderNumber) syncedIdentifiers.push(o.orderNumber);
        if (o.id) syncedIdentifiers.push(o.id);
        if (o.clientIdempotencyKey) syncedIdentifiers.push(o.clientIdempotencyKey);
      }
      remainingInvoices = await removePosOfflineInvoicesAsync(syncedIdentifiers);
      syncedCount = syncedOrders.length;
    }

    // Step B: Replay offline returns into unified executeReturn
    let syncedReturnsCount = 0;
    let remainingReturns = returnsQueue;

    if (returnsQueue.length > 0) {
      const retRes = await fetch('/api/pos', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'sync_offline_returns',
          registerId: context?.registerId || undefined,
          shiftId: context?.shiftId || undefined,
          returns: returnsQueue,
        }),
      });

      if (!retRes.ok) {
        const errData = await retRes.json().catch(() => ({}));
        return {
          success: false,
          syncedCount,
          syncedReturnsCount: 0,
          remainingCount: remainingInvoices.length + returnsQueue.length,
          error: errData.error || 'فشلت مزامنة مرتجعات الأوفلاين',
        };
      }

      const retData = await retRes.json();
      const syncedKeys: string[] = Array.isArray(retData.syncedKeys) ? retData.syncedKeys : [];
      for (const r of retData.syncedReturns || []) {
        if (r.returnNumber) syncedKeys.push(r.returnNumber);
        if (r.id) syncedKeys.push(r.id);
        if (r.clientIdempotencyKey) syncedKeys.push(r.clientIdempotencyKey);
      }
      remainingReturns = await removePosOfflineReturnsAsync(syncedKeys);
      syncedReturnsCount = Array.isArray(retData.syncedReturns) ? retData.syncedReturns.length : 0;
    }

    return {
      success: true,
      syncedCount,
      syncedReturnsCount,
      remainingCount: remainingInvoices.length + remainingReturns.length,
    };
  } catch (err: any) {
    console.error('syncPosOfflineQueue network error:', err);
    return {
      success: false,
      syncedCount: 0,
      syncedReturnsCount: 0,
      remainingCount: queue.length + returnsQueue.length,
      error: err.message || 'خطأ في الاتصال بالشبكة أثناء المزامنة',
    };
  }
}
