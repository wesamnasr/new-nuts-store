/**
 * Unified Command #5: `executeTreasury` (`src/core/commands/execute-treasury.ts`)
 *
 * Single authoritative entry point for ALL Treasury, Expense, Customer Credit,
 * Rider COD Custody, VIP Wallet, and Manual Accounting Journal mutations.
 */

import { sanitizeOrderForCashier } from '@/services/pos/shift-helpers.service';
import { CommandActor, CommandError, executeAtomicCommand } from './pipeline';
import {
  runAccountingJournalMutationInTx,
  runTreasuryDeleteGuardInTx,
  runTreasuryPatchInTx,
  runTreasuryPostInTx,
} from './treasury-vouchers.helper';
import { runPosExpenseOpInTx } from './treasury-expenses.helper';
import {
  runCustomerCreditCollectInTx,
  runCustomerCreditPolicyInTx,
} from './treasury-credit.helper';
import {
  runRiderOrderUpdateInTx,
  runSettleRiderCodInTx,
} from './treasury-rider.helper';
import { runVipWalletOpInTx } from './treasury-vip.helper';

export type TreasuryCommand =
  | {
      mode: 'treasury_post';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'treasury_patch';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'treasury_delete_guard';
      actor: CommandActor;
      txId: string;
    }
  | {
      mode: 'pos_expense';
      actor: CommandActor;
      subAction: 'add_expense' | 'edit_expense' | 'delete_expense';
      body: Record<string, any>;
    }
  | {
      mode: 'customer_credit_collect';
      actor: CommandActor;
      body: Record<string, any>;
      sourceChannel: 'admin_credit' | 'pos_counter';
    }
  | {
      mode: 'customer_credit_policy';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'assign_rider';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'settle_rider_cod';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'rider_order_update';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'vip_wallet_op';
      actor: CommandActor | null;
      body: Record<string, any>;
      clientIp: string;
    }
  | {
      mode: 'accounting_journal';
      actor: CommandActor;
      body: Record<string, any>;
    };

export async function executeTreasury(command: TreasuryCommand): Promise<any> {
  if (command.mode === 'treasury_post') {
    const clientKey =
      typeof command.body?.clientIdempotencyKey === 'string'
        ? command.body.clientIdempotencyKey.trim()
        : '';
    return await executeAtomicCommand(
      clientKey
        ? {
            idempotency: {
              key: clientKey,
              scope: 'treasury_post',
              resolveDuplicate: (db, prior) => {
                const existing = (db.treasuryTransactions || []).find(
                  (t) => t.id === prior.referenceId || t.txNumber === prior.referenceNumber
                );
                if (!existing) return undefined;
                return {
                  status: 200,
                  payload: {
                    success: true,
                    duplicate: true,
                    transaction: existing,
                    message: 'تم تنفيذ الحركة مسبقاً (مزامنة متطابقة)',
                  },
                };
              },
              extractRegistration: (res: { payload?: Record<string, any> }) => {
                const tx =
                  res?.payload?.transaction ||
                  res?.payload?.reversalTransaction ||
                  res?.payload?.outTx;
                return tx?.id
                  ? { referenceId: String(tx.id), referenceNumber: tx.txNumber }
                  : undefined;
              },
            },
          }
        : {},
      (db) => runTreasuryPostInTx(db, command.actor, command.body)
    );
  }
  if (command.mode === 'treasury_patch') {
    return await executeAtomicCommand({}, (db) =>
      runTreasuryPatchInTx(db, command.actor, command.body)
    );
  }
  if (command.mode === 'treasury_delete_guard') {
    return await executeAtomicCommand({}, (db) =>
      runTreasuryDeleteGuardInTx(db, command.txId)
    );
  }
  if (command.mode === 'pos_expense') {
    const clientKey =
      command.subAction === 'add_expense' &&
      typeof command.body?.clientIdempotencyKey === 'string'
        ? command.body.clientIdempotencyKey.trim()
        : '';
    return await executeAtomicCommand(
      clientKey
        ? {
            idempotency: {
              key: clientKey,
              scope: 'pos_expense_add',
              resolveDuplicate: (db, prior) => {
                const existing = (db.posExpenses || []).find((e) => e.id === prior.referenceId);
                if (!existing) return undefined;
                return {
                  status: 200,
                  payload: {
                    success: true,
                    duplicate: true,
                    expense: existing,
                    activeShift: null,
                  },
                };
              },
              extractRegistration: (res: { payload?: Record<string, any> }) =>
                res?.payload?.expense?.id
                  ? { referenceId: String(res.payload.expense.id) }
                  : undefined,
            },
          }
        : {},
      (db) => runPosExpenseOpInTx(db, command.actor, command.subAction, command.body)
    );
  }
  if (command.mode === 'customer_credit_collect') {
    return await executeAtomicCommand({}, (db) =>
      runCustomerCreditCollectInTx(db, command.actor, command.body, command.sourceChannel)
    );
  }
  if (command.mode === 'customer_credit_policy') {
    return await executeAtomicCommand({}, (db) =>
      runCustomerCreditPolicyInTx(db, command.actor, command.body)
    );
  }
  if (command.mode === 'assign_rider') {
    return await executeAtomicCommand({}, (db) => {
      const orderId = command.body.orderId;
      const order = db.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
      if (!order) throw new CommandError('الطلب غير موجود', 404);
      order.riderId = command.body.riderId || undefined;
      order.riderName = command.body.riderName || undefined;
      const canSee = command.actor.role === 'super_admin' || command.actor.role === 'admin';
      return {
        status: 200,
        payload: {
          success: true,
          order: canSee ? order : sanitizeOrderForCashier(order),
        },
      };
    });
  }
  if (command.mode === 'settle_rider_cod') {
    return await executeAtomicCommand({}, (db) =>
      runSettleRiderCodInTx(db, command.actor, command.body)
    );
  }
  if (command.mode === 'rider_order_update') {
    return await executeAtomicCommand({}, (db) =>
      runRiderOrderUpdateInTx(db, command.actor, command.body)
    );
  }
  if (command.mode === 'vip_wallet_op') {
    return await executeAtomicCommand({}, (db) =>
      runVipWalletOpInTx(db, command.actor, command.body, command.clientIp)
    );
  }
  return await executeAtomicCommand({}, (db) =>
    runAccountingJournalMutationInTx(db, command.actor, command.body)
  );
}
