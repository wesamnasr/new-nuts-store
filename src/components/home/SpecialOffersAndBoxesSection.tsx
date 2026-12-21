'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ShoppingBag,
  Gift,
  ArrowLeft,
  Check,
  Percent,
  Ticket,
  Copy,
} from 'lucide-react';
import { FlashPromotion, PartitionedBoxSize, Product, Coupon } from '@/types/store';
import { buildDefaultPartitionedBoxSlots } from '@/lib/pricing';
import { getResolvedPartitionedBoxPresets } from '@/lib/dynamic-storefront';
import {
  getCurrencySymbol,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getSafeImageUrl,
  stripUiEmojis,
} from '@/lib/defaults';
import { useStore } from '@/context/StoreContext';
import ProductCard from '@/components/ProductCard';
import { DiscountBadge, SectionHeader } from '@/components/ui/StorePrimitives';

interface SpecialOffersAndBoxesSectionProps {
  promotions: FlashPromotion[];
  products: Product[];
  previewFallbackCoupons?: Coupon[];
}

const BOX_SIZES: ReadonlyArray<PartitionedBoxSize> = [
  'roqan_4',
  'family_6',
  'vip_6',
];

const BOX_VISUAL_IMAGES: Record<PartitionedBoxSize, string> = {
  roqan_4: '/images/products/energy-mix.webp',
  family_6: '/images/products/royal-mix.webp',
  vip_6: '/images/products/gift-box.webp',
};

