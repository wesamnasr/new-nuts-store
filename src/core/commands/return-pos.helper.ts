/**
 * POS Partial & Full Return Execution Helper (`src/core/commands/return-pos.helper.ts`)
 * Extracted from `execute-return.ts` so every command module stays strictly <= 500 lines.
 */

import type {
  CartItem,
  DatabaseSchema,
  PosReturnItem,
  PosReturnRecord,
  PosShift,
  VipMember,
} from '@/types/store';
import { matchOrderItemForReturn } from '@/lib/financials';
import { getResolvedProductWeights } from '@/lib/pricing';
import { validateEgyptianPhone } from '@/lib/validation';
import { applyOrderPackagingDeltaToShift } from '@/lib/packaging-custody';
import { paymentMethodToTreasuryAccount, recordTreasuryTransaction } from '@/lib/treasury';
import { postSaleReturnJournal } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import { lookupIdempotencyKey, registerIdempotencyKey } from '@/lib/pg-targeted-tx';
import { verifyOfflineManagerPinDigest } from '@/lib/manager-pin';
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
import {
  applyPosReturnStockAndSpoilageInTx,
  computePreviouslyReturnedQtyForItem,
  resolveOrderItemGramsForReturn,
} from './return-restock.helper';

export function runPosReturnInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  if (!Array.isArray(db.posReturns)) db.posReturns = [];
  if (!Array.isArray(db.vipMembers)) db.vipMembers = [];
  if (!Array.isArray(db.posShifts)) db.posShifts = [];

  const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
  const maskShift = (s: PosShift | null) =>
    canSeeProfits ? s : sanitizeShiftForCashier(s, isBlindCloseEnabled);

  const cleanIdempKey =
    typeof body.clientIdempotencyKey === 'string' ? body.clientIdempotencyKey.trim() : '';
  if (cleanIdempKey) {
    const prior = lookupIdempotencyKey(db, cleanIdempKey);
    const existingRet =
      db.posReturns.find((r) => r.clientIdempotencyKey === cleanIdempKey) ||
      (prior
        ? db.posReturns.find(
            (r) => r.id === prior.referenceId || r.returnNumber === prior.referenceNumber
          )
        : undefined);
    if (existingRet) {
      const matchedOrder = db.orders.find(
        (o) => o.id === existingRet.orderId || o.orderNumber === existingRet.orderNumber
      );
      const shiftNow = resolveActiveShift(
        db.posShifts,
        body.registerId || matchedOrder?.registerId,
        body.shiftId,
        actor.username || actor.staffId
      );
      return {
        status: 200,
        payload: {
          success: true,
          deduplicated: true,
          returnRecord: existingRet,
          order: matchedOrder
            ? canSeeProfits
              ? matchedOrder
              : sanitizeOrderForCashier(matchedOrder)
            : undefined,
          activeShift: maskShift(shiftNow || null),
        },
      };
    }
  }

  if (actor.role === 'cashier') {
    const validOfflineDigest =
      Boolean(body.offlinePinDigest) && verifyOfflineManagerPinDigest(db, body.offlinePinDigest);
    if (!validOfflineDigest) {
      assertManagerPinOrAdmin(
        db,
        body.managerPin,
        actor,
        `اعتماد مرتجع فاتورة ${body.orderNumber || body.orderId || ''}`
      );
    }
  }

  const targetId = String(body.orderId || body.orderNumber || '').trim();
  const targetOrderNum = String(body.orderNumber || '').trim().toLowerCase();
  if (!targetId) {
    throw new CommandError('يرجى تحديد رقم الفاتورة المراد استرجاعها', 400);
  }
  const order = db.orders.find(
    (o) =>
      o.id === targetId ||
      o.orderNumber.toLowerCase() === targetId.toLowerCase() ||
      (targetOrderNum !== '' && o.orderNumber.toLowerCase() === targetOrderNum)
  );
  if (!order) {
    throw new CommandError(`الفاتورة «${targetId}» غير موجودة في السجل`, 404);
  }
  if (order.status === 'cancelled') {
    throw new CommandError('هذه الفاتورة ملغاة بالفعل ولا يمكن إجراء مرتجع إضافي عليها', 400);
  }

  const returnReasonStr = String(body.reason || '').trim();
  if (returnReasonStr.length < 2) {
    throw new CommandError('يرجى إدخال سبب الارتجاع (إلزامي قبل إتمام عملية الاسترجاع)', 400);
  }

  assertAccountingPeriodOpen(
    new Date().toISOString(),
    db.settings,
    `مرتجع مبيعات على الفاتورة #${order.orderNumber}`
  );

  const rawReturnItems: PosReturnItem[] = Array.isArray(body.items) ? body.items : [];
  if (rawReturnItems.length === 0) {
    throw new CommandError('يرجى تحديد صنف واحد على الأقل للاسترجاع', 400);
  }

  const alreadyReturned = Number(order.returnedAmountTotal || 0);
  const maxRefundable = Math.max(0, Math.round((order.total - alreadyReturned) * 100) / 100);
  if (maxRefundable <= 0) {
    throw new CommandError('تم استرجاع كامل قيمة هذه الفاتورة مسبقاً', 400);
  }

  const processedItems: PosReturnItem[] = [];
  const matchedOrigByProcessed: CartItem[] = [];
  let computedRefundTotal = 0;
  const netItemsPayable = Math.max(0, (order.total || 0) - (order.shippingCost || 0));
  const prorationRatio =
    (order.subtotal || 0) > 0 && netItemsPayable > 0 ? netItemsPayable / order.subtotal : 1;

  const resolveOrigGrams = (oi: CartItem) => resolveOrderItemGramsForReturn(db.products, oi);

  for (const ri of rawReturnItems) {
    const rQty = Math.max(0, Number(ri.returnQty) || 0);
    if (rQty <= 0) continue;
    const origItem = matchOrderItemForReturn(order.items, ri, resolveOrigGrams);
    if (!origItem) {
      throw new CommandError(
        `الصنف «${ri.productName || ri.productId}» غير موجود في الفاتورة الأصلية`,
        400
      );
    }
    const origGrams = resolveOrigGrams(origItem);
    const previouslyReturnedQty = computePreviouslyReturnedQtyForItem(order, origItem, origGrams);
    if (rQty + previouslyReturnedQty > origItem.quantity + 1e-6) {
      throw new CommandError(
        `الكمية المرتجعة (${rQty}) للصنف «${origItem.productName}» تتجاوز المتبقي القابل للاسترجاع (${Math.max(0, origItem.quantity - previouslyReturnedQty)})`,
        400
      );
    }

    const serverLineMax = Math.round(origItem.unitPrice * rQty * prorationRatio * 100) / 100;
    const clientLineRefund =
      typeof ri.refundAmount === 'number' && ri.refundAmount >= 0
        ? Math.round(ri.refundAmount * 100) / 100
        : serverLineMax;
    const lineRefund = Math.min(serverLineMax, clientLineRefund);
    const condition: 'restock' | 'damaged' = ri.condition === 'damaged' ? 'damaged' : 'restock';

    const prod = db.products.find((p) => p.id === origItem.productId);
    let resolvedGrams = ri.weightGrams || origItem.customWeightGrams;
    if (!resolvedGrams && prod) {
      const matchedW = getResolvedProductWeights(prod).find(
        (w) => w.id === origItem.weightId || w.label === origItem.weightLabel
      );
      resolvedGrams = matchedW?.weightGrams || matchedW?.grams || 250;
    }

    processedItems.push({
      cartItemId: origItem.cartItemId,
      productId: origItem.productId,
      productName: origItem.productName,
      returnQty: rQty,
      weightGrams: resolvedGrams,
      unitLabel: origItem.weightLabel,
      refundAmount: lineRefund,
      condition,
    });
    matchedOrigByProcessed.push(origItem);
    computedRefundTotal = Math.round((computedRefundTotal + lineRefund) * 100) / 100;
  }

  if (processedItems.length === 0) {
    throw new CommandError('يرجى إدخال كمية مرتجع صحيحة أكبر من صفر', 400);
  }

  const totalRefundAmount = Math.min(maxRefundable, computedRefundTotal);
  const refundMethod: PosReturnRecord['refundMethod'] =
    body.refundMethod === 'vip_wallet' ||
    body.refundMethod === 'original_electronic' ||
    body.refundMethod === 'credit_deduction'
      ? body.refundMethod
      : 'cash';

  const activeShift = resolveActiveShift(
    db.posShifts,
    body.registerId || order.registerId,
    body.shiftId,
    actor.username || actor.staffId
  );

  if (
    refundMethod === 'cash' &&
    !activeShift &&
    body.allowNoShiftRefund !== true
  ) {
    throw new CommandError(
      'يجب فتح وردية كاشير أولاً لرد المبلغ نقداً من الدرج، أو اختيار الرد لمحفظة العميل',
      400
    );
  }

  const processorUsername = (typeof body.processedByUsername === 'string' && body.processedByUsername.trim()) || actor.username || actor.staffId || 'cashier';
  const processorName = actor.displayName || actor.username || (typeof body.processedBy === 'string' && body.processedBy.trim()) || 'كاشير الفرع';
  applyPosReturnStockAndSpoilageInTx(db, order, processedItems, matchedOrigByProcessed, actor, processorName);

  const returnNumber = `RET-${1001 + db.posReturns.length}`;
  const taxRatio = order.total > 0 && order.taxAmount ? order.taxAmount / order.total : 0;
  const taxRefundAmount = Math.round(totalRefundAmount * taxRatio * 100) / 100;

  let vipCashbackClawbackAmount = 0;
  if (
    (order.vipCashbackEarned || 0) > 0 &&
    !order.vipCashbackPending &&
    order.vipCashbackAwarded !== false &&
    order.customerPhone
  ) {
    const vipCheck = validateEgyptianPhone(order.customerPhone);
    const vipPhone = vipCheck.isValid ? vipCheck.normalized : order.customerPhone;
    const vipMember = db.vipMembers.find((m) => m.phone === vipPhone);
    if (vipMember) {
      const clawback =
        Math.round(
          (order.vipCashbackEarned || 0) * (totalRefundAmount / Math.max(1, order.total)) * 100
        ) / 100;
      if (clawback > 0) {
        const currBal = Number(vipMember.pointsBalance ?? vipMember.walletBalance ?? 0);
        const actualClawback = Math.min(currBal, clawback);
        const nextBal = Math.max(0, Math.round((currBal - actualClawback) * 100) / 100);
        vipCashbackClawbackAmount = actualClawback;
        vipMember.pointsBalance = nextBal;
        vipMember.walletBalance = nextBal;
        vipMember.walletBalanceEgp = nextBal;
        if (!Array.isArray(vipMember.transactions)) vipMember.transactions = [];
        vipMember.transactions.unshift({
          id: `tx-ret-claw-${Date.now()}`,
          date: new Date().toISOString(),
          type: 'cashier_debit',
          amount: actualClawback,
          amountEgp: actualClawback,
          orderNumber: returnNumber,
          description: `تسوية استرداد كاش باك عن مرتجع الفاتورة #${order.orderNumber} (${returnNumber})`,
        });
      }
    }
  }

  if (refundMethod === 'cash' && activeShift) {
    const isSameShiftOrder = Boolean(order.shiftId && order.shiftId === activeShift.id);
    activeShift.cashReturnsTotal =
      Math.round(((activeShift.cashReturnsTotal || 0) + totalRefundAmount) * 100) / 100;
    if (isSameShiftOrder) {
      activeShift.totalRevenue = Math.max(
        0,
        Math.round((activeShift.totalRevenue - totalRefundAmount) * 100) / 100
      );
    }
    activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
    activeShift.expectedCashInDrawer = activeShift.expectedCash;
    if (isSameShiftOrder) {
      const returnedAsCartItems: CartItem[] = processedItems.map((ri) => ({
        cartItemId: `ret-${ri.productId}`,
        productId: ri.productId,
        productName: ri.productName,
        productImage: '',
        weightId: 'ret',
        weightLabel: ri.unitLabel || '',
        roastOption: '',
        unitPrice: ri.returnQty > 0 ? Math.round(ri.refundAmount / ri.returnQty) : 0,
        quantity: ri.returnQty,
      }));
      const revCupDelta = applyOrderPackagingDeltaToShift(
        activeShift,
        returnedAsCartItems,
        db.products,
        -1
      );
      if (revCupDelta < 0) {
        activeShift.cupsSoldCount = Math.max(0, (activeShift.cupsSoldCount || 0) + revCupDelta);
        activeShift.cupsExpectedRemaining = Math.max(
          0,
          (activeShift.cupsOpeningCount || 0) - activeShift.cupsSoldCount
        );
      }
    }
  } else if (refundMethod === 'cash' && !activeShift) {
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'out',
      category: 'sale_return_refund',
      amount: totalRefundAmount,
      referenceId: returnNumber,
      title: `رد نقدي من الخزينة لمرتجع الفاتورة #${order.orderNumber} (${returnNumber})`,
      recordedBy: processorName,
    });
  } else if (refundMethod === 'vip_wallet') {
    const phoneCheck = validateEgyptianPhone(body.customerPhone || order.customerPhone || '');
    const lookupPhone = phoneCheck.isValid ? phoneCheck.normalized : order.customerPhone;
    let member = db.vipMembers.find((m) => m.phone === lookupPhone);
    if (!member && phoneCheck.isValid) {
      const createdVip: VipMember = {
        id: `vip-${Date.now()}`,
        membershipCode: `VIP-${lookupPhone.slice(-4)}`,
        name: order.customerName || 'عميل الفرع',
        customerName: order.customerName || 'عميل الفرع',
        phone: lookupPhone,
        walletBalance: 0,
        pointsBalance: 0,
        totalSpent: 0,
        ordersCount: 0,
        tier: 'Gold VIP',
        joinedAt: new Date().toISOString(),
        transactions: [],
      };
      db.vipMembers.unshift(createdVip);
      member = createdVip;
    }
    if (!member) {
      throw new CommandError(
        'يرجى إدخال رقم هاتف مصري صحيح لإضافة قيمة المرتجع في محفظة العميل',
        400
      );
    }
    const nextBal =
      Math.round(((member.pointsBalance ?? member.walletBalance ?? 0) + totalRefundAmount) * 100) /
      100;
    member.pointsBalance = nextBal;
    member.walletBalance = nextBal;
    member.walletBalanceEgp = nextBal;
    member.transactions.unshift({
      id: `tx-ret-${Date.now()}`,
      date: new Date().toISOString(),
      type: 'cashier_credit',
      amount: totalRefundAmount,
      amountEgp: totalRefundAmount,
      orderNumber: returnNumber,
      description: `إضافة قيمة مرتجع الفاتورة #${order.orderNumber} (${returnNumber})`,
    });
  } else if (refundMethod === 'credit_deduction') {
    const member = db.vipMembers.find((m) => m.phone === order.customerPhone);
    if (member) {
      member.creditBalanceDue = Math.max(
        0,
        Math.round(((member.creditBalanceDue || 0) - totalRefundAmount) * 100) / 100
      );
      if (!Array.isArray(member.creditTransactions)) member.creditTransactions = [];
      member.creditTransactions.unshift({
        id: `cr-ret-${Date.now()}`,
        date: new Date().toISOString(),
        type: 'return_deduction',
        amount: totalRefundAmount,
        orderNumber: order.orderNumber,
        recordedBy: processorName,
        notes: `خصم مرتجع #${returnNumber} من مديونية الفاتورة الآجلة`,
      });
    }
    if (typeof order.creditDueAmount === 'number') {
      order.creditDueAmount = Math.max(
        0,
        Math.round((order.creditDueAmount - totalRefundAmount) * 100) / 100
      );
    }
  } else if (refundMethod === 'original_electronic') {
    let targetAccount = paymentMethodToTreasuryAccount(order.paymentMethod);
    if (!targetAccount && order.paymentMethod === 'split' && Array.isArray(order.paymentSplits)) {
      const elecSplit = order.paymentSplits.find((sp) =>
        Boolean(paymentMethodToTreasuryAccount(sp.method))
      );
      targetAccount = paymentMethodToTreasuryAccount(elecSplit?.method);
    }
    recordTreasuryTransaction(db, {
      accountId: targetAccount || 'instapay_bank',
      direction: 'out',
      category: 'electronic_settlement',
      amount: totalRefundAmount,
      referenceId: returnNumber,
      title: `رد إلكتروني لمرتجع الفاتورة #${order.orderNumber} (${returnNumber})`,
      recordedBy: processorName,
    });
  }

  const returnRecord: PosReturnRecord = {
    id: `ret-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    returnNumber,
    orderId: order.id,
    orderNumber: order.orderNumber,
    shiftId: activeShift?.id,
    registerId: activeShift?.registerId || order.registerId || 'reg-1',
    refundMethod,
    totalRefundAmount,
    taxRefundAmount: taxRefundAmount > 0 ? taxRefundAmount : undefined,
    items: processedItems,
    reason: returnReasonStr,
    processedBy: processorName,
    processedByUsername: processorUsername,
    createdAt: typeof body.createdAt === 'string' && body.createdAt ? body.createdAt : new Date().toISOString(),
    clientIdempotencyKey: cleanIdempKey || undefined,
  };

  order.returnedAmountTotal = Math.round((alreadyReturned + totalRefundAmount) * 100) / 100;
  order.lastReturnedByUsername = processorUsername;
  order.lastReturnedByDisplayName = processorName;
  if (!Array.isArray(order.returnRecords)) order.returnRecords = [];
  order.returnRecords.unshift(returnRecord);
  db.posReturns.unshift(returnRecord);

  if (cleanIdempKey) {
    registerIdempotencyKey(db, cleanIdempKey, {
      referenceId: returnRecord.id,
      referenceNumber: returnRecord.returnNumber,
      scope: 'pos_return',
    });
  }

  let restockedCogsVal = 0;
  let damagedCogsVal = 0;
  for (let i = 0; i < processedItems.length; i++) {
    const pi = processedItems[i];
    const oi = matchedOrigByProcessed[i];
    const unitCogs =
      typeof oi?.rawCostEgp === 'number' && oi.rawCostEgp > 0
        ? oi.rawCostEgp
        : pi.returnQty > 0
          ? (pi.refundAmount / pi.returnQty) * 0.65
          : 0;
    if (pi.condition === 'restock') restockedCogsVal += unitCogs * pi.returnQty;
    else damagedCogsVal += unitCogs * pi.returnQty;
  }

  postSaleReturnJournal(
    db,
    order,
    returnRecord,
    restockedCogsVal,
    damagedCogsVal,
    processorName,
    {
      fromMainSafe: !activeShift,
      vipCashbackClawback: vipCashbackClawbackAmount,
    }
  );

  appendAuditLog(db, {
    action: 'pos_return',
    actorUsername: actor.username || 'cashier',
    actorDisplayName: processorName,
    actorRole: actor.role || 'cashier',
    targetType: 'order',
    targetId: order.id,
    summary: `مرتجع مبيعات #${returnNumber} على الفاتورة #${order.orderNumber} بقيمة ${totalRefundAmount} ج.م (${refundMethod}) — السبب: ${returnReasonStr}`,
    afterValue: returnRecord,
    ipAddress: actor.clientIp,
  });

  return {
    status: 201,
    payload: {
      success: true,
      returnRecord,
      order: canSeeProfits ? order : sanitizeOrderForCashier(order),
      activeShift: maskShift(activeShift || null),
    },
  };
}
