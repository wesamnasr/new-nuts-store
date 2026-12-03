import type { SupplyInvoice, TreasuryAccountId, TreasuryTransaction } from '@/types/store';
import { getTokenHeader, SupplierStatementRow } from './treasury.constants';

export function buildSuppliersStatement(supplyInvoices: SupplyInvoice[]): SupplierStatementRow[] {
  const map = new Map<string, SupplierStatementRow>();
  for (const inv of supplyInvoices) {
    if (inv.status !== 'approved') continue;
    const key = inv.supplierId || inv.supplierName || 'supplier';
    if (!map.has(key)) {
      map.set(key, {
        supplierId: key,
        supplierName: inv.supplierName || key,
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
  return Array.from(map.values()).sort((a, b) => b.remainingPayable - a.remainingPayable);
}

export async function postTreasuryJson(
  url: string,
  method: 'POST' | 'PATCH',
  payload: Record<string, unknown>
): Promise<{ ok: boolean; data: any }> {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...getTokenHeader() },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  return { ok: res.ok, data };
}

export async function fetchTreasuryAndCreditSnapshot() {
  const headers = getTokenHeader();
  const [trsRes, crdRes] = await Promise.all([
    fetch('/api/admin/treasury', { headers, credentials: 'include', cache: 'no-store' }),
    fetch('/api/admin/credit', { headers, credentials: 'include', cache: 'no-store' }),
  ]);
  const trsData = trsRes.ok ? await trsRes.json() : null;
  const crdData = crdRes.ok ? await crdRes.json() : null;
  return { trsData, crdData };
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
