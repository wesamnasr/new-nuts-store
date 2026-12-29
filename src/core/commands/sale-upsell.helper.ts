/**
 * Online Post-Checkout 1-Click Upsell Helper (`src/core/commands/sale-upsell.helper.ts`)
 * Invoked exclusively by `executeSale` (`channel: 'upsell_addition'`).
 * Closes Pre-Launch Gap #1: enforces `assertAccountingPeriodOpen` + `appendAuditLog` + unified COGS/VIP sync.
 */

import type { CartItem, DatabaseSchema, Order, StoreSettings } from '@/types/store';
import {
  calculateVipCashback,
  getProductCostForWeight,
  getResolvedProductWeights,
  isUnitProduct,
} from '@/lib/pricing';
import { calculateOrderCogs, roundCurrency } from '@/lib/financials';
import { getSafeImageUrl } from '@/lib/defaults';
import { stripOrderCosts } from '@/lib/order-sanitize';
import { appendAuditLog } from '@/lib/audit-log';
import { verifyUpsellToken } from '@/lib/security';
import { applyStockMovement } from '@/lib/inventory-ledger';
import { CommandError, assertAccountingPeriodOpen } from './pipeline';

const UPSELL_WINDOW_MS = 15 * 60 * 1000;
const UPSELL_DISCOUNT_RATIO = 0.85;

export interface UpsellAdditionInput {
  body: Record<string, any>;
  clientIp: string;
}

export interface UpsellAdditionOutcome {
  order: Order;
  rawOrder: Order;
  addedItem: CartItem;
  upsellPrice: number;
  originalPrice: number;
  settingsSnapshot: StoreSettings;
}

