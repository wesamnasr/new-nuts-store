/**
 * POS Checkout Validation, PIN Override & Pricing Helper (`src/core/commands/sale-pos-checkout.helper.ts`)
 * Extracted from `execute-sale.ts` so every command module stays strictly <= 500 lines.
 */

import type {
  CartItem,
  DatabaseSchema,
  PaymentMethod,
  PosOrderType,
  PosPaymentSplit,
  PosShift,
  VipMember,
} from '@/types/store';
import { getResolvedProductWeights, isUnitProduct } from '@/lib/pricing';
import { validateCoupon } from '@/lib/validation';
import { getSafeImageUrl } from '@/lib/defaults';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import { getConfiguredRegisters, resolveActiveShift } from '@/services/pos/shift-helpers.service';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
  assertManagerPinOrAdmin,
} from './pipeline';
import { resolvePosItemServerValuation } from './sale-items.helper';
import { resolvePosPaymentVipAndCreditInTx } from './sale-pos-vip-credit.helper';

export interface PreparedPosSale {
  nowIso: string;
  activeShift: PosShift;
  orderNumber: string;
  posOrderType: PosOrderType;
  isWhatsappOnline: boolean;
  isPhoneDeliveryCod: boolean;
  customerPhone: string;
  customerName: string;
  verifiedItems: CartItem[];
  subtotal: number;
  rawCostTotal: number;
  discountAmount: number;
  extraManualDiscount: number;
  isCashierManualDiscount: boolean;
  manualDiscountReason?: string;
  manualDiscountApprovedBy?: string;
  appliedCouponCode?: string;
  shippingCost: number;
  taxBreakdown: ReturnType<typeof calculateOrderTaxBreakdown>;
  finalTotal: number;
  cashTendered: number;
  changeDue: number;
  netProfitEgp: number;
  paymentMethod: PaymentMethod;
  rawSplits: PosPaymentSplit[];
  creditPortion: number;
  vipWalletRedeemed: number;
  vipCashbackEarned: number;
  updatedVipMember: VipMember | null;
  outOfStockOverrideRequested: boolean;
  depletedItemsNames: string[];
}

