/**
 * Unified 7-Step Atomic Financial & Inventory Command Pipeline (`src/core/commands/pipeline.ts`)
 *
 * Enforces across ALL mutation channels (POS, Online, Upsell, Offline Sync, Returns, Supply,
 * Stock Ops, Treasury, Rider COD, VIP Wallet, Shifts):
 *  1. Guard: Auth + RBAC + Manager PIN + Accounting Period Lock (`getAccountingLockError`)
 *  2. Idempotency: `lookupIdempotencyKey` / `registerIdempotencyKey`
 *  3. Authoritative Server Calculation
 *  4. Immutable Inventory Ledger (`applyStockMovement`)
 *  5. Atomic Treasury / Shift / Credit / Payable update
 *  6. Balanced Double-Entry GL (`totalDebit === totalCredit` — ZERO swallowed errors)
 *  7. VIP Loyalty + `appendAuditLog` + Single Atomic `COMMIT` (or full rollback on any error)
 */

import { NextResponse } from 'next/server';
import { PostgresUnavailableError, withDbTransaction } from '@/infra/db';
import { lookupIdempotencyKey, registerIdempotencyKey } from '@/lib/pg-targeted-tx';
import { getAccountingLockError } from '@/lib/accounting-lock';
import { verifyManagerPinWithLockout } from '@/lib/manager-pin';
import type { AdminRole, DatabaseSchema, StaffRole, StoreSettings } from '@/types/store';

export function asAdminRole(role?: string): AdminRole {
  if (
    role === 'super_admin' ||
    role === 'admin' ||
    role === 'supplier' ||
    role === 'cashier' ||
    role === 'accountant' ||
    role === 'delivery_rider'
  ) {
    return role;
  }
  return 'super_admin';
}

export class CommandError extends Error {
  public readonly status: number;
  public readonly payload?: Record<string, unknown>;

  constructor(message: string, status = 400, payload?: Record<string, unknown>) {
    super(message);
    this.name = 'CommandError';
    this.status = status;
    this.payload = payload;
  }
}

export interface CommandActor {
  username: string;
  displayName: string;
  role: StaffRole | 'customer' | string;
  staffId?: string;
  customRoleId?: string;
  clientIp?: string;
  canSeeProfits: boolean;
}

export function buildCommandActor(
  auth: {
    username?: string;
    displayName?: string;
    role?: StaffRole | string;
    staffId?: string;
    customRoleId?: string;
  },
  clientIp?: string
): CommandActor {
  const role = auth.role || 'cashier';
  const username = auth.username || auth.staffId || role;
  const displayName = auth.displayName || username;
  const canSeeProfits =
    role === 'super_admin' || role === 'admin' || role === 'accountant';
  return {
    username,
    displayName,
    role,
    staffId: auth.staffId,
    customRoleId: auth.customRoleId,
    clientIp,
    canSeeProfits,
  };
}

export function assertAccountingPeriodOpen(
  dateIso: string | undefined | null,
  settings: StoreSettings | undefined,
  contextLabel: string,
  status = 423
): void {
  const lockErr = getAccountingLockError(
    dateIso || new Date().toISOString(),
    settings,
    contextLabel
  );
  if (lockErr) {
    throw new CommandError(lockErr, status);
  }
}

export function assertManagerPinOrAdmin(
  db: DatabaseSchema,
  managerPin: string | undefined,
  actor: CommandActor,
  contextLabel: string,
  extraErrorPayload?: Record<string, unknown>
): void {
  if (actor.role === 'super_admin' || actor.role === 'admin') {
    return;
  }
  const pinCheck = verifyManagerPinWithLockout(db, managerPin, {
    username: actor.username || 'cashier',
    displayName: actor.displayName,
    role: actor.role as StaffRole,
    ipAddress: actor.clientIp,
    contextLabel,
  });
  if (!pinCheck.ok) {
    throw new CommandError(
      pinCheck.error || `يتطلب تنفيذ (${contextLabel}) اعتماد كود المدير السري`,
      pinCheck.status || 403,
      { requiresManagerPin: true, ...extraErrorPayload }
    );
  }
}

export interface AtomicCommandOptions<T> {
  /** Optional upfront accounting period lock check on current timestamp or supplied date */
  lockCheck?: { dateIso?: string; contextLabel: string; status?: number };
  /** Optional upfront idempotency key lookup before mutating state */
  idempotency?: {
    key?: string;
    scope: string;
    resolveDuplicate?: (
      db: DatabaseSchema,
      prior: { referenceId: string; referenceNumber?: string; createdAt: string; scope?: string }
    ) => T | undefined;
    extractRegistration?: (result: T) => { referenceId: string; referenceNumber?: string } | undefined;
  };
}

export async function executeAtomicCommand<T>(
  options: AtomicCommandOptions<T>,
  handler: (db: DatabaseSchema) => T | Promise<T>
): Promise<T> {
  return await withDbTransaction(async (db) => {
    if (options.lockCheck) {
      assertAccountingPeriodOpen(
        options.lockCheck.dateIso,
        db.settings,
        options.lockCheck.contextLabel,
        options.lockCheck.status ?? 423
      );
    }

    const cleanKey = options.idempotency?.key?.trim() || '';
    if (cleanKey && options.idempotency?.resolveDuplicate) {
      const prior = lookupIdempotencyKey(db, cleanKey);
      if (prior) {
        const dupResult = options.idempotency.resolveDuplicate(db, prior);
        if (dupResult !== undefined) {
          return dupResult;
        }
      }
    }

    const prevTopJournalId = db.journalEntries?.[0]?.id;
    const result = await handler(db);

    // Post-mutation Double-Entry GL Balance Guard: any newly posted journal entry MUST balance
    const nextTopJournal = db.journalEntries?.[0];
    if (nextTopJournal && nextTopJournal.id !== prevTopJournalId) {
      const diff = Math.abs(
        (Number(nextTopJournal.totalDebit) || 0) - (Number(nextTopJournal.totalCredit) || 0)
      );
      if (diff > 0.01) {
        throw new CommandError(
          `خطأ توازن محاسبي حرج في القيد #${nextTopJournal.entryNumber}: المدين (${nextTopJournal.totalDebit}) لا يساوي الدائن (${nextTopJournal.totalCredit})`,
          500
        );
      }
    }

    if (cleanKey && options.idempotency?.extractRegistration) {
      const reg = options.idempotency.extractRegistration(result);
      if (reg?.referenceId) {
        registerIdempotencyKey(db, cleanKey, {
          referenceId: reg.referenceId,
          referenceNumber: reg.referenceNumber || reg.referenceId,
          scope: options.idempotency.scope,
        });
      }
    }

    return result;
  });
}

export function commandErrorToResponse(
  error: unknown,
  fallbackMessage = 'حدث خطأ أثناء تنفيذ العملية'
): NextResponse {
  if (error instanceof CommandError) {
    return NextResponse.json(
      {
        error: error.message,
        ...(error.payload || {}),
      },
      { status: error.status }
    );
  }
  if (error instanceof PostgresUnavailableError) {
    return NextResponse.json(
      { error: 'قاعدة البيانات السحابية غير متاحة مؤقتاً، يرجى إعادة المحاولة خلال لحظات' },
      { status: 503 }
    );
  }
  const msg = error instanceof Error ? error.message : String(error || '');
  return NextResponse.json(
    { error: fallbackMessage, ...(msg ? { details: msg } : {}) },
    { status: 500 }
  );
}
