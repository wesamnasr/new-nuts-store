/**
 * POS Return Physical Restock & Spoilage Helper (`src/core/commands/return-restock.helper.ts`)
 * Extracted from `return-pos.helper.ts` so every command module stays strictly <= 500 lines.
 */

import type {
  CartItem,
  DatabaseSchema,
  InventoryAdjustment,
  Order,
  PosReturnItem,
  Product,
} from '@/types/store';
import { getResolvedProductWeights, isUnitProduct } from '@/lib/pricing';
import { applyStockMovement } from '@/lib/inventory-ledger';
import { asAdminRole, type CommandActor } from './pipeline';

export function resolveOrderItemGramsForReturn(
  products: Product[],
  oi: CartItem
): number | undefined {
  if (oi.customWeightGrams) return oi.customWeightGrams;
  const prod = products.find((p) => p.id === oi.productId);
  const w = prod
    ? getResolvedProductWeights(prod).find(
        (wt) => wt.id === oi.weightId || wt.label === oi.weightLabel
      )
    : undefined;
  return w?.weightGrams || w?.grams;
}

export function computePreviouslyReturnedQtyForItem(
  order: Order,
  origItem: CartItem,
  origGrams: number | undefined
): number {
  const hasMultiLines = order.items.filter((oi) => oi.productId === origItem.productId).length > 1;
  return (order.returnRecords || []).reduce((sum, rec) => {
    const matchedPrev = (rec.items || []).find((pi) => {
      if (origItem.cartItemId && pi.cartItemId) {
        return pi.cartItemId === origItem.cartItemId;
      }
      if (pi.productId !== origItem.productId) return false;
      if (!hasMultiLines) return true;
      if (pi.weightGrams && origGrams) {
        return Math.abs(pi.weightGrams - origGrams) < 0.5;
      }
      return !pi.unitLabel || pi.unitLabel === origItem.weightLabel;
    });
    return sum + (matchedPrev?.returnQty || 0);
  }, 0);
}

export function applyPosReturnStockAndSpoilageInTx(
  db: DatabaseSchema,
  order: Order,
  processedItems: PosReturnItem[],
  matchedOrigByProcessed: CartItem[],
  actor: CommandActor,
  processorName: string
): void {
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
      actorUsername: actor.username || processorName,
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
        adjustedByRole: asAdminRole(actor.role),
        createdAt: new Date().toISOString(),
      };
      db.inventoryAdjustments.unshift(spoilageEntry);
    }
  }
}
