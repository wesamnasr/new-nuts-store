/**
 * Chronological Multi-Day / 30+ Day Offline Timeline Replay Helper
 * (`src/core/commands/offline-timeline-sync.helper.ts`)
 *
 * Invoked exclusively by `executeSale` (`channel: 'offline_timeline_sync'`).
 * Replays mixed chunks of `open_shift`, `invoice`, `add_expense`, `cash_movement`,
 * `return`, and `close_shift` events in exact chronological order inside a single
 * atomic PostgreSQL transaction with 100% idempotency, algebraic stock parity,
 * and balanced Double-Entry GL (`totalDebit === totalCredit`).
 */

import type { DatabaseSchema, Order, PosExpense, PosShift } from '@/types/store';
import { appendAuditLog } from '@/lib/audit-log';
import { postCashMovementJournal, postPosExpenseJournal } from '@/lib/journal-engine';
import { verifyOfflineManagerPinDigest } from '@/lib/manager-pin';
import { lookupIdempotencyKey, registerIdempotencyKey } from '@/lib/pg-targeted-tx';
import { recordTreasuryTransaction } from '@/lib/treasury';
import type { LowStockAlertItem } from '@/lib/telegram';
import { computeExpectedDrawerCash, resolveActiveShift } from '@/services/pos/shift-helpers.service';
import { assertAccountingPeriodOpen, CommandActor, CommandError } from './pipeline';
import { processOfflineInvoiceSyncBatch } from './sale-offline-sync.helper';
import { runPosReturnInTx } from './return-pos.helper';
import { replayCloseShiftEvent, replayOpenShiftEvent } from './offline-shift-replay.helper';

export interface OfflineTimelineEvent {
  kind: 'open_shift' | 'invoice' | 'add_expense' | 'cash_movement' | 'return' | 'close_shift';
  clientIdempotencyKey: string;
  id?: string;
  clientShiftId?: string;
  shiftNumber?: string;
  registerId?: string;
  registerName?: string;
  createdAt?: string;
  actorUsername?: string;
  actorDisplayName?: string;
  offlinePinDigest?: string;
  payload?: Record<string, any>;
}

export interface OfflineTimelineBatchResult {
  syncedOrders: Order[];
  syncedReturnsCount: number;
  syncedOpsCount: number;
  duplicateCount: number;
  priceDiscrepanciesLogged: number;
  crossedLowStockAlerts: LowStockAlertItem[];
  syncedInvoiceKeys: string[];
  syncedReturnKeys: string[];
  syncedOpKeys: string[];
  activeShift: PosShift | undefined;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function replayAddExpenseEvent(
  db: DatabaseSchema,
  actor: CommandActor,
  ev: OfflineTimelineEvent
): { duplicated: boolean } {
  if (!Array.isArray(db.posExpenses)) db.posExpenses = [];
  const key = String(ev.clientIdempotencyKey || '').trim();
  const p = ev.payload || {};
  const expId = String(p.expenseId || ev.id || `exp-off-${Date.now()}`).trim();

  if ((key && lookupIdempotencyKey(db, key)) || db.posExpenses.some((e) => e.id === expId)) {
    return { duplicated: true };
  }

  const createdAt =
    typeof ev.createdAt === 'string' && !Number.isNaN(Date.parse(ev.createdAt))
      ? new Date(ev.createdAt).toISOString()
      : new Date().toISOString();
  assertAccountingPeriodOpen(createdAt, db.settings, 'مزامنة مصروف تشغيلي أوفلاين');

  const title = String(p.title || '').trim();
  const amount = Math.max(0, round2(p.amount ?? 0));
  if (!title || amount <= 0) {
    throw new CommandError('بيان المصروف أو المبلغ غير صالح أثناء مزامنة الأوفلاين', 400);
  }

  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  const pinThreshold = Number(db.settings?.maxCashierExpenseWithoutPin ?? 100);
  if (!canSeeProfits && amount > pinThreshold) {
    if (!verifyOfflineManagerPinDigest(db, ev.offlinePinDigest)) {
      throw new CommandError('تعذر التحقق من اعتماد كود المدير السري لمصروف الأوفلاين', 403);
    }
  }

  const targetShift = ev.clientShiftId
    ? (db.posShifts || []).find((s) => s.id === ev.clientShiftId)
    : undefined;
  const recorder = String(ev.actorDisplayName || actor.displayName || actor.username || 'كاشير الفرع');
  const newExpense: PosExpense = {
    id: expId,
    shiftId: targetShift?.id,
    registerId: targetShift?.registerId || ev.registerId || 'reg-1',
    title,
    amount,
    category: String(p.category || 'other'),
    createdBy: recorder,
    notes: '[مزامنة طوارئ أوفلاين]',
    createdAt,
  };
  db.posExpenses.unshift(newExpense);
  postPosExpenseJournal(db, newExpense, Boolean(targetShift && targetShift.status === 'open'), recorder);

  if (targetShift && targetShift.status === 'open') {
    targetShift.expenses = round2((targetShift.expenses || 0) + amount);
    targetShift.expensesTotal = round2((targetShift.expensesTotal || 0) + amount);
    targetShift.expectedCash = computeExpectedDrawerCash(targetShift);
    targetShift.expectedCashInDrawer = targetShift.expectedCash;
  } else {
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'out',
      category: 'pos_expense_safe',
      amount,
      referenceId: newExpense.id,
      title: `مصروف تشغيلي أوفلاين من الخزينة: ${title}`,
      recordedBy: recorder,
    });
  }

  if (key) {
    registerIdempotencyKey(db, key, {
      referenceId: newExpense.id,
      referenceNumber: newExpense.id,
      scope: 'pos_offline_expense',
    });
  }
  appendAuditLog(db, {
    action: 'expense_edit',
    actorUsername: ev.actorUsername || actor.username || 'cashier',
    actorDisplayName: recorder,
    actorRole: actor.role || 'cashier',
    targetType: 'expense',
    targetId: newExpense.id,
    summary: `مزامنة مصروف أوفلاين "${title}" بمبلغ ${amount} ج.م`,
    afterValue: newExpense,
    ipAddress: actor.clientIp,
  });
  return { duplicated: false };
}

