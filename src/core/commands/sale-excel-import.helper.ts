/**
 * Sales Invoices Excel Backup Re-Import Helper (`src/core/commands/sale-excel-import.helper.ts`)
 *
 * Invoked exclusively by `executeSale({ channel: 'sales_excel_import' })`.
 * Enables 100% idempotent restoration of exported Sales Invoices `.xlsx` backups:
 *  - Deduplicates strictly by `orderNumber` (and `id`) so re-uploading a backup NEVER creates duplicates.
 *  - `stockMode: 'archive_only'` (default): restores lost invoice history, customer records & sales reports
 *    WITHOUT double-subtracting current physical shelf stock.
 *  - `stockMode: 'deduct_stock'`: deducts sold quantities from `product.stockKg` via `applyStockMovement`
 *    for newly imported active invoices.
 */

import type { DatabaseSchema, Order } from '@/types/store';
import { appendAuditLog } from '@/lib/audit-log';
import { applyStockMovement } from '@/lib/inventory-ledger';
import { isUnitProduct, productHasBarcode } from '@/lib/pricing';
import { CommandActor, CommandError, assertAccountingPeriodOpen } from './pipeline';

export function runSalesExcelImportInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
) {
  if (actor.role !== 'super_admin' && actor.role !== 'admin') {
    throw new CommandError(
      'عزل الأدوار: استيراد واستعادة فواتير المبيعات من إكسيل متاح لمدير النظام فقط (403 Forbidden)',
      403
    );
  }

  const incomingOrders: Order[] = Array.isArray(body.orders) ? body.orders : [];
  if (incomingOrders.length === 0) {
    throw new CommandError('الملف لا يحتوي على أي فواتير مبيعات صالحة للاستيراد', 400);
  }

  const stockMode: 'archive_only' | 'deduct_stock' =
    body.stockMode === 'deduct_stock' ? 'deduct_stock' : 'archive_only';

  if (stockMode === 'deduct_stock') {
    assertAccountingPeriodOpen(
      new Date().toISOString(),
      db.settings,
      'استيراد فواتير مبيعات إكسيل مع خصم المخزون'
    );
  }

  if (!Array.isArray(db.orders)) db.orders = [];

  const existingOrderNumbers = new Set(
    db.orders.map((o) => String(o.orderNumber || '').trim().toLowerCase()).filter(Boolean)
  );
  const existingIds = new Set(db.orders.map((o) => o.id));

  let importedCount = 0;
  let skippedExistingCount = 0;
  const recorder = actor.displayName || actor.username || 'مدير النظام';

  for (const rawOrd of incomingOrders) {
    const cleanOrderNumber = String(rawOrd?.orderNumber || '').trim();
    if (!cleanOrderNumber) continue;
    const normNum = cleanOrderNumber.toLowerCase();
    if (existingOrderNumbers.has(normNum) || (rawOrd.id && existingIds.has(rawOrd.id))) {
      skippedExistingCount += 1;
      continue;
    }

    const safeCreatedAt =
      rawOrd.createdAt && !Number.isNaN(Date.parse(rawOrd.createdAt))
        ? new Date(rawOrd.createdAt).toISOString()
        : new Date().toISOString();

    const safeItems = Array.isArray(rawOrd.items) ? rawOrd.items : [];
    const normalizedOrder: Order = {
      ...rawOrd,
      id:
        rawOrd.id && !existingIds.has(rawOrd.id)
          ? rawOrd.id
          : `ord-imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      orderNumber: cleanOrderNumber,
      orderSource:
        rawOrd.orderSource ||
        (cleanOrderNumber.toUpperCase().startsWith('POS-') ? 'pos' : 'online'),
      customerName: String(rawOrd.customerName || 'عميل المحمصة').trim() || 'عميل المحمصة',
      customerPhone: String(rawOrd.customerPhone || '01000000000').trim() || '01000000000',
      governorate: String(rawOrd.governorate || 'المنيا').trim() || 'المنيا',
      address: String(rawOrd.address || 'الفرع الرئيسي').trim() || 'الفرع الرئيسي',
      items: safeItems,
      subtotal: Math.max(0, Math.round((Number(rawOrd.subtotal) || 0) * 100) / 100),
      shippingCost: Math.max(0, Math.round((Number(rawOrd.shippingCost) || 0) * 100) / 100),
      discountAmount: Math.max(0, Math.round((Number(rawOrd.discountAmount) || 0) * 100) / 100),
      total: Math.max(0, Math.round((Number(rawOrd.total) || 0) * 100) / 100),
      paymentMethod: rawOrd.paymentMethod || 'cod',
      status: rawOrd.status || 'delivered',
      createdAt: safeCreatedAt,
      createdByDisplayName: rawOrd.createdByDisplayName || rawOrd.cashierName || recorder,
    };

    if (
      stockMode === 'deduct_stock' &&
      normalizedOrder.status !== 'cancelled' &&
      normalizedOrder.status !== 'delivery_failed'
    ) {
      for (const item of safeItems) {
        const prod =
          db.products.find((p) => p.id === item.productId) ||
          (item.barcodeLabel
            ? db.products.find((p) => productHasBarcode(p, item.barcodeLabel!))
            : undefined) ||
          db.products.find((p) => p.name.trim() === String(item.productName || '').trim());
        if (!prod) continue;
        const unitMode = isUnitProduct(prod);
        const qtyDelta = unitMode
          ? Math.max(0, Number(item.quantity) || 0)
          : Math.round(
              (((Number(item.customWeightGrams) || 1000) / 1000) *
                Math.max(0, Number(item.quantity) || 0)) *
                1000
            ) / 1000;
        if (qtyDelta > 0) {
          applyStockMovement(db, {
            product: prod,
            movementType:
              normalizedOrder.orderSource === 'pos' ? 'pos_sale_out' : 'online_sale_out',
            qtyDelta: -qtyDelta,
            referenceType: 'order',
            referenceId: normalizedOrder.orderNumber,
            actorUsername: actor.username || 'admin',
            notes: `خصم استيراد فاتورة مبيعات #${normalizedOrder.orderNumber}`,
            createdAt: safeCreatedAt,
          });
        }
      }
    }

    db.orders.push(normalizedOrder);
    existingOrderNumbers.add(normNum);
    existingIds.add(normalizedOrder.id);
    importedCount += 1;
  }

  db.orders.sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );

  appendAuditLog(db, {
    action: 'system_restore',
    actorUsername: actor.username || 'admin',
    actorDisplayName: recorder,
    actorRole: actor.role || 'super_admin',
    targetType: 'order',
    targetId: `excel-import-${importedCount}`,
    summary: `استيراد فواتير مبيعات من ملف Excel (${importedCount} فاتورة مستعادة، ${skippedExistingCount} موجودة مسبقاً) — وضع المخزون: ${
      stockMode === 'deduct_stock' ? 'مع خصم المخزون' : 'استعادة أرشيف الفواتير بدون إعادة خصم المخزون'
    }`,
    ipAddress: actor.clientIp,
  });

  return {
    importedCount,
    skippedExistingCount,
    stockMode,
    totalOrdersCount: db.orders.length,
  };
}
