import { NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { queryTreasuryDirect } from '@/lib/relational-queries';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import {
  calculateTreasuryBalances,
  recordTreasuryTransaction,
  TREASURY_ACCOUNT_META,
} from '@/lib/treasury';
import { appendAuditLog } from '@/lib/audit-log';
import { getAccountingLockError, extractDateSlug } from '@/lib/accounting-lock';
import {
  postTreasuryTransferJournal,
  postTreasuryVoucherJournal,
  reverseJournalEntriesForReference,
} from '@/lib/journal-engine';
import { TreasuryAccountId, TreasuryTransaction } from '@/types/store';

export const dynamic = 'force-dynamic';

const VALID_ACCOUNTS: TreasuryAccountId[] = [
  'main_safe',
  'instapay_bank',
  'vodafone_wallet',
  'card_bank',
];

export async function GET(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    }

    const { transactions: allTx, supplierPayments, supplyInvoices, settings } =
      await queryTreasuryDirect();
    const canView =
      auth.role === 'super_admin' ||
      auth.role === 'admin' ||
      auth.role === 'accountant' ||
      hasRolePermission(auth.role, 'accounting_portal', settings);

    if (!canView) {
      return NextResponse.json(
        { error: 'عزل الأدوار: غير مصرح بالاطلاع على الخزينة والحسابات المالية (403)' },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const accountFilter = url.searchParams.get('accountId') as TreasuryAccountId | null;

    const { accounts, totalLiquidity } = calculateTreasuryBalances(allTx);

    const filteredTx = accountFilter
      ? allTx.filter((t) => t.accountId === accountFilter)
      : allTx;

    const approvedSupply = supplyInvoices.filter((s) => s.status === 'approved');
    const totalSupplierPayables =
      Math.round(
        approvedSupply.reduce((sum, inv) => {
          const rem =
            typeof inv.remainingAmount === 'number'
              ? inv.remainingAmount
              : Math.max(
                  0,
                  (inv.totalAmount || 0) -
                    (inv.paidAmount || 0) -
                    (inv.returnedAmount || 0)
                );
          return sum + rem;
        }, 0) * 100
      ) / 100;

    return NextResponse.json({
      success: true,
      accounts,
      totalLiquidity,
      totalSupplierPayables,
      accountingLockDate: settings?.accountingLockDate || null,
      transactions: filteredTx.slice(0, 200),
      supplierPayments: supplierPayments.slice(0, 100),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'فشل تحميل بيانات الخزينة', details: err?.message },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    }
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: سندات الخزينة والتحويلات البنكية مخصصة لمدير النظام فقط (403)' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const actorName = auth.displayName || auth.username || 'super_admin';

    return await withDbTransaction(async (db) => {
      // Action A: Set or Clear Accounting Period Lock Date (قفل الفترة المحاسبية)
      if (body.action === 'set_accounting_lock_date') {
        const rawDate = body.accountingLockDate;
        if (rawDate === null || rawDate === '' || rawDate === undefined) {
          const prevDate = db.settings.accountingLockDate || null;
          delete db.settings.accountingLockDate;
          appendAuditLog(db, {
            actorUsername: actorName,
            actorRole: auth.role || 'super_admin',
            action: 'accounting_lock_update',
            targetType: 'settings',
            targetId: 'accountingLockDate',
            summary: `فك قفل الفترة المحاسبية (كان مقفولاً حتى ${prevDate || 'غير محدد'})`,
            beforeValue: { accountingLockDate: prevDate },
            afterValue: { accountingLockDate: null },
          });
          return NextResponse.json({
            success: true,
            accountingLockDate: null,
            message: 'تم فك قفل الفترة المحاسبية بنجاح',
          });
        }
        const normalizedSlug = extractDateSlug(String(rawDate));
        if (!normalizedSlug) {
          return NextResponse.json(
            { error: 'صيغة تاريخ قفل الفترة غير صالحة (المطلوب YYYY-MM-DD)' },
            { status: 400 }
          );
        }
        const prevDate = db.settings.accountingLockDate || null;
        db.settings.accountingLockDate = normalizedSlug;
        appendAuditLog(db, {
          actorUsername: actorName,
          actorRole: auth.role || 'super_admin',
          action: 'accounting_lock_update',
          targetType: 'settings',
          targetId: 'accountingLockDate',
          summary: `قفل الفترة المحاسبية حتى تاريخ ${normalizedSlug} (منع التعديل أو الحذف بأثر رجعي)`,
          beforeValue: { accountingLockDate: prevDate },
          afterValue: { accountingLockDate: normalizedSlug },
        });
        return NextResponse.json({
          success: true,
          accountingLockDate: normalizedSlug,
          message: `تم قفل الفترة المحاسبية حتى تاريخ ${normalizedSlug} بنجاح`,
        });
      }

      // Action B: Immutable Accounting Reversal Voucher (قيد عكسي بدلاً من الحذف التدميري)
      if (body.action === 'reverse_transaction') {
        const lockTodayErr = getAccountingLockError(new Date().toISOString(), db.settings, 'إنشاء قيد عكسي بالخزينة');
        if (lockTodayErr) {
          return NextResponse.json({ error: lockTodayErr }, { status: 423 });
        }
        const targetId = String(body.txId || body.id || '').trim();
        const reason = String(body.reason || 'تصحيح قيد محاسبي').trim().slice(0, 200);
        if (!targetId) {
          return NextResponse.json({ error: 'معرف الحركة المالية المطلوب عكسها مفقود' }, { status: 400 });
        }
        const origTx = (db.treasuryTransactions || []).find(
          (t) => t.id === targetId || t.txNumber === targetId
        );
        if (!origTx) {
          return NextResponse.json({ error: 'الحركة المالية غير موجودة' }, { status: 404 });
        }
        if (origTx.reversed) {
          return NextResponse.json(
            { error: 'تم عكس هذه الحركة المالية بقيد عكسي سابق بالفعل' },
            { status: 400 }
          );
        }
        if (origTx.reversalOfTxId) {
          return NextResponse.json(
            { error: 'لا يمكن عكس قيد عكسي — يرجى إنشاء سند جديد بتاريخ اليوم بدلاً من ذلك' },
            { status: 400 }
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
        if (revTx) {
          revTx.reversalOfTxId = origTx.id;
        }
        origTx.reversed = true;
        origTx.reversedAt = new Date().toISOString();
        origTx.reversedBy = actorName;
        origTx.reversalTxId = revTx?.id;

        try {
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
        } catch (jeErr) {
          console.warn('Treasury reversal journal skipped:', jeErr);
        }

        appendAuditLog(db, {
          actorUsername: actorName,
          actorRole: auth.role || 'super_admin',
          action: 'treasury_reversal',
          targetType: 'treasury',
          targetId: origTx.txNumber,
          summary: `إنشاء قيد عكسي #${revTx?.txNumber} لعكس الحركة #${origTx.txNumber} (${origTx.amount} ج.م) — السبب: ${reason}`,
          beforeValue: { id: origTx.id, txNumber: origTx.txNumber, amount: origTx.amount, direction: origTx.direction },
          afterValue: { reversalTxNumber: revTx?.txNumber, reason },
        });

        const { accounts, totalLiquidity } = calculateTreasuryBalances(db.treasuryTransactions);
        return NextResponse.json({
          success: true,
          originalTransaction: origTx,
          reversalTransaction: revTx,
          accounts,
          totalLiquidity,
          message: `تم إصدار القيد العكسي #${revTx?.txNumber} وتحديث أرصدة الخزينة مع الحفاظ على السجل المحاسبي كاملاً`,
        });
      }

      if (body.action === 'transfer') {
        const lockErr = getAccountingLockError(new Date().toISOString(), db.settings, 'التحويل المالي بالخزينة');
        if (lockErr) {
          return NextResponse.json({ error: lockErr }, { status: 423 });
        }
        const fromAccountId = body.fromAccountId as TreasuryAccountId;
        const toAccountId = body.toAccountId as TreasuryAccountId;
        const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
        const notes = (body.notes || '').trim();

        if (
          !VALID_ACCOUNTS.includes(fromAccountId) ||
          !VALID_ACCOUNTS.includes(toAccountId) ||
          fromAccountId === toAccountId
        ) {
          return NextResponse.json(
            { error: 'يرجى اختيار حسابين مختلفين وصحيحين للتحويل بينهما' },
            { status: 400 }
          );
        }
        if (amount <= 0) {
          return NextResponse.json(
            { error: 'قيمة التحويل يجب أن تكون أكبر من صفر' },
            { status: 400 }
          );
        }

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

        try {
          postTreasuryTransferJournal(
            db,
            fromAccountId,
            toAccountId,
            amount,
            outTx?.txNumber || `TRF-${Date.now()}`,
            notes || undefined,
            actorName
          );
        } catch (jeErr) {
          console.warn('Treasury transfer journal skipped:', jeErr);
        }

        appendAuditLog(db, {
          actorUsername: actorName,
          actorRole: auth.role || 'super_admin',
          action: 'treasury_tx',
          targetType: 'treasury',
          targetId: outTx?.txNumber,
          summary: `تحويل مالي بقيمة ${amount} ج.م من "${TREASURY_ACCOUNT_META[fromAccountId].label}" إلى "${TREASURY_ACCOUNT_META[toAccountId].label}"`,
        });

        const { accounts, totalLiquidity } = calculateTreasuryBalances(
          db.treasuryTransactions
        );
        return NextResponse.json({
          success: true,
          outTx,
          inTx,
          accounts,
          totalLiquidity,
        });
      }

      // Standard manual receipt / disbursement voucher
      const lockVoucherErr = getAccountingLockError(new Date().toISOString(), db.settings, 'سند الخزينة');
      if (lockVoucherErr) {
        return NextResponse.json({ error: lockVoucherErr }, { status: 423 });
      }
      const accountId = (body.accountId || 'main_safe') as TreasuryAccountId;
      const direction: 'in' | 'out' = body.direction === 'out' ? 'out' : 'in';
      const category = (body.category ||
        (direction === 'in'
          ? 'owner_deposit'
          : 'general_expense')) as TreasuryTransaction['category'];
      const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
      const title = (body.title || '').trim();
      const notes = (body.notes || '').trim();

      if (!VALID_ACCOUNTS.includes(accountId)) {
        return NextResponse.json({ error: 'الحساب المالي غير صالح' }, { status: 400 });
      }
      if (amount <= 0 || !title) {
        return NextResponse.json(
          { error: 'يرجى إدخال بيان السند ومبلغ أكبر من صفر' },
          { status: 400 }
        );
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

      if (tx) {
        try {
          postTreasuryVoucherJournal(db, tx, actorName);
        } catch (jeErr) {
          console.warn('Treasury voucher journal skipped:', jeErr);
        }
      }

      appendAuditLog(db, {
        actorUsername: actorName,
        actorRole: auth.role || 'super_admin',
        action: 'treasury_tx',
        targetType: 'treasury',
        targetId: tx?.txNumber,
        summary: `${direction === 'in' ? 'سند قبض/إيداع' : 'سند صرف/سحب'} بقيمة ${amount} ج.م على "${TREASURY_ACCOUNT_META[accountId].label}": ${title}`,
      });

      const { accounts, totalLiquidity } = calculateTreasuryBalances(
        db.treasuryTransactions
      );
      return NextResponse.json({
        success: true,
        transaction: tx,
        accounts,
        totalLiquidity,
      });
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'فشل تسجيل حركة الخزينة', details: err?.message },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    }
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: تعديل حركات الخزينة مخصص لمدير النظام فقط (403)' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const txId = body.id || body.txId;
    if (!txId) {
      return NextResponse.json({ error: 'معرف الحركة المالية مطلوب' }, { status: 400 });
    }

    const actorName = auth.displayName || auth.username || 'super_admin';

    return await withDbTransaction(async (db) => {
      const tx = (db.treasuryTransactions || []).find(
        (t) => t.id === txId || t.txNumber === txId
      );
      if (!tx) {
        return NextResponse.json({ error: 'الحركة المالية غير موجودة' }, { status: 404 });
      }
      if (tx.reversed || tx.reversalOfTxId) {
        return NextResponse.json(
          { error: 'لا يمكن تعديل قيد تم عكسه أو قيد عكسي معتمد' },
          { status: 400 }
        );
      }
      const lockErr = getAccountingLockError(tx.createdAt, db.settings, 'حركة الخزينة');
      if (lockErr) {
        return NextResponse.json({ error: lockErr }, { status: 403 });
      }
      if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
        const targetLockErr = getAccountingLockError(body.createdAt, db.settings, 'تاريخ الحركة المالية');
        if (targetLockErr) {
          return NextResponse.json({ error: targetLockErr }, { status: 403 });
        }
      }

      const oldSnapshot = {
        amount: tx.amount,
        direction: tx.direction,
        accountId: tx.accountId,
        title: tx.title,
      };

      if (body.accountId && VALID_ACCOUNTS.includes(body.accountId)) {
        tx.accountId = body.accountId;
      }
      if (body.direction === 'in' || body.direction === 'out') {
        tx.direction = body.direction;
      }
      if (typeof body.amount === 'number' || typeof body.amount === 'string') {
        const nextAmt = Math.round((Number(body.amount) || 0) * 100) / 100;
        if (nextAmt <= 0) {
          return NextResponse.json({ error: 'قيمة السند يجب أن تكون أكبر من صفر' }, { status: 400 });
        }
        tx.amount = nextAmt;
      }
      if (typeof body.title === 'string' && body.title.trim()) {
        tx.title = body.title.trim();
      }
      if (typeof body.notes === 'string') {
        tx.notes = body.notes.trim() || undefined;
      }
      if (typeof body.category === 'string' && body.category.trim()) {
        tx.category = body.category.trim() as TreasuryTransaction['category'];
      }
      if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
        tx.createdAt = new Date(body.createdAt).toISOString();
      }

      appendAuditLog(db, {
        actorUsername: actorName,
        actorRole: auth.role || 'super_admin',
        action: 'treasury_tx',
        targetType: 'treasury',
        targetId: tx.txNumber,
        summary: `تعديل حركة الخزينة #${tx.txNumber}: ${oldSnapshot.amount} ← ${tx.amount} ج.م (${tx.title})`,
        beforeValue: oldSnapshot,
        afterValue: { amount: tx.amount, direction: tx.direction, accountId: tx.accountId, title: tx.title },
      });

      const { accounts, totalLiquidity } = calculateTreasuryBalances(db.treasuryTransactions);
      return NextResponse.json({
        success: true,
        transaction: tx,
        accounts,
        totalLiquidity,
        message: 'تم تعديل الحركة المالية وتحديث أرصدة الخزينة بنجاح',
      });
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'فشل تعديل حركة الخزينة', details: err?.message },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    }
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: حذف حركات الخزينة مخصص لمدير النظام فقط (403)' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const txId = searchParams.get('id') || searchParams.get('txId');
    if (!txId) {
      return NextResponse.json({ error: 'معرف الحركة المالية مطلوب' }, { status: 400 });
    }

    const actorName = auth.displayName || auth.username || 'super_admin';

    return await withDbTransaction(async (db) => {
      if (!Array.isArray(db.treasuryTransactions)) {
        db.treasuryTransactions = [];
      }
      const idx = db.treasuryTransactions.findIndex(
        (t) => t.id === txId || t.txNumber === txId
      );
      if (idx === -1) {
        return NextResponse.json({ error: 'الحركة المالية غير موجودة' }, { status: 404 });
      }
      const targetTx = db.treasuryTransactions[idx];
      const lockErr = getAccountingLockError(targetTx.createdAt, db.settings, 'حركة الخزينة');
      if (lockErr) {
        return NextResponse.json({ error: lockErr }, { status: 403 });
      }
      return NextResponse.json(
        {
          error:
            'لحماية المطابقة المحاسبية والأثر الرقابي، يُمنع حذف سندات الخزينة المعتمدة — استخدم إجراء «قيد عكسي للتصحيح» (reverse_transaction) لعكس الأثر المالي بأمان.',
        },
        { status: 400 }
      );
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'فشل حذف حركة الخزينة', details: err?.message },
      { status: 500 }
    );
  }
}
