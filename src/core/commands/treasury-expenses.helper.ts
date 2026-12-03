/**
 * POS Petty Cash & Operating Expenses Helper (`src/core/commands/treasury-expenses.helper.ts`)
 * Invoked exclusively by `executeTreasury`.
 */

import type { DatabaseSchema, PosExpense, PosShift } from '@/types/store';
import { recordTreasuryTransaction } from '@/lib/treasury';
import {
  postPosExpenseJournal,
  reverseJournalEntriesForReference,
} from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import {
  computeExpectedDrawerCash,
  resolveActiveShift,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
  assertManagerPinOrAdmin,
} from './pipeline';

export function runPosExpenseOpInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  subAction: 'add_expense' | 'edit_expense' | 'delete_expense',
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
  const maskShift = (s: PosShift | null) =>
    canSeeProfits ? s : sanitizeShiftForCashier(s, isBlindCloseEnabled);

  if (subAction === 'add_expense') {
    const nowIso = new Date().toISOString();
    assertAccountingPeriodOpen(nowIso, db.settings, 'تسجيل مصروف تشغيلي');
    const title = (body.title || body.description || '').trim();
    const amount = Math.max(0, Math.round((Number(body.amount) || 0) * 100) / 100);
    if (!title || amount <= 0) {
      throw new CommandError('يرجى إدخال بيان المصروف والمبلغ بشكل صحيح', 400);
    }

    const activeShift = resolveActiveShift(
      db.posShifts || [],
      body.registerId,
      body.shiftId,
      actor.username || actor.staffId
    );
    if (!activeShift && !canSeeProfits && db.settings?.posWorkMode === 'shift') {
      throw new CommandError('يجب فتح وردية كاشير أولاً لتسجيل مصروف نثري من الدرج', 400);
    }

    const pinThreshold = Number(db.settings?.maxCashierExpenseWithoutPin ?? 100);
    if (!canSeeProfits && amount > pinThreshold) {
      assertManagerPinOrAdmin(
        db,
        body.managerPin,
        actor,
        `مصروف درج بمبلغ ${amount} ج.م (${title})`
      );
    }

    const newExpense: PosExpense = {
      id: `exp-${Date.now()}`,
      shiftId: activeShift?.id,
      registerId: activeShift?.registerId || body.registerId || 'reg-1',
      title,
      amount,
      category: body.category || 'other',
      createdBy: actor.displayName || actor.username || 'كاشير نقطة البيع',
      notes: body.notes?.trim() || undefined,
      createdAt: nowIso,
    };

    if (!Array.isArray(db.posExpenses)) db.posExpenses = [];
    db.posExpenses.unshift(newExpense);
    postPosExpenseJournal(db, newExpense, Boolean(activeShift), newExpense.createdBy || 'cashier');

    if (activeShift) {
      activeShift.expenses = Math.round(((activeShift.expenses || 0) + amount) * 100) / 100;
      activeShift.expensesTotal =
        Math.round(((activeShift.expensesTotal || 0) + amount) * 100) / 100;
      activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
      activeShift.expectedCashInDrawer = activeShift.expectedCash;
    } else {
      recordTreasuryTransaction(db, {
        accountId: 'main_safe',
        direction: 'out',
        category: 'pos_expense_safe',
        amount,
        referenceId: newExpense.id,
        title: `مصروف تشغيلي من الخزينة: ${title}`,
        notes: newExpense.notes,
        recordedBy: newExpense.createdBy || 'cashier',
      });
    }

    appendAuditLog(db, {
      action: 'expense_edit',
      actorUsername: actor.username || 'cashier',
      actorDisplayName: newExpense.createdBy,
      actorRole: actor.role || 'cashier',
      targetType: 'expense',
      targetId: newExpense.id,
      summary: `تسجيل مصروف درج "${title}" بمبلغ ${amount} ج.م${
        activeShift ? ` (وردية ${activeShift.shiftNumber})` : ''
      }`,
      afterValue: newExpense,
      ipAddress: actor.clientIp,
    });

    return {
      status: 200,
      payload: {
        success: true,
        expense: newExpense,
        activeShift: maskShift(activeShift || null),
      },
    };
  }

  if (!canSeeProfits) {
    throw new CommandError(
      `عزل الأدوار: ${subAction === 'edit_expense' ? 'تعديل' : 'حذف'} المصروفات متاح لمدير النظام فقط (403)`,
      403
    );
  }

  const expenseId = body.expenseId || body.id;
  if (!expenseId) throw new CommandError('معرف المصروف مطلوب', 400);

  if (subAction === 'edit_expense') {
    const expense = (db.posExpenses || []).find((e) => e.id === expenseId);
    if (!expense) throw new CommandError('المصروف المطلوب غير موجود', 404);
    assertAccountingPeriodOpen(expense.createdAt, db.settings, `المصروف "${expense.title}"`, 423);

    const oldAmount = Number(expense.amount) || 0;
    const oldTitle = expense.title;
    const nextTitle =
      typeof body.title === 'string' && body.title.trim() ? body.title.trim() : expense.title;
    const nextAmount =
      body.amount !== undefined
        ? Math.round((Number(body.amount) || 0) * 100) / 100
        : oldAmount;
    if (nextAmount <= 0) throw new CommandError('قيمة المصروف يجب أن تكون أكبر من صفر', 400);

    expense.title = nextTitle;
    expense.amount = nextAmount;
    if (typeof body.category === 'string' && body.category.trim()) {
      expense.category = body.category.trim();
    }
    if (typeof body.notes === 'string') expense.notes = body.notes.trim() || undefined;
    if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
      const nextIso = new Date(body.createdAt).toISOString();
      assertAccountingPeriodOpen(nextIso, db.settings, 'تاريخ المصروف الجديد', 423);
      expense.createdAt = nextIso;
    }

    const delta = Math.round((nextAmount - oldAmount) * 100) / 100;
    const expEditor = actor.displayName || actor.username || 'super_admin';
    if (expense.shiftId && delta !== 0 && Array.isArray(db.posShifts)) {
      const linkedShift = db.posShifts.find((s) => s.id === expense.shiftId);
      if (linkedShift) {
        linkedShift.expenses = Math.max(
          0,
          Math.round(((linkedShift.expenses || 0) + delta) * 100) / 100
        );
        linkedShift.expensesTotal = Math.max(
          0,
          Math.round(((linkedShift.expensesTotal || 0) + delta) * 100) / 100
        );
        linkedShift.expectedCash = computeExpectedDrawerCash(linkedShift);
        linkedShift.expectedCashInDrawer = linkedShift.expectedCash;
      }
    } else if (!expense.shiftId && Math.abs(delta) >= 0.01) {
      recordTreasuryTransaction(db, {
        accountId: 'main_safe',
        direction: delta > 0 ? 'out' : 'in',
        category: 'pos_expense_safe',
        amount: Math.abs(delta),
        referenceId: expense.id,
        title: `تسوية تعديل مصروف "${expense.title}" (${oldAmount} ← ${nextAmount} ج.م)`,
        recordedBy: expEditor,
      });
    }
    if (Math.abs(delta) >= 0.01) {
      reverseJournalEntriesForReference(
        db,
        ['pos_expense'],
        expense.id,
        `تعديل مصروف "${oldTitle}"`,
        expEditor
      );
      postPosExpenseJournal(db, expense, Boolean(expense.shiftId), expEditor);
    }
    appendAuditLog(db, {
      actorUsername: expEditor,
      actorRole: actor.role || 'super_admin',
      action: 'expense_edit',
      targetType: 'expense',
      targetId: expense.id,
      summary: `تعديل مصروف تشغيلي "${oldTitle}": ${oldAmount} ← ${nextAmount} ج.م`,
      beforeValue: { title: oldTitle, amount: oldAmount },
      afterValue: { title: expense.title, amount: expense.amount },
    });
    return {
      status: 200,
      payload: {
        success: true,
        expense,
        message: 'تم تعديل المصروف وتحديث التقارير بنجاح',
      },
    };
  }

  // `delete_expense`
  if (!Array.isArray(db.posExpenses)) db.posExpenses = [];
  const idx = db.posExpenses.findIndex((e) => e.id === expenseId);
  if (idx === -1) throw new CommandError('المصروف غير موجود', 404);
  assertAccountingPeriodOpen(
    db.posExpenses[idx].createdAt,
    db.settings,
    `حذف المصروف "${db.posExpenses[idx].title}"`,
    423
  );
  const [removed] = db.posExpenses.splice(idx, 1);
  const expDeleter = actor.displayName || actor.username || 'super_admin';
  if (removed.shiftId && Array.isArray(db.posShifts)) {
    const linkedShift = db.posShifts.find((s) => s.id === removed.shiftId);
    if (linkedShift) {
      linkedShift.expenses = Math.max(
        0,
        Math.round(((linkedShift.expenses || 0) - removed.amount) * 100) / 100
      );
      linkedShift.expensesTotal = Math.max(
        0,
        Math.round(((linkedShift.expensesTotal || 0) - removed.amount) * 100) / 100
      );
      linkedShift.expectedCash = computeExpectedDrawerCash(linkedShift);
      linkedShift.expectedCashInDrawer = linkedShift.expectedCash;
    }
  } else if (!removed.shiftId && removed.amount > 0) {
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'in',
      category: 'pos_expense_safe',
      amount: removed.amount,
      referenceId: removed.id,
      title: `استرداد خزينة لحذف المصروف "${removed.title}"`,
      recordedBy: expDeleter,
    });
  }
  reverseJournalEntriesForReference(
    db,
    ['pos_expense'],
    removed.id,
    `حذف مصروف "${removed.title}"`,
    expDeleter
  );
  appendAuditLog(db, {
    actorUsername: expDeleter,
    actorRole: actor.role || 'super_admin',
    action: 'expense_edit',
    targetType: 'expense',
    targetId: removed.id,
    summary: `حذف مصروف تشغيلي "${removed.title}" بقيمة ${removed.amount} ج.م`,
  });
  return {
    status: 200,
    payload: { success: true, message: 'تم حذف المصروف وتحديث صافي الربح بنجاح' },
  };
}
