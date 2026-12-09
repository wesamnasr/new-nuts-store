/**
 * Online Checkout Item Pricing & Stock Availability Guard (`src/core/commands/sale-online-pricing.helper.ts`)
 * Extracted from `sale-online.helper.ts` to keep all modules strictly <= 500 lines.
 */

import type {
  BoxSlotSelection,
  CartItem,
  DatabaseSchema,
  PartitionedBoxSize,
  Product,
} from '@/types/store';
import {
  calculateCoffeeBlendPrice,
  calculateCustomBoxPrice,
  calculatePartitionedBox,
  getProductPriceForWeight,
  getResolvedProductWeights,
  isUnitProduct,
} from '@/lib/pricing';
import { resolveCoffeeBlendDeductions } from '@/lib/pos-coffee-catalog';
import { getSafeImageUrl } from '@/lib/defaults';
import {
  getResolvedCoffeeOrigins,
  getResolvedCoffeeSpicingExtra,
  getResolvedPartitionedBoxPresets,
} from '@/lib/dynamic-storefront';
import { CommandError } from './pipeline';

export function verifyAndPriceOnlineItems(
  db: DatabaseSchema,
  rawItems: CartItem[]
): { verifiedItems: CartItem[]; serverSubtotal: number } {
  let serverSubtotal = 0;
  const verifiedItems: CartItem[] = [];

  for (const rawItem of rawItems) {
    const quantity = Math.min(20, Math.max(1, Math.floor(Number(rawItem.quantity) || 1)));
    let unitPrice = 0;

    if (
      rawItem.productId &&
      !rawItem.productId.startsWith('flash-promo-') &&
      !rawItem.isPartitionedBox &&
      !rawItem.isCustomMix &&
      !rawItem.isCoffeeBlend
    ) {
      const directProd = db.products.find((p) => p.id === rawItem.productId);
      if (directProd && directProd.showOnline === false) {
        throw new CommandError('المنتج غير متاح للطلب عبر المتجر الإلكتروني', 400);
      }
    }

    if (rawItem.isPartitionedBox) {
      const boxSize = (rawItem.partitionedBoxSize || 'roqan_4') as PartitionedBoxSize;
      const resolvedPreset = getResolvedPartitionedBoxPresets(db.settings)[boxSize];
      const rawSlots: BoxSlotSelection[] = Array.isArray(rawItem.partitionedSlots)
        ? rawItem.partitionedSlots
        : [];
      const verifiedSlots: BoxSlotSelection[] = [];
      for (let idx = 0; idx < rawSlots.length; idx++) {
        const slot = rawSlots[idx];
        const dbProduct = db.products.find((p) => p.id === slot.productId);
        if (!dbProduct) {
          throw new CommandError('أحد أصناف البوكس المقسم غير موجود في المتجر', 400);
        }
        if (dbProduct.showOnline === false) {
          throw new CommandError('المنتج غير متاح للطلب عبر المتجر الإلكتروني', 400);
        }
        const pricePerKg =
          dbProduct.pricePerKg || dbProduct.weights.find((w) => w.grams === 1000)?.price || 400;
        const costPerKg = dbProduct.costPerKg || Math.round(pricePerKg * 0.68);
        verifiedSlots.push({
          slotIndex: slot.slotIndex || idx + 1,
          productId: dbProduct.id,
          productName: dbProduct.name,
          productImage: getSafeImageUrl(dbProduct.image),
          roastOption: slot.roastOption || dbProduct.roastOptions?.[0] || 'محمص مملح',
          slotGrams: resolvedPreset?.gramsPerSlot || (boxSize === 'roqan_4' ? 100 : 125),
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
      const boxCalc = calculatePartitionedBox(boxSize, verifiedSlots, resolvedPreset);
      if (!boxCalc.isValid) {
        throw new CommandError(boxCalc.error || 'يرجى استكمال جميع خانات البوكس المقسم', 400);
      }
      unitPrice = boxCalc.finalPrice;
      verifiedItems.push({
        ...rawItem,
        productImage: getSafeImageUrl(rawItem.productImage || verifiedSlots[0]?.productImage),
        unitPrice,
        quantity,
        isPartitionedBox: true,
        partitionedBoxSize: boxSize,
        partitionedSlots: verifiedSlots,
      });
    } else if (rawItem.isCoffeeBlend && rawItem.coffeeBlendSpec) {
      const spec = rawItem.coffeeBlendSpec;
      const blendCalc = calculateCoffeeBlendPrice(
        {
          brazilianPercent: Number(spec.brazilianPercent || 0),
          indianPercent: Number(spec.indianPercent || 0),
          colombianPercent: Number(spec.colombianPercent || 0),
          habashiPercent: Number(spec.habashiPercent || 0),
          roastLevel: spec.roastLevel || 'وسط (مضبوط)',
          spicing: spec.spicing || 'محوج مخصوص بحبهان وزر ورد',
          grindType: spec.grindType || 'ماكينة تركي ناعم',
          weightGrams: spec.weightGrams || 250,
          customBlendName: spec.customBlendName,
        },
        {
          origins: getResolvedCoffeeOrigins(db.settings),
          spicingExtra: getResolvedCoffeeSpicingExtra(db.settings),
        }
      );
      if (!blendCalc.isValid) {
        throw new CommandError(
          blendCalc.error || 'نسب توليفة البن غير مكتملة (يجب أن تساوي 100%)',
          400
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
    } else if (
      typeof rawItem.productId === 'string' &&
      rawItem.productId.startsWith('flash-promo-')
    ) {
      const promoId = rawItem.productId.replace('flash-promo-', '');
      const promoPool = db.flashPromotions || db.promotions || [];
      const matchedPromo = promoPool.find((p) => p.id === promoId);
      if (!matchedPromo || matchedPromo.active === false) {
        throw new CommandError('هذا العرض الفوري غير موجود أو انتهت صلاحيته', 400);
      }
      unitPrice = matchedPromo.promoPrice;
      verifiedItems.push({
        ...rawItem,
        productName: matchedPromo.title,
        productImage: getSafeImageUrl(matchedPromo.image || rawItem.productImage),
        unitPrice,
        quantity,
      });
    } else if (rawItem.isCustomMix) {
      if (
        !rawItem.boxCapacityGrams ||
        (rawItem.boxCapacityGrams !== 500 &&
          rawItem.boxCapacityGrams !== 1000 &&
          rawItem.boxCapacityGrams !== 2000) ||
        !Array.isArray(rawItem.customBreakdown) ||
        rawItem.customBreakdown.length === 0
      ) {
        throw new CommandError(
          'تفاصيل العلبة المشكلة غير صحيحة أو تم التلاعب بها: مواصفات العلبة غير مكتملة',
          400
        );
      }
      const boxSize = rawItem.boxCapacityGrams as 500 | 1000 | 2000;
      const portions: Array<{ product: Product; percentage: number; roastOption: any }> = [];
      for (const b of rawItem.customBreakdown) {
        const dbProduct = db.products.find((p) => p.id === b.productId);
        if (!dbProduct) {
          throw new CommandError(
            'تفاصيل العلبة المشكلة غير صحيحة أو تم التلاعب بها: أحد مكونات العلبة غير موجود في المتجر',
            400
          );
        }
        if (dbProduct.showOnline === false) {
          throw new CommandError('المنتج غير متاح للطلب عبر المتجر الإلكتروني', 400);
        }
        portions.push({
          product: dbProduct,
          percentage: Number(b.percentage),
          roastOption: b.roastOption,
        });
      }
      const pricingResult = calculateCustomBoxPrice(boxSize, portions);
      if (!pricingResult.isValid) {
        throw new CommandError(
          'تفاصيل العلبة المشكلة غير صحيحة أو تم التلاعب بها: ' +
            (pricingResult.error || 'سعة غير صالحة'),
          400
        );
      }
      unitPrice = pricingResult.totalPrice;
      verifiedItems.push({
        ...rawItem,
        productImage: getSafeImageUrl(
          rawItem.productImage || pricingResult.breakdown[0]?.productImage
        ),
        unitPrice,
        quantity,
        isCustomMix: true,
        boxCapacityGrams: boxSize,
        customBreakdown: pricingResult.breakdown,
      });
    } else {
      const dbProduct = db.products.find((p) => p.id === rawItem.productId);
      if (!dbProduct) {
        throw new CommandError('أحد الأصناف المطلوبة غير موجود في المتجر', 400);
      }
      if (dbProduct.showOnline === false) {
        throw new CommandError('المنتج غير متاح للطلب عبر المتجر الإلكتروني', 400);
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
      if (
        !dbWeight &&
        !isUnitProduct(dbProduct) &&
        (rawItem.weightId === 'w-2000' ||
          rawItem.customWeightGrams === 2000 ||
          rawItem.weightLabel?.includes('2000') ||
          rawItem.weightLabel?.includes('2 كجم') ||
          rawItem.weightLabel?.includes('2كجم'))
      ) {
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
        throw new CommandError('أحد الأصناف المطلوبة غير موجود في المتجر', 400);
      }
      unitPrice = dbWeight.price;
      verifiedItems.push({
        ...rawItem,
        weightId: dbWeight.id,
        weightLabel: dbWeight.label,
        ...(dbWeight.id === 'w-piece-1' ? { customWeightGrams: dbWeight.weightGrams } : {}),
        productImage: getSafeImageUrl(rawItem.productImage || dbProduct.image),
        unitPrice,
        quantity,
        workerNotes: rawItem.workerNotes ? String(rawItem.workerNotes).trim() : undefined,
      });
    }
    serverSubtotal += unitPrice * quantity;
  }

  // Anti-Oversell Stock Availability Guard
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
          b.weightGrams || ((b.percentage || 0) * (item.boxCapacityGrams || 500)) / 100;
        addRequiredKg(b.productId, (constituentGrams * qty) / 1000);
      }
    } else if (item.isCoffeeBlend) {
      for (const { product: coffeeProd, grams } of resolveCoffeeBlendDeductions(db, item, qty)) {
        addRequiredKg(coffeeProd.id, grams / 1000);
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

  if (db.settings?.allowOutOfStockSale === false) {
    for (const [prodId, requiredKg] of requiredKgByProduct.entries()) {
      const prod = db.products.find((p) => p.id === prodId);
      if (!prod) continue;
      const availableKg = typeof prod.stockKg === 'number' ? prod.stockKg : 50;
      if (prod.inStock === false || availableKg <= 0) {
        throw new CommandError(
          `عذراً، الصنف «${prod.name}» نفد من المخزون حالياً ولا يمكن إتمام الطلب لحين إعادة التوريد.`,
          400
        );
      }
      if (availableKg + 1e-6 < requiredKg) {
        if (isUnitProduct(prod)) {
          const uLabel = prod.unitLabel?.trim() || 'قطعة';
          throw new CommandError(
            `عذراً، الكمية المطلوبة من «${prod.name}» (${Math.round(requiredKg)} ${uLabel}) تتجاوز الرصيد المتاح بالمخزن حالياً (${Math.floor(availableKg)} ${uLabel}).`,
            400
          );
        }
        throw new CommandError(
          `عذراً، الكمية المطلوبة من «${prod.name}» (${Math.round(requiredKg * 1000)} جم) تتجاوز الرصيد المتاح بالمخزن حالياً (${Math.max(0, Math.round(availableKg * 1000))} جم).`,
          400
        );
      }
    }
  }

  return { verifiedItems, serverSubtotal };
}
