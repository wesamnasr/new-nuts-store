import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { CHART_OF_ACCOUNTS, getAccountNameAr } from '@/lib/accounting-coa';
import {
  buildAccountingStatements,
  buildTrialBalance,
  postJournalEntry,
} from '@/lib/journal-engine';
import { isTimestampInCairoDateRange } from '@/lib/cairo-time';
import { appendAuditLog } from '@/lib/audit-log';
import { getAccountingLockError } from '@/lib/accounting-lock';
import { escapeCsvField } from '@/lib/csv';
import type { FinancialDateRangeFilter } from '@/lib/financials';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/accounting?view=statements|trial_balance|journal|ledger&accountCode=...&preset=...&format=csv
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    }

    const role = auth.role || 'cashier';
    const canView =
      role === 'super_admin' ||
      role === 'admin' ||
      role === 'accountant' ||
      hasRolePermission(role, 'accounting_portal', db.settings, auth.customRoleId);

    if (!canView) {
      return NextResponse.json(
        { error: 'عزل الأدوار: هذا القسم مخصص للمحاسب والمدير العام فقط (403)' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const preset = (searchParams.get('preset') || 'all') as FinancialDateRangeFilter['preset'];
    const startDate = searchParams.get('startDate') || undefined;
    const endDate = searchParams.get('endDate') || undefined;
    const accountCode = (searchParams.get('accountCode') || '').trim();
    const format = (searchParams.get('format') || 'json').toLowerCase();
    const dateFilter: FinancialDateRangeFilter = { preset, startDate, endDate };

    const entries = Array.isArray(db.journalEntries) ? db.journalEntries : [];
    const statements = buildAccountingStatements(entries, dateFilter);

    if (format === 'csv') {
      const tb = statements.trialBalance;
      const headers = [
        'كود الحساب',
        'اسم الحساب',
        'التصنيف',
        'إجمالي المدين (ج.م)',
        'إجمالي الدائن (ج.م)',
        'الرصيد المدين (ج.م)',
        'الرصيد الدائن (ج.م)',
      ];
      const rows = tb.rows.map((r) =>
        [
          escapeCsvField(r.accountCode),
          escapeCsvField(r.accountName),
          escapeCsvField(r.accountType),
          escapeCsvField(r.totalDebit),
          escapeCsvField(r.totalCredit),
          escapeCsvField(r.netDebitBalance),
          escapeCsvField(r.netCreditBalance),
        ].join(',')
      );
      rows.push(
        [
          escapeCsvField('الإجمالي'),
          escapeCsvField(tb.isBalanced ? 'ميزان متوازن 100%' : 'يوجد فرق توازن'),
          escapeCsvField(''),
          escapeCsvField(tb.totalDebit),
          escapeCsvField(tb.totalCredit),
          escapeCsvField(tb.totalClosingDebit),
          escapeCsvField(tb.totalClosingCredit),
        ].join(',')
      );
      const csv = '\uFEFF' + [headers.map(escapeCsvField).join(','), ...rows].join('\r\n');
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="trial-balance-${preset || 'all'}.csv"`,
        },
      });
    }

    const filteredEntries = entries.filter((e) =>
      isTimestampInCairoDateRange(e.createdAt || e.entryDate, dateFilter)
    );

    const ledgerLines = accountCode
      ? filteredEntries
          .slice()
          .reverse()
          .flatMap((entry) =>
            (entry.lines || [])
              .filter((l) => l.accountCode === accountCode)
              .map((l) => ({
                entryNumber: entry.entryNumber,
                entryDate: entry.entryDate,
                createdAt: entry.createdAt,
                referenceType: entry.referenceType,
                referenceId: entry.referenceId,
                description: entry.description,
                debit: l.debit,
                credit: l.credit,
                memo: l.memo,
              }))
          )
      : [];

    return NextResponse.json({
      success: true,
      chartOfAccounts: CHART_OF_ACCOUNTS,
      accountingLockDate: db.settings?.accountingLockDate || null,
      trialBalance: buildTrialBalance(entries, dateFilter),
      incomeStatement: statements.incomeStatement,
      balanceSheet: statements.balanceSheet,
      entries: filteredEntries.slice(0, 200),
      ...(accountCode
        ? {
            accountLedger: {
              accountCode,
              accountName: getAccountNameAr(accountCode),
              lines: ledgerLines,
            },
          }
        : {}),
    });
  } catch (err: any) {
    console.error('GET /api/admin/accounting error:', err);
    return NextResponse.json(
      { error: 'تعذر تحميل القوائم وميزان المراجعة', details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/accounting
 * Super Admin ONLY: supports balanced manual journal vouchers & immutable reversing entries.
 */
export async function POST(request: NextRequest) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request, ['super_admin', 'admin']);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: auth.error || 'غير مصرح — القيود اليدوية والعكسية للمدير العام فقط' },
        { status: auth.statusCode || 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || 'manual_entry');
    const actor = auth.displayName || auth.username || 'super_admin';

    return await withDbTransaction(async (db) => {
      if (action === 'reverse_entry') {
        const entryId = String(body.entryId || '').trim();
        const reason = String(body.reason || 'قيد عكسي تصحيحي').trim();
        const orig = (db.journalEntries || []).find(
          (e) => e.id === entryId || e.entryNumber === entryId
        );
        if (!orig) {
          return NextResponse.json({ error: 'القيد المحاسبي غير موجود' }, { status: 404 });
        }
        const lockErr = getAccountingLockError(
          orig.entryDate || orig.createdAt,
          db.settings,
          'القيد المحاسبي'
        );
        if (lockErr) {
          return NextResponse.json({ error: lockErr }, { status: 423 });
        }
        if (orig.reversed) {
          return NextResponse.json({ error: 'تم عكس هذا القيد مسبقاً' }, { status: 400 });
        }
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
          postedBy: actor,
          reversalOfEntryId: orig.id,
        });
        orig.reversed = true;
        appendAuditLog(db, {
          actorUsername: auth.username || 'admin',
          actorDisplayName: actor,
          actorRole: auth.role || 'super_admin',
          action: 'treasury_reversal',
          targetType: 'journal_entry',
          targetId: orig.entryNumber,
          summary: `إصدار قيد عكسي #${reversal?.entryNumber} لعكس القيد #${orig.entryNumber} — السبب: ${reason}`,
        });
        return NextResponse.json({ success: true, reversalEntry: reversal }, { status: 201 });
      }

      if (action === 'manual_entry' || action === 'create_manual_entry') {
        const description = String(body.description || '').trim();
        const lines = Array.isArray(body.lines) ? body.lines : [];
        const lockErr = getAccountingLockError(
          body.entryDate ? String(body.entryDate) : new Date().toISOString(),
          db.settings,
          'قيد اليومية اليدوي'
        );
        if (lockErr) {
          return NextResponse.json({ error: lockErr }, { status: 423 });
        }
        if (!description || lines.length < 2) {
          return NextResponse.json(
            { error: 'يرجى إدخال بيان القيد وسطرين على الأقل (مدين ودائن متوازنان)' },
            { status: 400 }
          );
        }
        try {
          const entry = postJournalEntry(db, {
            referenceType: 'manual',
            referenceId: String(body.referenceId || 'MANUAL'),
            description,
            lines,
            postedBy: actor,
          });
          return NextResponse.json({ success: true, entry }, { status: 201 });
        } catch (jeErr: any) {
          return NextResponse.json({ error: jeErr?.message || 'القيد غير متوازن' }, { status: 400 });
        }
      }

      return NextResponse.json({ error: 'عملية محاسبية غير مدعومة' }, { status: 400 });
    });
  } catch (err: any) {
    console.error('POST /api/admin/accounting error:', err);
    return NextResponse.json(
      { error: 'تعذر حفظ القيد المحاسبي', details: err?.message },
      { status: 500 }
    );
  }
}
