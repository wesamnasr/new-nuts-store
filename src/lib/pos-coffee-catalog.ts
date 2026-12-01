import type { CartItem } from '@/types/store';
import {
  COFFEE_ORIGINS_CATALOG,
  COFFEE_SPICING_SURCHARGE_PER_KG,
} from '@/lib/pricing';

export interface ReadyCoffeeCardSpec {
  id: string;
  name: string;
  desc: string;
  pricePerKg: number;
  costPerKg: number;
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
 * Server-authoritative valuation for POS Ready Coffee Cards (`blend-*`, `single-*`)
 * and POS Custom Coffee Blend Bags (`custom-coffee-blend`).
 */
export function resolvePosCoffeeCardOrBagValuation(
  item: CartItem,
  clientBasePrice: number
): { unitPrice: number; unitRawCost: number } | null {
  const pid = String(item.productId || '');
  const matchedCard = READY_COFFEE_CARDS.find((c) => c.id === pid);
  const specText = `${item.coffeeBlendSpec?.spicing || ''} ${item.coffeeBlendSpec?.baristaLabel || ''} ${item.roastOption || ''}`;
  const spicing = inferSpicingSurchargeFromText(specText);
  const grams = Math.max(
    25,
    Number(item.customWeightGrams || item.coffeeBlendSpec?.weightGrams || 250)
  );

  if (matchedCard) {
    const exactPrice = Math.max(
      1,
      Math.round(((matchedCard.pricePerKg + spicing.pricePerKg) * grams) / 1000)
    );
    const exactCost =
      Math.round(((matchedCard.costPerKg + spicing.costPerKg) * grams) / 100) / 10;
    // Allow clean EGP sell-by-amount rounding (±2 EGP)
    const isByAmount =
      Boolean(item.sellByAmountMode) ||
      String(item.weightId || '').startsWith('coffee-egp-') ||
      String(item.weightLabel || '').startsWith('بـ ');
    const resolvedPrice =
      isByAmount && Math.abs(clientBasePrice - exactPrice) <= 3
        ? Math.max(1, clientBasePrice)
        : exactPrice;
    return { unitPrice: resolvedPrice, unitRawCost: exactCost };
  }

  if (pid === 'custom-coffee-blend' || item.isCoffeeBlend) {
    const minPricePerKg = Math.min(...COFFEE_ORIGINS_CATALOG.map((o) => o.pricePerKg));
    const maxPricePerKg = Math.max(...COFFEE_ORIGINS_CATALOG.map((o) => o.pricePerKg));
    const minValid = Math.max(10, Math.floor(((minPricePerKg + spicing.pricePerKg) * grams) / 1000) - 5);
    const maxValid = Math.ceil(((maxPricePerKg + spicing.pricePerKg) * grams) / 1000) + 20;
    const clampedPrice = Math.min(maxValid, Math.max(minValid, Math.round(clientBasePrice || minValid)));
    const avgCostRatio = 0.74;
    return {
      unitPrice: clampedPrice,
      unitRawCost: Math.round(clampedPrice * avgCostRatio * 10) / 10,
    };
  }

  return null;
}
