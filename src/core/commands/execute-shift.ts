/**
 * Unified Command #6: `executeShift` (`src/core/commands/execute-shift.ts`)
 *
 * Single authoritative entry point for ALL POS Shift Lifecycle (Open, Close, 1-Step Atomic Handover),
 * Drawer Cash Movements, Payment Reclassification, and POS Security/Audit actions.
 */

import { sendStoreTelegramAlert } from '@/lib/telegram';
import { createLocalSqliteVaultBackup } from '@/infra/db/sqlite-vault-backup';
import {
  CommandActor,
  executeAtomicCommand,
} from './pipeline';
import {
  runCashMovementInTx,
  runCorrectPaymentMethodInTx,
  runPosSecurityAuditActionInTx,
} from './shift-drawer.helper';
import { runOpenShiftInTx } from './shift-open.helper';
import { runCloseShiftInTx } from './shift-close.helper';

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
      mode: 'handover_shift';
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

  if (command.mode === 'handover_shift') {
    const { actor, body } = command;
    const txOut = await executeAtomicCommand(
      { lockCheck: { contextLabel: 'تسليم واستلام الوردية وتوريد الخزينة' } },
      (db) => {
        const closeOut = runCloseShiftInTx(db, actor, body);
        const requestedNextOpening =
          body.nextOpeningCash !== undefined &&
          body.nextOpeningCash !== null &&
          String(body.nextOpeningCash).trim() !== ''
            ? Number(body.nextOpeningCash)
            : closeOut.carriedForwardCash;

        const openOut = runOpenShiftInTx(db, actor, {
          registerId: body.registerId || closeOut.registerId,
          registerName: body.registerName || closeOut.registerName,
          shiftPeriod: body.nextShiftPeriod || body.shiftPeriod,
          openingCash: requestedNextOpening,
          notes: body.nextNotes,
          managerPin: body.managerPin,
          offlinePinDigest: body.offlinePinDigest,
          floatDifferenceReason: body.floatDifferenceReason,
          employeeUsername: body.employeeUsername,
          employeePassword: body.employeePassword,
        });

        return {
          settingsSnapshot: closeOut.settingsSnapshot,
          closedShiftSnapshot: closeOut.closedShiftSnapshot,
          payload: {
            success: true,
            closedShift: closeOut.payload.closedShift,
            activeShift: openOut.activeShift,
            openShifts: openOut.openShifts,
          },
        };
      }
    );

    try {
      createLocalSqliteVaultBackup('shift_close');
    } catch (e) {
      console.warn('Shift handover local vault backup skipped:', e);
    }

    sendStoreTelegramAlert(txOut.settingsSnapshot, 'z_report', txOut.closedShiftSnapshot).catch(
      (e: any) => console.error('Telegram Z-Report error:', e)
    );

    return { status: 200, payload: txOut.payload };
  }

  // `close_shift`
  const { actor, body } = command;
  const txOut = await executeAtomicCommand(
    { lockCheck: { contextLabel: 'تقفيل وردية الكاشير وتوريد الخزينة' } },
    (db) => runCloseShiftInTx(db, actor, body)
  );

  try {
    createLocalSqliteVaultBackup('shift_close');
  } catch (e) {
    console.warn('Shift close local vault backup skipped:', e);
  }

  sendStoreTelegramAlert(txOut.settingsSnapshot, 'z_report', txOut.closedShiftSnapshot).catch(
    (e: any) => console.error('Telegram Z-Report error:', e)
  );

  return { status: 200, payload: txOut.payload };
}
