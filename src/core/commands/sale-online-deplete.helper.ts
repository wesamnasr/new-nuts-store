/**
 * Online Order Physical Stock & BOM Depletion Helper (`src/core/commands/sale-online-deplete.helper.ts`)
 * Extracted from `sale-online.helper.ts` so every command module stays strictly <= 500 lines.
 */

import type { CartItem, DatabaseSchema, Order } from '@/types/store';
import { getResolvedProductWeights, isUnitProduct } from '@/lib/pricing';
import type { LowStockAlertItem } from '@/lib/telegram';
import { depleteOnlineProductStock } from './sale-items.helper';

export function depleteOnlineOrderItemsInTx(
  db: DatabaseSchema,
  newOrder: Order,
  verifiedItems: CartItem[]
): LowStockAlertItem[] {
  const crossedLowStockAlerts: LowStockAlertItem[] = [];
  const orderWhId = newOrder.warehouseId || 'wh-pos';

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
      depleteOnlineProductStock(
        db,
        rawProd,
        rawConsumed,
        orderWhId,
        newOrder.orderNumber,
        crossedLowStockAlerts,
        'bom_consumption_out'
      );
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
          depleteOnlineProductStock(
            db,
            slotProd,
            (slotGrams * qty) / 1000,
            orderWhId,
            newOrder.orderNumber,
            crossedLowStockAlerts
          );
        }
      }
    } else if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
      for (const b of item.customBreakdown) {
        const bProd = db.products.find((p) => p.id === b.productId);
        if (bProd) {
          const constituentGrams =
            b.weightGrams || ((b.percentage || 0) * (item.boxCapacityGrams || 500)) / 100;
          depleteOnlineProductStock(
            db,
            bProd,
            (constituentGrams * qty) / 1000,
            orderWhId,
            newOrder.orderNumber,
            crossedLowStockAlerts
          );
        }
      }
    } else if (item.isCoffeeBlend && item.coffeeBlendSpec) {
      const totalGrams = item.coffeeBlendSpec.weightGrams || 250;
      const prod = db.products.find(
        (p) => p.id === item.productId || p.categoryId === 'cat-coffee-espresso'
      );
      if (prod) {
        depleteOnlineProductStock(
          db,
          prod,
          (totalGrams * qty) / 1000,
          orderWhId,
          newOrder.orderNumber,
          crossedLowStockAlerts
        );
        depleteBomOnline(prod.id, qty);
      }
    } else if (typeof item.productId === 'string' && item.productId.startsWith('flash-promo-')) {
      const promoId = item.productId.replace('flash-promo-', '');
      const promo = (db.flashPromotions || db.promotions || []).find((p) => p.id === promoId);
      if (promo && Array.isArray(promo.items)) {
        for (const pi of promo.items) {
          const promoProd = db.products.find((p) => p.id === pi.productId);
          if (promoProd) {
            depleteOnlineProductStock(
              db,
              promoProd,
              (pi.weightGrams * (pi.quantity || 1) * qty) / 1000,
              orderWhId,
              newOrder.orderNumber,
              crossedLowStockAlerts
            );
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
          depleteOnlineProductStock(
            db,
            prod,
            units * qty,
            orderWhId,
            newOrder.orderNumber,
            crossedLowStockAlerts
          );
        } else {
          const grams =
            item.customWeightGrams ||
            matchedW?.weightGrams ||
            matchedW?.grams ||
            (item.weightId === 'w-2000' ? 2000 : 250);
          depleteOnlineProductStock(
            db,
            prod,
            (grams * qty) / 1000,
            orderWhId,
            newOrder.orderNumber,
            crossedLowStockAlerts
          );
        }
        depleteBomOnline(prod.id, qty);
      }
    }
  }

  return crossedLowStockAlerts;
}