export function validateAndPreparePosSale(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): PreparedPosSale {
  const nowIso = new Date().toISOString();
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  assertAccountingPeriodOpen(nowIso, db.settings, 'إصدار فاتورة مبيعات كاشير');

  if (!Array.isArray(db.posShifts)) db.posShifts = [];
  const posRegisters = getConfiguredRegisters(db.settings?.posRegisters);
  const posWorkMode = db.settings?.posWorkMode === 'shift' ? 'shift' : 'daily';
  let activeShift = resolveActiveShift(
    db.posShifts,
    body.registerId,
    body.shiftId,
    actor.username || actor.staffId
  );
  if (!activeShift) {
    if (posWorkMode === 'shift') {
      throw new CommandError(
        'نظام الورديات مفعّل — لا يمكن البيع قبل فتح وردية باسم الموظف والمبلغ الافتتاحي وكلمة المرور.',
        400,
        { requiresOpenShift: true }
      );
    }
    const regId =
      typeof body.registerId === 'string' && body.registerId.trim()
        ? body.registerId.trim()
        : 'reg-1';
    const matchedReg = posRegisters.find((r) => r.id === regId);
    const autoDailyShift: PosShift = {
      id: `shift-daily-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      shiftNumber: `DAY-${101 + db.posShifts.length}`,
      registerId: regId,
      registerName: matchedReg?.name || 'ماكينة كاشير 1 (الرئيسية)',
      cashierId: actor.username || actor.staffId || 'daily',
      cashierName: actor.displayName || actor.username || 'العمل اليومي المباشر',
      shiftPeriod: 'وردية اليوم الكامل',
      status: 'open',
      startingCash: 0,
      openingCash: 0,
      cashSales: 0,
      cashSalesTotal: 0,
      cashReturnsTotal: 0,
      creditSalesTotal: 0,
      debtCollectionsCashTotal: 0,
      riderCodSettledTotal: 0,
      cashDropTotal: 0,
      cashTopupTotal: 0,
      cashMovements: [],
      cardSales: 0,
      cardSalesTotal: 0,
      vodafoneCashTotal: 0,
      instapayTotal: 0,
      vipRedeemedTotal: 0,
      vipCashbackIssuedTotal: 0,
      expenses: 0,
      expensesTotal: 0,
      expectedCash: 0,
      expectedCashInDrawer: 0,
      ordersCount: 0,
      totalRevenue: 0,
      totalRawCost: 0,
      totalNetProfit: 0,
      startTime: nowIso,
      openedAt: nowIso,
    };
    db.posShifts.unshift(autoDailyShift);
    activeShift = autoDailyShift;
  }

  const rawItems: CartItem[] = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new CommandError('فاتورة الكاشير فارغة، يرجى إضافة صنف واحد على الأقل', 400);
  }

  for (const item of rawItems) {
    if (
      item.productId &&
      !item.productId.startsWith('flash-promo-') &&
      !item.isPartitionedBox &&
      !item.isCustomMix &&
      !item.isCoffeeBlend
    ) {
      const prod = db.products.find((p) => p.id === item.productId);
      if (prod && prod.showInPos === false) {
        throw new CommandError('المنتج غير مصرح ببيعه عبر الكاشير', 400);
      }
    }
    if (item.isPartitionedBox && Array.isArray(item.partitionedSlots)) {
      for (const slot of item.partitionedSlots) {
        const slotProd = db.products.find((p) => p.id === slot.productId);
        if (slotProd && slotProd.showInPos === false) {
          throw new CommandError('المنتج غير مصرح ببيعه عبر الكاشير', 400);
        }
      }
    }
    if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
      for (const b of item.customBreakdown) {
        const bProd = db.products.find((p) => p.id === b.productId);
        if (bProd && bProd.showInPos === false) {
          throw new CommandError('المنتج غير مصرح ببيعه عبر الكاشير', 400);
        }
      }
    }
  }

  const globalAllowOutOfStockSale = db.settings?.allowOutOfStockSale === true;
  const outOfStockOverrideRequested =
    globalAllowOutOfStockSale || body.allowOutOfStockOverride === true;
  const depletedItemsNames: string[] = [];
  const requestedStockByProduct = new Map<string, number>();

  for (const item of rawItems) {
    if (
      item.productId &&
      !item.productId.startsWith('flash-promo-') &&
      !item.productId.startsWith('blend-') &&
      !item.productId.startsWith('single-') &&
      item.productId !== 'custom-coffee-blend' &&
      !item.isPartitionedBox &&
      !item.isCustomMix &&
      !item.isCoffeeBlend
    ) {
      const prod = db.products.find((p) => p.id === item.productId);
      if (!prod) continue;
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      let itemReqStock = qty;
      if (!isUnitProduct(prod)) {
        const resolvedVars = getResolvedProductWeights(prod);
        const matchedW =
          resolvedVars.find((w) => w.id === item.weightId || w.label === item.weightLabel) ||
          prod.weights?.find((w) => w.id === item.weightId || w.label === item.weightLabel);
        const grams = Number(
          item.customWeightGrams || matchedW?.weightGrams || matchedW?.grams || 250
        );
        itemReqStock = Math.round(((grams * qty) / 1000) * 1000) / 1000;
      }
      requestedStockByProduct.set(
        prod.id,
        Math.round(((requestedStockByProduct.get(prod.id) || 0) + itemReqStock) * 1000) / 1000
      );
    }
  }

  for (const [prodId, requestedQty] of requestedStockByProduct.entries()) {
    const prod = db.products.find((p) => p.id === prodId);
    if (!prod) continue;
    const availableStock = typeof prod.stockKg === 'number' ? Math.max(0, prod.stockKg) : 0;
    const isOut = prod.inStock === false || availableStock <= 0;
    const isInsufficient = requestedQty > availableStock + 0.001;
    if (isOut || isInsufficient) {
      depletedItemsNames.push(prod.name);
      if (!globalAllowOutOfStockSale && body.allowOutOfStockOverride !== true) {
        const unitTxt = isUnitProduct(prod) ? prod.unitLabel?.trim() || 'قطعة' : 'كجم';
        const errorMsg = isOut
          ? `عذراً، الصنف «${prod.name}» نافد تماماً من المخزون (الرصيد: 0 ${unitTxt}). يرجى مراجعة الرف أو تفعيل التجاوز الإداري.`
          : `عذراً، الكمية المطلوبة من «${prod.name}» (${requestedQty} ${unitTxt}) تتجاوز الرصيد المتاح بالمخزون (${availableStock} ${unitTxt}). يرجى تعديل الكمية أو التجاوز بكود المدير.`;
        throw new CommandError(errorMsg, 400, {
          outOfStockProductName: prod.name,
          availableStock,
          requestedStock: requestedQty,
          requiresManagerPinForOverride: true,
        });
      }
    }
  }

  if (
    !globalAllowOutOfStockSale &&
    outOfStockOverrideRequested &&
    depletedItemsNames.length > 0 &&
    !canSeeProfits
  ) {
    assertManagerPinOrAdmin(
      db,
      body.managerPin,
      actor,
      `تجاوز بيع صنف نافد (${depletedItemsNames.join('، ')})`,
      { requiresManagerPinForOverride: true }
    );
  }

  let subtotal = 0;
  let rawCostTotal = 0;
  const verifiedItems: CartItem[] = [];
  for (const item of rawItems) {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const prod = db.products.find((p) => p.id === item.productId);
    const valuation = resolvePosItemServerValuation(db, item, canSeeProfits);
    if (valuation.error) throw new CommandError(valuation.error, 400);
    subtotal = Math.round((subtotal + valuation.unitPrice * qty) * 100) / 100;
    rawCostTotal = Math.round((rawCostTotal + valuation.unitRawCost * qty) * 100) / 100;
    verifiedItems.push({
      ...item,
      productImage: getSafeImageUrl(item.productImage || prod?.image),
      unitPrice: valuation.unitPrice,
      quantity: qty,
      rawCostEgp: valuation.unitRawCost,
    });
  }

  let couponDiscount = 0;
  let appliedCouponCode: string | undefined;
  if (typeof body.couponCode === 'string' && body.couponCode.trim()) {
    const cleanCode = body.couponCode.trim().toUpperCase();
    const matchedCoupon = (db.coupons || []).find((c) => c.code.toUpperCase() === cleanCode);
    const validation = validateCoupon(matchedCoupon, subtotal);
    if (!validation.isValid) throw new CommandError(validation.error || 'كود الكوبون غير صالح', 400);
    couponDiscount = validation.discountAmount;
    appliedCouponCode = matchedCoupon!.code;
    matchedCoupon!.usedCount = (matchedCoupon!.usedCount || 0) + 1;
  }

  const rawManualDiscount = Math.max(0, Math.round(Number(body.discountAmount) || 0));
  const extraManualDiscount =
    couponDiscount > 0 && rawManualDiscount === couponDiscount ? 0 : Math.max(0, rawManualDiscount);
  const isCashierManualDiscount =
    extraManualDiscount > 0 && !(couponDiscount > 0 && rawManualDiscount === couponDiscount);

  let manualDiscountApprovedBy: string | undefined;
  const manualDiscountReason =
    typeof body.manualDiscountReason === 'string' && body.manualDiscountReason.trim()
      ? body.manualDiscountReason.trim().slice(0, 120)
      : undefined;

  if (isCashierManualDiscount) {
    if (!canSeeProfits) {
      assertManagerPinOrAdmin(
        db,
        body.managerPin,
        actor,
        `خصم استثنائي بقيمة ${extraManualDiscount} ج.م`,
        { requiresManagerPinForDiscount: true }
      );
      manualDiscountApprovedBy = 'كود المدير السري';
    } else {
      manualDiscountApprovedBy = actor.displayName || actor.username || 'المدير العام';
    }
  }

  const discountAmount = Math.max(
    0,
    Math.min(
      subtotal,
      couponDiscount > 0 && rawManualDiscount === couponDiscount
        ? couponDiscount
        : couponDiscount + rawManualDiscount
    )
  );
  const shippingCost = Math.max(0, Math.round(Number(body.shippingCost) || 0));
  const taxBreakdown = calculateOrderTaxBreakdown(
    verifiedItems,
    db.products,
    discountAmount,
    db.settings
  );
  const totalBeforeWallet = Math.max(
    0,
    Math.round((subtotal - discountAmount + shippingCost + taxBreakdown.totalAddition) * 100) / 100
  );

  const paymentMethod: PaymentMethod = (
    String(body.paymentMethod || 'cod') === 'cash' ? 'cod' : body.paymentMethod || 'cod'
  ) as PaymentMethod;
  const rawSplits: PosPaymentSplit[] = Array.isArray(body.paymentSplits)
    ? body.paymentSplits
        .map((sp: PosPaymentSplit) => ({
          method: (String(sp.method) === 'cash' ? 'cod' : sp.method) as PosPaymentSplit['method'],
          amount: Math.max(0, Math.round((Number(sp.amount) || 0) * 100) / 100),
          reference: sp.reference?.trim() || undefined,
        }))
        .filter((sp: PosPaymentSplit) => sp.amount > 0)
    : [];

  const requireElecRef = db.settings.requireElectronicPaymentRef !== false;
  if (
    requireElecRef &&
    (paymentMethod === 'vodafone_cash' || paymentMethod === 'instapay') &&
    (!body.paymentReference || !String(body.paymentReference).trim())
  ) {
    throw new CommandError(
      'يرجى إدخال رقم العملية المرجعي لتحويل فودافون كاش أو إنستاباي قبل إصدار الفاتورة',
      400
    );
  }
  if (requireElecRef && paymentMethod === 'split') {
    const missingSplitRef = rawSplits.find(
      (sp) =>
        (sp.method === 'vodafone_cash' || sp.method === 'instapay') &&
        !sp.reference &&
        !String(body.paymentReference || '').trim()
    );
    if (missingSplitRef) {
      throw new CommandError(
        'يرجى إدخال الرقم المرجعي للجزء الإلكتروني (فودافون كاش / إنستاباي) في الدفع المقسم',
        400
      );
    }
  }

  const vipAndCredit = resolvePosPaymentVipAndCreditInTx({
    db,
    actor,
    body,
    nowIso,
    subtotal,
    discountAmount,
    totalBeforeWallet,
    paymentMethod,
    rawSplits,
  });

  const netRevenueExTax = taxBreakdown.taxEnabled
    ? vipAndCredit.finalTotal - taxBreakdown.taxAmount
    : vipAndCredit.finalTotal;
  const netProfitEgp = Math.round(netRevenueExTax - shippingCost - rawCostTotal);

  return {
    nowIso,
    activeShift,
    ...vipAndCredit,
    verifiedItems,
    subtotal,
    rawCostTotal,
    discountAmount,
    extraManualDiscount,
    isCashierManualDiscount,
    manualDiscountReason,
    manualDiscountApprovedBy,
    appliedCouponCode,
    shippingCost,
    taxBreakdown,
    netProfitEgp,
    paymentMethod,
    rawSplits,
    outOfStockOverrideRequested,
    depletedItemsNames,
  };
}
