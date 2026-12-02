'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ShoppingBag,
  Gift,
  ArrowLeft,
  Check,
  Percent,
} from 'lucide-react';
import { FlashPromotion, PartitionedBoxSize, Product } from '@/types/store';
import {
  PARTITIONED_BOX_PRESETS,
  buildDefaultPartitionedBoxSlots,
} from '@/lib/pricing';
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
}

const BOX_CARDS: ReadonlyArray<{
  size: PartitionedBoxSize;
  subtitle: string;
}> = [
  {
    size: 'roqan_4',
    subtitle: 'تشكيلة متوازنة لسهرات الأصدقاء والعائلة الصغيرة',
  },
  {
    size: 'family_6',
    subtitle: 'تنوع أكبر بـ ٦ أصناف مختارة بعناية للضيافة والعائلة',
  },
  {
    size: 'vip_6',
    subtitle: 'تشكيلة المكسرات الفاخرة والضيافة الخاصة بوزن أوفر',
  },
];

export default function SpecialOffersAndBoxesSection({
  promotions,
  products,
}: SpecialOffersAndBoxesSectionProps) {
  const { storeData, addPartitionedBoxToCart, addFlashPromoToCart } = useStore();
  const [addedBoxId, setAddedBoxId] = useState<string | null>(null);
  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const pageContent = getResolvedPageContent(settings);
  const currency = getCurrencySymbol(settings);

  const onlineProducts = useMemo(
    () => products.filter((p) => p.showOnline !== false),
    [products]
  );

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
    const preset = PARTITIONED_BOX_PRESETS[size];
    const slots = buildDefaultPartitionedBoxSlots(
      size,
      onlineProducts.length > 0 ? onlineProducts : products
    );
    addPartitionedBoxToCart(size, slots, preset.basePrice, 1);
    setAddedBoxId(size);
    setTimeout(() => setAddedBoxId(null), 1500);
  };

  return (
    <div id="special-offers" className="space-y-10 sm:space-y-16 scroll-mt-24">
      {/* 1. Discounted Signature Products Grid */}
      {discountedProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-5 sm:space-y-8">
          <div className="text-center space-y-2.5">
            <div className="inline-flex items-center gap-1.5 bg-[#FDF2F0] text-[#A8382B] border border-[#F2D6D0] px-3.5 py-1 rounded-full text-xs font-cairo font-extrabold">
              <Percent className="w-3.5 h-3.5" />
              <span>تخفيضات حصرية</span>
            </div>
            <SectionHeader
              title="العروض والخصومات"
              subtitle="أقوى العروض اليومية على المكسرات المختارة"
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5">
            {discountedProducts.map((prod, idx) => (
              <ProductCard key={prod.id} product={prod} priority={idx < 4} />
            ))}
          </div>
        </section>
      )}

      {/* 2. Active Bundle Offers */}
      {promotions.length > 0 && pageContent.showFlashDealsSection !== false && (
        <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-5 sm:space-y-8">
          <SectionHeader
            title={pageContent.flashDealsTitle || 'باقات التوفير العائلية'}
            subtitle={
              pageContent.flashDealsSubtitle ||
              'باقات مجمّعة بأسعار مخفضة جاهزة للطلب الفوري'
            }
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {promotions.map((promo) => {
              const cleanBadge = stripUiEmojis(
                promo.badge || promo.badgeText || 'باقة توفير'
              );
              const cleanTitle = stripUiEmojis(promo.title);
              const orig = promo.originalRetailPrice || promo.originalPrice;
              const pct =
                orig && orig > promo.promoPrice
                  ? Math.round(((orig - promo.promoPrice) / orig) * 100)
                  : null;

              return (
                <div
                  key={promo.id}
                  className="bg-[#FFFDF9] rounded-card p-5 sm:p-6 border border-[#E6DDD0] hover:border-[#C88A4B] flex flex-col justify-between gap-5 shadow-card hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-300"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="bg-[#F3ECE1] text-[#9A6836] border border-[#E6DDD0] text-xs font-cairo font-extrabold px-3 py-1 rounded-full">
                        {cleanBadge || 'عرض خاص'}
                      </span>
                      {pct ? (
                        <DiscountBadge percent={pct} />
                      ) : promo.isVipOnly ? (
                        <span className="bg-[#FBF3E4] text-[#8C5828] border border-[#EBD8B8] text-xs font-cairo font-extrabold px-3 py-1 rounded-full">
                          لأعضاء VIP
                        </span>
                      ) : null}
                    </div>
                    <h3 className="font-cairo text-base sm:text-lg font-extrabold text-[#231710]">
                      {cleanTitle}
                    </h3>
                    {promo.subtitle && (
                      <p className="text-sm text-[#5C493C] line-clamp-2 leading-relaxed">
                        {stripUiEmojis(promo.subtitle)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-[#EFE7DB]">
                    <div className="tabular-nums">
                      {orig && (
                        <span className="text-xs text-[#7A6859] line-through block">
                          {orig} {currency}
                        </span>
                      )}
                      <span className="font-cairo text-xl font-black text-[#231710]">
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
                          getSafeImageUrl(promo.image)
                        )
                      }
                      className="min-h-[46px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-xs sm:text-sm px-4 py-2.5 rounded-control flex items-center gap-1.5 transition-all duration-200 active:scale-[0.98] cursor-pointer shadow-subtle"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>أضف للسلة</span>
                    </button>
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
        <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-5 sm:space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="font-cairo text-[22px] sm:text-[28px] font-black text-[#231710]">
                {featureFlags.boxesModuleLabel || 'بوكسات الضيافة المقسمة'}
              </h2>
              <p className="text-sm text-[#5C493C] mt-1">
                اطلب البوكس الجاهز مباشرة أو خصّص أصناف كل قسم حسب ذوقك
              </p>
            </div>
            <Link
              href="/build-box"
              className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-cairo font-extrabold text-[#9A6836] hover:text-[#231710] self-start sm:self-auto transition-colors"
            >
              <Gift className="w-4 h-4" />
              <span>تخصيص بوكس حسب الطلب</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {BOX_CARDS.map((card) => {
              const preset = PARTITIONED_BOX_PRESETS[card.size];
              const isJustAdded = addedBoxId === card.size;

              return (
                <div
                  key={card.size}
                  className="rounded-card bg-[#FFFDF9] border border-[#E6DDD0] p-6 flex flex-col justify-between gap-6 shadow-card hover:shadow-card-hover hover:border-[#C88A4B] hover:-translate-y-0.5 transition-all duration-300"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#9A6836] font-bold tabular-nums">
                      <span className="bg-[#F3ECE1] text-[#231710] px-3 py-1 rounded-full border border-[#E6DDD0]">
                        {preset.slotsCount} أقسام منفصلة
                      </span>
                      <span>حوالي {preset.approximateTotalGrams} جم</span>
                    </div>

                    <h3 className="font-cairo text-lg sm:text-xl font-extrabold text-[#231710]">
                      {preset.title}
                    </h3>

                    <p className="text-sm text-[#5C493C] leading-relaxed">
                      {card.subtitle} ({preset.gramsPerSlot} جم لكل قسم).
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#EFE7DB] flex items-center justify-between gap-3">
                    <div className="tabular-nums">
                      <span className="font-cairo text-2xl font-black text-[#231710]">
                        {preset.basePrice}
                      </span>
                      <span className="text-xs text-[#9A6836] font-bold mr-1">
                        {currency}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/build-box?size=${card.size}`}
                        className="min-h-[46px] inline-flex items-center justify-center px-4 py-2 rounded-control text-xs sm:text-sm font-cairo font-bold border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] transition-colors"
                      >
                        تخصيص
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleQuickAddBox(card.size)}
                        className={`min-h-[46px] px-4 py-2 rounded-control text-xs sm:text-sm font-cairo font-black transition-all duration-200 active:scale-[0.98] cursor-pointer flex items-center gap-1.5 shadow-subtle ${
                          isJustAdded
                            ? 'bg-[#2F5D46] text-white'
                            : 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
                        }`}
                      >
                        {isJustAdded ? (
                          <>
                            <Check className="w-4 h-4" />
                            <span>تمت الإضافة</span>
                          </>
                        ) : (
                          <span>أضف للسلة</span>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
