/**
 * Crash-Safe Offline POS Return Outbox & Offline Manager PIN Verifier (`src/lib/pos-offline-returns.ts`)
 *
 * Allows cashiers & admins to process partial/full returns while 100% offline
 * (against BOTH previously synced invoices AND newly created offline invoices),
 * persisting to localStorage + Desktop SQLite WAL outbox without storing plaintext PINs.
 */

import type { PosReturnItem, PosReturnRecord } from '@/types/store';

export const POS_OFFLINE_RETURNS_STORAGE_KEY = 'hafsa_pos_offline_returns_v1';
export const OFFLINE_OUTBOX_CHANGED_EVENT = 'hafsa:offline-outbox-changed';

export interface OfflineManagerPinVerifier {
  salt: string;
  verifier: string;
}

export interface PosOfflineReturnQueueItem extends PosReturnRecord {
  clientIdempotencyKey: string;
  queuedAt: string;
  offlinePendingSync: true;
  customerPhone?: string;
  allowNoShiftRefund?: boolean;
  /** One-way salted SHA-256 digest of Manager PIN verified locally offline (NEVER plaintext) */
  offlinePinDigest?: string;
}

interface DesktopOfflineReturnsBridge {
  listReturns?: () => Promise<PosOfflineReturnQueueItem[]>;
  enqueueReturn?: (ret: PosOfflineReturnQueueItem) => Promise<PosOfflineReturnQueueItem[]>;
  removeReturns?: (keysOrNumbers: string[]) => Promise<PosOfflineReturnQueueItem[]>;
  clearReturns?: () => Promise<PosOfflineReturnQueueItem[]>;
}

function getDesktopReturnsBridge(): DesktopOfflineReturnsBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { mizanDesktop?: { offlineQueue?: DesktopOfflineReturnsBridge } })
    .mizanDesktop?.offlineQueue;
  return api && typeof api.enqueueReturn === 'function' ? api : null;
}

export function notifyOfflineOutboxChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(OFFLINE_OUTBOX_CHANGED_EVENT));
  } catch {}
}

export function generateReturnIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem-ret-${crypto.randomUUID()}`;
  }
  return `idem-ret-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Computes the one-way SHA-256 hex digest of `${salt}:${pin}` in the browser using WebCrypto.
 * Matches server `computeOfflineManagerPinDigest(salt, pin)` identically.
 */
