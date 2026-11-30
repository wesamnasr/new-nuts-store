'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Coffee,
  Flame,
  Scale,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import type { StoreSettings } from '@/types/store';
import {
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getSafeImageUrl,
  stripUiEmojis,
} from '@/lib/defaults';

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

  const secondaryCta = featureFlags.enableCoffeeBlender
    ? { label: 'اختر توليفتك', href: '/coffee-blender' }
    : featureFlags.enableCustomBoxes
      ? { label: 'صمّم بوكس السهرة', href: '/build-box' }
      : { label: 'تواصل معنا', href: '/about' };

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 space-y-4 sm:space-y-5">
      {/* Focused Single-Message Luxury Roastery Hero (No Distracting Carousel) */}
      <div className="relative w-full min-h-[320px] sm:min-h-[420px] lg:min-h-[460px] rounded-card sm:rounded-[28px] overflow-hidden bg-[#231710] shadow-elevated">
        <img
          src={heroImage}
          alt={`${storeName} — مكسرات وبن محمص طازج يومياً في بني مزار`}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        {/* Deep Cinematic Espresso Vignette for AAA Text Contrast */}
        <div className="absolute inset-0 bg-gradient-to-l from-[#170E09]/95 via-[#231710]/82 to-[#170E09]/40" />

        <div className="relative z-10 px-5 sm:px-12 lg:px-16 min-h-[320px] sm:min-h-[420px] lg:min-h-[460px] flex items-center py-8 sm:py-12">
          <div className="max-w-2xl space-y-3.5 sm:space-y-5 text-right text-[#FAF6F0]">
            <div className="inline-flex items-center gap-1.5 bg-[#231710]/75 backdrop-blur-md text-[#F4D393] border border-[#D4AF37]/35 px-3.5 py-1.5 rounded-full text-xs font-cairo font-bold">
              <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#D4AF37]" />
              <span>محمصة حفصة — بني مزار • تحميص يومي طازج</span>
            </div>

            <h1 className="font-cairo text-[25px] sm:text-[38px] lg:text-[46px] font-black leading-[1.26] tracking-tight text-[#FAF6F0]">
              مكسرات وبن محمّص يومياً قدام عينك.. في قلب بني مزار
            </h1>

            <p className="text-[13.5px] sm:text-base text-[#FAF6F0]/90 leading-[1.7] max-w-xl font-normal">
              فستق ولوز وبندق وتسالي محمّصة طازة كل يوم، وبن مطحون على مزاجك، وعسل طبيعي مختوم — توصيل خلال ٣٠ دقيقة لبندر بني مزار ودورتين يومياً للقرى، مع الدفع عند الاستلام.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5 pt-1.5">
              <Link
                href="/shop"
                className="min-h-[48px] sm:min-h-[52px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-sm sm:text-[15px] px-6 sm:px-8 py-3 rounded-control flex items-center gap-2 shadow-card transition-all duration-200 active:scale-[0.98]"
              >
                <span>اطلب الآن</span>
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </Link>

              <Link
                href={secondaryCta.href}
                className="min-h-[48px] sm:min-h-[52px] bg-white/15 hover:bg-white/25 backdrop-blur-md text-[#FAF6F0] border border-white/30 font-cairo font-bold text-sm sm:text-[15px] px-5 sm:px-6 py-3 rounded-control flex items-center gap-2 transition-all duration-200"
              >
                <Coffee className="w-4 h-4 shrink-0 text-[#F4D393]" />
                <span>{stripUiEmojis(secondaryCta.label)}</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Calm Elevated Trust & Value Highlights Bar */}
      <div className="bg-[#FFFDF9] rounded-card border border-[#E6DDD0] px-4 sm:px-6 py-4 shadow-card grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-cairo text-xs sm:text-sm font-extrabold text-[#231710]">
              تحميص طازج يومياً
            </div>
            <div className="text-xs text-[#5C493C]">
              تعبئة محكمة تحفظ القرمشة
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-cairo text-xs sm:text-sm font-extrabold text-[#231710]">
              أوزان على قد طلبك
            </div>
            <div className="text-xs text-[#5C493C]">
              تبدأ من ثمن كيلو وحتى ٢ كيلو
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-cairo text-xs sm:text-sm font-extrabold text-[#231710]">
              توصيل سريع للبندر والقرى
            </div>
            <div className="text-xs text-[#5C493C]">
              ٣٠ دقيقة للبندر ودورتين للقرى
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-control bg-[#EEF5F0] border border-[#D4E8DA] text-[#2F5D46] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-cairo text-xs sm:text-sm font-extrabold text-[#231710]">
              الدفع عند الاستلام
            </div>
            <div className="text-xs text-[#5C493C]">
              معاينة وجودة مضمونة ١٠٠٪
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
