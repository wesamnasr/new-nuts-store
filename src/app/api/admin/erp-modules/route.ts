import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { verifyAdminRequest, hasRolePermission } from '@/lib/auth';
import { getTrustedClientIp } from '@/lib/security';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeStockOps,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح بالوصول' }, { status: 401 });
    }
    const role = auth.role || 'cashier';
    if (role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بالاطلاع على وحدات الإدارة (403)' },
        { status: 403 }
      );
    }
    const isPrivilegedViewer =
      role === 'super_admin' ||
      role === 'admin' ||
      role === 'accountant' ||
      hasRolePermission(role, 'hr_delivery', db.settings, auth.customRoleId);
    if (!isPrivilegedViewer) {
      return NextResponse.json({
        warehouses: (db.warehouses || []).map((w) => ({
          id: w.id,
          code: w.code,
          name: w.name,
          isPosBranch: w.isPosBranch,
          active: w.active,
        })),
        warehouseTransfers: [],
        bomRecipes: [],
        prepMethods: (db.prepMethods || []).filter((m) => m.active !== false),
        productAddons: (db.productAddons || [])
          .filter((a) => a.active !== false)
          .map(({ extraCost: _c, ...safe }) => safe),
        deliveryCompanies: [],
        suppliers: role === 'supplier' ? db.suppliers || [] : [],
        employees: [],
        diningHalls: (db.diningHalls || []).filter((h) => h.active !== false),
        expenseCategories: (db.expenseCategories || []).filter((e) => e.active !== false),
      });
    }
    return NextResponse.json({
      warehouses: db.warehouses || [],
      warehouseTransfers: db.warehouseTransfers || [],
      bomRecipes: db.bomRecipes || [],
      prepMethods: db.prepMethods || [],
      productAddons: db.productAddons || [],
      deliveryCompanies: db.deliveryCompanies || [],
      suppliers: db.suppliers || [],
      employees: db.employees || [],
      diningHalls: db.diningHalls || [],
      expenseCategories: db.expenseCategories || [],
    });
  } catch (err) {
    console.error('GET /api/admin/erp-modules error:', err);
    return commandErrorToResponse(err, 'تعذر تحميل وحدات الـ ERP');
  }
}

export async function POST(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح بالوصول' }, { status: 401 });
    }
    const role = auth.role || 'cashier';
    if (role === 'cashier' || role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: هذا الدور غير مصرح له بتعديل البيانات التشغيلية (403)' },
        { status: 403 }
      );
    }
    const body = await request.json();
    if (role === 'accountant' && !auth.customRoleId) {
      const incomingItems = Array.isArray(body?.items) ? body.items : [];
      const incomingKeys = new Set(incomingItems.map((c: any) => String(c?.key || '').trim()));
      const existingKeys = (db.expenseCategories || []).map((c) => c.key);
      const isSafeCategoryAdd =
        body?.collection === 'expenseCategories' &&
        hasRolePermission('accountant', 'accounting_portal', db.settings) &&
        existingKeys.every((k) => incomingKeys.has(k));
      if (!isSafeCategoryAdd) {
        return NextResponse.json(
          { error: 'عزل الأدوار: المحاسب مخول بإضافة بنود مصروفات فقط بدون حذف أو تعديل إعدادات التشغيل (403)' },
          { status: 403 }
        );
      }
      const actor = buildCommandActor(auth, getTrustedClientIp(request));
      const res = await executeStockOps({ mode: 'erp_module_mutation', actor, body });
      return NextResponse.json(res.payload, { status: res.status });
    }

    const isSuperAdmin = (role === 'super_admin' || role === 'admin') && !auth.customRoleId;
    const canEditOps =
      isSuperAdmin ||
      hasRolePermission(role, 'operations', db.settings, auth.customRoleId) ||
      hasRolePermission(role, 'hr_delivery', db.settings, auth.customRoleId) ||
      hasRolePermission(role, 'products', db.settings, auth.customRoleId) ||
      hasRolePermission(role, 'supply_invoices', db.settings, auth.customRoleId);
    if (!canEditOps) {
      return NextResponse.json(
        { error: 'عزل الأدوار: هذا الدور غير مصرح له بتعديل البيانات التشغيلية (403)' },
        { status: 403 }
      );
    }

    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result =
      body.action === 'transfer_stock'
        ? await executeStockOps({ mode: 'warehouse_transfer', actor, body })
        : await executeStockOps({ mode: 'erp_module_mutation', actor, body });

    return NextResponse.json(result.payload, { status: result.status });
  } catch (err) {
    console.error('POST /api/admin/erp-modules error:', err);
    return commandErrorToResponse(err, 'تعذر حفظ البيانات');
  }
}
