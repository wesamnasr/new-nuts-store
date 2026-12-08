import { NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { queryTreasuryDirect } from '@/lib/relational-queries';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { calculateTreasuryBalances } from '@/lib/treasury';
import { getTrustedClientIp } from '@/lib/security';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeTreasury,
} from '@/core/commands';
import type { TreasuryAccountId } from '@/types/store';

export const dynamic = 'force-dynamic';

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

    const accountFilter = new URL(request.url).searchParams.get('accountId') as
      | TreasuryAccountId
      | null;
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
              : Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0) - (inv.returnedAmount || 0));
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
  } catch (err) {
    return commandErrorToResponse(err, 'فشل تحميل بيانات الخزينة');
  }
}

export async function POST(request: Request) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    const body = await request.json();
    const isAdminOnlyAction =
      body?.action === 'set_accounting_lock_date' || body?.action === 'reverse_transaction';
    const isFullAdmin = auth.role === 'super_admin' || auth.role === 'admin';
    const canRecord =
      isFullAdmin ||
      auth.role === 'accountant' ||
      hasRolePermission(auth.role, 'accounting_portal', db.settings, auth.customRoleId);
    if (isAdminOnlyAction ? !isFullAdmin : !canRecord) {
      return NextResponse.json(
        {
          error: isAdminOnlyAction
            ? 'عزل الأدوار: قفل الفترات المحاسبية وعكس السندات مخصص لمدير النظام فقط (403)'
            : 'عزل الأدوار: تسجيل سندات الخزينة متاح للمدير والمحاسب فقط (403)',
        },
        { status: 403 }
      );
    }
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeTreasury({ mode: 'treasury_post', actor, body });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    return commandErrorToResponse(err, 'فشل تسجيل حركة الخزينة');
  }
}

export async function PATCH(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: تعديل حركات الخزينة مخصص لمدير النظام فقط (403)' },
        { status: 403 }
      );
    }
    const body = await request.json();
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeTreasury({ mode: 'treasury_patch', actor, body });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    return commandErrorToResponse(err, 'فشل تعديل حركة الخزينة');
  }
}

export async function DELETE(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: حذف حركات الخزينة مخصص لمدير النظام فقط (403)' },
        { status: 403 }
      );
    }
    const { searchParams } = new URL(request.url);
    const txId = searchParams.get('id') || searchParams.get('txId') || '';
    if (!txId) return NextResponse.json({ error: 'معرف الحركة المالية مطلوب' }, { status: 400 });
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    await executeTreasury({ mode: 'treasury_delete_guard', actor, txId });
    return NextResponse.json({ success: false }, { status: 400 });
  } catch (err) {
    return commandErrorToResponse(err, 'فشل حذف حركة الخزينة');
  }
}
