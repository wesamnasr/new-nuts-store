/**
 * Rider COD Custody Settlement & Door Delivery Realization Helper (`src/core/commands/treasury-rider.helper.ts`)
 * Invoked exclusively by `executeTreasury`.
 * Closes Pre-Launch Gap #3: enforces `assertAccountingPeriodOpen` + atomic GL on Rider Delivery & COD Settlement.
 */

import type { DatabaseSchema, Order, OrderStatus } from '@/types/store';
import {
  recordOrderElectronicTreasury,
  recordTreasuryTransaction,
} from '@/lib/treasury';
import {
  postRiderCodSettlementJournal,
  postSaleOrderJournal,
} from '@/lib/journal-engine';
import { awardPendingVipCashback, reapplyOrderEffects, reverseOrderEffects } from '@/lib/order-reversal';
import { appendAuditLog } from '@/lib/audit-log';
import {
  computeExpectedDrawerCash,
  resolveActiveShift,
  sanitizeOrderForCashier,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
} from './pipeline';

function stripOrderCostsForRider(order: Order): Order {
  const safeItems = (order.items || []).map((item) => {
    const copy = { ...item };
    delete copy.rawCostEgp;
    delete copy.unitCostSnapshot;
    if (Array.isArray(copy.partitionedSlots)) {
      copy.partitionedSlots = copy.partitionedSlots.map((s) => {
        const sc = { ...s };
        delete sc.costPerKg;
        return sc;
      });
    }
    return copy;
  });
  const safeOrder = { ...order, items: safeItems };
  delete safeOrder.rawCostTotal;
  delete safeOrder.netProfitEgp;
  return safeOrder;
}

