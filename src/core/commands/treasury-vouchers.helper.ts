/**
 * Treasury Vouchers, Transfers, Reversals, Period Lock & Manual Journal Helper
 * (`src/core/commands/treasury-vouchers.helper.ts`)
 * Invoked exclusively by `executeTreasury`.
 */

import type {
  DatabaseSchema,
  TreasuryAccountId,
  TreasuryTransaction,
} from '@/types/store';
import {
  calculateTreasuryBalances,
  recordTreasuryTransaction,
  TREASURY_ACCOUNT_META,
} from '@/lib/treasury';
import { extractDateSlug } from '@/lib/accounting-lock';
import {
  postJournalEntry,
  postTreasuryTransferJournal,
  postTreasuryVoucherJournal,
  reverseJournalEntriesForReference,
} from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
} from './pipeline';

const VALID_ACCOUNTS: TreasuryAccountId[] = [
  'main_safe',
  'instapay_bank',
  'vodafone_wallet',
  'card_bank',
];

export function runTreasuryPostInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const actorName = actor.displayName || actor.username || 'super_admin';

  if (body.action === 'set_accounting_lock_date') {
    const rawDate = body.accountingLockDate;
    if (rawDate === null || rawDate === '' || rawDate === undefined) {
      const prevDate = db.settings.accountingLockDate || null;
      delete db.settings.accountingLockDate;
      appendAuditLog(db, {
        actorUsername: actorName,
        actorRole: actor.role || 'super_admin',
        action: 'accounting_lock_update',
        targetType: 'settings',
        targetId: 'accountingLockDate',
        summary: `فك قفل الفترة المحاسبية (كان مقفولاً حتى ${prevDate || 'غير محدد'})`,
        beforeValue: { accountingLockDate: prevDate },
        afterValue: { accountingLockDate: null },
      });
      return {
        status: 200,
        payload: {
          success: true,
          accountingLockDate: null,
          message: 'تم فك قفل الفترة المحاسبية بنجاح',
        },
      };
    }
    const normalizedSlug = extractDateSlug(String(rawDate));
    if (!normalizedSlug) {
      throw new CommandError('صيغة تاريخ قفل الفترة غير صالحة (المطلوب YYYY-MM-DD)', 400);
    }
    const prevDate = db.settings.accountingLockDate || null;
    db.settings.accountingLockDate = normalizedSlug;
    appendAuditLog(db, {
      actorUsername: actorName,
      actorRole: actor.role || 'super_admin',
      action: 'accounting_lock_update',
      targetType: 'settings',
      targetId: 'accountingLockDate',
      summary: `قفل الفترة المحاسبية حتى تاريخ ${normalizedSlug} (منع التعديل أو الحذف بأثر رجعي)`,
      beforeValue: { accountingLockDate: prevDate },
      afterValue: { accountingLockDate: normalizedSlug },
    });
    return {
      status: 200,
      payload: {
        success: true,
        accountingLockDate: normalizedSlug,
        message: `تم قفل الفترة المحاسبية حتى تاريخ ${normalizedSlug} بنجاح`,
      },
    };
  }

  if (body.action === 'reverse_transaction') {
    assertAccountingPeriodOpen(new Date().toISOString(), db.settings, 'إنشاء قيد عكسي بالخزينة');
    const targetId = String(body.txId || body.id || '').trim();
    const reason = String(body.reason || 'تصحيح قيد محاسبي').trim().slice(0, 200);
    if (!targetId) throw new CommandError('معرف الحركة المالية المطلوب عكسها مفقود', 400);

    const origTx = (db.treasuryTransactions || []).find(
      (t) => t.id === targetId || t.txNumber === targetId
    );
    if (!origTx) throw new CommandError('الحركة المالية غير موجودة', 404);
    if (origTx.reversed) {
      throw new CommandError('تم عكس هذه الحركة المالية بقيد عكسي سابق بالفعل', 400);
    }
    if (origTx.reversalOfTxId) {
      throw new CommandError(
        'لا يمكن عكس قيد عكسي — يرجى إنشاء سند جديد بتاريخ اليوم بدلاً من ذلك',
        400
      );
    }

    const revTx = recordTreasuryTransaction(db, {
      accountId: origTx.accountId,
      direction: origTx.direction === 'in' ? 'out' : 'in',
      category: origTx.category,
      amount: origTx.amount,
      referenceId: origTx.txNumber,
      title: `قيد عكسي لتصحيح #${origTx.txNumber}: ${origTx.title}`,
      notes: `سبب العكس: ${reason}`,
      recordedBy: actorName,
    });
    if (revTx) revTx.reversalOfTxId = origTx.id;
    origTx.reversed = true;
    origTx.reversedAt = new Date().toISOString();
    origTx.reversedBy = actorName;
    origTx.reversalTxId = revTx?.id;

    const reversedEntries = reverseJournalEntriesForReference(
      db,
      ['treasury_tx'],
      origTx.txNumber,
      reason,
      actorName
    );
    if (reversedEntries.length === 0 && revTx) {
      postTreasuryVoucherJournal(db, revTx, actorName);
    }

    appendAuditLog(db, {
      actorUsername: actorName,
      actorRole: actor.role || 'super_admin',
      action: 'treasury_reversal',
      targetType: 'treasury',
      targetId: origTx.txNumber,
      summary: `إنشاء قيد عكسي #${revTx?.txNumber} لعكس الحركة #${origTx.txNumber} (${origTx.amount} ج.م) — السبب: ${reason}`,
      beforeValue: {
        id: origTx.id,
        txNumber: origTx.txNumber,
        amount: origTx.amount,
        direction: origTx.direction,
      },
      afterValue: { reversalTxNumber: revTx?.txNumber, reason },
    });

    const { accounts, totalLiquidity } = calculateTreasuryBalances(db.treasuryTransactions);
    return {
      status: 200,
      payload: {
        success: true,
        originalTransaction: origTx,
        reversalTransaction: revTx,
        accounts,
        totalLiquidity,
        message: `تم إصدار القيد العكسي #${revTx?.txNumber} وتحديث أرصدة الخزينة مع الحفاظ على السجل المحاسبي كاملاً`,
      },
    };
  }

  if (body.action === 'transfer') {
    assertAccountingPeriodOpen(new Date().toISOString(), db.settings, 'التحويل المالي بالخزينة');
    const fromAccountId = body.fromAccountId as TreasuryAccountId;
    const toAccountId = body.toAccountId as TreasuryAccountId;
    const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
    const notes = (body.notes || '').trim();

    if (
      !VALID_ACCOUNTS.includes(fromAccountId) ||
      !VALID_ACCOUNTS.includes(toAccountId) ||
      fromAccountId === toAccountId
    ) {
      throw new CommandError('يرجى اختيار حسابين مختلفين وصحيحين للتحويل بينهما', 400);
    }
    if (amount <= 0) throw new CommandError('قيمة التحويل يجب أن تكون أكبر من صفر', 400);

    const outTx = recordTreasuryTransaction(db, {
      accountId: fromAccountId,
      direction: 'out',
      category: 'transfer',
      amount,
      title: `تحويل صادر إلى ${TREASURY_ACCOUNT_META[toAccountId].label}`,
      notes: notes || undefined,
      recordedBy: actorName,
    });
    const inTx = recordTreasuryTransaction(db, {
      accountId: toAccountId,
      direction: 'in',
      category: 'transfer',
      amount,
      referenceId: outTx?.txNumber,
      title: `تحويل وارد من ${TREASURY_ACCOUNT_META[fromAccountId].label}`,
      notes: notes || undefined,
      recordedBy: actorName,
    });

    postTreasuryTransferJournal(
      db,
      fromAccountId,
      toAccountId,
      amount,
      outTx?.txNumber || `TRF-${Date.now()}`,
      notes || undefined,
      actorName
    );

    appendAuditLog(db, {
      actorUsername: actorName,
      actorRole: actor.role || 'super_admin',
      action: 'treasury_tx',
      targetType: 'treasury',
      targetId: outTx?.txNumber,
      summary: `تحويل مالي بقيمة ${amount} ج.م من "${TREASURY_ACCOUNT_META[fromAccountId].label}" إلى "${TREASURY_ACCOUNT_META[toAccountId].label}"`,
    });

    const { accounts, totalLiquidity } = calculateTreasuryBalances(db.treasuryTransactions);
    return { status: 200, payload: { success: true, outTx, inTx, accounts, totalLiquidity } };
  }

  assertAccountingPeriodOpen(new Date().toISOString(), db.settings, 'سند الخزينة');
  const accountId = (body.accountId || 'main_safe') as TreasuryAccountId;
  const direction: 'in' | 'out' = body.direction === 'out' ? 'out' : 'in';
  const category = (body.category ||
    (direction === 'in' ? 'owner_deposit' : 'general_expense')) as TreasuryTransaction['category'];
  const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
  const title = (body.title || '').trim();
  const notes = (body.notes || '').trim();

  if (!VALID_ACCOUNTS.includes(accountId)) {
    throw new CommandError('الحساب المالي غير صالح', 400);
  }
  if (amount <= 0 || !title) {
    throw new CommandError('يرجى إدخال بيان السند ومبلغ أكبر من صفر', 400);
  }

  const tx = recordTreasuryTransaction(db, {
    accountId,
    direction,
    category,
    amount,
    title,
    notes: notes || undefined,
    recordedBy: actorName,
  });
  if (tx) postTreasuryVoucherJournal(db, tx, actorName);

  appendAuditLog(db, {
    actorUsername: actorName,
    actorRole: actor.role || 'super_admin',
    action: 'treasury_tx',
    targetType: 'treasury',
    targetId: tx?.txNumber,
    summary: `${direction === 'in' ? 'سند قبض/إيداع' : 'سند صرف/سحب'} بقيمة ${amount} ج.م على "${TREASURY_ACCOUNT_META[accountId].label}": ${title}`,
  });

  const { accounts, totalLiquidity } = calculateTreasuryBalances(db.treasuryTransactions);
  return { status: 200, payload: { success: true, transaction: tx, accounts, totalLiquidity } };
}

