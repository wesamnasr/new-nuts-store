/**
 * Pure Live Offline State Projection Overlay (`src/lib/pos-offline-state.ts`)
 *
 * Ensures that EVERY invoice and return issued while offline is IMMEDIATELY visible in:
 * - POS Invoices Table (`PosInvoicesTablePage`)
 * - POS Returns Ledger (`posReturns`)
 * - POS Active Shift & Expected Drawer Cash (`PosShiftSummaryPage` + Top Bar)
 * - Admin Dashboard Overview, Orders & Reports (`StoreContext`)
 *
 * Zero mutation of input arrays/objects; 100% deterministic and unit-testable.
 */

import type { Order, PosReturnRecord, PosShift } from '@/types/store';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Merges pending offline returns with server returns (newest first, deduplicated by id/returnNumber/idempotencyKey).
 */
export function mergeReturnsWithOfflineOutbox(
  baseReturns: PosReturnRecord[],
  offlineReturns: PosReturnRecord[]
): PosReturnRecord[] {
  const seenKeys = new Set<string>();
  const out: PosReturnRecord[] = [];

  for (const r of baseReturns || []) {
    if (r.id) seenKeys.add(r.id);
    if (r.returnNumber) seenKeys.add(r.returnNumber);
    if (r.clientIdempotencyKey) seenKeys.add(r.clientIdempotencyKey);
    out.push(r);
  }

  for (const off of offlineReturns || []) {
    const isDup =
      (off.clientIdempotencyKey && seenKeys.has(off.clientIdempotencyKey)) ||
      (off.returnNumber && seenKeys.has(off.returnNumber)) ||
      (off.id && seenKeys.has(off.id));
    if (isDup) continue;
    if (off.id) seenKeys.add(off.id);
    if (off.returnNumber) seenKeys.add(off.returnNumber);
    if (off.clientIdempotencyKey) seenKeys.add(off.clientIdempotencyKey);
    out.push({ ...off, offlinePendingSync: true });
  }

  return out.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Merges pending offline invoices AND projects pending offline returns onto matching orders
 * so both POS Invoices Table and Admin Reports show accurate live totals & return statuses offline.
 */
export function mergeOrdersWithOfflineOutbox(
  baseOrders: Order[],
  offlineInvoices: Order[],
  offlineReturns: PosReturnRecord[]
): Order[] {
  const orderMap = new Map<string, Order>();
  const numberToKey = new Map<string, string>();
  const idemToKey = new Map<string, string>();

  for (const o of baseOrders || []) {
    const cloned: Order = {
      ...o,
      returnRecords: Array.isArray(o.returnRecords) ? [...o.returnRecords] : [],
    };
    orderMap.set(o.id, cloned);
    if (o.orderNumber) numberToKey.set(o.orderNumber.toLowerCase(), o.id);
    if (o.clientIdempotencyKey) idemToKey.set(o.clientIdempotencyKey, o.id);
  }

  for (const inv of offlineInvoices || []) {
    const existingByIdem = inv.clientIdempotencyKey
      ? idemToKey.get(inv.clientIdempotencyKey)
      : undefined;
    const existingByNum = inv.orderNumber
      ? numberToKey.get(inv.orderNumber.toLowerCase())
      : undefined;
    if (existingByIdem || existingByNum || orderMap.has(inv.id)) {
      continue;
    }
    const tagged: Order = {
      ...inv,
      offlinePendingSync: true,
      returnRecords: Array.isArray(inv.returnRecords) ? [...inv.returnRecords] : [],
    };
    orderMap.set(tagged.id, tagged);
    if (tagged.orderNumber) numberToKey.set(tagged.orderNumber.toLowerCase(), tagged.id);
    if (tagged.clientIdempotencyKey) idemToKey.set(tagged.clientIdempotencyKey, tagged.id);
  }

  // Project any unsynced offline returns directly onto their parent order
  for (const ret of offlineReturns || []) {
    const targetKey =
      (ret.orderId && orderMap.has(ret.orderId) ? ret.orderId : undefined) ||
      (ret.orderNumber ? numberToKey.get(ret.orderNumber.toLowerCase()) : undefined);
    if (!targetKey) continue;
    const parent = orderMap.get(targetKey);
    if (!parent) continue;

    const existingRecords = parent.returnRecords || [];
    const alreadyApplied = existingRecords.some(
      (r) =>
        r.id === ret.id ||
        r.returnNumber === ret.returnNumber ||
        (ret.clientIdempotencyKey && r.clientIdempotencyKey === ret.clientIdempotencyKey)
    );
    if (alreadyApplied) continue;

    const nextReturnedTotal = Math.min(
      parent.total || 0,
      round2((parent.returnedAmountTotal || 0) + (Number(ret.totalRefundAmount) || 0))
    );
    orderMap.set(targetKey, {
      ...parent,
      returnedAmountTotal: nextReturnedTotal,
      returnRecords: [{ ...ret, offlinePendingSync: true }, ...existingRecords],
    });
  }

  return Array.from(orderMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Projects pending offline invoices and pending offline returns onto the active shift snapshot
 * so POS Shift Summary & Expected Drawer Cash remain 100% accurate while offline.
 */
export function applyOfflineDeltasToShift(
  baseShift: PosShift | null,
  offlineInvoices: Order[],
  offlineReturns: PosReturnRecord[],
  alreadySyncedOrderKeys?: Set<string>
): PosShift | null {
  if (!baseShift) return null;
  if ((!offlineInvoices || offlineInvoices.length === 0) && (!offlineReturns || offlineReturns.length === 0)) {
    return baseShift;
  }

  const next: PosShift = { ...baseShift };
  const shiftId = baseShift.id;
  const regId = baseShift.registerId || 'reg-1';

  for (const inv of offlineInvoices || []) {
    if (alreadySyncedOrderKeys) {
      if (
        (inv.clientIdempotencyKey && alreadySyncedOrderKeys.has(inv.clientIdempotencyKey)) ||
        (inv.orderNumber && alreadySyncedOrderKeys.has(inv.orderNumber)) ||
        alreadySyncedOrderKeys.has(inv.id)
      ) {
        continue;
      }
    }
    const matchesShift = !inv.shiftId || inv.shiftId === shiftId;
    const matchesReg = !inv.registerId || inv.registerId === regId;
    if (!matchesShift && !matchesReg) continue;

    const total = round2(inv.total || 0);
    const rawCost = round2(inv.rawCostTotal || 0);
    const netProfit = round2(inv.netProfitEgp ?? Math.max(0, total - rawCost));
    const isPhoneCod = inv.posOrderType === 'phone_delivery' && inv.paymentMethod === 'cod';

    next.ordersCount = (next.ordersCount || 0) + 1;
    next.totalRevenue = round2((next.totalRevenue || 0) + total);
    next.totalRawCost = round2((next.totalRawCost || 0) + rawCost);
    next.totalNetProfit = round2((next.totalNetProfit || 0) + netProfit);

    if (inv.paymentMethod === 'split' && Array.isArray(inv.paymentSplits)) {
      for (const sp of inv.paymentSplits) {
        const amt = round2(sp.amount || 0);
        if (sp.method === 'cod' && !isPhoneCod) {
          next.cashSales = round2((next.cashSales || 0) + amt);
          next.cashSalesTotal = round2((next.cashSalesTotal || 0) + amt);
        } else if (sp.method === 'card') {
          next.cardSales = round2((next.cardSales || 0) + amt);
          next.cardSalesTotal = round2((next.cardSalesTotal || 0) + amt);
        } else if (sp.method === 'vodafone_cash') {
          next.vodafoneCashTotal = round2((next.vodafoneCashTotal || 0) + amt);
        } else if (sp.method === 'instapay') {
          next.instapayTotal = round2((next.instapayTotal || 0) + amt);
        }
      }
    } else if (inv.paymentMethod === 'cod' && !isPhoneCod) {
      next.cashSales = round2((next.cashSales || 0) + total);
      next.cashSalesTotal = round2((next.cashSalesTotal || 0) + total);
    } else if (inv.paymentMethod === 'card') {
      next.cardSales = round2((next.cardSales || 0) + total);
      next.cardSalesTotal = round2((next.cardSalesTotal || 0) + total);
    } else if (inv.paymentMethod === 'vodafone_cash') {
      next.vodafoneCashTotal = round2((next.vodafoneCashTotal || 0) + total);
    } else if (inv.paymentMethod === 'instapay') {
      next.instapayTotal = round2((next.instapayTotal || 0) + total);
    }
  }

  for (const ret of offlineReturns || []) {
    const matchesShift = !ret.shiftId || ret.shiftId === shiftId;
    const matchesReg = !ret.registerId || ret.registerId === regId;
    if (!matchesShift && !matchesReg) continue;

    const amt = round2(ret.totalRefundAmount || 0);
    if (ret.refundMethod === 'cash') {
      next.cashReturnsTotal = round2((next.cashReturnsTotal || 0) + amt);
      next.totalRevenue = Math.max(0, round2((next.totalRevenue || 0) - amt));
    }
  }

  const opening = Number(next.openingCash ?? 0);
  const cashSales = Number(next.cashSalesTotal ?? next.cashSales ?? 0);
  const debtCash = Number(next.debtCollectionsCashTotal ?? 0);
  const riderCod = Number(next.riderCodSettledTotal ?? 0);
  const topup = Number(next.cashTopupTotal ?? 0);
  const expenses = Number(next.expensesTotal ?? 0);
  const cashReturns = Number(next.cashReturnsTotal ?? 0);
  const drop = Number(next.cashDropTotal ?? 0);
  const expected = round2(opening + cashSales + debtCash + riderCod + topup - expenses - cashReturns - drop);

  next.expectedCash = expected;
  next.expectedCashInDrawer = expected;
  return next;
}
