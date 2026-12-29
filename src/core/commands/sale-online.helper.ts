/**
 * Online Storefront Checkout Helper (`src/core/commands/sale-online.helper.ts`)
 * Invoked exclusively by `executeSale` (`channel: 'online_checkout'`).
 */

import type {
  CartItem,
  DatabaseSchema,
  DeliveryMethodType,
  Order,
  PaymentMethod,
  StoreSettings,
  VipMember,
} from '@/types/store';
import {
  calculateVipCashback,
  getResolvedProductWeights,
  isUnitProduct,
} from '@/lib/pricing';
import { validateCoupon, validateEgyptianPhone } from '@/lib/validation';
import { calculateOrderCogs, roundCurrency } from '@/lib/financials';
import { verifyVipPin } from '@/lib/vip-pin';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import { buildSignedEtaReceiptV12 } from '@/lib/eta-ereceipt';
import {
  findGovernorateRate,
  getFreeShippingThresholdForMethod,
  resolveOrderFulfillmentHub,
} from '@/lib/egypt-shipping';
import { stripOrderCosts } from '@/lib/order-sanitize';
import { appendAuditLog } from '@/lib/audit-log';
import {
  countRecentAuditFailures,
  generateSecureOrderNumber,
  signUpsellToken,
  validateSafeImageDataUrl,
} from '@/lib/security';
import type { LowStockAlertItem } from '@/lib/telegram';
import { lookupIdempotencyKey } from '@/lib/pg-targeted-tx';
import { sanitizeIncomingAdAttribution } from '@/lib/ad-attribution';
import { CommandError, assertAccountingPeriodOpen } from './pipeline';
import { verifyAndPriceOnlineItems } from './sale-online-pricing.helper';
import { depleteOnlineOrderItemsInTx } from './sale-online-deplete.helper';

export interface OnlineCheckoutInput {
  body: Record<string, any>;
  clientIp: string;
}

export interface OnlineCheckoutOutcome {
  order: Order;
  rawOrder: Order;
  deduplicated?: boolean;
  upsellToken?: string;
  crossedLowStockAlerts: LowStockAlertItem[];
  settingsSnapshot: StoreSettings;
  metaEventId?: string;
}

