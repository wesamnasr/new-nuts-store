import type { CartItem, DatabaseSchema, Product } from '@/types/store';
import {
  COFFEE_ORIGINS_CATALOG,
  COFFEE_SPICING_SURCHARGE_PER_KG,
  getProductCostForWeight,
  getProductPriceForWeight,
  isUnitProduct,
} from '@/lib/pricing';

export interface ReadyCoffeeCardSpec {
  id: string;
  name: string;
  desc: string;
  pricePerKg: number;
  costPerKg: number;
  isDbProduct?: boolean;
  includesSpicing?: boolean;
  stockKg?: number;
  pluCode?: number;
  barcode?: string;
  image?: string;
}

export interface PosCoffeeOriginSpec {
  id: string;
  name: string;
  flavorNote: string;
  pricePerKg: number;
  costPerKg: number;
  isDbProduct?: boolean;
  includesSpicing?: boolean;
  stockKg?: number;
  pluCode?: number;
}

export const READY_COFFEE_CARDS: ReadyCoffeeCardSpec[] = [
  {
    id: 'blend-hafsa-royal',
    name: 'التوليفة الملكية الخاصة',
    desc: 'برازيلي + كولومبي + حبشي',
    pricePerKg: 580,
    costPerKg: 430,
  },
  {
    id: 'blend-turkish-classic',
    name: 'توليفة تركي كلاسيك بوش تقيل',
    desc: 'برازيلي + هندي روبوستا',
    pricePerKg: 500,
    costPerKg: 375,
  },
  {
    id: 'blend-espresso-crema',
    name: 'توليفة اسبريسو إيطالي كريما',
    desc: 'كولومبي + برازيلي + روبوستا',
    pricePerKg: 560,
    costPerKg: 420,
  },
  {
    id: 'blend-arabic-majlis',
    name: 'توليفة القهوة العربي والديوانية',
    desc: 'يمني مطري + حبشي ييرغاشيف',
    pricePerKg: 760,
    costPerKg: 575,
  },
  ...COFFEE_ORIGINS_CATALOG.map((o) => ({
    id: `single-${o.id}`,
    name: `${o.name} (صنف صافي)`,
    desc: o.flavorNote,
    pricePerKg: o.pricePerKg,
    costPerKg: o.costPerKg,
  })),
];

export function isPosCoffeeBlendProduct(product?: Product | null): boolean {
  if (!product) return false;
  if (product.showInPos === false) return false;
  if (isUnitProduct(product)) return false;
  return (
    product.categoryId === 'cat-coffee-espresso' ||
    product.categoryId === 'cat-coffee'
  );
}

export function productAlreadyIncludesSpicing(product?: Pick<Product, 'name'> | null): boolean {
  const name = String(product?.name || '');
  return /محوج|دوبل|حبهان/.test(name);
}

/**
 * Resolves live POS Ready Coffee Cards directly from the database coffee products
 * (sorted by scale PLU code so buttons match the physical U·POS scale 1:1).
 * Falls back to `READY_COFFEE_CARDS` only when no DB coffee products exist.
 */
export function resolvePosReadyCoffeeCards(products: Product[]): ReadyCoffeeCardSpec[] {
  const dbCoffee = (products || [])
    .filter(isPosCoffeeBlendProduct)
    .sort((a, b) => (a.pluCode ?? 9999) - (b.pluCode ?? 9999));

  if (dbCoffee.length === 0) {
    return READY_COFFEE_CARDS;
  }

  return dbCoffee.map((p) => {
    const kiloPrice =
      p.pricePerKg ||
      p.weights?.find((w) => (w.weightGrams || w.grams) === 1000)?.price ||
      540;
    const kiloCost = p.costPerKg || Math.round(kiloPrice * 0.74);
    return {
      id: p.id,
      name: p.name,
      desc: p.subtitle || p.description || 'توليفة محمصة حفصة الطازجة',
      pricePerKg: kiloPrice,
      costPerKg: kiloCost,
      isDbProduct: true,
      includesSpicing: productAlreadyIncludesSpicing(p),
      stockKg: typeof p.stockKg === 'number' ? p.stockKg : undefined,
      pluCode: p.pluCode,
      barcode: p.barcode,
      image: p.image,
    };
  });
}

/**
 * Resolves beans/blends available for custom coffee bags in POS directly from DB coffee products.
 * Prefers base/plain coffee blends first, followed by spiced blends, with fallback to static catalog.
 */