export function runSettleRiderCodInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const nowIso = new Date().toISOString();
  assertAccountingPeriodOpen(nowIso, db.settings, 'توريد عهدة مناديب التوصيل', 423);

  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  const activeShift = resolveActiveShift(
    db.posShifts || [],
    body.registerId,
    body.shiftId,
    actor.username || actor.staffId
  );
  const allowSafeSettlement = !activeShift && canSeeProfits;
  if (!activeShift && !allowSafeSettlement) {
    throw new CommandError(
      'لا توجد وردية كاشير مفتوحة حالياً لاستلام وتوريد نقدية المندوب بالدرج',
      400
    );
  }

  const targetOrderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
  const targetOrderIds: string[] = Array.isArray(body.orderIds)
    ? body.orderIds.map((id: unknown) => String(id).trim()).filter(Boolean)
    : [];
  const targetRiderId = typeof body.riderId === 'string' ? body.riderId.trim() : '';
  const settleAll = body.settleAll === true;

  const eligibleOrders = db.orders.filter((o) => {
    const isDeliveryCodOrder =
      o.orderSource !== 'pos' ||
      !o.orderNumber?.startsWith('POS-') ||
      o.posOrderType === 'phone_delivery';
    const paidElectronicallyAtDoor =
      o.riderPaymentMethod === 'instapay' || o.riderPaymentMethod === 'vodafone_cash';
    if (
      !isDeliveryCodOrder ||
      o.status !== 'delivered' ||
      o.paymentMethod !== 'cod' ||
      paidElectronicallyAtDoor ||
      o.riderCodSettled
    ) {
      return false;
    }
    if (targetOrderId) return o.id === targetOrderId || o.orderNumber === targetOrderId;
    if (targetOrderIds.length > 0) {
      return targetOrderIds.includes(o.id) || targetOrderIds.includes(o.orderNumber);
    }
    if (targetRiderId) return o.riderId === targetRiderId;
    return settleAll;
  });

  if (eligibleOrders.length === 0) {
    throw new CommandError(
      'لا توجد طلبات دفع عند الاستلام (COD) مسلّمة وغير مسوّاة مطابقة للتوريد',
      400
    );
  }

  const receiverLabel =
    actor.displayName || actor.username || activeShift?.cashierName || 'كاشير الفرع';
  let settledAmount = 0;
  let expectedCodTotal = 0;
  const riderNames = new Set<string>();

  for (const ord of eligibleOrders) {
    const orderExpectedCod =
      ord.paymentMethod === 'split' && Array.isArray(ord.paymentSplits)
        ? Math.round(
            ord.paymentSplits
              .filter((sp) => sp.method === 'cod')
              .reduce((sum, sp) => sum + Math.max(0, Number(sp.amount) || 0), 0) * 100
          ) / 100
        : Math.max(0, Math.round(Number(ord.total ?? 0) * 100) / 100);
    const collected = Math.max(
      0,
      Math.round(Number(ord.cashCollected ?? orderExpectedCod) * 100) / 100
    );
    ord.cashCollected = collected;
    ord.riderCodSettled = true;
    ord.riderCodSettledAt = nowIso;
    ord.riderCodSettledShiftId = activeShift?.id;
    ord.riderCodSettledBy = receiverLabel;
    settledAmount = Math.round((settledAmount + collected) * 100) / 100;
    expectedCodTotal = Math.round((expectedCodTotal + orderExpectedCod) * 100) / 100;
    if (ord.riderName) riderNames.add(ord.riderName);
  }
  const codShortageAmount = Math.max(0, Math.round((expectedCodTotal - settledAmount) * 100) / 100);
  const riderSummary = Array.from(riderNames).join('، ') || undefined;

  const settlementRef =
    eligibleOrders.length === 1
      ? eligibleOrders[0].orderNumber
      : `COD-${eligibleOrders.length}-${Date.now().toString().slice(-4)}`;

  if (activeShift) {
    activeShift.riderCodSettledTotal =
      Math.round(((activeShift.riderCodSettledTotal || 0) + settledAmount) * 100) / 100;
    activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
    activeShift.expectedCashInDrawer = activeShift.expectedCash;
  } else if (settledAmount > 0) {
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'in',
      category: 'rider_cod_settlement',
      amount: settledAmount,
      referenceId: settlementRef,
      title: `توريد عهدة مناديب التوصيل (${eligibleOrders.length} طلب) للخزينة`,
      recordedBy: receiverLabel,
    });
  }

  postRiderCodSettlementJournal(
    db,
    settlementRef,
    settledAmount,
    Boolean(activeShift),
    receiverLabel,
    { expectedCodTotal, riderSummary }
  );

  appendAuditLog(db, {
    action: 'pos_cash_movement',
    actorUsername: actor.username || 'cashier',
    actorDisplayName: receiverLabel,
    actorRole: actor.role || 'cashier',
    targetType: 'rider_cod',
    targetId: settlementRef,
    summary: `توريد عهدة مناديب التوصيل (${eligibleOrders.length} طلب) بإجمالي ${settledAmount} ج.م${
      codShortageAmount > 0 ? ` (عجز تحصيل مُسوى على 5230: ${codShortageAmount} ج.م)` : ''
    } إلى ${activeShift ? `درج الوردية #${activeShift.shiftNumber}` : 'الخزينة الرئيسية'}`,
    afterValue: {
      settledCount: eligibleOrders.length,
      settledAmount,
      expectedCodTotal,
      shortageAmount: codShortageAmount,
      riderSummary,
      orderNumbers: eligibleOrders.map((o) => o.orderNumber),
    },
    ipAddress: actor.clientIp,
  });

  const isBlind = db.settings?.featureFlags?.enableBlindShiftClose !== false;
  return {
    status: 200,
    payload: {
      success: true,
      settledCount: eligibleOrders.length,
      settledAmount,
      expectedCodTotal,
      shortageAmount: codShortageAmount,
      settledOrders: canSeeProfits
        ? eligibleOrders
        : eligibleOrders.map(sanitizeOrderForCashier),
      activeShift: canSeeProfits
        ? activeShift || null
        : sanitizeShiftForCashier(activeShift || null, isBlind),
    },
  };
}

