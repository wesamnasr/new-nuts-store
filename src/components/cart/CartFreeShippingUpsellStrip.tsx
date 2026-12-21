'use client';

import React, { useMemo, useState } from 'react';
import { Check, Plus, Sparkles } from 'lucide-react';
import type { CartItem, Category, Product, RoastOption, WeightVariant } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import { getResolvedProductWeights, getShortWeightLabel, isUnitProduct } from '@/lib/pricing';
import { sortProductsForStorefront } from '@/lib/storefront-order';

interface CartFreeShippingUpsellStripProps {
  cart: CartItem[];
  products: Product[];
  categories?: Category[];
  remainingForFree: number;
  currency: string;
  onAdd: (product: Product, weight: WeightVariant, roast: RoastOption, qty?: number) => void;
}

/**
 * Compact 1-tap upsell strip inside CartDrawer when shopper is below the free-shipping threshold.
 * Suggests popular complementary items not already in the cart to lift AOV cleanly.
 */
export default function CartFreeShippingUpsellStrip({
  cart,
  products,
  categories,
  remainingForFree,
  currency,
  onAdd,
}: CartFreeShippingUpsellStripProps) {
  const [addedId, setAddedId] = useState<string | null>(null);

  const suggestions = useMemo(() => {
    if (remainingForFree <= 0 || !Array.isArray(products) || products.length === 0) return [];
    const inCartProductIds = new Set(cart.map((item) => item.productId));
    const online = sortProductsForStorefront(
      products.filter((p) => p.showOnline !== false && !inCartProductIds.has(p.id)),
      categories
    );

    const candidates = online
      .map((product) => {
        const weights = getResolvedProductWeights(product);
        if (!weights.length) return null;
        const unitMode = isUnitProduct(product);
        const chosenWeight = unitMode
          ? weights[0]
          : weights.find((w) => (w.grams || w.weightGrams) === 250) || weights[0];
        if (!chosenWeight || !(chosenWeight.price > 0)) return null;
        // Prefer affordable impulse items (35–220 EGP) that nicely bridge the gap to free shipping
        const gapScore =
          chosenWeight.price >= 35 && chosenWeight.price <= Math.max(remainingForFree + 70, 190)
            ? Math.abs(chosenWeight.price - Math.min(remainingForFree, 140))
            : 500 + chosenWeight.price;
        return { product, weight: chosenWeight, gapScore };
      })
      .filter((x): x is { product: Product; weight: WeightVariant; gapScore: number } => Boolean(x));

    // Pick diverse categories first (at most 1 per category) so choices feel curated
    const picked: Array<{ product: Product; weight: WeightVariant }> = [];
    const usedCats = new Set<string>();
    const byBestFit = [...candidates].sort((a, b) => a.gapScore - b.gapScore);

    for (const c of byBestFit) {
      if (picked.length >= 4) break;
      if (!usedCats.has(c.product.categoryId)) {
        usedCats.add(c.product.categoryId);
        picked.push({ product: c.product, weight: c.weight });
      }
    }
    for (const c of byBestFit) {
      if (picked.length >= 4) break;
      if (!picked.some((p) => p.product.id === c.product.id)) {
        picked.push({ product: c.product, weight: c.weight });
      }
    }

    return picked;
  }, [cart, products, categories, remainingForFree]);

  if (remainingForFree <= 0 || suggestions.length === 0) return null;

  return (
    <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-card p-3 space-y-2.5 shadow-subtle">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-cairo font-extrabold text-[#231710] flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
          <span>كمّل طلبك للشحن المجاني</span>
        </span>
        <span className="font-cairo font-bold text-[11px] text-[#9A6836] tabular-nums shrink-0">
          باقي {remainingForFree} {currency}
        </span>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {suggestions.map(({ product, weight }) => {
          const isJustAdded = addedId === product.id;
          const roast: RoastOption = product.roastOptions?.[0] || '';
          const weightText = isUnitProduct(product)
            ? weight.label || product.unitLabel || 'قطعة'
            : getShortWeightLabel(weight);
          return (
            <div
              key={product.id}
              className="w-[156px] shrink-0 bg-[#FAF6F0] border border-[#E6DDD0] rounded-xl p-2 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={getSafeImageUrl(product.image)}
                  alt={product.name}
                  width={40}
                  height={40}
                  loading="lazy"
                  decoding="async"
                  className="w-10 h-10 rounded-lg object-cover border border-[#E6DDD0] bg-[#F3ECE1] shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-cairo text-[11.5px] font-extrabold text-[#231710] line-clamp-2 leading-tight">
                    {product.name}
                  </div>
                  <div className="text-[10px] font-bold text-[#7A6859] truncate mt-0.5">
                    {weightText}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#EFE7DB]">
                <span className="font-cairo text-xs font-black text-[#231710] tabular-nums">
                  {weight.price} {currency}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onAdd(product, weight, roast, 1);
                    setAddedId(product.id);
                    window.setTimeout(() => setAddedId(null), 1100);
                  }}
                  className={`min-h-[28px] px-2.5 py-1 rounded-lg font-cairo text-[11px] font-black inline-flex items-center gap-1 transition cursor-pointer ${
                    isJustAdded
                      ? 'bg-[#2F5D46] text-white'
                      : 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
                  }`}
                >
                  {isJustAdded ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>تم</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3" />
                      <span>أضف</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
