import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getDbAsync } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/auth';
import { getTrustedClientIp } from '@/lib/security';
import { buildSupplyInvoicesQueryPayload } from '@/core/queries';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeSupply,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول (401 Unauthorized)' },
        { status: 401 }
      );
    }
    const { status, payload } = buildSupplyInvoicesQueryPayload(db, auth);
    return NextResponse.json(payload, { status });
  } catch (err) {
    console.error('Error in GET /api/supply-invoices:', err);
    return commandErrorToResponse(err, 'فشل في استرجاع فواتير التوريد');
  }
}

export async function POST(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول (401 Unauthorized)' },
        { status: 401 }
      );
    }
    if (auth.role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بإنشاء فواتير توريد (403 Forbidden)' },
        { status: 403 }
      );
    }
    const body = await request.json();
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    if (body?.action === 'import_supply_batch') {
      const impResult = await executeSupply({ mode: 'import_supply_batch', actor, body });
      return NextResponse.json(impResult.payload, { status: impResult.status });
    }
    const result = await executeSupply({ mode: 'create_supply', actor, body });
    if (result.status < 400 && (result.payload?.createdProducts?.length > 0 || body?.autoApprove)) {
      try {
        revalidatePath('/', 'layout');
      } catch {}
    }
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    console.error('Error in POST /api/supply-invoices:', err);
    return commandErrorToResponse(err, 'فشل في إنشاء فاتورة التوريد');
  }
}

export async function PATCH(request: Request) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول (401 Unauthorized)' },
        { status: 401 }
      );
    }
    if (auth.role === 'cashier' || auth.role === 'supplier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: غير مصرح بمراجعة أو اعتماد فواتير التوريد (403 Forbidden)' },
        { status: 403 }
      );
    }
    const body = await request.json();
    const isPaymentOnly =
      body?.action === 'record_payment' || body?.action === 'record_supplier_account_payment';
    const isFullAdmin = auth.role === 'super_admin' || auth.role === 'admin';
    if (!isFullAdmin && !(auth.role === 'accountant' && isPaymentOnly)) {
      return NextResponse.json(
        {
          error:
            auth.role === 'accountant'
              ? 'عزل الأدوار: المحاسب مخول بتسجيل دفعات سداد الموردين فقط وممنوع من تعديل أو اعتماد فواتير التوريد (403 Forbidden)'
              : 'عزل الأدوار: هذا الإجراء مخصص لمدير النظام فقط (403 Forbidden)',
        },
        { status: 403 }
      );
    }
    void db;
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeSupply({ mode: 'patch_supply', actor, body });
    if (
      result.status < 400 &&
      (body?.status === 'approved' ||
        body?.action === 'edit_invoice' ||
        body?.action === 'create_supply_return')
    ) {
      try {
        revalidatePath('/', 'layout');
      } catch {}
    }
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    console.error('Error in PATCH /api/supply-invoices:', err);
    return commandErrorToResponse(err, 'فشل في تحديث حالة فاتورة التوريد');
  }
}

export async function DELETE(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح بالوصول (401)' }, { status: 401 });
    }
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: حذف فواتير المشتريات متاح لمدير النظام فقط (403)' },
        { status: 403 }
      );
    }
    const { searchParams } = new URL(request.url);
    const invoiceId = searchParams.get('invoiceId') || searchParams.get('id') || '';
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeSupply({ mode: 'delete_supply', actor, invoiceId });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    console.error('Error in DELETE /api/supply-invoices:', err);
    return commandErrorToResponse(err, 'فشل حذف فاتورة التوريد');
  }
}