export function runRiderOrderUpdateInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const nowIso = new Date().toISOString();
  assertAccountingPeriodOpen(nowIso, db.settings, 'تحديث تسليم أو تحصيل المندوب', 423);

  const isRider = actor.role === 'delivery_rider';
  const isAdmin = actor.role === 'super_admin' || actor.role === 'admin';
  const isCashier = actor.role === 'cashier';
  if (!isRider && !isAdmin && !isCashier) {
    throw new CommandError('عزل الأدوار: هذا الإجراء مخصص لمناديب التوصيل أو الإدارة (403)', 403);
  }

  const orderId = String(body.orderId || '').trim();
  if (!orderId) throw new CommandError('معرف الطلب مطلوب', 400);

  const targetOrder = db.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
  if (!targetOrder) throw new CommandError('الطلب غير موجود', 404);
  if (targetOrder.status === 'cancelled') {
    throw new CommandError('الطلب ملغى ولا يمكن تعديل حالة تسليمه', 400);
  }
  assertAccountingPeriodOpen(
    targetOrder.createdAt,
    db.settings,
    `الطلب #${targetOrder.orderNumber}`,
    423
  );

  const status = body.status as OrderStatus | undefined;
  if (isRider) {
    const isAssigned =
      (Boolean(actor.staffId) && targetOrder.riderId === actor.staffId) ||
      (Boolean(actor.username) && targetOrder.riderName === actor.username) ||
      (Boolean(actor.displayName) && targetOrder.riderName === actor.displayName) ||
      (!targetOrder.riderId && !targetOrder.riderName);
    if (!isAssigned) {
      throw new CommandError('عزل الأدوار: هذا الطلب مسند لمندوب توصيل آخر', 403);
    }
    if (status && status !== 'delivered' && status !== 'shipped' && status !== 'delivery_failed') {
      throw new CommandError(
        'مندوب التوصيل مصرح له فقط بتأكيد الاستلام أو التسليم أو تسجيل تعذر التسليم',
        403
      );
    }
  }

  if (targetOrder.riderCodSettled === true && body.cashCollected !== undefined && !isAdmin) {
    throw new CommandError(
      'تمت تسوية وتوريد نقدية هذا الطلب بالفعل بالدرج ولا يمكن تعديل قيمة التحصيل',
      400
    );
  }

  if (!targetOrder.riderId && actor.staffId) targetOrder.riderId = actor.staffId;
  if (!targetOrder.riderName && actor.username) targetOrder.riderName = actor.username;

  const cleanRiderNotes =
    typeof body.riderNotes === 'string'
      ? body.riderNotes.trim()
      : typeof body.riderDeliveryNotes === 'string'
        ? String(body.riderDeliveryNotes).trim()
        : '';

  if (status === 'delivery_failed') {
    const failReason = String(body.deliveryFailureReason || cleanRiderNotes || '').trim();
    if (!failReason) {
      throw new CommandError(
        'يرجى تحديد سبب تعذر التسليم (مثل: لم يرد، رفض الاستلام، عنوان خاطئ)',
        400
      );
    }
    if (targetOrder.status !== 'delivery_failed') {
      reverseOrderEffects(db, targetOrder);
    }
    targetOrder.status = 'delivery_failed';
    targetOrder.deliveryFailureReason = failReason;
    targetOrder.cashCollected = 0;
    if (cleanRiderNotes) targetOrder.riderNotes = cleanRiderNotes;
    appendAuditLog(db, {
      action: 'order_edit',
      actorUsername: actor.username || 'rider',
      actorDisplayName: actor.displayName || 'مندوب التوصيل',
      actorRole: actor.role || 'delivery_rider',
      targetType: 'order',
      targetId: targetOrder.orderNumber,
      summary: `تعذر تسليم الطلب #${targetOrder.orderNumber} — السبب: ${failReason}`,
    });
    return {
      status: 200,
      payload: {
        success: true,
        message: 'تم تسجيل تعذر التسليم وإبلاغ الكاشير بالطلب المرتجع من المندوب',
        order: stripOrderCostsForRider(targetOrder),
      },
    };
  }

  const effectiveDoorMethod =
    body.riderPaymentMethod ||
    (body.paymentCollectedMethod as 'cod' | 'instapay' | 'vodafone_cash' | undefined);
  const effectiveDoorRef = body.riderPaymentRef ?? body.paymentReference;
  const isDoorElectronic =
    effectiveDoorMethod === 'instapay' || effectiveDoorMethod === 'vodafone_cash';

  if (isDoorElectronic) {
    const cleanRef = String(effectiveDoorRef || '').trim();
    if (db.settings.requireElectronicPaymentRef !== false && !cleanRef) {
      throw new CommandError(
        'يرجى إدخال الرقم المرجعي للتحويل الإلكتروني عند استلام الدفع على الباب',
        400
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

  if (cleanRiderNotes) targetOrder.riderNotes = cleanRiderNotes;

  if (!isDoorElectronic) {
    if (body.cashCollected !== undefined) {
      const numericCash = Number(body.cashCollected);
      const maxReasonable = Math.max((Number(targetOrder.total) || 0) * 2, 10000);
      if (!Number.isFinite(numericCash) || numericCash < 0 || numericCash > maxReasonable) {
        throw new CommandError(
          'قيمة المبلغ المحصل غير صالحة (يجب أن تكون صفراً أو قيمة موجبة منطقية)',
          400
        );
      }
      if (
        status === 'delivered' &&
        targetOrder.paymentMethod === 'cod' &&
        targetOrder.total > 0 &&
        numericCash + 0.01 < targetOrder.total &&
        !cleanRiderNotes
      ) {
        throw new CommandError(
          `المبلغ المحصل (${numericCash} ج.م) أقل من المطلوب (${targetOrder.total} ج.م) — يرجى كتابة سبب العجز أو اختيار وسيلة الدفع الإلكتروني`,
          400
        );
      }
      targetOrder.cashCollected = Math.round(numericCash * 100) / 100;
    } else if (status === 'delivered' && targetOrder.paymentMethod === 'cod') {
      targetOrder.cashCollected = targetOrder.total;
    }
  }

  if (status) {
    if (targetOrder.status === 'delivery_failed') {
      const reapply = reapplyOrderEffects(db, targetOrder);
      if (!reapply.ok) {
        throw new CommandError(reapply.error || 'تعذر إعادة خصم مخزون الطلب المتعذر تسليمه', 400);
      }
    }
    targetOrder.status = status;
    if (status === 'delivered') {
      if (!targetOrder.deliveredAt) targetOrder.deliveredAt = nowIso;
      awardPendingVipCashback(db, targetOrder);
      const riderPoster = actor.displayName || actor.username || 'rider';
      recordOrderElectronicTreasury(db, targetOrder, riderPoster);
      postSaleOrderJournal(db, targetOrder, riderPoster);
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

  if (status === 'delivered' || body.cashCollected !== undefined || isDoorElectronic) {
    const shortageNote =
      !isDoorElectronic &&
      targetOrder.paymentMethod === 'cod' &&
      (targetOrder.cashCollected ?? 0) + 0.01 < targetOrder.total
        ? ` ⚠️ [تنبيه فارق تحصيل: -${Math.round((targetOrder.total - (targetOrder.cashCollected ?? 0)) * 100) / 100} ج.م]`
        : '';
    appendAuditLog(db, {
      action: 'order_edit',
      actorUsername: actor.username || 'rider',
      actorDisplayName: actor.displayName || 'مندوب التوصيل',
      actorRole: actor.role || 'delivery_rider',
      targetType: 'order',
      targetId: targetOrder.orderNumber,
      summary: `تحديث مندوب للطلب #${targetOrder.orderNumber} (الحالة: ${targetOrder.status}، ${
        isDoorElectronic
          ? `تحويل على الباب: ${effectiveDoorMethod} مرجع ${targetOrder.riderPaymentRef || '-'}`
          : `التحصيل: ${targetOrder.cashCollected ?? 0} من ${targetOrder.total} ج.م`
      })${shortageNote}`,
    });
  }

  return {
    status: 200,
    payload: {
      success: true,
      message: 'تم تحديث حالة الطلب بنجاح',
      order: stripOrderCostsForRider(targetOrder),
    },
  };
}