export function runOnlineCheckoutInTx(
  db: DatabaseSchema,
  input: OnlineCheckoutInput
): OnlineCheckoutOutcome {
  const { body, clientIp } = input;
  const nowIso = new Date().toISOString();
  assertAccountingPeriodOpen(nowIso, db.settings, 'تسجيل طلب إلكتروني جديد');

  const cleanCustomerName =
    typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 80) : '';
  const cleanAddressArea =
    typeof body.addressArea === 'string' ? body.addressArea.trim().slice(0, 100) : '';
  const cleanAddressStreet =
    typeof body.addressStreet === 'string' ? body.addressStreet.trim().slice(0, 140) : '';
  const cleanAddressDetails =
    typeof body.addressDetails === 'string' ? body.addressDetails.trim().slice(0, 180) : '';
  const rawAddressStr = typeof body.address === 'string' ? body.address.trim().slice(0, 300) : '';
  const composedStructuredAddress = [
    cleanAddressArea ? `المنطقة: ${cleanAddressArea}` : '',
    cleanAddressStreet ? `الشارع: ${cleanAddressStreet}` : '',
    cleanAddressDetails,
  ]
    .filter(Boolean)
    .join(' — ')
    .slice(0, 300);
  const cleanAddress = rawAddressStr || composedStructuredAddress;
  const cleanNotes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '';

  if (!cleanCustomerName || !body.customerPhone?.trim() || !cleanAddress) {
    throw new CommandError('يرجى إكمال جميع بيانات الطلب (الاسم، رقم الهاتف، والعنوان)', 400);
  }

  const phoneValidation = validateEgyptianPhone(body.customerPhone);
  if (!phoneValidation.isValid) {
    throw new CommandError(phoneValidation.error || 'رقم الهاتف المصري غير صحيح', 400);
  }

  let normalizedAltPhone = '';
  if (body.customerAltPhone && String(body.customerAltPhone).trim()) {
    const altVal = validateEgyptianPhone(String(body.customerAltPhone));
    if (!altVal.isValid) {
      throw new CommandError(`رقم الهاتف البديل غير صحيح: ${altVal.error}`, 400);
    }
    normalizedAltPhone = altVal.normalized;
  }

  const rawItems: CartItem[] = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new CommandError('سلة المشتريات فارغة', 400);
  }
  if (rawItems.length > 25) {
    throw new CommandError(
      'الحد الأقصى للطلب الواحد عبر الموقع هو ٢٥ صنفاً — للكميات الأكبر تواصل معنا عبر واتساب',
      400
    );
  }

  const cleanClientOrderId =
    typeof body.clientOrderId === 'string' && body.clientOrderId.trim()
      ? body.clientOrderId.trim().slice(0, 80)
      : typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim().slice(0, 80)
        : typeof body.clientIdempotencyKey === 'string' && body.clientIdempotencyKey.trim()
          ? body.clientIdempotencyKey.trim().slice(0, 80)
          : '';

  if (cleanClientOrderId) {
    const priorKey = lookupIdempotencyKey(db, cleanClientOrderId);
    const existingOrder =
      (db.orders || []).find(
        (o) =>
          o.id === cleanClientOrderId ||
          o.metaEventId === cleanClientOrderId ||
          o.clientIdempotencyKey === cleanClientOrderId
      ) ||
      (priorKey
        ? (db.orders || []).find(
            (o) => o.id === priorKey.referenceId || o.orderNumber === priorKey.referenceNumber
          )
        : undefined);
    if (existingOrder) {
      return {
        order: stripOrderCosts(existingOrder),
        rawOrder: existingOrder,
        deduplicated: true,
        crossedLowStockAlerts: [],
        settingsSnapshot: db.settings,
      };
    }
  }

  const { verifiedItems, serverSubtotal } = verifyAndPriceOnlineItems(db, rawItems);

  const ALLOWED_DELIVERY_METHODS: ReadonlySet<DeliveryMethodType> = new Set([
    'bandar_fast',
    'villages_scheduled',
    'store_pickup',
    'governorate_shipping',
  ]);
  const deliveryMethod: DeliveryMethodType = ALLOWED_DELIVERY_METHODS.has(body.deliveryMethod)
    ? body.deliveryMethod
    : 'governorate_shipping';
  const minOrderVillages = db.settings.minOrderVillages || 200;
  const minOnlineOrder = Number(db.settings.storefrontMinOnlineOrder) || 0;
  const currencySym = db.settings.currencySymbol?.trim() || 'ج.م';

  if (minOnlineOrder > 0 && serverSubtotal < minOnlineOrder) {
    throw new CommandError(
      `الحد الأدنى للطلب الأونلاين هو ${minOnlineOrder} ${currencySym} (متبقي ${
        Math.round((minOnlineOrder - serverSubtotal) * 100) / 100
      } ${currencySym} لإكمال الحد الأدنى).`,
      400
    );
  }
  if (deliveryMethod === 'villages_scheduled' && serverSubtotal < minOrderVillages) {
    throw new CommandError(
      `الحد الأدنى للطلب للمناطق والقرى الفرعية هو ${minOrderVillages} ${currencySym} لضمان التوصيل في دورة التوزيع المجمعة (متبقي ${minOrderVillages - serverSubtotal} ${currencySym} لإكمال الحد الأدنى).`,
      400
    );
  }

  let serverDiscountAmount = 0;
  let validCouponCode: string | undefined;
  if (body.couponCode && typeof body.couponCode === 'string') {
    const cleanCode = body.couponCode.trim().toUpperCase();
    const matchedCoupon = db.coupons.find((c) => c.code.toUpperCase() === cleanCode && c.active);
    if (matchedCoupon) {
      const couponResult = validateCoupon(matchedCoupon, serverSubtotal);
      if (couponResult.isValid) {
        serverDiscountAmount = couponResult.discountAmount;
        validCouponCode = matchedCoupon.code;
        matchedCoupon.usedCount = (matchedCoupon.usedCount || 0) + 1;
      }
    }
  }

  const effectiveFreeShippingThreshold = getFreeShippingThresholdForMethod(
    deliveryMethod,
    db.settings
  );
  let serverShippingCost = 0;
  if (deliveryMethod === 'store_pickup') {
    serverShippingCost = 0;
  } else if (deliveryMethod === 'bandar_fast') {
    serverShippingCost =
      serverSubtotal >= effectiveFreeShippingThreshold ? 0 : (db.settings.bandarShippingCost ?? 20);
  } else if (deliveryMethod === 'villages_scheduled') {
    serverShippingCost =
      serverSubtotal >= effectiveFreeShippingThreshold
        ? 0
        : (db.settings.villagesShippingCost ?? 25);
  } else if (serverSubtotal < effectiveFreeShippingThreshold) {
    const matchedGov = findGovernorateRate(body.governorate, db.shippingRates);
    serverShippingCost = matchedGov ? matchedGov.price : 65;
  }

  const fulfillmentHub = resolveOrderFulfillmentHub(
    deliveryMethod,
    body.governorate,
    db.shippingRates
  );
  const taxBreakdown = calculateOrderTaxBreakdown(
    verifiedItems,
    db.products,
    serverDiscountAmount,
    db.settings
  );

  const normalizedPhone = phoneValidation.normalized;
  if (!Array.isArray(db.vipMembers)) db.vipMembers = [];
  const vipMemberIndex = db.vipMembers.findIndex((m) => m.phone === normalizedPhone);
  let vipWalletRedeemed = 0;
  const totalBeforeWallet = Math.max(
    0,
    roundCurrency(
      serverSubtotal - serverDiscountAmount + taxBreakdown.totalAddition + serverShippingCost
    )
  );

  const isVipWalletActive =
    db.settings.featureFlags?.enableVipWallet !== false &&
    db.settings.pageContent?.enableVipWallet !== false;
  if (!isVipWalletActive && body.paymentMethod === 'vip_wallet') {
    throw new CommandError('محفظة VIP غير مفعّلة حالياً، يرجى اختيار طريقة دفع أخرى', 400);
  }
  if (
    isVipWalletActive &&
    (body.useVipWallet || body.paymentMethod === 'vip_wallet') &&
    vipMemberIndex !== -1 &&
    (db.vipMembers[vipMemberIndex].pointsBalance ??
      db.vipMembers[vipMemberIndex].walletBalance ??
      0) > 0
  ) {
    const targetMember = db.vipMembers[vipMemberIndex];
    const availableWallet = targetMember.pointsBalance ?? targetMember.walletBalance ?? 0;
    if (!targetMember.pinHash) {
      throw new CommandError(
        'لحماية رصيدك في محفظة VIP، يرجى تفعيل رمز سري من 4 أرقام أولاً من كاشير الفرع أو عبر صفحة محفظة VIP برقم آخر طلب لك',
        400,
        { vipPinRequired: true }
      );
    }
    const recentPinFailures = countRecentAuditFailures(
      db,
      'vip_pin_failed',
      15 * 60 * 1000,
      (log) => log.targetId === normalizedPhone
    );
    if (recentPinFailures >= 5) {
      throw new CommandError(
        'تم إيقاف محاولات التحقق من رمز محفظة VIP لمدة 15 دقيقة لحماية رصيدك',
        429,
        { vipPinRequired: true }
      );
    }
    const candidatePin = typeof body.vipPin === 'string' ? body.vipPin.trim() : '';
    if (!candidatePin || !verifyVipPin(candidatePin, targetMember.pinHash)) {
      appendAuditLog(db, {
        action: 'vip_pin_failed',
        actorUsername: normalizedPhone,
        actorRole: 'customer',
        targetType: 'vip_wallet',
        targetId: normalizedPhone,
        summary: `محاولة رمز PIN خاطئ لمحفظة VIP (${normalizedPhone}) أثناء الدفع`,
        ipAddress: clientIp,
      });
      throw new CommandError(
        'الرمز السري (PIN) لمحفظة VIP غير صحيح، يرجى إدخال الرمز المكون من 4 أرقام لحماية رصيدك',
        400,
        { vipPinRequired: true }
      );
    }
    vipWalletRedeemed = Math.min(availableWallet, totalBeforeWallet);
  } else if (body.paymentMethod === 'vip_wallet') {
    throw new CommandError(
      'رصيد محفظة VIP الحالي غير كافٍ لإتمام الدفع عبر المحفظة، يرجى اختيار طريقة دفع أخرى أو تفعيل رمز المحفظة (PIN)',
      400,
      { vipPinRequired: true }
    );
  }

  const serverTotal = Math.max(0, roundCurrency(totalBeforeWallet - vipWalletRedeemed));
  const resolvedPaymentMethod: PaymentMethod =
    body.paymentMethod === 'vip_wallet' && serverTotal > 0 ? 'cod' : ((body.paymentMethod || 'cod') as PaymentMethod);
  const receiptValidation = typeof body.paymentReceiptImage === 'string' && body.paymentReceiptImage.trim()
    ? validateSafeImageDataUrl(body.paymentReceiptImage, 650_000)
    : null;
  if ((resolvedPaymentMethod === 'instapay' || resolvedPaymentMethod === 'vodafone_cash') && serverTotal > 0 && !receiptValidation?.valid) {
    throw new CommandError('يرجى إرفاق صورة إيصال التحويل (Screenshot) لتأكيد الدفع عبر إنستاباي أو فودافون كاش وإتمام الطلب', 400);
  }
  const isCodDeferredCashback = resolvedPaymentMethod === 'cod';
  const eligibleOrderValue = Math.max(
    0,
    serverSubtotal - serverDiscountAmount - vipWalletRedeemed
  );
  const cashbackPct = isVipWalletActive
    ? (db.settings.vipCashbackPercent ?? db.settings.vipCashbackPercentage ?? 5)
    : 0;
  const vipCashbackEarned = calculateVipCashback(
    eligibleOrderValue,
    db.settings.vipMinOrderForCashback || 150,
    cashbackPct
  );
  const instantCashbackCredit = isCodDeferredCashback ? 0 : vipCashbackEarned;

  const configuredPrefix =
    (db.settings.orderPrefix || 'HFS')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'HFS';
  let orderNumber = generateSecureOrderNumber(configuredPrefix);
  while (db.orders.some((o) => o.orderNumber === orderNumber)) {
    orderNumber = generateSecureOrderNumber(configuredPrefix);
  }

  if (vipMemberIndex === -1) {
    const newMember: VipMember = {
      phone: normalizedPhone,
      customerName: cleanCustomerName,
      pointsBalance: instantCashbackCredit,
      walletBalance: instantCashbackCredit,
      walletBalanceEgp: instantCashbackCredit,
      totalSpent: serverTotal,
      ordersCount: 1,
      tier: serverTotal >= 1500 ? 'platinum' : 'gold',
      qrCodeValue: `VIP-${normalizedPhone}`,
      joinedAt: nowIso,
      transactions:
        instantCashbackCredit > 0
          ? [
              {
                id: `vip-tx-${Date.now()}`,
                type: 'earned',
                amount: instantCashbackCredit,
                amountEgp: instantCashbackCredit,
                orderNumber,
                description: `كاش باك ${cashbackPct}% على الطلب #${orderNumber}`,
                date: nowIso,
              },
            ]
          : [],
    };
    db.vipMembers.unshift(newMember);
  } else {
    const member = db.vipMembers[vipMemberIndex];
    if (!Array.isArray(member.transactions)) member.transactions = [];
    let nextBal = Number(member.pointsBalance ?? member.walletBalance ?? 0);
    if (vipWalletRedeemed > 0) {
      nextBal = Math.max(0, roundCurrency(nextBal - vipWalletRedeemed));
      member.transactions.unshift({
        id: `vip-tx-redeem-${Date.now()}`,
        type: 'redeemed',
        amount: vipWalletRedeemed,
        amountEgp: vipWalletRedeemed,
        orderNumber,
        description: `استبدال رصيد من محفظة VIP في الطلب #${orderNumber}`,
        date: nowIso,
      });
    }
    if (instantCashbackCredit > 0) {
      nextBal = roundCurrency(nextBal + instantCashbackCredit);
      member.transactions.unshift({
        id: `vip-tx-earn-${Date.now() + 1}`,
        type: 'earned',
        amount: instantCashbackCredit,
        amountEgp: instantCashbackCredit,
        orderNumber,
        description: `كاش باك ${cashbackPct}% على الطلب #${orderNumber}`,
        date: nowIso,
      });
    }
    member.pointsBalance = nextBal;
    member.walletBalance = nextBal;
    member.walletBalanceEgp = nextBal;
    member.totalSpent = roundCurrency((member.totalSpent || 0) + serverTotal);
    member.ordersCount = (member.ordersCount || 0) + 1;
    if (member.totalSpent >= 1500) member.tier = 'platinum';
  }

  const metaEventId =
    typeof body.metaEventId === 'string' && body.metaEventId.trim()
      ? body.metaEventId.trim().slice(0, 80)
      : `hfs-${orderNumber}-${Date.now()}`;
  const cleanAdAttribution = sanitizeIncomingAdAttribution(body.adAttribution);

  const newOrder: Order = {
    id: cleanClientOrderId || `ord-${Date.now()}`,
    orderNumber,
    customerName: cleanCustomerName,
    customerPhone: normalizedPhone,
    customerAltPhone: normalizedAltPhone,
    governorate: String(body.governorate || db.settings.cityName || 'المدينة الرئيسية')
      .trim()
      .slice(0, 80),
    deliveryMethod,
    fulfillmentHub,
    metaEventId,
    ...(cleanAdAttribution ? { adAttribution: cleanAdAttribution } : {}),
    ...(cleanClientOrderId ? { clientIdempotencyKey: cleanClientOrderId } : {}),
    villageName: body.villageName ? String(body.villageName).trim().slice(0, 80) : undefined,
    deliveryBatchSlot: body.deliveryBatchSlot
      ? String(body.deliveryBatchSlot).trim().slice(0, 120)
      : undefined,
    addressArea: cleanAddressArea || undefined,
    addressStreet: cleanAddressStreet || undefined,
    addressDetails: cleanAddressDetails || undefined,
    address: cleanAddress,
    notes: cleanNotes,
    items: verifiedItems,
    subtotal: serverSubtotal,
    shippingCost: serverShippingCost,
    discountAmount: serverDiscountAmount,
    vipWalletRedeemed,
    vipCashbackEarned,
    vipCashbackPending: isCodDeferredCashback && vipCashbackEarned > 0,
    vipCashbackAwarded: !isCodDeferredCashback && vipCashbackEarned > 0,
    couponCode: validCouponCode,
    taxAmount: taxBreakdown.taxEnabled ? taxBreakdown.taxAmount : undefined,
    taxRatePercent: taxBreakdown.taxEnabled ? taxBreakdown.taxRatePercent : undefined,
    taxInclusive: taxBreakdown.taxEnabled ? taxBreakdown.taxInclusive : undefined,
    total: serverTotal,
    paymentMethod: resolvedPaymentMethod,
    paymentReference: body.paymentReference ? String(body.paymentReference).trim() : undefined,
    paymentReceiptImage: receiptValidation?.valid ? receiptValidation.cleanDataUrl : undefined,
    status: 'pending',
    createdAt: nowIso,
  };

  if (taxBreakdown.taxEnabled) {
    const prevEtaOrder = (db.orders || []).find((o) =>
      Boolean(o.etaCanonicalHash || o.etaReceiptUuid)
    );
    const previousUUID = prevEtaOrder?.etaCanonicalHash || prevEtaOrder?.etaReceiptUuid || '';
    const signedEta = buildSignedEtaReceiptV12(newOrder, db.settings, previousUUID);
    newOrder.etaReceiptUuid = signedEta.uuid;
    newOrder.etaCanonicalHash = signedEta.uuid;
    newOrder.etaPreviousUuid = previousUUID || undefined;
    newOrder.etaSubmissionStatus = 'pending';
  }

  const crossedLowStockAlerts = depleteOnlineOrderItemsInTx(db, newOrder, verifiedItems);

  const computedCogs = calculateOrderCogs(newOrder, db.products);
  newOrder.rawCostTotal = computedCogs;
  const netProductRevenue = Math.max(
    0,
    serverTotal - serverShippingCost - (taxBreakdown.taxEnabled ? taxBreakdown.taxAmount : 0)
  );
  newOrder.netProfitEgp = roundCurrency(netProductRevenue - computedCogs);
  db.orders.unshift(newOrder);

  appendAuditLog(db, {
    action: 'order_edit',
    actorUsername: normalizedPhone,
    actorDisplayName: cleanCustomerName,
    actorRole: 'customer',
    targetType: 'order',
    targetId: newOrder.orderNumber,
    summary: `تسجيل طلب إلكتروني جديد #${newOrder.orderNumber} بقيمة ${serverTotal} ج.م (${resolvedPaymentMethod})`,
    ipAddress: clientIp,
  });

  const upsellToken = signUpsellToken(
    newOrder.id,
    newOrder.orderNumber,
    normalizedPhone,
    nowIso
  );

  return {
    order: stripOrderCosts(newOrder),
    rawOrder: newOrder,
    upsellToken,
    crossedLowStockAlerts,
    settingsSnapshot: db.settings,
    metaEventId,
  };
}