export function runTreasuryPatchInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const txId = body.id || body.txId;
  if (!txId) throw new CommandError('معرف الحركة المالية مطلوب', 400);
  const actorName = actor.displayName || actor.username || 'super_admin';
  const tx = (db.treasuryTransactions || []).find((t) => t.id === txId || t.txNumber === txId);
  if (!tx) throw new CommandError('الحركة المالية غير موجودة', 404);
  if (tx.reversed || tx.reversalOfTxId) {
    throw new CommandError('لا يمكن تعديل قيد تم عكسه أو قيد عكسي معتمد', 400);
  }

  assertAccountingPeriodOpen(tx.createdAt, db.settings, 'حركة الخزينة', 403);
  if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
    assertAccountingPeriodOpen(body.createdAt, db.settings, 'تاريخ الحركة المالية', 403);
  }

  const oldSnapshot = {
    amount: tx.amount,
    direction: tx.direction,
    accountId: tx.accountId,
    category: tx.category,
    title: tx.title,
  };

  if (body.accountId && VALID_ACCOUNTS.includes(body.accountId)) tx.accountId = body.accountId;
  if (body.direction === 'in' || body.direction === 'out') tx.direction = body.direction;
  if (typeof body.amount === 'number' || typeof body.amount === 'string') {
    const nextAmt = Math.round((Number(body.amount) || 0) * 100) / 100;
    if (nextAmt <= 0) throw new CommandError('قيمة السند يجب أن تكون أكبر من صفر', 400);
    tx.amount = nextAmt;
  }
  if (typeof body.title === 'string' && body.title.trim()) tx.title = body.title.trim();
  if (typeof body.notes === 'string') tx.notes = body.notes.trim() || undefined;
  if (typeof body.category === 'string' && body.category.trim()) {
    tx.category = body.category.trim() as TreasuryTransaction['category'];
  }
  if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
    tx.createdAt = new Date(body.createdAt).toISOString();
  }

  const financialChanged =
    tx.amount !== oldSnapshot.amount ||
    tx.accountId !== oldSnapshot.accountId ||
    tx.direction !== oldSnapshot.direction ||
    tx.category !== oldSnapshot.category;
  if (financialChanged) {
    const reversed = reverseJournalEntriesForReference(
      db,
      ['treasury_tx'],
      tx.txNumber,
      `تعديل حركة الخزينة #${tx.txNumber}`,
      actorName
    );
    if (reversed.length > 0) postTreasuryVoucherJournal(db, tx, actorName);
  }

  appendAuditLog(db, {
    actorUsername: actorName,
    actorRole: actor.role || 'super_admin',
    action: 'treasury_tx',
    targetType: 'treasury',
    targetId: tx.txNumber,
    summary: `تعديل حركة الخزينة #${tx.txNumber}: ${oldSnapshot.amount} ← ${tx.amount} ج.م (${tx.title})`,
    beforeValue: oldSnapshot,
    afterValue: {
      amount: tx.amount,
      direction: tx.direction,
      accountId: tx.accountId,
      title: tx.title,
    },
  });

  const { accounts, totalLiquidity } = calculateTreasuryBalances(db.treasuryTransactions);
  return {
    status: 200,
    payload: {
      success: true,
      transaction: tx,
      accounts,
      totalLiquidity,
      message: 'تم تعديل الحركة المالية وتحديث أرصدة الخزينة بنجاح',
    },
  };
}

