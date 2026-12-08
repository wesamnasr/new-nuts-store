/**
 * Offline Execution Helpers for POS Shifts, Expenses & Drawer Movements
 * (`src/features/pos/pos-offline-ops.helpers.ts`)
 *
 * Enables 30+ consecutive days of full POS shift lifecycles (open shift, sell,
 * record expenses/cash drops, return items, close shift with blind Z-Report)
 * while 100% offline, storing ONLY salted digests (never plaintext passwords or PINs).
 */

import type { PosRegisterConfig, PosShift } from '@/types/store';
import {
  enqueuePosOfflineOp,
  generateOfflineOpIdempotencyKey,
  getPosOfflineOpsQueue,
  verifyOfflineStaffCredentialsLocally,
} from '@/lib/pos-offline-ops';
import {
  verifyOfflineManagerPinLocally,
  type OfflineManagerPinVerifier,
} from '@/lib/pos-offline-returns';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export async function executeOpenShiftOffline(params: {
  selectedRegisterId: string;
  selectedRegObj?: PosRegisterConfig;
  cashierName: string;
  actorUsername: string;
  actorDisplayName: string;
  shiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل';
  openingCash: number;
  cupsOpeningCount?: number;
  packagingOpeningCounts?: Record<string, number>;
  credentials?: { employeeUsername?: string; employeePassword?: string };
}): Promise<{ ok: boolean; error?: string; shiftId?: string }> {
  const targetUser = (params.credentials?.employeeUsername || params.actorUsername || '').trim();
  const targetPass = params.credentials?.employeePassword || '';
  if (!targetUser) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب موظف صالح قبل فتح الوردية.' };
  }
  if (
    params.credentials?.employeeUsername &&
    params.actorUsername &&
    params.credentials.employeeUsername.trim().toLowerCase() !== params.actorUsername.trim().toLowerCase()
  ) {
    return {
      ok: false,
      error: 'لا يمكن فتح وردية باسم موظف آخر — يجب فتح الوردية باسم الحساب المسجّل دخوله حالياً فقط.',
    };
  }

  let verifiedUsername = targetUser;
  let verifiedDisplayName = (params.actorDisplayName || params.cashierName || targetUser).trim();
  if (targetPass.trim()) {
    const check = await verifyOfflineStaffCredentialsLocally(targetUser, targetPass);
    if (!check.ok) {
      return { ok: false, error: check.error || 'كلمة مرور حسابك غير صحيحة — تعذر فتح الوردية أوفلاين.' };
    }
    if (check.entry?.username) verifiedUsername = check.entry.username;
    if (check.entry?.displayName) verifiedDisplayName = check.entry.displayName.trim();
  }

  const existingOps = getPosOfflineOpsQueue();
  const closedOfflineIds = new Set(
    existingOps
      .filter((o) => o.opType === 'close_shift' && o.clientShiftId)
      .map((o) => String(o.clientShiftId))
  );
  const alreadyOpenOfflineForUser = existingOps.find(
    (o) =>
      o.opType === 'open_shift' &&
      o.clientShiftId &&
      !closedOfflineIds.has(String(o.clientShiftId)) &&
      String(o.payload?.cashierId || o.actorUsername || '').trim().toLowerCase() ===
        verifiedUsername.toLowerCase()
  );
  if (alreadyOpenOfflineForUser) {
    return {
      ok: false,
      error: 'لديك وردية مفتوحة بالفعل — لا يصح وجود ورديتين مفتوحتين لنفس المستخدم.',
    };
  }

  const nowIso = new Date().toISOString();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const clientShiftId = `shift-off-${Date.now()}-${suffix.toLowerCase()}`;
  const shiftNumber = `SHIFT-OFF-${suffix}`;
  const safeOpening = Math.max(0, round2(params.openingCash));
  const verifiedName = verifiedDisplayName || verifiedUsername;

  enqueuePosOfflineOp({
    id: clientShiftId,
    clientIdempotencyKey: generateOfflineOpIdempotencyKey('open_shift'),
    opType: 'open_shift',
    createdAt: nowIso,
    registerId: params.selectedRegisterId || 'reg-1',
    registerName: params.selectedRegObj?.name || 'درج الكاشير الرئيسي',
    clientShiftId,
    shiftNumber,
    actorUsername: verifiedUsername,
    actorDisplayName: verifiedName,
    payload: {
      openingCash: safeOpening,
      shiftPeriod: params.shiftPeriod,
      cupsOpeningCount: Math.max(0, Math.round(Number(params.cupsOpeningCount) || 0)),
      packagingOpeningCounts: params.packagingOpeningCounts,
      cashierId: verifiedUsername,
      cashierName: verifiedName,
    },
  });

  return { ok: true, shiftId: clientShiftId };
}