export function resolvePosCustomCoffeeOrigins(products: Product[]): PosCoffeeOriginSpec[] {
  const dbCoffee = (products || [])
    .filter(isPosCoffeeBlendProduct)
    .sort((a, b) => {
      const aSpiced = productAlreadyIncludesSpicing(a) ? 1 : 0;
      const bSpiced = productAlreadyIncludesSpicing(b) ? 1 : 0;
      if (aSpiced !== bSpiced) return aSpiced - bSpiced;
      return (a.pluCode ?? 9999) - (b.pluCode ?? 9999);
    });

  if (dbCoffee.length === 0) {
    return COFFEE_ORIGINS_CATALOG.map((o) => ({
      id: o.id,
      name: o.name,
      flavorNote: o.flavorNote,
      pricePerKg: o.pricePerKg,
      costPerKg: o.costPerKg,
      isDbProduct: false,
    }));
  }

  return dbCoffee.map((p) => {
    const kiloPrice =
      p.pricePerKg ||
      p.weights?.find((w) => (w.weightGrams || w.grams) === 1000)?.price ||
      540;
    const kiloCost = p.costPerKg || Math.round(kiloPrice * 0.74);
    return {
      id: p.id,
      name: p.name,
      flavorNote: p.subtitle || p.description || '',
      pricePerKg: kiloPrice,
      costPerKg: kiloCost,
      isDbProduct: true,
      includesSpicing: productAlreadyIncludesSpicing(p),
      stockKg: typeof p.stockKg === 'number' ? p.stockKg : undefined,
      pluCode: p.pluCode,
    };
  });
}

function inferSpicingSurchargeFromText(text: string): { pricePerKg: number; costPerKg: number } {
  const t = String(text || '');
  if (t.includes('حبهان مضاعف')) {
    return COFFEE_SPICING_SURCHARGE_PER_KG.extra_cardamom;
  }
  if (t.includes('ملكية')) {
    return COFFEE_SPICING_SURCHARGE_PER_KG.royal_mix;
  }
  if (t.includes('محوج') || t.includes('حبهان')) {
    return COFFEE_SPICING_SURCHARGE_PER_KG.cardamom;
  }
  return COFFEE_SPICING_SURCHARGE_PER_KG.plain;
}

/**
 * Single authoritative coffee-blend stock deduction resolver shared by:
 * - POS Sale (`sale-items.helper.ts`)
 * - POS Out-of-stock Guard (`sale-pos-checkout.helper.ts`)
 * - Online Sale & Guard (`sale-online-deplete.helper.ts`, `sale-online-pricing.helper.ts`)
 * - Order Reversal & Returns (`order-reversal.ts`)
 */
export function resolveCoffeeBlendDeductions(
  db: Pick<DatabaseSchema, 'products'>,
  item: CartItem,
  qty = 1
): Array<{ product: Product; grams: number }> {
  const safeQty = Math.max(1, Math.floor(Number(qty) || 1));
  const components = item.coffeeBlendSpec?.components;
  if (Array.isArray(components) && components.length > 0) {
    const resolved: Array<{ product: Product; grams: number }> = [];
    for (const comp of components) {
      const compProd = db.products.find((p) => p.id === comp.productId);
      const compGrams = Math.max(0, Number(comp.grams) || 0);
      if (compProd && compGrams > 0) {
        resolved.push({ product: compProd, grams: compGrams * safeQty });
      }
    }
    if (resolved.length > 0) return resolved;
  }

  const totalGrams = Math.max(
    1,
    Number(item.customWeightGrams || item.coffeeBlendSpec?.weightGrams || 250)
  );
  const directProd = db.products.find((p) => p.id === item.productId);
  if (directProd) {
    return [{ product: directProd, grams: totalGrams * safeQty }];
  }

  const fallbackProd =
    db.products.find((p) => isPosCoffeeBlendProduct(p) && !productAlreadyIncludesSpicing(p)) ||
    db.products.find((p) => isPosCoffeeBlendProduct(p)) ||
    db.products.find(
      (p) => p.categoryId === 'cat-coffee-espresso' || p.categoryId === 'cat-coffee'
    );
  if (fallbackProd) {
    return [{ product: fallbackProd, grams: totalGrams * safeQty }];
  }
  return [];
}

/**
 * Server-authoritative valuation for POS Ready Coffee Cards (DB `prod-cof-*` or legacy `blend-*`, `single-*`)
 * and POS Custom Coffee Blend Bags (`custom-coffee-blend`).
 */
