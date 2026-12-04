import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getDbAsync } from '@/lib/db';
import { queryInventoryAndVelocityDirect } from '@/lib/relational-queries';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { computeInventoryVelocities } from '@/lib/inventory-velocity';
import { getTrustedClientIp } from '@/lib/security';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeStockOps,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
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
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بالاطلاع على تسويات الجرد (403 Forbidden)' },
        { status: 403 }
      );
    }
    if (auth.role === 'cashier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: كاشير الصالة غير مصرح له بالاطلاع على دفتر تسويات الجرد (403 Forbidden)' },
        { status: 403 }
      );
    }

    const { products, adjustments, roastingBatches, recent7DayOrders, settings } =
      await queryInventoryAndVelocityDirect();
    const canView =
      auth.role === 'super_admin' ||
      auth.role === 'admin' ||
      auth.role === 'accountant' ||
      hasRolePermission(auth.role, 'accounting_portal', settings, auth.customRoleId) ||
      hasRolePermission(auth.role, 'operations', settings, auth.customRoleId);

    if (!canView) {
      return NextResponse.json(
        { error: 'عزل الأدوار: هذا الحساب غير مصرح له باستعراض دفتر تسويات الجرد (403 Forbidden)' },
        { status: 403 }
      );
    }

    const velocities = computeInventoryVelocities(products, recent7DayOrders);
    return NextResponse.json({
      success: true,
      adjustments,
      roastingBatches,
      velocities,
      totalCount: adjustments.length,
      netCostImpact:
        Math.round(adjustments.reduce((sum, a) => sum + (a.totalCostImpact || 0), 0) * 100) / 100,
    });
  } catch (err) {
    console.error('Error in GET /api/admin/inventory-adjustments:', err);
    return commandErrorToResponse(err, 'فشل في استرجاع سجلات تسوية الجرد');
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
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بإجراء تسويات جرد (403 Forbidden)' },
        { status: 403 }
      );
    }
    if (auth.role === 'cashier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: كاشير الصالة غير مصرح له بتعديل أرصدة الجرد (403 Forbidden)' },
        { status: 403 }
      );
    }
    if (auth.role === 'accountant') {
      return NextResponse.json(
        {
          error:
            'عزل الأدوار: المحاسب يتمتع بصلاحية تدقيق وقراءة فقط وممنوع من إنشاء تسويات جرد للمخزون (403 Forbidden)',
        },
        { status: 403 }
      );
    }
    if (auth.role === 'supplier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: المورد غير مصرح له بإجراء تسويات جرد المخزون الداخلي (403 Forbidden)' },
        { status: 403 }
      );
    }
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: تسوية الجرد مخصصة لمدير النظام فقط (403 Forbidden)' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const mode =
      body.action === 'batch_count'
        ? 'batch_count'
        : body.action === 'roasting_batch'
          ? 'roasting_batch'
          : 'single_adjustment';
    const result = await executeStockOps({ mode, actor, body });
    if (result.status >= 200 && result.status < 300) {
      try {
        revalidatePath('/', 'layout');
        revalidatePath('/shop');
        revalidatePath('/product/[slug]', 'page');
      } catch {
        // Non-fatal in unit-test context outside Next request lifecycle
      }
    }
    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    console.error('Error in POST /api/admin/inventory-adjustments:', err);
    return commandErrorToResponse(err, 'فشل في تنفيذ تسوية الجرد');
  }
}
