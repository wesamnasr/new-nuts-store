import { CartItem, DatabaseSchema, FlashPromotion, Order, PosShift, Product } from '@/types/store';
import { validateEgyptianPhone } from './validation';
import { applyOrderPackagingDeltaToShift } from './packaging-custody';
import { applyStockMovement } from './inventory-ledger';
import { reverseJournalEntriesForReference } from './journal-engine';
import { reverseOrderDirectTreasury } from './treasury';
import { resolveCoffeeBlendDeductions } from './pos-coffee-catalog';
import { getResolvedProductWeights } from './pricing';

function normalizePhone(phone: string): string {
  const res = validateEgyptianPhone(phone);
  return res.isValid ? res.normalized : phone.trim();
}

function isCupProductLocal(prod?: Product): boolean {
  if (!prod) return false;
  return (
    prod.categoryId === 'cat-coffee-bar' ||
    prod.categoryId === 'cat-quick-cups' ||
    prod.unitLabel === 'كوب' ||
    prod.unitLabel === 'كوباية'
  );
}

function countCupsInOrder(
  items: CartItem[],
  products: Product[],
  promotions: FlashPromotion[]
): number {
  let count = 0;
  for (const item of items || []) {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    if (
      (item.isFlashPromo && item.flashPromoId) ||
      (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-'))
    ) {
      const promoId =
        item.flashPromoId ||
        (typeof item.productId === 'string' ? item.productId.replace('flash-promo-', '') : '');
      const matchedPromo = (promotions || []).find((p) => p.id === promoId);
      if (matchedPromo && Array.isArray(matchedPromo.items)) {
        for (const pi of matchedPromo.items) {
          const piProd = products.find((p) => p.id === pi.productId);
          if (isCupProductLocal(piProd)) {
            count += qty * Math.max(1, Math.floor(Number(pi.quantity) || 1));
          }
        }
        continue;
      }
    }
    const prod = products.find((p) => p.id === item.productId);
    if (isCupProductLocal(prod)) {
      count += qty;
    }
  }
  return count;
}

function recomputeShiftExpectedCash(shift: PosShift): void {
  const starting = Number(shift.startingCash ?? shift.openingCash ?? 0);
  const cash = Number(shift.cashSales ?? shift.cashSalesTotal ?? 0);
  const settledCod = Number(shift.riderCodSettledTotal ?? 0);
  const debtCash = Number(shift.debtCollectionsCashTotal ?? 0);
  const topups = Number(shift.cashTopupTotal ?? 0);
  const drops = Number(shift.cashDropTotal ?? 0);
  const cashReturns = Number(shift.cashReturnsTotal ?? 0);
  const exp = Number(shift.expenses ?? shift.expensesTotal ?? 0);
  const expected = Math.max(
    0,
    Math.round((starting + cash + settledCod + debtCash + topups - drops - cashReturns - exp) * 100) / 100
  );
  shift.expectedCash = expected;
  shift.expectedCashInDrawer = expected;
}

function syncOrderWithShift(db: DatabaseSchema, order: Order, sign: 1 | -1): void {
  if (!order.shiftId || !Array.isArray(db.posShifts)) return;
  const shift = db.posShifts.find((s) => s.id === order.shiftId);
  if (!shift) return;

  const total = Number(order.total) || 0;
  const rawCost = Number(order.rawCostTotal) || 0;
  const netProfit = Number(order.netProfitEgp) || 0;
  const vipRedeemed = Number(order.vipWalletRedeemed ?? order.vipRedeemedAmount ?? 0) || 0;
  const vipEarned = Number(order.vipCashbackEarned ?? 0) || 0;
  const isUnpaidPhoneDeliveryCod =
    (order.posOrderType === 'phone_delivery' || order.posOrderType === 'whatsapp_online') &&
    (order.paymentMethod === 'cod' ||
      (order.paymentMethod === 'split' &&
        Array.isArray(order.paymentSplits) &&
        order.paymentSplits.some((s) => s.method === 'cod')));

  shift.ordersCount = Math.max(0, (shift.ordersCount || 0) + sign);
  shift.totalRevenue = Math.max(0, Math.round(((shift.totalRevenue || 0) + sign * total) * 100) / 100);
  shift.totalRawCost = Math.max(0, Math.round(((shift.totalRawCost || 0) + sign * rawCost) * 100) / 100);
  shift.totalNetProfit = Math.round(((shift.totalNetProfit || 0) + sign * netProfit) * 100) / 100;
  shift.vipRedeemedTotal = Math.max(
    0,
    Math.round(((shift.vipRedeemedTotal || 0) + sign * vipRedeemed) * 100) / 100
  );
  shift.vipCashbackIssuedTotal = Math.max(
    0,
    Math.round(((shift.vipCashbackIssuedTotal || 0) + sign * vipEarned) * 100) / 100
  );

  const adjustBucket = (method: string, amount: number) => {
    if (!amount) return;
    const delta = sign * amount;
    if (method === 'cod' || method === 'cash') {
      if (isUnpaidPhoneDeliveryCod) return;
      shift.cashSales = Math.max(0, Math.round(((shift.cashSales || 0) + delta) * 100) / 100);
      shift.cashSalesTotal = Math.max(0, Math.round(((shift.cashSalesTotal || 0) + delta) * 100) / 100);
    } else if (method === 'card') {
      shift.cardSales = Math.max(0, Math.round(((shift.cardSales || 0) + delta) * 100) / 100);
      shift.cardSalesTotal = Math.max(0, Math.round(((shift.cardSalesTotal || 0) + delta) * 100) / 100);
    } else if (method === 'vodafone_cash') {
      shift.vodafoneCashTotal = Math.max(0, Math.round(((shift.vodafoneCashTotal || 0) + delta) * 100) / 100);
    } else if (method === 'instapay') {
      shift.instapayTotal = Math.max(0, Math.round(((shift.instapayTotal || 0) + delta) * 100) / 100);
    } else if (method === 'credit') {
      shift.creditSalesTotal = Math.max(0, Math.round(((shift.creditSalesTotal || 0) + delta) * 100) / 100);
    }
  };

  if (order.paymentMethod === 'split' && Array.isArray(order.paymentSplits)) {
    for (const sp of order.paymentSplits) {
      adjustBucket(sp.method, Number(sp.amount) || 0);
    }
  } else {
    adjustBucket(order.paymentMethod, total);
  }

  const cups = countCupsInOrder(
    order.items || [],
    db.products || [],
    db.promotions || db.flashPromotions || []
  );
  if (cups > 0) {
    shift.cupsSoldCount = Math.max(0, (shift.cupsSoldCount || 0) + sign * cups);
    shift.cupsExpectedRemaining = Math.max(0, (shift.cupsOpeningCount || 0) - shift.cupsSoldCount);
  }
  applyOrderPackagingDeltaToShift(shift, order.items || [], db.products || [], sign, db.bomRecipes);

  recomputeShiftExpectedCash(shift);
}

/**
 * Releases pending COD VIP cashback into the customer's spendable wallet atomically
 * once an online COD order is confirmed as delivered.
 */
export function awardPendingVipCashback(db: DatabaseSchema, order: Order): number {
  if (!order || !order.vipCashbackPending || order.vipCashbackAwarded || order.status === 'cancelled') {
    return 0;
  }

  const earned = Math.max(0, Number(order.vipCashbackEarned || 0));
  if (earned <= 0) {
    order.vipCashbackPending = false;
    order.vipCashbackAwarded = true;
    return 0;
  }

  const cleanPhone = normalizePhone(order.customerPhone || '');
  if (cleanPhone && Array.isArray(db.vipMembers)) {
    const member = db.vipMembers.find((m) => normalizePhone(m.phone) === cleanPhone);
    if (member) {
      const currentBal =
        typeof member.pointsBalance === 'number'
          ? member.pointsBalance
          : member.walletBalance || 0;
      const nextBal = Math.round((currentBal + earned) * 100) / 100;
      member.pointsBalance = nextBal;
      member.walletBalance = nextBal;
      member.walletBalanceEgp = nextBal;
      if (!Array.isArray(member.transactions)) member.transactions = [];
      member.transactions.unshift({
        id: `vip-tx-deliver-${Date.now()}`,
        type: 'earned',
        amount: earned,
        amountEgp: earned,
        orderNumber: order.orderNumber,
        description: `اعتماد كاش باك VIP بعد تسليم الطلب #${order.orderNumber}`,
        date: new Date().toISOString(),
      });
    }
  }

  order.vipCashbackPending = false;
  order.vipCashbackAwarded = true;
  return earned;
}

function parseGramsFromLabel(label?: string): number {
  if (!label) return 250;
  const normalized = label.trim().toLowerCase();
  if (normalized.includes('كيلو') && !normalized.includes('نصف') && !normalized.includes('ربع')) {
    const match = normalized.match(/(\d+(\.\d+)?)/);
    return match ? Number(match[1]) * 1000 : 1000;
  }
  if (normalized.includes('نصف كيلو') || normalized.includes('500')) return 500;
  if (normalized.includes('ربع كيلو') || normalized.includes('250')) return 250;
  if (normalized.includes('ثمن كيلو') || normalized.includes('125')) return 125;
  const numMatch = normalized.match(/(\d+)/);
  if (numMatch) {
    const val = Number(numMatch[1]);
    return val <= 10 ? val * 1000 : val;
  }
  return 250;
}

/**
 * Computes the exact stock consumption in kilograms per product ID for a given order.
 */
export function computeOrderStockConsumptionKg(
  db: DatabaseSchema,
  order: Order
): Record<string, number> {
  const consumption: Record<string, number> = {};
  const addKg = (productId: string | undefined, grams: number) => {
    if (!productId || !Number.isFinite(grams) || grams <= 0) return;
    const kg = grams / 1000;
    consumption[productId] = Math.round(((consumption[productId] || 0) + kg) * 1000) / 1000;
  };

  for (const item of order.items || []) {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));

    if (item.isPartitionedBox && Array.isArray(item.partitionedSlots)) {
      for (const slot of item.partitionedSlots) {
        const defaultSlotGrams = item.partitionedBoxSize === 'roqan_4' ? 100 : 125;
        const slotGrams =
          Number(slot.slotGrams || (slot as { weightGrams?: number }).weightGrams) > 0
            ? Number(slot.slotGrams || (slot as { weightGrams?: number }).weightGrams)
            : defaultSlotGrams;
        addKg(slot.productId, slotGrams * qty);
      }
      continue;
    }

    if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
      const cap = Number(item.boxCapacityGrams) || 500;
      for (const portion of item.customBreakdown) {
        const portionGrams =
          Number(portion.weightGrams) > 0
            ? Number(portion.weightGrams)
            : (cap * (Number(portion.percentage) || 0)) / 100;
        addKg(portion.productId, portionGrams * qty);
      }
      continue;
    }

    const addBomConsumption = (parentProductId: string, qtyCount: number) => {
      const bomRecipe = (db.bomRecipes || []).find((r) => r.parentProductId === parentProductId);
      if (!bomRecipe || !Array.isArray(bomRecipe.ingredients)) return;
      for (const ing of bomRecipe.ingredients) {
        const rawProd = db.products.find((p) => p.id === ing.rawProductId);
        if (!rawProd || rawProd.id === parentProductId) continue;
        const gramsEquiv =
          ing.isUnitRaw || rawProd.sellingMode === 'unit'
            ? (Number(ing.deductGramsOrUnits) || 0) * 1000 * qtyCount
            : (Number(ing.deductGramsOrUnits) || 0) * qtyCount;
        addKg(rawProd.id, gramsEquiv);
      }
    };

    if (
      item.isCoffeeBlend ||
      String(item.productId || '').startsWith('blend-') ||
      String(item.productId || '').startsWith('single-') ||
      item.productId === 'custom-coffee-blend'
    ) {
      for (const { product: coffeeProd, grams } of resolveCoffeeBlendDeductions(db, item, qty)) {
        addKg(coffeeProd.id, grams);
        addBomConsumption(coffeeProd.id, qty);
      }
      continue;
    }

    if (
      (item.isFlashPromo && item.flashPromoId) ||
      (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-'))
    ) {
      const promoId =
        item.flashPromoId ||
        (typeof item.productId === 'string' ? item.productId.replace('flash-promo-', '') : '');
      const promoList = db.flashPromotions || db.promotions || [];
      const promo = promoList.find((fp) => fp.id === promoId);
      if (promo && Array.isArray(promo.items) && promo.items.length > 0) {
        for (const fpItem of promo.items) {
          const itemGrams = (Number(fpItem.weightGrams) || 250) * (Number(fpItem.quantity) || 1);
          addKg(fpItem.productId, itemGrams * qty);
        }
        continue;
      }
    }

    if (item.productId) {
      const prod = db.products.find((p) => p.id === item.productId);
      if (prod) {
        if (prod.sellingMode === 'unit') {
          const matchedUnit = prod.weights?.find((w) => w.id === item.weightId || w.label === item.weightLabel);
          const units = matchedUnit?.unitsCount || (matchedUnit?.weightGrams ? Math.max(1, Math.round(matchedUnit.weightGrams / 1000)) : 1);
          addKg(prod.id, units * 1000 * qty);
          addBomConsumption(prod.id, qty);
          continue;
        }
        let weightGrams = Number(item.customWeightGrams) || 0;
        if (weightGrams <= 0 && item.weightId) {
          const matchedWeight =
            getResolvedProductWeights(prod).find((w) => w.id === item.weightId) ||
            prod.weights.find((w) => w.id === item.weightId);
          if (matchedWeight) {
            weightGrams = matchedWeight.weightGrams;
          }
        }
        if (weightGrams <= 0) {
          weightGrams = parseGramsFromLabel(item.weightLabel);
        }
        addKg(prod.id, weightGrams * qty);
        addBomConsumption(prod.id, qty);
      }
    }
  }

  return consumption;
}

