/**
 * Shared Sale Valuation, Stock Depletion & Cup Counting Helpers (`src/core/commands/sale-items.helper.ts`)
 * Used by POS Checkout, Online Checkout, Upsell, and Offline Queue Sync.
 */

import type {
  BoxSlotSelection,
  CartItem,
  DatabaseSchema,
  FlashPromotion,
  PartitionedBoxSize,
  Product,
} from '@/types/store';
import {
  calculateCoffeeBlendPrice,
  calculateCustomBoxPrice,
  calculatePartitionedBox,
  getCalculatedPieceCost,
  getCalculatedPiecePrice,
  getProductCostForWeight,
  getProductPriceForWeight,
  getResolvedProductWeights,
  hasDualPieceSale,
  isUnitProduct,
} from '@/lib/pricing';
import {
  resolveCoffeeBlendDeductions,
  resolvePosCoffeeCardOrBagValuation,
} from '@/lib/pos-coffee-catalog';
import { getResolvedPartitionedBoxPresets } from '@/lib/dynamic-storefront';
import { applyStockMovement } from '@/lib/inventory-ledger';
import { recordPosLowStockCrossing } from '@/services/pos/shift-helpers.service';
import type { LowStockAlertItem } from '@/lib/telegram';

export function depletePosItemsStock(
  db: DatabaseSchema,
  verifiedItems: CartItem[],
  crossedLowStockAlerts: LowStockAlertItem[],
  warehouseId = 'wh-pos',
  referenceId = 'POS-SALE',
  actorUsername = 'cashier'
): void {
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
      notes:
        movementType === 'bom_consumption_out'
          ? `استهلاك وصفة مكونات لفاتورة #${referenceId}`
          : `مبيعات كاشير #${referenceId}`,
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
      const boxTierId = (item.partitionedBoxSize || item.partitionedBoxTierId || 'roqan_4') as PartitionedBoxSize;
      const defaultSlotGrams = boxTierId === 'vip_6' ? 150 : boxTierId === 'family_6' ? 135 : 110;
      for (const slot of item.partitionedSlots) {
        const slotProd = db.products.find((p) => p.id === slot.productId);
        if (slotProd) {
          const slotGrams =
            slot.slotGrams ||
            slot.weightGrams ||
            defaultSlotGrams;
          applyDelta(slotProd, (slotGrams * qty) / 1000);
        }
      }
    } else if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
      for (const b of item.customBreakdown) {
        const bProd = db.products.find((p) => p.id === b.productId);
        if (bProd) {
          const constituentGrams =
            b.weightGrams || ((b.percentage || 0) * (item.boxCapacityGrams || 500)) / 100;
          applyDelta(bProd, (constituentGrams * qty) / 1000);
        }
      }
    } else if (
      item.isCoffeeBlend ||
      String(item.productId || '').startsWith('blend-') ||
      String(item.productId || '').startsWith('single-') ||
      item.productId === 'custom-coffee-blend'
    ) {
      const deductions = resolveCoffeeBlendDeductions(db, item, qty);
      for (const d of deductions) {
        applyDelta(d.product, d.grams / 1000);
        depleteBomForProd(d.product.id, qty);
      }
    } else if (
      (item.isFlashPromo && item.flashPromoId) ||
      (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-')) ||
      (typeof item.productId === 'string' &&
        (db.flashPromotions || db.promotions || []).some((fp) => fp.id === item.productId))
    ) {
      const promoId =
        item.flashPromoId ||
        (typeof item.productId === 'string' ? item.productId.replace(/^flash-promo-/, '') : '');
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

export function resolvePosItemServerValuation(
  db: DatabaseSchema,
  item: CartItem,
  allowAdminPriceOverride: boolean
): { unitPrice: number; unitRawCost: number; error?: string } {
  const clientPrice = Math.max(0, Math.round((Number(item.unitPrice) || 0) * 100) / 100);
  const prod = db.products.find((p) => p.id === item.productId);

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
  if (item.roastOption) {
    const matchedPrep = (db.prepMethods || []).find(
      (m) => m.active !== false && m.name === item.roastOption
    );
    if (matchedPrep && Number(matchedPrep.extraPrice) > 0) {
      addonsPrice += Math.max(0, Number(matchedPrep.extraPrice) || 0);
    }
  }

  let serverBasePrice = 0;
  let unitRawCost = 0;

  if (
    item.isPartitionedBox &&
    Array.isArray(item.partitionedSlots) &&
    item.partitionedSlots.length > 0
  ) {
    const boxSize = (item.partitionedBoxSize || item.partitionedBoxTierId || 'roqan_4') as PartitionedBoxSize;
    const resolvedPreset = getResolvedPartitionedBoxPresets(db.settings)[boxSize];
    const defaultSlotGrams =
      resolvedPreset?.gramsPerSlot || (boxSize === 'vip_6' ? 150 : boxSize === 'family_6' ? 135 : 110);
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
        slotGrams: s.slotGrams || s.weightGrams || defaultSlotGrams,
        pricePerKg,
        costPerKg,
        isSuperVipItem: Boolean(slotProd?.isSuperVipItem || s.isSuperVipItem),
      };
    });
    const boxCalc = calculatePartitionedBox(boxSize, verifiedSlots, resolvedPreset);
    serverBasePrice = boxCalc.finalPrice > 0 ? boxCalc.finalPrice : clientPrice;
    unitRawCost =
      boxCalc.rawCost > 0 ? Math.round(boxCalc.rawCost) : Math.round(serverBasePrice * 0.7);
  } else if (
    item.isCustomMix &&
    Array.isArray(item.customBreakdown) &&
    item.customBreakdown.length > 0
  ) {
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
    const posCardVal = resolvePosCoffeeCardOrBagValuation(
      item,
      Math.max(1, clientPrice - addonsPrice),
      db.products
    );
    if (
      posCardVal &&
      !item.coffeeBlendSpec?.brazilianPercent &&
      !item.coffeeBlendSpec?.colombianPercent
    ) {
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
      const coffeeProd =
        prod ||
        db.products.find(
          (p) => p.categoryId === 'cat-coffee' || p.categoryId === 'cat-coffee-espresso'
        );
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
    (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-')) ||
    (typeof item.productId === 'string' &&
      (db.flashPromotions || db.promotions || []).some((p) => p.id === item.productId))
  ) {
    const promoId =
      item.flashPromoId ||
      (typeof item.productId === 'string' ? item.productId.replace(/^flash-promo-/, '') : '');
    const promoPool = db.flashPromotions || db.promotions || [];
    const matchedPromo = promoPool.find((p) => p.id === promoId);
    if (!matchedPromo) {
      return { unitPrice: 0, unitRawCost: 0, error: 'العرض المختار غير موجود أو تم إيقافه' };
    }
    serverBasePrice = matchedPromo.discountedPrice ?? matchedPromo.promoPrice;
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
    if (
      hasDualPieceSale(prod) &&
      typeof item.weightId === 'string' &&
      (item.weightId === 'w-piece-1' || item.weightId.startsWith('w-piece-'))
    ) {
      const pieceMatch = item.weightId.match(/^w-piece-(\d+)$/);
      const piecesInVariant = pieceMatch ? Math.max(1, parseInt(pieceMatch[1], 10) || 1) : 1;
      serverBasePrice = Math.round(getCalculatedPiecePrice(prod) * piecesInVariant * 100) / 100;
      unitRawCost = Math.round(getCalculatedPieceCost(prod) * piecesInVariant * 100) / 100;
    } else if (item.customWeightGrams && item.customWeightGrams > 0 && !isUnitProduct(prod)) {
      const exactWeightPrice = getProductPriceForWeight(prod, item.customWeightGrams);
      if (item.sellByAmountMode && Math.abs(clientPrice - addonsPrice - exactWeightPrice) <= 2) {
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
        matchedW?.price ??
        (isUnitProduct(prod) ? prod.unitPrice : undefined) ??
        prod.pricePerKg ??
        clientPrice;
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

export function isCupProduct(prod?: Product): boolean {
  if (!prod) return false;
  return (
    prod.categoryId === 'cat-coffee-bar' ||
    prod.categoryId === 'cat-quick-cups' ||
    prod.unitLabel === 'كوب' ||
    prod.unitLabel === 'كوباية'
  );
}

export function countCupsSoldInItems(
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

export function depleteOnlineProductStock(
  db: DatabaseSchema,
  product: Product,
  consumedKg: number,
  warehouseId: string,
  referenceId: string,
  crossedAlerts?: LowStockAlertItem[],
  movementType: 'online_sale_out' | 'bom_consumption_out' = 'online_sale_out'
): void {
  const prevStockKg = typeof product.stockKg === 'number' ? product.stockKg : 50;
  applyStockMovement(db, {
    product,
    warehouseId,
    movementType,
    qtyDelta: -consumedKg,
    referenceType: 'order',
    referenceId,
    actorUsername: 'storefront',
    notes:
      movementType === 'bom_consumption_out'
        ? `استهلاك مكونات وصفة لطلب أونلاين #${referenceId}`
        : `طلب متجر إلكتروني #${referenceId}`,
  });
  if (crossedAlerts) {
    recordPosLowStockCrossing(product, prevStockKg, crossedAlerts);
  }
}
