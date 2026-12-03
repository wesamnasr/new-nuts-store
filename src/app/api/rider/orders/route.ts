import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { extractAdminToken, verifyAdminRequest } from '@/lib/auth';
import { appendAuditLog } from '@/lib/audit-log';
import { awardPendingVipCashback } from '@/lib/order-reversal';
import { postSaleOrderJournal } from '@/lib/journal-engine';
import { recordOrderElectronicTreasury } from '@/lib/treasury';
import { Order, OrderStatus } from '@/types/store';

export const dynamic = 'force-dynamic';

function stripOrderCostsForRider(order: Order): Order {
  const copy = { ...order };
  delete copy.rawCostTotal;
  delete copy.netProfitEgp;
  if (Array.isArray(copy.items)) {
    copy.items = copy.items.map((item) => {
      const itemCopy = { ...item };
      delete itemCopy.rawCostEgp;
      return itemCopy;
    });
  }
  return copy;
}

export async function GET(request: NextRequest) {
  if (!extractAdminToken(request)) {
    return NextResponse.json(
      { error: 'غير مصرح لك بالوصول (401 Unauthorized)' },
      { status: 401 }
    );
  }
  const db = await getDbAsync();
  const auth = verifyAdminRequest(request);
  if (!auth.isAuthenticated) {
    return NextResponse.json(
      { error: 'غير مصرح لك بالوصول (401 Unauthorized)' },
      { status: 401 }
    );
  }

  const isRider = auth.role === 'delivery_rider';
  const isAdmin = auth.role === 'super_admin' || auth.role === 'admin';

  if (!isRider && !isAdmin) {
    return NextResponse.json(
      { error: 'عزل الأدوار: بوابة مندوب التوصيل تقتصر على المناديب والإدارة فقط (403 Forbidden)' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const filterType = searchParams.get('type') || 'all'; // 'all' | 'bandar_fast' | 'villages_scheduled' | 'delivered'
  const searchQuery = (searchParams.get('q') || '').trim().toLowerCase();

  const allOrders = Array.isArray(db.orders) ? db.orders : [];

  // Strict delivery-only predicate: NEVER include in-store counter POS or store_pickup orders in Rider queue/KPIs!
  const isDeliveryOrder = (ord: Order): boolean => {
    if (ord.deliveryMethod === 'store_pickup') return false;
    if (ord.orderSource === 'pos' && ord.posOrderType !== 'phone_delivery') return false;
    return (
      ord.deliveryMethod === 'bandar_fast' ||
      ord.deliveryMethod === 'villages_scheduled' ||
      ord.posOrderType === 'phone_delivery' ||
      Boolean(ord.villageName) ||
      Boolean(ord.riderId)
    );
  };

  // Filter orders relevant for this rider
  let riderOrders = allOrders.filter((ord) => {
    if (!isDeliveryOrder(ord)) return false;

    if (isRider) {
      const isAssigned =
        ord.riderId === auth.staffId ||
        ord.riderName === auth.username ||
        (!ord.riderId && ord.status !== 'cancelled');
      return isAssigned;
    }

    return true;
  });

  // Apply delivery type filter
  if (filterType === 'bandar_fast') {
    riderOrders = riderOrders.filter(
      (o) =>
        (o.deliveryMethod === 'bandar_fast' || (!o.villageName && !o.deliverySlot)) &&
        o.status !== 'delivered' &&
        o.status !== 'cancelled' &&
        o.status !== 'delivery_failed'
    );
  } else if (filterType === 'villages_scheduled') {
    riderOrders = riderOrders.filter(
      (o) =>
        (o.deliveryMethod === 'villages_scheduled' || Boolean(o.villageName) || Boolean(o.deliverySlot)) &&
        o.status !== 'delivered' &&
        o.status !== 'cancelled' &&
        o.status !== 'delivery_failed'
    );
  } else if (filterType === 'delivered') {
    riderOrders = riderOrders.filter((o) => o.status === 'delivered');
  } else if (filterType === 'failed') {
    riderOrders = riderOrders.filter((o) => o.status === 'delivery_failed');
  }

  // Apply search query
  if (searchQuery) {
    riderOrders = riderOrders.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(searchQuery) ||
        (o.customerName || '').toLowerCase().includes(searchQuery) ||
        (o.customerPhone || '').toLowerCase().includes(searchQuery) ||
        (o.address || '').toLowerCase().includes(searchQuery) ||
        (o.villageName || '').toLowerCase().includes(searchQuery)
    );
  }

  // Calculate live rider KPIs (strictly scoped to delivery orders ONLY)
  const baseRiderPool = allOrders.filter((o) => {
    if (!isDeliveryOrder(o)) return false;
    if (isRider) {
      return (
        o.riderId === auth.staffId ||
        o.riderName === auth.username ||
        (!o.riderId && o.status !== 'cancelled')
      );
    }
    return true;
  });

  const totalAssigned = baseRiderPool.length;
  const pendingDelivery = baseRiderPool.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'delivery_failed'
  ).length;
  const deliveredToday = baseRiderPool.filter((o) => o.status === 'delivered').length;
  const failedDeliveries = baseRiderPool.filter((o) => o.status === 'delivery_failed').length;
  const totalCodToCollect = baseRiderPool
    .filter(
      (o) =>
        o.status !== 'delivered' &&
        o.status !== 'cancelled' &&
        o.status !== 'delivery_failed' &&
        o.paymentMethod === 'cod'
    )
    .reduce((sum, o) => sum + (o.total || 0), 0);
  const isDeliveryCodEligible = (o: Order) =>
    o.status === 'delivered' &&
    o.paymentMethod === 'cod' &&
    (o.orderSource !== 'pos' || o.posOrderType === 'phone_delivery') &&
    o.riderPaymentMethod !== 'instapay' &&
    o.riderPaymentMethod !== 'vodafone_cash';
  const unsettledCodOrders = baseRiderPool.filter(
    (o) => isDeliveryCodEligible(o) && !o.riderCodSettled
  );
  const unsettledCodBalance = unsettledCodOrders.reduce(
    (sum, o) => sum + Number(o.cashCollected ?? o.total ?? 0),
    0
  );
  const settledCodTotal = baseRiderPool
    .filter((o) => isDeliveryCodEligible(o) && o.riderCodSettled === true)
    .reduce((sum, o) => sum + Number(o.cashCollected ?? o.total ?? 0), 0);

  return NextResponse.json({
    success: true,
    orders: riderOrders.map(stripOrderCostsForRider),
    stats: {
      totalAssigned,
      pendingDelivery,
      deliveredToday,
      failedDeliveries,
      totalCodToCollect,
      unsettledCodBalance,
      settledCodTotal,
      unsettledOrdersCount: unsettledCodOrders.length,
    },
    rider: {
      staffId: auth.staffId,
      username: auth.username,
      displayName: auth.displayName || auth.username || 'مندوب التوصيل',
    },
  });
}

export async function PATCH(request: NextRequest) {
  await getDbAsync();
  const auth = verifyAdminRequest(request);
  if (!auth.isAuthenticated) {
    return NextResponse.json(
      { error: 'غير مصرح لك بالوصول (401 Unauthorized)' },
      { status: 401 }
    );
  }

  const isRider = auth.role === 'delivery_rider';
  const isAdmin = auth.role === 'super_admin' || auth.role === 'admin';

  if (!isRider && !isAdmin) {
    return NextResponse.json(
      { error: 'عزل الأدوار: بوابة مندوب التوصيل تقتصر على المناديب والإدارة فقط (403 Forbidden)' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const {
      orderId,
      status,
      riderNotes,
      cashCollected,
      riderPaymentMethod,
      riderPaymentRef,
      deliveryFailureReason,
    } = body as {
      orderId: string;
      status?: OrderStatus;
      riderNotes?: string;
      cashCollected?: number;
      riderPaymentMethod?: 'cod' | 'instapay' | 'vodafone_cash';
      riderPaymentRef?: string;
      deliveryFailureReason?: string;
    };

    if (!orderId) {
      return NextResponse.json({ error: 'معرف الطلب مطلوب' }, { status: 400 });
    }

    return await withDbTransaction(async (db) => {
      const orderIndex = db.orders.findIndex((o) => o.id === orderId);
      if (orderIndex === -1) {
        return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
      }

      const targetOrder = db.orders[orderIndex];

      // Strict Terminal-Status Guard: prevent mutating cancelled orders (stock already reversed) or reverting delivered orders
      if (targetOrder.status === 'cancelled') {
        return NextResponse.json(
          { error: 'لا يمكن تحديث حالة طلب ملغى — تم استرداد مخزونه بالفعل' },
          { status: 400 }
        );
      }
      if (targetOrder.status === 'delivered' && status && status !== 'delivered' && isRider) {
        return NextResponse.json(
          { error: 'تم تسليم هذا الطلب واعتماده بالفعل — لا يمكن تغيير حالته من بوابة المندوب' },
          { status: 400 }
        );
      }

      if (isRider) {
        const isAssigned =
          targetOrder.riderId === auth.staffId ||
          targetOrder.riderName === auth.username ||
          !targetOrder.riderId;

        if (!isAssigned) {
          return NextResponse.json(
            { error: 'عزل الأدوار: هذا الطلب مسند لمندوب توصيل آخر' },
            { status: 403 }
          );
        }

        if (
          status &&
          status !== 'delivered' &&
          status !== 'shipped' &&
          status !== 'delivery_failed'
        ) {
          return NextResponse.json(
            { error: 'مندوب التوصيل مصرح له فقط بتأكيد الاستلام أو التسليم أو تسجيل تعذر التسليم' },
            { status: 403 }
          );
        }
      }

      // Freeze cashCollected once COD custody has already been settled into cashier drawer
      if (targetOrder.riderCodSettled === true && cashCollected !== undefined && !isAdmin) {
        return NextResponse.json(
          { error: 'تمت تسوية وتوريد نقدية هذا الطلب بالفعل بالدرج ولا يمكن تعديل قيمة التحصيل' },
          { status: 400 }
        );
      }

      // Update rider attribution if not set
      if (!targetOrder.riderId && auth.staffId) {
        targetOrder.riderId = auth.staffId;
      }
      if (!targetOrder.riderName && auth.username) {
        targetOrder.riderName = auth.username;
      }

      const cleanRiderNotes =
        typeof riderNotes === 'string'
          ? riderNotes.trim()
          : typeof body.riderDeliveryNotes === 'string'
            ? String(body.riderDeliveryNotes).trim()
            : '';

      if (status === 'delivery_failed') {
        const failReason = String(deliveryFailureReason || cleanRiderNotes || '').trim();
        if (!failReason) {
          return NextResponse.json(
            { error: 'يرجى تحديد سبب تعذر التسليم (مثل: لم يرد، رفض الاستلام، عنوان خاطئ)' },
            { status: 400 }
          );
        }
        targetOrder.status = 'delivery_failed';
        targetOrder.deliveryFailureReason = failReason;
        targetOrder.cashCollected = 0;
        if (cleanRiderNotes) targetOrder.riderNotes = cleanRiderNotes;

        appendAuditLog(db, {
          action: 'order_edit',
          actorUsername: auth.username || 'rider',
          actorDisplayName: auth.displayName || auth.username || 'مندوب التوصيل',
          actorRole: auth.role || 'delivery_rider',
          targetType: 'order',
          targetId: targetOrder.orderNumber,
          summary: `تعذر تسليم الطلب #${targetOrder.orderNumber} — السبب: ${failReason}`,
        });

        return NextResponse.json({
          success: true,
          message: 'تم تسجيل تعذر التسليم وإبلاغ الكاشير بالطلب المرتجع من المندوب',
          order: stripOrderCostsForRider(targetOrder),
        });
      }

      // Handle door payment switch to InstaPay / Vodafone Cash (accepts both riderPaymentMethod & paymentCollectedMethod)
      const effectiveDoorMethod =
        riderPaymentMethod || (body.paymentCollectedMethod as 'cod' | 'instapay' | 'vodafone_cash' | undefined);
      const effectiveDoorRef = riderPaymentRef ?? body.paymentReference;
      const isDoorElectronic =
        effectiveDoorMethod === 'instapay' || effectiveDoorMethod === 'vodafone_cash';
      if (isDoorElectronic) {
        const cleanRef = String(effectiveDoorRef || '').trim();
        if (db.settings.requireElectronicPaymentRef !== false && !cleanRef) {
          return NextResponse.json(
            { error: 'يرجى إدخال الرقم المرجعي للتحويل الإلكتروني عند استلام الدفع على الباب' },
            { status: 400 }
          );
        }
        targetOrder.riderPaymentMethod = effectiveDoorMethod;
        targetOrder.paymentMethod = effectiveDoorMethod;
        targetOrder.riderPaymentRef = cleanRef || undefined;
        targetOrder.paymentReference = cleanRef || targetOrder.paymentReference;
        targetOrder.cashCollected = 0;
        targetOrder.riderCodSettled = true;
      } else if (effectiveDoorMethod === 'cod') {
        targetOrder.riderPaymentMethod = 'cod';
      }

      if (cleanRiderNotes) {
        targetOrder.riderNotes = cleanRiderNotes;
      }

      if (!isDoorElectronic) {
        if (cashCollected !== undefined) {
          const numericCash = Number(cashCollected);
          const maxReasonable = Math.max((Number(targetOrder.total) || 0) * 2, 10000);
          if (!Number.isFinite(numericCash) || numericCash < 0 || numericCash > maxReasonable) {
            return NextResponse.json(
              { error: 'قيمة المبلغ المحصل غير صالحة (يجب أن تكون صفراً أو قيمة موجبة منطقية)' },
              { status: 400 }
            );
          }
          // Protect against accidental/malicious 0-cash mark on COD order without explanation
          if (
            status === 'delivered' &&
            targetOrder.paymentMethod === 'cod' &&
            targetOrder.total > 0 &&
            numericCash + 0.01 < targetOrder.total &&
            !cleanRiderNotes
          ) {
            return NextResponse.json(
              {
                error: `المبلغ المحصل (${numericCash} ج.م) أقل من المطلوب (${targetOrder.total} ج.م) — يرجى كتابة سبب العجز أو اختيار وسيلة الدفع الإلكتروني`,
              },
              { status: 400 }
            );
          }
          targetOrder.cashCollected = Math.round(numericCash * 100) / 100;
        } else if (status === 'delivered' && targetOrder.paymentMethod === 'cod') {
          targetOrder.cashCollected = targetOrder.total;
        }
      }

      if (status) {
        targetOrder.status = status;
        if (status === 'delivered') {
          if (!targetOrder.deliveredAt) {
            targetOrder.deliveredAt = new Date().toISOString();
          }
          awardPendingVipCashback(db, targetOrder);
          const riderPoster = auth.displayName || auth.username || 'rider';
          try {
            recordOrderElectronicTreasury(db, targetOrder, riderPoster);
          } catch (trsErr) {
            console.warn('Rider delivery electronic treasury skipped:', trsErr);
          }
          try {
            postSaleOrderJournal(db, targetOrder, riderPoster);
          } catch (jeErr) {
            console.warn('Rider delivery journal skipped:', jeErr);
          }
        }
      }

      if (
        status === 'delivered' &&
        targetOrder.paymentMethod === 'cod' &&
        !isDoorElectronic &&
        targetOrder.riderCodSettled === undefined
      ) {
        targetOrder.riderCodSettled = false;
      }

      if (status === 'delivered' || cashCollected !== undefined || isDoorElectronic) {
        const shortageNote =
          !isDoorElectronic &&
          targetOrder.paymentMethod === 'cod' &&
          (targetOrder.cashCollected ?? 0) + 0.01 < targetOrder.total
            ? ` ⚠️ [تنبيه فارق تحصيل: -${Math.round((targetOrder.total - (targetOrder.cashCollected ?? 0)) * 100) / 100} ج.م]`
            : '';
        appendAuditLog(db, {
          action: 'order_edit',
          actorUsername: auth.username || 'rider',
          actorDisplayName: auth.displayName || auth.username || 'مندوب التوصيل',
          actorRole: auth.role || 'delivery_rider',
          targetType: 'order',
          targetId: targetOrder.orderNumber,
          summary: `تحديث مندوب للطلب #${targetOrder.orderNumber} (الحالة: ${targetOrder.status}، ${
            isDoorElectronic
              ? `تحويل على الباب: ${riderPaymentMethod} مرجع ${targetOrder.riderPaymentRef || '-'}`
              : `التحصيل: ${targetOrder.cashCollected ?? 0} من ${targetOrder.total} ج.م`
          })${shortageNote}`,
        });
      }

      return NextResponse.json({
        success: true,
        message: 'تم تحديث حالة الطلب بنجاح',
        order: stripOrderCostsForRider(targetOrder),
      });
    });
  } catch (error) {
    console.error('Error updating rider order:', error);
    return NextResponse.json({ error: 'حدث خطأ أثناء تحديث حالة الطلب' }, { status: 500 });
  }
}
