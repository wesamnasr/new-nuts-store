'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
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

interface BannerSlide {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  image: string;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
}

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

  const customHeroHeadline = [
    pageContent.heroTitlePrefix,
    pageContent.heroTitleHighlight,
    pageContent.heroTitleSuffix,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const slides: BannerSlide[] = [
    {
      id: 'slide-main',
      badge:
        pageContent.heroBadge || 'محمصة حفصة — بني مزار • تحميص يومي طازج 100%',
      title:
        customHeroHeadline ||
        'أصل التحميصة ومزاج القهوة الفاخر.. الآن في قلب بني مزار',
      subtitle:
        pageContent.heroDescription ||
        '24 عين مكسرات وتسالي محمصة يومياً، 4 صوامع بن طازج وركن إسبريسو، وتوصيل فوري خلال 30 دقيقة للبندر ودورتين يومياً للقرى.',
      image: getSafeImageUrl(
        pageContent.heroImage || '/images/products/royal-mix.jpg'
      ),
      primaryCta: {
        label: pageContent.heroPrimaryCtaText || 'صمّم بوكس السهرة (125 ج)',
        href: featureFlags.enableCustomBoxes ? '/build-box' : '/shop',
      },
      secondaryCta: {
        label: 'تصفح المتجر',
        href: '/shop',
      },
    },
    {
      id: 'slide-coffee-bar',
      badge: 'ركن القهوة والبار الطازج — أمام مسجد الزراعيين',
      title: 'قهوتك مطحونة قدام عينك.. تركي وإسبريسو وآيس كوفي من 25 ج.م',
      subtitle:
        'اطلب قهوتك التركي على الرمل أو الإسبريسو الإيطالي أو الآيس لاتيه طازجاً ليصلك لباب بيتك أو مكتبك في بندر بني مزار خلال 30 دقيقة.',
      image: getSafeImageUrl('/images/branch/store-interior.jpg'),
      primaryCta: {
        label: 'تصفح ركن القهوة والبار',
        href: '/shop?cat=cat-coffee-bar',
      },
      secondaryCta: {
        label: featureFlags.enableCoffeeBlender
          ? featureFlags.blenderModuleLabel || 'اعمل توليفة قهوتك'
          : 'قسم البن والمحمصة',
        href: featureFlags.enableCoffeeBlender
          ? '/coffee-blender'
          : '/shop?cat=cat-coffee-espresso',
      },
    },
    {
      id: 'slide-offers',
      badge: 'بوكسات السهرة المقسمة وهدايا المناسبات في بني مزار',
      title: 'سهرتك أحلى مع بوكس «لمة الخميس» وهدايا حفصة الفاخرة',
      subtitle:
        'اختر بوكس 4 خانات بـ 125 ج.م أو بوكس العيلة 6 خانات بـ 250 ج.م أو صمّم بوكسك بنفسك مع 5% كاش باك تلقائي في محفظة حفصة VIP.',
      image: getSafeImageUrl('/images/products/gift-box.webp'),
      primaryCta: {
        label: 'تصفح العروض والخصومات',
        href: '#special-offers',
      },
      secondaryCta: {
        label: 'كوبايات التسلية السريعة',
        href: '/shop?cat=cat-quick-cups',
      },
    },
  ];

  const [activeSlide, setActiveSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartXRef = React.useRef<number | null>(null);

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    const id = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % slides.length);
    }, 5800);
    return () => window.clearInterval(id);
  }, [paused, slides.length]);

  const current = slides[activeSlide] || slides[0];

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    setPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    setPaused(false);
    if (startX === null || endX === null || slides.length <= 1) return;
    const diff = endX - startX;
    if (Math.abs(diff) > 40) {
      setActiveSlide((prev) =>
        diff > 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length
      );
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 space-y-4 sm:space-y-5">
      {/* Editorial Luxury Hero Showcase Frame */}
      <div
        className="relative w-full min-h-[340px] sm:min-h-[450px] lg:min-h-[500px] rounded-card sm:rounded-[28px] overflow-hidden bg-[#231710] shadow-elevated"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Cross-fading Background Slides */}
        {slides.map((slide, idx) => {
          const isCurrent = idx === activeSlide;
          return (
            <div
              key={slide.id}
              className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              <img
                src={slide.image}
                alt={`${storeName} - ${slide.title}`}
                loading={idx === 0 ? 'eager' : 'lazy'}
                fetchPriority={idx === 0 ? 'high' : 'auto'}
                decoding="async"
                className={`w-full h-full object-cover object-center transition-transform duration-1000 ease-out ${
                  isCurrent ? 'scale-100' : 'scale-[1.04]'
                }`}
              />
              {/* Deep Cinematic Espresso Vignette for AAA Text Contrast */}
              <div className="absolute inset-0 bg-gradient-to-l from-[#170E09]/95 via-[#231710]/80 to-[#170E09]/35" />
            </div>
          );
        })}

        {/* Slide Content */}
        <div className="relative z-20 px-5 sm:px-12 lg:px-16 h-full min-h-[340px] sm:min-h-[450px] lg:min-h-[500px] flex items-center py-8 sm:py-14">
          <div className="max-w-2xl space-y-3.5 sm:space-y-5 text-right text-[#FAF6F0]">
            <div className="inline-flex items-center gap-1.5 bg-[#231710]/70 backdrop-blur-md text-[#F4D393] border border-[#D4AF37]/35 px-3.5 py-1.5 rounded-full text-xs font-cairo font-bold">
              <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#D4AF37]" />
              <span>{stripUiEmojis(current.badge)}</span>
            </div>

            <h1 className="font-cairo text-[25px] sm:text-[38px] lg:text-[46px] font-black leading-[1.26] tracking-tight text-[#FAF6F0]">
              {stripUiEmojis(current.title)}
            </h1>

            <p className="text-[13.5px] sm:text-base text-[#FAF6F0]/90 leading-[1.68] max-w-xl font-normal">
              {stripUiEmojis(current.subtitle)}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5 pt-2 pb-4 sm:pb-0">
              <Link
                href={current.primaryCta.href}
                className="min-h-[48px] sm:min-h-[52px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-sm sm:text-[15px] px-5 sm:px-7 py-3 rounded-control flex items-center gap-2 shadow-card transition-all duration-200 active:scale-[0.98]"
              >
                <span>{stripUiEmojis(current.primaryCta.label)}</span>
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </Link>

              <Link
                href={current.secondaryCta.href}
                className="min-h-[48px] sm:min-h-[52px] bg-white/15 hover:bg-white/25 backdrop-blur-md text-[#FAF6F0] border border-white/30 font-cairo font-bold text-sm sm:text-[15px] px-5 sm:px-6 py-3 rounded-control flex items-center gap-2 transition-all duration-200"
              >
                <span>{stripUiEmojis(current.secondaryCta.label)}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Desktop Left/Right Arrows (44×44px) */}
        <button
          type="button"
          onClick={() =>
            setActiveSlide((prev) => (prev - 1 + slides.length) % slides.length)
          }
          aria-label="البانر السابق"
          className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full bg-[#231710]/55 hover:bg-[#D4AF37] text-[#FAF6F0] hover:text-[#231710] border border-white/25 items-center justify-center backdrop-blur-md transition cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setActiveSlide((prev) => (prev + 1) % slides.length)}
          aria-label="البانر التالي"
          className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full bg-[#231710]/55 hover:bg-[#D4AF37] text-[#FAF6F0] hover:text-[#231710] border border-white/25 items-center justify-center backdrop-blur-md transition cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        {/* Accessible Pagination Dots (visual slim pill inside comfortable 44px tap zone) */}
        <div className="absolute bottom-2 inset-x-0 z-30 flex items-center justify-center gap-1">
          {slides.map((s, idx) => {
            const active = idx === activeSlide;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSlide(idx)}
                aria-label={`انتقل إلى الشريحة ${idx + 1}`}
                className="min-h-[44px] min-w-[36px] flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`h-2 rounded-full transition-all duration-300 ${
                    active
                      ? 'w-8 bg-[#D4AF37]'
                      : 'w-2.5 bg-white/55 hover:bg-white/90'
                  }`}
                />
              </button>
            );
          })}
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
              قرمشة مثالية وتعبئة فورية
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-cairo text-xs sm:text-sm font-extrabold text-[#231710]">
              جميع الأوزان والكميات
            </div>
            <div className="text-xs text-[#5C493C]">
              من ثمن كيلو حتى ٢ كيلو
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-cairo text-xs sm:text-sm font-extrabold text-[#231710]">
              توصيل سريع لباب البيت
            </div>
            <div className="text-xs text-[#5C493C]">
              شحن محلي وجميع المحافظات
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
              معاينة وجودة مضمونة 100%
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
