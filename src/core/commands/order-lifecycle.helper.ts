/**
 * Unified Order Lifecycle, Full Edit & Deletion Helper (`src/core/commands/order-lifecycle.helper.ts`)
 * Invoked exclusively by `executeReturn` (`order_status_transition`, `order_full_edit`, `order_delete`).
 * Eliminates duplicate order-status logic between `/api/orders` and `/api/pos` (`update_order_status`).
 */

import type { CartItem, DatabaseSchema, Order, OrderStatus, PaymentMethod } from '@/types/store';
import {
  awardPendingVipCashback,
  reapplyOrderEffects,
  reverseOrderEffects,
} from '@/lib/order-reversal';
import { calculateOrderCogs, isRealizedRevenueOrder, roundCurrency } from '@/lib/financials';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import { getSafeImageUrl } from '@/lib/defaults';
import { stripOrderCosts } from '@/lib/order-sanitize';
import { sanitizeOrderForCashier } from '@/services/pos/shift-helpers.service';
import { appendAuditLog } from '@/lib/audit-log';
import { recordOrderElectronicTreasury } from '@/lib/treasury';
import { postSaleOrderJournal } from '@/lib/journal-engine';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
  assertManagerPinOrAdmin,
} from './pipeline';
import { recordDeletedSyncIds } from './desktop-sync-types.helper';

export function runOrderStatusTransitionInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>,
  sourceChannel: 'admin_orders' | 'pos_queue'
): { order: Order } {
  const orderId = String(body.orderId || '').trim();
  if (!orderId) {
    throw new CommandError('معرف الطلب مطلوب', 400);
  }
  const order = db.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
  if (!order) {
    throw new CommandError('الطلب غير موجود', 404);
  }

  const status = body.status as OrderStatus | undefined;
  if (status) {
    const prevStatus = order.status;
    if (status === 'cancelled' && prevStatus !== 'cancelled') {
      assertAccountingPeriodOpen(order.createdAt, db.settings, `الطلب #${order.orderNumber}`);
      if (!actor.canSeeProfits || actor.role === 'cashier') {
        assertManagerPinOrAdmin(
          db,
          body.managerPin,
          actor,
          `إلغاء الطلب #${order.orderNumber}`
        );
      }
      reverseOrderEffects(db, order);
      order.cancelledByUsername = actor.username || 'staff';
      order.cancelledByDisplayName = actor.displayName || actor.username || 'إدارة النظام';
      appendAuditLog(db, {
        action: 'order_cancel',
        actorUsername: actor.username || 'staff',
        actorDisplayName: actor.displayName,
        actorRole: actor.role || 'cashier',
        targetType: 'order',
        targetId: order.id,
        summary: `إلغاء الطلب #${order.orderNumber} واسترداد الرصيد للمخزون (الإجمالي: ${order.total} ج.م)`,
        ipAddress: actor.clientIp,
      });
    } else if (status === 'delivery_failed' && prevStatus !== 'delivery_failed' && prevStatus !== 'cancelled') {
      assertAccountingPeriodOpen(order.createdAt, db.settings, `تعذر تسليم الطلب #${order.orderNumber}`);
      reverseOrderEffects(db, order);
    } else if (
      status !== 'cancelled' &&
      status !== 'delivery_failed' &&
      (prevStatus === 'cancelled' || prevStatus === 'delivery_failed')
    ) {
      assertAccountingPeriodOpen(order.createdAt, db.settings, `إعادة تفعيل الطلب #${order.orderNumber}`);
      const reapply = reapplyOrderEffects(db, order);
      if (!reapply.ok) {
        throw new CommandError(reapply.error || 'تعذر إعادة تفعيل الطلب', 400);
      }
    }

    order.status = status;
    order.statusUpdatedAt = new Date().toISOString();
    if (status === 'delivery_failed' && typeof body.deliveryFailureReason === 'string') {
      order.deliveryFailureReason = body.deliveryFailureReason.trim() || undefined;
    }
    if (status === 'delivered') {
      assertAccountingPeriodOpen(new Date().toISOString(), db.settings, `تسليم الطلب #${order.orderNumber}`);
      if (!order.deliveredAt) {
        order.deliveredAt = new Date().toISOString();
      }
      if (
        order.paymentMethod === 'cod' &&
        (order.orderSource !== 'pos' || order.posOrderType === 'phone_delivery')
      ) {
        if (order.cashCollected === undefined) {
          order.cashCollected = order.total;
        }
        if (order.riderCodSettled === undefined) {
          order.riderCodSettled = false;
        }
      }
      awardPendingVipCashback(db, order);
      const poster = actor.displayName || actor.username || 'admin';
      recordOrderElectronicTreasury(db, order, poster);
      postSaleOrderJournal(db, order, poster);
    }
  }

  if (typeof body.notes === 'string') {
    order.notes = body.notes;
  }
  if (body.riderId !== undefined) {
    order.riderId = body.riderId || undefined;
  }
  if (body.riderName !== undefined) {
    order.riderName = body.riderName || undefined;
  }
  if (typeof body.riderNotes === 'string') {
    order.riderNotes = body.riderNotes;
  }
  if (body.cashCollected !== undefined) {
    order.cashCollected = Number(body.cashCollected) || 0;
  }
  if (body.deliveredAt !== undefined) {
    order.deliveredAt = body.deliveredAt;
  }

  if (sourceChannel === 'pos_queue') {
    const canSee = actor.role === 'super_admin' || actor.role === 'admin';
    return { order: canSee ? order : sanitizeOrderForCashier(order) };
  }
  return { order: actor.role === 'cashier' ? stripOrderCosts(order) : order };
}