export function executeCloseShiftOffline(params: {
  activeShift: PosShift;
  selectedRegisterId: string;
  actorUsername: string;
  actorDisplayName: string;
  actualClosingCash: number;
  notes?: string;
  cupsActualRemaining?: number;
  floatCarriedForward?: number;
  packagingActualCounts?: Record<string, number>;
}): PosShift {
  const nowIso = new Date().toISOString();
  const shift = params.activeShift;
  const expectedCash = round2(shift.expectedCashInDrawer ?? shift.expectedCash ?? shift.openingCash ?? 0);
  const actualCash = Math.max(0, round2(params.actualClosingCash));
  const variance = round2(actualCash - expectedCash);
  const floatCarried = Math.max(0, Math.min(actualCash, round2(params.floatCarriedForward || 0)));

  const cupsOpening = shift.cupsOpeningCount || 0;
  const cupsSold = shift.cupsSoldCount || 0;
  const cupsExpected = Math.max(0, cupsOpening - cupsSold);
  const cupsActual =
    params.cupsActualRemaining !== undefined && params.cupsActualRemaining !== null
      ? Math.max(0, Math.round(Number(params.cupsActualRemaining) || 0))
      : undefined;

  enqueuePosOfflineOp({
    id: `close-${shift.id}-${Date.now()}`,
    clientIdempotencyKey: generateOfflineOpIdempotencyKey('close_shift'),
    opType: 'close_shift',
    createdAt: nowIso,
    registerId: shift.registerId || params.selectedRegisterId || 'reg-1',
    registerName: shift.registerName,
    clientShiftId: shift.id,
    shiftNumber: shift.shiftNumber,
    actorUsername: params.actorUsername || shift.cashierId,
    actorDisplayName: params.actorDisplayName || shift.cashierName,
    payload: {
      actualCash,
      actualClosingCash: actualCash,
      floatCarriedForward: floatCarried,
      cupsActualRemaining: cupsActual,
      packagingActualCounts: params.packagingActualCounts,
      notes: params.notes?.trim() || undefined,
    },
  });

  return {
    ...shift,
    status: 'closed',
    endTime: nowIso,
    closedAt: nowIso,
    expectedCash,
    expectedCashInDrawer: expectedCash,
    actualCash,
    actualClosingCash: actualCash,
    floatCarriedForward: floatCarried,
    variance,
    cashDifference: variance,
    cupsExpectedRemaining: cupsExpected,
    ...(cupsActual !== undefined
      ? { cupsActualRemaining: cupsActual, cupsDifference: cupsActual - cupsExpected }
      : {}),
    ...(params.notes?.trim() ? { notes: params.notes.trim() } : {}),
  };
}

