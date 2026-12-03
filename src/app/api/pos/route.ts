import { NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import {
  BoxSlotSelection,
  CartItem,
  DatabaseSchema,
  FlashPromotion,
  InventoryAdjustment,
  Order,
  OrderStatus,
  PartitionedBoxSize,
  PaymentMethod,
  PosExpense,
  PosOrderType,
  PosPaymentSplit,
  PosRegisterConfig,
  PosReturnItem,
  PosReturnRecord,
  PosShift,
  Product,
  VipMember,
} from '@/types/store';
import {
  calculateCoffeeBlendPrice,
  calculateCustomBoxPrice,
  calculatePartitionedBox,
  calculateVipCashback,
  getProductCostForWeight,
  getProductPriceForWeight,
  getResolvedProductWeights,
  isUnitProduct,
} from '@/lib/pricing';
import { validateCoupon, validateEgyptianPhone } from '@/lib/validation';
import { getSafeImageUrl } from '@/lib/defaults';
import {
  getRolePasswordFromSettings,
  hasRolePermission,
  verifyAdminRequest,
  verifyPasswordConstantTime,
} from '@/lib/auth';
import { sendStoreTelegramAlert, type LowStockAlertItem } from '@/lib/telegram';
import {
  awardPendingVipCashback,
  reverseOrderEffects,
  reapplyOrderEffects,
} from '@/lib/order-reversal';
import { appendAuditLog } from '@/lib/audit-log';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import { buildSignedEtaReceiptV12 } from '@/lib/eta-ereceipt';
import {
  paymentMethodToTreasuryAccount,
  recordOrderElectronicTreasury,
  recordTreasuryTransaction,
  reverseOrderDirectTreasury,
} from '@/lib/treasury';
import { getAccountingLockError } from '@/lib/accounting-lock';
import { verifyManagerPinWithLockout } from '@/lib/manager-pin';
import {
  buildInitialPackagingCounts,
  applyOrderPackagingDeltaToShift,
  reconcileShiftPackagingOnClose,
} from '@/lib/packaging-custody';
import { resolvePosCoffeeCardOrBagValuation } from '@/lib/pos-coffee-catalog';
import { generateSecureOrderNumber, getTrustedClientIp } from '@/lib/security';
import { applyStockMovement } from '@/lib/inventory-ledger';
import {
  postCashMovementJournal,
  postCreditCollectionJournal,
  postPaymentReclassJournal,
  postPosExpenseJournal,
  postRiderCodSettlementJournal,
  postSaleOrderJournal,
  postSaleReturnJournal,
  postShiftCloseJournal,
  postShiftOpenFloatJournal,
  reverseJournalEntriesForReference,
} from '@/lib/journal-engine';
import { lookupIdempotencyKey, registerIdempotencyKey } from '@/lib/pg-targeted-tx';
import {
  computeExpectedDrawerCash,
  getConfiguredRegisters,
  recordPosLowStockCrossing,
  resolveActiveShift,
  sanitizeOrderForCashier,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';
import { processOfflineInvoiceSyncBatch } from '@/services/pos/offline-sync.service';

export const dynamic = 'force-dynamic';

function depletePosItemsStock(
  db: DatabaseSchema,
  verifiedItems: CartItem[],
  crossedLowStockAlerts: LowStockAlertItem[],
  warehouseId = 'wh-pos',
  referenceId = 'POS-SALE',
  actorUsername = 'cashier'
) {
  const applyDelta = (
    targetProd: Product,
    deltaKg: number,
    movementType: 'pos_sale_out' | 'bom_consumption_out' = 'pos_sale_out'
  ) => {
    const prevStock = typeof targetProd.stockKg === 'number' ? targetProd.stockKg : 50;
    applyStockMovement(db, {
      product: targetProd,
      warehouseId,
      movementType,
      qtyDelta: -deltaKg,
      referenceType: 'order',
      referenceId,
      actorUsername,
      notes: movementType === 'bom_consumption_out' ? `استهلاك وصفة مكونات لفاتورة #${referenceId}` : `مبيعات كاشير #${referenceId}`,
    });
    recordPosLowStockCrossing(targetProd, prevStock, crossedLowStockAlerts);
  };

  const depleteBomForProd = (prodId: string, qty: number) => {
    const bomRecipe = (db.bomRecipes || []).find((r) => r.parentProductId === prodId);
    if (!bomRecipe || !Array.isArray(bomRecipe.ingredients)) return;
    for (const ing of bomRecipe.ingredients) {
      const rawProd = db.products.find((p) => p.id === ing.rawProductId);
      if (!rawProd || rawProd.id === prodId) continue;
      const rawConsumed =
        ing.isUnitRaw || isUnitProduct(rawProd)
          ? ing.deductGramsOrUnits * qty
          : (ing.deductGramsOrUnits * qty) / 1000;
      applyDelta(rawProd, rawConsumed, 'bom_consumption_out');
    }
  };

  for (const item of verifiedItems) {
    const qty = item.quantity || 1;
    if (item.isPartitionedBox && Array.isArray(item.partitionedSlots)) {
      for (const slot of item.partitionedSlots) {
        const slotProd = db.products.find((p) => p.id === slot.productId);
        if (slotProd) {
          const slotGrams =
            slot.slotGrams ||
            slot.weightGrams ||
            (item.partitionedBoxSize === 'roqan_4' ? 100 : 125);
          applyDelta(slotProd, (slotGrams * qty) / 1000);
        }
      }
    } else if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
      for (const b of item.customBreakdown) {
        const bProd = db.products.find((p) => p.id === b.productId);
        if (bProd) {
          const constituentGrams =
            b.weightGrams || (((b.percentage || 0) * (item.boxCapacityGrams || 500)) / 100);
          applyDelta(bProd, (constituentGrams * qty) / 1000);
        }
      }
    } else if (item.isCoffeeBlend && item.coffeeBlendSpec) {
      const totalGrams = item.coffeeBlendSpec.weightGrams || 250;
      const prod = db.products.find(
        (p) => p.id === item.productId || p.categoryId === 'cat-coffee-espresso'
      );
      if (prod) {
        applyDelta(prod, (totalGrams * qty) / 1000);
        depleteBomForProd(prod.id, qty);
      }
    } else if (
      (item.isFlashPromo && item.flashPromoId) ||
      (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-'))
    ) {
      const promoId =
        item.flashPromoId ||
        (typeof item.productId === 'string' ? item.productId.replace('flash-promo-', '') : '');
      const promoPool = db.flashPromotions || db.promotions || [];
      const promo = promoPool.find((fp) => fp.id === promoId);
      if (promo && Array.isArray(promo.items) && promo.items.length > 0) {
        for (const pi of promo.items) {
          const promoProd = db.products.find((p) => p.id === pi.productId);
          if (promoProd) {
            const itemGrams = (Number(pi.weightGrams) || 250) * (Number(pi.quantity) || 1);
            applyDelta(promoProd, (itemGrams * qty) / 1000);
          }
        }
      }
    } else {
      const prod = db.products.find((p) => p.id === item.productId);
      if (prod) {
        const resolvedVars = getResolvedProductWeights(prod);
        const matchedW =
          resolvedVars.find((w) => w.id === item.weightId || w.label === item.weightLabel) ||
          prod.weights?.find((w) => w.id === item.weightId || w.label === item.weightLabel);
        const consumedKg = isUnitProduct(prod)
          ? (matchedW?.unitsCount ||
              (matchedW?.weightGrams ? Math.max(1, Math.round(matchedW.weightGrams / 1000)) : 1)) *
            qty
          : ((item.customWeightGrams || matchedW?.weightGrams || matchedW?.grams || 250) * qty) /
            1000;
        applyDelta(prod, consumedKg);
        depleteBomForProd(prod.id, qty);
      }
    }
  }
}

function resolvePosItemServerValuation(
  db: DatabaseSchema,
  item: CartItem,
  allowAdminPriceOverride: boolean
): { unitPrice: number; unitRawCost: number; error?: string } {
  const clientPrice = Math.max(0, Math.round((Number(item.unitPrice) || 0) * 100) / 100);
  const prod = db.products.find((p) => p.id === item.productId);

  // Verified add-ons pricing & cost
  let addonsPrice = 0;
  let addonsCost = 0;
  if (Array.isArray(item.selectedAddons) && item.selectedAddons.length > 0) {
    for (const addon of item.selectedAddons) {
      const dbAddon = (db.productAddons || []).find(
        (a) => a.id === addon.id || a.name === addon.name
      );
      addonsPrice += Math.max(0, Number(dbAddon?.extraPrice ?? addon.extraPrice) || 0);
      addonsCost += Math.max(0, Number(dbAddon?.extraCost) || 0);
    }
  }

  let serverBasePrice = 0;
  let unitRawCost = 0;

  if (item.isPartitionedBox && Array.isArray(item.partitionedSlots) && item.partitionedSlots.length > 0) {
    const boxSize = (item.partitionedBoxSize || 'roqan_4') as PartitionedBoxSize;
    const verifiedSlots: BoxSlotSelection[] = item.partitionedSlots.map((s, idx) => {
      const slotProd = db.products.find((p) => p.id === s.productId);
      const pricePerKg =
        slotProd?.pricePerKg ||
        slotProd?.weights?.find((w) => (w.grams || w.weightGrams) === 1000)?.price ||
        s.pricePerKg ||
        400;
      const costPerKg = slotProd?.costPerKg || Math.round(pricePerKg * 0.68);
      return {
        ...s,
        slotIndex: s.slotIndex || idx + 1,
        productId: slotProd?.id || s.productId,
        productName: slotProd?.name || s.productName,
        slotGrams: s.slotGrams || s.weightGrams || (boxSize === 'roqan_4' ? 100 : 125),
        pricePerKg,
        costPerKg,
        isSuperVipItem: Boolean(slotProd?.isSuperVipItem || s.isSuperVipItem),
      };
    });
    const boxCalc = calculatePartitionedBox(boxSize, verifiedSlots);
    serverBasePrice = boxCalc.finalPrice > 0 ? boxCalc.finalPrice : clientPrice;
    unitRawCost = boxCalc.rawCost > 0 ? Math.round(boxCalc.rawCost) : Math.round(serverBasePrice * 0.7);
  } else if (item.isCustomMix && Array.isArray(item.customBreakdown) && item.customBreakdown.length > 0) {
    const cap = (item.boxCapacityGrams || 500) as 500 | 1000 | 2000;
    const portions = item.customBreakdown
      .map((b) => {
        const bProd = db.products.find((p) => p.id === b.productId);
        return bProd
          ? { product: bProd, percentage: Number(b.percentage) || 0, roastOption: b.roastOption }
          : null;
      })
      .filter(Boolean) as Array<{ product: Product; percentage: number; roastOption: any }>;
    if (portions.length === item.customBreakdown.length) {
      const mixCalc = calculateCustomBoxPrice(cap, portions);
      serverBasePrice = mixCalc.isValid && mixCalc.totalPrice > 0 ? mixCalc.totalPrice : clientPrice;
    } else {
      serverBasePrice = clientPrice;
    }
    unitRawCost = Math.round(
      item.customBreakdown.reduce((sum, b) => {
        const bProd = db.products.find((p) => p.id === b.productId);
        const g = b.weightGrams || (cap * (b.percentage || 0)) / 100;
        return sum + (bProd ? getProductCostForWeight(bProd, g) : 25);
      }, 0)
    );
  } else if (
    item.isCoffeeBlend ||
    String(item.productId || '').startsWith('blend-') ||
    String(item.productId || '').startsWith('single-') ||
    item.productId === 'custom-coffee-blend'
  ) {
    const posCardVal = resolvePosCoffeeCardOrBagValuation(item, Math.max(1, clientPrice - addonsPrice));
    if (posCardVal && !item.coffeeBlendSpec?.brazilianPercent && !item.coffeeBlendSpec?.colombianPercent) {
      serverBasePrice = posCardVal.unitPrice;
      unitRawCost = posCardVal.unitRawCost;
    } else if (item.coffeeBlendSpec) {
      const spec = item.coffeeBlendSpec;
      const blendCalc = calculateCoffeeBlendPrice({
        brazilianPercent: Number(spec.brazilianPercent || 0),
        indianPercent: Number(spec.indianPercent || 0),
        colombianPercent: Number(spec.colombianPercent || 0),
        habashiPercent: Number(spec.habashiPercent || 0),
        roastLevel: spec.roastLevel || 'وسط (مضبوط)',
        spicing: spec.spicing || 'محوج مخصوص بحبهان وزر ورد',
        grindType: spec.grindType || 'ماكينة تركي ناعم',
        weightGrams: spec.weightGrams || 250,
        customBlendName: spec.customBlendName,
      });
      serverBasePrice =
        blendCalc.isValid && blendCalc.totalPrice > 0
          ? blendCalc.totalPrice
          : posCardVal?.unitPrice || clientPrice;
      const coffeeProd = prod || db.products.find((p) => p.categoryId === 'cat-coffee-espresso');
      const g = spec.weightGrams || 250;
      unitRawCost = coffeeProd
        ? getProductCostForWeight(coffeeProd, g)
        : posCardVal?.unitRawCost || Math.round(serverBasePrice * 0.65);
    } else if (posCardVal) {
      serverBasePrice = posCardVal.unitPrice;
      unitRawCost = posCardVal.unitRawCost;
    } else {
      serverBasePrice = Math.max(1, clientPrice - addonsPrice);
      unitRawCost = Math.round(serverBasePrice * 0.72);
    }
  } else if (
    (item.isFlashPromo && item.flashPromoId) ||
    (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-'))
  ) {
    const promoId =
      item.flashPromoId ||
      (typeof item.productId === 'string' ? item.productId.replace('flash-promo-', '') : '');
    const promoPool = db.flashPromotions || db.promotions || [];
    const matchedPromo = promoPool.find((p) => p.id === promoId);
    if (!matchedPromo) {
      return { unitPrice: 0, unitRawCost: 0, error: 'العرض المختار غير موجود أو تم إيقافه' };
    }
    serverBasePrice = matchedPromo.promoPrice;
    if (typeof matchedPromo.totalRawCost === 'number' && matchedPromo.totalRawCost > 0) {
      unitRawCost = matchedPromo.totalRawCost;
    } else if (Array.isArray(matchedPromo.items)) {
      unitRawCost = matchedPromo.items.reduce((sum, pi) => {
        const piProd = db.products.find((p) => p.id === pi.productId);
        const g = Number(pi.weightGrams) || 250;
        const q = Number(pi.quantity) || 1;
        const cost = piProd ? getProductCostForWeight(piProd, g) : Number(pi.unitCost) || 25;
        return sum + cost * q;
      }, matchedPromo.packagingCost || 10);
    } else {
      unitRawCost = Math.round(serverBasePrice * 0.7);
    }
  } else if (prod) {
    if (item.customWeightGrams && item.customWeightGrams > 0 && !isUnitProduct(prod)) {
      const exactWeightPrice = getProductPriceForWeight(prod, item.customWeightGrams);
      // Preserve clean EGP amount when sellByAmountMode causes ±2 EGP gram rounding
      if (item.sellByAmountMode && Math.abs((clientPrice - addonsPrice) - exactWeightPrice) <= 2) {
        serverBasePrice = Math.max(1, clientPrice - addonsPrice);
      } else {
        serverBasePrice = exactWeightPrice;
      }
      unitRawCost = getProductCostForWeight(prod, item.customWeightGrams);
    } else {
      const resolvedVars = getResolvedProductWeights(prod);
      const matchedW =
        resolvedVars.find((w) => w.id === item.weightId || w.label === item.weightLabel) ||
        prod.weights?.find((w) => w.id === item.weightId || w.label === item.weightLabel) ||
        resolvedVars[0];
      serverBasePrice =
        matchedW?.price ?? (isUnitProduct(prod) ? prod.unitPrice : undefined) ?? prod.pricePerKg ?? clientPrice;
      const grams = isUnitProduct(prod)
        ? matchedW?.weightGrams || 1000
        : matchedW?.weightGrams || matchedW?.grams || 250;
      unitRawCost = getProductCostForWeight(prod, grams);
    }
  } else {
    if (!allowAdminPriceOverride) {
      return {
        unitPrice: 0,
        unitRawCost: 0,
        error: `الصنف «${item.productName || item.productId}» غير مسجل بالكتالوج`,
      };
    }
    serverBasePrice = Math.max(1, clientPrice - addonsPrice);
    unitRawCost = Math.round(serverBasePrice * 0.7);
  }

  const computedTotalPrice = Math.max(1, Math.round((serverBasePrice + addonsPrice) * 100) / 100);
  const finalUnitPrice =
    allowAdminPriceOverride && clientPrice > 0 ? clientPrice : computedTotalPrice;
  const finalRawCost = Math.round((unitRawCost + addonsCost) * 100) / 100;

  return { unitPrice: finalUnitPrice, unitRawCost: finalRawCost };
}

function isCupProduct(prod?: Product): boolean {
  if (!prod) return false;
  return (
    prod.categoryId === 'cat-coffee-bar' ||
    prod.categoryId === 'cat-quick-cups' ||
    prod.unitLabel === 'كوب' ||
    prod.unitLabel === 'كوباية'
  );
}

function countCupsSoldInItems(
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
        (typeof item.productId === 'string'
          ? item.productId.replace('flash-promo-', '')
          : '');
      const matchedPromo = (promotions || []).find((p) => p.id === promoId);
      if (matchedPromo && Array.isArray(matchedPromo.items)) {
        for (const pi of matchedPromo.items) {
          const piProd = products.find((p) => p.id === pi.productId);
          if (isCupProduct(piProd)) {
            count += qty * Math.max(1, Math.floor(Number(pi.quantity) || 1));
          }
        }
        continue;
      }
    }
    const prod = products.find((p) => p.id === item.productId);
    if (isCupProduct(prod)) {
      count += qty;
    }
  }
  return count;
}

export async function GET(request: Request) {
  try {
    const dbForGet = await getDbAsync();
    const auth = verifyAdminRequest(request);

    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول' },
        { status: 401 }
      );
    }

    if (auth.role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بالدخول إلى نظام الكاشير (403 Forbidden)' },
        { status: 403 }
      );
    }

    if (
      auth.role === 'supplier' &&
      !hasRolePermission('supplier', 'cashier_portal', dbForGet.settings) &&
      !hasRolePermission('supplier', 'accounting_portal', dbForGet.settings) &&
      !hasRolePermission('supplier', 'operations', dbForGet.settings)
    ) {
      return NextResponse.json(
        { error: 'عزل الأدوار: المورد غير مصرح له بالدخول إلى نظام الكاشير (403 Forbidden)' },
        { status: 403 }
      );
    }

    const canSeeProfits =
      auth.isAuthenticated &&
      (auth.role === 'super_admin' || auth.role === 'accountant');

    const db = dbForGet;
    const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
    const rawShifts = db.posShifts || [];
    const posExpenses = db.posExpenses || [];
    const posRegisters = getConfiguredRegisters(db.settings?.posRegisters);

    let requestedRegisterId: string | null = null;
    try {
      const url = new URL(request.url);
      requestedRegisterId = url.searchParams.get('registerId');
    } catch {
      requestedRegisterId = null;
    }

    const matchedOpen = resolveActiveShift(
      rawShifts,
      requestedRegisterId,
      null,
      auth.username || auth.staffId
    );
    const rawActiveShift =
      matchedOpen ||
      (requestedRegisterId ? null : rawShifts.find((s) => s.status === 'open') || rawShifts[0] || null);
    const rawOpenShifts = rawShifts.filter((s) => s.status === 'open');

    const allOrders = db.orders || [];
    const rawRecentPosOrders = allOrders
      .filter((o) => o.orderSource === 'pos' || o.orderNumber?.startsWith('POS-'))
      .slice(0, 200);
    const rawOnlineQueueOrders = allOrders
      .filter((o) => o.orderSource !== 'pos' && !o.orderNumber?.startsWith('POS-'))
      .slice(0, 200);

    const safeAddons = (db.productAddons || [])
      .filter((a) => a.active !== false)
      .map((a) => {
        if (canSeeProfits) return a;
        const copy = { ...a };
        delete copy.extraCost;
        return copy;
      });

    // Suggested opening float from the last closed shift on this register
    const lastClosedShift = rawShifts.find(
      (s) =>
        s.status === 'closed' &&
        (!requestedRegisterId || (s.registerId || 'reg-1') === requestedRegisterId)
    );

    return NextResponse.json({
      activeShift: canSeeProfits
        ? rawActiveShift
        : sanitizeShiftForCashier(rawActiveShift, isBlindCloseEnabled),
      openShifts: canSeeProfits
        ? rawOpenShifts
        : rawOpenShifts.map((s) => sanitizeShiftForCashier(s, isBlindCloseEnabled)!),
      posRegisters,
      posShifts: canSeeProfits
        ? rawShifts
        : rawShifts.map((s) => sanitizeShiftForCashier(s, isBlindCloseEnabled)!),
      posExpenses,
      posReturns: (db.posReturns || []).slice(0, 100),
      coupons: (db.coupons || []).filter((c) => c.active),
      recentPosOrders: canSeeProfits
        ? rawRecentPosOrders
        : rawRecentPosOrders.map(sanitizeOrderForCashier),
      onlineQueueOrders: canSeeProfits
        ? rawOnlineQueueOrders
        : rawOnlineQueueOrders.map(sanitizeOrderForCashier),
      // Zero bulk customer PII scraping for cashiers — cashiers query single VIP member by phone via GET /api/vip?phone=...
      vipMembers: canSeeProfits ? db.vipMembers || [] : [],
      availableRiders: (db.staffAccounts || [])
        .filter((s) => s.role === 'delivery_rider' && s.active !== false)
        .map((s) => ({ id: s.id, displayName: s.displayName || 'مندوب التوصيل' })),
      blindCloseActive: !canSeeProfits && isBlindCloseEnabled,
      posWorkMode: db.settings?.posWorkMode === 'shift' ? 'shift' : 'daily',
      allowOutOfStockSale: db.settings?.allowOutOfStockSale === true,
      suggestedOpeningFloat: lastClosedShift?.floatCarriedForward ?? 0,
      maxCashierExpenseWithoutPin: db.settings?.maxCashierExpenseWithoutPin ?? 100,
      requireElectronicPaymentRef: db.settings?.requireElectronicPaymentRef !== false,
      creditConfig: {
        enableCreditSales: Boolean(db.settings?.enableCreditSales),
        creditSalesRequireApproval: db.settings?.creditSalesRequireApproval !== false,
      },
      taxConfig: {
        enableTax: Boolean(db.settings?.enableTax),
        taxRatePercent: db.settings?.taxRatePercent ?? 14,
        taxPricingMode: db.settings?.taxPricingMode || 'inclusive',
        taxRegistrationNumber: db.settings?.taxRegistrationNumber || '',
      },
      prepMethods: (db.prepMethods || []).filter((m) => m.active !== false),
      productAddons: safeAddons,
      diningHalls: (db.diningHalls || []).filter((h) => h.active !== false),
      deliveryCompanies: (db.deliveryCompanies || []).filter((c) => c.active !== false),
      expenseCategories: (db.expenseCategories || []).filter((e) => e.active !== false),
      warehouses: (db.warehouses || []).filter((w) => w.active !== false),
    });
  } catch (error) {
    console.error('GET /api/pos error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بيانات نظام الكاشير' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);

    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول' },
        { status: 401 }
      );
    }

    if (auth.role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بإصدار فواتير الكاشير (403 Forbidden)' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const action = body.action || 'create_invoice';
    const clientIp = getTrustedClientIp(request);

    return await withDbTransaction(async (db) => {
      if (
        auth.role === 'supplier' &&
        !hasRolePermission('supplier', 'cashier_portal', db.settings, auth.customRoleId) &&
        !hasRolePermission('supplier', 'accounting_portal', db.settings, auth.customRoleId) &&
        !hasRolePermission('supplier', 'operations', db.settings, auth.customRoleId)
      ) {
        return NextResponse.json(
          { error: 'عزل الأدوار: المورد غير مصرح له بإصدار فواتير الكاشير' },
          { status: 403 }
        );
      }

      if (auth.role === 'accountant' && !hasRolePermission('accountant', 'cashier_portal', db.settings, auth.customRoleId)) {
        return NextResponse.json(
          { error: 'عزل الأدوار: المحاسب بصلاحية قراءة فقط وممنوع من إصدار فواتير الكاشير' },
          { status: 403 }
        );
      }

      const canSeeProfits =
        auth.isAuthenticated &&
        (auth.role === 'super_admin' || (auth.role as string) === 'admin');
      const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
      const maskShiftForCaller = (shift: PosShift | null) =>
        canSeeProfits ? shift : sanitizeShiftForCashier(shift, isBlindCloseEnabled);

      if (!Array.isArray(db.posShifts)) db.posShifts = [];
      if (!Array.isArray(db.posExpenses)) db.posExpenses = [];
      if (!Array.isArray(db.posReturns)) db.posReturns = [];
      if (!Array.isArray(db.vipMembers)) db.vipMembers = [];
      if (!Array.isArray(db.orders)) db.orders = [];

      const posRegisters = getConfiguredRegisters(db.settings?.posRegisters);

      // 1. OPEN NEW SHIFT (STRICT ANTI-AUTO-CLOSE GUARD + MANDATORY EMPLOYEE CREDENTIALS IN SHIFT MODE)
      if (action === 'open_shift') {
        const isMandatoryShiftMode = db.settings?.posWorkMode === 'shift';
        let verifiedShiftCashierName = (
          body.cashierName ||
          auth.displayName ||
          auth.username ||
          'كاشير نقطة البيع'
        ).trim();
        let verifiedShiftCashierId = (
          body.cashierId ||
          auth.username ||
          auth.staffId ||
          'cash'
        ).trim();

        // Task 7: When Shift Mode is active (or employee credentials are supplied),
        // verify the employee's username + password against active staff accounts!
        const suppliedEmpUser = String(body.employeeUsername || '').trim().toLowerCase();
        const suppliedEmpPass = String(body.employeePassword || '');
        if (isMandatoryShiftMode || suppliedEmpPass.length > 0) {
          if (!suppliedEmpPass.trim()) {
            return NextResponse.json(
              { error: 'يرجى إدخال كلمة مرور الموظف لفتح الوردية.' },
              { status: 400 }
            );
          }
          const staffList = Array.isArray(db.staffAccounts) ? db.staffAccounts : [];
          const lookupUser = suppliedEmpUser || String(auth.username || '').trim().toLowerCase();
          // Always prioritize exact username match before displayName fallback so typing
          // a cashier's username works even if cashierName defaulted to the logged-in admin.
          const matchedStaff =
            staffList.find((acc) => acc.username.trim().toLowerCase() === lookupUser) ||
            staffList.find(
              (acc) => acc.displayName.trim().toLowerCase() === verifiedShiftCashierName.toLowerCase()
            );
          if (!matchedStaff) {
            return NextResponse.json(
              { error: 'اسم المستخدم / الموظف غير مسجل في حسابات النظام — يرجى التحقق من البيانات.' },
              { status: 401 }
            );
          }
          if (matchedStaff.active === false) {
            return NextResponse.json(
              { error: 'تم إيقاف حساب هذا الموظف من قِبل الإدارة ولا يمكنه فتح وردية.' },
              { status: 403 }
            );
          }
          const passOk =
            verifyPasswordConstantTime(suppliedEmpPass, matchedStaff.passwordHash) ||
            (Boolean(matchedStaff.isPrimary) &&
              verifyPasswordConstantTime(
                suppliedEmpPass,
                getRolePasswordFromSettings(db.settings, matchedStaff.role)
              ));
          if (!passOk) {
            return NextResponse.json(
              { error: 'كلمة مرور الموظف غير صحيحة — تعذر فتح الوردية.' },
              { status: 401 }
            );
          }
          verifiedShiftCashierName =
            String(body.cashierName || '').trim() || matchedStaff.displayName || matchedStaff.username;
          verifiedShiftCashierId = matchedStaff.username;
        }

        const registerId =
          typeof body.registerId === 'string' && body.registerId.trim()
            ? body.registerId.trim()
            : 'reg-1';
        const matchedReg = posRegisters.find((r) => r.id === registerId);
        const registerName =
          (typeof body.registerName === 'string' && body.registerName.trim()) ||
          matchedReg?.name ||
          (registerId === 'reg-1' ? 'ماكينة كاشير 1 (الرئيسية)' : `ماكينة كاشير (${registerId})`);

        const existingOpenOnReg = db.posShifts.find(
          (s) => s.status === 'open' && (s.registerId || 'reg-1') === registerId
        );
        if (existingOpenOnReg) {
          return NextResponse.json(
            {
              error: `توجد وردية مفتوحة بالفعل على «${registerName}» برقم ${existingOpenOnReg.shiftNumber} (${existingOpenOnReg.cashierName}) — يجب تقفيلها وجرد الدرج أولاً قبل فتح وردية جديدة.`,
            },
            { status: 400 }
          );
        }

        const cashierName = verifiedShiftCashierName;
        const cashierId = verifiedShiftCashierId;
        const shiftPeriod = body.shiftPeriod || 'الوردية الصباحية';
        const prevClosedOnReg = db.posShifts.find(
          (s) => s.status === 'closed' && (s.registerId || 'reg-1') === registerId
        );
        const rawOpening = body.openingCash ?? body.startingCash;
        const openingCash =
          rawOpening !== undefined && rawOpening !== null && rawOpening !== ''
            ? Math.max(0, Number(rawOpening) || 0)
            : Math.max(0, Number(prevClosedOnReg?.floatCarriedForward) || 0);
        const startingCash = openingCash;
        const startTime = new Date().toISOString();
        const openedAt = startTime;

        const shiftNum = 101 + db.posShifts.length;
        const packagingCounts = buildInitialPackagingCounts(
          body.packagingOpeningCounts,
          Math.max(0, Math.round(Number(body.cupsOpeningCount) || 0))
        );
        const totalPkgCupsOpening = Object.values(packagingCounts)
          .filter((p) => p.key !== 'gift_box')
          .reduce((sum, p) => sum + (p.opening || 0), 0);
        const cupsOpeningCount = Math.max(
          Math.max(0, Math.round(Number(body.cupsOpeningCount) || 0)),
          totalPkgCupsOpening
        );
        const newShift: PosShift = {
          id: `shift-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          shiftNumber: `SHIFT-${shiftNum}`,
          registerId,
          registerName,
          cashierId,
          cashierName,
          shiftPeriod,
          status: 'open',
          startingCash,
          openingCash,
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
          expectedCash: openingCash,
          expectedCashInDrawer: openingCash,
          ordersCount: 0,
          totalRevenue: 0,
          totalRawCost: 0,
          totalNetProfit: 0,
          cupsOpeningCount,
          cupsSoldCount: 0,
          cupsExpectedRemaining: cupsOpeningCount,
          packagingCounts,
          startTime,
          openedAt,
          notes: body.notes?.trim() || undefined,
        };

        db.posShifts.unshift(newShift);

        // Reconcile new cash float taken from main safe (excluding float already left in drawer from previous shift)
        const carriedFloatFromPrev = Math.max(0, Number(prevClosedOnReg?.floatCarriedForward) || 0);
        const floatTakenFromSafe = Math.max(
          0,
          Math.round((openingCash - carriedFloatFromPrev) * 100) / 100
        );
        if (floatTakenFromSafe > 0) {
          recordTreasuryTransaction(db, {
            accountId: 'main_safe',
            direction: 'out',
            category: 'cash_topup',
            amount: floatTakenFromSafe,
            referenceId: newShift.shiftNumber,
            title: `عهدة افتتاحية لدرج الوردية #${newShift.shiftNumber} (${registerName})`,
            recordedBy: cashierName,
          });
          try {
            postShiftOpenFloatJournal(db, newShift.shiftNumber, floatTakenFromSafe, cashierName);
          } catch (jeErr) {
            console.warn('Shift open float journal skipped:', jeErr);
          }
        }

        appendAuditLog(db, {
          action: 'pos_shift_open',
          actorUsername: cashierId,
          actorDisplayName: cashierName,
          actorRole: auth.role || 'cashier',
          targetType: 'pos_shift',
          targetId: newShift.id,
          summary: `فتح وردية ${newShift.shiftNumber} على «${registerName}» بعهدة افتتاحية ${openingCash} ج.م${
            cupsOpeningCount > 0 ? ` | عهدة الأكواب: ${cupsOpeningCount}` : ''
          }`,
          afterValue: { shiftNumber: newShift.shiftNumber, registerId, openingCash, cupsOpeningCount },
          ipAddress: clientIp,
        });

        const openShifts = db.posShifts.filter((s) => s.status === 'open');
        return NextResponse.json({
          success: true,
          activeShift: maskShiftForCaller(newShift),
          openShifts: openShifts.map((s) => maskShiftForCaller(s)!),
        });
      }

      // 2. CLOSE ACTIVE SHIFT (BLIND CLOSE, FLOAT CARRY-FORWARD & AUTOMATIC TREASURY SETTLEMENT)
      if (action === 'close_shift') {
        const activeShift = resolveActiveShift(
          db.posShifts,
          body.registerId,
          body.shiftId,
          auth.username || auth.staffId
        );
        if (!activeShift) {
          return NextResponse.json(
            { error: 'لا توجد وردية مفتوحة حالياً لتقفيلها' },
            { status: 400 }
          );
        }

        // computeExpectedDrawerCash handles starting/cash/riderCodSettledTotal/topups/drops/expenses
        const expectedCash = computeExpectedDrawerCash(activeShift);
        activeShift.expectedCash = expectedCash;
        activeShift.expectedCashInDrawer = expectedCash;

        const rawActual = body.actualCash !== undefined ? body.actualCash : body.actualClosingCash;
        const hasExplicitActual =
          rawActual !== undefined && rawActual !== null && String(rawActual).trim() !== '';
        if (!hasExplicitActual && !canSeeProfits && isBlindCloseEnabled) {
          return NextResponse.json(
            { error: 'الجرد الأعمى مفعّل: يرجى عدّ النقدية الفعلية بالدرج وإدخال المبلغ قبل تقفيل الوردية' },
            { status: 400 }
          );
        }

        const actualCash = hasExplicitActual ? Math.max(0, Number(rawActual) || 0) : expectedCash;
        const variance = Math.round((actualCash - expectedCash) * 100) / 100;
        const floatCarriedForward = Math.max(
          0,
          Math.min(actualCash, Math.round((Number(body.floatCarriedForward) || 0) * 100) / 100)
        );
        const netCashToSafe = Math.max(
          0,
          Math.round((actualCash - floatCarriedForward) * 100) / 100
        );

        activeShift.status = 'closed';
        activeShift.endTime = new Date().toISOString();
        activeShift.closedAt = activeShift.endTime;
        activeShift.actualCash = actualCash;
        activeShift.actualClosingCash = actualCash;
        activeShift.floatCarriedForward = floatCarriedForward;
        activeShift.variance = variance;
        activeShift.cashDifference = variance;
        if (body.notes) {
          activeShift.notes = body.notes.trim();
        }

        const cupsOpening = activeShift.cupsOpeningCount || 0;
        const cupsSold = activeShift.cupsSoldCount || 0;
        const cupsExpected = Math.max(0, cupsOpening - cupsSold);
        activeShift.cupsExpectedRemaining = cupsExpected;
        if (
          body.cupsActualRemaining !== undefined &&
          body.cupsActualRemaining !== null &&
          body.cupsActualRemaining !== ''
        ) {
          const cupsActual = Math.max(0, Math.round(Number(body.cupsActualRemaining) || 0));
          activeShift.cupsActualRemaining = cupsActual;
          activeShift.cupsDifference = cupsActual - cupsExpected;
        }
        if (body.packagingActualCounts && typeof body.packagingActualCounts === 'object') {
          reconcileShiftPackagingOnClose(activeShift, body.packagingActualCounts);
        }

        // Automatic Treasury Settlement on Shift Close (transfers ONLY net cash excluding floatCarriedForward)
        if (!activeShift.treasuryTransferred) {
          const recorder = auth.displayName || auth.username || activeShift.cashierName || 'كاشير الفرع';
          const regLabel = activeShift.registerName || activeShift.registerId || 'ماكينة الكاشير';
          if (netCashToSafe > 0) {
            recordTreasuryTransaction(db, {
              accountId: 'main_safe',
              direction: 'in',
              category: 'shift_close',
              amount: netCashToSafe,
              referenceId: activeShift.shiftNumber,
              title: `توريد نقدية إغلاق الوردية #${activeShift.shiftNumber} (${regLabel})`,
              notes: [
                variance !== 0 ? `فارق جرد الدرج: ${variance} ج.م` : 'مطابق تماماً للجرد المتوقع',
                floatCarriedForward > 0 ? `فكّة مرحّلة للوردية التالية: ${floatCarriedForward} ج.م` : '',
              ]
                .filter(Boolean)
                .join(' — '),
              recordedBy: recorder,
            });
          }
          // Avoid double-posting electronic settlements already recorded per-order on checkout
          const shiftOrderNums = new Set(
            (db.orders || [])
              .filter((o) => o.shiftId === activeShift.id && o.status !== 'cancelled')
              .map((o) => o.orderNumber)
          );
          const alreadyPostedForAccount = (accId: 'instapay_bank' | 'vodafone_wallet' | 'card_bank') =>
            Math.round(
              (db.treasuryTransactions || [])
                .filter(
                  (t) =>
                    t.accountId === accId &&
                    t.direction === 'in' &&
                    t.category === 'electronic_settlement' &&
                    !t.reversed &&
                    t.referenceId &&
                    shiftOrderNums.has(t.referenceId)
                )
                .reduce((s, t) => s + (Number(t.amount) || 0), 0) * 100
            ) / 100;

          const remainingInstapay = Math.max(
            0,
            Math.round(((activeShift.instapayTotal || 0) - alreadyPostedForAccount('instapay_bank')) * 100) / 100
          );
          if (remainingInstapay > 0.01) {
            recordTreasuryTransaction(db, {
              accountId: 'instapay_bank',
              direction: 'in',
              category: 'electronic_settlement',
              amount: remainingInstapay,
              referenceId: activeShift.shiftNumber,
              title: `تسوية مقبوضات إنستاباي للوردية #${activeShift.shiftNumber}`,
              recordedBy: recorder,
            });
          }
          const remainingVodafone = Math.max(
            0,
            Math.round(((activeShift.vodafoneCashTotal || 0) - alreadyPostedForAccount('vodafone_wallet')) * 100) / 100
          );
          if (remainingVodafone > 0.01) {
            recordTreasuryTransaction(db, {
              accountId: 'vodafone_wallet',
              direction: 'in',
              category: 'electronic_settlement',
              amount: remainingVodafone,
              referenceId: activeShift.shiftNumber,
              title: `تسوية مقبوضات فودافون كاش للوردية #${activeShift.shiftNumber}`,
              recordedBy: recorder,
            });
          }
          const pureCardAmount = Math.max(
            0,
            Math.round((activeShift.cardSalesTotal ?? activeShift.cardSales ?? 0) * 100) / 100
          );
          const remainingCard = Math.max(
            0,
            Math.round((pureCardAmount - alreadyPostedForAccount('card_bank')) * 100) / 100
          );
          if (remainingCard > 0.01) {
            recordTreasuryTransaction(db, {
              accountId: 'card_bank',
              direction: 'in',
              category: 'electronic_settlement',
              amount: remainingCard,
              referenceId: activeShift.shiftNumber,
              title: `تسوية ماكينة الفيزا للوردية #${activeShift.shiftNumber}`,
              recordedBy: recorder,
            });
          }
          activeShift.treasuryTransferred = true;
          try {
            postShiftCloseJournal(db, activeShift, netCashToSafe, variance, recorder);
          } catch (jeErr) {
            console.warn('Shift close journal skipped:', jeErr);
          }
        }

        appendAuditLog(db, {
          action: 'pos_shift_close',
          actorUsername: auth.username || activeShift.cashierId || 'cashier',
          actorDisplayName: auth.displayName || activeShift.cashierName,
          actorRole: auth.role || 'cashier',
          targetType: 'pos_shift',
          targetId: activeShift.id,
          summary: `تقفيل وردية #${activeShift.shiftNumber} — المتوقع: ${expectedCash} ج.م | الفعلي بالدرج: ${actualCash} ج.م | مورّد للخزينة: ${netCashToSafe} ج.م${
            floatCarriedForward > 0 ? ` | فكّة مرحّلة: ${floatCarriedForward} ج.م` : ''
          } | الفارق: ${variance} ج.م${
            cupsOpening > 0 || cupsSold > 0
              ? ` | الأكواب (بداية ${cupsOpening} / مباع ${cupsSold} / متوقع ${cupsExpected}${
                  activeShift.cupsActualRemaining !== undefined
                    ? ` / فعلي ${activeShift.cupsActualRemaining} / فرق ${activeShift.cupsDifference || 0}`
                    : ''
                })`
              : ''
          }`,
          afterValue: {
            shiftNumber: activeShift.shiftNumber,
            expectedCash,
            actualCash,
            floatCarriedForward,
            netCashToSafe,
            variance,
            cupsOpeningCount: cupsOpening,
            cupsSoldCount: cupsSold,
            cupsExpectedRemaining: cupsExpected,
            cupsActualRemaining: activeShift.cupsActualRemaining,
            cupsDifference: activeShift.cupsDifference,
          },
          ipAddress: clientIp,
        });

        // Telegram Z-Report Notification Trigger (non-blocking)
        sendStoreTelegramAlert(db.settings, 'z_report', activeShift).catch((e: any) =>
          console.error('Telegram Z-Report error:', e)
        );

        const openShifts = db.posShifts.filter((s) => s.status === 'open');
        return NextResponse.json({
          success: true,
          closedShift: canSeeProfits ? activeShift : sanitizeShiftForCashier(activeShift, false),
          openShifts: openShifts.map((s) => maskShiftForCaller(s)!),
        });
      }

      // 2.5 MID-SHIFT CASH MOVEMENT (سحب فائض للخزينة / تغذية فكّة للدرج)
      if (action === 'cash_movement') {
        const activeShift = resolveActiveShift(
          db.posShifts,
          body.registerId,
          body.shiftId,
          auth.username || auth.staffId
        );
        if (!activeShift) {
          return NextResponse.json(
            { error: 'يجب فتح وردية كاشير أولاً لتسجيل حركة نقدية على الدرج' },
            { status: 400 }
          );
        }

        const movementType: 'cash_drop' | 'cash_topup' =
          (body.movementType || body.type) === 'cash_topup' ? 'cash_topup' : 'cash_drop';
        const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
        const reason = String(body.reason || body.notes || '').trim();

        if (amount <= 0 || !reason) {
          return NextResponse.json(
            { error: 'يرجى إدخال مبلغ صحيح أكبر من صفر وبيان سبب الحركة النقدية' },
            { status: 400 }
          );
        }

        if (!canSeeProfits) {
          const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
            username: auth.username || 'cashier',
            displayName: auth.displayName,
            role: auth.role,
            ipAddress: clientIp,
            contextLabel:
              movementType === 'cash_drop' ? 'سحب فائض نقدية للخزينة' : 'تغذية فكّة للدرج',
          });
          if (!pinCheck.ok) {
            return NextResponse.json(
              { error: pinCheck.error || 'يتطلب تسجيل حركة نقدية على الدرج اعتماد كود المدير السري' },
              { status: pinCheck.status || 403 }
            );
          }
        }

        const recorder = auth.displayName || auth.username || 'إدارة الفرع';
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

        try {
          postCashMovementJournal(db, movementType, activeShift.shiftNumber, amount, reason, recorder);
        } catch (jeErr) {
          console.warn('Cash movement journal skipped:', jeErr);
        }

        appendAuditLog(db, {
          action: 'pos_cash_movement',
          actorUsername: auth.username || 'cashier',
          actorDisplayName: recorder,
          actorRole: auth.role || 'cashier',
          targetType: 'pos_shift',
          targetId: activeShift.shiftNumber,
          summary: `${
            movementType === 'cash_drop' ? 'سحب فائض للخزينة' : 'تغذية فكّة للدرج'
          } بمبلغ ${amount} ج.م على الوردية ${activeShift.shiftNumber} — ${reason}`,
          afterValue: movementEntry,
          ipAddress: clientIp,
        });

        return NextResponse.json({
          success: true,
          movement: movementEntry,
          activeShift: maskShiftForCaller(activeShift),
        });
      }

      // 2.6 CORRECT PAYMENT METHOD ON ACTIVE-SHIFT INVOICE (تصحيح وسيلة الدفع بكود المدير)
      if (action === 'correct_payment_method') {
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
          return NextResponse.json(
            { error: 'يرجى تحديد الفاتورة ووسيلة الدفع الصحيحة (نقدي / فيزا / إنستاباي / فودافون كاش)' },
            { status: 400 }
          );
        }

        const order = db.orders.find(
          (o) => o.id === targetId || o.orderNumber.toLowerCase() === targetId.toLowerCase()
        );
        if (!order || order.status === 'cancelled') {
          return NextResponse.json(
            { error: 'الفاتورة غير موجودة أو ملغاة ولا يمكن تعديل وسيلة دفعها' },
            { status: 404 }
          );
        }

        const corrLockErr = getAccountingLockError(
          order.createdAt,
          db.settings,
          `تصحيح وسيلة دفع الفاتورة #${order.orderNumber}`
        );
        if (corrLockErr) {
          return NextResponse.json({ error: corrLockErr }, { status: 423 });
        }

        const linkedShift = order.shiftId
          ? db.posShifts.find((s) => s.id === order.shiftId)
          : undefined;
        if (!canSeeProfits) {
          if (!linkedShift || linkedShift.status !== 'open') {
            return NextResponse.json(
              { error: 'لا يمكن للكاشير تعديل وسيلة دفع فاتورة من وردية مغلقة — يرجى مراجعة المدير' },
              { status: 403 }
            );
          }
          const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
            username: auth.username || 'cashier',
            displayName: auth.displayName,
            role: auth.role,
            ipAddress: clientIp,
            contextLabel: `تصحيح وسيلة دفع فاتورة #${order.orderNumber}`,
          });
          if (!pinCheck.ok) {
            return NextResponse.json(
              { error: pinCheck.error || 'يتطلب تعديل وسيلة الدفع اعتماد كود المدير السري' },
              { status: pinCheck.status || 403 }
            );
          }
        }

        const newRef = typeof body.paymentReference === 'string' ? body.paymentReference.trim() : '';
        if (
          db.settings.requireElectronicPaymentRef !== false &&
          (nextMethod === 'vodafone_cash' || nextMethod === 'instapay') &&
          !newRef
        ) {
          return NextResponse.json(
            { error: 'يرجى إدخال رقم العملية المرجعي للتحويل الإلكتروني' },
            { status: 400 }
          );
        }

        const oldMethod = order.paymentMethod;
        const oldSplits = order.paymentSplits;
        const orderTotal = Number(order.total) || 0;

        if (linkedShift) {
          const adjust = (pm: string, delta: number) => {
            if (!delta) return;
            if (pm === 'cod' || pm === 'cash') {
              if (order.posOrderType === 'phone_delivery') return;
              linkedShift.cashSales = Math.max(0, Math.round(((linkedShift.cashSales || 0) + delta) * 100) / 100);
              linkedShift.cashSalesTotal = Math.max(0, Math.round(((linkedShift.cashSalesTotal || 0) + delta) * 100) / 100);
            } else if (pm === 'card') {
              linkedShift.cardSales = Math.max(0, Math.round(((linkedShift.cardSales || 0) + delta) * 100) / 100);
              linkedShift.cardSalesTotal = Math.max(0, Math.round(((linkedShift.cardSalesTotal || 0) + delta) * 100) / 100);
            } else if (pm === 'vodafone_cash') {
              linkedShift.vodafoneCashTotal = Math.max(0, Math.round(((linkedShift.vodafoneCashTotal || 0) + delta) * 100) / 100);
            } else if (pm === 'instapay') {
              linkedShift.instapayTotal = Math.max(0, Math.round(((linkedShift.instapayTotal || 0) + delta) * 100) / 100);
            } else if (pm === 'credit') {
              linkedShift.creditSalesTotal = Math.max(0, Math.round(((linkedShift.creditSalesTotal || 0) + delta) * 100) / 100);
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

        const corrActor = auth.displayName || auth.username || 'الكاشير';
        // Reverse any prior credit balance due if old payment included credit
        const prevCreditDue = Math.max(
          0,
          (Number(order.creditDueAmount) || 0) - (Number(order.creditPaidAmount) || 0)
        );
        if (prevCreditDue > 0 && order.customerPhone) {
          const creditMember = db.vipMembers.find((m) => m.phone === order.customerPhone);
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

        // Sync Treasury & GL reclassification for payment method correction
        try {
          reverseOrderDirectTreasury(db, order.orderNumber, 'تصحيح وسيلة الدفع', corrActor);
          recordOrderElectronicTreasury(db, order, corrActor);
        } catch (trsErr) {
          console.warn('Payment correction treasury sync skipped:', trsErr);
        }
        try {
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
        } catch (jeErr) {
          console.warn('Payment correction journal skipped:', jeErr);
        }

        appendAuditLog(db, {
          action: 'pos_payment_correction',
          actorUsername: auth.username || 'cashier',
          actorDisplayName: auth.displayName || auth.username || 'الكاشير',
          actorRole: auth.role || 'cashier',
          targetType: 'order',
          targetId: order.orderNumber,
          summary: `تصحيح وسيلة دفع الفاتورة #${order.orderNumber} (${orderTotal} ج.م): ${oldMethod} ← ${nextMethod}${
            newRef ? ` (مرجع: ${newRef})` : ''
          }`,
          beforeValue: { paymentMethod: oldMethod, paymentSplits: oldSplits },
          afterValue: { paymentMethod: nextMethod, paymentReference: newRef || undefined },
          ipAddress: clientIp,
        });

        return NextResponse.json({
          success: true,
          order: canSeeProfits ? order : sanitizeOrderForCashier(order),
          activeShift: maskShiftForCaller(linkedShift || null),
        });
      }

      // 2.7 AUTHORIZE MANUAL CASH DRAWER OPEN (فتح الدرج يدوياً بدون بيع بكود المدير + توثيق)
      if (action === 'authorize_manual_drawer_open') {
        const reason = String(body.reason || '').trim();
        if (!reason) {
          return NextResponse.json(
            { error: 'يرجى كتابة سبب فتح الدرج يدوياً لتوثيقه في سجل الرقابة' },
            { status: 400 }
          );
        }
        if (!canSeeProfits) {
          const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
            username: auth.username || 'cashier',
            displayName: auth.displayName,
            role: auth.role,
            ipAddress: clientIp,
            contextLabel: 'فتح درج النقدية يدوياً بدون بيع',
          });
          if (!pinCheck.ok) {
            return NextResponse.json(
              { error: pinCheck.error || 'فتح الدرج يدوياً بدون بيع يتطلب كود المدير السري' },
              { status: pinCheck.status || 403 }
            );
          }
        }
        appendAuditLog(db, {
          action: 'manual_drawer_open',
          actorUsername: auth.username || 'cashier',
          actorDisplayName: auth.displayName || auth.username || 'الكاشير',
          actorRole: auth.role || 'cashier',
          targetType: 'cash_drawer',
          targetId: body.registerId || 'reg-1',
          summary: `فتح درج النقدية يدوياً بدون عملية بيع — السبب: ${reason}`,
          ipAddress: clientIp,
        });
        return NextResponse.json({ success: true, authorized: true });
      }

      // 2.8 LOG RECEIPT REPRINT (توثيق إعادة طباعة الإيصال وزيادة عداد النسخ المكررة)
      if (action === 'log_receipt_reprint') {
        const targetId = String(body.orderId || body.orderNumber || '').trim();
        const order = db.orders.find(
          (o) => o.id === targetId || o.orderNumber.toLowerCase() === targetId.toLowerCase()
        );
        if (!order) {
          return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 });
        }
        order.reprintCount = (order.reprintCount || 0) + 1;
        appendAuditLog(db, {
          action: 'pos_receipt_reprint',
          actorUsername: auth.username || 'cashier',
          actorDisplayName: auth.displayName || auth.username || 'الكاشير',
          actorRole: auth.role || 'cashier',
          targetType: 'order',
          targetId: order.orderNumber,
          summary: `إعادة طباعة نسخة مكررة (#${order.reprintCount}) من الفاتورة #${order.orderNumber} (${order.total} ج.م)`,
          ipAddress: clientIp,
        });
        return NextResponse.json({
          success: true,
          reprintCount: order.reprintCount,
        });
      }

      // 2.9 LOG ANTI-THEFT POS EXCEPTIONS (حذف سطر من السلة / حذف فاتورة معلقة)
      if (action === 'log_pos_exception') {
        const exType = body.exceptionType === 'held_invoice_deleted'
          ? 'pos_held_invoice_deleted'
          : 'pos_cart_item_removed';
        const details = String(body.details || '').trim().slice(0, 220);
        const estAmount = Number(body.amount) || 0;
        appendAuditLog(db, {
          action: exType,
          actorUsername: auth.username || 'cashier',
          actorDisplayName: auth.displayName || auth.username || 'الكاشير',
          actorRole: auth.role || 'cashier',
          targetType: 'pos_cart',
          targetId: String(body.shiftId || body.registerId || 'pos'),
          summary: details || (exType === 'pos_held_invoice_deleted' ? 'إلغاء فاتورة معلقة' : 'حذف صنف من السلة'),
          afterValue: estAmount > 0 ? { estimatedAmount: estAmount } : undefined,
          ipAddress: clientIp,
        });
        return NextResponse.json({ success: true });
      }

      // 3. ADD PETTY CASH EXPENSE FROM DRAWER (WITH PIN THRESHOLD & AUDIT LOG)
      if (action === 'add_expense' || action === 'expense') {
        const title = (body.title || body.description || '').trim();
        const amount = Math.max(0, Math.round((Number(body.amount) || 0) * 100) / 100);
        if (!title || amount <= 0) {
          return NextResponse.json(
            { error: 'يرجى إدخال بيان المصروف والمبلغ بشكل صحيح' },
            { status: 400 }
          );
        }

        const activeShift = resolveActiveShift(
          db.posShifts,
          body.registerId,
          body.shiftId,
          auth.username || auth.staffId
        );
        const isShiftWorkMode = db.settings?.posWorkMode === 'shift';
        if (!activeShift && !canSeeProfits && isShiftWorkMode) {
          return NextResponse.json(
            { error: 'يجب فتح وردية كاشير أولاً لتسجيل مصروف نثري من الدرج' },
            { status: 400 }
          );
        }

        const pinThreshold = Number(db.settings?.maxCashierExpenseWithoutPin ?? 100);
        if (!canSeeProfits && amount > pinThreshold) {
          if (!body.managerPin || !String(body.managerPin).trim()) {
            return NextResponse.json(
              {
                error: `المصروفات التي تتجاوز ${pinThreshold} ج.م تتطلب اعتماد كود المدير السري`,
                requiresManagerPin: true,
              },
              { status: 403 }
            );
          }
          const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
            username: auth.username || 'cashier',
            displayName: auth.displayName,
            role: auth.role,
            ipAddress: clientIp,
            contextLabel: `مصروف درج بمبلغ ${amount} ج.م (${title})`,
          });
          if (!pinCheck.ok) {
            return NextResponse.json(
              {
                error:
                  pinCheck.error ||
                  `المصروفات التي تتجاوز ${pinThreshold} ج.م تتطلب اعتماد كود المدير السري`,
                requiresManagerPin: true,
              },
              { status: pinCheck.status || 403 }
            );
          }
        }

        const newExpense: PosExpense = {
          id: `exp-${Date.now()}`,
          shiftId: activeShift?.id,
          registerId: activeShift?.registerId || body.registerId || 'reg-1',
          title,
          amount,
          category: body.category || 'other',
          createdBy: auth.displayName || auth.username || 'كاشير نقطة البيع',
          notes: body.notes?.trim() || undefined,
          createdAt: new Date().toISOString(),
        };

        db.posExpenses.unshift(newExpense);

        try {
          postPosExpenseJournal(db, newExpense, Boolean(activeShift), newExpense.createdBy || 'cashier');
        } catch (jeErr) {
          console.warn('POS expense journal skipped:', jeErr);
        }

        if (activeShift) {
          activeShift.expenses = Math.round(((activeShift.expenses || 0) + amount) * 100) / 100;
          activeShift.expensesTotal = Math.round(((activeShift.expensesTotal || 0) + amount) * 100) / 100;
          activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
          activeShift.expectedCashInDrawer = activeShift.expectedCash;
        } else {
          // Paid directly from main_safe when no shift is open (Daily mode / Admin direct expense)
          recordTreasuryTransaction(db, {
            accountId: 'main_safe',
            direction: 'out',
            category: 'pos_expense_safe',
            amount,
            referenceId: newExpense.id,
            title: `مصروف تشغيلي من الخزينة: ${title}`,
            notes: newExpense.notes,
            recordedBy: newExpense.createdBy || 'cashier',
          });
        }

        appendAuditLog(db, {
          action: 'expense_edit',
          actorUsername: auth.username || 'cashier',
          actorDisplayName: newExpense.createdBy,
          actorRole: auth.role || 'cashier',
          targetType: 'expense',
          targetId: newExpense.id,
          summary: `تسجيل مصروف درج "${title}" بمبلغ ${amount} ج.م${
            activeShift ? ` (وردية ${activeShift.shiftNumber})` : ''
          }`,
          afterValue: newExpense,
          ipAddress: clientIp,
        });

        return NextResponse.json({
          success: true,
          expense: newExpense,
          activeShift: maskShiftForCaller(activeShift || null),
        });
      }

      // 3B. EDIT OPERATING EXPENSE (Super Admin / Admin only)
      if (action === 'edit_expense') {
        if (auth.role !== 'super_admin' && auth.role !== 'admin') {
          return NextResponse.json(
            { error: 'عزل الأدوار: تعديل المصروفات متاح لمدير النظام فقط (403)' },
            { status: 403 }
          );
        }
        const expenseId = body.expenseId || body.id;
        if (!expenseId) {
          return NextResponse.json({ error: 'معرف المصروف مطلوب' }, { status: 400 });
        }
        const expense = (db.posExpenses || []).find((e) => e.id === expenseId);
        if (!expense) {
          return NextResponse.json({ error: 'المصروف المطلوب غير موجود' }, { status: 404 });
        }
        const expEditLockErr = getAccountingLockError(expense.createdAt, db.settings, `المصروف "${expense.title}"`);
        if (expEditLockErr) {
          return NextResponse.json({ error: expEditLockErr }, { status: 423 });
        }
        const oldAmount = Number(expense.amount) || 0;
        const oldTitle = expense.title;
        const nextTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : expense.title;
        const nextAmount =
          body.amount !== undefined
            ? Math.round((Number(body.amount) || 0) * 100) / 100
            : oldAmount;
        if (nextAmount <= 0) {
          return NextResponse.json({ error: 'قيمة المصروف يجب أن تكون أكبر من صفر' }, { status: 400 });
        }
        expense.title = nextTitle;
        expense.amount = nextAmount;
        if (typeof body.category === 'string' && body.category.trim()) {
          expense.category = body.category.trim();
        }
        if (typeof body.notes === 'string') {
          expense.notes = body.notes.trim() || undefined;
        }
        if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
          expense.createdAt = new Date(body.createdAt).toISOString();
        }

        const delta = Math.round((nextAmount - oldAmount) * 100) / 100;
        const expEditor = auth.displayName || auth.username || 'super_admin';
        if (expense.shiftId && delta !== 0 && Array.isArray(db.posShifts)) {
          const linkedShift = db.posShifts.find((s) => s.id === expense.shiftId);
          if (linkedShift) {
            linkedShift.expenses = Math.max(0, Math.round(((linkedShift.expenses || 0) + delta) * 100) / 100);
            linkedShift.expensesTotal = Math.max(0, Math.round(((linkedShift.expensesTotal || 0) + delta) * 100) / 100);
            linkedShift.expectedCash = computeExpectedDrawerCash(linkedShift);
            linkedShift.expectedCashInDrawer = linkedShift.expectedCash;
          }
        } else if (!expense.shiftId && Math.abs(delta) >= 0.01) {
          recordTreasuryTransaction(db, {
            accountId: 'main_safe',
            direction: delta > 0 ? 'out' : 'in',
            category: 'pos_expense_safe',
            amount: Math.abs(delta),
            referenceId: expense.id,
            title: `تسوية تعديل مصروف "${expense.title}" (${oldAmount} ← ${nextAmount} ج.م)`,
            recordedBy: expEditor,
          });
        }
        if (Math.abs(delta) >= 0.01) {
          try {
            reverseJournalEntriesForReference(
              db,
              ['pos_expense'],
              expense.id,
              `تعديل مصروف "${oldTitle}"`,
              expEditor
            );
            postPosExpenseJournal(db, expense, Boolean(expense.shiftId), expEditor);
          } catch (jeErr) {
            console.warn('Edit expense journal sync skipped:', jeErr);
          }
        }

        appendAuditLog(db, {
          actorUsername: auth.displayName || auth.username || 'super_admin',
          actorRole: auth.role || 'super_admin',
          action: 'expense_edit',
          targetType: 'expense',
          targetId: expense.id,
          summary: `تعديل مصروف تشغيلي "${oldTitle}": ${oldAmount} ← ${nextAmount} ج.م`,
          beforeValue: { title: oldTitle, amount: oldAmount },
          afterValue: { title: expense.title, amount: expense.amount },
        });

        return NextResponse.json({
          success: true,
          expense,
          message: 'تم تعديل المصروف وتحديث التقارير بنجاح',
        });
      }

      // 3C. DELETE OPERATING EXPENSE (Super Admin / Admin only)
      if (action === 'delete_expense') {
        if (auth.role !== 'super_admin' && auth.role !== 'admin') {
          return NextResponse.json(
            { error: 'عزل الأدوار: حذف المصروفات متاح لمدير النظام فقط (403)' },
            { status: 403 }
          );
        }
        const expenseId = body.expenseId || body.id;
        if (!expenseId) {
          return NextResponse.json({ error: 'معرف المصروف مطلوب' }, { status: 400 });
        }
        const idx = (db.posExpenses || []).findIndex((e) => e.id === expenseId);
        if (idx === -1) {
          return NextResponse.json({ error: 'المصروف غير موجود' }, { status: 404 });
        }
        const expDelLockErr = getAccountingLockError(
          db.posExpenses[idx].createdAt,
          db.settings,
          `حذف المصروف "${db.posExpenses[idx].title}"`
        );
        if (expDelLockErr) {
          return NextResponse.json({ error: expDelLockErr }, { status: 423 });
        }
        const [removed] = db.posExpenses.splice(idx, 1);
        const expDeleter = auth.displayName || auth.username || 'super_admin';
        if (removed.shiftId && Array.isArray(db.posShifts)) {
          const linkedShift = db.posShifts.find((s) => s.id === removed.shiftId);
          if (linkedShift) {
            linkedShift.expenses = Math.max(0, Math.round(((linkedShift.expenses || 0) - removed.amount) * 100) / 100);
            linkedShift.expensesTotal = Math.max(0, Math.round(((linkedShift.expensesTotal || 0) - removed.amount) * 100) / 100);
            linkedShift.expectedCash = computeExpectedDrawerCash(linkedShift);
            linkedShift.expectedCashInDrawer = linkedShift.expectedCash;
          }
        } else if (!removed.shiftId && removed.amount > 0) {
          recordTreasuryTransaction(db, {
            accountId: 'main_safe',
            direction: 'in',
            category: 'pos_expense_safe',
            amount: removed.amount,
            referenceId: removed.id,
            title: `استرداد خزينة لحذف المصروف "${removed.title}"`,
            recordedBy: expDeleter,
          });
        }
        try {
          reverseJournalEntriesForReference(
            db,
            ['pos_expense'],
            removed.id,
            `حذف مصروف "${removed.title}"`,
            expDeleter
          );
        } catch (jeErr) {
          console.warn('Delete expense journal reversal skipped:', jeErr);
        }

        appendAuditLog(db, {
          actorUsername: auth.displayName || auth.username || 'super_admin',
          actorRole: auth.role || 'super_admin',
          action: 'expense_edit',
          targetType: 'expense',
          targetId: removed.id,
          summary: `حذف مصروف تشغيلي "${removed.title}" بقيمة ${removed.amount} ج.م`,
        });

        return NextResponse.json({
          success: true,
          message: 'تم حذف المصروف وتحديث صافي الربح بنجاح',
        });
      }

      // 4. UPDATE ONLINE ORDER STATUS FROM CASHIER QUEUE
      if (action === 'update_order_status') {
        const orderId = body.orderId;
        const status: OrderStatus = body.status;
        const order = db.orders.find(
          (o) => o.id === orderId || o.orderNumber === orderId
        );
        if (!order) {
          return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
        }
        const prevStatus = order.status;
        if (status === 'cancelled' && prevStatus !== 'cancelled') {
          if (!canSeeProfits) {
            const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
              username: auth.username || 'cashier',
              displayName: auth.displayName,
              role: auth.role,
              ipAddress: clientIp,
              contextLabel: `إلغاء الطلب #${order.orderNumber}`,
            });
            if (!pinCheck.ok) {
              return NextResponse.json(
                {
                  error:
                    pinCheck.error ||
                    'إلغاء الطلبات يتطلب اعتماد كود المدير السري لمنع التلاعب',
                  requiresManagerPin: true,
                },
                { status: pinCheck.status || 403 }
              );
            }
          }
          reverseOrderEffects(db, order);
          appendAuditLog(db, {
            action: 'order_cancel',
            actorUsername: auth.username || 'cashier',
            actorDisplayName: auth.displayName || auth.username || 'الكاشير',
            actorRole: auth.role || 'cashier',
            targetType: 'order',
            targetId: order.id,
            summary: `إلغاء الطلب #${order.orderNumber} واسترداد الرصيد للمخزون (الإجمالي: ${order.total} ج.م)`,
            ipAddress: clientIp,
          });
        } else if (status !== 'cancelled' && prevStatus === 'cancelled') {
          const reapply = reapplyOrderEffects(db, order);
          if (!reapply.ok) {
            return NextResponse.json({ error: reapply.error }, { status: 400 });
          }
        }
        order.status = status;
        if (status === 'delivery_failed' && typeof body.deliveryFailureReason === 'string') {
          order.deliveryFailureReason = body.deliveryFailureReason.trim() || undefined;
        }
        if (body.riderId !== undefined) {
          order.riderId = body.riderId || undefined;
        }
        if (body.riderName !== undefined) {
          order.riderName = body.riderName || undefined;
        }
        if (status === 'delivered') {
          if (!order.deliveredAt) {
            order.deliveredAt = new Date().toISOString();
          }
          if (order.paymentMethod === 'cod' && (order.orderSource !== 'pos' || order.posOrderType === 'phone_delivery')) {
            if (order.cashCollected === undefined) {
              order.cashCollected = order.total;
            }
            if (order.riderCodSettled === undefined) {
              order.riderCodSettled = false;
            }
          }
          awardPendingVipCashback(db, order);
          const posQueueActor = auth.displayName || auth.username || 'cashier';
          try {
            recordOrderElectronicTreasury(db, order, posQueueActor);
          } catch (trsErr) {
            console.warn('POS queue delivery electronic treasury skipped:', trsErr);
          }
          try {
            postSaleOrderJournal(db, order, posQueueActor);
          } catch (jeErr) {
            console.warn('POS queue delivery journal skipped:', jeErr);
          }
        }
        return NextResponse.json({
          success: true,
          order: canSeeProfits ? order : sanitizeOrderForCashier(order),
        });
      }

      // 4.1 ASSIGN RIDER TO ONLINE/DELIVERY ORDER FROM CASHIER TERMINAL
      if (action === 'assign_rider') {
        const orderId = body.orderId;
        const order = db.orders.find(
          (o) => o.id === orderId || o.orderNumber === orderId
        );
        if (!order) {
          return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
        }
        order.riderId = body.riderId || undefined;
        order.riderName = body.riderName || undefined;
        return NextResponse.json({
          success: true,
          order: canSeeProfits ? order : sanitizeOrderForCashier(order),
        });
      }

      // 4.2 SETTLE RIDER COD CUSTODY INTO ACTIVE CASHIER DRAWER OR MAIN SAFE
      if (action === 'settle_rider_cod') {
        const activeShift = resolveActiveShift(
          db.posShifts,
          body.registerId,
          body.shiftId,
          auth.username || auth.staffId
        );
        const allowSafeSettlement = !activeShift && (canSeeProfits || db.settings?.posWorkMode !== 'shift');
        if (!activeShift && !allowSafeSettlement) {
          return NextResponse.json(
            { error: 'لا توجد وردية كاشير مفتوحة حالياً لاستلام وتوريد نقدية المندوب بالدرج' },
            { status: 400 }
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
          if (targetOrderId) {
            return o.id === targetOrderId || o.orderNumber === targetOrderId;
          }
          if (targetOrderIds.length > 0) {
            return targetOrderIds.includes(o.id) || targetOrderIds.includes(o.orderNumber);
          }
          if (targetRiderId) {
            return o.riderId === targetRiderId;
          }
          return settleAll;
        });

        if (eligibleOrders.length === 0) {
          return NextResponse.json(
            { error: 'لا توجد طلبات دفع عند الاستلام (COD) مسلّمة وغير مسوّاة مطابقة للتوريد' },
            { status: 400 }
          );
        }

        const nowIso = new Date().toISOString();
        const receiverLabel = auth.displayName || auth.username || activeShift?.cashierName || 'كاشير الفرع';
        let settledAmount = 0;

        for (const ord of eligibleOrders) {
          const collected = Math.max(0, Math.round(Number(ord.cashCollected ?? ord.total ?? 0) * 100) / 100);
          ord.cashCollected = collected;
          ord.riderCodSettled = true;
          ord.riderCodSettledAt = nowIso;
          ord.riderCodSettledShiftId = activeShift?.id;
          ord.riderCodSettledBy = receiverLabel;
          settledAmount = Math.round((settledAmount + collected) * 100) / 100;
        }

        const settlementRef =
          eligibleOrders.length === 1
            ? eligibleOrders[0].orderNumber
            : `COD-${eligibleOrders.length}-${Date.now().toString().slice(-4)}`;

        if (activeShift) {
          activeShift.riderCodSettledTotal = Math.round(
            ((activeShift.riderCodSettledTotal || 0) + settledAmount) * 100
          ) / 100;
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

        try {
          postRiderCodSettlementJournal(
            db,
            settlementRef,
            settledAmount,
            Boolean(activeShift),
            receiverLabel
          );
        } catch (jeErr) {
          console.warn('Rider COD settlement journal skipped:', jeErr);
        }

        appendAuditLog(db, {
          action: 'pos_cash_movement',
          actorUsername: auth.username || 'cashier',
          actorDisplayName: receiverLabel,
          actorRole: auth.role || 'cashier',
          targetType: 'rider_cod',
          targetId: settlementRef,
          summary: `توريد عهدة مناديب التوصيل (${eligibleOrders.length} طلب) بإجمالي ${settledAmount} ج.م إلى ${
            activeShift ? `درج الوردية #${activeShift.shiftNumber}` : 'الخزينة الرئيسية'
          }`,
          afterValue: {
            settledCount: eligibleOrders.length,
            settledAmount,
            orderNumbers: eligibleOrders.map((o) => o.orderNumber),
          },
          ipAddress: clientIp,
        });

        return NextResponse.json({
          success: true,
          settledCount: eligibleOrders.length,
          settledAmount,
          settledOrders: canSeeProfits
            ? eligibleOrders
            : eligibleOrders.map(sanitizeOrderForCashier),
          activeShift: maskShiftForCaller(activeShift || null),
        });
      }

      // 4.2.5 VERIFY MANAGER SECRET PIN (التحقق من كود المدير السري مع حماية القفل المؤقت)
      if (action === 'verify_manager_pin') {
        const pinCheck = verifyManagerPinWithLockout(db, body.managerPin ?? body.pin, {
          username: auth.username || 'cashier',
          displayName: auth.displayName,
          role: auth.role,
          ipAddress: clientIp,
          contextLabel: String(body.contextLabel || 'تحقق كود المدير'),
        });
        if (!pinCheck.ok) {
          return NextResponse.json(
            {
              success: false,
              valid: false,
              error: pinCheck.error || 'كود المدير السري غير صحيح',
            },
            { status: pinCheck.status || 403 }
          );
        }
        return NextResponse.json({ success: true, valid: true });
      }

      // 4.2.6 PARTNER WITHDRAWAL PERMANENTLY REMOVED (Task 8 — Single-owner policy)
      if (action === 'record_partner_withdrawal') {
        return NextResponse.json(
          {
            error:
              'تم إلغاء ميزة مسحوبات الشركاء نهائياً — النظام لمالك واحد فقط ولا يُسمح بأي سحب بدون دفع أو بسعر مخفض.',
          },
          { status: 410 }
        );
      }

      // 4.3 PARTIAL & FULL POS RETURNS (مرتجع جزئي أو كلي للفواتير مع حماية السعر والكاش باك والمكونات)
      if (action === 'create_return') {
        if (auth.role === 'cashier') {
          const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
            username: auth.username || 'cashier',
            displayName: auth.displayName,
            role: auth.role,
            ipAddress: clientIp,
            contextLabel: `اعتماد مرتجع فاتورة ${body.orderNumber || body.orderId || ''}`,
          });
          if (!pinCheck.ok) {
            return NextResponse.json(
              {
                error:
                  pinCheck.error ||
                  'كود المدير السري غير صحيح — لا يمكن للكاشير اعتماد المرتجع بدون كود المدير',
              },
              { status: pinCheck.status || 403 }
            );
          }
        }
        const targetId = String(body.orderId || body.orderNumber || '').trim();
        if (!targetId) {
          return NextResponse.json(
            { error: 'يرجى تحديد رقم الفاتورة المراد استرجاعها' },
            { status: 400 }
          );
        }

        const order = db.orders.find(
          (o) =>
            o.id === targetId ||
            o.orderNumber.toLowerCase() === targetId.toLowerCase()
        );
        if (!order) {
          return NextResponse.json(
            { error: `الفاتورة «${targetId}» غير موجودة في السجل` },
            { status: 404 }
          );
        }
        if (order.status === 'cancelled') {
          return NextResponse.json(
            { error: 'هذه الفاتورة ملغاة بالفعل ولا يمكن إجراء مرتجع إضافي عليها' },
            { status: 400 }
          );
        }

        const returnReasonStr = String(body.reason || '').trim();
        if (returnReasonStr.length < 2) {
          return NextResponse.json(
            { error: 'يرجى إدخال سبب الارتجاع (إلزامي قبل إتمام عملية الاسترجاع)' },
            { status: 400 }
          );
        }

        const returnLockErr = getAccountingLockError(
          new Date().toISOString(),
          db.settings,
          `مرتجع مبيعات على الفاتورة #${order.orderNumber}`
        );
        if (returnLockErr) {
          return NextResponse.json({ error: returnLockErr }, { status: 423 });
        }

        const rawReturnItems: PosReturnItem[] = Array.isArray(body.items) ? body.items : [];
        if (rawReturnItems.length === 0) {
          return NextResponse.json(
            { error: 'يرجى تحديد صنف واحد على الأقل للاسترجاع' },
            { status: 400 }
          );
        }

        const alreadyReturned = Number(order.returnedAmountTotal || 0);
        const maxRefundable = Math.max(0, Math.round((order.total - alreadyReturned) * 100) / 100);
        if (maxRefundable <= 0) {
          return NextResponse.json(
            { error: 'تم استرجاع كامل قيمة هذه الفاتورة مسبقاً' },
            { status: 400 }
          );
        }

        const processedItems: PosReturnItem[] = [];
        const matchedOrigByProcessed: CartItem[] = [];
        let computedRefundTotal = 0;
        const netItemsPayable = Math.max(0, (order.total || 0) - (order.shippingCost || 0));
        const prorationRatio =
          (order.subtotal || 0) > 0 && netItemsPayable > 0
            ? netItemsPayable / order.subtotal
            : 1;

        for (const ri of rawReturnItems) {
          const rQty = Math.max(0, Number(ri.returnQty) || 0);
          if (rQty <= 0) continue;
          const origItem = order.items.find(
            (oi) =>
              (ri.cartItemId && oi.cartItemId === ri.cartItemId) ||
              oi.productId === ri.productId
          );
          if (!origItem) {
            return NextResponse.json(
              { error: `الصنف «${ri.productName || ri.productId}» غير موجود في الفاتورة الأصلية` },
              { status: 400 }
            );
          }
          const previouslyReturnedQty = (order.returnRecords || []).reduce((sum, rec) => {
            const matchedPrev = (rec.items || []).find(
              (pi) =>
                (origItem.cartItemId && pi.cartItemId === origItem.cartItemId) ||
                pi.productId === origItem.productId
            );
            return sum + (matchedPrev?.returnQty || 0);
          }, 0);
          if (rQty + previouslyReturnedQty > origItem.quantity + 1e-6) {
            return NextResponse.json(
              {
                error: `الكمية المرتجعة (${rQty}) للصنف «${origItem.productName}» تتجاوز المتبقي القابل للاسترجاع (${Math.max(0, origItem.quantity - previouslyReturnedQty)})`,
              },
              { status: 400 }
            );
          }

          // Server-enforced refund ceiling: never trust arbitrary higher client refundAmount!
          const serverLineMax = Math.round(origItem.unitPrice * rQty * prorationRatio * 100) / 100;
          const clientLineRefund =
            typeof ri.refundAmount === 'number' && ri.refundAmount >= 0
              ? Math.round(ri.refundAmount * 100) / 100
              : serverLineMax;
          const lineRefund = Math.min(serverLineMax, clientLineRefund);

          const condition: 'restock' | 'damaged' =
            ri.condition === 'damaged' ? 'damaged' : 'restock';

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
          return NextResponse.json(
            { error: 'يرجى إدخال كمية مرتجع صحيحة أكبر من صفر' },
            { status: 400 }
          );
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
          auth.username || auth.staffId
        );

        if (
          refundMethod === 'cash' &&
          !activeShift &&
          db.settings?.posWorkMode === 'shift' &&
          body.allowNoShiftRefund !== true
        ) {
          return NextResponse.json(
            { error: 'يجب فتح وردية كاشير أولاً لرد المبلغ نقداً من الدرج، أو اختيار الرد لمحفظة العميل' },
            { status: 400 }
          );
        }

        const processorName = auth.displayName || auth.username || 'كاشير الفرع';

        // Apply physical inventory restock via immutable stock ledger (including boxes, promos & BOM raw materials)
        const restockProductDelta = (prodId: string, deltaStock: number) => {
          const targetProd = db.products.find((p) => p.id === prodId);
          if (!targetProd || !(deltaStock > 0)) return;
          applyStockMovement(db, {
            product: targetProd,
            warehouseId: order.warehouseId || 'wh-pos',
            movementType: 'sale_return_in',
            qtyDelta: deltaStock,
            referenceType: 'pos_return',
            referenceId: order.orderNumber,
            actorUsername: auth.username || processorName,
            notes: `مرتجع مبيعات سليم على فاتورة #${order.orderNumber}`,
          });
        };

        for (let i = 0; i < processedItems.length; i++) {
          const pItem = processedItems[i];
          const origItem = matchedOrigByProcessed[i];

          if (pItem.condition === 'restock') {
            if (origItem.isPartitionedBox && Array.isArray(origItem.partitionedSlots)) {
              for (const slot of origItem.partitionedSlots) {
                const slotGrams =
                  slot.slotGrams ||
                  slot.weightGrams ||
                  (origItem.partitionedBoxSize === 'roqan_4' ? 100 : 125);
                restockProductDelta(slot.productId, (slotGrams * pItem.returnQty) / 1000);
              }
            } else if (origItem.isCustomMix && Array.isArray(origItem.customBreakdown)) {
              const cap = Number(origItem.boxCapacityGrams) || 500;
              for (const b of origItem.customBreakdown) {
                const g = b.weightGrams || (cap * (b.percentage || 0)) / 100;
                restockProductDelta(b.productId, (g * pItem.returnQty) / 1000);
              }
            } else if (
              (origItem.isFlashPromo && origItem.flashPromoId) ||
              (typeof origItem.productId === 'string' && origItem.productId.startsWith('flash-promo-'))
            ) {
              const promoId =
                origItem.flashPromoId ||
                (typeof origItem.productId === 'string'
                  ? origItem.productId.replace('flash-promo-', '')
                  : '');
              const promo = (db.flashPromotions || db.promotions || []).find((p) => p.id === promoId);
              if (promo && Array.isArray(promo.items)) {
                for (const pi of promo.items) {
                  const g = (Number(pi.weightGrams) || 250) * (Number(pi.quantity) || 1);
                  restockProductDelta(pi.productId, (g * pItem.returnQty) / 1000);
                }
              }
            } else {
              const prod = db.products.find((p) => p.id === pItem.productId);
              if (prod) {
                const deltaStock = isUnitProduct(prod)
                  ? pItem.returnQty
                  : ((pItem.weightGrams || 250) * pItem.returnQty) / 1000;
                restockProductDelta(prod.id, deltaStock);

                // Also restock BOM raw materials if configured
                const bomRecipe = (db.bomRecipes || []).find((r) => r.parentProductId === prod.id);
                if (bomRecipe && Array.isArray(bomRecipe.ingredients)) {
                  for (const ing of bomRecipe.ingredients) {
                    const rawProd = db.products.find((p) => p.id === ing.rawProductId);
                    if (!rawProd || rawProd.id === prod.id) continue;
                    const rawDelta =
                      ing.isUnitRaw || isUnitProduct(rawProd)
                        ? ing.deductGramsOrUnits * pItem.returnQty
                        : (ing.deductGramsOrUnits * pItem.returnQty) / 1000;
                    restockProductDelta(rawProd.id, rawDelta);
                  }
                }
              }
            }
          } else {
            const prod = db.products.find((p) => p.id === pItem.productId);
            if (!prod) continue;
            const deltaStock = isUnitProduct(prod)
              ? pItem.returnQty
              : ((pItem.weightGrams || 250) * pItem.returnQty) / 1000;
            const roundedDelta = Math.round(deltaStock * 1000) / 1000;

            if (!Array.isArray(db.inventoryAdjustments)) db.inventoryAdjustments = [];
            const unitCost = prod.costPerKg || Math.round((prod.pricePerKg || 200) * 0.7);
            const spoilageEntry: InventoryAdjustment = {
              id: `adj-ret-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              adjustmentNumber: `ADJ-RET-${100 + db.inventoryAdjustments.length}`,
              productId: prod.id,
              productName: prod.name,
              previousStockKg: prod.stockKg || 0,
              newStockKg: prod.stockKg || 0,
              differenceKg: -roundedDelta,
              unitCostPerKg: unitCost,
              totalCostImpact: -Math.round(roundedDelta * unitCost * 100) / 100,
              reason: 'damaged_spoilage',
              reasonLabel: 'مرتجع مبيعات تالف (لا يعود للمخزون السليم)',
              notes: `مرتجع فاتورة #${order.orderNumber}`,
              adjustedBy: processorName,
              adjustedByRole: auth.role || 'cashier',
              createdAt: new Date().toISOString(),
            };
            db.inventoryAdjustments.unshift(spoilageEntry);
          }
        }

        const returnNumber = `RET-${1001 + db.posReturns.length}`;
        const taxRatio = order.total > 0 && order.taxAmount ? order.taxAmount / order.total : 0;
        const taxRefundAmount = Math.round(totalRefundAmount * taxRatio * 100) / 100;

        // Claw back proportional VIP cashback that was already awarded on this order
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
            const clawback = Math.round(
              ((order.vipCashbackEarned || 0) * (totalRefundAmount / Math.max(1, order.total))) * 100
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

        // Apply financial refund according to refundMethod
        if (refundMethod === 'cash' && activeShift) {
          activeShift.cashReturnsTotal =
            Math.round(((activeShift.cashReturnsTotal || 0) + totalRefundAmount) * 100) / 100;
          activeShift.totalRevenue = Math.max(
            0,
            Math.round((activeShift.totalRevenue - totalRefundAmount) * 100) / 100
          );
          activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
          activeShift.expectedCashInDrawer = activeShift.expectedCash;
          // Reverse packaging custody counts for any returned cups/boxes on the open shift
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
        } else if (refundMethod === 'cash' && !activeShift) {
          // Refund paid directly from main_safe (Daily mode / Admin no-shift refund)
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
            member = {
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
            db.vipMembers.unshift(member);
          }
          if (!member) {
            return NextResponse.json(
              { error: 'يرجى إدخال رقم هاتف مصري صحيح لإضافة قيمة المرتجع في محفظة العميل' },
              { status: 400 }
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
            const elecSplit = order.paymentSplits.find((sp) => Boolean(paymentMethodToTreasuryAccount(sp.method)));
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
          reason: typeof body.reason === 'string' ? body.reason.trim() : undefined,
          processedBy: processorName,
          createdAt: new Date().toISOString(),
        };

        order.returnedAmountTotal = Math.round((alreadyReturned + totalRefundAmount) * 100) / 100;
        if (!Array.isArray(order.returnRecords)) order.returnRecords = [];
        order.returnRecords.unshift(returnRecord);
        db.posReturns.unshift(returnRecord);

        try {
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
        } catch (jeErr) {
          console.warn('POS return journal skipped:', jeErr);
        }

        appendAuditLog(db, {
          action: 'pos_return',
          actorUsername: auth.username || 'cashier',
          actorDisplayName: processorName,
          actorRole: auth.role || 'cashier',
          targetType: 'order',
          targetId: order.id,
          summary: `مرتجع مبيعات #${returnNumber} على الفاتورة #${order.orderNumber} بقيمة ${totalRefundAmount} ج.م (${refundMethod})`,
          afterValue: returnRecord,
          ipAddress: clientIp,
        });

        return NextResponse.json(
          {
            success: true,
            returnRecord,
            order: canSeeProfits ? order : sanitizeOrderForCashier(order),
            activeShift: maskShiftForCaller(activeShift || null),
          },
          { status: 201 }
        );
      }

      // 4.4 COLLECT CUSTOMER CREDIT DEBT AT POS COUNTER (تحصيل مديونية عميل آجل)
      if (action === 'collect_customer_debt') {
        const debtLockErr = getAccountingLockError(new Date().toISOString(), db.settings, 'تحصيل مديونية عميل آجل');
        if (debtLockErr) {
          return NextResponse.json({ error: debtLockErr }, { status: 423 });
        }
        const phoneCheck = validateEgyptianPhone(String(body.phone || ''));
        if (!phoneCheck.isValid) {
          return NextResponse.json(
            { error: 'يرجى إدخال رقم هاتف عميل مصري صحيح لتحصيل المديونية' },
            { status: 400 }
          );
        }
        const member = db.vipMembers.find((m) => m.phone === phoneCheck.normalized);
        if (!member || (member.creditBalanceDue || 0) <= 0) {
          return NextResponse.json(
            { error: 'لا توجد مديونية آجلة مستحقة على هذا العميل حالياً' },
            { status: 400 }
          );
        }

        const payAmount = Math.min(
          member.creditBalanceDue || 0,
          Math.max(0, Math.round((Number(body.amount) || 0) * 100) / 100)
        );
        if (payAmount <= 0) {
          return NextResponse.json(
            { error: 'يرجى إدخال مبلغ سداد صحيح أكبر من صفر' },
            { status: 400 }
          );
        }

        const payMethod: PaymentMethod = body.paymentMethod || 'cod';
        const activeShift = resolveActiveShift(
          db.posShifts,
          body.registerId,
          body.shiftId,
          auth.username || auth.staffId
        );
        const collector = auth.displayName || auth.username || 'كاشير الفرع';

        member.creditBalanceDue = Math.max(
          0,
          Math.round(((member.creditBalanceDue || 0) - payAmount) * 100) / 100
        );
        if (!Array.isArray(member.creditTransactions)) member.creditTransactions = [];
        member.creditTransactions.unshift({
          id: `cr-pay-${Date.now()}`,
          date: new Date().toISOString(),
          type: 'debt_payment',
          amount: payAmount,
          paymentMethod: payMethod,
          shiftId: activeShift?.id,
          recordedBy: collector,
          notes: body.notes?.trim() || 'سداد مديونية آجلة عبر الكاشير',
        });

        // Settle oldest unpaid credit orders FIFO
        let remainingToAllocate = payAmount;
        const unpaidOrders = db.orders
          .filter(
            (o) =>
              o.customerPhone === member.phone &&
              o.status !== 'cancelled' &&
              (o.creditDueAmount || 0) > (o.creditPaidAmount || 0)
          )
          .reverse();
        for (const uo of unpaidOrders) {
          if (remainingToAllocate <= 0) break;
          const unpaidOnOrder = (uo.creditDueAmount || 0) - (uo.creditPaidAmount || 0);
          const applied = Math.min(unpaidOnOrder, remainingToAllocate);
          uo.creditPaidAmount = Math.round(((uo.creditPaidAmount || 0) + applied) * 100) / 100;
          remainingToAllocate = Math.round((remainingToAllocate - applied) * 100) / 100;
        }

        if (payMethod === 'cod' && activeShift) {
          activeShift.debtCollectionsCashTotal =
            Math.round(((activeShift.debtCollectionsCashTotal || 0) + payAmount) * 100) / 100;
          activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
          activeShift.expectedCashInDrawer = activeShift.expectedCash;
          try {
            postCreditCollectionJournal(
              db,
              member.phone,
              payAmount,
              'drawer',
              `POS-DEBT-${Date.now().toString().slice(-5)}`,
              collector
            );
          } catch (jeErr) {
            console.warn('POS credit collection journal skipped:', jeErr);
          }
        } else {
          const targetAcc =
            payMethod === 'instapay'
              ? 'instapay_bank'
              : payMethod === 'vodafone_cash'
                ? 'vodafone_wallet'
                : payMethod === 'card'
                  ? 'card_bank'
                  : 'main_safe';
          const debtTx = recordTreasuryTransaction(db, {
            accountId: targetAcc,
            direction: 'in',
            category: 'customer_debt_collection',
            amount: payAmount,
            referenceId: member.phone,
            title: `تحصيل مديونية آجلة من العميل «${member.customerName || member.name || member.phone}»`,
            recordedBy: collector,
          });
          try {
            postCreditCollectionJournal(
              db,
              member.phone,
              payAmount,
              targetAcc,
              debtTx?.txNumber || member.phone,
              collector
            );
          } catch (jeErr) {
            console.warn('POS credit collection journal skipped:', jeErr);
          }
        }

        appendAuditLog(db, {
          action: 'credit_settlement',
          actorUsername: auth.username || 'cashier',
          actorDisplayName: collector,
          actorRole: auth.role || 'cashier',
          targetType: 'vip_member',
          targetId: member.phone,
          summary: `تحصيل مديونية آجلة بمبلغ ${payAmount} ج.م من العميل «${member.customerName || member.phone}» — المتبقي: ${member.creditBalanceDue} ج.م`,
        });

        return NextResponse.json({
          success: true,
          paidAmount: payAmount,
          remainingDebt: member.creditBalanceDue,
          updatedVipMember: member,
          activeShift: maskShiftForCaller(activeShift || null),
        });
      }

      // 4.5 SYNC OFFLINE INVOICES QUEUE (Delegated to Modular Idempotent Offline Sync Service)
      if (action === 'sync_offline_invoices' || action === 'sync_offline_queue') {
        const incomingInvoices = Array.isArray(body.invoices) ? body.invoices : [];
        if (incomingInvoices.length === 0) {
          return NextResponse.json({ success: true, syncedCount: 0, syncedOrders: [] });
        }

        const syncOutcome = processOfflineInvoiceSyncBatch({
          db,
          incomingInvoices,
          registerId: body.registerId,
          shiftId: body.shiftId,
          actorUsername: auth.username || auth.staffId || 'cash',
          actorDisplayName: auth.displayName || auth.username || 'كاشير نقطة البيع',
          actorRole: auth.role || 'cashier',
          clientIp,
          resolveValuation: resolvePosItemServerValuation,
          depleteStock: depletePosItemsStock,
          countCups: countCupsSoldInItems,
        });

        if (syncOutcome.crossedLowStockAlerts.length > 0) {
          sendStoreTelegramAlert(db.settings, 'low_stock', {
            items: syncOutcome.crossedLowStockAlerts,
            sourceLabel: `مزامنة كاشير أوفلاين (${syncOutcome.syncedOrders.length} فاتورة)`,
          }).catch((e) => console.error('Telegram offline sync low_stock alert error:', e));
        }

        return NextResponse.json({
          success: true,
          syncedCount: syncOutcome.syncedOrders.length,
          duplicateCount: syncOutcome.duplicateCount,
          priceDiscrepanciesLogged: syncOutcome.priceDiscrepanciesLogged,
          syncedOrders: canSeeProfits
            ? syncOutcome.syncedOrders
            : syncOutcome.syncedOrders.map(sanitizeOrderForCashier),
          activeShift: maskShiftForCaller(syncOutcome.activeShift || null),
        });
      }

      // 5. CREATE IN-STORE POS INVOICE (DEFAULT ACTION)
      const cleanClientOrderId =
        typeof body.clientOrderId === 'string' && body.clientOrderId.trim()
          ? body.clientOrderId.trim()
          : typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
            ? body.idempotencyKey.trim()
            : typeof body.clientIdempotencyKey === 'string' && body.clientIdempotencyKey.trim()
              ? body.clientIdempotencyKey.trim()
              : '';

      if (cleanClientOrderId) {
        const priorIdem = lookupIdempotencyKey(db, cleanClientOrderId);
        const existingIdempotent =
          db.orders.find((o) => o.id === cleanClientOrderId || o.clientIdempotencyKey === cleanClientOrderId) ||
          (priorIdem ? db.orders.find((o) => o.id === priorIdem.referenceId || o.orderNumber === priorIdem.referenceNumber) : undefined);
        if (existingIdempotent) {
          const shiftNow = resolveActiveShift(
            db.posShifts,
            body.registerId,
            body.shiftId,
            auth.username || auth.staffId
          );
          return NextResponse.json(
            {
              success: true,
              deduplicated: true,
              order: canSeeProfits
                ? existingIdempotent
                : sanitizeOrderForCashier(existingIdempotent),
              activeShift: maskShiftForCaller(shiftNow || null),
            },
            { status: 200 }
          );
        }
      }

      // Task 7: Daily Work Mode vs Mandatory Shift Mode
      const posWorkMode = db.settings?.posWorkMode === 'shift' ? 'shift' : 'daily';
      let activeShift = resolveActiveShift(
        db.posShifts,
        body.registerId,
        body.shiftId,
        auth.username || auth.staffId
      );
      if (!activeShift) {
        if (posWorkMode === 'shift') {
          return NextResponse.json(
            {
              error:
                'نظام الورديات مفعّل — لا يمكن البيع قبل فتح وردية باسم الموظف والمبلغ الافتتاحي وكلمة المرور.',
              requiresOpenShift: true,
            },
            { status: 400 }
          );
        }
        // In Daily Work Mode: automatically open today's daily ledger shift seamlessly so sales never stall
        const regId =
          typeof body.registerId === 'string' && body.registerId.trim()
            ? body.registerId.trim()
            : 'reg-1';
        const matchedReg = posRegisters.find((r) => r.id === regId);
        const nowIso = new Date().toISOString();
        const autoDailyShift: PosShift = {
          id: `shift-daily-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          shiftNumber: `DAY-${101 + db.posShifts.length}`,
          registerId: regId,
          registerName: matchedReg?.name || 'ماكينة كاشير 1 (الرئيسية)',
          cashierId: auth.username || auth.staffId || 'daily',
          cashierName: auth.displayName || auth.username || 'العمل اليومي المباشر',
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
        return NextResponse.json(
          { error: 'فاتورة الكاشير فارغة، يرجى إضافة صنف واحد على الأقل' },
          { status: 400 }
        );
      }

      // Validate showInPos channel restriction for all items
      for (const item of rawItems) {
        if (item.productId && !item.productId.startsWith('flash-promo-') && !item.isPartitionedBox && !item.isCustomMix && !item.isCoffeeBlend) {
          const prod = db.products.find((p) => p.id === item.productId);
          if (prod && prod.showInPos === false) {
            return NextResponse.json(
              { error: 'المنتج غير مصرح ببيعه عبر الكاشير' },
              { status: 400 }
            );
          }
        }
        if (item.isPartitionedBox && Array.isArray(item.partitionedSlots)) {
          for (const slot of item.partitionedSlots) {
            const slotProd = db.products.find((p) => p.id === slot.productId);
            if (slotProd && slotProd.showInPos === false) {
              return NextResponse.json(
                { error: 'المنتج غير مصرح ببيعه عبر الكاشير' },
                { status: 400 }
              );
            }
          }
        }
        if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
          for (const b of item.customBreakdown) {
            const bProd = db.products.find((p) => p.id === b.productId);
            if (bProd && bProd.showInPos === false) {
              return NextResponse.json(
                { error: 'المنتج غير مصرح ببيعه عبر الكاشير' },
                { status: 400 }
              );
            }
          }
        }
      }

      // POS In-Store Physical Stock Availability & Oversell Guard (Task 14: bypassed cleanly if allowOutOfStockSale is ON)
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
            const unitTxt = isUnitProduct(prod) ? (prod.unitLabel?.trim() || 'قطعة') : 'كجم';
            const errorMsg = isOut
              ? `عذراً، الصنف «${prod.name}» نافد تماماً من المخزون (الرصيد: 0 ${unitTxt}). يرجى مراجعة الرف أو تفعيل التجاوز الإداري.`
              : `عذراً، الكمية المطلوبة من «${prod.name}» (${requestedQty} ${unitTxt}) تتجاوز الرصيد المتاح بالمخزون (${availableStock} ${unitTxt}). يرجى تعديل الكمية أو التجاوز بكود المدير.`;
            return NextResponse.json(
              {
                error: errorMsg,
                outOfStockProductName: prod.name,
                availableStock,
                requestedStock: requestedQty,
                requiresManagerPinForOverride: true,
              },
              { status: 400 }
            );
          }
        }
      }

      // Require Manager PIN for cashier to override depleted stock (skipped when globalAllowOutOfStockSale is enabled)
      if (
        !globalAllowOutOfStockSale &&
        outOfStockOverrideRequested &&
        depletedItemsNames.length > 0 &&
        !canSeeProfits
      ) {
        const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
          username: auth.username || 'cashier',
          displayName: auth.displayName,
          role: auth.role,
          ipAddress: clientIp,
          contextLabel: `تجاوز بيع صنف نافد (${depletedItemsNames.join('، ')})`,
        });
        if (!pinCheck.ok) {
          return NextResponse.json(
            {
              error:
                pinCheck.error ||
                'تجاوز بيع صنف نافد من المخزون يتطلب اعتماد كود المدير السري',
              requiresManagerPinForOverride: true,
            },
            { status: pinCheck.status || 403 }
          );
        }
      }

      let subtotal = 0;
      let rawCostTotal = 0;
      const verifiedItems: CartItem[] = [];

      for (const item of rawItems) {
        const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const prod = db.products.find((p) => p.id === item.productId);
        const valuation = resolvePosItemServerValuation(db, item, canSeeProfits);
        if (valuation.error) {
          return NextResponse.json({ error: valuation.error }, { status: 400 });
        }
        const unitPrice = valuation.unitPrice;
        const unitRawCost = valuation.unitRawCost;

        subtotal = Math.round((subtotal + unitPrice * qty) * 100) / 100;
        rawCostTotal = Math.round((rawCostTotal + unitRawCost * qty) * 100) / 100;

        verifiedItems.push({
          ...item,
          productImage: getSafeImageUrl(item.productImage || prod?.image),
          unitPrice,
          quantity: qty,
          rawCostEgp: unitRawCost,
        });
      }

      // POS Coupon Code Validation (تفعيل الكوبونات على الكاشير)
      let couponDiscount = 0;
      let appliedCouponCode: string | undefined = undefined;
      if (typeof body.couponCode === 'string' && body.couponCode.trim()) {
        const cleanCode = body.couponCode.trim().toUpperCase();
        const matchedCoupon = (db.coupons || []).find(
          (c) => c.code.toUpperCase() === cleanCode
        );
        const validation = validateCoupon(matchedCoupon, subtotal);
        if (!validation.isValid) {
          return NextResponse.json(
            { error: validation.error || 'كود الكوبون غير صالح' },
            { status: 400 }
          );
        }
        couponDiscount = validation.discountAmount;
        appliedCouponCode = matchedCoupon!.code;
        matchedCoupon!.usedCount = (matchedCoupon!.usedCount || 0) + 1;
      }

      const rawManualDiscount = Math.max(0, Math.round(Number(body.discountAmount) || 0));
      const extraManualDiscount =
        couponDiscount > 0 && rawManualDiscount === couponDiscount
          ? 0
          : Math.max(0, rawManualDiscount - (couponDiscount > 0 && rawManualDiscount > couponDiscount ? 0 : 0));
      const isCashierManualDiscount =
        extraManualDiscount > 0 && !(couponDiscount > 0 && rawManualDiscount === couponDiscount);

      let manualDiscountApprovedBy: string | undefined;
      const manualDiscountReason =
        typeof body.manualDiscountReason === 'string' && body.manualDiscountReason.trim()
          ? body.manualDiscountReason.trim().slice(0, 120)
          : undefined;

      if (isCashierManualDiscount) {
        if (!canSeeProfits) {
          const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
            username: auth.username || 'cashier',
            displayName: auth.displayName,
            role: auth.role,
            ipAddress: clientIp,
            contextLabel: `خصم استثنائي بقيمة ${extraManualDiscount} ج.م`,
          });
          if (!pinCheck.ok) {
            return NextResponse.json(
              {
                error:
                  pinCheck.error ||
                  'تطبيق خصم يدوي استثنائي على الفاتورة يتطلب اعتماد كود المدير السري',
                requiresManagerPin: true,
                requiresManagerPinForDiscount: true,
              },
              { status: pinCheck.status || 403 }
            );
          }
          manualDiscountApprovedBy = 'كود المدير السري';
        } else {
          manualDiscountApprovedBy = auth.displayName || auth.username || 'المدير العام';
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

      // Optional Egyptian VAT (14%) & ETA E-Receipt Calculation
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

      const paymentMethod: PaymentMethod =
        (String(body.paymentMethod || 'cod') === 'cash' ? 'cod' : body.paymentMethod || 'cod') as PaymentMethod;
      const rawSplits: PosPaymentSplit[] = Array.isArray(body.paymentSplits)
        ? body.paymentSplits
            .map((sp: PosPaymentSplit) => ({
              method: (String(sp.method) === 'cash' ? 'cod' : sp.method) as PosPaymentSplit['method'],
              amount: Math.max(0, Math.round((Number(sp.amount) || 0) * 100) / 100),
              reference: sp.reference?.trim() || undefined,
            }))
            .filter((sp: PosPaymentSplit) => sp.amount > 0)
        : [];

      // Validate required electronic payment reference BEFORE mutating VIP/credit ledgers
      const requireElecRef = db.settings.requireElectronicPaymentRef !== false;
      if (
        requireElecRef &&
        (paymentMethod === 'vodafone_cash' || paymentMethod === 'instapay') &&
        (!body.paymentReference || !String(body.paymentReference).trim())
      ) {
        return NextResponse.json(
          { error: 'يرجى إدخال رقم العملية المرجعي لتحويل فودافون كاش أو إنستاباي قبل إصدار الفاتورة' },
          { status: 400 }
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
          return NextResponse.json(
            { error: 'يرجى إدخال الرقم المرجعي للجزء الإلكتروني (فودافون كاش / إنستاباي) في الدفع المقسم' },
            { status: 400 }
          );
        }
      }

      // Optional Customer & VIP Wallet + Credit Sales Integration
      const posOrderType: PosOrderType = body.posOrderType || 'counter_takeaway';
      const isWhatsappOnline = posOrderType === 'whatsapp_online';
      let customerPhone = (body.customerPhone || '').trim();
      const customerName = (body.customerName || 'عميل الفرع المباشر').trim();
      let vipWalletRedeemed = 0;
      let vipCashbackEarned = 0;
      let updatedVipMember: VipMember | null = null;

      // Deterministic / Collision-Free Order Number (accepts valid clientOrderNumber if unique)
      const requestedOrderNum =
        typeof body.clientOrderNumber === 'string' &&
        /^(POS|WA)-[A-Z0-9-]{4,22}$/i.test(body.clientOrderNumber.trim())
          ? body.clientOrderNumber.trim().toUpperCase()
          : '';
      let orderNumber =
        requestedOrderNum && !db.orders.some((o) => o.orderNumber === requestedOrderNum)
          ? requestedOrderNum
          : generateSecureOrderNumber(isWhatsappOnline ? 'WA' : 'POS');
      while (db.orders.some((o) => o.orderNumber === orderNumber)) {
        orderNumber = generateSecureOrderNumber(isWhatsappOnline ? 'WA' : 'POS');
      }

      const phoneCheck = customerPhone ? validateEgyptianPhone(customerPhone) : null;
      if (phoneCheck?.isValid) {
        customerPhone = phoneCheck.normalized;
      }

      if (customerPhone) {
        let memberIdx = db.vipMembers.findIndex((m) => m.phone === customerPhone);
        if (memberIdx === -1 && phoneCheck?.isValid) {
          const newMember: VipMember = {
            id: `vip-${Date.now()}`,
            membershipCode: `VIP-${customerPhone.slice(-4)}`,
            qrCodeValue: `VIP-${customerPhone}`,
            name: customerName,
            customerName,
            phone: customerPhone,
            walletBalance: 0,
            pointsBalance: 0,
            walletBalanceEgp: 0,
            totalSpent: 0,
            ordersCount: 0,
            tier: 'Gold VIP',
            joinedAt: new Date().toISOString(),
            transactions: [],
          };
          db.vipMembers.unshift(newMember);
          memberIdx = 0;
        }

        if (memberIdx !== -1) {
          const member = db.vipMembers[memberIdx];
          const currentBal = member.pointsBalance ?? member.walletBalance ?? 0;

          const splitVipAmount =
            paymentMethod === 'split'
              ? rawSplits
                  .filter((s) => s.method === 'vip_wallet')
                  .reduce((sum, s) => sum + s.amount, 0)
              : 0;

          if (splitVipAmount > 0) {
            if (splitVipAmount > currentBal) {
              return NextResponse.json(
                { error: `رصيد محفظة العميل (${currentBal} ج.م) أقل من المبلغ المطلوب خصمه (${splitVipAmount} ج.م)` },
                { status: 400 }
              );
            }
            vipWalletRedeemed = splitVipAmount;
          } else if ((body.useVipWallet || paymentMethod === 'vip_wallet') && currentBal > 0) {
            vipWalletRedeemed = Math.min(currentBal, totalBeforeWallet);
          }

          updatedVipMember = member;
        }
      }

      const finalTotal =
        paymentMethod === 'split'
          ? totalBeforeWallet
          : Math.max(0, Math.round((totalBeforeWallet - vipWalletRedeemed) * 100) / 100);

      // Validate Split Payments Sum
      if (paymentMethod === 'split') {
        if (rawSplits.length < 2) {
          return NextResponse.json(
            { error: 'الدفع المقسم يتطلب توزيع المبلغ على وسيلتي دفع على الأقل' },
            { status: 400 }
          );
        }
        const splitSum = Math.round(rawSplits.reduce((s, p) => s + p.amount, 0) * 100) / 100;
        if (Math.abs(splitSum - finalTotal) > 0.5) {
          return NextResponse.json(
            {
              error: `مجموع مبالغ الدفع المقسم (${splitSum} ج.م) لا يطابق إجمالي الفاتورة (${finalTotal} ج.م)`,
            },
            { status: 400 }
          );
        }
      }

      // Reject underpaid cash tendered (prevent silent drawer shortage)
      const cashPortion =
        paymentMethod === 'cod'
          ? finalTotal
          : paymentMethod === 'split'
            ? rawSplits.filter((s) => s.method === 'cod').reduce((sum, s) => sum + s.amount, 0)
            : 0;

      const hasCashTenderedInput =
        body.cashTendered !== undefined &&
        body.cashTendered !== null &&
        String(body.cashTendered).trim() !== '' &&
        Number(body.cashTendered) > 0;

      if (hasCashTenderedInput && posOrderType !== 'phone_delivery') {
        const tenderedNum = Math.round(Number(body.cashTendered) * 100) / 100;
        if (paymentMethod === 'cod' && tenderedNum + 0.01 < finalTotal) {
          return NextResponse.json(
            {
              error: `المبلغ المدفوع نقداً (${tenderedNum} ج.م) أقل من إجمالي الفاتورة (${finalTotal} ج.م) — استخدم الدفع المقسم أو استكمل التحصيل`,
            },
            { status: 400 }
          );
        }
        if (paymentMethod === 'split' && cashPortion > 0 && tenderedNum + 0.01 < cashPortion) {
          return NextResponse.json(
            {
              error: `المبلغ المدفوع نقداً (${tenderedNum} ج.م) أقل من الجزء النقدي المطلوب (${cashPortion} ج.م)`,
            },
            { status: 400 }
          );
        }
      }

      // Credit Sales (البيع الآجل) Master Admin Lock & Credit Limit Validation
      const creditPortion =
        paymentMethod === 'credit'
          ? finalTotal
          : paymentMethod === 'split'
            ? rawSplits
                .filter((s) => s.method === 'credit')
                .reduce((sum, s) => sum + s.amount, 0)
            : 0;

      if (creditPortion > 0) {
        if (!db.settings?.enableCreditSales) {
          return NextResponse.json(
            {
              error:
                'البيع الآجل متوقف ومقفل حالياً بقرار الإدارة — لا يمكن إصدار فاتورة آجلة إلا بعد تفعيل الميزة من إعدادات الأدمن.',
            },
            { status: 403 }
          );
        }

        if (!phoneCheck?.isValid || !updatedVipMember) {
          return NextResponse.json(
            { error: 'يتطلب البيع الآجل إدخال رقم هاتف مصري صحيح مسجل للعميل' },
            { status: 400 }
          );
        }

        if (db.settings.creditSalesRequireApproval !== false && !updatedVipMember.allowCredit) {
          return NextResponse.json(
            {
              error: `العميل «${updatedVipMember.customerName || updatedVipMember.phone}» غير معتمد للبيع الآجل — يجب تفعيل صلاحية الآجل له من لوحة الإدارة أولاً.`,
            },
            { status: 403 }
          );
        }

        const currentDebt = Number(updatedVipMember.creditBalanceDue || 0);
        const maxLimit = Number(updatedVipMember.creditLimit || 0);
        if (maxLimit > 0 && currentDebt + creditPortion > maxLimit) {
          return NextResponse.json(
            {
              error: `تجاوز الحد الائتماني المسموح للعميل (${maxLimit} ج.م) — المديونية الحالية: ${currentDebt} ج.م والمطلوب إضافته: ${creditPortion} ج.م`,
            },
            { status: 400 }
          );
        }

        updatedVipMember.creditBalanceDue = Math.round((currentDebt + creditPortion) * 100) / 100;
        if (!Array.isArray(updatedVipMember.creditTransactions)) {
          updatedVipMember.creditTransactions = [];
        }
        updatedVipMember.creditTransactions.unshift({
          id: `cr-sale-${Date.now()}`,
          date: new Date().toISOString(),
          type: 'credit_sale',
          amount: creditPortion,
          orderNumber,
          recordedBy: auth.displayName || auth.username || 'كاشير الفرع',
          notes: `فاتورة مبيعات آجلة #${orderNumber}`,
        });
      }

      // Finalize VIP Wallet & Cashback Ledger Updates
      const isPhoneDeliveryCod = posOrderType === 'phone_delivery' && paymentMethod === 'cod';
      const cashbackPct =
        db.settings.vipCashbackPercent ?? db.settings.vipCashbackPercentage ?? 5;

      if (updatedVipMember) {
        const currentBal = updatedVipMember.pointsBalance ?? updatedVipMember.walletBalance ?? 0;
        const paidNow = Math.max(0, finalTotal - creditPortion - (paymentMethod === 'split' ? vipWalletRedeemed : 0));
        const eligibleForCashback = Math.max(
          0,
          subtotal - discountAmount - vipWalletRedeemed - creditPortion
        );
        vipCashbackEarned = calculateVipCashback(
          eligibleForCashback,
          db.settings.vipMinOrderForCashback || 150,
          cashbackPct
        );

        // Phone-delivery unpaid COD awards cashback upon delivery confirmation
        const instantCashback = isPhoneDeliveryCod ? 0 : vipCashbackEarned;
        const newBalance = Math.max(
          0,
          Math.round((currentBal - vipWalletRedeemed + instantCashback) * 100) / 100
        );
        updatedVipMember.pointsBalance = newBalance;
        updatedVipMember.walletBalance = newBalance;
        updatedVipMember.walletBalanceEgp = newBalance;
        updatedVipMember.totalSpent = Math.round(((updatedVipMember.totalSpent || 0) + paidNow) * 100) / 100;
        updatedVipMember.ordersCount = (updatedVipMember.ordersCount || 0) + 1;
        if (customerName && customerName !== 'عميل الفرع المباشر') {
          updatedVipMember.name = customerName;
          updatedVipMember.customerName = customerName;
        }
        if (updatedVipMember.totalSpent >= 1500) {
          updatedVipMember.tier = 'Royal Platinum';
        }

        if (vipWalletRedeemed > 0) {
          updatedVipMember.transactions.unshift({
            id: `tx-pos-red-${Date.now()}`,
            date: new Date().toISOString(),
            type: 'cashier_debit',
            amount: vipWalletRedeemed,
            amountEgp: vipWalletRedeemed,
            orderNumber,
            description: `خصم رصيد محفظة VIP على كاشير المحل (${orderNumber})`,
          });
        }

        if (instantCashback > 0) {
          updatedVipMember.transactions.unshift({
            id: `tx-pos-earn-${Date.now() + 1}`,
            date: new Date().toISOString(),
            type: 'cashier_credit',
            amount: instantCashback,
            amountEgp: instantCashback,
            orderNumber,
            description: `إضافة ${cashbackPct}% كاش باك فوري من كاشير المحل (${orderNumber})`,
          });
        }
      }

      const cashTendered =
        paymentMethod === 'cod'
          ? hasCashTenderedInput
            ? Math.round(Number(body.cashTendered) * 100) / 100
            : finalTotal
          : paymentMethod === 'split'
            ? hasCashTenderedInput
              ? Math.round(Number(body.cashTendered) * 100) / 100
              : cashPortion
            : finalTotal;
      const changeDue =
        paymentMethod === 'cod'
          ? Math.max(0, Math.round((cashTendered - finalTotal) * 100) / 100)
          : paymentMethod === 'split'
            ? Math.max(0, Math.round((cashTendered - cashPortion) * 100) / 100)
            : 0;

      const netRevenueExTax = taxBreakdown.taxEnabled
        ? finalTotal - taxBreakdown.taxAmount
        : finalTotal;
      const netProfitEgp = Math.round(netRevenueExTax - shippingCost - rawCostTotal);

      const chairNumber = body.chairNumber ? (Number(body.chairNumber) as 1 | 2 | 3 | 4) : undefined;
      const createdAtIso = new Date().toISOString();

      const addressLabel =
        posOrderType === 'glass_bar_dine_in'
          ? `داخل صالة الفرع — طاولة/كرسي رقم ${chairNumber || 1}`
          : posOrderType === 'whatsapp_online'
            ? body.address?.trim() || `طلب واتساب / سوشيال أونلاين — ${db.settings.cityName || 'الفرع الرئيسي'}`
            : posOrderType === 'phone_delivery'
              ? body.address || `توصيل دليفري سريع — ${db.settings.cityName || 'المدينة'}`
              : 'استلام فوري من كاشير الفرع';

      const createdOrder: Order = {
        id: cleanClientOrderId || `pos-ord-${Date.now()}`,
        orderNumber,
        orderSource: isWhatsappOnline ? 'online' : 'pos',
        posOrderType,
        chairNumber,
        registerId: activeShift?.registerId || body.registerId || 'reg-1',
        registerName: activeShift?.registerName || body.registerName,
        cashierId: auth.username || auth.staffId || activeShift?.cashierId || 'cash',
        cashierName:
          body.cashierName ||
          auth.displayName ||
          activeShift?.cashierName ||
          auth.username ||
          'كاشير نقطة البيع',
        shiftId: activeShift?.id,
        customerName,
        customerPhone: customerPhone || '01000000000',
        governorate: db.settings.cityName || 'الفرع الرئيسي',
        address: addressLabel,
        notes: body.notes?.trim() || undefined,
        deliveryMethod:
          posOrderType === 'phone_delivery' || isWhatsappOnline
            ? 'bandar_fast'
            : 'store_pickup',
        items: verifiedItems,
        subtotal,
        shippingCost,
        discountAmount,
        couponCode: appliedCouponCode,
        ...(isCashierManualDiscount
          ? {
              manualDiscountReason,
              manualDiscountApprovedBy,
            }
          : {}),
        ...(outOfStockOverrideRequested && depletedItemsNames.length > 0
          ? { allowOutOfStockOverride: true }
          : {}),
        vipRedeemedAmount: vipWalletRedeemed,
        vipWalletRedeemed,
        vipCashbackEarned,
        ...(isPhoneDeliveryCod && vipCashbackEarned > 0
          ? { vipCashbackPending: true, vipCashbackAwarded: false }
          : { vipCashbackPending: false, vipCashbackAwarded: vipCashbackEarned > 0 }),
        ...(taxBreakdown.taxEnabled
          ? {
              taxAmount: taxBreakdown.taxAmount,
              taxRatePercent: taxBreakdown.taxRatePercent,
              taxInclusive: taxBreakdown.taxInclusive,
            }
          : {}),
        total: finalTotal,
        cashTendered,
        changeDue,
        rawCostTotal,
        netProfitEgp,
        paymentMethod,
        ...(paymentMethod === 'split' ? { paymentSplits: rawSplits } : {}),
        ...(creditPortion > 0 ? { creditDueAmount: creditPortion, creditPaidAmount: 0 } : {}),
        ...(isPhoneDeliveryCod ? { riderCodSettled: false } : {}),
        paymentReference: body.paymentReference?.trim() || undefined,
        ...(cleanClientOrderId ? { clientIdempotencyKey: cleanClientOrderId } : {}),
        status: posOrderType === 'phone_delivery' ? 'roasting_packing' : 'delivered',
        createdAt: createdAtIso,
      };

      if (taxBreakdown.taxEnabled) {
        const prevEtaOrder = (db.orders || []).find((o) => Boolean(o.etaCanonicalHash || o.etaReceiptUuid));
        const previousUUID = prevEtaOrder?.etaCanonicalHash || prevEtaOrder?.etaReceiptUuid || '';
        const signedEta = buildSignedEtaReceiptV12(createdOrder, db.settings, previousUUID);
        createdOrder.etaReceiptUuid = signedEta.uuid;
        createdOrder.etaCanonicalHash = signedEta.uuid;
        createdOrder.etaPreviousUuid = previousUUID || undefined;
        createdOrder.etaSubmissionStatus = 'pending';
      }

      // Atomic Stock Depletion for POS Sale via Immutable Ledger
      const crossedLowStockAlerts: LowStockAlertItem[] = [];
      depletePosItemsStock(
        db,
        verifiedItems,
        crossedLowStockAlerts,
        createdOrder.warehouseId || 'wh-pos',
        createdOrder.orderNumber,
        auth.username || 'cashier'
      );

      db.orders.unshift(createdOrder);
      if (cleanClientOrderId) {
        registerIdempotencyKey(db, cleanClientOrderId, {
          referenceId: createdOrder.id,
          referenceNumber: createdOrder.orderNumber,
          scope: 'pos_sale',
        });
      }

      if (isCashierManualDiscount) {
        appendAuditLog(db, {
          actorUsername: auth.username || 'cashier',
          actorDisplayName: auth.displayName || auth.username || 'كاشير الفرع',
          actorRole: auth.role || 'cashier',
          action: 'pos_manual_discount',
          targetType: 'order',
          targetId: orderNumber,
          summary: `خصم استثنائي بقيمة ${extraManualDiscount} ج.م على الفاتورة #${orderNumber} (اعتماد: ${manualDiscountApprovedBy})${
            manualDiscountReason ? ` — السبب: ${manualDiscountReason}` : ''
          }`,
          afterValue: { discountAmount, extraManualDiscount, manualDiscountReason, manualDiscountApprovedBy },
          ipAddress: clientIp,
        });
      }

      if (outOfStockOverrideRequested && depletedItemsNames.length > 0) {
        appendAuditLog(db, {
          actorUsername: auth.username || 'cashier',
          actorDisplayName: auth.displayName || auth.username || 'كاشير الفرع',
          actorRole: auth.role || 'cashier',
          action: 'pos_out_of_stock_override',
          targetType: 'order',
          targetId: orderNumber,
          summary: `تجاوز بيع صنف نافد المخزون في الفاتورة #${orderNumber}: ${depletedItemsNames.join('، ')}`,
          afterValue: { depletedItemsNames },
          ipAddress: clientIp,
        });
      }

      // UX Constitution Audit Tag: log any items sold via "بيع بالمبلغ" quick calculator
      const sellByAmountItems = verifiedItems.filter((it) => it.sellByAmountMode);
      if (sellByAmountItems.length > 0) {
        appendAuditLog(db, {
          actorUsername: auth.username || 'cashier',
          actorDisplayName: auth.displayName || auth.username || 'كاشير الفرع',
          actorRole: auth.role || 'cashier',
          action: 'pos_sell_by_amount',
          targetType: 'order',
          targetId: orderNumber,
          summary: `وسم [بيع بالمبلغ] في الفاتورة #${orderNumber}: ${sellByAmountItems
            .map((i) => `${i.productName} (${i.unitPrice} ج.م = ${i.customWeightGrams || 0} جم)`)
            .join(' + ')}`,
          afterValue: sellByAmountItems.map((i) => ({
            productName: i.productName,
            amountEgp: i.unitPrice,
            grams: i.customWeightGrams,
          })),
          ipAddress: clientIp,
        });
      }

      if (crossedLowStockAlerts.length > 0) {
        sendStoreTelegramAlert(db.settings, 'low_stock', {
          items: crossedLowStockAlerts,
          sourceLabel: `فاتورة كاشير الفرع #${orderNumber}`,
        }).catch((e) => console.error('Telegram POS low-stock alert error:', e));
      }

      // Update Active Shift Metrics (Supports Single Tender, Credit & Split Payments; Isolates unpaid Phone-Delivery COD!)
      // Post certified double-entry journal & real-time electronic Treasury settlement for this POS sale
      const salePoster = auth.displayName || auth.username || 'cashier';
      try {
        recordOrderElectronicTreasury(db, createdOrder, salePoster);
      } catch (trsErr) {
        console.warn('POS electronic treasury settlement skipped:', trsErr);
      }
      try {
        postSaleOrderJournal(db, createdOrder, salePoster, {
          cashToMainSafe: !activeShift,
        });
      } catch (jeErr) {
        console.warn('POS sale journal skipped:', jeErr);
      }

      if (activeShift) {
        const soldCups = countCupsSoldInItems(
          verifiedItems,
          db.products,
          db.promotions || db.flashPromotions || []
        );
        if (soldCups > 0) {
          activeShift.cupsSoldCount = (activeShift.cupsSoldCount || 0) + soldCups;
          activeShift.cupsExpectedRemaining = Math.max(
            0,
            (activeShift.cupsOpeningCount || 0) - activeShift.cupsSoldCount
          );
        }
        applyOrderPackagingDeltaToShift(activeShift, verifiedItems, db.products, 1, db.bomRecipes);
        activeShift.ordersCount += 1;
        activeShift.totalRevenue = Math.round((activeShift.totalRevenue + finalTotal) * 100) / 100;
        activeShift.totalRawCost = Math.round((activeShift.totalRawCost + rawCostTotal) * 100) / 100;
        activeShift.totalNetProfit = Math.round((activeShift.totalNetProfit + netProfitEgp) * 100) / 100;
        activeShift.vipRedeemedTotal = Math.round((activeShift.vipRedeemedTotal + vipWalletRedeemed) * 100) / 100;
        activeShift.vipCashbackIssuedTotal = Math.round((activeShift.vipCashbackIssuedTotal + vipCashbackEarned) * 100) / 100;

        if (paymentMethod === 'split') {
          for (const sp of rawSplits) {
            if (sp.method === 'cod' && !isPhoneDeliveryCod) {
              activeShift.cashSales = Math.round(((activeShift.cashSales || 0) + sp.amount) * 100) / 100;
              activeShift.cashSalesTotal = Math.round(((activeShift.cashSalesTotal || 0) + sp.amount) * 100) / 100;
            } else if (sp.method === 'card') {
              activeShift.cardSales = Math.round(((activeShift.cardSales || 0) + sp.amount) * 100) / 100;
              activeShift.cardSalesTotal = Math.round(((activeShift.cardSalesTotal || 0) + sp.amount) * 100) / 100;
            } else if (sp.method === 'vodafone_cash') {
              activeShift.vodafoneCashTotal = Math.round((activeShift.vodafoneCashTotal + sp.amount) * 100) / 100;
            } else if (sp.method === 'instapay') {
              activeShift.instapayTotal = Math.round((activeShift.instapayTotal + sp.amount) * 100) / 100;
            } else if (sp.method === 'credit') {
              activeShift.creditSalesTotal = Math.round(((activeShift.creditSalesTotal || 0) + sp.amount) * 100) / 100;
            }
          }
        } else if (paymentMethod === 'cod') {
          if (!isPhoneDeliveryCod) {
            activeShift.cashSales = Math.round(((activeShift.cashSales || 0) + finalTotal) * 100) / 100;
            activeShift.cashSalesTotal = Math.round(((activeShift.cashSalesTotal || 0) + finalTotal) * 100) / 100;
          }
        } else if (paymentMethod === 'card') {
          activeShift.cardSales = Math.round(((activeShift.cardSales || 0) + finalTotal) * 100) / 100;
          activeShift.cardSalesTotal = Math.round(((activeShift.cardSalesTotal || 0) + finalTotal) * 100) / 100;
        } else if (paymentMethod === 'vodafone_cash') {
          activeShift.vodafoneCashTotal = Math.round((activeShift.vodafoneCashTotal + finalTotal) * 100) / 100;
        } else if (paymentMethod === 'instapay') {
          activeShift.instapayTotal = Math.round((activeShift.instapayTotal + finalTotal) * 100) / 100;
        } else if (paymentMethod === 'credit') {
          activeShift.creditSalesTotal = Math.round(((activeShift.creditSalesTotal || 0) + finalTotal) * 100) / 100;
        }

        // computeExpectedDrawerCash handles starting/cash/riderCodSettledTotal/topups/drops/expenses
        activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
        activeShift.expectedCashInDrawer = activeShift.expectedCash;
      }

      return NextResponse.json(
        {
          success: true,
          order: canSeeProfits ? createdOrder : sanitizeOrderForCashier(createdOrder),
          updatedVipMember,
          activeShift: maskShiftForCaller(activeShift || null),
        },
        { status: 201 }
      );
    });
  } catch (error) {
    console.error('POST /api/pos error:', error);
    return NextResponse.json(
      { error: 'حدث خطأ أثناء إصدار فاتورة الكاشير' },
      { status: 500 }
    );
  }
}