export function runOrderFullEditInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { order: Order; message: string } {
  if (actor.role !== 'super_admin' && actor.role !== 'admin') {
    throw new CommandError(
      'عزل الأدوار: التعديل الكامل على بنود وقيم فواتير المبيعات متاح لمدير النظام فقط (403)',
      403
    );
  }
  const orderId = String(body.orderId || '').trim();
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) {
    throw new CommandError('الطلب غير موجود', 404);
  }

  assertAccountingPeriodOpen(order.createdAt, db.settings, `الفاتورة #${order.orderNumber}`, 403);

  const oldTotal = Number(order.total) || 0;
  const oldPaymentMethod = order.paymentMethod;
  const oldStatus = order.status;
  const wasActive = oldStatus !== 'cancelled';

  if (wasActive) {
    reverseOrderEffects(db, order);
  }

  if (typeof body.orderNumber === 'string' && body.orderNumber.trim()) {
    order.orderNumber = body.orderNumber.trim();
  }
  if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
    const nextCreatedIso = new Date(body.createdAt).toISOString();
    assertAccountingPeriodOpen(nextCreatedIso, db.settings, `تاريخ الفاتورة الجديد`, 403);
    order.createdAt = nextCreatedIso;
  }
  if (typeof body.customerName === 'string' && body.customerName.trim()) {
    order.customerName = body.customerName.trim();
  }
  if (typeof body.customerPhone === 'string' && body.customerPhone.trim()) {
    order.customerPhone = body.customerPhone.trim();
  }
  if (typeof body.governorate === 'string' && body.governorate.trim()) {
    order.governorate = body.governorate.trim();
  }
  if (typeof body.address === 'string') {
    order.address = body.address.trim();
  }
  if (typeof body.notes === 'string') {
    order.notes = body.notes.trim() || undefined;
  }
  if (typeof body.paymentMethod === 'string' && body.paymentMethod.trim()) {
    order.paymentMethod = body.paymentMethod.trim() as PaymentMethod;
  }
  if (body.status) {
    order.status = body.status as OrderStatus;
  }

  if (Array.isArray(body.items)) {
    if (body.items.length === 0) {
      throw new CommandError('يجب أن تحتوي فاتورة المبيعات على صنف واحد على الأقل', 400);
    }
    const nextItems: CartItem[] = [];
    for (let i = 0; i < body.items.length; i++) {
      const raw = body.items[i] as Partial<CartItem>;
      const qty = Math.max(1, Math.round(Number(raw.quantity) || 1));
      const uPrice = Math.max(0, Math.round((Number(raw.unitPrice) || 0) * 100) / 100);
      const matchedProd = db.products.find((p) => p.id === raw.productId);
      const pName = String(raw.productName || matchedProd?.name || '').trim();
      if (!pName) {
        throw new CommandError('يرجى تحديد اسم الصنف لكل بند في الفاتورة', 400);
      }
      const customGrams =
        typeof raw.customWeightGrams === 'number' && raw.customWeightGrams > 0
          ? Math.round(raw.customWeightGrams)
          : undefined;
      nextItems.push({
        ...raw,
        cartItemId: raw.cartItemId || `edited-item-${Date.now()}-${i}`,
        productId: raw.productId || matchedProd?.id || `custom-item-${i}`,
        productName: pName,
        productImage: getSafeImageUrl(raw.productImage || matchedProd?.image),
        weightId: raw.weightId || (customGrams ? `w-${customGrams}` : 'u-1'),
        weightLabel:
          raw.weightLabel ||
          (customGrams ? `${customGrams} جم` : matchedProd?.unitLabel || 'قطعة'),
        customWeightGrams: customGrams,
        roastOption: raw.roastOption || matchedProd?.roastOptions?.[0] || '',
        unitPrice: uPrice,
        quantity: qty,
      } as CartItem);
    }
    order.items = nextItems;
  }

  const nextSubtotal = roundCurrency(
    (order.items || []).reduce(
      (sum, it) => sum + (Number(it.unitPrice) || 0) * (Number(it.quantity) || 1),
      0
    )
  );
  const nextDiscount =
    body.discountAmount !== undefined
      ? Math.max(0, roundCurrency(Number(body.discountAmount) || 0))
      : Math.max(0, roundCurrency(Number(order.discountAmount) || 0));
  const nextShipping =
    body.shippingCost !== undefined
      ? Math.max(0, roundCurrency(Number(body.shippingCost) || 0))
      : Math.max(0, roundCurrency(Number(order.shippingCost) || 0));
  const vipRedeemed = Math.max(
    0,
    Number(order.vipWalletRedeemed ?? order.vipRedeemedAmount ?? 0) || 0
  );
  const hadOrderTax = (Number(order.taxRatePercent) || 0) > 0 || (Number(order.taxAmount) || 0) > 0;
  const taxSettings = hadOrderTax
    ? {
        ...db.settings,
        enableTax: true,
        taxRatePercent:
          typeof order.taxRatePercent === 'number' && order.taxRatePercent > 0
            ? order.taxRatePercent
            : db.settings.taxRatePercent ?? 14,
        taxPricingMode:
          order.taxInclusive === false
            ? ('exclusive' as const)
            : ('inclusive' as const),
      }
    : db.settings;
  const taxBreakdown = calculateOrderTaxBreakdown(
    order.items || [],
    db.products || [],
    nextDiscount,
    taxSettings
  );
  const nextTotal = Math.max(
    0,
    roundCurrency(nextSubtotal - nextDiscount + taxBreakdown.totalAddition - vipRedeemed + nextShipping)
  );

  order.subtotal = nextSubtotal;
  order.discountAmount = nextDiscount;
  order.shippingCost = nextShipping;
  if (taxBreakdown.taxEnabled) {
    order.taxAmount = taxBreakdown.taxAmount;
    order.taxRatePercent = taxBreakdown.taxRatePercent;
    order.taxInclusive = taxBreakdown.taxInclusive;
  } else {
    order.taxAmount = undefined;
    order.taxRatePercent = undefined;
    order.taxInclusive = undefined;
  }
  order.total = nextTotal;
  const cogs = calculateOrderCogs(order, db.products);
  order.rawCostTotal = cogs;
  order.netProfitEgp = roundCurrency(
    Math.max(0, nextTotal - nextShipping - (order.taxAmount || 0)) - cogs
  );

  if (order.status !== 'cancelled' && order.status !== 'delivery_failed') {
    const reapply = reapplyOrderEffects(db, order);
    if (!reapply.ok) {
      throw new CommandError(reapply.error || 'تعذر إعادة تطبيق أثر الطلب المعدّل', 400);
    }
    if (order.status === 'delivered') {
      awardPendingVipCashback(db, order);
    }
    if (isRealizedRevenueOrder(order)) {
      const poster = actor.displayName || actor.username || 'super_admin';
      recordOrderElectronicTreasury(db, order, poster);
      postSaleOrderJournal(db, order, poster);
    }
  }

  appendAuditLog(db, {
    actorUsername: actor.displayName || actor.username || 'super_admin',
    actorRole: actor.role || 'super_admin',
    action: 'order_edit',
    targetType: 'order',
    targetId: order.orderNumber,
    summary: `تعديل فاتورة المبيعات #${order.orderNumber} (${order.customerName}): الإجمالي ${oldTotal} ← ${order.total} ج.م`,
    beforeValue: { total: oldTotal, paymentMethod: oldPaymentMethod, status: oldStatus },
    afterValue: { total: order.total, paymentMethod: order.paymentMethod, status: order.status },
    ipAddress: actor.clientIp,
  });

  return {
    order,
    message: `تم حفظ تعديلات الفاتورة #${order.orderNumber} وتحديث المخزون والحسابات بنجاح`,
  };
}