export async function executeAddExpenseOffline(params: {
  activeShift: PosShift | null;
  selectedRegisterId: string;
  actorUsername: string;
  actorDisplayName: string;
  canSeeProfits: boolean;
  title: string;
  amount: number;
  category: string;
  notes?: string;
}): Promise<{ ok: boolean; error?: string; expense?: import('@/types/store').PosExpense }> {
  const cleanTitle = String(params.title || '').trim();
  const safeAmount = Math.max(0, round2(params.amount));
  if (!cleanTitle || safeAmount <= 0) {
    return { ok: false, error: 'يرجى إدخال بيان المصروف والمبلغ بشكل صحيح' };
  }
  if (!params.activeShift && !params.canSeeProfits) {
    return { ok: false, error: 'يجب فتح وردية كاشير أولاً لتسجيل مصروف نثري من الدرج' };
  }

  const nowIso = new Date().toISOString();
  const expId = `exp-off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const cleanNotes = String(params.notes || '').trim() || undefined;
  const createdBy = params.actorDisplayName || params.actorUsername || 'كاشير نقطة البيع';
  const offlineExpense: import('@/types/store').PosExpense = {
    id: expId,
    shiftId: params.activeShift?.id,
    registerId: params.activeShift?.registerId || params.selectedRegisterId || 'reg-1',
    title: cleanTitle,
    amount: safeAmount,
    category: params.category || 'other',
    createdBy,
    notes: cleanNotes,
    createdAt: nowIso,
  };
  enqueuePosOfflineOp({
    id: expId,
    clientIdempotencyKey: generateOfflineOpIdempotencyKey('add_expense'),
    opType: 'add_expense',
    createdAt: nowIso,
    registerId: offlineExpense.registerId || 'reg-1',
    registerName: params.activeShift?.registerName,
    clientShiftId: params.activeShift?.id || '',
    shiftNumber: params.activeShift?.shiftNumber,
    actorUsername: params.actorUsername,
    actorDisplayName: params.actorDisplayName,
    payload: {
      expenseId: expId,
      title: cleanTitle,
      amount: safeAmount,
      category: params.category || 'other',
      notes: cleanNotes,
    },
  });

  return { ok: true, expense: offlineExpense };
}

export async function executeCashMovementOffline(params: {
  activeShift: PosShift | null;
  selectedRegisterId: string;
  actorUsername: string;
  actorDisplayName: string;
  canSeeProfits: boolean;
  offlinePinVerifier: OfflineManagerPinVerifier | null;
  movementType: 'cash_drop' | 'cash_topup';
  amount: number;
  reason: string;
  managerPin?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const safeAmount = Math.max(0, round2(params.amount));
  const cleanReason = String(params.reason || '').trim();
  if (!params.activeShift) {
    return { ok: false, error: 'يجب فتح وردية كاشير أولاً لتسجيل حركة نقدية على الدرج' };
  }
  if (safeAmount <= 0 || !cleanReason) {
    return { ok: false, error: 'يرجى إدخال مبلغ صحيح أكبر من صفر وبيان سبب الحركة النقدية' };
  }

  let offlinePinDigest: string | undefined;
  if (!params.canSeeProfits) {
    const pinRes = await verifyOfflineManagerPinLocally(
      params.managerPin || '',
      params.offlinePinVerifier
    );
    if (!pinRes.ok) {
      return { ok: false, error: pinRes.error || 'كود المدير السري غير صحيح' };
    }
    offlinePinDigest = pinRes.digest;
  }

  const nowIso = new Date().toISOString();
  const mvId = `cm-off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  enqueuePosOfflineOp({
    id: mvId,
    clientIdempotencyKey: generateOfflineOpIdempotencyKey('cash_movement'),
    opType: 'cash_movement',
    createdAt: nowIso,
    registerId: params.activeShift.registerId || params.selectedRegisterId || 'reg-1',
    registerName: params.activeShift.registerName,
    clientShiftId: params.activeShift.id,
    shiftNumber: params.activeShift.shiftNumber,
    actorUsername: params.actorUsername,
    actorDisplayName: params.actorDisplayName,
    offlinePinDigest,
    payload: {
      movementId: mvId,
      movementType: params.movementType,
      amount: safeAmount,
      reason: cleanReason,
    },
  });

  return { ok: true };
}