function replayCashMovementEvent(
  db: DatabaseSchema,
  actor: CommandActor,
  ev: OfflineTimelineEvent
): { duplicated: boolean } {
  const key = String(ev.clientIdempotencyKey || '').trim();
  if (key && lookupIdempotencyKey(db, key)) {
    return { duplicated: true };
  }

  const p = ev.payload || {};
  const createdAt =
    typeof ev.createdAt === 'string' && !Number.isNaN(Date.parse(ev.createdAt))
      ? new Date(ev.createdAt).toISOString()
      : new Date().toISOString();
  assertAccountingPeriodOpen(createdAt, db.settings, 'مزامنة حركة نقدية أوفلاين على الدرج');

  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  if (!canSeeProfits && !verifyOfflineManagerPinDigest(db, ev.offlinePinDigest)) {
    throw new CommandError('تعذر التحقق من اعتماد كود المدير السري لحركة النقدية أوفلاين', 403);
  }

  const targetShift = ev.clientShiftId
    ? (db.posShifts || []).find((s) => s.id === ev.clientShiftId)
    : undefined;
  if (!targetShift) {
    throw new CommandError('الوردية المرتبطة بحركة النقدية غير موجودة', 404);
  }

  const mvId = String(p.movementId || ev.id || `cm-off-${Date.now()}`);
  if ((targetShift.cashMovements || []).some((m) => m.id === mvId)) {
    return { duplicated: true };
  }

  const movementType: 'cash_drop' | 'cash_topup' =
    p.movementType === 'cash_topup' ? 'cash_topup' : 'cash_drop';
  const amount = Math.max(0, round2(p.amount ?? 0));
  const reason = String(p.reason || 'حركة نقدية أوفلاين').trim();
  const recorder = String(ev.actorDisplayName || actor.displayName || actor.username || 'كاشير الفرع');

  if (movementType === 'cash_drop') {
    targetShift.cashDropTotal = round2((targetShift.cashDropTotal || 0) + amount);
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'in',
      category: 'cash_drop',
      amount,
      referenceId: targetShift.shiftNumber,
      title: `سحب فائض نقدية أوفلاين للخزينة — ${targetShift.shiftNumber}`,
      notes: reason,
      recordedBy: recorder,
    });
  } else {
    targetShift.cashTopupTotal = round2((targetShift.cashTopupTotal || 0) + amount);
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'out',
      category: 'cash_topup',
      amount,
      referenceId: targetShift.shiftNumber,
      title: `تغذية فكّة أوفلاين للدرج — ${targetShift.shiftNumber}`,
      notes: reason,
      recordedBy: recorder,
    });
  }

  const movementEntry = {
    id: mvId,
    type: movementType,
    amount,
    reason,
    recordedBy: recorder,
    approvedBy: canSeeProfits ? recorder : 'كود المدير السري (أوفلاين)',
    createdAt,
  };
  if (!Array.isArray(targetShift.cashMovements)) targetShift.cashMovements = [];
  targetShift.cashMovements.unshift(movementEntry);
  targetShift.expectedCash = computeExpectedDrawerCash(targetShift);
  targetShift.expectedCashInDrawer = targetShift.expectedCash;

  postCashMovementJournal(db, movementType, targetShift.shiftNumber, amount, reason, recorder);
  if (key) {
    registerIdempotencyKey(db, key, {
      referenceId: mvId,
      referenceNumber: targetShift.shiftNumber,
      scope: 'pos_offline_cash_movement',
    });
  }
  appendAuditLog(db, {
    action: 'pos_cash_movement',
    actorUsername: ev.actorUsername || actor.username || 'cashier',
    actorDisplayName: recorder,
    actorRole: actor.role || 'cashier',
    targetType: 'pos_shift',
    targetId: targetShift.shiftNumber,
    summary: `مزامنة ${movementType === 'cash_drop' ? 'سحب فائض' : 'تغذية فكّة'} أوفلاين بمبلغ ${amount} ج.م`,
    afterValue: movementEntry,
    ipAddress: actor.clientIp,
  });
  return { duplicated: false };
}

