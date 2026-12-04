import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync, PostgresUnavailableError } from '@/lib/db';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { queryStockCardDirect } from '@/core/queries';
import { escapeCsvField } from '@/lib/csv';
import { createXlsxHttpResponse, csvTextToXlsxUint8Array } from '@/lib/excel-export';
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
 * Queries PostgreSQL `stock_movements` directly across unlimited historical rows (zero 3,000-row cap).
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
    const isSpreadsheet = format === 'csv' || format === 'xlsx';

    const card = await queryStockCardDirect({
      productId: productId || undefined,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      limit: 500,
      includeAllForCsv: isSpreadsheet,
    });

    if (isSpreadsheet) {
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
      const rows = card.movements.map((m) =>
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
      if (format === 'xlsx') {
        return createXlsxHttpResponse(
          csvTextToXlsxUint8Array(csv, 'كارت الصنف', [0, 5]),
          `stock-card-${productId || 'all'}.xlsx`
        );
      }
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="stock-card-${productId || 'all'}.csv"`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      product: card.product
        ? {
            id: card.product.id,
            name: card.product.name,
            sellingMode: card.product.sellingMode || 'weight',
            unitLabel: card.product.unitLabel || 'كجم',
            stockKg: card.product.stockKg ?? 0,
            costPerKg: card.product.costPerKg ?? 0,
            warehouseStocks: card.product.warehouseStocks || {},
            packagingCustodyKey: card.product.packagingCustodyKey || null,
          }
        : null,
      summary: card.summary,
      movements: card.movements,
      activeBatches: card.activeBatches,
      parity: card.parity,
      movementTypeLabels: MOVEMENT_TYPE_LABELS,
    });
  } catch (err: any) {
    console.error('GET /api/admin/stock-card error:', err);
    const status = err instanceof PostgresUnavailableError ? 503 : 500;
    return NextResponse.json(
      { error: 'تعذر تحميل كارت الصنف', details: err?.message },
      { status }
    );
  }
}
