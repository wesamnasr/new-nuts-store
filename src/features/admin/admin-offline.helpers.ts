/**
 * Offline Session & Mutation Helpers for Admin Dashboard (`src/features/admin/admin-offline.helpers.ts`)
 * Keeps `useAdminSession.ts` cleanly <= 500 lines (`AGENTS.md` §3).
 */

import type { AdminRole, DatabaseSchema, Order, OrderStatus, SupplyInvoice } from '@/types/store';
import { broadcastLiveSync } from '@/lib/live-sync';
import { verifyOfflineStaffCredentialsLocally } from '@/lib/pos-offline-ops';
import {
  clearStaffOfflineMirror,
  ensureFreshDesktopLaunchSession,
  isAppOfflineNow,
  isDesktopLocalHubRuntime,
  isLikelyOfflineError,
  markNetworkConnectivityState,
  OFFLINE_MIRROR_KEYS,
  readOfflineCache,
  writeOfflineCache,
} from '@/lib/offline-data-cache';
import {
  applyOptimisticStorePayloadPatch,
  enqueueAdminOfflineMutation,
  restoreOfflineAdminSessionFallback,
} from '@/lib/admin-offline-outbox';

export const ADMIN_SESSION_UPDATED_EVENT = 'hafsa:admin-session-updated';
export const ADMIN_SESSION_UNAUTHORIZED_EVENT = 'hafsa:admin-session-unauthorized';

export function notifyAdminSessionUpdated(session: {
  token: string;
  role: AdminRole;
  username?: string;
  displayName?: string;
  expiresAt?: number;
}): void {
  persistAdminSessionStorage(session);
  if (typeof window !== 'undefined') {
    void fetch('/api/admin/login', {
      method: 'GET',
      headers: { Authorization: `Bearer ${session.token}`, 'x-admin-token': session.token },
      credentials: 'same-origin',
      cache: 'no-store',
    }).catch(() => null);
    window.dispatchEvent(new CustomEvent(ADMIN_SESSION_UPDATED_EVENT, { detail: session }));
  }
}

export function notifyAdminSessionUnauthorized(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMIN_SESSION_UNAUTHORIZED_EVENT));
  }
}

export async function recheckAdminSessionOn401(): Promise<{
  valid: boolean;
  token?: string;
  role?: AdminRole;
  username?: string;
  displayName?: string;
}> {
  if (typeof window === 'undefined' || isAppOfflineNow()) return { valid: true };
  try {
    const savedToken = readStoredAdminToken();
    const headers: Record<string, string> = savedToken
      ? { Authorization: `Bearer ${savedToken}`, 'x-admin-token': savedToken }
      : {};
    const res = await fetch('/api/admin/login', {
      method: 'GET',
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data?.authenticated && data?.token) {
        const role: AdminRole = data.role || 'super_admin';
        persistAdminSessionStorage({
          token: data.token,
          role,
          username: data.username,
          displayName: data.displayName,
        });
        return {
          valid: true,
          token: data.token,
          role,
          username: data.username,
          displayName: data.displayName,
        };
      }
    }
    if (res.status === 401 || res.status === 403) return { valid: false };
    return { valid: true };
  } catch {
    return { valid: true };
  }
}

export function readStoredAdminToken(): string {
  if (typeof window === 'undefined') return '';
  ensureFreshDesktopLaunchSession();
  let tok = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
  if (!tok) {
    try {
      const raw = localStorage.getItem('nuts_admin_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.token && (parsed?.expiresAt ? parsed.expiresAt > Date.now() : true)) {
          tok = String(parsed.token);
        }
      }
    } catch {}
  }
  return tok;
}

export function persistAdminSessionStorage(params: {
  token: string;
  role: AdminRole;
  username?: string;
  displayName?: string;
  expiresAt?: number;
}): void {
  if (typeof window === 'undefined' || !params.token) return;
  sessionStorage.setItem('admin_token', params.token);
  localStorage.setItem('admin_token', params.token);
  sessionStorage.setItem('hafsa_pos_token_v1', params.token);
  sessionStorage.setItem('hafsa_pos_role_v1', params.role);
  localStorage.setItem(
    'nuts_admin_session',
    JSON.stringify({
      token: params.token,
      expiresAt: params.expiresAt || Date.now() + 24 * 60 * 60 * 1000,
      role: params.role,
      username: params.username || '',
      displayName: params.displayName || '',
    })
  );
}

export function clearAllAdminSessionStorage(clearMirror = false): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem('admin_token');
  sessionStorage.removeItem('hafsa_pos_token_v1');
  sessionStorage.removeItem('hafsa_pos_role_v1');
  localStorage.removeItem('nuts_admin_session');
  localStorage.removeItem('admin_token');
  if (clearMirror) {
    localStorage.removeItem('customer_auth_session');
    void clearStaffOfflineMirror();
  }
}

export async function tryRestoreOfflineAdminSession(): Promise<{
  token: string;
  role: AdminRole;
  username: string;
  cachedSupplyInvoices: SupplyInvoice[];
} | null> {
  if (isDesktopLocalHubRuntime()) return null;
  markNetworkConnectivityState(false);
  const offlineSess = await restoreOfflineAdminSessionFallback();
  if (!offlineSess || !offlineSess.token) return null;
  const cachedSup =
    (await readOfflineCache<SupplyInvoice[]>(OFFLINE_MIRROR_KEYS.SUPPLY_INVOICES)) || [];
  return { ...offlineSess, cachedSupplyInvoices: cachedSup };
}