export function resolvePosCoffeeCardOrBagValuation(
  item: CartItem,
  clientBasePrice: number,
  products: Product[] = []
): { unitPrice: number; unitRawCost: number } | null {
  const pid = String(item.productId || '');
  const specText = `${item.coffeeBlendSpec?.spicing || ''} ${item.coffeeBlendSpec?.baristaLabel || ''} ${item.roastOption || ''}`;
  const inferredSpicing = inferSpicingSurchargeFromText(specText);
  const grams = Math.max(
    1,
    Number(item.customWeightGrams || item.coffeeBlendSpec?.weightGrams || 250)
  );
  const isByAmount =
    Boolean(item.sellByAmountMode) ||
    String(item.weightId || '').startsWith('coffee-egp-') ||
    String(item.weightLabel || '').startsWith('بـ ');

  // 1. Custom bag composed of REAL DB coffee products
  const components = item.coffeeBlendSpec?.components;
  if (Array.isArray(components) && components.length > 0 && products.length > 0) {
    let totalBeansPrice = 0;
    let totalBeansCost = 0;
    let matchedAnyDb = false;
    let totalComponentGrams = 0;
    let allAlreadySpiced = true;

    for (const comp of components) {
      const compProd = products.find((p) => p.id === comp.productId);
      const compGrams = Math.max(1, Number(comp.grams) || 0);
      totalComponentGrams += compGrams;
      if (compProd) {
        matchedAnyDb = true;
        if (!productAlreadyIncludesSpicing(compProd)) allAlreadySpiced = false;
        totalBeansPrice += getProductPriceForWeight(compProd, compGrams);
        totalBeansCost += getProductCostForWeight(compProd, compGrams);
      }
    }

    if (matchedAnyDb) {
      const explicitExtra = item.coffeeBlendSpec?.extraSpicingPerKg;
      const spicingPricePerKg =
        typeof explicitExtra === 'number' && Number.isFinite(explicitExtra) && explicitExtra >= 0
          ? explicitExtra
          : allAlreadySpiced
            ? 0
            : inferredSpicing.pricePerKg;
      const spicingCostPerKg =
        spicingPricePerKg > 0
          ? inferredSpicing.costPerKg || Math.round(spicingPricePerKg * 0.65)
          : 0;
      const spicingPrice = Math.round((spicingPricePerKg * totalComponentGrams) / 1000);
      const spicingCost = Math.round((spicingCostPerKg * totalComponentGrams) / 100) / 10;
      return {
        unitPrice: Math.max(1, Math.round(totalBeansPrice + spicingPrice)),
        unitRawCost: Math.round((totalBeansCost + spicingCost) * 10) / 10,
      };
    }
  }

  // 2. Ready Coffee Card backed directly by a REAL DB product (`prod-cof-01..07`)
  const dbProduct = products.find((p) => p.id === pid);
  if (dbProduct) {
    const baseKiloPrice =
      dbProduct.pricePerKg ||
      dbProduct.weights?.find((w) => (w.weightGrams || w.grams) === 1000)?.price ||
      540;
    const baseKiloCost = dbProduct.costPerKg || Math.round(baseKiloPrice * 0.74);
    const alreadySpiced = productAlreadyIncludesSpicing(dbProduct);
    const explicitExtra = item.coffeeBlendSpec?.extraSpicingPerKg;
    const extraPricePerKg =
      typeof explicitExtra === 'number' && Number.isFinite(explicitExtra) && explicitExtra >= 0
        ? alreadySpiced
          ? 0
          : explicitExtra
        : 0;
    const extraCostPerKg =
      extraPricePerKg > 0
        ? inferredSpicing.costPerKg || Math.round(extraPricePerKg * 0.65)
        : 0;

    const exactPrice = Math.max(
      1,
      Math.round(((baseKiloPrice + extraPricePerKg) * grams) / 1000)
    );
    const exactCost =
      Math.round(((baseKiloCost + extraCostPerKg) * grams) / 100) / 10;
    const resolvedPrice =
      isByAmount && Math.abs(clientBasePrice - exactPrice) <= 3
        ? Math.max(1, clientBasePrice)
        : exactPrice;
    return { unitPrice: resolvedPrice, unitRawCost: exactCost };
  }

  // 3. Legacy static Ready Coffee Cards (`blend-*`, `single-*`)
  const matchedCard = READY_COFFEE_CARDS.find((c) => c.id === pid);
  if (matchedCard) {
    const exactPrice = Math.max(
      1,
      Math.round(((matchedCard.pricePerKg + inferredSpicing.pricePerKg) * grams) / 1000)
    );
    const exactCost =
      Math.round(((matchedCard.costPerKg + inferredSpicing.costPerKg) * grams) / 100) / 10;
    const resolvedPrice =
      isByAmount && Math.abs(clientBasePrice - exactPrice) <= 3
        ? Math.max(1, clientBasePrice)
        : exactPrice;
    return { unitPrice: resolvedPrice, unitRawCost: exactCost };
  }

  // 4. Legacy custom coffee blend fallback
  if (pid === 'custom-coffee-blend' || item.isCoffeeBlend) {
    const minPricePerKg = Math.min(...COFFEE_ORIGINS_CATALOG.map((o) => o.pricePerKg));
    const maxPricePerKg = Math.max(...COFFEE_ORIGINS_CATALOG.map((o) => o.pricePerKg));
    const minValid = Math.max(
      10,
      Math.floor(((minPricePerKg + inferredSpicing.pricePerKg) * grams) / 1000) - 5
    );
    const maxValid = Math.ceil(((maxPricePerKg + inferredSpicing.pricePerKg) * grams) / 1000) + 20;
    const clampedPrice = Math.min(maxValid, Math.max(minValid, Math.round(clientBasePrice || minValid)));
    const avgCostRatio = 0.74;
    return {
      unitPrice: clampedPrice,
      unitRawCost: Math.round(clampedPrice * avgCostRatio * 10) / 10,
    };
  }

  return null;
}
