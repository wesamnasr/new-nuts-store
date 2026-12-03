/**
 * POS Shift Opening Helper (`src/core/commands/shift-open.helper.ts`)
 * Extracted from `execute-shift.ts` so every command module stays strictly <= 500 lines.
 */

import type { DatabaseSchema, PosShift } from '@/types/store';
import { getRolePasswordFromSettings, verifyPasswordConstantTime } from '@/lib/auth';
import { buildInitialPackagingCounts } from '@/lib/packaging-custody';
import { recordTreasuryTransaction } from '@/lib/treasury';
import { postShiftOpenFloatJournal } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import {
  getConfiguredRegisters,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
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

  const isMandatoryShiftMode = db.settings?.posWorkMode === 'shift';
  let verifiedShiftCashierName = (
    body.cashierName ||
    actor.displayName ||
    actor.username ||
    'كاشير نقطة البيع'
  ).trim();
  let verifiedShiftCashierId = (
    body.cashierId ||
    actor.username ||
    actor.staffId ||
    'cash'
  ).trim();

  const suppliedEmpUser = String(body.employeeUsername || '').trim().toLowerCase();
  const suppliedEmpPass = String(body.employeePassword || '');
  if (isMandatoryShiftMode || suppliedEmpPass.length > 0) {
    if (!suppliedEmpPass.trim()) {
      throw new CommandError('يرجى إدخال كلمة مرور الموظف لفتح الوردية.', 400);
    }
    const staffList = Array.isArray(db.staffAccounts) ? db.staffAccounts : [];
    const lookupUser = suppliedEmpUser || String(actor.username || '').trim().toLowerCase();
    const matchedStaff =
      staffList.find((acc) => acc.username.trim().toLowerCase() === lookupUser) ||
      staffList.find(
        (acc) => acc.displayName.trim().toLowerCase() === verifiedShiftCashierName.toLowerCase()
      );
    if (!matchedStaff) {
      throw new CommandError(
        'اسم المستخدم / الموظف غير مسجل في حسابات النظام — يرجى التحقق من البيانات.',
        401
      );
    }
    if (matchedStaff.active === false) {
      throw new CommandError(
        'تم إيقاف حساب هذا الموظف من قِبل الإدارة ولا يمكنه فتح وردية.',
        403
      );
    }
    const passOk =
      verifyPasswordConstantTime(suppliedEmpPass, matchedStaff.passwordHash) ||
      (Boolean(matchedStaff.isPrimary) &&
        verifyPasswordConstantTime(
          suppliedEmpPass,
          getRolePasswordFromSettings(db.settings, matchedStaff.role)
        ));
    if (!passOk) {
      throw new CommandError('كلمة مرور الموظف غير صحيحة — تعذر فتح الوردية.', 401);
    }
    verifiedShiftCashierName =
      String(body.cashierName || '').trim() ||
      matchedStaff.displayName ||
      matchedStaff.username;
    verifiedShiftCashierId = matchedStaff.username;
  }

  const registerId =
    typeof body.registerId === 'string' && body.registerId.trim()
      ? body.registerId.trim()
      : 'reg-1';
  const matchedReg = posRegisters.find((r) => r.id === registerId);
  const registerName =
    (typeof body.registerName === 'string' && body.registerName.trim()) ||
    matchedReg?.name ||
    (registerId === 'reg-1' ? 'ماكينة كاشير 1 (الرئيسية)' : `ماكينة كاشير (${registerId})`);

  const existingOpenOnReg = db.posShifts.find(
    (s) => s.status === 'open' && (s.registerId || 'reg-1') === registerId
  );
  if (existingOpenOnReg) {
    throw new CommandError(
      `توجد وردية مفتوحة بالفعل على «${registerName}» برقم ${existingOpenOnReg.shiftNumber} (${existingOpenOnReg.cashierName}) — يجب تقفيلها وجرد الدرج أولاً قبل فتح وردية جديدة.`,
      400
    );
  }

  const prevClosedOnReg = db.posShifts.find(
    (s) => s.status === 'closed' && (s.registerId || 'reg-1') === registerId
  );
  const rawOpening = body.openingCash ?? body.startingCash;
  const openingCash =
    rawOpening !== undefined && rawOpening !== null && rawOpening !== ''
      ? Math.max(0, Number(rawOpening) || 0)
      : Math.max(0, Number(prevClosedOnReg?.floatCarriedForward) || 0);
  const startTime = new Date().toISOString();
  const carriedFloatFromPrev = Math.max(0, Number(prevClosedOnReg?.floatCarriedForward) || 0);
  const floatTakenFromSafe = Math.max(
    0,
    Math.round((openingCash - carriedFloatFromPrev) * 100) / 100
  );
  if (floatTakenFromSafe > 0) {
    assertAccountingPeriodOpen(startTime, db.settings, 'صرف عهدة افتتاحية لفتح الوردية');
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
  }

  appendAuditLog(db, {
    action: 'pos_shift_open',
    actorUsername: verifiedShiftCashierId,
    actorDisplayName: verifiedShiftCashierName,
    actorRole: actor.role || 'cashier',
    targetType: 'pos_shift',
    targetId: newShift.id,
    summary: `فتح وردية ${newShift.shiftNumber} على «${registerName}» بعهدة افتتاحية ${openingCash} ج.م${
      cupsOpeningCount > 0 ? ` | عهدة الأكواب: ${cupsOpeningCount}` : ''
    }`,
    afterValue: {
      shiftNumber: newShift.shiftNumber,
      registerId,
      openingCash,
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