export default function SpecialOffersAndBoxesSection({
  promotions,
  products,
  previewFallbackCoupons,
}: SpecialOffersAndBoxesSectionProps) {
  const { storeData, addPartitionedBoxToCart, addFlashPromoToCart, showToast } = useStore();
  const [addedBoxId, setAddedBoxId] = useState<string | null>(null);
  const [copiedCouponCode, setCopiedCouponCode] = useState<string | null>(null);
  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const pageContent = getResolvedPageContent(settings);
  const currency = getCurrencySymbol(settings);
  const boxPresets = useMemo(
    () => getResolvedPartitionedBoxPresets(settings),
    [settings]
  );

  const onlineProducts = useMemo(
    () => products.filter((p) => p.showOnline !== false),
    [products]
  );

  const activeCoupons = useMemo(() => {
    const live = (storeData?.coupons || []).filter((c) => c.active !== false);
    if (live.length > 0) return live.slice(0, 4);
    return (previewFallbackCoupons || []).filter((c) => c.active !== false).slice(0, 4);
  }, [storeData?.coupons, previewFallbackCoupons]);

  const handleCopyCoupon = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // ignore clipboard restrictions
    }
    setCopiedCouponCode(code);
    showToast(`تم نسخ كود الخصم ${code}`, 'يمكنك لصقه عند إتمام الطلب');
    setTimeout(() => setCopiedCouponCode(null), 1800);
  };

  const discountedProducts = useMemo(() => {
    return onlineProducts
      .filter((p) =>
        p.weights?.some(
          (w) => Boolean(w.originalPrice && w.originalPrice > w.price)
        )
      )
      .slice(0, 4);
  }, [onlineProducts]);

  const handleQuickAddBox = (size: PartitionedBoxSize) => {
    const preset = boxPresets[size];
    const slots = buildDefaultPartitionedBoxSlots(
      size,
      onlineProducts.length > 0 ? onlineProducts : products
    );
    addPartitionedBoxToCart(size, slots, preset.basePrice, 1);
    setAddedBoxId(size);
    setTimeout(() => setAddedBoxId(null), 1500);
  };

  return (
    <div id="special-offers" className="space-y-6 sm:space-y-16 scroll-mt-24">
      {/* 1. Discounted Signature Products Grid */}
      {discountedProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-8">
          <div className="text-center space-y-1.5 sm:space-y-2.5">
            <div className="inline-flex items-center gap-1 bg-[#FDF2F0] text-[#A8382B] border border-[#F2D6D0] px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full text-xs font-cairo font-extrabold">
              <Percent className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>تخفيضات حصرية</span>
            </div>
            <SectionHeader title="العروض والخصومات" />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-5">
            {discountedProducts.map((prod, idx) => (
              <ProductCard key={prod.id} product={prod} priority={idx < 4} />
            ))}
          </div>
        </section>
      )}

      {/* 2. Active Bundle Offers */}
      {promotions.length > 0 && pageContent.showFlashDealsSection !== false && (
        <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-8">
          <SectionHeader
            title={pageContent.flashDealsTitle || 'باقات التوفير العائلية'}
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-5">
            {promotions.map((promo) => {
              const cleanBadge = stripUiEmojis(
                promo.badge || promo.badgeText || 'باقة توفير'
              );
              const cleanTitle = stripUiEmojis(promo.title);
              const cleanSummary = stripUiEmojis(
                promo.bundleItemsSummary || promo.subtitle || ''
              );
              const promoImg = getSafeImageUrl(promo.image);
              const orig = promo.originalRetailPrice || promo.originalPrice;
              const pct =
                orig && orig > promo.promoPrice
                  ? Math.round(((orig - promo.promoPrice) / orig) * 100)
                  : null;

              return (
                <div
                  key={promo.id}
                  className="group bg-[#FFFDF9] rounded-xl sm:rounded-card overflow-hidden border border-[#E6DDD0] hover:border-[#C88A4B] flex flex-col justify-between shadow-card hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-300"
                >
                  {/* Visual Bundle Header Image + Floating Offer Badges */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F3ECE1]">
                    <img
                      src={promoImg}
                      alt={cleanTitle}
                      width={520}
                      height={325}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = '1';
                          img.src = '/images/products/royal-mix.webp';
                        }
                      }}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#1A110B]/55 to-transparent pointer-events-none" />
                    <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2 pointer-events-none">
                      <span className="bg-[#231710]/85 backdrop-blur-md text-[#F4D393] border border-[#D4AF37]/40 text-[11px] sm:text-xs font-cairo font-extrabold px-2.5 sm:px-3 py-1 rounded-full shadow-sm">
                        {cleanBadge || 'عرض خاص'}
                      </span>
                      {pct ? (
                        <DiscountBadge percent={pct} />
                      ) : promo.isVipOnly ? (
                        <span className="bg-[#FBF3E4] text-[#8C5828] border border-[#EBD8B8] text-xs font-cairo font-extrabold px-2.5 sm:px-3 py-1 rounded-full shadow-sm">
                          لأعضاء VIP
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="p-3.5 sm:p-5 flex-1 flex flex-col justify-between gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <h3 className="font-cairo text-sm sm:text-lg font-extrabold text-[#231710] leading-snug">
                        {cleanTitle}
                      </h3>
                      {cleanSummary && (
                        <p className="text-xs text-[#5C493C] leading-relaxed line-clamp-2">
                          {cleanSummary}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2.5 sm:pt-3.5 border-t border-[#EFE7DB]">
                      <div className="tabular-nums">
                        {orig && (
                          <span className="text-xs text-[#7A6859] line-through block">
                            {orig} {currency}
                          </span>
                        )}
                        <span className="font-cairo text-lg sm:text-xl font-black text-[#231710]">
                          {promo.promoPrice}{' '}
                          <span className="text-xs font-bold text-[#9A6836]">
                            {currency}
                          </span>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          addFlashPromoToCart(
                            promo.id,
                            cleanTitle,
                            promo.promoPrice,
                            promoImg
                          )
                        }
                        className="min-h-[38px] sm:min-h-[46px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-xs sm:text-sm px-3.5 sm:px-4 py-1.5 sm:py-2.5 rounded-control flex items-center gap-1.5 transition-all duration-200 active:scale-[0.98] cursor-pointer shadow-subtle"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span>أضف للسلة</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Partitioned Gift Boxes Section */}
      {featureFlags.enableCustomBoxes &&
        pageContent.showMixedBoxesSection !== false && (
        <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-cairo text-lg sm:text-[28px] font-black text-[#231710]">
              {featureFlags.boxesModuleLabel || 'بوكسات الضيافة المقسمة'}
            </h2>
            <Link
              href="/build-box"
              className="min-h-[34px] sm:min-h-[44px] inline-flex items-center gap-1 sm:gap-1.5 text-xs sm:text-sm font-cairo font-extrabold text-[#9A6836] hover:text-[#231710] transition-colors shrink-0"
            >
              <Gift className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>تخصيص بوكس</span>
              <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-5">
            {BOX_SIZES.map((size) => {
              const preset = boxPresets[size];
              const isJustAdded = addedBoxId === size;
              const boxImg = BOX_VISUAL_IMAGES[size] || '/images/products/gift-box.webp';
              const cleanSubtitle = stripUiEmojis(preset.subtitle || '');

              return (
                <div
                  key={size}
                  className="group rounded-xl sm:rounded-card bg-[#FFFDF9] border border-[#E6DDD0] overflow-hidden flex flex-col justify-between shadow-card hover:shadow-card-hover hover:border-[#C88A4B] hover:-translate-y-0.5 transition-all duration-300"
                >
                  {/* Visual Gift Box Header Photo */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F3ECE1]">
                    <img
                      src={boxImg}
                      alt={preset.title}
                      width={520}
                      height={325}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = '1';
                          img.src = '/images/products/gift-box.webp';
                        }
                      }}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#1A110B]/55 to-transparent pointer-events-none" />
                    <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs font-cairo font-extrabold tabular-nums pointer-events-none">
                      <span className="bg-[#231710]/85 backdrop-blur-md text-[#F4D393] px-2.5 sm:px-3 py-1 rounded-full border border-[#D4AF37]/40 shadow-sm">
                        {preset.slotsCount} أقسام منفصلة
                      </span>
                      <span className="bg-[#FFFDF9]/95 text-[#231710] px-2.5 py-1 rounded-full border border-[#E6DDD0] shadow-sm">
                        {preset.approximateTotalGrams} جم
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 sm:p-5 flex-1 flex flex-col justify-between gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <h3 className="font-cairo text-base sm:text-xl font-extrabold text-[#231710]">
                        {preset.title}
                      </h3>
                      {cleanSubtitle && (
                        <p className="text-xs text-[#5C493C] leading-relaxed line-clamp-2">
                          {cleanSubtitle}
                        </p>
                      )}
                    </div>

                    <div className="pt-2.5 sm:pt-3.5 border-t border-[#EFE7DB] flex items-center justify-between gap-2 sm:gap-3">
                      <div className="tabular-nums">
                        <span className="font-cairo text-lg sm:text-2xl font-black text-[#231710]">
                          {preset.basePrice}
                        </span>
                        <span className="text-xs text-[#9A6836] font-bold mr-1">
                          {currency}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 sm:gap-2">
                        <Link
                          href={`/build-box?size=${size}`}
                          className="min-h-[38px] sm:min-h-[46px] inline-flex items-center justify-center px-3 sm:px-4 py-1.5 sm:py-2 rounded-control text-xs sm:text-sm font-cairo font-bold border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] transition-colors"
                        >
                          تخصيص
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleQuickAddBox(size)}
                          className={`min-h-[38px] sm:min-h-[46px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-control text-xs sm:text-sm font-cairo font-black transition-all duration-200 active:scale-[0.98] cursor-pointer flex items-center gap-1.5 shadow-subtle ${
                            isJustAdded
                              ? 'bg-[#2F5D46] text-white'
                              : 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
                          }`}
                        >
                          {isJustAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                              <span>تمت الإضافة</span>
                            </>
                          ) : (
                            <span>أضف للسلة</span>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {/* 4. Active Coupons Section */}
      {pageContent.showCouponsSection !== false && activeCoupons.length > 0 && (
        <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 space-y-3 sm:space-y-6">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 bg-[#F3ECE1] text-[#9A6836] border border-[#E6DDD0] px-2.5 py-1 rounded-full text-xs font-cairo font-extrabold">
                <Ticket className="w-3.5 h-3.5" />
                <span>{stripUiEmojis(pageContent.couponsBannerBadge) || 'كوبونات الخصم'}</span>
              </span>
              <h2 className="font-cairo text-lg sm:text-2xl font-black text-[#231710]">
                {stripUiEmojis(pageContent.couponsBannerTitle) || 'كوبونات الخصم المتاحة'}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
            {activeCoupons.map((coupon) => {
              const isCopied = copiedCouponCode === coupon.code;
              const discountText =
                coupon.discountType === 'percentage'
                  ? `خصم ${coupon.value}%`
                  : `خصم ${coupon.value} ${currency}`;
              return (
                <div
                  key={coupon.id}
                  className="bg-[#FFFDF9] rounded-xl sm:rounded-card p-3.5 sm:p-5 border border-dashed border-[#C88A4B] flex items-center justify-between gap-3 shadow-subtle"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        dir="ltr"
                        className="font-mono text-xs sm:text-sm font-black bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] px-2.5 py-0.5 rounded-lg"
                      >
                        {coupon.code}
                      </span>
                      <span className="text-xs font-cairo font-extrabold text-[#2F5D46]">
                        {discountText}
                      </span>
                    </div>
                    {coupon.description && (
                      <p className="text-[11px] sm:text-xs text-[#5C493C] truncate">
                        {stripUiEmojis(coupon.description)}
                      </p>
                    )}
                    {coupon.minOrderAmount > 0 && (
                      <div className="text-[10px] text-[#9A6836] font-bold tabular-nums">
                        الحد الأدنى للطلب: {coupon.minOrderAmount} {currency}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCoupon(coupon.code)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-control text-xs font-cairo font-black flex items-center gap-1.5 shrink-0 transition cursor-pointer ${
                      isCopied
                        ? 'bg-[#2F5D46] text-white'
                        : 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
                    }`}
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{isCopied ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