/**
 * Atomically reverses stock depletion, VIP wallet redemption/cashback, and coupon usage
 * when an order is cancelled or deleted before cancellation.
 * Safe against double-execution via `order.inventoryReversed`.
 */
export function reverseOrderEffects(
  db: DatabaseSchema,
  order: Order,
  options?: { skipShiftSync?: boolean }
): void {
  if (!order || order.inventoryReversed) {
    return;
  }

  // 1. Restore physical product stock via immutable stock ledger (including BOM raw materials & warehouse mirror)
  const consumption = computeOrderStockConsumptionKg(db, order);
  const whId = order.warehouseId || 'wh-pos';
  for (const [prodId, consumedKg] of Object.entries(consumption)) {
    const product = db.products.find((p) => p.id === prodId);
    if (product) {
      applyStockMovement(db, {
        product,
        warehouseId: whId,
        movementType: 'order_cancel_in',
        qtyDelta: consumedKg,
        referenceType: 'order',
        referenceId: order.orderNumber || order.id,
        actorUsername: 'system',
        notes: `استرداد مخزون لإلغاء الطلب #${order.orderNumber}`,
      });
    }
  }

  // 2. Reverse VIP wallet redemption, earned cashback (only if already awarded) & unpaid credit debt
  const cleanPhone = normalizePhone(order.customerPhone || '');
  if (cleanPhone && Array.isArray(db.vipMembers)) {
    const member = db.vipMembers.find(
      (m) => normalizePhone(m.phone) === cleanPhone
    );
    if (member) {
      const redeemed = Math.max(
        0,
        Number(order.vipWalletRedeemed ?? order.vipRedeemedAmount ?? 0) || 0
      );
      const cashbackWasAwarded = !order.vipCashbackPending && order.vipCashbackAwarded !== false;
      const earnedToClawback = cashbackWasAwarded
        ? Math.max(0, Number(order.vipCashbackEarned ?? 0) || 0)
        : 0;
      const currentBal =
        typeof member.pointsBalance === 'number'
          ? member.pointsBalance
          : member.walletBalance || 0;

      const updatedBal = Math.max(
        0,
        Math.round((currentBal + redeemed - earnedToClawback) * 100) / 100
      );
      member.pointsBalance = updatedBal;
      member.walletBalance = updatedBal;
      member.walletBalanceEgp = updatedBal;
      member.totalSpent = Math.max(
        0,
        Math.round(((member.totalSpent || 0) - (order.total || 0)) * 100) / 100
      );
      member.ordersCount = Math.max(0, (member.ordersCount || 1) - 1);
      member.tier = member.totalSpent >= 2000 ? 'Royal Platinum' : 'Gold VIP';

      if (redeemed > 0 || earnedToClawback > 0) {
        member.transactions = [
          {
            id: `vip-rev-${Date.now()}`,
            date: new Date().toISOString(),
            type: 'cashier_credit',
            amount: redeemed - earnedToClawback,
            amountEgp: redeemed - earnedToClawback,
            orderNumber: order.orderNumber,
            description: `تسوية إلغاء الطلب رقم ${order.orderNumber}`,
          },
          ...(member.transactions || []),
        ];
      }

      // Reverse unpaid credit sale balance if applicable
      const unpaidCredit = Math.max(
        0,
        (Number(order.creditDueAmount) || 0) - (Number(order.creditPaidAmount) || 0)
      );
      if (unpaidCredit > 0) {
        member.creditBalanceDue = Math.max(
          0,
          Math.round(((member.creditBalanceDue || 0) - unpaidCredit) * 100) / 100
        );
        if (!Array.isArray(member.creditTransactions)) member.creditTransactions = [];
        member.creditTransactions.unshift({
          id: `cr-rev-${Date.now()}`,
          date: new Date().toISOString(),
          type: 'return_deduction',
          amount: unpaidCredit,
          orderNumber: order.orderNumber,
          notes: `عكس مديونية إلغاء الفاتورة الآجلة #${order.orderNumber}`,
        });
      }
    }
  }

  // 3. Decrement coupon usage counter if applicable
  if (order.couponCode && Array.isArray(db.coupons)) {
    const coupon = db.coupons.find(
      (c) => c.code.toUpperCase() === order.couponCode!.toUpperCase()
    );
    if (coupon && typeof coupon.usedCount === 'number' && coupon.usedCount > 0) {
      coupon.usedCount = Math.max(0, coupon.usedCount - 1);
    }
  }

  // 4. Synchronize linked POS shift totals, cups & expected cash
  if (!options?.skipShiftSync) {
    syncOrderWithShift(db, order, -1);
  }

  // 5. Reverse any posted double-entry GL journal and direct Treasury receipts for this order
  try {
    reverseJournalEntriesForReference(
      db,
      ['pos_sale', 'online_sale_delivered'],
      order.orderNumber,
      `إلغاء الطلب #${order.orderNumber}`,
      'system',
      { skipLockCheck: true }
    );
  } catch (jeErr) {
    console.warn('Order cancellation journal reversal skipped:', jeErr);
  }
  try {
    reverseOrderDirectTreasury(db, order.orderNumber, 'إلغاء الطلب', 'system');
  } catch (trsErr) {
    console.warn('Order cancellation treasury reversal skipped:', trsErr);
  }

  order.inventoryReversed = true;
}