export function runOrderDeleteInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  orderId: string
): { orders: Order[] } {
  if (actor.role && actor.role !== 'super_admin' && actor.role !== 'admin') {
    throw new CommandError('عزل الأدوار: حذف الطلبات متاح للأدمن (المدير) فقط (403 Forbidden)', 403);
  }
  if (!orderId) {
    throw new CommandError('معرف الطلب مطلوب', 400);
  }
  if (orderId === 'all') {
    throw new CommandError('غير مسموح بمسح السجل بالكامل', 400);
  }

  const targetOrder = db.orders.find((o) => o.id === orderId);
  if (targetOrder) {
    assertAccountingPeriodOpen(
      targetOrder.createdAt,
      db.settings,
      `الطلب #${targetOrder.orderNumber}`,
      403
    );
    if (targetOrder.status !== 'cancelled') {
      reverseOrderEffects(db, targetOrder);
    }
    appendAuditLog(db, {
      actorUsername: actor.username || 'super_admin',
      actorDisplayName: actor.displayName,
      actorRole: actor.role || 'super_admin',
      action: 'order_cancel',
      targetType: 'order',
      targetId: targetOrder.orderNumber,
      summary: `حذف الطلب #${targetOrder.orderNumber} نهائياً وعكس أثره المالي والمخزني`,
      ipAddress: actor.clientIp,
    });
  }

  db.orders = db.orders.filter((o) => o.id !== orderId);
  recordDeletedSyncIds(db, 'orders', [orderId]);
  return { orders: db.orders };
}
