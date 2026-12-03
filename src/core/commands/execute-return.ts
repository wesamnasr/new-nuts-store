/**
 * Unified Command #2: `executeReturn` (`src/core/commands/execute-return.ts`)
 *
 * Single authoritative entry point for ALL sales returns, order status transitions,
 * full order edits, and order cancellations/deletions:
 *  - `pos_return`: Partial or full POS invoice return (restock vs damaged spoilage + VIP clawback + GL)
 *  - `order_status_transition`: Unified status transition for `/api/orders` & `/api/pos` (`update_order_status`)
 *  - `order_full_edit`: Accounting-safe full sales invoice edit (`PATCH /api/orders`)
 *  - `order_delete`: Admin order deletion (`DELETE /api/orders`)
 */

import { CommandActor, executeAtomicCommand } from './pipeline';
import {
  runOrderDeleteInTx,
  runOrderFullEditInTx,
  runOrderStatusTransitionInTx,
} from './order-lifecycle.helper';
import { runPosReturnInTx } from './return-pos.helper';

export type ReturnCommand =
  | {
      mode: 'pos_return';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'order_status_transition';
      actor: CommandActor;
      body: Record<string, any>;
      sourceChannel: 'admin_orders' | 'pos_queue';
    }
  | {
      mode: 'order_full_edit';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'order_delete';
      actor: CommandActor;
      orderId: string;
    };

export async function executeReturn(command: ReturnCommand): Promise<any> {
  if (command.mode === 'order_status_transition') {
    const out = await executeAtomicCommand({}, (db) =>
      runOrderStatusTransitionInTx(db, command.actor, command.body, command.sourceChannel)
    );
    return {
      status: 200,
      payload:
        command.sourceChannel === 'pos_queue'
          ? { success: true, order: out.order }
          : { order: out.order },
    };
  }

  if (command.mode === 'order_full_edit') {
    const out = await executeAtomicCommand({}, (db) =>
      runOrderFullEditInTx(db, command.actor, command.body)
    );
    return { status: 200, payload: { success: true, order: out.order, message: out.message } };
  }

  if (command.mode === 'order_delete') {
    const out = await executeAtomicCommand({}, (db) =>
      runOrderDeleteInTx(db, command.actor, command.orderId)
    );
    return { status: 200, payload: { success: true, orders: out.orders } };
  }

  return await executeAtomicCommand({}, (db) =>
    runPosReturnInTx(db, command.actor, command.body)
  );
}