/**
 * Re-applies stock depletion, VIP wallet adjustments, and coupon usage when an admin
 * transitions a previously cancelled order back to an active state.
 */
export function reapplyOrderEffects(
  db: DatabaseSchema,
  order: Order,
  options?: { skipShiftSync?: boolean }
): { ok: boolean; error?: string } {
  if (!order || !order.inventoryReversed) {
    return { ok: true };
  }

  const consumption = computeOrderStockConsumptionKg(db, order);
  for (const [prodId, requiredKg] of Object.entries(consumption)) {
    const product = db.products.find((p) => p.id === prodId);
    if (product && typeof product.stockKg === 'number') {
      if (product.stockKg < requiredKg) {
        return {
          ok: false,
          error: `لا يمكن إعادة تفعيل الطلب: المخزون الحالي لصنف "${product.name}" (${product.stockKg} كجم) أقل من الكمية المطلوبة (${requiredKg} كجم)`,
        };
      }
    }
  }

  const reapplyWhId = order.warehouseId || 'wh-pos';
  for (const [prodId, requiredKg] of Object.entries(consumption)) {
    const product = db.products.find((p) => p.id === prodId);
    if (product) {
      applyStockMovement(db, {
        product,
        warehouseId: reapplyWhId,
        movementType: order.orderSource === 'pos' ? 'pos_sale_out' : 'online_sale_out',
        qtyDelta: -requiredKg,
        referenceType: 'order',
        referenceId: order.orderNumber || order.id,
        actorUsername: 'system',
        notes: `إعادة خصم مخزون لتفعيل الطلب #${order.orderNumber}`,
      });
    }
  }

  const cleanPhone = normalizePhone(order.customerPhone || '');
  if (cleanPhone && Array.isArray(db.vipMembers)) {
    const member = db.vipMembers.find(
      (m) => normalizePhone(m.phone) === cleanPhone
    );
    if (member) {
      const redeemed = Math.max(
        0,
        Number(order.vipWalletRedeemed ?? order.vipRedeemedAmount ?? 0) || 0
      );
      const shouldAwardCashback = !order.vipCashbackPending && order.vipCashbackAwarded !== false;
      const earned = shouldAwardCashback ? Math.max(0, Number(order.vipCashbackEarned ?? 0) || 0) : 0;
      const currentBal =
        typeof member.pointsBalance === 'number'
          ? member.pointsBalance
          : member.walletBalance || 0;
      const updatedBal = Math.max(
        0,
        Math.round((currentBal - redeemed + earned) * 100) / 100
      );
      member.pointsBalance = updatedBal;
      member.walletBalance = updatedBal;
      member.walletBalanceEgp = updatedBal;
      member.totalSpent = Math.round(((member.totalSpent || 0) + (order.total || 0)) * 100) / 100;
      member.ordersCount = (member.ordersCount || 0) + 1;
      member.tier = member.totalSpent >= 2000 ? 'Royal Platinum' : 'Gold VIP';

      const unpaidCredit = Math.max(
        0,
        (Number(order.creditDueAmount) || 0) - (Number(order.creditPaidAmount) || 0)
      );
      if (unpaidCredit > 0) {
        member.creditBalanceDue = Math.round(((member.creditBalanceDue || 0) + unpaidCredit) * 100) / 100;
      }
    }
  }

  if (order.couponCode && Array.isArray(db.coupons)) {
    const coupon = db.coupons.find(
      (c) => c.code.toUpperCase() === order.couponCode!.toUpperCase()
    );
    if (coupon) {
      coupon.usedCount = (coupon.usedCount || 0) + 1;
    }
  }

  if (!options?.skipShiftSync) {
    syncOrderWithShift(db, order, 1);
  }

  order.inventoryReversed = false;
  return { ok: true };
}