export function runOnlineUpsellInTx(
  db: DatabaseSchema,
  input: UpsellAdditionInput
): UpsellAdditionOutcome {
  const { body, clientIp } = input;
  const nowIso = new Date().toISOString();

  assertAccountingPeriodOpen(nowIso, db.settings, 'إضافة عرض لاحق للطلب');

  const cleanOrderNum =
    typeof body.orderNumber === 'string'
      ? body.orderNumber.replace(/^#/, '').trim().toUpperCase()
      : '';
  const cleanProductId = typeof body.productId === 'string' ? body.productId.trim() : '';
  const cleanWeightId = typeof body.weightId === 'string' ? body.weightId.trim() : '';
  const upsellToken = typeof body.upsellToken === 'string' ? body.upsellToken.trim() : '';

  if (!cleanOrderNum || !cleanProductId) {
    throw new CommandError('بيانات الإضافة السريعة غير مكتملة', 400);
  }
  if (!upsellToken) {
    throw new CommandError('انتهت صلاحية جلسة العرض الحصري، يرجى إنشاء طلب جديد', 403);
  }

  const order = (db.orders || []).find((o) => o.orderNumber.toUpperCase() === cleanOrderNum);
  if (!order) {
    throw new CommandError('الطلب الأصلي غير موجود', 404);
  }

  assertAccountingPeriodOpen(
    order.createdAt,
    db.settings,
    `إضافة عرض على الطلب #${order.orderNumber}`
  );

  const tokenOk = verifyUpsellToken(
    upsellToken,
    order.id,
    order.orderNumber,
    order.customerPhone,
    order.createdAt
  );
  if (!tokenOk) {
    throw new CommandError('رمز التحقق من العرض الحصري غير صالح أو منتهي الصلاحية', 403);
  }

  if (order.status !== 'pending' && order.status !== 'roasting_packing') {
    throw new CommandError('خرج الطلب للتوصيل بالفعل ولا يمكن الإضافة عليه', 400);
  }
  if (order.paymentMethod !== 'cod') {
    throw new CommandError(
      'الإضافة السريعة بنقرة واحدة متاحة لطلبات الدفع عند الاستلام فقط لضمان دقة التحصيل',
      400
    );
  }

  const createdMs = new Date(order.createdAt).getTime();
  if (!Number.isFinite(createdMs) || Date.now() - createdMs > UPSELL_WINDOW_MS) {
    throw new CommandError('انتهت مهلة العرض الحصري للطلب (١٥ دقيقة)', 400);
  }
  if ((order.notes || '').includes('[عرض الإضافة السريعة')) {
    throw new CommandError('تمت الاستفادة من عرض الإضافة السريعة على هذا الطلب بالفعل', 400);
  }

  const prod = (db.products || []).find((p) => p.id === cleanProductId);
  const allowBackorder = db.settings?.allowOutOfStockSale !== false;
  if (!prod || prod.showOnline === false || (!allowBackorder && prod.inStock === false)) {
    throw new CommandError('الصنف المختار غير متاح حالياً للطلب عبر الموقع', 400);
  }

  const resolvedWeights = getResolvedProductWeights(prod);
  const chosenWeight =
    (cleanWeightId ? resolvedWeights.find((w) => w.id === cleanWeightId) : undefined) ||
    resolvedWeights.find((w) => (w.grams || w.weightGrams) === 250) ||
    resolvedWeights[0];

  if (!chosenWeight || !(chosenWeight.price > 0)) {
    throw new CommandError('وزن الصنف غير متاح', 400);
  }

  const isUnit = isUnitProduct(prod);
  const unitsOrGrams = isUnit
    ? chosenWeight.unitsCount || 1
    : chosenWeight.grams || chosenWeight.weightGrams || 250;
  const requiredStockDelta = isUnit ? unitsOrGrams : unitsOrGrams / 1000;
  const availableStock = typeof prod.stockKg === 'number' ? prod.stockKg : 50;

  if (db.settings?.allowOutOfStockSale === false && availableStock < requiredStockDelta) {
    throw new CommandError('عذراً، نفدت الكمية المتاحة من هذا العرض للتو', 400);
  }

  const originalUnitPrice = chosenWeight.price;
  const upsellUnitPrice = Math.max(1, Math.round(originalUnitPrice * UPSELL_DISCOUNT_RATIO));
  const savingsEgp = Math.max(0, originalUnitPrice - upsellUnitPrice);
  const unitRawCost = getProductCostForWeight(prod, isUnit ? 1000 : unitsOrGrams);

  const upsellCartItem: CartItem = {
    cartItemId: `upsell-${prod.id}-${Date.now()}`,
    productId: prod.id,
    productName: `${prod.name} (عرض الإضافة السريعة -15%)`,
    productImage: getSafeImageUrl(prod.image),
    weightId: chosenWeight.id,
    weightLabel: chosenWeight.label,
    roastOption: prod.roastOptions?.[0] || 'تحميص طازج',
    unitPrice: upsellUnitPrice,
    rawCostEgp: unitRawCost,
    quantity: 1,
  };

  order.items.push(upsellCartItem);
  order.subtotal = roundCurrency((order.subtotal || 0) + upsellUnitPrice);
  order.total = roundCurrency((order.total || 0) + upsellUnitPrice);

  const noteAddon = `[عرض الإضافة السريعة -15%: +${prod.name} (${chosenWeight.label}) بسعر ${upsellUnitPrice} ج.م بدلاً من ${originalUnitPrice} ج.م — وفر ${savingsEgp} ج.م]`;
  order.notes = order.notes ? `${order.notes} | ${noteAddon}` : noteAddon;

  applyStockMovement(db, {
    product: prod,
    warehouseId: order.warehouseId || 'wh-pos',
    movementType: 'online_sale_out',
    qtyDelta: -requiredStockDelta,
    referenceType: 'order',
    referenceId: order.orderNumber,
    actorUsername: 'storefront_upsell',
    notes: `إضافة عرض سريع -15% على الطلب #${order.orderNumber}`,
  });

  // Also deduct BOM raw materials if upsell product has a BOM recipe
  const bomRecipe = (db.bomRecipes || []).find((r) => r.parentProductId === prod.id);
  if (bomRecipe && Array.isArray(bomRecipe.ingredients)) {
    for (const ing of bomRecipe.ingredients) {
      const rawProd = db.products.find((p) => p.id === ing.rawProductId);
      if (!rawProd || rawProd.id === prod.id) continue;
      const rawConsumed =
        ing.isUnitRaw || isUnitProduct(rawProd)
          ? ing.deductGramsOrUnits
          : ing.deductGramsOrUnits / 1000;
      applyStockMovement(db, {
        product: rawProd,
        warehouseId: order.warehouseId || 'wh-pos',
        movementType: 'bom_consumption_out',
        qtyDelta: -rawConsumed,
        referenceType: 'order',
        referenceId: order.orderNumber,
        actorUsername: 'storefront_upsell',
        notes: `استهلاك مكونات وصفة لعرض إضافي على الطلب #${order.orderNumber}`,
      });
    }
  }

  const eligibleValue = Math.max(
    0,
    order.subtotal - (order.discountAmount || 0) - (order.vipWalletRedeemed || 0)
  );
  const isVipWalletActive =
    db.settings.featureFlags?.enableVipWallet !== false &&
    db.settings.pageContent?.enableVipWallet !== false;
  const cashbackPct = isVipWalletActive
    ? (db.settings.vipCashbackPercent ?? db.settings.vipCashbackPercentage ?? 5)
    : 0;
  const nextCashback = calculateVipCashback(
    eligibleValue,
    db.settings.vipMinOrderForCashback || 150,
    cashbackPct
  );
  order.vipCashbackEarned = nextCashback;
  order.vipCashbackPending = nextCashback > 0;

  const member = (db.vipMembers || []).find((m) => m.phone === order.customerPhone);
  if (member) {
    member.totalSpent = roundCurrency((member.totalSpent || 0) + upsellUnitPrice);
    if (member.totalSpent >= 1500) member.tier = 'platinum';
  }

  const computedCogs = calculateOrderCogs(order, db.products);
  order.rawCostTotal = computedCogs;
  const netProductRevenue = Math.max(
    0,
    order.total - (order.shippingCost || 0) - (order.taxAmount || 0)
  );
  order.netProfitEgp = roundCurrency(netProductRevenue - computedCogs);

  appendAuditLog(db, {
    action: 'order_edit',
    actorUsername: order.customerPhone || 'customer',
    actorDisplayName: order.customerName || 'عميل المتجر',
    actorRole: 'customer',
    targetType: 'order',
    targetId: order.orderNumber,
    summary: `إضافة عرض سريع (-15%) «${prod.name}» (${chosenWeight.label}) بقيمة ${upsellUnitPrice} ج.م على الطلب #${order.orderNumber}`,
    afterValue: {
      addedProductId: prod.id,
      upsellPrice: upsellUnitPrice,
      newOrderTotal: order.total,
    },
    ipAddress: clientIp,
  });

  return {
    order: stripOrderCosts(order),
    rawOrder: order,
    addedItem: upsellCartItem,
    upsellPrice: upsellUnitPrice,
    originalPrice: originalUnitPrice,
    settingsSnapshot: db.settings,
  };
}
