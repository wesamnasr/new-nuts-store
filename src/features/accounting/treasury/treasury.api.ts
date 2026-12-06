import type {
  SupplierRecord,
  SupplyInvoice,
  TreasuryAccountId,
  TreasuryTransaction,
} from '@/types/store';
import { getTokenHeader, SupplierStatementRow } from './treasury.constants';
import {
  isAppOfflineNow,
  isLikelyOfflineError,
  markNetworkConnectivityState,
  OFFLINE_MIRROR_KEYS,
  readOfflineCache,
  writeOfflineCache,
} from '@/lib/offline-data-cache';
import { notifyAdminSessionUnauthorized } from '@/features/admin/admin-offline.helpers';
import { enqueueAdminOfflineMutation, getAdminOfflineOutbox } from '@/lib/admin-offline-outbox';
import { projectTreasurySnapshotWithOfflineOutbox } from '@/lib/admin-offline-projection';

export function buildSuppliersStatement(
  supplyInvoices: SupplyInvoice[],
  suppliers: SupplierRecord[] = []
): SupplierStatementRow[] {
  const byId = new Map<string, SupplierRecord>();
  const byName = new Map<string, SupplierRecord>();
  for (const sup of suppliers) {
    byId.set(sup.id, sup);
    if (sup.name?.trim()) byName.set(sup.name.trim().toLowerCase(), sup);
  }

  const map = new Map<string, SupplierStatementRow>();
  for (const sup of suppliers) {
    map.set(sup.id, {
      supplierId: sup.id,
      supplierName: sup.name,
      phone: sup.phone,
      specialty: sup.specialty,
      paymentTerms: sup.paymentTerms,
      contactPerson: sup.contactPerson,
      invoicesCount: 0,
      totalApproved: 0,
      totalPaid: 0,
      totalReturned: 0,
      remainingPayable: 0,
    });
  }

  for (const inv of supplyInvoices) {
    if (inv.status !== 'approved') continue;
    const matchedSup =
      (inv.supplierId && byId.get(inv.supplierId)) ||
      (inv.supplierName && byName.get(inv.supplierName.trim().toLowerCase())) ||
      undefined;
    const key = matchedSup?.id || inv.supplierId || inv.supplierName || 'supplier';
    if (!map.has(key)) {
      map.set(key, {
        supplierId: key,
        supplierName: matchedSup?.name || inv.supplierName || key,
        phone: matchedSup?.phone,
        specialty: matchedSup?.specialty,
        paymentTerms: matchedSup?.paymentTerms,
        contactPerson: matchedSup?.contactPerson,
        invoicesCount: 0,
        totalApproved: 0,
        totalPaid: 0,
        totalReturned: 0,
        remainingPayable: 0,
      });
    }
    const row = map.get(key)!;
    const paid = inv.paidAmount || 0;
    const ret = inv.returnedAmount || 0;
    const rem =
      typeof inv.remainingAmount === 'number'
        ? inv.remainingAmount
        : Math.max(0, (inv.totalAmount || 0) - paid - ret);
    row.invoicesCount += 1;
    row.totalApproved += inv.totalAmount || 0;
    row.totalPaid += paid;
    row.totalReturned += ret;
    row.remainingPayable += rem;
  }
  return Array.from(map.values()).sort(
    (a, b) => b.remainingPayable - a.remainingPayable || b.totalApproved - a.totalApproved
  );
}

