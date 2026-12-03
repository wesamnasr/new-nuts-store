/**
 * POS Drawer Cash Movements, Payment Reclassification & Security Audit Helper (`src/core/commands/shift-drawer.helper.ts`)
 * Invoked exclusively by `executeShift`.
 */

import type { DatabaseSchema, PaymentMethod, PosShift } from '@/types/store';
import {
  recordOrderElectronicTreasury,
  recordTreasuryTransaction,
  reverseOrderDirectTreasury,
} from '@/lib/treasury';
import {
  postCashMovementJournal,
  postPaymentReclassJournal,
} from '@/lib/journal-engine';
import { verifyManagerPinWithLockout } from '@/lib/manager-pin';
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
  assertManagerPinOrAdmin,
} from './pipeline';

export function runCashMovementInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): Record<string, unknown> {
  assertAccountingPeriodOpen(new Date().toISOString(), db.settings, 'حركة نقدية على الدرج');
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;

  const activeShift = resolveActiveShift(
    db.posShifts || [],
    body.registerId,
    body.shiftId,
    actor.username || actor.staffId
  );
  if (!activeShift) {
    throw new CommandError('يجب فتح وردية كاشير أولاً لتسجيل حركة نقدية على الدرج', 400);
  }

  const movementType: 'cash_drop' | 'cash_topup' =
    (body.movementType || body.type) === 'cash_topup' ? 'cash_topup' : 'cash_drop';
  const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
  const reason = String(body.reason || body.notes || '').trim();

  if (amount <= 0 || !reason) {
    throw new CommandError('يرجى إدخال مبلغ صحيح أكبر من صفر وبيان سبب الحركة النقدية', 400);
  }

  if (!canSeeProfits) {
    assertManagerPinOrAdmin(
      db,
      body.managerPin,
      actor,
      movementType === 'cash_drop' ? 'سحب فائض نقدية للخزينة' : 'تغذية فكّة للدرج'
    );
  }

  const recorder = actor.displayName || actor.username || 'إدارة الفرع';
  if (movementType === 'cash_drop') {
    activeShift.cashDropTotal =
      Math.round(((activeShift.cashDropTotal || 0) + amount) * 100) / 100;
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'in',
      category: 'cash_drop',
      amount,
      referenceId: activeShift.shiftNumber,
      title: `سحب فائض نقدية من الدرج للخزينة — ${activeShift.shiftNumber}`,
      notes: reason,
      recordedBy: recorder,
    });
  } else {
    activeShift.cashTopupTotal =
      Math.round(((activeShift.cashTopupTotal || 0) + amount) * 100) / 100;
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'out',
      category: 'cash_topup',
      amount,
      referenceId: activeShift.shiftNumber,
      title: `تغذية فكّة للدرج من الخزينة — ${activeShift.shiftNumber}`,
      notes: reason,
      recordedBy: recorder,
    });
  }

  const movementEntry = {
    id: `cm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    type: movementType,
    amount,
    reason,
    recordedBy: recorder,
    approvedBy: canSeeProfits ? recorder : 'كود المدير السري',
    createdAt: new Date().toISOString(),
  };
  if (!Array.isArray(activeShift.cashMovements)) activeShift.cashMovements = [];
  activeShift.cashMovements.unshift(movementEntry);
  activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
  activeShift.expectedCashInDrawer = activeShift.expectedCash;

  postCashMovementJournal(db, movementType, activeShift.shiftNumber, amount, reason, recorder);

  appendAuditLog(db, {
    action: 'pos_cash_movement',
    actorUsername: actor.username || 'cashier',
    actorDisplayName: recorder,
    actorRole: actor.role || 'cashier',
    targetType: 'pos_shift',
    targetId: activeShift.shiftNumber,
    summary: `${
      movementType === 'cash_drop' ? 'سحب فائض للخزينة' : 'تغذية فكّة للدرج'
    } بمبلغ ${amount} ج.م على الوردية ${activeShift.shiftNumber} — ${reason}`,
    afterValue: movementEntry,
    ipAddress: actor.clientIp,
  });

  return {
    success: true,
    movement: movementEntry,
    activeShift: canSeeProfits
      ? activeShift
      : sanitizeShiftForCashier(activeShift, isBlindCloseEnabled),
  };
}

export function runCorrectPaymentMethodInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): Record<string, unknown> {
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
  const targetId = String(body.orderId || body.orderNumber || '').trim();
  const nextMethod = (
    String(body.newPaymentMethod || '') === 'cash' ? 'cod' : body.newPaymentMethod
  ) as PaymentMethod;
  const allowedCorrectionMethods: PaymentMethod[] = [
    'cod',
    'card',
    'instapay',
    'vodafone_cash',
  ];
  if (!targetId || !allowedCorrectionMethods.includes(nextMethod)) {
    throw new CommandError(
      'يرجى تحديد الفاتورة ووسيلة الدفع الصحيحة (نقدي / فيزا / إنستاباي / فودافون كاش)',
      400
    );
  }

  const order = (db.orders || []).find(
    (o) => o.id === targetId || o.orderNumber.toLowerCase() === targetId.toLowerCase()
  );
  if (!order || order.status === 'cancelled') {
    throw new CommandError('الفاتورة غير موجودة أو ملغاة ولا يمكن تعديل وسيلة دفعها', 404);
  }

  assertAccountingPeriodOpen(
    order.createdAt,
    db.settings,
    `تصحيح وسيلة دفع الفاتورة #${order.orderNumber}`
  );
  assertAccountingPeriodOpen(
    new Date().toISOString(),
    db.settings,
    `تصحيح وسيلة دفع الفاتورة #${order.orderNumber}`
  );

  const linkedShift = order.shiftId
    ? (db.posShifts || []).find((s) => s.id === order.shiftId)
    : undefined;
  if (!canSeeProfits) {
    if (!linkedShift || linkedShift.status !== 'open') {
      throw new CommandError(
        'لا يمكن للكاشير تعديل وسيلة دفع فاتورة من وردية مغلقة — يرجى مراجعة المدير',
        403
      );
    }
    assertManagerPinOrAdmin(
      db,
      body.managerPin,
      actor,
      `تصحيح وسيلة دفع فاتورة #${order.orderNumber}`
    );
  }

  const newRef = typeof body.paymentReference === 'string' ? body.paymentReference.trim() : '';
  if (
    db.settings.requireElectronicPaymentRef !== false &&
    (nextMethod === 'vodafone_cash' || nextMethod === 'instapay') &&
    !newRef
  ) {
    throw new CommandError('يرجى إدخال رقم العملية المرجعي للتحويل الإلكتروني', 400);
  }

  const oldMethod = order.paymentMethod;
  const oldSplits = order.paymentSplits;
  const orderTotal = Number(order.total) || 0;

  if (linkedShift) {
    const adjust = (pm: string, delta: number) => {
      if (!delta) return;
      if (pm === 'cod' || pm === 'cash') {
        if (order.posOrderType === 'phone_delivery') return;
        linkedShift.cashSales = Math.max(
          0,
          Math.round(((linkedShift.cashSales || 0) + delta) * 100) / 100
        );
        linkedShift.cashSalesTotal = Math.max(
          0,
          Math.round(((linkedShift.cashSalesTotal || 0) + delta) * 100) / 100
        );
      } else if (pm === 'card') {
        linkedShift.cardSales = Math.max(
          0,
          Math.round(((linkedShift.cardSales || 0) + delta) * 100) / 100
        );
        linkedShift.cardSalesTotal = Math.max(
          0,
          Math.round(((linkedShift.cardSalesTotal || 0) + delta) * 100) / 100
        );
      } else if (pm === 'vodafone_cash') {
        linkedShift.vodafoneCashTotal = Math.max(
          0,
          Math.round(((linkedShift.vodafoneCashTotal || 0) + delta) * 100) / 100
        );
      } else if (pm === 'instapay') {
        linkedShift.instapayTotal = Math.max(
          0,
          Math.round(((linkedShift.instapayTotal || 0) + delta) * 100) / 100
        );
      } else if (pm === 'credit') {
        linkedShift.creditSalesTotal = Math.max(
          0,
          Math.round(((linkedShift.creditSalesTotal || 0) + delta) * 100) / 100
        );
      }
    };
    if (oldMethod === 'split' && Array.isArray(oldSplits)) {
      for (const sp of oldSplits) adjust(sp.method, -(Number(sp.amount) || 0));
    } else {
      adjust(oldMethod, -orderTotal);
    }
    adjust(nextMethod, orderTotal);
    linkedShift.expectedCash = computeExpectedDrawerCash(linkedShift);
    linkedShift.expectedCashInDrawer = linkedShift.expectedCash;
  }

  order.paymentMethod = nextMethod;
  order.paymentSplits = undefined;
  order.paymentReference = newRef || undefined;

  const corrActor = actor.displayName || actor.username || 'الكاشير';
  const prevCreditDue = Math.max(
    0,
    (Number(order.creditDueAmount) || 0) - (Number(order.creditPaidAmount) || 0)
  );
  if (prevCreditDue > 0 && order.customerPhone) {
    const creditMember = (db.vipMembers || []).find((m) => m.phone === order.customerPhone);
    if (creditMember) {
      creditMember.creditBalanceDue = Math.max(
        0,
        Math.round(((creditMember.creditBalanceDue || 0) - prevCreditDue) * 100) / 100
      );
      creditMember.creditBalance = creditMember.creditBalanceDue;
    }
    order.creditDueAmount = 0;
    order.creditPaidAmount = 0;
  }

  reverseOrderDirectTreasury(db, order.orderNumber, 'تصحيح وسيلة الدفع', corrActor);
  recordOrderElectronicTreasury(db, order, corrActor);

  const useDrawerForCash = Boolean(linkedShift);
  if (oldMethod === 'split' && Array.isArray(oldSplits) && oldSplits.length > 0) {
    for (const sp of oldSplits) {
      postPaymentReclassJournal(
        db,
        order.orderNumber,
        sp.method,
        nextMethod,
        Number(sp.amount) || 0,
        useDrawerForCash,
        corrActor
      );
    }
  } else {
    postPaymentReclassJournal(
      db,
      order.orderNumber,
      oldMethod,
      nextMethod,
      orderTotal,
      useDrawerForCash,
      corrActor
    );
  }

  appendAuditLog(db, {
    action: 'pos_payment_correction',
    actorUsername: actor.username || 'cashier',
    actorDisplayName: corrActor,
    actorRole: actor.role || 'cashier',
    targetType: 'order',
    targetId: order.orderNumber,
    summary: `تصحيح وسيلة دفع الفاتورة #${order.orderNumber} (${orderTotal} ج.م): ${oldMethod} ← ${nextMethod}${
      newRef ? ` (مرجع: ${newRef})` : ''
    }`,
    beforeValue: { paymentMethod: oldMethod, paymentSplits: oldSplits },
    afterValue: { paymentMethod: nextMethod, paymentReference: newRef || undefined },
    ipAddress: actor.clientIp,
  });

  const maskShift = (s: PosShift | null) =>
    canSeeProfits ? s : sanitizeShiftForCashier(s, isBlindCloseEnabled);
  return {
    success: true,
    order: canSeeProfits ? order : sanitizeOrderForCashier(order),
    activeShift: maskShift(linkedShift || null),
  };
}

export function runPosSecurityAuditActionInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  action:
    | 'authorize_manual_drawer_open'
    | 'log_receipt_reprint'
    | 'log_pos_exception'
    | 'verify_manager_pin',
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';

  if (action === 'authorize_manual_drawer_open') {
    const reason = String(body.reason || '').trim();
    if (!reason) {
      throw new CommandError('يرجى كتابة سبب فتح الدرج يدوياً لتوثيقه في سجل الرقابة', 400);
    }
    if (!canSeeProfits) {
      assertManagerPinOrAdmin(db, body.managerPin, actor, 'فتح درج النقدية يدوياً بدون بيع');
    }
    appendAuditLog(db, {
      action: 'manual_drawer_open',
      actorUsername: actor.username || 'cashier',
      actorDisplayName: actor.displayName || 'الكاشير',
      actorRole: actor.role || 'cashier',
      targetType: 'cash_drawer',
      targetId: body.registerId || 'reg-1',
      summary: `فتح درج النقدية يدوياً بدون عملية بيع — السبب: ${reason}`,
      ipAddress: actor.clientIp,
    });
    return { status: 200, payload: { success: true, authorized: true } };
  }

  if (action === 'log_receipt_reprint') {
    const targetId = String(body.orderId || body.orderNumber || '').trim();
    const order = (db.orders || []).find(
      (o) => o.id === targetId || o.orderNumber.toLowerCase() === targetId.toLowerCase()
    );
    if (!order) throw new CommandError('الفاتورة غير موجودة', 404);
    order.reprintCount = (order.reprintCount || 0) + 1;
    appendAuditLog(db, {
      action: 'pos_receipt_reprint',
      actorUsername: actor.username || 'cashier',
      actorDisplayName: actor.displayName || 'الكاشير',
      actorRole: actor.role || 'cashier',
      targetType: 'order',
      targetId: order.orderNumber,
      summary: `إعادة طباعة نسخة مكررة (#${order.reprintCount}) من الفاتورة #${order.orderNumber} (${order.total} ج.م)`,
      ipAddress: actor.clientIp,
    });
    return { status: 200, payload: { success: true, reprintCount: order.reprintCount } };
  }

  if (action === 'log_pos_exception') {
    const exType =
      body.exceptionType === 'held_invoice_deleted'
        ? 'pos_held_invoice_deleted'
        : 'pos_cart_item_removed';
    const details = String(body.details || '').trim().slice(0, 220);
    const estAmount = Number(body.amount) || 0;
    appendAuditLog(db, {
      action: exType,
      actorUsername: actor.username || 'cashier',
      actorDisplayName: actor.displayName || 'الكاشير',
      actorRole: actor.role || 'cashier',
      targetType: 'pos_cart',
      targetId: String(body.shiftId || body.registerId || 'pos'),
      summary:
        details ||
        (exType === 'pos_held_invoice_deleted' ? 'إلغاء فاتورة معلقة' : 'حذف صنف من السلة'),
      afterValue: estAmount > 0 ? { estimatedAmount: estAmount } : undefined,
      ipAddress: actor.clientIp,
    });
    return { status: 200, payload: { success: true } };
  }

  // `verify_manager_pin`
  const pinCheck = verifyManagerPinWithLockout(db, body.managerPin ?? body.pin, {
    username: actor.username || 'cashier',
    displayName: actor.displayName,
    role: actor.role as any,
    ipAddress: actor.clientIp,
    contextLabel: String(body.contextLabel || 'تحقق كود المدير'),
  });
  if (!pinCheck.ok) {
    return {
      status: pinCheck.status || 403,
      payload: {
        success: false,
        valid: false,
        error: pinCheck.error || 'كود المدير السري غير صحيح',
      },
    };
  }
  return { status: 200, payload: { success: true, valid: true } };
}