export async function computeBrowserOfflinePinDigest(
  salt: string,
  pin: string
): Promise<string> {
  const payload = `${String(salt || '').trim()}:${String(pin || '').trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const hashBuf = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

export async function verifyOfflineManagerPinLocally(
  pin: string,
  verifier: OfflineManagerPinVerifier | null | undefined
): Promise<{ ok: boolean; digest?: string; error?: string }> {
  const cleanPin = String(pin || '').trim();
  if (!cleanPin) {
    return { ok: false, error: 'يرجى إدخال كود المدير السري' };
  }
  if (!verifier?.salt || !verifier?.verifier) {
    return {
      ok: false,
      error: 'تعذر التحقق من كود المدير أوفلاين (يرجى تسجيل الدخول أونلاين مرة واحدة على الأقل لتحديث مفاتيح الأمان)',
    };
  }
  const digest = await computeBrowserOfflinePinDigest(verifier.salt, cleanPin);
  if (!digest || digest.toLowerCase() !== verifier.verifier.toLowerCase()) {
    return { ok: false, error: 'كود المدير السري غير صحيح — يرجى المحاولة مرة أخرى' };
  }
  return { ok: true, digest };
}

export function getPosOfflineReturnsQueue(): PosOfflineReturnQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(POS_OFFLINE_RETURNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function hydratePosOfflineReturnsFromDesktop(): Promise<PosOfflineReturnQueueItem[]> {
  if (typeof window === 'undefined') return [];
  const localQueue = getPosOfflineReturnsQueue();
  const bridge = getDesktopReturnsBridge();
  if (!bridge?.listReturns) return localQueue;
  try {
    const desktopList = await bridge.listReturns();
    if (!Array.isArray(desktopList)) return localQueue;
    const mergedMap = new Map<string, PosOfflineReturnQueueItem>();
    for (const item of [...desktopList, ...localQueue]) {
      const key = String(item.clientIdempotencyKey || item.returnNumber || item.id);
      mergedMap.set(key, item);
    }
    const merged = Array.from(mergedMap.values());
    localStorage.setItem(POS_OFFLINE_RETURNS_STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return localQueue;
  }
}

export function buildOfflineReturnRecord(params: {
  orderId: string;
  orderNumber: string;
  items: PosReturnItem[];
  refundMethod: PosReturnRecord['refundMethod'];
  reason: string;
  processedBy: string;
  processedByUsername?: string;
  shiftId?: string;
  registerId?: string;
  customerPhone?: string;
  allowNoShiftRefund?: boolean;
  offlinePinDigest?: string;
}): PosOfflineReturnQueueItem {
  const nowIso = new Date().toISOString();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const returnNumber = `RET-OFF-${suffix}`;
  const totalRefundAmount =
    Math.round(params.items.reduce((s, it) => s + (Number(it.refundAmount) || 0), 0) * 100) / 100;
  const key = generateReturnIdempotencyKey();

  return {
    id: `ret-off-${Date.now()}-${suffix.toLowerCase()}`,
    returnNumber,
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    shiftId: params.shiftId,
    registerId: params.registerId || 'reg-1',
    refundMethod: params.refundMethod,
    totalRefundAmount,
    items: params.items,
    reason: params.reason.trim(),
    processedBy: params.processedBy || 'كاشير الفرع',
    processedByUsername: params.processedByUsername || undefined,
    createdAt: nowIso,
    queuedAt: nowIso,
    clientIdempotencyKey: key,
    offlinePendingSync: true,
    customerPhone: params.customerPhone,
    allowNoShiftRefund: params.allowNoShiftRefund,
    offlinePinDigest: params.offlinePinDigest,
  };
}

export function enqueuePosOfflineReturn(
  record: PosOfflineReturnQueueItem
): PosOfflineReturnQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const queue = getPosOfflineReturnsQueue();
    const key = record.clientIdempotencyKey || generateReturnIdempotencyKey();
    const normalized: PosOfflineReturnQueueItem = {
      ...record,
      clientIdempotencyKey: key,
      offlinePendingSync: true,
      queuedAt: record.queuedAt || new Date().toISOString(),
    };
    const idx = queue.findIndex(
      (r) => r.clientIdempotencyKey === key || r.returnNumber === normalized.returnNumber || r.id === normalized.id
    );
    if (idx >= 0) queue[idx] = normalized;
    else queue.push(normalized);
    localStorage.setItem(POS_OFFLINE_RETURNS_STORAGE_KEY, JSON.stringify(queue));
    const bridge = getDesktopReturnsBridge();
    if (bridge?.enqueueReturn) {
      void bridge.enqueueReturn(normalized).catch(() => {});
    }
    notifyOfflineOutboxChanged();
    return queue;
  } catch {
    return [];
  }
}

export async function removePosOfflineReturnsAsync(
  keysOrNumbers: string[]
): Promise<PosOfflineReturnQueueItem[]> {
  if (typeof window === 'undefined') return [];
  try {
    const targets = new Set((keysOrNumbers || []).map(String));
    const remaining = getPosOfflineReturnsQueue().filter(
      (r) =>
        !targets.has(String(r.clientIdempotencyKey || '')) &&
        !targets.has(String(r.returnNumber || '')) &&
        !targets.has(String(r.id || ''))
    );
    localStorage.setItem(POS_OFFLINE_RETURNS_STORAGE_KEY, JSON.stringify(remaining));
    const bridge = getDesktopReturnsBridge();
    if (bridge?.removeReturns) {
      await bridge.removeReturns(keysOrNumbers).catch(() => {});
    }
    notifyOfflineOutboxChanged();
    return remaining;
  } catch {
    return [];
  }
}

export async function clearPosOfflineReturns(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(POS_OFFLINE_RETURNS_STORAGE_KEY);
    const bridge = getDesktopReturnsBridge();
    if (bridge?.clearReturns) {
      await bridge.clearReturns().catch(() => {});
    }
    notifyOfflineOutboxChanged();
  } catch {}
}