export async function tryOfflineAdminLogin(
  username: string,
  password: string
): Promise<{
  ok: true;
  token: string;
  role: AdminRole;
  username: string;
  displayName?: string;
  cachedSupplyInvoices: SupplyInvoice[];
} | { ok: false; error: string }> {
  markNetworkConnectivityState(false);
  const verified = await verifyOfflineStaffCredentialsLocally(username.trim(), password);
  const entry = verified.ok ? verified.entry : undefined;
  if (!entry || entry.role === 'cashier' || entry.role === 'delivery_rider') {
    return {
      ok: false,
      error:
        verified.error ||
        'تعذر الدخول أوفلاين — تأكد من بيانات الدخول أو سجّل الدخول أونلاين مرة واحدة على هذا الجهاز أولاً',
    };
  }
  const role = entry.role as AdminRole;
  const token = localStorage.getItem('admin_token') || '';
  localStorage.setItem(
    'nuts_admin_session',
    JSON.stringify({
      token,
      expiresAt: Date.now() + 30 * 86400000,
      role,
      username: entry.username,
    })
  );
  const cachedSupplyInvoices =
    (await readOfflineCache<SupplyInvoice[]>(OFFLINE_MIRROR_KEYS.SUPPLY_INVOICES)) || [];
  return {
    ok: true,
    token,
    role,
    username: entry.username,
    displayName: entry.displayName,
    cachedSupplyInvoices,
  };
}

export function queueOfflineStoreUpdate(params: {
  payload: Record<string, unknown>;
  successMsg: string;
  storeData: DatabaseSchema | null;
  applyStoreSnapshot: (snapshot: DatabaseSchema) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}): boolean {
  enqueueAdminOfflineMutation({
    endpoint: '/api/store',
    method: 'PUT',
    body: params.payload,
    label: params.successMsg,
  });
  const patched = applyOptimisticStorePayloadPatch(params.storeData, params.payload);
  if (patched) params.applyStoreSnapshot(patched);
  params.showToast(`${params.successMsg} (محفوظ أوفلاين — سيُرفع تلقائياً)`);
  return true;
}

export function queueOfflineSupplyReview(params: {
  invoiceId: string;
  status: 'approved' | 'rejected';
  adminNotes?: string;
  supplyInvoices: SupplyInvoice[];
  setSupplyInvoices: (list: SupplyInvoice[]) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}): void {
  enqueueAdminOfflineMutation({
    endpoint: '/api/supply-invoices',
    method: 'PATCH',
    body: { invoiceId: params.invoiceId, status: params.status, adminNotes: params.adminNotes },
    label: params.status === 'approved' ? 'اعتماد فاتورة توريد' : 'رفض فاتورة توريد',
  });
  const nextList = params.supplyInvoices.map((inv) =>
    inv.id === params.invoiceId
      ? { ...inv, status: params.status, adminNotes: params.adminNotes }
      : inv
  );
  params.setSupplyInvoices(nextList);
  void writeOfflineCache(OFFLINE_MIRROR_KEYS.SUPPLY_INVOICES, nextList);
  params.showToast(
    params.status === 'approved'
      ? 'تم تسجيل اعتماد الفاتورة محلياً — سيُرفع تلقائياً'
      : 'تم تسجيل رفض الفاتورة محلياً — سيُرفع تلقائياً'
  );
}

export async function updateOrderStatusOnlineOrOffline(params: {
  orderId: string;
  status: OrderStatus;
  adminToken?: string;
  storeData: DatabaseSchema | null;
  orders: Order[];
  applyStoreSnapshot: (s: DatabaseSchema) => void;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}): Promise<void> {
  const applyOffline = () => {
    enqueueAdminOfflineMutation({
      endpoint: '/api/orders',
      method: 'PATCH',
      body: { orderId: params.orderId, status: params.status },
      label: 'تحديث حالة طلب',
    });
    if (params.storeData) {
      params.applyStoreSnapshot({
        ...params.storeData,
        orders: params.orders.map((o) =>
          o.id === params.orderId ? { ...o, status: params.status } : o
        ),
      });
    }
    params.showToast('تم تحديث حالة الطلب محلياً — سيُرفع تلقائياً');
  };
  if (isAppOfflineNow()) {
    applyOffline();
    return;
  }
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.adminToken) {
      headers['Authorization'] = `Bearer ${params.adminToken}`;
      headers['x-admin-token'] = params.adminToken;
    }
    const res = await fetch('/api/orders', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ orderId: params.orderId, status: params.status }),
    });
    if (res.ok) {
      await params.refreshStore({ force: true });
      broadcastLiveSync('sale');
      params.showToast('تم تحديث حالة الطلب بنجاح');
    }
  } catch (err) {
    if (isLikelyOfflineError(err)) {
      markNetworkConnectivityState(false);
      applyOffline();
    }
  }
}

export { isLikelyOfflineError };
