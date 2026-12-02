import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { verifyInventoryLedgerParity } from '@/lib/inventory-ledger';
import { toCairoDateSlug } from '@/lib/cairo-time';
import { escapeCsvField } from '@/lib/csv';
import type { StockMovementType } from '@/types/store';

export const dynamic = 'force-dynamic';

const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  opening_balance: 'رصيد افتتاحي',
  supply_in: 'وارد توريد مشتريات',
  supply_return_out: 'مرتجع مشتريات للمورد',
  pos_sale_out: 'منصرف مبيعات كاشير',
  online_sale_out: 'منصرف طلبات المتجر',
  sale_return_in: 'وارد مرتجع مبيعات (سليم)',
  order_cancel_in: 'استرداد إلغاء طلب',
  roasting_raw_out: 'منصرف خام للتحميص',
  roasting_output_in: 'وارد إنتاج محمص',
  bom_consumption_out: 'استهلاك مكونات وصفة (BOM)',
  warehouse_transfer_out: 'تحويل مخزني صادر',
  warehouse_transfer_in: 'تحويل مخزني وارد',
  stock_adjustment: 'تسوية جرد / هالك',
};

/**
 * GET /api/admin/stock-card?productId=...&fromDate=...&toDate=...&format=csv
 * Returns the complete immutable Stock Card (كارت الصنف) with running balance, WAC cost,
 * active FEFO batches, and automatic ledger-vs-product parity check.
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح بالوصول (401)' }, { status: 401 });
    }

    const role = auth.role || 'cashier';
    const canView =
      role === 'super_admin' ||
      role === 'admin' ||
      role === 'accountant' ||
      hasRolePermission(role, 'accounting_portal', db.settings, auth.customRoleId) ||
      hasRolePermission(role, 'products', db.settings, auth.customRoleId) ||
      hasRolePermission(role, 'operations', db.settings, auth.customRoleId);

    if (!canView) {
      return NextResponse.json(
        { error: 'عزل الأدوار: غير مصرح بالاطلاع على كارت الصنف وحركات المخزون (403)' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const productId = (searchParams.get('productId') || '').trim();
    const fromDate = (searchParams.get('fromDate') || '').trim();
    const toDate = (searchParams.get('toDate') || '').trim();
    const format = (searchParams.get('format') || 'json').trim().toLowerCase();

    const allMovements = Array.isArray(db.stockMovements) ? db.stockMovements : [];
    const parity = verifyInventoryLedgerParity(db);

    let filtered = productId
      ? allMovements.filter((m) => m.productId === productId)
      : allMovements;

    if (fromDate) {
      filtered = filtered.filter((m) => {
        const slug = toCairoDateSlug(m.createdAt);
        return !slug || slug >= fromDate;
      });
    }
    if (toDate) {
      filtered = filtered.filter((m) => {
        const slug = toCairoDateSlug(m.createdAt);
        return !slug || slug <= toDate;
      });
    }

    const product = productId ? db.products.find((p) => p.id === productId) || null : null;
    const activeBatches = productId
      ? (db.inventoryBatches || []).filter(
          (b) => b.productId === productId && b.status === 'active' && b.remainingQty > 0
        )
      : [];

    if (format === 'csv') {
      const headers = [
        'رقم الحركة',
        'التاريخ (القاهرة)',
        'الصنف',
        'المخزن',
        'نوع الحركة',
        'المرجع',
        'الكمية (+/-)',
        'الرصيد قبل',
        'الرصيد بعد',
        'تكلفة الوحدة WAC',
        'القيمة الإجمالية',
        'المستخدم',
        'ملاحظات',
      ];
      const rows = filtered.map((m) =>
        [
          escapeCsvField(m.movementNumber),
          escapeCsvField(m.createdAt),
          escapeCsvField(m.productName),
          escapeCsvField(m.warehouseId),
          escapeCsvField(MOVEMENT_TYPE_LABELS[m.movementType] || m.movementType),
          escapeCsvField(m.referenceId),
          escapeCsvField(m.qtyDelta),
          escapeCsvField(m.balanceBefore),
          escapeCsvField(m.balanceAfter),
          escapeCsvField(m.unitCostWac),
          escapeCsvField(m.totalCostValue),
          escapeCsvField(m.actorUsername),
          escapeCsvField(m.notes || ''),
        ].join(',')
      );
      const csv = '\uFEFF' + [headers.map(escapeCsvField).join(','), ...rows].join('\r\n');
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="stock-card-${productId || 'all'}.csv"`,
        },
      });
    }

    const totalIn =
      Math.round(
        filtered.filter((m) => m.qtyDelta > 0).reduce((s, m) => s + m.qtyDelta, 0) * 1000
      ) / 1000;
    const totalOut =
      Math.round(
        filtered.filter((m) => m.qtyDelta < 0).reduce((s, m) => s + Math.abs(m.qtyDelta), 0) * 1000
      ) / 1000;

    return NextResponse.json({
      success: true,
      product: product
        ? {
            id: product.id,
            name: product.name,
            sellingMode: product.sellingMode || 'weight',
            unitLabel: product.unitLabel || 'كجم',
            stockKg: product.stockKg ?? 0,
            costPerKg: product.costPerKg ?? 0,
            warehouseStocks: product.warehouseStocks || {},
            packagingCustodyKey: product.packagingCustodyKey || null,
          }
        : null,
      summary: {
        movementsCount: filtered.length,
        totalIn,
        totalOut,
        netDelta: Math.round((totalIn - totalOut) * 1000) / 1000,
      },
      movements: filtered.slice(0, 500),
      activeBatches,
      parity,
      movementTypeLabels: MOVEMENT_TYPE_LABELS,
    });
  } catch (err: any) {
    console.error('GET /api/admin/stock-card error:', err);
    return NextResponse.json(
      { error: 'تعذر تحميل كارت الصنف', details: err?.message },
      { status: 500 }
    );
  }
}
