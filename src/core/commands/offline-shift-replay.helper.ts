/**
 * Offline Shift Open & Close Replay Helpers (`src/core/commands/offline-shift-replay.helper.ts`)
 * Extracted from `offline-timeline-sync.helper.ts` so every command module stays strictly <= 500 lines.
 */

import type { DatabaseSchema, PosShift } from '@/types/store';
import { appendAuditLog } from '@/lib/audit-log';
import { postShiftCloseJournal, postShiftOpenFloatJournal } from '@/lib/journal-engine';
import {
  buildInitialPackagingCounts,
  reconcileShiftPackagingOnClose,
} from '@/lib/packaging-custody';
import { lookupIdempotencyKey, registerIdempotencyKey } from '@/lib/pg-targeted-tx';
import { recordTreasuryTransaction } from '@/lib/treasury';
import {
  computeExpectedDrawerCash,
  getConfiguredRegisters,
  resolveActiveShift,
} from '@/services/pos/shift-helpers.service';
import { assertAccountingPeriodOpen, CommandActor } from './pipeline';
import type { OfflineTimelineEvent } from './offline-timeline-sync.helper';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function replayOpenShiftEvent(
  db: DatabaseSchema,
  actor: CommandActor,
  ev: OfflineTimelineEvent
): { duplicated: boolean } {
  if (!Array.isArray(db.posShifts)) db.posShifts = [];
  const key = String(ev.clientIdempotencyKey || '').trim();
  const clientShiftId = String(ev.clientShiftId || ev.id || `shift-off-${Date.now()}`).trim();

  if (key && lookupIdempotencyKey(db, key)) {
    return { duplicated: true };
  }
  if (db.posShifts.some((s) => s.id === clientShiftId)) {
    if (key) {
      const existing = db.posShifts.find((s) => s.id === clientShiftId)!;
      registerIdempotencyKey(db, key, {
        referenceId: existing.id,
        referenceNumber: existing.shiftNumber,
        scope: 'pos_offline_open_shift',
      });
    }
    return { duplicated: true };
  }

  const p = ev.payload || {};
  const startTime =
    typeof ev.createdAt === 'string' && !Number.isNaN(Date.parse(ev.createdAt))
      ? new Date(ev.createdAt).toISOString()
      : new Date().toISOString();
  const registerId = String(ev.registerId || 'reg-1').trim() || 'reg-1';
  const posRegisters = getConfiguredRegisters(db.settings?.posRegisters);
  const matchedReg = posRegisters.find((r) => r.id === registerId);
  const registerName =
    ev.registerName ||
    matchedReg?.name ||
    (registerId === 'reg-1' ? 'ماكينة كاشير 1 (الرئيسية)' : `ماكينة كاشير (${registerId})`);

  const openingCash = Math.max(0, round2(p.openingCash ?? p.startingCash ?? 0));
  const prevClosedOnReg = db.posShifts.find(
    (s) => s.status === 'closed' && (s.registerId || 'reg-1') === registerId
  );
  const carriedFloatFromPrev = Math.max(0, Number(prevClosedOnReg?.floatCarriedForward) || 0);
  const floatTakenFromSafe = Math.max(0, round2(openingCash - carriedFloatFromPrev));
  if (floatTakenFromSafe > 0) {
    assertAccountingPeriodOpen(startTime, db.settings, 'مزامنة فتح وردية أوفلاين بعهدة افتتاحية');
  }

  const packagingCounts = buildInitialPackagingCounts(
    p.packagingOpeningCounts,
    Math.max(0, Math.round(Number(p.cupsOpeningCount) || 0))
  );
  const totalPkgCupsOpening = Object.values(packagingCounts)
    .filter((pk) => pk.key !== 'gift_box')
    .reduce((sum, pk) => sum + (pk.opening || 0), 0);
  const cupsOpeningCount = Math.max(
    Math.max(0, Math.round(Number(p.cupsOpeningCount) || 0)),
    totalPkgCupsOpening
  );

  const cashierId = String(p.cashierId || ev.actorUsername || actor.username || 'cashier').trim();
  const cashierName = String(
    p.cashierName || ev.actorDisplayName || actor.displayName || cashierId
  ).trim();

  const newShift: PosShift = {
    id: clientShiftId,
    shiftNumber: `SHIFT-${101 + db.posShifts.length}`,
    registerId,
    registerName,
    cashierId,
    cashierName,
    shiftPeriod: p.shiftPeriod || 'الوردية الصباحية',
    status: 'open',
    startingCash: openingCash,
    openingCash,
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
    expectedCash: openingCash,
    expectedCashInDrawer: openingCash,
    ordersCount: 0,
    totalRevenue: 0,
    totalRawCost: 0,
    totalNetProfit: 0,
    cupsOpeningCount,
    cupsSoldCount: 0,
    cupsExpectedRemaining: cupsOpeningCount,
    packagingCounts,
    startTime,
    openedAt: startTime,
    notes: '[مزامنة وردية أوفلاين]',
  };
  db.posShifts.unshift(newShift);

  if (floatTakenFromSafe > 0) {
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'out',
      category: 'cash_topup',
      amount: floatTakenFromSafe,
      referenceId: newShift.shiftNumber,
      title: `عهدة افتتاحية لدرج الوردية #${newShift.shiftNumber} (${registerName}) [أوفلاين]`,
      recordedBy: cashierName,
    });
    postShiftOpenFloatJournal(db, newShift.shiftNumber, floatTakenFromSafe, cashierName);
  }

  if (key) {
    registerIdempotencyKey(db, key, {
      referenceId: newShift.id,
      referenceNumber: newShift.shiftNumber,
      scope: 'pos_offline_open_shift',
    });
  }

  appendAuditLog(db, {
    action: 'pos_shift_open',
    actorUsername: cashierId,
    actorDisplayName: cashierName,
    actorRole: actor.role || 'cashier',
    targetType: 'pos_shift',
    targetId: newShift.id,
    summary: `مزامنة فتح وردية أوفلاين ${newShift.shiftNumber} على «${registerName}» بعهدة ${openingCash} ج.م`,
    ipAddress: actor.clientIp,
  });

  return { duplicated: false };
}

