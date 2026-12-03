import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { queryOrdersDirect } from '@/lib/relational-queries';
import {
  Order,
  OrderStatus,
  CartItem,
  Product,
  PartitionedBoxSize,
  BoxSlotSelection,
  DeliveryMethodType,
  PaymentMethod,
  VipMember,
} from '@/types/store';
import { validateEgyptianPhone, validateCoupon } from '@/lib/validation';
import {
  calculateCustomBoxPrice,
  calculatePartitionedBox,
  calculateCoffeeBlendPrice,
  calculateVipCashback,
  getProductPriceForWeight,
  getResolvedProductWeights,
  isUnitProduct,
} from '@/lib/pricing';
import { getSafeImageUrl } from '@/lib/defaults';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import {
  awardPendingVipCashback,
  reverseOrderEffects,
  reapplyOrderEffects,
} from '@/lib/order-reversal';
import { verifyManagerPinWithLockout } from '@/lib/manager-pin';
import { calculateOrderCogs, roundCurrency } from '@/lib/financials';
import { verifyVipPin } from '@/lib/vip-pin';
import { sendStoreTelegramAlert, type LowStockAlertItem } from '@/lib/telegram';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import { buildSignedEtaReceiptV12 } from '@/lib/eta-ereceipt';
import {
  findGovernorateRate,
  getFreeShippingThresholdForMethod,
  resolveOrderFulfillmentHub,
} from '@/lib/egypt-shipping';
import { sendMetaCapiPurchase } from '@/lib/meta-capi';
import { stripOrderCosts } from '@/lib/order-sanitize';
import { appendAuditLog } from '@/lib/audit-log';
import { getAccountingLockError } from '@/lib/accounting-lock';
import { applyStockMovement } from '@/lib/inventory-ledger';
import { postSaleOrderJournal } from '@/lib/journal-engine';
import { recordOrderElectronicTreasury } from '@/lib/treasury';
import {
  checkMemoryRateLimit,
  countRecentAuditFailures,
  generateSecureOrderNumber,
  getTrustedClientIp,
  sanitizeOrderForPublicTracking,
  signUpsellToken,
  validateSafeImageDataUrl,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

function depleteProductStock(
  product: Product,
  consumedKg: number,
  crossedAlerts?: LowStockAlertItem[],
  warehouseId = 'wh-pos',
  ledgerCtx?: {
    db: import('@/types/store').DatabaseSchema;
    referenceId: string;
    movementType?: 'online_sale_out' | 'bom_consumption_out';
  }
) {
  const prevStockKg = typeof product.stockKg === 'number' ? product.stockKg : 50;
  if (ledgerCtx) {
    applyStockMovement(ledgerCtx.db, {
      product,
      warehouseId,
      movementType: ledgerCtx.movementType || 'online_sale_out',
      qtyDelta: -consumedKg,
      referenceType: 'order',
      referenceId: ledgerCtx.referenceId,
      actorUsername: 'storefront',
      notes:
        ledgerCtx.movementType === 'bom_consumption_out'
          ? `استهلاك مكونات وصفة لطلب أونلاين #${ledgerCtx.referenceId}`
          : `طلب متجر إلكتروني #${ledgerCtx.referenceId}`,
    });
  } else {
    // Track exact negative stock algebraically — NEVER clamp silently at 0
    product.stockKg = Math.round((prevStockKg - consumedKg) * 1000) / 1000;
    if (product.warehouseStocks && typeof product.warehouseStocks === 'object') {
      const prevWh =
        typeof product.warehouseStocks[warehouseId] === 'number'
          ? product.warehouseStocks[warehouseId]
          : prevStockKg;
      product.warehouseStocks[warehouseId] = Math.round((prevWh - consumedKg) * 1000) / 1000;
    }
    if (product.stockKg <= 0) {
      product.inStock = false;
    }
  }
  const nextStockKg = product.stockKg ?? 0;
  if (
    crossedAlerts &&
    ((prevStockKg > 5 && nextStockKg <= 5) || (prevStockKg > 0 && nextStockKg <= 0))
  ) {
    const existing = crossedAlerts.find((a) => a.productId === product.id);
    if (existing) {
      existing.remainingStockKg = nextStockKg;
    } else {
      crossedAlerts.push({
        productId: product.id,
        productName: product.name,
        previousStockKg: prevStockKg,
        remainingStockKg: nextStockKg,
      });
    }
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q')?.trim();
  const phoneParam = (searchParams.get('phone') || searchParams.get('p') || '').trim();

  const db = await getDbAsync();
  const auth = verifyAdminRequest(request);

  if (query) {
    // Authenticated staff can search freely
    if (auth.isAuthenticated && auth.role !== 'delivery_rider' && auth.role !== 'supplier') {
      const normalized = query.toLowerCase();
      const queryDigits = query.replace(/[\s\-\(\)\+]/g, '');
      const matched = db.orders
        .filter((o) => {
          const orderNumMatch = o.orderNumber.toLowerCase() === normalized;
          const orderPhoneDigits = o.customerPhone.replace(/[\s\-\(\)\+]/g, '');
          const phoneMatch =
            queryDigits.length >= 10 &&
            (orderPhoneDigits.endsWith(queryDigits) || queryDigits.endsWith(orderPhoneDigits));
          return orderNumMatch || phoneMatch;
        })
        .map((o) => (auth.role === 'cashier' ? stripOrderCosts(o) : o));
      return NextResponse.json({ orders: matched });
    }

    // Public order tracking: rate-limited + requires BOTH orderNumber AND phone/last4 + masks PII
    const clientIp = getTrustedClientIp(request);
    const rl = checkMemoryRateLimit('public-order-track', clientIp, 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'تم تجاوز عدد محاولات البحث المسموح بها، يرجى الانتظار قليلاً' },
        { status: 429 }
      );
    }

    const cleanOrderNum = query.replace(/^#/, '').trim().toLowerCase();
    const phoneDigits = phoneParam.replace(/\D/g, '');
    if (!cleanOrderNum || phoneDigits.length < 4) {
      return NextResponse.json(
        {
          orders: [],
          requiresPhoneVerification: true,
          error: 'لحماية خصوصية طلبك، يرجى إدخال رقم الطلب مع آخر ٤ أرقام من الموبايل المسجل',
        },
        { status: 400 }
      );
    }

    const matched = db.orders
      .filter((o) => {
        const orderNumMatch = o.orderNumber.toLowerCase() === cleanOrderNum;
        const orderPhoneDigits = String(o.customerPhone || '').replace(/\D/g, '');
        const phoneMatches =
          phoneDigits.length >= 10
            ? orderPhoneDigits === phoneDigits || orderPhoneDigits.endsWith(phoneDigits.slice(-10))
            : orderPhoneDigits.endsWith(phoneDigits);
        return orderNumMatch && phoneMatches;
      })
      .map(sanitizeOrderForPublicTracking);

    return NextResponse.json(
      { orders: matched },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  }

  if (auth.isAuthenticated) {
    // Role 2: Supplier is isolated from customer orders
    if (
      (auth.role === 'supplier' &&
        !hasRolePermission('supplier', 'orders', db.settings) &&
        !hasRolePermission('supplier', 'accounting_portal', db.settings) &&
        !hasRolePermission('supplier', 'cashier_portal', db.settings) &&
        !hasRolePermission('supplier', 'overview', db.settings)) ||
      auth.role === 'delivery_rider'
    ) {
      return NextResponse.json({ orders: [] });
    }
    // Support direct SQL paginated historical archive queries when page/limit/date/source/status params are supplied
    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');
    const sourceParam = searchParams.get('source') || undefined;
    const statusParam = searchParams.get('status') || undefined;
    const fromDate = searchParams.get('from') || undefined;
    const toDate = searchParams.get('to') || undefined;
    const searchParam = searchParams.get('search') || undefined;

    if (pageParam || limitParam || sourceParam || statusParam || fromDate || toDate || searchParam) {
      const paged = await queryOrdersDirect({
        page: pageParam ? Number(pageParam) : 1,
        limit: limitParam ? Number(limitParam) : 200,
        source: sourceParam,
        status: statusParam,
        fromDate,
        toDate,
        search: searchParam,
      });
      const safeOrders =
        auth.role === 'cashier' ? paged.orders.map(stripOrderCosts) : paged.orders;
      return NextResponse.json({
        orders: safeOrders,
        total: paged.total,
        page: paged.page,
        limit: paged.limit,
        hasMore: paged.hasMore,
      });
    }

    // Role 3: Cashier sees orders for preparation/delivery without raw cost or net profit
    if (auth.role === 'cashier') {
      return NextResponse.json({ orders: db.orders.map(stripOrderCosts) });
    }
    // Role 1 (Admin) & Role 4 (Accountant) see full financial order details
    return NextResponse.json({ orders: db.orders });
  }

  return NextResponse.json({ orders: [] });
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = getTrustedClientIp(request);
    const ipLimit = checkMemoryRateLimit('order-create-ip', clientIp, 8, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'تم إرسال عدة طلبات متتالية، يرجى الانتظار بضع دقائق قبل إرسال طلب جديد' },
        { status: 429 }
      );
    }

    const body = await request.json();

    // 1. Validate required basic fields & enforce safe string length bounds
    const cleanCustomerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 80) : '';
    const cleanAddress = typeof body.address === 'string' ? body.address.trim().slice(0, 300) : '';
    const cleanNotes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '';

    if (!cleanCustomerName || !body.customerPhone?.trim() || !cleanAddress) {
      return NextResponse.json(
        { error: 'يرجى إكمال جميع بيانات الطلب (الاسم، رقم الهاتف، والعنوان)' },
        { status: 400 }
      );
    }

    // 2. Validate Egyptian phone numbers
    const phoneValidation = validateEgyptianPhone(body.customerPhone);
    if (!phoneValidation.isValid) {
      return NextResponse.json(
        { error: phoneValidation.error || 'رقم الهاتف المصري غير صحيح' },
        { status: 400 }
      );
    }

    const phoneLimit = checkMemoryRateLimit('order-create-phone', phoneValidation.normalized, 6, 15 * 60 * 1000);
    if (!phoneLimit.allowed) {
      return NextResponse.json(
        { error: 'تم تسجيل عدة طلبات لهذا الرقم خلال دقائق، يرجى التواصل معنا عبر واتساب لأي تعديل' },
        { status: 429 }
      );
    }

    let normalizedAltPhone = '';
    if (body.customerAltPhone && String(body.customerAltPhone).trim()) {
      const altPhoneValidation = validateEgyptianPhone(String(body.customerAltPhone));
      if (!altPhoneValidation.isValid) {
        return NextResponse.json(
          { error: `رقم الهاتف البديل غير صحيح: ${altPhoneValidation.error}` },
          { status: 400 }
        );
      }
      normalizedAltPhone = altPhoneValidation.normalized;
    }

    const rawItems: CartItem[] = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json({ error: 'سلة المشتريات فارغة' }, { status: 400 });
    }
    if (rawItems.length > 25) {
      return NextResponse.json(
        { error: 'الحد الأقصى للطلب الواحد عبر الموقع هو ٢٥ صنفاً — للكميات الأكبر تواصل معنا عبر واتساب' },
        { status: 400 }
      );
    }

    return await withDbTransaction(async (db) => {
      // 2.5 Idempotency guard (prevents duplicate online orders on mobile retry/double-tap)
      const cleanClientOrderId =
        typeof body.clientOrderId === 'string' && body.clientOrderId.trim()
          ? body.clientOrderId.trim().slice(0, 80)
          : typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
            ? body.idempotencyKey.trim().slice(0, 80)
            : '';
      if (cleanClientOrderId) {
        const existingOrder = (db.orders || []).find(
          (o) => o.id === cleanClientOrderId || o.metaEventId === cleanClientOrderId
        );
        if (existingOrder) {
          return NextResponse.json(
            { order: stripOrderCosts(existingOrder), deduplicated: true },
            { status: 200 }
          );
        }
      }

      // 3. Server-side subtotal recalculation & price integrity
    let serverSubtotal = 0;
    const verifiedItems: CartItem[] = [];

    for (const rawItem of rawItems) {
      const quantity = Math.min(20, Math.max(1, Math.floor(Number(rawItem.quantity) || 1)));
      let unitPrice = 0;

      // Channel check: direct product reference
      if (rawItem.productId && !rawItem.productId.startsWith('flash-promo-') && !rawItem.isPartitionedBox && !rawItem.isCustomMix && !rawItem.isCoffeeBlend) {
        const directProd = db.products.find((p) => p.id === rawItem.productId);
        if (directProd && directProd.showOnline === false) {
          return NextResponse.json(
            { error: 'المنتج غير متاح للطلب عبر المتجر الإلكتروني' },
            { status: 400 }
          );
        }
      }

      // Case A: Partitioned Box (بوكس روقان 125ج / العيلة 250ج / VIP 450ج)
      if (rawItem.isPartitionedBox) {
        const boxSize = (rawItem.partitionedBoxSize || 'roqan_4') as PartitionedBoxSize;
        const rawSlots: BoxSlotSelection[] = Array.isArray(rawItem.partitionedSlots)
          ? rawItem.partitionedSlots
          : [];

        for (const slot of rawSlots) {
          const slotProd = db.products.find((p) => p.id === slot.productId);
          if (slotProd && slotProd.showOnline === false) {
            return NextResponse.json(
              { error: 'المنتج غير متاح للطلب عبر المتجر الإلكتروني' },
              { status: 400 }
            );
          }
        }

        const verifiedSlots: BoxSlotSelection[] = [];
        for (let idx = 0; idx < rawSlots.length; idx++) {
          const slot = rawSlots[idx];
          const dbProduct = db.products.find((p) => p.id === slot.productId);
          if (!dbProduct) {
            return NextResponse.json(
              { error: 'أحد أصناف البوكس المقسم غير موجود في المتجر' },
              { status: 400 }
            );
          }
          const pricePerKg =
            dbProduct.pricePerKg ||
            dbProduct.weights.find((w) => w.grams === 1000)?.price ||
            400;
          const costPerKg = dbProduct.costPerKg || Math.round(pricePerKg * 0.68);
          verifiedSlots.push({
            slotIndex: slot.slotIndex || idx + 1,
            productId: dbProduct.id,
            productName: dbProduct.name,
            productImage: getSafeImageUrl(dbProduct.image),
            roastOption: slot.roastOption || dbProduct.roastOptions?.[0] || 'محمص مملح',
            slotGrams: boxSize === 'roqan_4' ? 100 : 125,
            pricePerKg,
            costPerKg,
            isSuperVipItem: Boolean(
              dbProduct.isSuperVipItem ||
                pricePerKg >= 750 ||
                dbProduct.name.includes('فستق') ||
                dbProduct.name.includes('كاجو') ||
                dbProduct.name.includes('بندق') ||
                dbProduct.name.includes('عين جمل')
            ),
          });
        }

        const boxCalc = calculatePartitionedBox(boxSize, verifiedSlots);
        if (!boxCalc.isValid) {
          return NextResponse.json(
            { error: boxCalc.error || 'يرجى استكمال جميع خانات البوكس المقسم' },
            { status: 400 }
          );
        }

        unitPrice = boxCalc.finalPrice;
        verifiedItems.push({
          ...rawItem,
          productImage: getSafeImageUrl(
            rawItem.productImage || verifiedSlots[0]?.productImage
          ),
          unitPrice,
          quantity,
          isPartitionedBox: true,
          partitionedBoxSize: boxSize,
          partitionedSlots: verifiedSlots,
        });
      }
      // Case B: Custom Coffee Blend (توليفة البن الخاصة)
      else if (rawItem.isCoffeeBlend && rawItem.coffeeBlendSpec) {
        const spec = rawItem.coffeeBlendSpec;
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

        if (!blendCalc.isValid) {
          return NextResponse.json(
            { error: blendCalc.error || 'نسب توليفة البن غير مكتملة (يجب أن تساوي 100%)' },
            { status: 400 }
          );
        }

        unitPrice = blendCalc.totalPrice;
        verifiedItems.push({
          ...rawItem,
          productImage: getSafeImageUrl(rawItem.productImage),
          unitPrice,
          quantity,
          isCoffeeBlend: true,
          coffeeBlendSpec: blendCalc.spec,
        });
      }
      // Case C: Flash Promotion / 4th Partner Bundle
      else if (
        typeof rawItem.productId === 'string' &&
        rawItem.productId.startsWith('flash-promo-')
      ) {
        const promoId = rawItem.productId.replace('flash-promo-', '');
        const promoPool = db.flashPromotions || db.promotions || [];
        const matchedPromo = promoPool.find((p) => p.id === promoId);
        if (!matchedPromo || matchedPromo.active === false) {
          return NextResponse.json(
            { error: 'هذا العرض الفوري غير موجود أو انتهت صلاحيته' },
            { status: 400 }
          );
        }
        unitPrice = matchedPromo.promoPrice;
        verifiedItems.push({
          ...rawItem,
          productName: matchedPromo.title,
          productImage: getSafeImageUrl(matchedPromo.image || rawItem.productImage),
          unitPrice,
          quantity,
        });
      }
      // Case D: Percentage Custom Mix Box (500g / 1000g / 2000g)
      else if (rawItem.isCustomMix) {
        if (
          !rawItem.boxCapacityGrams ||
          (rawItem.boxCapacityGrams !== 500 &&
            rawItem.boxCapacityGrams !== 1000 &&
            rawItem.boxCapacityGrams !== 2000) ||
          !Array.isArray(rawItem.customBreakdown) ||
          rawItem.customBreakdown.length === 0
        ) {
          return NextResponse.json(
            { error: 'تفاصيل العلبة المشكلة غير صحيحة أو تم التلاعب بها: مواصفات العلبة غير مكتملة' },
            { status: 400 }
          );
        }

        const boxSize = rawItem.boxCapacityGrams as 500 | 1000 | 2000;
        const portions: Array<{ product: Product; percentage: number; roastOption: any }> = [];

        for (const b of rawItem.customBreakdown) {
          const dbProduct = db.products.find((p) => p.id === b.productId);
          if (!dbProduct) {
            return NextResponse.json(
              { error: 'تفاصيل العلبة المشكلة غير صحيحة أو تم التلاعب بها: أحد مكونات العلبة غير موجود في المتجر' },
              { status: 400 }
            );
          }
          if (dbProduct.showOnline === false) {
            return NextResponse.json(
              { error: 'المنتج غير متاح للطلب عبر المتجر الإلكتروني' },
              { status: 400 }
            );
          }
          portions.push({
            product: dbProduct,
            percentage: Number(b.percentage),
            roastOption: b.roastOption,
          });
        }

        const pricingResult = calculateCustomBoxPrice(boxSize, portions);
        if (!pricingResult.isValid) {
          return NextResponse.json(
            { error: 'تفاصيل العلبة المشكلة غير صحيحة أو تم التلاعب بها: ' + (pricingResult.error || 'سعة غير صالحة') },
            { status: 400 }
          );
        }

        unitPrice = pricingResult.totalPrice;

        verifiedItems.push({
          ...rawItem,
          productImage: getSafeImageUrl(rawItem.productImage || pricingResult.breakdown[0]?.productImage),
          unitPrice,
          quantity,
          isCustomMix: true,
          boxCapacityGrams: boxSize,
          customBreakdown: pricingResult.breakdown,
        });
      }
      // Case E: Standard Product with Weight or Unit Variant
      else {
        const dbProduct = db.products.find((p) => p.id === rawItem.productId);
        if (!dbProduct) {
          return NextResponse.json(
            { error: 'أحد الأصناف المطلوبة غير موجود في المتجر' },
            { status: 400 }
          );
        }
        if (dbProduct.showOnline === false) {
          return NextResponse.json(
            { error: 'المنتج غير متاح للطلب عبر المتجر الإلكتروني' },
            { status: 400 }
          );
        }
        const resolvedVariants = getResolvedProductWeights(dbProduct);
        let dbWeight =
          resolvedVariants.find((w) => w.id === rawItem.weightId) ||
          resolvedVariants.find((w) => w.label === rawItem.weightLabel) ||
          dbProduct.weights.find((w) => w.id === rawItem.weightId) ||
          dbProduct.weights.find((w) => w.label === rawItem.weightLabel);

        if (isUnitProduct(dbProduct) && !dbWeight && resolvedVariants.length > 0) {
          dbWeight = resolvedVariants[0];
        }

        if (!dbWeight && !isUnitProduct(dbProduct) && (rawItem.weightId === 'w-2000' || rawItem.customWeightGrams === 2000 || rawItem.weightLabel?.includes('2000') || rawItem.weightLabel?.includes('2 كجم') || rawItem.weightLabel?.includes('2كجم'))) {
          const p2000 = getProductPriceForWeight(dbProduct, 2000);
          if (p2000 > 0) {
            dbWeight = {
              id: 'w-2000',
              label: '2 كجم (2000 جم)',
              weightGrams: 2000,
              grams: 2000,
              price: p2000,
            };
          }
        }
        if (!dbWeight) {
          return NextResponse.json(
            { error: 'أحد الأصناف المطلوبة غير موجود في المتجر' },
            { status: 400 }
          );
        }
        unitPrice = dbWeight.price;

        verifiedItems.push({
          ...rawItem,
          weightId: dbWeight.id,
          weightLabel: dbWeight.label,
          productImage: getSafeImageUrl(rawItem.productImage || dbProduct.image),
          unitPrice,
          quantity,
          workerNotes: rawItem.workerNotes ? String(rawItem.workerNotes).trim() : undefined,
        });
      }

      serverSubtotal += unitPrice * quantity;
    }

    // 3.5 Atomic Anti-Oversell Stock Availability Guard
    const requiredKgByProduct = new Map<string, number>();
    const addRequiredKg = (prodId: string | undefined, kg: number) => {
      if (!prodId || !(kg > 0)) return;
      requiredKgByProduct.set(
        prodId,
        Math.round(((requiredKgByProduct.get(prodId) || 0) + kg) * 1000) / 1000
      );
    };

    for (const item of verifiedItems) {
      const qty = item.quantity || 1;
      if (item.isPartitionedBox && Array.isArray(item.partitionedSlots)) {
        for (const slot of item.partitionedSlots) {
          const slotGrams =
            slot.slotGrams ||
            slot.weightGrams ||
            (item.partitionedBoxSize === 'roqan_4' ? 100 : 125);
          addRequiredKg(slot.productId, (slotGrams * qty) / 1000);
        }
      } else if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
        for (const b of item.customBreakdown) {
          const constituentGrams =
            b.weightGrams || (((b.percentage || 0) * (item.boxCapacityGrams || 500)) / 100);
          addRequiredKg(b.productId, (constituentGrams * qty) / 1000);
        }
      } else if (item.isCoffeeBlend && item.coffeeBlendSpec) {
        const totalGrams = Number(item.coffeeBlendSpec.weightGrams) || 250;
        const prod = db.products.find(
          (p) => p.id === item.productId || p.categoryId === 'cat-coffee-espresso'
        );
        if (prod) {
          addRequiredKg(prod.id, (totalGrams * qty) / 1000);
        }
      } else if (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-')) {
        const promoId = item.productId.replace('flash-promo-', '');
        const promo = (db.promotions || db.flashPromotions || []).find((p) => p.id === promoId);
        if (promo && Array.isArray(promo.items)) {
          for (const pi of promo.items) {
            addRequiredKg(pi.productId, ((pi.weightGrams || 250) * (pi.quantity || 1) * qty) / 1000);
          }
        }
      } else {
        const prod = db.products.find((p) => p.id === item.productId);
        if (prod) {
          const resolvedVars = getResolvedProductWeights(prod);
          const matchedW =
            resolvedVars.find((w) => w.id === item.weightId || w.label === item.weightLabel) ||
            prod.weights?.find((w) => w.id === item.weightId || w.label === item.weightLabel);
          if (isUnitProduct(prod)) {
            const units =
              matchedW?.unitsCount ||
              (matchedW?.weightGrams ? Math.max(1, Math.round(matchedW.weightGrams / 1000)) : 1);
            addRequiredKg(prod.id, units * qty);
          } else {
            const grams =
              item.customWeightGrams ||
              matchedW?.weightGrams ||
              matchedW?.grams ||
              (item.weightId === 'w-2000' ? 2000 : 250);
            addRequiredKg(prod.id, (grams * qty) / 1000);
          }
        }
      }
    }

    const allowOutOfStockSale = db.settings?.allowOutOfStockSale === true;

    if (!allowOutOfStockSale) {
      for (const [prodId, requiredKg] of requiredKgByProduct.entries()) {
        const prod = db.products.find((p) => p.id === prodId);
        if (!prod) continue;
        const availableKg = typeof prod.stockKg === 'number' ? prod.stockKg : 50;
        if (prod.inStock === false || availableKg <= 0) {
          return NextResponse.json(
            {
              error: `عذراً، الصنف «${prod.name}» نفد من المخزون حالياً ولا يمكن إتمام الطلب لحين إعادة التوريد.`,
            },
            { status: 400 }
          );
        }
        if (availableKg + 1e-6 < requiredKg) {
          if (isUnitProduct(prod)) {
            const uLabel = prod.unitLabel?.trim() || 'قطعة';
            return NextResponse.json(
              {
                error: `عذراً، الكمية المطلوبة من «${prod.name}» (${Math.round(requiredKg)} ${uLabel}) تتجاوز الرصيد المتاح بالمخزن حالياً (${Math.floor(availableKg)} ${uLabel}).`,
              },
              { status: 400 }
            );
          }
          const availableGrams = Math.max(0, Math.round(availableKg * 1000));
          const requestedGrams = Math.round(requiredKg * 1000);
          return NextResponse.json(
            {
              error: `عذراً، الكمية المطلوبة من «${prod.name}» (${requestedGrams} جم) تتجاوز الرصيد المتاح بالمخزن حالياً (${availableGrams} جم).`,
            },
            { status: 400 }
          );
        }
      }
    }

    // 4. Enforce Strict Delivery Method Allowlist & Village Minimum Order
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
      return NextResponse.json(
        {
          error: `الحد الأدنى للطلب الأونلاين هو ${minOnlineOrder} ${currencySym} (متبقي ${
            Math.round((minOnlineOrder - serverSubtotal) * 100) / 100
          } ${currencySym} لإكمال الحد الأدنى).`,
        },
        { status: 400 }
      );
    }

    if (deliveryMethod === 'villages_scheduled' && serverSubtotal < minOrderVillages) {
      return NextResponse.json(
        {
          error: `الحد الأدنى للطلب للمناطق والقرى الفرعية هو ${minOrderVillages} ${currencySym} لضمان التوصيل في دورة التوزيع المجمعة (متبقي ${minOrderVillages - serverSubtotal} ${currencySym} لإكمال الحد الأدنى).`,
        },
        { status: 400 }
      );
    }

    // 5. Server-side coupon recalculation
    let serverDiscountAmount = 0;
    let validCouponCode: string | undefined = undefined;

    if (body.couponCode && typeof body.couponCode === 'string') {
      const cleanCode = body.couponCode.trim().toUpperCase();
      const matchedCoupon = db.coupons.find(
        (c) => c.code.toUpperCase() === cleanCode && c.active
      );

      if (matchedCoupon) {
        const couponResult = validateCoupon(matchedCoupon, serverSubtotal);
        if (couponResult.isValid) {
          serverDiscountAmount = couponResult.discountAmount;
          validCouponCode = matchedCoupon.code;
          matchedCoupon.usedCount = (matchedCoupon.usedCount || 0) + 1;
        }
      }
    }

    // 6. Server-side shipping calculation (NEVER trust client-supplied shippingCost)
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
        serverSubtotal >= effectiveFreeShippingThreshold ? 0 : (db.settings.villagesShippingCost ?? 25);
    } else {
      if (serverSubtotal < effectiveFreeShippingThreshold) {
        const matchedGov = findGovernorateRate(body.governorate, db.shippingRates);
        serverShippingCost = matchedGov ? matchedGov.price : 65;
      }
    }

    const fulfillmentHub = resolveOrderFulfillmentHub(
      deliveryMethod,
      body.governorate,
      db.shippingRates
    );

    // 6.5 Optional Egyptian VAT breakdown (enabled only when db.settings.enableTax === true)
    const taxBreakdown = calculateOrderTaxBreakdown(
      verifiedItems,
      db.products,
      serverDiscountAmount,
      db.settings
    );

    // 7. VIP Wallet Redemption & 5% Cashback Calculation
    const normalizedPhone = phoneValidation.normalized;
    if (!Array.isArray(db.vipMembers)) {
      db.vipMembers = [];
    }
    const vipMembers = db.vipMembers;

    let vipMemberIndex = vipMembers.findIndex((m) => m.phone === normalizedPhone);
    let vipWalletRedeemed = 0;
    const totalBeforeWallet = Math.max(
      0,
      roundCurrency(serverSubtotal - serverDiscountAmount + taxBreakdown.totalAddition + serverShippingCost)
    );

    if (
      (body.useVipWallet || body.paymentMethod === 'vip_wallet') &&
      vipMemberIndex !== -1 &&
      (vipMembers[vipMemberIndex].pointsBalance ?? vipMembers[vipMemberIndex].walletBalance ?? 0) > 0
    ) {
      const targetMember = vipMembers[vipMemberIndex];
      const availableWallet =
        targetMember.pointsBalance ?? targetMember.walletBalance ?? 0;

      if (targetMember.pinHash) {
        const recentPinFailures = countRecentAuditFailures(
          db,
          'vip_pin_failed',
          15 * 60 * 1000,
          (log) => log.targetId === normalizedPhone
        );
        if (recentPinFailures >= 5) {
          return NextResponse.json(
            {
              error: 'تم إيقاف محاولات التحقق من رمز محفظة VIP لمدة 15 دقيقة لحماية رصيدك',
              vipPinRequired: true,
            },
            { status: 429 }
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
          return NextResponse.json(
            {
              error: 'الرمز السري (PIN) لمحفظة VIP غير صحيح، يرجى إدخال الرمز المكون من 4 أرقام لحماية رصيدك',
              vipPinRequired: true,
            },
            { status: 400 }
          );
        }
      } else {
        return NextResponse.json(
          {
            error:
              'لحماية رصيدك في محفظة VIP، يرجى تفعيل رمز سري من 4 أرقام أولاً من كاشير الفرع أو عبر صفحة محفظة VIP برقم آخر طلب لك',
            vipPinRequired: true,
          },
          { status: 400 }
        );
      }

      vipWalletRedeemed = Math.min(availableWallet, totalBeforeWallet);
    } else if (body.paymentMethod === 'vip_wallet') {
      // Prevent zero-balance orders from slipping through with paymentMethod='vip_wallet' (which riders treat as prepaid!)
      return NextResponse.json(
        {
          error:
            'رصيد محفظة VIP الحالي غير كافٍ لإتمام الدفع عبر المحفظة، يرجى اختيار طريقة دفع أخرى أو تفعيل رمز المحفظة (PIN)',
          vipPinRequired: true,
        },
        { status: 400 }
      );
    }

    const serverTotal = Math.max(0, roundCurrency(totalBeforeWallet - vipWalletRedeemed));
    // If customer chose vip_wallet but wallet only covered part of the order, remaining serverTotal is collected as COD
    const resolvedPaymentMethod: PaymentMethod =
      body.paymentMethod === 'vip_wallet' && serverTotal > 0
        ? 'cod'
        : ((body.paymentMethod || 'cod') as PaymentMethod);
    const isCodDeferredCashback = resolvedPaymentMethod === 'cod';

    // Calculate VIP cashback on net paid subtotal AFTER discounts AND redeemed VIP wallet (never double-earn on wallet spend!)
    const eligibleOrderValue = Math.max(0, serverSubtotal - serverDiscountAmount - vipWalletRedeemed);
    const cashbackPct =
      db.settings.vipCashbackPercent ?? db.settings.vipCashbackPercentage ?? 5;
    const vipCashbackEarned = calculateVipCashback(
      eligibleOrderValue,
      db.settings.vipMinOrderForCashback || 150,
      cashbackPct
    );
    // Anti-farming: COD orders hold cashback pending until delivery is confirmed; prepaid orders credit immediately
    const instantCashbackCredit = isCodDeferredCashback ? 0 : vipCashbackEarned;

    // Update or auto-enroll VIP member (high-entropy 6-char order number via crypto.randomBytes)
    const configuredPrefix = (db.settings.orderPrefix || 'HFS')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'HFS';
    let orderNumber = generateSecureOrderNumber(configuredPrefix);
    while (db.orders.some((o) => o.orderNumber === orderNumber)) {
      orderNumber = generateSecureOrderNumber(configuredPrefix);
    }
    const nowIso = new Date().toISOString();

    if (vipMemberIndex === -1) {
      const newMember: VipMember = {
        phone: normalizedPhone,
        customerName: String(body.customerName || '').trim(),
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
      if (!Array.isArray(member.transactions)) {
        member.transactions = [];
      }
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
      if (member.totalSpent >= 1500) {
        member.tier = 'platinum';
      }
    }

    const receiptValidation =
      typeof body.paymentReceiptImage === 'string' && body.paymentReceiptImage.trim()
        ? validateSafeImageDataUrl(body.paymentReceiptImage, 650_000)
        : null;
    const sanitizedReceiptImage =
      receiptValidation?.valid ? receiptValidation.cleanDataUrl : undefined;

    // 8. Persist order
    const metaEventId =
      typeof body.metaEventId === 'string' && body.metaEventId.trim()
        ? body.metaEventId.trim().slice(0, 80)
        : `hfs-${orderNumber}-${Date.now()}`;

    const newOrder: Order = {
      id: cleanClientOrderId || `ord-${Date.now()}`,
      orderNumber,
      customerName: cleanCustomerName,
      customerPhone: normalizedPhone,
      customerAltPhone: normalizedAltPhone,
      governorate: String(body.governorate || db.settings.cityName || 'المدينة الرئيسية').trim().slice(0, 80),
      deliveryMethod,
      fulfillmentHub,
      metaEventId,
      villageName: body.villageName ? String(body.villageName).trim().slice(0, 80) : undefined,
      deliveryBatchSlot: body.deliveryBatchSlot ? String(body.deliveryBatchSlot).trim().slice(0, 120) : undefined,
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
      paymentReceiptImage: sanitizedReceiptImage,
      status: 'pending',
      createdAt: nowIso,
    };

    if (taxBreakdown.taxEnabled) {
      const prevEtaOrder = (db.orders || []).find((o) => Boolean(o.etaCanonicalHash || o.etaReceiptUuid));
      const previousUUID = prevEtaOrder?.etaCanonicalHash || prevEtaOrder?.etaReceiptUuid || '';
      const signedEta = buildSignedEtaReceiptV12(newOrder, db.settings, previousUUID);
      newOrder.etaReceiptUuid = signedEta.uuid;
      newOrder.etaCanonicalHash = signedEta.uuid;
      newOrder.etaPreviousUuid = previousUUID || undefined;
      newOrder.etaSubmissionStatus = 'pending';
    }

    // 9. Atomic Stock Depletion via Immutable Stock Ledger across all items (including BOM raw materials!)
    const crossedLowStockAlerts: LowStockAlertItem[] = [];
    const orderWhId = newOrder.warehouseId || 'wh-pos';
    const orderLedgerCtx = { db, referenceId: newOrder.orderNumber, movementType: 'online_sale_out' as const };
    const bomLedgerCtx = { db, referenceId: newOrder.orderNumber, movementType: 'bom_consumption_out' as const };
    const depleteBomOnline = (parentProductId: string, qtyCount: number) => {
      const bomRecipe = (db.bomRecipes || []).find((r) => r.parentProductId === parentProductId);
      if (!bomRecipe || !Array.isArray(bomRecipe.ingredients)) return;
      for (const ing of bomRecipe.ingredients) {
        const rawProd = db.products.find((p) => p.id === ing.rawProductId);
        if (!rawProd || rawProd.id === parentProductId) continue;
        const rawConsumed =
          ing.isUnitRaw || isUnitProduct(rawProd)
            ? ing.deductGramsOrUnits * qtyCount
            : (ing.deductGramsOrUnits * qtyCount) / 1000;
        depleteProductStock(rawProd, rawConsumed, crossedLowStockAlerts, orderWhId, bomLedgerCtx);
      }
    };

    for (const item of verifiedItems) {
      const qty = item.quantity || 1;
      if (item.isPartitionedBox && Array.isArray(item.partitionedSlots)) {
        for (const slot of item.partitionedSlots) {
          const slotProd = db.products.find((p) => p.id === slot.productId);
          if (slotProd) {
            const slotGrams = slot.slotGrams || slot.weightGrams || (item.partitionedBoxSize === 'roqan_4' ? 100 : 125);
            const consumedKg = (slotGrams * qty) / 1000;
            depleteProductStock(slotProd, consumedKg, crossedLowStockAlerts, orderWhId, orderLedgerCtx);
          }
        }
      } else if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
        for (const b of item.customBreakdown) {
          const bProd = db.products.find((p) => p.id === b.productId);
          if (bProd) {
            const constituentGrams = b.weightGrams || ((b.percentage || 0) * (item.boxCapacityGrams || 500) / 100);
            const consumedKg = (constituentGrams * qty) / 1000;
            depleteProductStock(bProd, consumedKg, crossedLowStockAlerts, orderWhId, orderLedgerCtx);
          }
        }
      } else if (item.isCoffeeBlend && item.coffeeBlendSpec) {
        const totalGrams = item.coffeeBlendSpec.weightGrams || 250;
        const prod = db.products.find((p) => p.id === item.productId || p.categoryId === 'cat-coffee-espresso');
        if (prod) {
          depleteProductStock(prod, (totalGrams * qty) / 1000, crossedLowStockAlerts, orderWhId, orderLedgerCtx);
          depleteBomOnline(prod.id, qty);
        }
      } else if (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-')) {
        const promoId = item.productId.replace('flash-promo-', '');
        const promo = (db.flashPromotions || db.promotions || []).find((p) => p.id === promoId);
        if (promo && Array.isArray(promo.items)) {
          for (const pi of promo.items) {
            const promoProd = db.products.find((p) => p.id === pi.productId);
            if (promoProd) {
              const consumedKg = (pi.weightGrams * (pi.quantity || 1) * qty) / 1000;
              depleteProductStock(promoProd, consumedKg, crossedLowStockAlerts, orderWhId, orderLedgerCtx);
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
          if (isUnitProduct(prod)) {
            const units =
              matchedW?.unitsCount ||
              (matchedW?.weightGrams ? Math.max(1, Math.round(matchedW.weightGrams / 1000)) : 1);
            depleteProductStock(prod, units * qty, crossedLowStockAlerts, orderWhId, orderLedgerCtx);
          } else {
            const grams = item.customWeightGrams || matchedW?.weightGrams || matchedW?.grams || (item.weightId === 'w-2000' ? 2000 : 250);
            const consumedKg = (grams * qty) / 1000;
            depleteProductStock(prod, consumedKg, crossedLowStockAlerts, orderWhId, orderLedgerCtx);
          }
          depleteBomOnline(prod.id, qty);
        }
      }
    }

    const computedCogs = calculateOrderCogs(newOrder, db.products);
    newOrder.rawCostTotal = computedCogs;
    const netProductRevenue = Math.max(
      0,
      serverTotal - serverShippingCost - (taxBreakdown.taxEnabled ? taxBreakdown.taxAmount : 0)
    );
    newOrder.netProfitEgp = roundCurrency(netProductRevenue - computedCogs);
    db.orders.unshift(newOrder);

    // Telegram Push Notification Trigger (non-blocking)
    sendStoreTelegramAlert(db.settings, 'new_order', newOrder).catch((e) =>
      console.error('Telegram notification error:', e)
    );

    // Server-side Meta Conversions API (CAPI) Purchase event (non-blocking, deduplicated via metaEventId)
    const clientUa = request.headers.get('user-agent') || undefined;
    const refererUrl = request.headers.get('referer') || process.env.NEXT_PUBLIC_SITE_URL || 'https://hafsahnuts.com';
    sendMetaCapiPurchase(db.settings, newOrder, {
      eventId: metaEventId,
      eventSourceUrl: typeof body.eventSourceUrl === 'string' && body.eventSourceUrl.trim()
        ? body.eventSourceUrl.trim()
        : refererUrl,
      clientIpAddress: clientIp !== 'local' ? clientIp : undefined,
      clientUserAgent: clientUa,
      fbp: typeof body.fbp === 'string' && body.fbp.trim() ? body.fbp.trim() : undefined,
      fbc: typeof body.fbc === 'string' && body.fbc.trim() ? body.fbc.trim() : undefined,
    }).catch((e) => console.error('Meta CAPI Purchase error:', e));

    if (crossedLowStockAlerts.length > 0) {
      sendStoreTelegramAlert(db.settings, 'low_stock', {
        items: crossedLowStockAlerts,
        sourceLabel: `طلب إلكتروني رقم #${orderNumber}`,
      }).catch((e) => console.error('Telegram low-stock alert error:', e));
    }

    const upsellToken = signUpsellToken(
      newOrder.id,
      newOrder.orderNumber,
      normalizedPhone,
      nowIso
    );

    return NextResponse.json(
      { order: stripOrderCosts(newOrder), upsellToken },
      { status: 201 }
    );
    });
  } catch (error) {
    console.error('Error creating order:', error);
    return NextResponse.json({ error: 'حدث خطأ أثناء تسجيل الطلب' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح لك بالوصول (401 Unauthorized)' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { orderId, status, notes, riderId, riderName, riderNotes, cashCollected, deliveredAt } = body as {
      orderId: string;
      status?: OrderStatus;
      notes?: string;
      riderId?: string;
      riderName?: string;
      riderNotes?: string;
      cashCollected?: number;
      deliveredAt?: string;
    };

    if (!orderId) {
      return NextResponse.json({ error: 'معرف الطلب مطلوب' }, { status: 400 });
    }

    return await withDbTransaction(async (db) => {
      if (
        (auth.role === 'supplier' && !hasRolePermission('supplier', 'orders', db.settings, auth.customRoleId) && !hasRolePermission('supplier', 'cashier_portal', db.settings, auth.customRoleId)) ||
        (auth.role === 'accountant' && !hasRolePermission('accountant', 'cashier_portal', db.settings, auth.customRoleId)) ||
        auth.role === 'delivery_rider'
      ) {
        return NextResponse.json(
          { error: 'عزل الأدوار: هذا الدور غير مصرح له بتعديل حالات الطلبات' },
          { status: 403 }
        );
      }

      const orderIndex = db.orders.findIndex((o) => o.id === orderId);
      if (orderIndex === -1) {
        return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
      }

      // Full Sales / Online Invoice Editing (Super Admin & Admin only, accounting-safe!)
      if (
        body.action === 'edit_order' ||
        Array.isArray(body.items) ||
        body.customerName !== undefined ||
        body.paymentMethod !== undefined ||
        body.discountAmount !== undefined ||
        body.shippingCost !== undefined
      ) {
        if (auth.role !== 'super_admin' && auth.role !== 'admin') {
          return NextResponse.json(
            { error: 'عزل الأدوار: التعديل الكامل على بنود وقيم فواتير المبيعات متاح لمدير النظام فقط (403)' },
            { status: 403 }
          );
        }

        const order = db.orders[orderIndex];
        const editLockErr = getAccountingLockError(order.createdAt, db.settings, `الفاتورة #${order.orderNumber}`);
        if (editLockErr) {
          return NextResponse.json({ error: editLockErr }, { status: 403 });
        }
        const oldTotal = Number(order.total) || 0;
        const oldPaymentMethod = order.paymentMethod;
        const oldStatus = order.status;
        const wasActive = oldStatus !== 'cancelled';

        // 1. Reverse old inventory, VIP & coupon effects atomically before applying edits
        if (wasActive) {
          reverseOrderEffects(db, order);
        }

        // 2. Apply header edits
        if (typeof body.orderNumber === 'string' && body.orderNumber.trim()) {
          order.orderNumber = body.orderNumber.trim();
        }
        if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
          order.createdAt = new Date(body.createdAt).toISOString();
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
        if (status) {
          order.status = status;
        }

        // 3. Apply edited items if provided
        if (Array.isArray(body.items)) {
          if (body.items.length === 0) {
            return NextResponse.json(
              { error: 'يجب أن تحتوي فاتورة المبيعات على صنف واحد على الأقل' },
              { status: 400 }
            );
          }
          const nextItems: CartItem[] = [];
          for (let i = 0; i < body.items.length; i++) {
            const raw = body.items[i] as Partial<CartItem>;
            const qty = Math.max(1, Math.round(Number(raw.quantity) || 1));
            const uPrice = Math.max(0, Math.round((Number(raw.unitPrice) || 0) * 100) / 100);
            const matchedProd = db.products.find((p) => p.id === raw.productId);
            const pName = String(raw.productName || matchedProd?.name || '').trim();
            if (!pName) {
              return NextResponse.json(
                { error: 'يرجى تحديد اسم الصنف لكل بند في الفاتورة' },
                { status: 400 }
              );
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

        // 4. Recalculate financial totals & COGS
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
        const nextTotal = Math.max(
          0,
          roundCurrency(nextSubtotal - nextDiscount - vipRedeemed + nextShipping)
        );

        order.subtotal = nextSubtotal;
        order.discountAmount = nextDiscount;
        order.shippingCost = nextShipping;
        order.total = nextTotal;
        const cogs = calculateOrderCogs(order, db.products);
        order.rawCostTotal = cogs;
        order.netProfitEgp = roundCurrency(Math.max(0, nextTotal - nextShipping) - cogs);

        // 5. Re-apply inventory, VIP, coupon & linked POS shift effects atomically for active orders
        const isNowActive = order.status !== 'cancelled';
        if (isNowActive) {
          const reapply = reapplyOrderEffects(db, order);
          if (!reapply.ok) {
            return NextResponse.json({ error: reapply.error }, { status: 400 });
          }
          if (order.status === 'delivered') {
            awardPendingVipCashback(db, order);
          }
          const isRealized =
            order.orderSource === 'pos' ||
            order.orderNumber?.startsWith('POS-') ||
            order.status === 'delivered';
          if (isRealized) {
            const poster = auth.displayName || auth.username || 'super_admin';
            try {
              recordOrderElectronicTreasury(db, order, poster);
            } catch (trsErr) {
              console.warn('Edit order electronic treasury skipped:', trsErr);
            }
            try {
              postSaleOrderJournal(db, order, poster);
            } catch (jeErr) {
              console.warn('Edit order journal repost skipped:', jeErr);
            }
          }
        }

        appendAuditLog(db, {
          actorUsername: auth.displayName || auth.username || 'super_admin',
          actorRole: auth.role || 'super_admin',
          action: 'order_edit',
          targetType: 'order',
          targetId: order.orderNumber,
          summary: `تعديل فاتورة المبيعات #${order.orderNumber} (${order.customerName}): الإجمالي ${oldTotal} ← ${order.total} ج.م`,
          beforeValue: { total: oldTotal, paymentMethod: oldPaymentMethod, status: oldStatus },
          afterValue: { total: order.total, paymentMethod: order.paymentMethod, status: order.status },
        });

        return NextResponse.json({
          success: true,
          order,
          message: `تم حفظ تعديلات الفاتورة #${order.orderNumber} وتحديث المخزون والحسابات بنجاح`,
        });
      }

      if (status) {
        const prevStatus = db.orders[orderIndex].status;
        if (status === 'cancelled' && prevStatus !== 'cancelled') {
          const cancelLockErr = getAccountingLockError(
            db.orders[orderIndex].createdAt,
            db.settings,
            `الطلب #${db.orders[orderIndex].orderNumber}`
          );
          if (cancelLockErr) {
            return NextResponse.json({ error: cancelLockErr }, { status: 423 });
          }
          if (auth.role === 'cashier') {
            const pinCheck = verifyManagerPinWithLockout(db, body.managerPin, {
              username: auth.username || 'cashier',
              displayName: auth.displayName,
              role: auth.role,
              ipAddress: getTrustedClientIp(request),
              contextLabel: `إلغاء الطلب #${db.orders[orderIndex].orderNumber}`,
            });
            if (!pinCheck.ok) {
              return NextResponse.json(
                {
                  error:
                    pinCheck.error ||
                    'إلغاء الطلبات بواسطة الكاشير يتطلب اعتماد كود المدير السري',
                  requiresManagerPin: true,
                },
                { status: pinCheck.status || 403 }
              );
            }
          }
          reverseOrderEffects(db, db.orders[orderIndex]);
        } else if (status !== 'cancelled' && prevStatus === 'cancelled') {
          const reapply = reapplyOrderEffects(db, db.orders[orderIndex]);
          if (!reapply.ok) {
            return NextResponse.json({ error: reapply.error }, { status: 400 });
          }
        }
        db.orders[orderIndex].status = status;
        if (status === 'delivered') {
          if (!db.orders[orderIndex].deliveredAt) {
            db.orders[orderIndex].deliveredAt = new Date().toISOString();
          }
          if (
            db.orders[orderIndex].paymentMethod === 'cod' &&
            (db.orders[orderIndex].orderSource !== 'pos' || db.orders[orderIndex].posOrderType === 'phone_delivery') &&
            db.orders[orderIndex].cashCollected === undefined
          ) {
            db.orders[orderIndex].cashCollected = db.orders[orderIndex].total;
          }
          awardPendingVipCashback(db, db.orders[orderIndex]);
          const poster = auth.displayName || auth.username || 'admin';
          try {
            recordOrderElectronicTreasury(db, db.orders[orderIndex], poster);
          } catch (trsErr) {
            console.warn('Online delivery electronic treasury skipped:', trsErr);
          }
          // Certified revenue recognition: post double-entry journal ONLY once online order is delivered
          try {
            postSaleOrderJournal(db, db.orders[orderIndex], poster);
          } catch (jeErr) {
            console.warn('Online delivery journal skipped:', jeErr);
          }
        }
      }
      if (typeof notes === 'string') {
        db.orders[orderIndex].notes = notes;
      }
      if (riderId !== undefined) {
        db.orders[orderIndex].riderId = riderId || undefined;
      }
      if (riderName !== undefined) {
        db.orders[orderIndex].riderName = riderName || undefined;
      }
      if (typeof riderNotes === 'string') {
        db.orders[orderIndex].riderNotes = riderNotes;
      }
      if (cashCollected !== undefined) {
        db.orders[orderIndex].cashCollected = Number(cashCollected) || 0;
      }
      if (deliveredAt !== undefined) {
        db.orders[orderIndex].deliveredAt = deliveredAt;
      }

      const returnedOrder =
        auth.role === 'cashier'
          ? stripOrderCosts(db.orders[orderIndex])
          : db.orders[orderIndex];

      return NextResponse.json({ order: returnedOrder });
    });
  } catch (error) {
    console.error('Error updating order status:', error);
    return NextResponse.json({ error: 'فشل تحديث حالة الطلب' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح لك بالوصول (401 Unauthorized)' },
        { status: 401 }
      );
    }

    // Only Super Admin / Admin can delete orders
    if (auth.role && auth.role !== 'super_admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: حذف الطلبات متاح للأدمن (المدير) فقط (403 Forbidden)' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get('orderId');
    if (!orderId) {
      return NextResponse.json({ error: 'معرف الطلب مطلوب' }, { status: 400 });
    }

    if (orderId === 'all') {
      return NextResponse.json({ error: 'غير مسموح بمسح السجل بالكامل' }, { status: 400 });
    }

    return await withDbTransaction(async (db) => {
      const targetOrder = db.orders.find((o) => o.id === orderId);
      if (targetOrder) {
        const delLockErr = getAccountingLockError(
          targetOrder.createdAt,
          db.settings,
          `الطلب #${targetOrder.orderNumber}`
        );
        if (delLockErr) {
          return NextResponse.json({ error: delLockErr }, { status: 403 });
        }
      }
      if (targetOrder && targetOrder.status !== 'cancelled') {
        reverseOrderEffects(db, targetOrder);
      }
      db.orders = db.orders.filter((o) => o.id !== orderId);

      return NextResponse.json({ success: true, orders: db.orders });
    });
  } catch (error) {
    console.error('Error deleting order:', error);
    return NextResponse.json({ error: 'فشل حذف الطلب' }, { status: 500 });
  }
}