export function processOfflineTimelineBatch(
  db: DatabaseSchema,
  actor: CommandActor,
  events: OfflineTimelineEvent[],
  defaults: { registerId?: string; shiftId?: string }
): OfflineTimelineBatchResult {
  const syncedOrders: Order[] = [];
  const crossedLowStockAlerts: LowStockAlertItem[] = [];
  const syncedInvoiceKeys: string[] = [];
  const syncedReturnKeys: string[] = [];
  const syncedOpKeys: string[] = [];
  let syncedReturnsCount = 0;
  let syncedOpsCount = 0;
  let duplicateCount = 0;
  let priceDiscrepanciesLogged = 0;

  for (const ev of events) {
    if (!ev || !ev.kind) continue;

    if (ev.kind === 'open_shift') {
      const r = replayOpenShiftEvent(db, actor, ev);
      if (r.duplicated) duplicateCount++;
      else syncedOpsCount++;
      if (ev.clientIdempotencyKey) syncedOpKeys.push(ev.clientIdempotencyKey);
      if (ev.id) syncedOpKeys.push(ev.id);
    } else if (ev.kind === 'invoice') {
      const invPayload = ev.payload || {};
      const out = processOfflineInvoiceSyncBatch({
        db,
        incomingInvoices: [invPayload],
        registerId: invPayload.registerId || defaults.registerId,
        shiftId: invPayload.shiftId || defaults.shiftId,
        actorUsername: actor.username || actor.staffId || 'cash',
        actorDisplayName: actor.displayName || actor.username || 'كاشير نقطة البيع',
        actorRole: actor.role || 'cashier',
        clientIp: actor.clientIp || 'local',
      });
      syncedOrders.push(...out.syncedOrders);
      crossedLowStockAlerts.push(...out.crossedLowStockAlerts);
      duplicateCount += out.duplicateCount;
      priceDiscrepanciesLogged += out.priceDiscrepanciesLogged;
      for (const k of [
        ev.clientIdempotencyKey,
        invPayload.clientIdempotencyKey,
        invPayload.orderNumber,
        invPayload.id,
      ]) {
        if (typeof k === 'string' && k.trim()) syncedInvoiceKeys.push(k.trim());
      }
    } else if (ev.kind === 'add_expense') {
      const r = replayAddExpenseEvent(db, actor, ev);
      if (r.duplicated) duplicateCount++;
      else syncedOpsCount++;
      if (ev.clientIdempotencyKey) syncedOpKeys.push(ev.clientIdempotencyKey);
      if (ev.id) syncedOpKeys.push(ev.id);
    } else if (ev.kind === 'cash_movement') {
      const r = replayCashMovementEvent(db, actor, ev);
      if (r.duplicated) duplicateCount++;
      else syncedOpsCount++;
      if (ev.clientIdempotencyKey) syncedOpKeys.push(ev.clientIdempotencyKey);
      if (ev.id) syncedOpKeys.push(ev.id);
    } else if (ev.kind === 'return') {
      const rawRet = ev.payload || {};
      const res = runPosReturnInTx(db, actor, {
        ...rawRet,
        offlinePinDigest: rawRet.offlinePinDigest ?? ev.offlinePinDigest,
        registerId: rawRet.registerId || defaults.registerId,
        shiftId: rawRet.shiftId || defaults.shiftId,
        allowNoShiftRefund: true,
      });
      if (res.payload.deduplicated) duplicateCount++;
      else syncedReturnsCount++;
      for (const k of [
        ev.clientIdempotencyKey,
        rawRet.clientIdempotencyKey,
        rawRet.returnNumber,
        rawRet.id,
      ]) {
        if (typeof k === 'string' && k.trim()) syncedReturnKeys.push(k.trim());
      }
    } else if (ev.kind === 'close_shift') {
      const r = replayCloseShiftEvent(db, actor, ev);
      if (r.duplicated) duplicateCount++;
      else syncedOpsCount++;
      if (ev.clientIdempotencyKey) syncedOpKeys.push(ev.clientIdempotencyKey);
      if (ev.id) syncedOpKeys.push(ev.id);
    }
  }

  const activeShift = resolveActiveShift(
    db.posShifts || [],
    defaults.registerId,
    defaults.shiftId,
    actor.username || actor.staffId
  );

  return {
    syncedOrders,
    syncedReturnsCount,
    syncedOpsCount,
    duplicateCount,
    priceDiscrepanciesLogged,
    crossedLowStockAlerts,
    syncedInvoiceKeys,
    syncedReturnKeys,
    syncedOpKeys,
    activeShift,
  };
}
