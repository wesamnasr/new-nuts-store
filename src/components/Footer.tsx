'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  MapPin,
  Phone,
  Clock,
  MessageCircle,
  ArrowUp,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import {
  formatCategoryName,
  getCityName,
  getResolvedFeatureFlags,
  getResolvedPageContent,
} from '@/lib/defaults';
import { sortCategoriesForStorefront } from '@/lib/storefront-order';
import { formatWhatsAppPhone } from '@/lib/validation';
import { useIsProductLanding } from '@/lib/ad-mode';
import { resolveStoreFacebookUrl, resolveStoreGoogleMapsUrl } from '@/lib/seo';

export default function Footer() {
  const { storeData, cartCount, trackPixelEvent } = useStore();
  const pathname = usePathname();
  const isProductLanding = useIsProductLanding();

  const footerCategories = useMemo(() => {
    const visibleCats = sortCategoriesForStorefront(
      (storeData?.categories || []).filter((c) => c.showOnline !== false)
    );
    const onlineProds = (storeData?.products || []).filter((p) => p.showOnline !== false);
    const nonEmpty =
      onlineProds.length > 0
        ? visibleCats.filter((c) => onlineProds.some((p) => p.categoryId === c.id))
        : visibleCats;
    return nonEmpty.slice(0, 4);
  }, [storeData?.categories, storeData?.products]);

  if (
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/pos') ||
    pathname?.startsWith('/cashier') ||
    pathname?.startsWith('/supplier') ||
    pathname?.startsWith('/accountant') ||
    pathname?.startsWith('/rider')
  ) {
    return null;
  }

  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const pageContent = getResolvedPageContent(settings);
  const isVipWalletEnabled =
    featureFlags.enableVipWallet && pageContent.enableVipWallet !== false;
  const cityName = getCityName(settings);
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const whatsappNumber = formatWhatsAppPhone(settings?.whatsappNumber);
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    `مرحباً ${storeName}، أود الاستفسار عن الطلبات والمنتجات.`
  )}`;
  const facebookPageUrl = resolveStoreFacebookUrl(settings?.facebookPageUrl);
  const instagramUrl =
    typeof settings?.instagramUrl === 'string' && /^https?:\/\//i.test(settings.instagramUrl.trim())
      ? settings.instagramUrl.trim()
      : '';
  const trackFooterWhatsapp = (source: string) =>
    trackPixelEvent('Contact', { source, page: pathname || '/' });

  const scrollToTop = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (isProductLanding) {
    return (
      <footer className="bg-[#F3ECE1] text-[#231710] border-t border-[#E6DDD0] mt-6 sm:mt-10 pb-20 lg:pb-10 print:hidden">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6 text-center space-y-2 sm:space-y-3">
          <div className="inline-flex items-center gap-2">
            <img
              src="/images/brand/hafsa-sticker-gold.webp"
              alt={storeName}
              width={32}
              height={32}
              loading="lazy"
              decoding="async"
              className="w-7 h-7 sm:w-9 sm:h-9 rounded-full object-contain ring-1 ring-[#D4AF37]/50 shrink-0"
            />
            <span className="font-cairo text-sm sm:text-base font-black text-[#231710]">
              {storeName}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#5C493C]">
            <a
              href={resolveStoreGoogleMapsUrl(settings?.googleMapsUrl)}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#9A6836] transition"
            >
              {settings?.address || 'مركز بني مزار — أمام مسجد الزراعيين مباشرة'}
            </a>{' '}
            •{' '}
            <a
              href={`tel:${settings?.supportPhone || '01107677672'}`}
              className="font-bold text-[#231710] tabular-nums hover:text-[#9A6836]"
            >
              {settings?.supportPhone || '01107677672'}
            </a>
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => trackFooterWhatsapp('product_footer_whatsapp')}
              className="min-h-[36px] sm:min-h-[44px] inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-control bg-[#2F5D46] hover:bg-[#274E3A] text-white text-xs sm:text-sm font-cairo font-extrabold transition"
            >
              <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>واتساب</span>
            </a>
            <a
              href={facebookPageUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[36px] sm:min-h-[44px] inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-control bg-[#FFFDF9] hover:bg-[#FAF6F0] text-[#1877F2] border border-[#E6DDD0] text-xs sm:text-sm font-cairo font-bold transition"
            >
              <span>فيسبوك الرسمي</span>
            </a>
            <Link
              href="/shop"
              className="min-h-[36px] sm:min-h-[44px] inline-flex items-center px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-control bg-[#FFFDF9] hover:bg-[#FAF6F0] text-[#231710] border border-[#E6DDD0] text-xs sm:text-sm font-cairo font-bold transition"
            >
              تصفح المتجر
            </Link>
            <Link
              href="/return-policy"
              className="min-h-[36px] sm:min-h-[44px] inline-flex items-center px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-control bg-[#FFFDF9] hover:bg-[#FAF6F0] text-[#5C493C] hover:text-[#231710] border border-[#E6DDD0] text-xs sm:text-sm font-cairo font-bold transition"
            >
              سياسة الاسترجاع
            </Link>
            <Link
              href="/privacy-policy"
              className="min-h-[36px] sm:min-h-[44px] inline-flex items-center px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-control bg-[#FFFDF9] hover:bg-[#FAF6F0] text-[#5C493C] hover:text-[#231710] border border-[#E6DDD0] text-xs sm:text-sm font-cairo font-bold transition"
            >
              سياسة الخصوصية
            </Link>
          </div>
          <div suppressHydrationWarning className="text-xs text-[#5C493C] pt-2 border-t border-[#E6DDD0]">
            © {new Date().getFullYear()} {storeName}
          </div>
        </div>
      </footer>
    );
  }

  const isBrowsingWithCart =
    cartCount > 0 && (pathname === '/' || pathname === '/shop');

  return (
    <footer
      className={`bg-[#F3ECE1] text-[#231710] border-t border-[#E6DDD0] mt-6 sm:mt-16 print:hidden ${
        isBrowsingWithCart ? 'pb-24 lg:pb-12' : 'pb-20 lg:pb-10'
      }`}
    >
      {/* Main Footer Columns: Ultra-Compact 2-Col Mobile Grid / Spacious 4-Col Desktop */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-12 grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-8">
        {/* Column 1: Brand & Contact (Full width on mobile, compact row) */}
        <div className="col-span-2 lg:col-span-1 space-y-2 sm:space-y-4">
          <div className="flex items-center justify-between sm:justify-start gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <img
                src="/images/brand/hafsa-sticker-gold.webp"
                alt={storeName}
                width={48}
                height={48}
                loading="lazy"
                decoding="async"
                className="w-9 h-9 sm:w-12 sm:h-12 rounded-full object-contain shadow-sm ring-1 ring-[#D4AF37]/50 shrink-0"
              />
              <h3 className="font-cairo text-sm sm:text-lg font-black text-[#231710] leading-tight truncate">
                {storeName}
              </h3>
            </div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => trackFooterWhatsapp('footer_mobile_whatsapp')}
              className="sm:hidden min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-[#231710] text-[#FAF6F0] text-xs font-cairo font-extrabold shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>واتساب</span>
            </a>
          </div>

          <div className="space-y-1 sm:space-y-2.5 text-xs sm:text-sm text-[#5C493C]">
            <p className="flex items-start gap-1.5 sm:gap-2">
              <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836] shrink-0 mt-0.5" />
              <a
                href={resolveStoreGoogleMapsUrl(settings?.googleMapsUrl)}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#9A6836] transition"
              >
                {settings?.address ||
                  'مركز بني مزار، المنيا — أمام مسجد ومجمع الزراعيين'}
              </a>
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:block sm:space-y-2.5">
              <p className="flex items-center gap-1.5 sm:gap-2">
                <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836] shrink-0" />
                <a
                  href={`tel:${settings?.supportPhone || '01107677672'}`}
                  className="tabular-nums hover:text-[#9A6836] font-bold transition"
                >
                  {settings?.supportPhone || '01107677672'}
                </a>
              </p>
              <p className="flex items-center gap-1.5 sm:gap-2">
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836] shrink-0" />
                <span>
                  {settings?.workingHours || 'يومياً 9 ص – 2 ص'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => trackFooterWhatsapp('footer_desktop_whatsapp')}
              className="hidden sm:inline-flex min-h-[44px] items-center gap-2 px-4 py-2 rounded-control bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] text-sm font-cairo font-extrabold transition shadow-subtle"
            >
              <MessageCircle className="w-4 h-4 text-[#D4AF37]" />
              <span>تواصل معنا عبر واتساب</span>
            </a>
            <a
              href={facebookPageUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[36px] sm:min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-[#FFFDF9] hover:bg-[#FAF6F0] text-[#1877F2] border border-[#E6DDD0] text-xs sm:text-sm font-cairo font-extrabold transition"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-4 h-4 shrink-0">
                <path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.77l-.44 2.89h-2.33v6.99A10 10 0 0 0 22 12z" />
              </svg>
              <span>صفحتنا على فيسبوك</span>
            </a>
            {instagramUrl && (
              <a
                href={instagramUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[36px] sm:min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-[#FFFDF9] hover:bg-[#FAF6F0] text-[#231710] border border-[#E6DDD0] text-xs sm:text-sm font-cairo font-bold transition"
              >
                <span>إنستجرام</span>
              </a>
            )}
          </div>
        </div>

        {/* Column 2: Primary Storefront Links */}
        <div>
          <h4 className="font-cairo text-xs sm:text-sm font-black text-[#231710] mb-2 sm:mb-3.5">
            التسوق والأقسام
          </h4>
          <ul className="space-y-1.5 sm:space-y-2.5 text-xs sm:text-sm text-[#5C493C] font-bold">
            <li>
              <Link href="/shop" className="hover:text-[#9A6836] transition">
                المتجر وجميع الأصناف
              </Link>
            </li>
            {footerCategories.map((cat) => (
              <li key={cat.id}>
                <Link
                  href={`/shop?cat=${cat.id}`}
                  rel="nofollow"
                  className="hover:text-[#9A6836] transition"
                >
                  {formatCategoryName(cat.name)}
                </Link>
              </li>
            ))}
            {featureFlags.enableCustomBoxes && (
              <li>
                <Link
                  href="/build-box"
                  className="hover:text-[#9A6836] transition"
                >
                  {featureFlags.boxesModuleLabel || 'صمّم بوكسك'}
                </Link>
              </li>
            )}
            {featureFlags.enableCoffeeBlender && (
              <li>
                <Link
                  href="/coffee-blender"
                  className="hover:text-[#9A6836] transition"
                >
                  {featureFlags.blenderModuleLabel || 'معمل التوليفات'}
                </Link>
              </li>
            )}
          </ul>
        </div>

        {/* Column 3: Secondary Links */}
        <div>
          <h4 className="font-cairo text-xs sm:text-sm font-black text-[#231710] mb-2 sm:mb-3.5">
            خدمة العملاء
          </h4>
          <ul className="space-y-1.5 sm:space-y-2.5 text-xs sm:text-sm text-[#5C493C] font-bold">
            <li>
              <Link href="/track" rel="nofollow" className="hover:text-[#9A6836] transition">
                تتبع حالة الطلب
              </Link>
            </li>
            {isVipWalletEnabled && (
              <li>
                <Link href="/vip" className="hover:text-[#9A6836] transition">
                  محفظة ومكافآت VIP
                </Link>
              </li>
            )}
            <li>
              <Link href="/about" className="hover:text-[#9A6836] transition">
                عنوان الفرع والتواصل
              </Link>
            </li>
            <li>
              <Link href="/return-policy" className="hover:text-[#9A6836] transition">
                سياسة الاسترجاع والاستبدال
              </Link>
            </li>
            <li>
              <Link href="/privacy-policy" className="hover:text-[#9A6836] transition">
                سياسة الخصوصية وحماية البيانات
              </Link>
            </li>
            <li>
              <Link
                href="/checkout"
                rel="nofollow"
                className="hover:text-[#9A6836] transition"
              >
                إتمام الطلب والشحن
              </Link>
            </li>
          </ul>
        </div>

        {/* Column 4: Payment Methods (Compact inline chips on mobile, stacked cards on desktop) */}
        <div className="col-span-2 lg:col-span-1">
          <h4 className="font-cairo text-xs sm:text-sm font-black text-[#231710] mb-2 sm:mb-3.5">
            وسائل الدفع المتاحة
          </h4>
          <div className="flex flex-wrap gap-1.5 sm:flex-col sm:gap-2.5 text-xs sm:text-sm text-[#5C493C] font-bold">
            {pageContent.enableCod !== false && (
              <div className="bg-[#FFFDF9] px-2.5 sm:px-4 py-1.5 sm:py-2.5 rounded-lg sm:rounded-control border border-[#E6DDD0]">
                الدفع عند الاستلام
              </div>
            )}
            {(pageContent.enableVodafoneCash !== false ||
              pageContent.enableInstapay !== false) && (
              <div className="bg-[#FFFDF9] px-2.5 sm:px-4 py-1.5 sm:py-2.5 rounded-lg sm:rounded-control border border-[#E6DDD0]">
                {[
                  pageContent.enableVodafoneCash !== false ? 'فودافون كاش' : null,
                  pageContent.enableInstapay !== false ? 'إنستا باي' : null,
                ]
                  .filter(Boolean)
                  .join(' و')}
              </div>
            )}
            {isVipWalletEnabled && (
              <div className="bg-[#FFFDF9] px-2.5 sm:px-4 py-1.5 sm:py-2.5 rounded-lg sm:rounded-control border border-[#E6DDD0]">
                محفظة VIP
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-[#E6DDD0] py-2.5 sm:py-4 px-3 sm:px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 text-xs sm:text-sm text-[#5C493C]">
          <span suppressHydrationWarning className="truncate">
            © {new Date().getFullYear()} {storeName} — {cityName}
          </span>
          <button
            type="button"
            onClick={scrollToTop}
            className="min-h-[32px] sm:min-h-[44px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-1 sm:py-2 rounded-full border border-[#E6DDD0] bg-[#FFFDF9] hover:bg-[#231710] text-[#231710] hover:text-[#FAF6F0] font-cairo font-bold transition cursor-pointer shrink-0"
          >
            <ArrowUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>الأعلى</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
