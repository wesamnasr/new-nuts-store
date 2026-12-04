/**
 * Multi-Day / 30+ Day Offline POS Operations Outbox & Salted Offline Staff Auth Cache
 * (`src/lib/pos-offline-ops.ts`)
 *
 * Persists offline shift openings/closings, petty cash expenses, and drawer cash movements
 * into both `localStorage` and Electron's crash-safe SQLite WAL store (`offline_ops`),
 * plus salted one-way SHA-256 staff verifiers (`offline_auth_cache`) — NEVER plaintext passwords or PINs.
 */

import type { AdminRole } from '@/types/store';
import { notifyOfflineOutboxChanged } from './pos-offline-returns';

export const POS_OFFLINE_OPS_STORAGE_KEY = 'hafsa_pos_offline_ops_v1';
export const POS_OFFLINE_AUTH_STORAGE_KEY = 'hafsa_pos_offline_auth_v1';

export type OfflinePosOpType =
  | 'open_shift'
  | 'close_shift'
  | 'add_expense'
  | 'cash_movement'
  | 'catalog_import';

export interface PosOfflineOpRecord {
  id: string;
  clientIdempotencyKey: string;
  opType: OfflinePosOpType;
  createdAt: string;
  queuedAt: string;
  registerId: string;
  registerName?: string;
  clientShiftId: string;
  shiftNumber?: string;
  actorUsername?: string;
  actorDisplayName?: string;
  /** One-way salted SHA-256 digest of Manager PIN verified locally offline (NEVER plaintext) */
  offlinePinDigest?: string;
  /** Sanitized op payload (NEVER contains plaintext passwords or PINs) */
  payload: Record<string, any>;
  offlinePendingSync: true;
}

export interface OfflineStaffAuthEntry {
  username: string;
  displayName: string;
  role: AdminRole;
  staffId?: string;
  salt?: string;
  verifier?: string;
  cachedAt: string;
}

interface DesktopOfflineOpsBridge {
  listOps?: () => Promise<PosOfflineOpRecord[]>;
  enqueueOp?: (op: PosOfflineOpRecord) => Promise<PosOfflineOpRecord[]>;
  removeOps?: (keysOrIds: string[]) => Promise<PosOfflineOpRecord[]>;
  clearOps?: () => Promise<PosOfflineOpRecord[]>;
  saveOfflineAuth?: (entry: OfflineStaffAuthEntry) => Promise<OfflineStaffAuthEntry[]>;
  listOfflineAuth?: () => Promise<OfflineStaffAuthEntry[]>;
  getLastOfflineAuth?: () => Promise<OfflineStaffAuthEntry | null>;
}

interface DesktopConfigBridge {
  isDesktop?: boolean;
  getConfig?: () => Promise<{ activeConnectionKind?: 'remote' | 'local' | 'local_failover' }>;
  offlineQueue?: DesktopOfflineOpsBridge;
}

function getDesktopBridge(): DesktopConfigBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { mizanDesktop?: DesktopConfigBridge }).mizanDesktop;
  return api?.isDesktop ? api : null;
}

function getDesktopOpsBridge(): DesktopOfflineOpsBridge | null {
  const api = getDesktopBridge()?.offlineQueue;
  return api && typeof api.enqueueOp === 'function' ? api : null;
}

/**
 * Returns true when Electron booted into temporary `local_failover` (127.0.0.1 shell while offline).
 * In `local_failover`, all POS mutations MUST route into the shared SQLite WAL outbox instead of
 * writing into an isolated local `store-db.json`.
 */
export async function detectDesktopLocalFailover(): Promise<boolean> {
  const api = getDesktopBridge();
  if (!api?.getConfig) return false;
  try {
    const cfg = await api.getConfig();
    return cfg?.activeConnectionKind === 'local_failover' || cfg?.activeConnectionKind === 'local';
  } catch {
    return false;
  }
}

