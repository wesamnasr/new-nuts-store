'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Coffee,
  Crown,
  Flame,
  Scale,
  ShieldCheck,
  Sparkles,
  Truck,
  Zap,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import type { StoreSettings } from '@/types/store';
import {
  getCurrencySymbol,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getSafeImageUrl,
  stripUiEmojis,
} from '@/lib/defaults';
import { getResolvedHeroReelClips } from '@/lib/dynamic-storefront';
import { getFreeShippingThresholdForMethod } from '@/lib/egypt-shipping';
import HeroVideoReel from '@/components/home/HeroVideoReel';

export default function HeroSection({
  initialSettings,
}: {
  initialSettings?: StoreSettings;
} = {}) {
  const { storeData } = useStore();
  const settings = storeData?.settings || initialSettings;
  const pageContent = getResolvedPageContent(settings);
  const featureFlags = getResolvedFeatureFlags(settings);
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';

  const heroImage = getSafeImageUrl(
    pageContent.heroImage || '/images/products/royal-mix.webp'
  );
  const heroReelClips = getResolvedHeroReelClips(settings);
  const trimmedHeroImg = (pageContent.heroImage || '').trim();
  const hasCustomHeroImage = Boolean(
    trimmedHeroImg && trimmedHeroImg !== '/images/products/royal-mix.webp'
  );

  const heroBadgeText =
    stripUiEmojis(pageContent.heroBadge) || 'محمصة حفصة — بني مزار';
  const heroTitlePrefix = stripUiEmojis(pageContent.heroTitlePrefix);
  const heroTitleHighlight = stripUiEmojis(pageContent.heroTitleHighlight);
  const heroTitleSuffix = stripUiEmojis(pageContent.heroTitleSuffix);
  const hasCustomTitle = Boolean(
    heroTitlePrefix || heroTitleHighlight || heroTitleSuffix
  );
  const heroPrimaryCtaText =
    stripUiEmojis(pageContent.heroPrimaryCtaText) || 'اطلب الآن';
  const explicitPrimaryUrl = (pageContent.heroPrimaryCtaUrl || '').trim();
  const primaryCtaHref =
    explicitPrimaryUrl &&
    (explicitPrimaryUrl.startsWith('/') || explicitPrimaryUrl.startsWith('#'))
      ? explicitPrimaryUrl
      : heroPrimaryCtaText.includes('بوكس') && featureFlags.enableCustomBoxes
        ? '/build-box'
        : '/shop';

  const trustCards =
    Array.isArray(pageContent.trustFeatures) && pageContent.trustFeatures.length > 0
      ? pageContent.trustFeatures.slice(0, 4)
      : [
          { id: 'tf-1', icon: 'Flame', title: 'تحميص يومي طازج', description: '' },
          { id: 'tf-2', icon: 'Scale', title: 'أوزان على قد طلبك', description: '' },
          { id: 'tf-3', icon: 'Truck', title: 'توصيل سريع ٣٠ دقيقة', description: '' },
          { id: 'tf-4', icon: 'ShieldCheck', title: 'الدفع عند الاستلام', description: '' },
        ];

  const renderTrustIcon = (iconName?: string) => {
    switch (iconName) {
      case 'Flame':
        return <Flame className="w-4 h-4 sm:w-5 sm:h-5" />;
      case 'Scale':
        return <Scale className="w-4 h-4 sm:w-5 sm:h-5" />;
      case 'Truck':
        return <Truck className="w-4 h-4 sm:w-5 sm:h-5" />;
      case 'Zap':
        return <Zap className="w-4 h-4 sm:w-5 sm:h-5" />;
      case 'Crown':
        return <Crown className="w-4 h-4 sm:w-5 sm:h-5" />;
      case 'Sparkles':
        return <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />;
      default:
        return <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />;
    }
  };

  const secondaryCta =
    featureFlags.enableCoffeeBlender && pageContent.showCoffeeBlenderBanner !== false
      ? {
          label: stripUiEmojis(pageContent.heroSecondaryCtaText) || 'اختر توليفتك',
          href: '/coffee-blender',
        }
      : featureFlags.enableCustomBoxes && pageContent.showCustomBoxBanner !== false
        ? { label: 'صمّم بوكس السهرة', href: '/build-box' }
        : { label: 'تواصل معنا', href: '/about' };

  const currency = getCurrencySymbol(settings);
  const freeShippingThreshold = settings?.freeShippingThreshold || 300;
  const govFreeThreshold = getFreeShippingThresholdForMethod('governorate_shipping', settings);
  const cityName = settings?.cityName || 'بني مزار';
  const vipCashbackPct = settings?.vipCashbackPercent ?? 5;

  return (
    <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-2 sm:pt-5 space-y-2.5 sm:space-y-5">
      {/* Editorial Split Luxury Roastery Hero — 100% High-Contrast Text Stage + Native-Sharp Video Stage */}
      <div className="relative w-full rounded-2xl sm:rounded-[28px] overflow-hidden bg-[#231710] border border-[#3A271B] shadow-elevated grid grid-cols-1 lg:grid-cols-12">
        {/* Right Panel (RTL Start): Clean Uncluttered Espresso Copy Stage */}
        <div className="relative z-10 order-2 lg:order-1 lg:col-span-6 flex items-center px-4 py-4 sm:px-10 sm:py-8 lg:px-12 lg:py-11 bg-[#231710] bg-[radial-gradient(circle_at_90%_12%,rgba(212,175,55,0.16),transparent_58%)]">
          <div className="w-full max-w-xl space-y-3 sm:space-y-5 text-right text-[#FAF6F0]">
            <div className="inline-flex items-center gap-1.5 bg-[#2F2016] text-[#F4D393] border border-[#D4AF37]/35 px-2.5 sm:px-3.5 py-1 rounded-full text-[11px] sm:text-xs font-cairo font-bold max-w-full">
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-[#D4AF37]" />
              <span className="truncate">{heroBadgeText}</span>
            </div>

            <h1 className="font-cairo text-xl sm:text-[32px] lg:text-[40px] font-black leading-[1.24] tracking-tight text-[#FAF6F0]">
              {hasCustomTitle ? (
                <>
                  {heroTitlePrefix && <span>{heroTitlePrefix} </span>}
                  {heroTitleHighlight && (
                    <span className="text-[#F4D393]">{heroTitleHighlight}</span>
                  )}
                  {heroTitleSuffix && <span> {heroTitleSuffix}</span>}
                </>
              ) : (
                <>
                  <span>مكسرات وبن محمّص طازة يومياً </span>
                  <span className="text-[#F4D393]">لباب بيتك</span>
                </>
              )}
            </h1>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-0.5">
              <Link
                href={primaryCtaHref}
                className="min-h-[40px] sm:min-h-[52px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-xs sm:text-[15px] px-5 sm:px-8 py-2 sm:py-3 rounded-control flex items-center gap-1.5 sm:gap-2 shadow-card transition-all duration-200 active:scale-[0.98]"
              >
                <span>{heroPrimaryCtaText}</span>
                <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              </Link>

              <Link
                href={secondaryCta.href}
                className="min-h-[40px] sm:min-h-[52px] bg-white/10 hover:bg-white/20 text-[#FAF6F0] border border-[#D4AF37]/35 font-cairo font-bold text-xs sm:text-[15px] px-4 sm:px-6 py-2 sm:py-3 rounded-control flex items-center gap-1.5 sm:gap-2 transition-all duration-200"
              >
                <Coffee className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-[#F4D393]" />
                <span>{secondaryCta.label}</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-white/10 text-[11px] sm:text-xs font-cairo font-bold text-[#E6D9C7]/90 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span>الدفع عند الاستلام</span>
              </span>
              <span className="text-[#D4AF37]/50">•</span>
              <span>
                شحن مجاني: {cityName} فوق {freeShippingThreshold} {currency} • المحافظات فوق {govFreeThreshold} {currency}
              </span>
              {featureFlags.enableVipWallet && (
                <>
                  <span className="text-[#D4AF37]/50">•</span>
                  <span className="text-[#F4D393]">{vipCashbackPct}% كاش باك VIP</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Left Panel (RTL End): Dedicated Media Stage (keeps 720p/1080p clips crisp without stretching) */}
        <div className="relative order-1 lg:order-2 lg:col-span-6 aspect-[16/10] sm:aspect-[16/9] lg:aspect-auto lg:min-h-[420px] bg-[#180F0A] overflow-hidden">
          {hasCustomHeroImage ? (
            <>
              <img
                src={heroImage}
                alt={`${storeName} — مكسرات وبن محمص طازج يومياً`}
                width={960}
                height={600}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover object-center contrast-[1.04] saturate-[1.06]"
              />
              <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#120A06]/75 to-transparent pointer-events-none" />
            </>
          ) : (
            <HeroVideoReel
              clips={heroReelClips}
              fallbackPoster={heroImage}
              altText={`${storeName} — مكسرات وبن محمص طازج يومياً`}
            />
          )}

          {/* Seamless Espresso Feather Blending Text Stage into Visual Stage on Desktop */}
          <div className="hidden lg:block absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#231710] via-[#231710]/55 to-transparent z-10 pointer-events-none" />

          {/* Hafsa Authentic Brand Seal Stamp on Visual Stage */}
          <div className="absolute top-2.5 left-2.5 sm:top-4 sm:left-4 z-20 inline-flex items-center gap-2 bg-[#231710]/85 backdrop-blur-md border border-[#D4AF37]/45 rounded-full pl-3 pr-1.5 py-1 shadow-card pointer-events-none">
            <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#FFFDF9] ring-1 ring-[#D4AF37]/70 overflow-hidden flex items-center justify-center shrink-0">
              <img
                src="/images/brand/hafsa-sticker-gold.webp"
                alt={storeName}
                width={28}
                height={28}
                className="w-full h-full object-contain"
              />
            </span>
            <span className="font-cairo text-[10px] sm:text-[11px] font-extrabold text-[#F4D393] whitespace-nowrap">
              تغليف محمصة حفصة
            </span>
          </div>
        </div>
      </div>

      {/* Compact Trust Highlights Strip (Clean Titles Only — Zero Truncated Subtitles) */}
      {pageContent.showTrustSection !== false && (
        <div className="bg-[#FFFDF9] rounded-xl sm:rounded-card border border-[#E6DDD0] px-2.5 sm:px-6 py-2.5 sm:py-4 shadow-card grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-5">
          {trustCards.map((item, idx) => {
            const isHighlightCard = idx === trustCards.length - 1;
            return (
              <div key={item.id || idx} className="flex items-center gap-2 sm:gap-3 min-w-0">
                <span
                  className={`w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-control flex items-center justify-center shrink-0 ${
                    isHighlightCard
                      ? 'bg-[#EEF5F0] border border-[#D4E8DA] text-[#2F5D46]'
                      : 'bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836]'
                  }`}
                >
                  {renderTrustIcon(item.icon)}
                </span>
                <div className="font-cairo text-xs sm:text-sm font-extrabold text-[#231710] leading-snug">
                  {stripUiEmojis(item.title)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