export function runTreasuryDeleteGuardInTx(db: DatabaseSchema, txId: string): never {
  const targetTx = (db.treasuryTransactions || []).find(
    (t) => t.id === txId || t.txNumber === txId
  );
  if (!targetTx) throw new CommandError('الحركة المالية غير موجودة', 404);
  assertAccountingPeriodOpen(targetTx.createdAt, db.settings, 'حركة الخزينة', 403);
  throw new CommandError(
    'لحماية المطابقة المحاسبية والأثر الرقابي، يُمنع حذف سندات الخزينة المعتمدة — استخدم إجراء «قيد عكسي للتصحيح» (reverse_transaction) لعكس الأثر المالي بأمان.',
    400
  );
}

export function runAccountingJournalMutationInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const action = String(body.action || 'manual_entry');
  const actorName = actor.displayName || actor.username || 'super_admin';

  if (action === 'reverse_entry') {
    const entryId = String(body.entryId || '').trim();
    const reason = String(body.reason || 'قيد عكسي تصحيحي').trim();
    const orig = (db.journalEntries || []).find(
      (e) => e.id === entryId || e.entryNumber === entryId
    );
    if (!orig) throw new CommandError('القيد المحاسبي غير موجود', 404);
    assertAccountingPeriodOpen(orig.entryDate || orig.createdAt, db.settings, 'القيد المحاسبي');
    if (orig.reversed) throw new CommandError('تم عكس هذا القيد مسبقاً', 400);

    const reversal = postJournalEntry(db, {
      referenceType: 'reversal',
      referenceId: orig.entryNumber,
      description: `قيد عكسي للقيد #${orig.entryNumber}: ${reason}`,
      lines: orig.lines.map((l) => ({
        accountCode: l.accountCode,
        debit: l.credit,
        credit: l.debit,
        memo: `عكس: ${l.memo || orig.description}`,
      })),
      postedBy: actorName,
      reversalOfEntryId: orig.id,
    });
    orig.reversed = true;
    appendAuditLog(db, {
      actorUsername: actor.username || 'admin',
      actorDisplayName: actorName,
      actorRole: actor.role || 'super_admin',
      action: 'treasury_reversal',
      targetType: 'journal_entry',
      targetId: orig.entryNumber,
      summary: `إصدار قيد عكسي #${reversal?.entryNumber} لعكس القيد #${orig.entryNumber} — السبب: ${reason}`,
    });
    return { status: 201, payload: { success: true, reversalEntry: reversal } };
  }

  if (action === 'manual_entry' || action === 'create_manual_entry') {
    const description = String(body.description || '').trim();
    const lines = Array.isArray(body.lines) ? body.lines : [];
    assertAccountingPeriodOpen(
      body.entryDate ? String(body.entryDate) : new Date().toISOString(),
      db.settings,
      'قيد اليومية اليدوي'
    );
    if (!description || lines.length < 2) {
      throw new CommandError(
        'يرجى إدخال بيان القيد وسطرين على الأقل (مدين ودائن متوازنان)',
        400
      );
    }
    try {
      const entry = postJournalEntry(db, {
        referenceType: 'manual',
        referenceId: String(body.referenceId || 'MANUAL'),
        description,
        lines,
        postedBy: actorName,
      });
      return { status: 201, payload: { success: true, entry } };
    } catch (jeErr: any) {
      throw new CommandError(jeErr?.message || 'القيد غير متوازن', 400);
    }
  }

  throw new CommandError('عملية محاسبية غير مدعومة', 400);
}
