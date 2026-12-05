'use client';

import React, { useMemo, useState } from 'react';
import { Coffee, ShoppingBag, Check } from 'lucide-react';
import type {
  CoffeeGrindType,
  CoffeeRoastLevel,
  Product,
  WeightGrams,
  WeightVariant,
} from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import {
  getProductPriceForWeight,
  getResolvedProductWeights,
} from '@/lib/pricing';
import { isPosCoffeeBlendProduct } from '@/lib/pos-coffee-catalog';

interface HafsaReadyCoffeeBlendsStripProps {
  products: Product[];
  weightGrams: WeightGrams;
  roastLevel: CoffeeRoastLevel;
  grindType: CoffeeGrindType;
  currency?: string;
  onAddReadyBlend: (
    product: Product,
    weight: WeightVariant,
    roastNote: string
  ) => void;
}

export default function HafsaReadyCoffeeBlendsStrip({
  products,
  weightGrams,
  roastLevel,
  grindType,
  currency = 'ج.م',
  onAddReadyBlend,
}: HafsaReadyCoffeeBlendsStripProps) {
  const [addedId, setAddedId] = useState<string | null>(null);

  const readyBlends = useMemo(
    () =>
      (products || [])
        .filter((p) => isPosCoffeeBlendProduct(p) && p.showOnline !== false)
        .sort((a, b) => (a.pluCode ?? 9999) - (b.pluCode ?? 9999)),
    [products]
  );

  if (readyBlends.length === 0) return null;

  const handleQuickAdd = (product: Product) => {
    const weights = getResolvedProductWeights(product);
    const matched =
      weights.find((w) => (w.weightGrams || w.grams) === weightGrams) || {
        id: `w-${weightGrams}`,
        label:
          weightGrams === 125
            ? 'ثمن كيلو (125 جم)'
            : weightGrams === 250
              ? 'ربع كيلو (250 جم)'
              : weightGrams === 500
                ? 'نصف كيلو (500 جم)'
                : 'كيلو كامل (1000 جم)',
        grams: weightGrams,
        weightGrams,
        price: getProductPriceForWeight(product, weightGrams),
      };
    onAddReadyBlend(product, matched, `${roastLevel} • ${grindType}`);
    setAddedId(product.id);
    setTimeout(() => setAddedId((prev) => (prev === product.id ? null : prev)), 1200);
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E8E0D5] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#231710] text-[#D4AF37] flex items-center justify-center shrink-0">
              <Coffee className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-cairo text-sm sm:text-base font-bold text-[#231710]">
                توليفات محمصة حفصة الرسمية الجاهزة (نفس أسعار ومخزون الفرع)
              </h2>
              <p className="text-[11px] font-medium text-[#6B5B4E]">
                اختر أي توليفة جاهزة بالوزن المحدد ({weightGrams} جم • {roastLevel} • {grindType}) أو صمّم خلطتك الخاصة بالأسفل
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#FAF6F0] border border-[#E8E0D5] text-[#6B5B4E] tabular-nums">
            {readyBlends.length} توليفات طازجة
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {readyBlends.map((prod) => {
            const unitPrice = getProductPriceForWeight(prod, weightGrams);
            const kiloPrice =
              prod.pricePerKg ||
              prod.weights?.find((w) => (w.weightGrams || w.grams) === 1000)?.price ||
              unitPrice;
            const isAdded = addedId === prod.id;

            return (
              <div
                key={prod.id}
                className="bg-[#FAF6F0] rounded-xl border border-[#E8E0D5] hover:border-[#C5B8A8] p-3 flex flex-col justify-between gap-2.5 transition"
              >
                <div className="flex items-start gap-2.5">
                  <img
                    src={getSafeImageUrl(prod.image)}
                    alt={prod.name}
                    className="w-11 h-11 rounded-lg object-cover shrink-0 border border-[#E8E0D5] bg-white"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-cairo font-bold text-xs text-[#231710] leading-snug line-clamp-2">
                      {prod.name}
                    </h3>
                    <div className="text-[11px] font-bold text-[#9A6836] tabular-nums mt-0.5">
                      {kiloPrice} {currency} / كجم
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E8E0D5]/80">
                  <span className="font-cairo font-extrabold text-sm text-[#231710] tabular-nums">
                    {unitPrice} {currency}
                    <span className="text-[10px] font-medium text-[#6B5B4E] mr-1">
                      / {weightGrams} جم
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleQuickAdd(prod)}
                    className={`min-h-[34px] px-3 py-1.5 rounded-lg font-cairo font-bold text-[11px] inline-flex items-center gap-1 transition cursor-pointer ${
                      isAdded
                        ? 'bg-[#3B6E4C] text-white'
                        : 'bg-[#D4AF37] hover:bg-[#C39D2A] text-[#231710]'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>تمت الإضافة</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>أضف للسلة</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
