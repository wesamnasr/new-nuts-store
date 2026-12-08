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

import type { Order, PosExpense, PosReturnRecord, PosShift } from '@/types/store';
import type { PosOfflineOpRecord } from './pos-offline-ops';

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

function recalcShiftExpectedCash(shift: PosShift): void {
  const opening = Number(shift.openingCash ?? shift.startingCash ?? 0);
  const cashSales = Number(shift.cashSalesTotal ?? shift.cashSales ?? 0);
  const debtCash = Number(shift.debtCollectionsCashTotal ?? 0);
  const riderCod = Number(shift.riderCodSettledTotal ?? 0);
  const topup = Number(shift.cashTopupTotal ?? 0);
  const expenses = Number(shift.expensesTotal ?? shift.expenses ?? 0);
  const cashReturns = Number(shift.cashReturnsTotal ?? 0);
  const drop = Number(shift.cashDropTotal ?? 0);
  const expected = round2(opening + cashSales + debtCash + riderCod + topup - expenses - cashReturns - drop);
  shift.expectedCash = expected;
  shift.expectedCashInDrawer = expected;
}

/**
 * Full Multi-Day / 30+ Day Offline State Projection (`projectOfflineOperationsState`)
 * Replays queued `open_shift`, `add_expense`, `cash_movement`, `close_shift`,
 * offline invoices, and offline returns onto live POS state in chronological order.
 */