export function replayCloseShiftEvent(
  db: DatabaseSchema,
  actor: CommandActor,
  ev: OfflineTimelineEvent
): { duplicated: boolean } {
  const key = String(ev.clientIdempotencyKey || '').trim();
  if (key && lookupIdempotencyKey(db, key)) {
    return { duplicated: true };
  }

  const targetShift =
    (ev.clientShiftId ? (db.posShifts || []).find((s) => s.id === ev.clientShiftId) : undefined) ||
    resolveActiveShift(
      db.posShifts || [],
      ev.registerId,
      ev.clientShiftId,
      ev.actorUsername || actor.username
    );

  if (!targetShift) return { duplicated: true };
  if (targetShift.status === 'closed') {
    if (key) {
      registerIdempotencyKey(db, key, {
        referenceId: targetShift.id,
        referenceNumber: targetShift.shiftNumber,
        scope: 'pos_offline_close_shift',
      });
    }
    return { duplicated: true };
  }

  const p = ev.payload || {};
  const closedAt =
    typeof ev.createdAt === 'string' && !Number.isNaN(Date.parse(ev.createdAt))
      ? new Date(ev.createdAt).toISOString()
      : new Date().toISOString();
  assertAccountingPeriodOpen(closedAt, db.settings, 'مزامنة تقفيل وردية أوفلاين وتوريد الخزينة');

  const expectedCash = computeExpectedDrawerCash(targetShift);
  targetShift.expectedCash = expectedCash;
  targetShift.expectedCashInDrawer = expectedCash;

  const rawActual = p.actualCash !== undefined ? p.actualCash : p.actualClosingCash;
  const actualCash =
    rawActual !== undefined && rawActual !== null && String(rawActual).trim() !== ''
      ? Math.max(0, round2(Number(rawActual) || 0))
      : expectedCash;
  const variance = round2(actualCash - expectedCash);
  const floatCarriedForward = Math.max(0, Math.min(actualCash, round2(p.floatCarriedForward ?? 0)));
  const netCashToSafe = Math.max(0, round2(actualCash - floatCarriedForward));

  targetShift.status = 'closed';
  targetShift.endTime = closedAt;
  targetShift.closedAt = closedAt;
  targetShift.actualCash = actualCash;
  targetShift.actualClosingCash = actualCash;
  targetShift.floatCarriedForward = floatCarriedForward;
  targetShift.variance = variance;
  targetShift.cashDifference = variance;
  if (p.notes) targetShift.notes = String(p.notes).trim();

  const cupsOpening = targetShift.cupsOpeningCount || 0;
  const cupsSold = targetShift.cupsSoldCount || 0;
  const cupsExpected = Math.max(0, cupsOpening - cupsSold);
  targetShift.cupsExpectedRemaining = cupsExpected;
  if (
    p.cupsActualRemaining !== undefined &&
    p.cupsActualRemaining !== null &&
    p.cupsActualRemaining !== ''
  ) {
    const cupsActual = Math.max(0, Math.round(Number(p.cupsActualRemaining) || 0));
    targetShift.cupsActualRemaining = cupsActual;
    targetShift.cupsDifference = cupsActual - cupsExpected;
  }
  if (p.packagingActualCounts && typeof p.packagingActualCounts === 'object') {
    reconcileShiftPackagingOnClose(targetShift, p.packagingActualCounts);
  }

  const recorder = String(
    ev.actorDisplayName || actor.displayName || actor.username || targetShift.cashierName || 'كاشير الفرع'
  );
  if (!targetShift.treasuryTransferred) {
    if (netCashToSafe > 0) {
      recordTreasuryTransaction(db, {
        accountId: 'main_safe',
        direction: 'in',
        category: 'shift_close',
        amount: netCashToSafe,
        referenceId: targetShift.shiftNumber,
        title: `توريد نقدية إغلاق وردية أوفلاين #${targetShift.shiftNumber}`,
        recordedBy: recorder,
      });
    }
    targetShift.treasuryTransferred = true;
    postShiftCloseJournal(db, targetShift, netCashToSafe, variance, recorder);
  }

  if (key) {
    registerIdempotencyKey(db, key, {
      referenceId: targetShift.id,
      referenceNumber: targetShift.shiftNumber,
      scope: 'pos_offline_close_shift',
    });
  }
  appendAuditLog(db, {
    action: 'pos_shift_close',
    actorUsername: ev.actorUsername || actor.username || targetShift.cashierId || 'cashier',
    actorDisplayName: recorder,
    actorRole: actor.role || 'cashier',
    targetType: 'pos_shift',
    targetId: targetShift.id,
    summary: `مزامنة تقفيل وردية أوفلاين #${targetShift.shiftNumber} — المتوقع: ${expectedCash} | الفعلي: ${actualCash} | المورّد: ${netCashToSafe}`,
    ipAddress: actor.clientIp,
  });
  return { duplicated: false };
}
