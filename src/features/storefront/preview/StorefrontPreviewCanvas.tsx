'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Palette, Sparkles } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import type { Coupon, FlashPromotion } from '@/types/store';
import {
  getResolvedThemeConfig,
  STORE_THEMES,
} from '@/lib/defaults';
import {
  sortCategoriesForStorefront,
  sortProductsForStorefront,
} from '@/lib/storefront-order';
import HomePageClient from '@/components/home/HomePageClient';
import HeroSection from '@/components/home/HeroSection';
import ProductCard from '@/components/ProductCard';
import ShopCatalogClient from '@/features/storefront/ShopCatalogClient';
import CheckoutSectionPreview from '@/features/storefront/preview/CheckoutSectionPreview';
import ContentPricingSectionPreview from '@/features/storefront/preview/ContentPricingSectionPreview';
import {
  CMS_PREVIEW_READY_EVENT,
  CMS_PREVIEW_STATE_EVENT,
  type CmsPreviewMessage,
  type CmsPreviewSection,
} from '@/features/storefront/cms/preview-protocol';

const VALID_SECTIONS: ReadonlyArray<CmsPreviewSection> = [
  'landing',
  'theme',
  'products',
  'local_delivery',
  'checkout',
  'content_pricing',
];

const PREVIEW_FALLBACK_PROMOTIONS: FlashPromotion[] = [
  {
    id: 'preview-promo-1',
    title: 'باقة الضيافة والمكسرات الملكية',
    subtitle: 'تشكيلة مكسرات فاخرة محمصة طازجاً',
    badge: 'عرض معاينة',
    promoPrice: 340,
    originalPrice: 410,
    endsAt: '2099-12-31T23:59:59Z',
    active: true,
    image: '/images/products/royal-mix.webp',
  },
  {
    id: 'preview-promo-2',
    title: 'عرض عشاق القهوة التركي والاسبريسو',
    subtitle: 'توليفة بن مختارة بعناية',
    badge: 'توفير خاص',
    promoPrice: 260,
    originalPrice: 315,
    endsAt: '2099-12-31T23:59:59Z',
    active: true,
    image: '/images/products/espresso-beans.webp',
  },
];

const PREVIEW_FALLBACK_COUPONS: Coupon[] = [
  {
    id: 'preview-coupon-1',
    code: 'HAFSA10',
    discountType: 'percentage',
    value: 5,
    minOrderAmount: 500,
    active: true,
    description: 'خصم 5% على جميع الطلبات فوق 500 ج.م',
  },
];

function normalizeSection(raw: string | null): CmsPreviewSection {
  if (raw && VALID_SECTIONS.includes(raw as CmsPreviewSection)) {
    return raw as CmsPreviewSection;
  }
  return 'landing';
}