export async function postTreasuryJson(
  url: string,
  method: 'POST' | 'PATCH',
  payload: Record<string, unknown>
): Promise<{ ok: boolean; data: any }> {
  const queueOffline = () => {
    enqueueAdminOfflineMutation({
      endpoint: url,
      method,
      body: payload,
      label: url.includes('credit') ? 'تحديث بيع آجل / تحصيل' : 'حركة خزينة / محاسبة',
    });
    return {
      ok: true,
      data: {
        success: true,
        queuedOffline: true,
        message: 'تم تسجيل الحركة محلياً (أوفلاين) — سيتم رفعها وترحيلها تلقائياً فور عودة الاتصال',
      },
    };
  };
  if (isAppOfflineNow()) return queueOffline();
  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...getTokenHeader() },
      body: JSON.stringify(payload),
    });
    if (res.status === 401) notifyAdminSessionUnauthorized();
    markNetworkConnectivityState(true);
    const data = await res.json();
    return { ok: res.ok, data };
  } catch (err) {
    if (isLikelyOfflineError(err)) {
      markNetworkConnectivityState(false);
      return queueOffline();
    }
    throw err;
  }
}

export async function fetchTreasuryAndCreditSnapshot() {
  const withPendingProjection = (snap: { trsData: any; crdData: any } | null) => {
    const outbox = getAdminOfflineOutbox();
    if (!snap || outbox.length === 0) return snap || { trsData: null, crdData: null };
    return projectTreasurySnapshotWithOfflineOutbox(snap, outbox) || { trsData: null, crdData: null };
  };
  const loadCached = async () => {
    const cached = await readOfflineCache<{ trsData: any; crdData: any }>(
      OFFLINE_MIRROR_KEYS.TREASURY_CREDIT
    );
    return withPendingProjection(cached);
  };
  if (isAppOfflineNow()) return loadCached();
  try {
    const headers = getTokenHeader();
    const [trsRes, crdRes] = await Promise.all([
      fetch('/api/admin/treasury', { headers, credentials: 'same-origin', cache: 'no-store' }),
      fetch('/api/admin/credit', { headers, credentials: 'same-origin', cache: 'no-store' }),
    ]);
    if (trsRes.status === 401 || crdRes.status === 401) notifyAdminSessionUnauthorized();
    markNetworkConnectivityState(true);
    const trsData = trsRes.ok ? await trsRes.json() : null;
    const crdData = crdRes.ok ? await crdRes.json() : null;
    if (trsData || crdData) {
      void writeOfflineCache(OFFLINE_MIRROR_KEYS.TREASURY_CREDIT, { trsData, crdData });
    }
    return withPendingProjection({ trsData, crdData });
  } catch (err) {
    if (isLikelyOfflineError(err)) {
      markNetworkConnectivityState(false);
      return loadCached();
    }
    return loadCached();
  }
}

export function buildEditTxPayload(params: {
  id: string;
  title: string;
  amount: string;
  accountId: TreasuryAccountId;
  direction: 'in' | 'out';
  notes: string;
}) {
  return {
    id: params.id,
    title: params.title.trim(),
    amount: Number(params.amount) || 0,
    accountId: params.accountId,
    direction: params.direction,
    notes: params.notes,
  };
}

export function buildVoucherPayload(params: {
  accountId: TreasuryAccountId;
  direction: 'in' | 'out';
  category: TreasuryTransaction['category'];
  amount: string;
  title: string;
  notes: string;
}) {
  return {
    accountId: params.accountId,
    direction: params.direction,
    category: params.category,
    amount: Number(params.amount),
    title: params.title,
    notes: params.notes,
  };
}

export function buildSupplyInvoicesSignature(supplyInvoices: SupplyInvoice[]): string {
  return supplyInvoices
    .map((i) => `${i.id}:${i.status}:${i.totalAmount}:${i.paidAmount || 0}:${i.returnedAmount || 0}`)
    .join('|');
}

export function resolveTreasuryMutationFeedback(
  ok: boolean,
  data: { error?: string; message?: string; queuedOffline?: boolean } | null | undefined,
  onlineSuccessMessage: string,
  fallbackErrorMessage: string
): { type: 'success' | 'error'; message: string } {
  if (!ok) {
    return { type: 'error', message: data?.error || fallbackErrorMessage };
  }
  return {
    type: 'success',
    message: data?.queuedOffline ? data.message || onlineSuccessMessage : data?.message || onlineSuccessMessage,
  };
}
