'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShoppingBag, Check, ArrowLeft, Plus, Minus } from 'lucide-react';
import { Product, RoastOption, WeightVariant } from '@/types/store';
import { useStore } from '@/context/StoreContext';
import { getCurrencySymbol, getSafeImageUrl } from '@/lib/defaults';
import {
  getResolvedProductWeights,
  getShortWeightLabel,
  isUnitProduct,
} from '@/lib/pricing';
import { DiscountBadge } from '@/components/ui/StorePrimitives';

interface ProductCardProps {
  product: Product;
  priority?: boolean;
}

function formatCompactWeightLabel(
  w: WeightVariant,
  unitMode: boolean,
  unitLabel?: string
): string {
  if (unitMode) {
    return w.label || unitLabel || 'قطعة';
  }
  const g = w.weightGrams || w.grams || 0;
  if (g === 125) return 'ثمن 125ج';
  if (g === 250) return 'ربع 250ج';
  if (g === 500) return 'نصف 500ج';
  if (g === 1000) return 'كيلو 1كج';
  return getShortWeightLabel(w);
}

export default function ProductCard({ product, priority = false }: ProductCardProps) {
  const { addToCart, cart, updateQuantity, storeData } = useStore();
  const currency = getCurrencySymbol(storeData?.settings);
  const unitMode = isUnitProduct(product);
  const canBuyNow = Boolean(product.inStock) || storeData?.settings?.allowOutOfStockSale === true;

  const resolvedWeights: WeightVariant[] = React.useMemo(
    () => getResolvedProductWeights(product),
    [product]
  );

  const defaultWeight = unitMode
    ? resolvedWeights[0]
    : resolvedWeights.find((w) => (w.grams || w.weightGrams) === 250) ||
      resolvedWeights[1] ||
      resolvedWeights[0];

  const [selectedWeight, setSelectedWeight] =
    useState<WeightVariant>(defaultWeight);
  const defaultRoast: RoastOption = product.roastOptions?.[0] || '';
  const [justAdded, setJustAdded] = useState(false);
  const [imgSrc, setImgSrc] = useState(() => getSafeImageUrl(product.image));

  const existingCartItem = React.useMemo(
    () =>
      cart.find(
        (item) =>
          !item.isCustomMix &&
          !item.isPartitionedBox &&
          !item.isCoffeeBlend &&
          item.productId === product.id &&
          item.weightId === selectedWeight?.id &&
          (item.roastOption || '') === (defaultRoast || '')
      ),
    [cart, product.id, selectedWeight?.id, defaultRoast]
  );

  React.useEffect(() => {
    setImgSrc(getSafeImageUrl(product.image));
  }, [product.image]);

  const handleAdd = () => {
    if (!canBuyNow) return;
    addToCart(product, selectedWeight, defaultRoast, 1);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1300);
  };

  const discountPercent =
    selectedWeight?.originalPrice &&
    selectedWeight.originalPrice > selectedWeight.price
      ? Math.round(
          ((selectedWeight.originalPrice - selectedWeight.price) /
            selectedWeight.originalPrice) *
            100
        )
      : null;

  const baseProductHref = `/product/${product.slug || product.id}`;
  const isCustomWeightSelected =
    Boolean(selectedWeight?.id) && selectedWeight?.id !== defaultWeight?.id;
  const productDetailHref = isCustomWeightSelected
    ? `${baseProductHref}?weight=${encodeURIComponent(selectedWeight.id)}`
    : baseProductHref;

  const secondaryGalleryImage =
    product.gallery && product.gallery.length > 0 && product.gallery[0]?.trim()
      ? getSafeImageUrl(product.gallery[0])
      : null;

  const weightGrams = selectedWeight?.weightGrams || selectedWeight?.grams || 0;
  const pricePer100g =
    !unitMode && selectedWeight && weightGrams > 0
      ? Math.round((selectedWeight.price / weightGrams) * 100)
      : null;

  return (
    <article
      className={`theme-product-card group bg-[#FFFDF9] rounded-card border border-[#E6DDD0] flex flex-col overflow-hidden ${
        !canBuyNow ? 'opacity-75' : ''
      }`}
    >
      {/* Unified 1:1 Editorial Product Frame across Mobile & Desktop */}
      <div className="relative aspect-square w-full overflow-hidden bg-[#F3ECE1]">
        <Link
          href={productDetailHref}
          className="block w-full h-full overflow-hidden relative"
        >
          <img
            src={imgSrc}
            alt={product.name}
            width={400}
            height={400}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            onError={() => {
              if (imgSrc !== '/images/products/royal-mix.webp') {
                setImgSrc('/images/products/royal-mix.webp');
              }
            }}
            className={`w-full h-full object-cover transition-all duration-500 ease-out cursor-pointer ${
              secondaryGalleryImage
                ? 'sm:group-hover:opacity-0 group-hover:scale-105'
                : 'group-hover:scale-105'
            }`}
          />
          {secondaryGalleryImage && secondaryGalleryImage !== imgSrc && (
            <img
              src={secondaryGalleryImage}
              alt={`${product.name} - صورة إضافية`}
              loading="lazy"
              decoding="async"
              className="hidden sm:block absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500 ease-out pointer-events-none"
            />
          )}
        </Link>

        {/* RTL-Safe Discount & Stock Badges */}
        <div className="absolute top-2.5 right-2.5 z-10 flex flex-col items-end gap-1.5 pointer-events-none">
          {discountPercent && <DiscountBadge percent={discountPercent} />}
          {!canBuyNow && (
            <span className="bg-[#231710]/90 text-[#FAF6F0] font-cairo text-[11px] font-extrabold px-2.5 py-1 rounded-full shadow-sm">
              نفد المخزون
            </span>
          )}
        </div>
      </div>

      {/* Balanced Card Body */}
      <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
        <h3 className="font-cairo text-[13.5px] sm:text-[15.5px] font-extrabold text-[#231710] hover:text-[#9A6836] text-center line-clamp-2 leading-[1.38] transition-colors duration-200 min-h-[2.76em] flex items-center justify-center">
          <Link href={productDetailHref}>{product.name}</Link>
        </h3>

        <div className="space-y-3">
          {/* Zero-Clip 2x2 Grid Weight Selector (44px mobile touch targets, zero horizontal cut-off) */}
          {resolvedWeights.length <= 1 ? (
            <div className="bg-[#F3ECE1]/80 min-h-[44px] sm:min-h-[40px] px-2.5 py-1.5 rounded-control border border-[#E6DDD0] flex items-center justify-center gap-1.5 text-xs">
              <span className="text-[#5C493C] font-medium shrink-0">
                {unitMode ? 'العبوة:' : 'الوزن:'}
              </span>
              <span className="font-cairo font-extrabold text-[#231710] truncate">
                {selectedWeight
                  ? formatCompactWeightLabel(selectedWeight, unitMode, product.unitLabel)
                  : product.unitLabel || 'قطعة'}
              </span>
            </div>
          ) : (
            <div
              role="group"
              aria-label={`اختر الوزن لـ ${product.name}`}
              className="grid grid-cols-2 gap-1.5 bg-[#F3ECE1]/75 p-1.5 rounded-control border border-[#E6DDD0]"
            >
              {resolvedWeights.map((w) => {
                const isSelected = selectedWeight?.id === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setSelectedWeight(w)}
                    className={`min-h-[44px] sm:min-h-[40px] px-1.5 py-1 rounded-lg font-cairo text-[11px] sm:text-xs transition-all duration-200 flex items-center justify-center text-center leading-tight cursor-pointer tabular-nums overflow-hidden ${
                      isSelected
                        ? 'bg-[#231710] text-[#FAF6F0] font-extrabold shadow-subtle'
                        : 'bg-[#FFFDF9] text-[#5C493C] hover:text-[#231710] hover:border-[#C88A4B] border border-[#E6DDD0]/80 font-bold'
                    }`}
                  >
                    <span className="truncate">
                      {formatCompactWeightLabel(w, unitMode, product.unitLabel)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Crisp Price Row + 100g Transparency (UX Constitution §4.1) */}
          <div className="text-center space-y-0.5 tabular-nums">
            <div className="flex items-baseline justify-center gap-1.5">
              {selectedWeight?.originalPrice &&
                selectedWeight.originalPrice > selectedWeight.price && (
                  <span className="text-xs text-[#7A6859] line-through font-medium">
                    {selectedWeight.originalPrice} {currency}
                  </span>
                )}
              <span className="font-cairo text-lg sm:text-xl font-black text-[#231710] leading-none">
                {selectedWeight?.price}
              </span>
              <span className="font-cairo text-xs font-extrabold text-[#9A6836]">
                {currency}
              </span>
            </div>
            {pricePer100g !== null && (
              <div className="text-[11.5px] sm:text-xs font-medium text-[#5C493C]">
                ({pricePer100g} {currency} لكل 100 جم)
              </div>
            )}
          </div>

          {/* Primary Royal Gold Add-to-Cart CTA or Live In-Cart Stepper (+ 1 -) + Mobile-Visible Details Link */}
          <div className="flex items-center gap-1.5">
            {existingCartItem && canBuyNow ? (
              <div className="flex-1 min-h-[46px] rounded-control bg-[#231710] text-[#FAF6F0] flex items-center justify-between px-1 shadow-subtle">
                <button
                  type="button"
                  onClick={() =>
                    updateQuantity(
                      existingCartItem.cartItemId,
                      existingCartItem.quantity + 1
                    )
                  }
                  aria-label={`زيادة كمية ${product.name}`}
                  className="min-h-[40px] min-w-[38px] flex items-center justify-center rounded-lg bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <span className="font-cairo font-black text-xs sm:text-sm tabular-nums px-1.5">
                  {existingCartItem.quantity} بالسلة
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateQuantity(
                      existingCartItem.cartItemId,
                      existingCartItem.quantity - 1
                    )
                  }
                  aria-label={`تقليل كمية ${product.name}`}
                  className="min-h-[40px] min-w-[38px] flex items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 text-[#FAF6F0] transition cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!canBuyNow}
                onClick={handleAdd}
                className={`flex-1 min-h-[46px] px-2.5 sm:px-3.5 py-2 rounded-control font-cairo font-black text-xs sm:text-[13px] flex items-center justify-center gap-1.5 transition-all duration-200 active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                  !canBuyNow
                    ? 'bg-[#F3ECE1] text-[#7A6859] border border-[#E6DDD0] cursor-not-allowed'
                    : justAdded
                      ? 'bg-[#2F5D46] text-white shadow-subtle'
                      : 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] shadow-subtle'
                }`}
              >
                {!canBuyNow ? (
                  <span>نفد المخزون</span>
                ) : justAdded ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>تمت الإضافة</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                    <span>أضف للسلة</span>
                  </>
                )}
              </button>
            )}

            <Link
              href={productDetailHref}
              title="التفاصيل ودرجة التحميص"
              aria-label={`التفاصيل والطلب السريع لـ ${product.name}`}
              className="flex min-h-[46px] min-w-[42px] sm:min-w-[44px] px-2 rounded-control bg-[#FFFDF9] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] hover:border-[#C88A4B] items-center justify-center transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
