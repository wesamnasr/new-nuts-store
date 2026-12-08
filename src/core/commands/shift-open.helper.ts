/**
 * POS Shift Opening Helper (`src/core/commands/shift-open.helper.ts`)
 * Extracted from `execute-shift.ts` so every command module stays strictly <= 500 lines.
 */

import type { DatabaseSchema, PosShift } from '@/types/store';
import { getRolePasswordFromSettings, verifyPasswordConstantTime } from '@/lib/auth';
import { verifyOfflineManagerPinDigest } from '@/lib/manager-pin';
import { buildInitialPackagingCounts } from '@/lib/packaging-custody';
import { recordTreasuryTransaction } from '@/lib/treasury';
import {
  postShiftOpenFloatJournal,
  postShiftOpenFloatReturnOrShortageJournal,
} from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import {
  getConfiguredRegisters,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
  assertManagerPinOrAdmin,
} from './pipeline';

export function runOpenShiftInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): Record<string, unknown> {
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  if (!Array.isArray(db.posShifts)) db.posShifts = [];
  const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
  const maskShift = (s: PosShift | null) =>
    canSeeProfits ? s : sanitizeShiftForCashier(s, isBlindCloseEnabled);
  const posRegisters = getConfiguredRegisters(db.settings?.posRegisters);

  const actorUsername = String(actor.username || '').trim().toLowerCase();
  const actorStaffId = String(actor.staffId || '').trim();
  const suppliedEmpUser = String(body.employeeUsername || '').trim().toLowerCase();
  const suppliedEmpPass = String(body.employeePassword || '');

  // Mandatory Shift Mode (permanent for ALL roles: Cashier, Admin, Accountant):
  // The shift MUST be opened strictly in the name & identity of the logged-in user.
  // Password re-entry is optional when already authenticated via signed session token,
  // but if supplied explicitly it MUST match the employee's real password.
  if (suppliedEmpUser && actorUsername && suppliedEmpUser !== actorUsername) {
    throw new CommandError(
      'لا يمكن فتح وردية باسم موظف آخر — يجب فتح الوردية باسم الحساب المسجّل دخوله حالياً فقط.',
      403
    );
  }

  const staffList = Array.isArray(db.staffAccounts) ? db.staffAccounts : [];
  const matchedStaff =
    (actorStaffId ? staffList.find((acc) => acc.id === actorStaffId) : undefined) ||
    (actorUsername
      ? staffList.find((acc) => acc.username.trim().toLowerCase() === actorUsername)
      : undefined) ||
    (suppliedEmpUser
      ? staffList.find((acc) => acc.username.trim().toLowerCase() === suppliedEmpUser)
      : undefined);

  if (!matchedStaff) {
    throw new CommandError(
      'الحساب المسجّل دخوله غير موجود في قائمة حسابات الموظفين — يرجى تسجيل الدخول بحساب موظف صالح.',
      401
    );
  }
  if (matchedStaff.active === false) {
    throw new CommandError(
      'تم إيقاف حساب هذا الموظف من قِبل الإدارة ولا يمكنه فتح وردية.',
      403
    );
  }
  if (suppliedEmpPass.trim()) {
    const passOk =
      verifyPasswordConstantTime(suppliedEmpPass, matchedStaff.passwordHash) ||
      (Boolean(matchedStaff.isPrimary) &&
        verifyPasswordConstantTime(
          suppliedEmpPass,
          getRolePasswordFromSettings(db.settings, matchedStaff.role)
        ));
    if (!passOk) {
      throw new CommandError('كلمة مرور حسابك غير صحيحة — تعذر فتح الوردية.', 401);
    }
  }

  const verifiedShiftCashierName = (
    matchedStaff.displayName ||
    matchedStaff.username ||
    actor.displayName ||
    actor.username ||
    'كاشير نقطة البيع'
  ).trim();
  const verifiedShiftCashierId = matchedStaff.username.trim();

  const registerId =
    typeof body.registerId === 'string' && body.registerId.trim()
      ? body.registerId.trim()
      : 'reg-1';
  const matchedReg = posRegisters.find((r) => r.id === registerId);
  const registerName =
    (typeof body.registerName === 'string' && body.registerName.trim()) ||
    matchedReg?.name ||
    (registerId === 'reg-1' ? 'ماكينة كاشير 1 (الرئيسية)' : `ماكينة كاشير (${registerId})`);

  const existingOpenForSameUser = db.posShifts.find(
    (s) =>
      s.status === 'open' &&
      String(s.cashierId || '').trim().toLowerCase() === verifiedShiftCashierId.toLowerCase()
  );
  if (existingOpenForSameUser) {
    throw new CommandError(
      `لديك وردية مفتوحة بالفعل برقم ${existingOpenForSameUser.shiftNumber} (${existingOpenForSameUser.cashierName}) — لا يصح وجود ورديتين مفتوحتين لنفس المستخدم. يرجى إغلاق ورديتك الحالية أولاً.`,
      400
    );
  }

  const hasAnyOpenShiftOnReg = db.posShifts.some(
    (s) => s.status === 'open' && (s.registerId || 'reg-1') === registerId
  );
  const prevClosedOnReg = hasAnyOpenShiftOnReg
    ? undefined
    : db.posShifts.find((s) => s.status === 'closed' && (s.registerId || 'reg-1') === registerId);
  const rawOpening = body.openingCash ?? body.startingCash;
  const hasExplicitOpening =
    rawOpening !== undefined &&
    rawOpening !== null &&
    String(rawOpening).trim() !== '' &&
    Number.isFinite(Number(rawOpening)) &&
    Number(rawOpening) >= 0;
  if (!hasExplicitOpening) {
    throw new CommandError(
      'يرجى إدخال المبلغ الافتتاحي بالدرج لفتح الوردية (أدخل 0 إذا كان الدرج فارغاً).',
      400
    );
  }
  const openingCash = Math.round(Number(rawOpening) * 100) / 100;
  const startTime = new Date().toISOString();
  const carriedFloatFromPrev = Math.max(0, Number(prevClosedOnReg?.floatCarriedForward) || 0);
  const floatDelta = Math.round((openingCash - carriedFloatFromPrev) * 100) / 100;
  const floatTakenFromSafe = Math.max(0, floatDelta);
  const floatShortfall = floatDelta < 0 ? Math.abs(floatDelta) : 0;
  const floatDiffReason: 'returned_to_safe' | 'opening_shortage' =
    body.floatDifferenceReason === 'opening_shortage' ? 'opening_shortage' : 'returned_to_safe';

  if (floatTakenFromSafe > 0) {
    assertAccountingPeriodOpen(startTime, db.settings, 'صرف عهدة افتتاحية لفتح الوردية');
  } else if (floatShortfall > 0) {
    if (!canSeeProfits) {
      const validOfflineDigest =
        Boolean(body.offlinePinDigest) && verifyOfflineManagerPinDigest(db, body.offlinePinDigest);
      if (!validOfflineDigest) {
        assertManagerPinOrAdmin(
          db,
          body.managerPin,
          actor,
          `فتح وردية بمبلغ (${openingCash} ج.م) أقل من الفكة المرحّلة (${carriedFloatFromPrev} ج.م)`,
          { carriedFloatFromPrev, openingCash, floatShortfall }
        );
      }
    }
    assertAccountingPeriodOpen(startTime, db.settings, 'تسوية فرق فكة افتتاحية عند فتح الوردية');
  }

  const packagingCounts = buildInitialPackagingCounts(
    body.packagingOpeningCounts,
    Math.max(0, Math.round(Number(body.cupsOpeningCount) || 0))
  );
  const totalPkgCupsOpening = Object.values(packagingCounts)
    .filter((p) => p.key !== 'gift_box')
    .reduce((sum, p) => sum + (p.opening || 0), 0);
  const cupsOpeningCount = Math.max(
    Math.max(0, Math.round(Number(body.cupsOpeningCount) || 0)),
    totalPkgCupsOpening
  );

  const newShift: PosShift = {
    id: `shift-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    shiftNumber: `SHIFT-${101 + db.posShifts.length}`,
    registerId,
    registerName,
    cashierId: verifiedShiftCashierId,
    cashierName: verifiedShiftCashierName,
    shiftPeriod: body.shiftPeriod || 'الوردية الصباحية',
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
    notes: body.notes?.trim() || undefined,
  };
  db.posShifts.unshift(newShift);

  if (floatTakenFromSafe > 0) {
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'out',
      category: 'cash_topup',
      amount: floatTakenFromSafe,
      referenceId: newShift.shiftNumber,
      title: `عهدة افتتاحية لدرج الوردية #${newShift.shiftNumber} (${registerName})`,
      recordedBy: verifiedShiftCashierName,
    });
    postShiftOpenFloatJournal(
      db,
      newShift.shiftNumber,
      floatTakenFromSafe,
      verifiedShiftCashierName
    );
  } else if (floatShortfall > 0) {
    if (floatDiffReason === 'returned_to_safe') {
      recordTreasuryTransaction(db, {
        accountId: 'main_safe',
        direction: 'in',
        category: 'cash_drop',
        amount: floatShortfall,
        referenceId: newShift.shiftNumber,
        title: `رد فرق فكّة مرحّلة للخزينة عند فتح الوردية #${newShift.shiftNumber} (${registerName})`,
        recordedBy: verifiedShiftCashierName,
      });
    }
    postShiftOpenFloatReturnOrShortageJournal(
      db,
      newShift.shiftNumber,
      floatShortfall,
      floatDiffReason,
      verifiedShiftCashierName,
      `مرحّل ${carriedFloatFromPrev} ج.م مقابل افتتاح ${openingCash} ج.م — ${verifiedShiftCashierName}`
    );
  }

  appendAuditLog(db, {
    action: 'pos_shift_open',
    actorUsername: verifiedShiftCashierId,
    actorDisplayName: verifiedShiftCashierName,
    actorRole: actor.role || 'cashier',
    targetType: 'pos_shift',
    targetId: newShift.id,
    summary: `فتح وردية ${newShift.shiftNumber} على «${registerName}» بعهدة افتتاحية ${openingCash} ج.م${
      floatShortfall > 0
        ? ` | تسوية فرق فكّة (${floatShortfall} ج.م: ${floatDiffReason === 'opening_shortage' ? 'عجز تسليم' : 'رد للخزينة'})`
        : ''
    }${cupsOpeningCount > 0 ? ` | عهدة الأكواب: ${cupsOpeningCount}` : ''}`,
    afterValue: {
      shiftNumber: newShift.shiftNumber,
      registerId,
      openingCash,
      carriedFloatFromPrev,
      ...(floatShortfall > 0 ? { floatShortfall, floatDiffReason } : {}),
      cupsOpeningCount,
    },
    ipAddress: actor.clientIp,
  });

  const openShifts = db.posShifts.filter((s) => s.status === 'open');
  return {
    success: true,
    activeShift: maskShift(newShift),
    openShifts: openShifts.map((s) => maskShift(s)!),
  };
}