export function generateOfflineOpIdempotencyKey(opType: OfflinePosOpType): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem-op-${opType}-${crypto.randomUUID()}`;
  }
  return `idem-op-${opType}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function computeBrowserOfflineStaffDigest(
  salt: string,
  username: string,
  password: string
): Promise<string> {
  const cleanUser = String(username || '').trim().toLowerCase();
  const payload = `${String(salt || '').trim()}:${cleanUser}:${String(password || '')}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const hashBuf = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

// -------------------- Offline Staff Auth Verifiers --------------------

export function getOfflineStaffAuthList(): OfflineStaffAuthEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(POS_OFFLINE_AUTH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function hydrateOfflineStaffAuthFromDesktop(): Promise<OfflineStaffAuthEntry[]> {
  if (typeof window === 'undefined') return [];
  const localList = getOfflineStaffAuthList();
  const bridge = getDesktopOpsBridge();
  if (!bridge?.listOfflineAuth) return localList;
  try {
    const desktopList = await bridge.listOfflineAuth();
    if (!Array.isArray(desktopList)) return localList;
    const map = new Map<string, OfflineStaffAuthEntry>();
    for (const item of [...localList, ...desktopList]) {
      const key = String(item?.username || '').trim().toLowerCase();
      if (!key) continue;
      const prev = map.get(key);
      if (!prev || new Date(item.cachedAt || 0).getTime() >= new Date(prev.cachedAt || 0).getTime()) {
        map.set(key, { ...item, username: key });
      }
    }
    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.cachedAt || 0).getTime() - new Date(a.cachedAt || 0).getTime()
    );
    localStorage.setItem(POS_OFFLINE_AUTH_STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return localList;
  }
}

export function saveOfflineStaffAuthEntry(entry: Omit<OfflineStaffAuthEntry, 'cachedAt'>): void {
  if (typeof window === 'undefined') return;
  const cleanUser = String(entry.username || '').trim().toLowerCase();
  if (!cleanUser) return;
  const normalized: OfflineStaffAuthEntry = {
    username: cleanUser,
    displayName: String(entry.displayName || cleanUser).trim(),
    role: entry.role || 'cashier',
    staffId: entry.staffId,
    salt: entry.salt,
    verifier: entry.verifier,
    cachedAt: new Date().toISOString(),
  };
  try {
    const list = getOfflineStaffAuthList().filter((e) => e.username.toLowerCase() !== cleanUser);
    list.unshift(normalized);
    localStorage.setItem(POS_OFFLINE_AUTH_STORAGE_KEY, JSON.stringify(list));
  } catch {}
  const bridge = getDesktopOpsBridge();
  if (bridge?.saveOfflineAuth) {
    void bridge.saveOfflineAuth(normalized).catch(() => {});
  }
}

export async function getLastOfflineStaffSession(): Promise<OfflineStaffAuthEntry | null> {
  const merged = await hydrateOfflineStaffAuthFromDesktop();
  return merged.length > 0 ? merged[0] : null;
}

export async function verifyOfflineStaffCredentialsLocally(
  username: string,
  password: string
): Promise<{ ok: boolean; entry?: OfflineStaffAuthEntry; error?: string }> {
  const cleanUser = String(username || '').trim().toLowerCase();
  const rawPass = String(password || '');
  if (!cleanUser || !rawPass.trim()) {
    return { ok: false, error: 'يرجى إدخال اسم المستخدم وكلمة المرور' };
  }
  const list = await hydrateOfflineStaffAuthFromDesktop();
  const matched = list.find((e) => e.username.toLowerCase() === cleanUser);
  if (!matched || !matched.salt || !matched.verifier) {
    return {
      ok: false,
      error:
        'لا توجد بيانات تحقق أوفلاين محفوظة لهذا الحساب على هذا الجهاز — يرجى تسجيل الدخول أونلاين مرة واحدة على الأقل لتفعيل العمل أوفلاين.',
    };
  }
  const digest = await computeBrowserOfflineStaffDigest(matched.salt, cleanUser, rawPass);
  if (!digest || digest.toLowerCase() !== matched.verifier.toLowerCase()) {
    return { ok: false, error: 'كلمة المرور غير صحيحة — تعذر التحقق أوفلاين' };
  }
  return { ok: true, entry: matched };
}

// -------------------- Offline Shift / Expense / Drawer Ops Outbox --------------------

export function getPosOfflineOpsQueue(): PosOfflineOpRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(POS_OFFLINE_OPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function hydratePosOfflineOpsFromDesktop(): Promise<PosOfflineOpRecord[]> {
  if (typeof window === 'undefined') return [];
  const localQueue = getPosOfflineOpsQueue();
  const bridge = getDesktopOpsBridge();
  if (!bridge?.listOps) return localQueue;
  try {
    const desktopList = await bridge.listOps();
    if (!Array.isArray(desktopList)) return localQueue;
    const mergedMap = new Map<string, PosOfflineOpRecord>();
    for (const item of [...desktopList, ...localQueue]) {
      const key = String(item.clientIdempotencyKey || item.id);
      mergedMap.set(key, item);
    }
    const merged = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(a.createdAt || a.queuedAt).getTime() - new Date(b.createdAt || b.queuedAt).getTime()
    );
    localStorage.setItem(POS_OFFLINE_OPS_STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return localQueue;
  }
}

export function enqueuePosOfflineOp(
  op: Omit<PosOfflineOpRecord, 'queuedAt' | 'offlinePendingSync'> & { queuedAt?: string }
): PosOfflineOpRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const queue = getPosOfflineOpsQueue();
    const key = op.clientIdempotencyKey || generateOfflineOpIdempotencyKey(op.opType);
    const cleanPayload = op.payload && typeof op.payload === 'object' ? { ...op.payload } : {};
    delete cleanPayload.employeePassword;
    delete cleanPayload.managerPin;
    delete cleanPayload.password;
    const normalized: PosOfflineOpRecord = {
      ...op,
      id: op.id || key,
      clientIdempotencyKey: key,
      payload: cleanPayload,
      createdAt: op.createdAt || new Date().toISOString(),
      queuedAt: op.queuedAt || new Date().toISOString(),
      offlinePendingSync: true,
    };
    const idx = queue.findIndex((q) => q.clientIdempotencyKey === key || q.id === normalized.id);
    if (idx >= 0) queue[idx] = normalized;
    else queue.push(normalized);
    queue.sort(
      (a, b) => new Date(a.createdAt || a.queuedAt).getTime() - new Date(b.createdAt || b.queuedAt).getTime()
    );
    localStorage.setItem(POS_OFFLINE_OPS_STORAGE_KEY, JSON.stringify(queue));
    const bridge = getDesktopOpsBridge();
    if (bridge?.enqueueOp) {
      void bridge.enqueueOp(normalized).catch(() => {});
    }
    notifyOfflineOutboxChanged();
    return queue;
  } catch {
    return [];
  }
}

export async function removePosOfflineOpsAsync(keysOrIds: string[]): Promise<PosOfflineOpRecord[]> {
  if (typeof window === 'undefined') return [];
  try {
    const targets = new Set((keysOrIds || []).map(String));
    const remaining = getPosOfflineOpsQueue().filter(
      (o) => !targets.has(String(o.clientIdempotencyKey || '')) && !targets.has(String(o.id || ''))
    );
    localStorage.setItem(POS_OFFLINE_OPS_STORAGE_KEY, JSON.stringify(remaining));
    const bridge = getDesktopOpsBridge();
    if (bridge?.removeOps) {
      await bridge.removeOps(keysOrIds).catch(() => {});
    }
    notifyOfflineOutboxChanged();
    return remaining;
  } catch {
    return [];
  }
}

export async function clearPosOfflineOps(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(POS_OFFLINE_OPS_STORAGE_KEY);
    const bridge = getDesktopOpsBridge();
    if (bridge?.clearOps) {
      await bridge.clearOps().catch(() => {});
    }
    notifyOfflineOutboxChanged();
  } catch {}
}