export function projectOfflineOperationsState(params: {
  baseActiveShift: PosShift | null;
  baseShifts: PosShift[];
  baseExpenses: PosExpense[];
  baseOrders: Order[];
  baseReturns: PosReturnRecord[];
  selectedRegisterId: string;
  actorUsername?: string;
  offlineOps: PosOfflineOpRecord[];
  offlineInvoices: Order[];
  offlineReturns: PosReturnRecord[];
}): {
  effectiveActiveShift: PosShift | null;
  effectivePosShifts: PosShift[];
  effectivePosExpenses: PosExpense[];
  effectiveRecentPosOrders: Order[];
  effectivePosReturns: PosReturnRecord[];
  effectiveSuggestedOpeningFloat: number;
} {
  const effectiveRecentPosOrders = mergeOrdersWithOfflineOutbox(
    params.baseOrders,
    params.offlineInvoices,
    params.offlineReturns
  );
  const effectivePosReturns = mergeReturnsWithOfflineOutbox(
    params.baseReturns,
    params.offlineReturns
  );

  const syncedOrderKeys = new Set<string>();
  for (const o of params.baseOrders || []) {
    syncedOrderKeys.add(o.id);
    if (o.orderNumber) syncedOrderKeys.add(o.orderNumber);
    if (o.clientIdempotencyKey) syncedOrderKeys.add(o.clientIdempotencyKey);
  }

  const shiftMap = new Map<string, PosShift>();
  for (const s of params.baseShifts || []) {
    if (!s?.id) continue;
    shiftMap.set(s.id, {
      ...s,
      cashMovements: Array.isArray(s.cashMovements) ? [...s.cashMovements] : [],
    });
  }
  if (params.baseActiveShift?.id && !shiftMap.has(params.baseActiveShift.id)) {
    shiftMap.set(params.baseActiveShift.id, {
      ...params.baseActiveShift,
      cashMovements: Array.isArray(params.baseActiveShift.cashMovements)
        ? [...params.baseActiveShift.cashMovements]
        : [],
    });
  }

  const expensesList: PosExpense[] = [...(params.baseExpenses || [])];
  const seenExpenseIds = new Set(expensesList.map((e) => e.id));
  const pendingCloseOps = new Map<string, PosOfflineOpRecord>();

  const sortedOps = [...(params.offlineOps || [])].sort(
    (a, b) => new Date(a.createdAt || a.queuedAt).getTime() - new Date(b.createdAt || b.queuedAt).getTime()
  );

  for (const op of sortedOps) {
    const p = op.payload || {};
    if (op.opType === 'open_shift') {
      const sid = op.clientShiftId || op.id;
      if (!sid || shiftMap.has(sid)) continue;
      const opening = Math.max(0, round2(p.openingCash ?? 0));
      const cupsOpening = Math.max(0, Math.round(Number(p.cupsOpeningCount) || 0));
      shiftMap.set(sid, {
        id: sid,
        shiftNumber: op.shiftNumber || `SHIFT-OFF-${sid.slice(-4).toUpperCase()}`,
        registerId: op.registerId || params.selectedRegisterId || 'reg-1',
        registerName: op.registerName || 'ماكينة كاشير 1 (الرئيسية)',
        cashierId: String(p.cashierId || op.actorUsername || 'cashier'),
        cashierName: String(p.cashierName || op.actorDisplayName || 'كاشير الفرع'),
        shiftPeriod: p.shiftPeriod || 'الوردية الصباحية',
        status: 'open',
        startingCash: opening,
        openingCash: opening,
        cashSales: 0,
        cashSalesTotal: 0,
        cashReturnsTotal: 0,
        creditSalesTotal: 0,
        debtCollectionsCashTotal: 0,
        riderCodSettledTotal: 0,
        cashDropTotal: 0,
        cashTopupTotal: 0,
        cashMovements: [],
        cardSales: 0,
        cardSalesTotal: 0,
        vodafoneCashTotal: 0,
        instapayTotal: 0,
        vipRedeemedTotal: 0,
        vipCashbackIssuedTotal: 0,
        expenses: 0,
        expensesTotal: 0,
        expectedCash: opening,
        expectedCashInDrawer: opening,
        ordersCount: 0,
        totalRevenue: 0,
        totalRawCost: 0,
        totalNetProfit: 0,
        cupsOpeningCount: cupsOpening,
        cupsSoldCount: 0,
        cupsExpectedRemaining: cupsOpening,
        startTime: op.createdAt,
        openedAt: op.createdAt,
      });
    } else if (op.opType === 'add_expense') {
      const expId = String(p.expenseId || op.id);
      if (seenExpenseIds.has(expId)) continue;
      seenExpenseIds.add(expId);
      const amt = Math.max(0, round2(p.amount ?? 0));
      expensesList.unshift({
        id: expId,
        shiftId: op.clientShiftId || undefined,
        registerId: op.registerId || params.selectedRegisterId || 'reg-1',
        title: String(p.title || 'مصروف أوفلاين'),
        amount: amt,
        category: String(p.category || 'other'),
        createdBy: op.actorDisplayName || op.actorUsername || 'كاشير الفرع',
        notes: '[أوفلاين — بانتظار المزامنة]',
        createdAt: op.createdAt,
      });
      if (op.clientShiftId && shiftMap.has(op.clientShiftId)) {
        const sh = shiftMap.get(op.clientShiftId)!;
        sh.expenses = round2((sh.expenses || 0) + amt);
        sh.expensesTotal = round2((sh.expensesTotal || 0) + amt);
        recalcShiftExpectedCash(sh);
      }
    } else if (op.opType === 'cash_movement') {
      if (!op.clientShiftId || !shiftMap.has(op.clientShiftId)) continue;
      const sh = shiftMap.get(op.clientShiftId)!;
      const mvId = String(p.movementId || op.id);
      if ((sh.cashMovements || []).some((m) => m.id === mvId)) continue;
      const amt = Math.max(0, round2(p.amount ?? 0));
      const mvType: 'cash_drop' | 'cash_topup' =
        p.movementType === 'cash_topup' ? 'cash_topup' : 'cash_drop';
      if (mvType === 'cash_drop') {
        sh.cashDropTotal = round2((sh.cashDropTotal || 0) + amt);
      } else {
        sh.cashTopupTotal = round2((sh.cashTopupTotal || 0) + amt);
      }
      sh.cashMovements = [
        {
          id: mvId,
          type: mvType,
          amount: amt,
          reason: String(p.reason || 'حركة نقدية أوفلاين'),
          approvedBy: op.actorDisplayName || op.actorUsername || 'تحقق أوفلاين',
          createdAt: op.createdAt,
        },
        ...(sh.cashMovements || []),
      ];
      recalcShiftExpectedCash(sh);
    } else if (op.opType === 'close_shift' && op.clientShiftId) {
      pendingCloseOps.set(op.clientShiftId, op);
    }
  }

  // Project offline invoices & returns onto each matching shift BEFORE closing shifts
  for (const [sid, sh] of Array.from(shiftMap.entries())) {
    const matchedInvs = (params.offlineInvoices || []).filter(
      (inv) => inv.shiftId === sid || (!inv.shiftId && sh.status === 'open' && !pendingCloseOps.has(sid))
    );
    const matchedRets = (params.offlineReturns || []).filter(
      (ret) => ret.shiftId === sid || (!ret.shiftId && sh.status === 'open' && !pendingCloseOps.has(sid))
    );
    const updated = applyOfflineDeltasToShift(sh, matchedInvs, matchedRets, syncedOrderKeys);
    if (updated) shiftMap.set(sid, updated);
  }

  // Apply offline close_shift ops so closed shifts immediately lock and show exact variance/float
  for (const [sid, closeOp] of Array.from(pendingCloseOps.entries())) {
    const sh = shiftMap.get(sid);
    if (!sh || sh.status === 'closed') continue;
    const p = closeOp.payload || {};
    recalcShiftExpectedCash(sh);
    const expected = Number(sh.expectedCashInDrawer ?? sh.expectedCash ?? 0);
    const actual = Math.max(0, round2(p.actualCash ?? p.actualClosingCash ?? expected));
    const floatCarried = Math.max(0, Math.min(actual, round2(p.floatCarriedForward ?? 0)));
    const variance = round2(actual - expected);
    sh.status = 'closed';
    sh.endTime = closeOp.createdAt;
    sh.closedAt = closeOp.createdAt;
    sh.actualCash = actual;
    sh.actualClosingCash = actual;
    sh.floatCarriedForward = floatCarried;
    sh.variance = variance;
    sh.cashDifference = variance;
    if (p.cupsActualRemaining !== undefined && p.cupsActualRemaining !== null) {
      const cupsActual = Math.max(0, Math.round(Number(p.cupsActualRemaining) || 0));
      const cupsExp = Math.max(0, (sh.cupsOpeningCount || 0) - (sh.cupsSoldCount || 0));
      sh.cupsExpectedRemaining = cupsExp;
      sh.cupsActualRemaining = cupsActual;
      sh.cupsDifference = cupsActual - cupsExp;
    }
    if (p.notes) sh.notes = String(p.notes);
  }

  const effectivePosShifts = Array.from(shiftMap.values()).sort(
    (a, b) =>
      new Date(b.openedAt || b.startTime || 0).getTime() -
      new Date(a.openedAt || a.startTime || 0).getTime()
  );
  const regId = params.selectedRegisterId || 'reg-1';
  const cleanActorUser = String(params.actorUsername || '').trim().toLowerCase();
  const effectiveActiveShift = cleanActorUser
    ? effectivePosShifts.find(
        (s) => s.status === 'open' && String(s.cashierId || '').trim().toLowerCase() === cleanActorUser
      ) || null
    : params.baseActiveShift?.id && shiftMap.get(params.baseActiveShift.id)?.status === 'open'
      ? shiftMap.get(params.baseActiveShift.id)!
      : effectivePosShifts.find((s) => s.status === 'open' && (s.registerId || 'reg-1') === regId) ||
        null;
  const latestClosedOnReg = effectivePosShifts.find(
    (s) => s.status === 'closed' && (s.registerId || 'reg-1') === regId
  );
  const effectiveSuggestedOpeningFloat = latestClosedOnReg?.floatCarriedForward ?? 0;

  const effectivePosExpenses = expensesList.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return {
    effectiveActiveShift,
    effectivePosShifts,
    effectivePosExpenses,
    effectiveRecentPosOrders,
    effectivePosReturns,
    effectiveSuggestedOpeningFloat,
  };
}
