import type { Order, Product } from '@/types/store';
import { isUnitProduct } from '@/lib/pricing';

export interface ProductInventoryVelocity {
  productId: string;
  productName: string;
  currentStockKg: number;
  isUnit: boolean;
  unitLabel: string;
  soldLast7DaysKg: number;
  avgDailyKg: number;
  daysUntilStockout: number | null; // null when avgDailyKg === 0 (no recent sales)
  suggestedReorderQtyKg: number;     // target 10 days of cover minus current stock
  status: 'out_of_stock' | 'critical' | 'warning' | 'healthy' | 'slow_moving';
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Computes rolling 7-day sales velocity and dynamic days-to-stockout per product
 * so fast movers (e.g. sunflower seeds) trigger reorder alerts 4 days before stockout
 * while slow-moving spices (e.g. cardamom) do not false-alarm on a static 5kg threshold.
 */
export function computeInventoryVelocities(
  products: Product[],
  orders: Order[],
  nowMs = Date.now()
): Record<string, ProductInventoryVelocity> {
  const cutoffMs = nowMs - SEVEN_DAYS_MS;
  const soldByProduct = new Map<string, number>();

  const addSold = (productId: string | undefined, qtyKgOrUnits: number) => {
    if (!productId || !(qtyKgOrUnits > 0)) return;
    soldByProduct.set(productId, (soldByProduct.get(productId) || 0) + qtyKgOrUnits);
  };

  for (const ord of orders || []) {
    if (ord.status === 'cancelled' || ord.status === 'delivery_failed') continue;
    const ts = Date.parse(ord.createdAt || '');
    if (Number.isNaN(ts) || ts < cutoffMs) continue;

    for (const item of ord.items || []) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      if (item.isPartitionedBox && Array.isArray(item.partitionedSlots)) {
        for (const slot of item.partitionedSlots) {
          const g = Number(slot.slotGrams || slot.weightGrams || 100);
          addSold(slot.productId, (g * qty) / 1000);
        }
      } else if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
        for (const part of item.customBreakdown) {
          const g = Number(part.weightGrams || ((part.percentage || 0) * (item.boxCapacityGrams || 500)) / 100);
          addSold(part.productId, (g * qty) / 1000);
        }
      } else {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) continue;
        if (isUnitProduct(prod)) {
          addSold(prod.id, qty);
        } else {
          const g = Number(item.customWeightGrams || 250);
          addSold(prod.id, (g * qty) / 1000);
        }
      }
    }
  }

  const map: Record<string, ProductInventoryVelocity> = {};
  for (const prod of products || []) {
    const isUnit = isUnitProduct(prod);
    const currentStockKg = typeof prod.stockKg === 'number' ? Math.max(0, prod.stockKg) : 0;
    const sold7d = Math.round((soldByProduct.get(prod.id) || 0) * 1000) / 1000;
    const avgDailyKg = Math.round((sold7d / 7) * 1000) / 1000;
    const daysUntilStockout =
      currentStockKg <= 0
        ? 0
        : avgDailyKg > 0
          ? Math.round((currentStockKg / avgDailyKg) * 10) / 10
          : null;

    let status: ProductInventoryVelocity['status'] = 'healthy';
    if (currentStockKg <= 0 || prod.inStock === false) {
      status = 'out_of_stock';
    } else if (daysUntilStockout !== null && daysUntilStockout <= 4) {
      status = 'critical';
    } else if (daysUntilStockout !== null && daysUntilStockout <= 7) {
      status = 'warning';
    } else if (daysUntilStockout === null && currentStockKg <= (isUnit ? 3 : 2)) {
      status = 'warning';
    } else if (daysUntilStockout === null) {
      status = 'slow_moving';
    }

    const target10DayCover = avgDailyKg > 0 ? avgDailyKg * 10 : isUnit ? 10 : 5;
    const suggestedReorderQtyKg = Math.max(
      0,
      isUnit
        ? Math.ceil(target10DayCover - currentStockKg)
        : Math.round((target10DayCover - currentStockKg) * 2) / 2
    );

    map[prod.id] = {
      productId: prod.id,
      productName: prod.name,
      currentStockKg,
      isUnit,
      unitLabel: isUnit ? prod.unitLabel?.trim() || 'قطعة' : 'كجم',
      soldLast7DaysKg: sold7d,
      avgDailyKg,
      daysUntilStockout,
      suggestedReorderQtyKg,
      status,
    };
  }

  return map;
}
