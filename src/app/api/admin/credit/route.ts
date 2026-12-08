import { NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { getTrustedClientIp } from '@/lib/security';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeTreasury,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    }
    const canView =
      auth.role === 'super_admin' ||
      auth.role === 'admin' ||
      auth.role === 'accountant' ||
      hasRolePermission(auth.role, 'accounting_portal', db.settings, auth.customRoleId);
    if (!canView) {
      return NextResponse.json(
        { error: 'عزل الأدوار: غير مصرح بالاطلاع على ذمم العملاء والبيع الآجل (403)' },
        { status: 403 }
      );
    }

    const members = Array.isArray(db.vipMembers) ? db.vipMembers : [];
    const totalReceivables =
      Math.round(
        members.reduce((sum, m) => sum + (m.creditBalanceDue ?? m.creditBalance ?? 0), 0) * 100
      ) / 100;
    const creditOrders = (db.orders || [])
      .filter((o) => (o.creditDueAmount || 0) > 0 || o.paymentMethod === 'credit')
      .slice(0, 100);

    return NextResponse.json({
      success: true,
      enableCreditSales: Boolean(db.settings?.enableCreditSales),
      creditSalesRequireApproval: db.settings?.creditSalesRequireApproval !== false,
      totalReceivables,
      customers: members,
      creditOrders,
    });
  } catch (err) {
    return commandErrorToResponse(err, 'فشل تحميل بيانات البيع الآجل');
  }
}

export async function PATCH(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: تعديل سياسة البيع الآجل والحدود الائتمانية مخصص للمدير فقط (403)' },
        { status: 403 }
      );
    }
    const body = await request.json();
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeTreasury({ mode: 'customer_credit_policy', actor, body });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    return commandErrorToResponse(err, 'فشل تحديث بيانات الائتمان');
  }
}

export async function POST(request: Request) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) return NextResponse.json({ error: 'غير مصرح (401)' }, { status: 401 });
    const canCollect =
      auth.role === 'super_admin' ||
      auth.role === 'admin' ||
      auth.role === 'accountant' ||
      hasRolePermission(auth.role, 'accounting_portal', db.settings, auth.customRoleId);
    if (!canCollect) {
      return NextResponse.json(
        { error: 'عزل الأدوار: تحصيل الذمم متاح للمدير والمحاسب فقط (403)' },
        { status: 403 }
      );
    }
    const body = await request.json();
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeTreasury({
      mode: 'customer_credit_collect',
      actor,
      body,
      sourceChannel: 'admin_credit',
    });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    return commandErrorToResponse(err, 'فشل تحصيل مديونية العميل');
  }
}
