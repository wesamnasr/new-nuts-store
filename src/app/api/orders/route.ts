import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { scheduleAfterResponse } from '@/lib/background-task';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { validateEgyptianPhone } from '@/lib/validation';
import { checkMemoryRateLimit, getTrustedClientIp } from '@/lib/security';
import { buildOrdersGetPayload } from '@/core/queries';
import {
  buildCommandActor, commandErrorToResponse, executeReturn, executeSale,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    const { searchParams } = new URL(request.url);
    const { status, payload, noStore } = await buildOrdersGetPayload({
      db, auth, searchParams, clientIp: getTrustedClientIp(request),
    });
    return NextResponse.json(
      payload,
      noStore
        ? { status, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
        : { status }
    );
  } catch (error) {
    console.error('GET /api/orders error:', error);
    return commandErrorToResponse(error, 'تعذر تحميل الطلبات');
  }
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = getTrustedClientIp(request);
    const ipLimit = checkMemoryRateLimit('order-create-ip', clientIp, 8, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'تم إرسال عدة طلبات متتالية، يرجى الانتظار بضع دقائق قبل إرسال طلب جديد' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const phoneValidation = validateEgyptianPhone(body.customerPhone || '');
    if (phoneValidation.isValid) {
      const phoneLimit = checkMemoryRateLimit(
        'order-create-phone',
        phoneValidation.normalized,
        6,
        15 * 60 * 1000
      );
      if (!phoneLimit.allowed) {
        return NextResponse.json(
          { error: 'تم تسجيل عدة طلبات لهذا الرقم خلال دقائق، يرجى التواصل معنا عبر واتساب لأي تعديل' },
          { status: 429 }
        );
      }
    }

    const result = await executeSale({
      channel: 'online_checkout',
      body,
      clientIp,
      userAgent: request.headers.get('user-agent') || undefined,
      refererUrl: request.headers.get('referer') || undefined,
      scheduleBackground: scheduleAfterResponse,
    });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (error) {
    console.error('Error creating order:', error);
    return commandErrorToResponse(error, 'حدث خطأ أثناء تسجيل الطلب');
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول (401 Unauthorized)' }, { status: 401 });
    }
    if (
      (auth.role === 'supplier' &&
        !hasRolePermission('supplier', 'orders', db.settings, auth.customRoleId) &&
        !hasRolePermission('supplier', 'cashier_portal', db.settings, auth.customRoleId)) ||
      (auth.role === 'accountant' &&
        !hasRolePermission('accountant', 'cashier_portal', db.settings, auth.customRoleId)) ||
      auth.role === 'delivery_rider'
    ) {
      return NextResponse.json(
        { error: 'عزل الأدوار: هذا الدور غير مصرح له بتعديل حالات الطلبات' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    if (body.action === 'import_sales_invoices') {
      const impRes = await executeSale({ channel: 'sales_excel_import', actor, body });
      return NextResponse.json(impRes.payload, { status: impRes.status });
    }
    const isFullEdit =
      body.action === 'edit_order' ||
      Array.isArray(body.items) ||
      body.customerName !== undefined ||
      body.paymentMethod !== undefined ||
      body.discountAmount !== undefined ||
      body.shippingCost !== undefined;

    const result = isFullEdit
      ? await executeReturn({ mode: 'order_full_edit', actor, body })
      : await executeReturn({ mode: 'order_status_transition', actor, body, sourceChannel: 'admin_orders' });

    return NextResponse.json(result.payload, { status: result.status });
  } catch (error) {
    console.error('Error updating order status:', error);
    return commandErrorToResponse(error, 'فشل تحديث حالة الطلب');
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول (401 Unauthorized)' }, { status: 401 });
    }
    const orderId = new URL(request.url).searchParams.get('orderId') || '';
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeReturn({ mode: 'order_delete', actor, orderId });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (error) {
    console.error('Error deleting order:', error);
    return commandErrorToResponse(error, 'فشل حذف الطلب');
  }
}
