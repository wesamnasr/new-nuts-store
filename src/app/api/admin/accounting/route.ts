import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { CHART_OF_ACCOUNTS } from '@/lib/accounting-coa';
import { queryAccountingReportDirect } from '@/core/queries';
import { escapeCsvField } from '@/lib/csv';
import { createXlsxHttpResponse, csvTextToXlsxUint8Array } from '@/lib/excel-export';
import { getTrustedClientIp } from '@/lib/security';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeTreasury,
} from '@/core/commands';
import type { FinancialDateRangeFilter } from '@/lib/financials';

export const dynamic = 'force-dynamic';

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

    const report = await queryAccountingReportDirect({
      dateFilter: { preset, startDate, endDate },
      accountCode: accountCode || undefined,
      entriesLimit: 200,
    });
    const { statements } = report;

    if (format === 'csv' || format === 'xlsx') {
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
      if (format === 'xlsx') {
        return createXlsxHttpResponse(
          csvTextToXlsxUint8Array(csv, 'ميزان المراجعة', [0]),
          `trial-balance-${preset || 'all'}.xlsx`
        );
      }
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="trial-balance-${preset || 'all'}.csv"`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      chartOfAccounts: CHART_OF_ACCOUNTS,
      accountingLockDate: report.settings?.accountingLockDate || null,
      trialBalance: statements.trialBalance,
      incomeStatement: statements.incomeStatement,
      balanceSheet: statements.balanceSheet,
      entries: report.entries,
      ...(report.accountLedger ? { accountLedger: report.accountLedger } : {}),
    });
  } catch (err) {
    console.error('GET /api/admin/accounting error:', err);
    return commandErrorToResponse(err, 'تعذر تحميل القوائم وميزان المراجعة');
  }
}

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
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeTreasury({ mode: 'accounting_journal', actor, body });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    console.error('POST /api/admin/accounting error:', err);
    return commandErrorToResponse(err, 'تعذر حفظ القيد المحاسبي');
  }
}