export default function StorefrontPreviewCanvas() {
  const searchParams = useSearchParams();
  const { storeData, setPreviewStoreOverride, showToast } = useStore();

  const [section, setSection] = useState<CmsPreviewSection>(() =>
    normalizeSection(searchParams.get('section'))
  );

  // Sync URL ?section= when iframe initially loads with a specific query param
  useEffect(() => {
    const paramSection = searchParams.get('section');
    if (paramSection) {
      setSection(normalizeSection(paramSection));
    }
  }, [searchParams]);

  // Same-origin postMessage handshake & live draft updates
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data as CmsPreviewMessage | undefined;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === CMS_PREVIEW_STATE_EVENT) {
        setSection(normalizeSection(msg.section));
        setPreviewStoreOverride(msg.payload);
      }
    };

    window.addEventListener('message', handleMessage);
    window.parent?.postMessage(
      { type: CMS_PREVIEW_READY_EVENT },
      window.location.origin
    );

    return () => {
      window.removeEventListener('message', handleMessage);
      setPreviewStoreOverride(null);
    };
  }, [setPreviewStoreOverride]);

  // Intercept anchor navigation inside preview so admin can test destination links safely
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#')) return;
      event.preventDefault();
      event.stopPropagation();
      showToast('معاينة الوجهة', `هذا الزر يوجّه العميل إلى: ${href}`);
    };
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [showToast]);

  const allCategories = storeData?.categories || [];
  const hiddenCategoryIds = useMemo(
    () =>
      new Set(
        allCategories
          .filter((c) => c.showOnline === false)
          .map((c) => c.id)
      ),
    [allCategories]
  );

  const visibleCategories = useMemo(
    () =>
      sortCategoriesForStorefront(
        allCategories.filter((c) => c.showOnline !== false)
      ),
    [allCategories]
  );

  const visibleProducts = useMemo(
    () =>
      sortProductsForStorefront(
        (storeData?.products || []).filter(
          (p) => p.showOnline !== false && !hiddenCategoryIds.has(p.categoryId)
        ),
        visibleCategories
      ),
    [storeData?.products, hiddenCategoryIds, visibleCategories]
  );

  const activePromotions = useMemo(() => {
    const live = (storeData?.promotions || []).filter(
      (p) => p.active !== false
    );
    return live.length > 0 ? live : PREVIEW_FALLBACK_PROMOTIONS;
  }, [storeData?.promotions]);

  const resolvedTheme = useMemo(
    () => getResolvedThemeConfig(storeData?.settings),
    [storeData?.settings]
  );
  const activeThemeMeta = useMemo(
    () =>
      STORE_THEMES.find((t) => t.id === resolvedTheme.themeId) ||
      STORE_THEMES[1],
    [resolvedTheme.themeId]
  );

  const radiusLabel =
    resolvedTheme.borderRadius === 'sharp'
      ? 'حاد فخم'
      : resolvedTheme.borderRadius === 'pill'
        ? 'ناعم كبسولة'
        : 'دائري عصري';

  if (section === 'theme') {
    return (
      <div className="bg-[#FAF6F0] text-[#231710] space-y-6 pb-16">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4">
          <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-card">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
                <Palette className="w-4 h-4" />
              </span>
              <div>
                <div className="font-cairo font-black text-xs sm:text-sm text-[#231710]">
                  {activeThemeMeta.name}
                </div>
                <div className="text-[11px] text-[#5C493C]">
                  {activeThemeMeta.isDark ? 'وضع ليلي عالي التباين' : 'وضع نهاري مريح'} • حواف البطاقات والأزرار: {radiusLabel}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#D4AF37] text-[#231710] font-cairo font-black text-xs shadow-subtle">
                <Sparkles className="w-3.5 h-3.5" />
                <span>زر الشراء الرئيسي</span>
              </span>
              <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-[#231710] text-[#FAF6F0] font-cairo font-bold text-xs">
                زر ثانوي
              </span>
            </div>
          </div>
        </div>

        <HeroSection initialSettings={storeData?.settings} />

        {visibleProducts.length > 0 && (
          <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-cairo text-lg sm:text-2xl font-black text-[#231710]">
                معاينة بطاقات المنتجات والحواف
              </h2>
              <span className="text-xs font-bold text-[#9A6836]">
                نمط الحواف: {radiusLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5">
              {visibleProducts.slice(0, 4).map((prod, idx) => (
                <ProductCard key={prod.id} product={prod} priority={idx < 2} />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  if (section === 'products') {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center text-sm font-bold text-[#231710]">
            جاري تحميل معاينة المتجر...
          </div>
        }
      >
        <ShopCatalogClient
          initialCategories={visibleCategories}
          initialProducts={visibleProducts}
          initialSettings={storeData?.settings}
        />
      </Suspense>
    );
  }

  if (section === 'local_delivery') {
    return <CheckoutSectionPreview mode="local_delivery" />;
  }

  if (section === 'checkout') {
    return <CheckoutSectionPreview mode="checkout" />;
  }

  if (section === 'content_pricing') {
    return <ContentPricingSectionPreview />;
  }

  return (
    <HomePageClient
      initialCategories={visibleCategories}
      initialProducts={visibleProducts}
      initialPromotions={activePromotions}
      initialSettings={storeData?.settings}
      previewFallbackCoupons={PREVIEW_FALLBACK_COUPONS}
    />
  );
}
