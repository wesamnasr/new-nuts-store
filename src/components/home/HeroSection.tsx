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
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getSafeImageUrl,
  stripUiEmojis,
} from '@/lib/defaults';
import { getResolvedHeroReelClips } from '@/lib/dynamic-storefront';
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

  return (
    <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-2 sm:pt-6 space-y-2.5 sm:space-y-5">
      {/* Focused Luxury Roastery Hero with Sequential Continuous Video Reel */}
      <div className="relative w-full min-h-[215px] sm:min-h-[380px] lg:min-h-[430px] rounded-2xl sm:rounded-[28px] overflow-hidden bg-[#231710] shadow-elevated">
        {hasCustomHeroImage ? (
          <>
            <img
              src={heroImage}
              alt={`${storeName} — مكسرات وبن محمص طازج يومياً`}
              width={1200}
              height={640}
              loading="eager"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-l from-[#170E09]/92 via-[#231710]/75 to-[#170E09]/35 pointer-events-none" />
            <div className="absolute inset-x-0 bottom-0 h-16 sm:h-20 bg-gradient-to-t from-[#120A06]/90 via-[#120A06]/45 to-transparent pointer-events-none" />
          </>
        ) : (
          <HeroVideoReel
            clips={heroReelClips}
            fallbackPoster={heroImage}
            altText={`${storeName} — مكسرات وبن محمص طازج يومياً`}
          />
        )}

        <div className="relative z-10 px-4 sm:px-12 lg:px-16 min-h-[215px] sm:min-h-[380px] lg:min-h-[430px] flex items-center pt-5 pb-12 sm:pt-10 sm:pb-16">
          <div className="max-w-xl space-y-2.5 sm:space-y-4 text-right text-[#FAF6F0]">
            <div className="inline-flex items-center gap-1.5 bg-[#231710]/75 backdrop-blur-md text-[#F4D393] border border-[#D4AF37]/35 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full text-xs font-cairo font-bold max-w-full">
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-[#D4AF37]" />
              <span className="truncate">{heroBadgeText}</span>
            </div>

            <h1 className="font-cairo text-xl sm:text-[36px] lg:text-[44px] font-black leading-[1.22] tracking-tight text-[#FAF6F0]">
              {hasCustomTitle ? (
                <>
                  {heroTitlePrefix && <span>{heroTitlePrefix} </span>}
                  {heroTitleHighlight && (
                    <span className="text-[#F4D393]">{heroTitleHighlight}</span>
                  )}
                  {heroTitleSuffix && <span> {heroTitleSuffix}</span>}
                </>
              ) : (
                'مكسرات وبن محمّص طازة يومياً في بني مزار'
              )}
            </h1>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3.5 pt-1">
              <Link
                href={primaryCtaHref}
                className="min-h-[38px] sm:min-h-[52px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-xs sm:text-[15px] px-4 sm:px-8 py-2 sm:py-3 rounded-control flex items-center gap-1.5 sm:gap-2 shadow-card transition-all duration-200 active:scale-[0.98]"
              >
                <span>{heroPrimaryCtaText}</span>
                <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              </Link>

              <Link
                href={secondaryCta.href}
                className="min-h-[38px] sm:min-h-[52px] bg-white/15 hover:bg-white/25 backdrop-blur-md text-[#FAF6F0] border border-white/30 font-cairo font-bold text-xs sm:text-[15px] px-3.5 sm:px-6 py-2 sm:py-3 rounded-control flex items-center gap-1.5 sm:gap-2 transition-all duration-200"
              >
                <Coffee className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-[#F4D393]" />
                <span>{secondaryCta.label}</span>
              </Link>
            </div>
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
