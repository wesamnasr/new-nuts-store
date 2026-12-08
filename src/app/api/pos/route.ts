import { NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { getTrustedClientIp } from '@/lib/security';
import { buildPosDashboardPayload } from '@/core/queries';
import {
  buildCommandActor, commandErrorToResponse, executeReturn, executeSale, executeShift, executeTreasury,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول' }, { status: 401 });
    }
    const sp = (() => {
      try { return new URL(request.url).searchParams; } catch { return null; }
    })();
    const { status, payload } = buildPosDashboardPayload(
      db, auth, sp?.get('registerId') ?? null, sp?.get('lookupOrder') ?? null
    );
    return NextResponse.json(payload, {
      status, headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (error) {
    console.error('GET /api/pos error:', error);
    return commandErrorToResponse(error, 'تعذر تحميل بيانات نظام الكاشير');
  }
}

export async function POST(request: Request) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول' }, { status: 401 });
    }
    if (auth.role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بإصدار فواتير الكاشير (403 Forbidden)' },
        { status: 403 }
      );
    }
    if (
      auth.role === 'supplier' &&
      !hasRolePermission('supplier', 'cashier_portal', db.settings, auth.customRoleId) &&
      !hasRolePermission('supplier', 'accounting_portal', db.settings, auth.customRoleId) &&
      !hasRolePermission('supplier', 'operations', db.settings, auth.customRoleId)
    ) {
      return NextResponse.json({ error: 'عزل الأدوار: المورد غير مصرح له بإصدار فواتير الكاشير' }, { status: 403 });
    }
    const body = await request.json();
    const action = String(body.action || 'create_invoice');
    const isAccountantExpenseAdd =
      (action === 'add_expense' || action === 'expense') &&
      hasRolePermission('accountant', 'accounting_portal', db.settings, auth.customRoleId);
    if (
      auth.role === 'accountant' &&
      !isAccountantExpenseAdd &&
      !hasRolePermission('accountant', 'cashier_portal', db.settings, auth.customRoleId)
    ) {
      return NextResponse.json({ error: 'عزل الأدوار: المحاسب غير مصرح له بإصدار فواتير الكاشير' }, { status: 403 });
    }
    const actor = buildCommandActor(auth, getTrustedClientIp(request));

    if (action === 'record_partner_withdrawal') {
      return NextResponse.json(
        { error: 'تم إلغاء ميزة مسحوبات الشركاء نهائياً — النظام لمالك واحد فقط ولا يُسمح بأي سحب بدون دفع أو بسعر مخفض.' },
        { status: 410 }
      );
    }

    let result: { status: number; payload: Record<string, unknown> };

    if (
      action === 'open_shift' ||
      action === 'close_shift' ||
      action === 'handover_shift' ||
      action === 'cash_movement' ||
      action === 'correct_payment_method'
    ) {
      result = await executeShift({ mode: action, actor, body });
    } else if (
      action === 'authorize_manual_drawer_open' ||
      action === 'log_receipt_reprint' ||
      action === 'log_pos_exception' ||
      action === 'verify_manager_pin'
    ) {
      result = await executeShift({ mode: 'security_audit_action', actor, action, body });
    } else if (action === 'add_expense' || action === 'expense' || action === 'edit_expense' || action === 'delete_expense') {
      const subAction = action === 'expense' ? 'add_expense' : action;
      result = await executeTreasury({ mode: 'pos_expense', actor, subAction, body });
    } else if (action === 'update_order_status') {
      result = await executeReturn({ mode: 'order_status_transition', actor, body, sourceChannel: 'pos_queue' });
    } else if (action === 'assign_rider') {
      result = await executeTreasury({ mode: 'assign_rider', actor, body });
    } else if (action === 'settle_rider_cod') {
      result = await executeTreasury({ mode: 'settle_rider_cod', actor, body });
    } else if (action === 'create_return') {
      result = await executeReturn({ mode: 'pos_return', actor, body });
    } else if (action === 'sync_offline_returns') {
      result = await executeReturn({ mode: 'offline_return_sync', actor, body });
    } else if (action === 'collect_customer_debt') {
      result = await executeTreasury({ mode: 'customer_credit_collect', actor, body, sourceChannel: 'pos_counter' });
    } else if (action === 'sync_offline_timeline') {
      result = await executeSale({ channel: 'offline_timeline_sync', actor, body });
    } else if (action === 'sync_offline_invoices' || action === 'sync_offline_queue') {
      result = await executeSale({ channel: 'offline_sync', actor, body });
    } else {
      result = await executeSale({ channel: 'pos_checkout', actor, body });
    }

    return NextResponse.json(result.payload, { status: result.status });
  } catch (error) {
    console.error('POST /api/pos error:', error);
    return commandErrorToResponse(error, 'حدث خطأ أثناء إصدار فاتورة الكاشير');
  }
}
