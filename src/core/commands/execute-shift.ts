/**
 * Unified Command #6: `executeShift` (`src/core/commands/execute-shift.ts`)
 *
 * Single authoritative entry point for ALL POS Shift Lifecycle, Drawer Cash Movements,
 * Payment Reclassification, and POS Security/Audit actions.
 */

import type { PosShift } from '@/types/store';
import { reconcileShiftPackagingOnClose } from '@/lib/packaging-custody';
import { recordOrderElectronicTreasury, recordTreasuryTransaction } from '@/lib/treasury';
import { postShiftCloseJournal } from '@/lib/journal-engine';
import { sendStoreTelegramAlert } from '@/lib/telegram';
import { appendAuditLog } from '@/lib/audit-log';
import { verifyOfflineManagerPinDigest } from '@/lib/manager-pin';
import {
  computeExpectedDrawerCash,
  resolveActiveShift,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';
import {
  CommandActor,
  CommandError,
  assertManagerPinOrAdmin,
  executeAtomicCommand,
} from './pipeline';
import {
  runCashMovementInTx,
  runCorrectPaymentMethodInTx,
  runPosSecurityAuditActionInTx,
} from './shift-drawer.helper';
import { runOpenShiftInTx } from './shift-open.helper';

export type ShiftCommand =
  | {
      mode: 'open_shift';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'close_shift';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'cash_movement';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'correct_payment_method';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'security_audit_action';
      actor: CommandActor;
      action:
        | 'authorize_manual_drawer_open'
        | 'log_receipt_reprint'
        | 'log_pos_exception'
        | 'verify_manager_pin';
      body: Record<string, any>;
    };

export async function executeShift(command: ShiftCommand): Promise<any> {
  if (command.mode === 'cash_movement') {
    const payload = await executeAtomicCommand({}, (db) =>
      runCashMovementInTx(db, command.actor, command.body)
    );
    return { status: 200, payload };
  }

  if (command.mode === 'correct_payment_method') {
    const payload = await executeAtomicCommand({}, (db) =>
      runCorrectPaymentMethodInTx(db, command.actor, command.body)
    );
    return { status: 200, payload };
  }

  if (command.mode === 'security_audit_action') {
    return await executeAtomicCommand({}, (db) =>
      runPosSecurityAuditActionInTx(db, command.actor, command.action, command.body)
    );
  }

  if (command.mode === 'open_shift') {
    const payload = await executeAtomicCommand({}, (db) =>
      runOpenShiftInTx(db, command.actor, command.body)
    );
    return { status: 200, payload };
  }

  // `close_shift`
  const { actor, body } = command;
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';

  const txOut = await executeAtomicCommand(
    { lockCheck: { contextLabel: 'تقفيل وردية الكاشير وتوريد الخزينة' } },
    (db) => {
      if (!Array.isArray(db.posShifts)) db.posShifts = [];
      const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
      const maskShift = (s: PosShift | null) =>
        canSeeProfits ? s : sanitizeShiftForCashier(s, isBlindCloseEnabled);

      const reqShiftId = typeof body.shiftId === 'string' ? body.shiftId.trim() : '';
      if (reqShiftId) {
        const matchedOpen = db.posShifts.find(
          (s) => s.status === 'open' && (s.id === reqShiftId || s.shiftNumber === reqShiftId)
        );
        if (!matchedOpen) {
          throw new CommandError('الوردية المطلوبة غير مفتوحة أو غير موجودة', 404);
        }
      }

      const activeShift = resolveActiveShift(
        db.posShifts,
        body.registerId,
        reqShiftId || undefined,
        actor.username || actor.staffId
      );
      if (!activeShift) {
        throw new CommandError('لا توجد وردية مفتوحة حالياً لتقفيلها', 400);
      }

      const actorIds = new Set(
        [actor.username, actor.staffId]
          .map((v) => String(v || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const shiftOwnerId = String(activeShift.cashierId || '').trim().toLowerCase();
      const isShiftOwner = Boolean(shiftOwnerId && actorIds.has(shiftOwnerId));
      if (!isShiftOwner && !canSeeProfits) {
        const validOfflineDigest =
          Boolean(body.offlinePinDigest) && verifyOfflineManagerPinDigest(db, body.offlinePinDigest);
        if (!validOfflineDigest) {
          assertManagerPinOrAdmin(
            db,
            body.managerPin,
            actor,
            `تقفيل وردية الموظف ${activeShift.cashierName || activeShift.cashierId} (#${activeShift.shiftNumber})`
          );
        }
      }

      const expectedCash = computeExpectedDrawerCash(activeShift);
      activeShift.expectedCash = expectedCash;
      activeShift.expectedCashInDrawer = expectedCash;

      const rawActual = body.actualCash !== undefined ? body.actualCash : body.actualClosingCash;
      const hasExplicitActual =
        rawActual !== undefined && rawActual !== null && String(rawActual).trim() !== '';
      if (!hasExplicitActual && !canSeeProfits && isBlindCloseEnabled) {
        throw new CommandError(
          'الجرد الأعمى مفعّل: يرجى عدّ النقدية الفعلية بالدرج وإدخال المبلغ قبل تقفيل الوردية',
          400
        );
      }

      const actualCash = hasExplicitActual ? Math.max(0, Number(rawActual) || 0) : expectedCash;
      const variance = Math.round((actualCash - expectedCash) * 100) / 100;
      const floatCarriedForward = Math.max(
        0,
        Math.min(actualCash, Math.round((Number(body.floatCarriedForward) || 0) * 100) / 100)
      );
      const netCashToSafe = Math.max(
        0,
        Math.round((actualCash - floatCarriedForward) * 100) / 100
      );

      activeShift.status = 'closed';
      activeShift.endTime = new Date().toISOString();
      activeShift.closedAt = activeShift.endTime;
      activeShift.actualCash = actualCash;
      activeShift.actualClosingCash = actualCash;
      activeShift.floatCarriedForward = floatCarriedForward;
      activeShift.variance = variance;
      activeShift.cashDifference = variance;
      if (body.notes) activeShift.notes = body.notes.trim();

      const cupsOpening = activeShift.cupsOpeningCount || 0;
      const cupsSold = activeShift.cupsSoldCount || 0;
      const cupsExpected = Math.max(0, cupsOpening - cupsSold);
      activeShift.cupsExpectedRemaining = cupsExpected;
      if (
        body.cupsActualRemaining !== undefined &&
        body.cupsActualRemaining !== null &&
        body.cupsActualRemaining !== ''
      ) {
        const cupsActual = Math.max(0, Math.round(Number(body.cupsActualRemaining) || 0));
        activeShift.cupsActualRemaining = cupsActual;
        activeShift.cupsDifference = cupsActual - cupsExpected;
      }
      if (body.packagingActualCounts && typeof body.packagingActualCounts === 'object') {
        reconcileShiftPackagingOnClose(activeShift, body.packagingActualCounts);
      }

      if (!activeShift.treasuryTransferred) {
        const recorder =
          actor.displayName || actor.username || activeShift.cashierName || 'كاشير الفرع';
        const regLabel = activeShift.registerName || activeShift.registerId || 'ماكينة الكاشير';
        if (netCashToSafe > 0) {
          recordTreasuryTransaction(db, {
            accountId: 'main_safe',
            direction: 'in',
            category: 'shift_close',
            amount: netCashToSafe,
            referenceId: activeShift.shiftNumber,
            title: `توريد نقدية إغلاق الوردية #${activeShift.shiftNumber} (${regLabel})`,
            notes: [
              variance !== 0 ? `فارق جرد الدرج: ${variance} ج.م` : 'مطابق تماماً للجرد المتوقع',
              floatCarriedForward > 0
                ? `فكّة مرحّلة للوردية التالية: ${floatCarriedForward} ج.م`
                : '',
            ]
              .filter(Boolean)
              .join(' — '),
            recordedBy: recorder,
          });
        }

        const shiftOrders = (db.orders || []).filter(
          (o) => o.shiftId === activeShift.id && o.status !== 'cancelled' && o.status !== 'delivery_failed'
        );
        for (const ord of shiftOrders) {
          if (ord.status === 'delivered') {
            recordOrderElectronicTreasury(db, ord, recorder);
          }
        }
        const shiftOrderNums = new Set(shiftOrders.map((o) => o.orderNumber));
        const alreadyPostedForAccount = (
          accId: 'instapay_bank' | 'vodafone_wallet' | 'card_bank'
        ) =>
          Math.round(
            (db.treasuryTransactions || [])
              .filter(
                (t) =>
                  t.accountId === accId &&
                  t.direction === 'in' &&
                  t.category === 'electronic_settlement' &&
                  !t.reversed &&
                  t.referenceId &&
                  shiftOrderNums.has(t.referenceId)
              )
              .reduce((s, t) => s + (Number(t.amount) || 0), 0) * 100
          ) / 100;
        const undeliveredElectronicForAccount = (
          accId: 'instapay_bank' | 'vodafone_wallet' | 'card_bank'
        ) => {
          const targetMethod =
            accId === 'instapay_bank'
              ? 'instapay'
              : accId === 'vodafone_wallet'
                ? 'vodafone_cash'
                : 'card';
          let sum = 0;
          for (const ord of shiftOrders) {
            if (ord.status === 'delivered') continue;
            if (ord.paymentMethod === 'split' && Array.isArray(ord.paymentSplits)) {
              for (const sp of ord.paymentSplits) {
                if (sp.method === targetMethod) sum += Number(sp.amount) || 0;
              }
            } else if (ord.paymentMethod === targetMethod) {
              sum += Number(ord.total) || 0;
            }
          }
          return Math.round(sum * 100) / 100;
        };

        const remainingInstapay = Math.max(
          0,
          Math.round(
            ((activeShift.instapayTotal || 0) -
              alreadyPostedForAccount('instapay_bank') -
              undeliveredElectronicForAccount('instapay_bank')) *
              100
          ) / 100
        );
        if (remainingInstapay > 0.01) {
          recordTreasuryTransaction(db, {
            accountId: 'instapay_bank',
            direction: 'in',
            category: 'electronic_settlement',
            amount: remainingInstapay,
            referenceId: activeShift.shiftNumber,
            title: `تسوية مقبوضات إنستاباي للوردية #${activeShift.shiftNumber}`,
            recordedBy: recorder,
          });
        }
        const remainingVodafone = Math.max(
          0,
          Math.round(
            ((activeShift.vodafoneCashTotal || 0) -
              alreadyPostedForAccount('vodafone_wallet') -
              undeliveredElectronicForAccount('vodafone_wallet')) *
              100
          ) / 100
        );
        if (remainingVodafone > 0.01) {
          recordTreasuryTransaction(db, {
            accountId: 'vodafone_wallet',
            direction: 'in',
            category: 'electronic_settlement',
            amount: remainingVodafone,
            referenceId: activeShift.shiftNumber,
            title: `تسوية مقبوضات فودافون كاش للوردية #${activeShift.shiftNumber}`,
            recordedBy: recorder,
          });
        }
        const pureCardAmount = Math.max(
          0,
          Math.round((activeShift.cardSalesTotal ?? activeShift.cardSales ?? 0) * 100) / 100
        );
        const remainingCard = Math.max(
          0,
          Math.round(
            (pureCardAmount -
              alreadyPostedForAccount('card_bank') -
              undeliveredElectronicForAccount('card_bank')) *
              100
          ) / 100
        );
        if (remainingCard > 0.01) {
          recordTreasuryTransaction(db, {
            accountId: 'card_bank',
            direction: 'in',
            category: 'electronic_settlement',
            amount: remainingCard,
            referenceId: activeShift.shiftNumber,
            title: `تسوية ماكينة الفيزا للوردية #${activeShift.shiftNumber}`,
            recordedBy: recorder,
          });
        }
        activeShift.treasuryTransferred = true;
        postShiftCloseJournal(db, activeShift, netCashToSafe, variance, recorder);
      }

      appendAuditLog(db, {
        action: 'pos_shift_close',
        actorUsername: actor.username || activeShift.cashierId || 'cashier',
        actorDisplayName: actor.displayName || activeShift.cashierName,
        actorRole: actor.role || 'cashier',
        targetType: 'pos_shift',
        targetId: activeShift.id,
        summary: `تقفيل وردية #${activeShift.shiftNumber} — المتوقع: ${expectedCash} ج.م | الفعلي بالدرج: ${actualCash} ج.م | مورّد للخزينة: ${netCashToSafe} ج.م${
          floatCarriedForward > 0 ? ` | فكّة مرحّلة: ${floatCarriedForward} ج.م` : ''
        } | الفارق: ${variance} ج.م`,
        afterValue: {
          shiftNumber: activeShift.shiftNumber,
          expectedCash,
          actualCash,
          floatCarriedForward,
          netCashToSafe,
          variance,
          cupsOpeningCount: cupsOpening,
          cupsSoldCount: cupsSold,
          cupsExpectedRemaining: cupsExpected,
          cupsActualRemaining: activeShift.cupsActualRemaining,
          cupsDifference: activeShift.cupsDifference,
        },
        ipAddress: actor.clientIp,
      });

      const openShifts = db.posShifts.filter((s) => s.status === 'open');
      return {
        settingsSnapshot: db.settings,
        closedShiftSnapshot: activeShift,
        payload: {
          success: true,
          closedShift: canSeeProfits ? activeShift : sanitizeShiftForCashier(activeShift, false),
          openShifts: openShifts.map((s) => maskShift(s)!),
        },
      };
    }
  );

  sendStoreTelegramAlert(txOut.settingsSnapshot, 'z_report', txOut.closedShiftSnapshot).catch(
    (e: any) => console.error('Telegram Z-Report error:', e)
  );

  return { status: 200, payload: txOut.payload };
}
