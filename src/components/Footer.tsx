'use client';

import React from 'react';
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
  getCityName,
  getResolvedFeatureFlags,
} from '@/lib/defaults';
import { formatWhatsAppPhone } from '@/lib/validation';
import { useIsProductLanding } from '@/lib/ad-mode';

export default function Footer() {
  const { storeData, cartCount } = useStore();
  const pathname = usePathname();
  const isProductLanding = useIsProductLanding();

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
  const cityName = getCityName(settings);
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const whatsappNumber = formatWhatsAppPhone(settings?.whatsappNumber);
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    `مرحباً ${storeName}، أود الاستفسار عن الطلبات والمنتجات.`
  )}`;

  const scrollToTop = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (isProductLanding) {
    return (
      <footer className="bg-[#F3ECE1] text-[#231710] border-t border-[#E6DDD0] mt-10 pb-28 lg:pb-10 print:hidden">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 text-center space-y-3">
          <div className="inline-flex items-center gap-2.5">
            <img
              src="/images/brand/hafsa-sticker-gold.webp"
              alt={storeName}
              width={36}
              height={36}
              loading="lazy"
              decoding="async"
              className="w-9 h-9 rounded-full object-contain ring-1 ring-[#D4AF37]/50 shrink-0"
            />
            <span className="font-cairo text-base font-black text-[#231710]">
              {storeName}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#5C493C]">
            {settings?.address || 'مركز بني مزار — أمام مسجد الزراعيين مباشرة'} •{' '}
            <a
              href={`tel:${settings?.supportPhone || '01107677672'}`}
              className="font-bold text-[#231710] tabular-nums hover:text-[#9A6836]"
            >
              {settings?.supportPhone || '01107677672'}
            </a>
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-control bg-[#2F5D46] hover:bg-[#274E3A] text-white text-xs sm:text-sm font-cairo font-extrabold transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>تواصل معنا عبر واتساب</span>
            </a>
            <Link
              href="/shop"
              className="min-h-[44px] inline-flex items-center px-4 py-2 rounded-control bg-[#FFFDF9] hover:bg-[#FAF6F0] text-[#231710] border border-[#E6DDD0] text-xs sm:text-sm font-cairo font-bold transition"
            >
              تصفح باقي منتجات المتجر
            </Link>
          </div>
          <div className="text-xs text-[#5C493C] pt-3 border-t border-[#E6DDD0]">
            © {new Date().getFullYear()} {storeName} — جميع الحقوق محفوظة
          </div>
        </div>
      </footer>
    );
  }

  const isBrowsingWithCart =
    cartCount > 0 && (pathname === '/' || pathname === '/shop');

  return (
    <footer
      className={`bg-[#F3ECE1] text-[#231710] border-t border-[#E6DDD0] mt-12 sm:mt-16 print:hidden ${
        isBrowsingWithCart ? 'pb-40 lg:pb-12' : 'pb-28 lg:pb-10'
      }`}
    >
      {/* Main Footer Columns */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        {/* Column 1: Brand & Branch Contact */}
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <img
              src="/images/brand/hafsa-sticker-gold.webp"
              alt={storeName}
              width={48}
              height={48}
              loading="lazy"
              decoding="async"
              className="w-12 h-12 rounded-full object-contain shadow-sm ring-1 ring-[#D4AF37]/50 shrink-0"
            />
            <div>
              <h3 className="font-cairo text-lg font-black text-[#231710] leading-tight">
                {storeName}
              </h3>
              <span className="text-xs font-bold text-[#9A6836]">
                حفصة.. طزاجة تُرى ورائحة لا تُنسى
              </span>
            </div>
          </div>
          <div className="space-y-2.5 text-sm text-[#5C493C]">
            <p className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#9A6836] shrink-0 mt-1" />
              <span>
                {settings?.address ||
                  'مركز بني مزار، محافظة المنيا — أمام مسجد ومجمع الزراعيين مباشرة'}
              </span>
            </p>
            <p className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#9A6836] shrink-0" />
              <a
                href={`tel:${settings?.supportPhone || '01107677672'}`}
                className="tabular-nums hover:text-[#9A6836] font-bold transition"
              >
                {settings?.supportPhone || '01107677672'}
              </a>
            </p>
            <p className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#9A6836] shrink-0" />
              <span>
                {settings?.workingHours ||
                  'يومياً من 9 صباحاً حتى 2 بعد منتصف الليل'}
              </span>
            </p>
          </div>
          <div className="pt-1">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[46px] inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] text-xs sm:text-sm font-cairo font-extrabold transition shadow-subtle"
            >
              <MessageCircle className="w-4 h-4 text-[#D4AF37]" />
              <span>تواصل معنا عبر واتساب</span>
            </a>
          </div>
        </div>

        {/* Column 2: Primary Storefront Links */}
        <div>
          <h4 className="font-cairo text-sm font-black text-[#231710] mb-3.5">
            التسوق والأقسام
          </h4>
          <ul className="space-y-2.5 text-sm text-[#5C493C] font-bold">
            <li>
              <Link href="/shop" className="hover:text-[#9A6836] transition">
                المتجر وجميع الأصناف
              </Link>
            </li>
            <li>
              <Link
                href="/shop?cat=cat-coffee-bar"
                className="hover:text-[#9A6836] transition"
              >
                ركن القهوة والبار
              </Link>
            </li>
            <li>
              <Link
                href="/shop?cat=cat-quick-cups"
                className="hover:text-[#9A6836] transition"
              >
                كوبايات التسلية السريعة
              </Link>
            </li>
            <li>
              <Link
                href="/#best-sellers"
                className="hover:text-[#9A6836] transition"
              >
                الأكثر مبيعاً في المحمصة
              </Link>
            </li>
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
            <li>
              <Link href="/track" className="hover:text-[#9A6836] transition">
                تتبع حالة الطلب
              </Link>
            </li>
          </ul>
        </div>

        {/* Column 3: Secondary Links */}
        <div>
          <h4 className="font-cairo text-sm font-black text-[#231710] mb-3.5">
            خدمة العملاء والفرع
          </h4>
          <ul className="space-y-2.5 text-sm text-[#5C493C] font-bold">
            {featureFlags.enableVipWallet && (
              <li>
                <Link href="/vip" className="hover:text-[#9A6836] transition">
                  محفظة ومكافآت VIP
                </Link>
              </li>
            )}
            <li>
              <Link href="/about" className="hover:text-[#9A6836] transition">
                عنوان الفرع ومواعيد العمل
              </Link>
            </li>
            <li>
              <Link
                href="/checkout"
                className="hover:text-[#9A6836] transition"
              >
                إتمام الطلب والشحن
              </Link>
            </li>
          </ul>
        </div>

        {/* Column 4: Payment Methods */}
        <div>
          <h4 className="font-cairo text-sm font-black text-[#231710] mb-3.5">
            وسائل الدفع المتاحة
          </h4>
          <div className="space-y-2.5 text-sm text-[#5C493C] font-bold">
            <div className="bg-[#FFFDF9] px-4 py-2.5 rounded-control border border-[#E6DDD0]">
              الدفع النقدي عند الاستلام
            </div>
            <div className="bg-[#FFFDF9] px-4 py-2.5 rounded-control border border-[#E6DDD0]">
              فودافون كاش وإنستا باي
            </div>
            {featureFlags.enableVipWallet && (
              <div className="bg-[#FFFDF9] px-4 py-2.5 rounded-control border border-[#E6DDD0]">
                استبدال نقاط محفظة VIP
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-[#E6DDD0] py-4 px-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-[#5C493C]">
          <span>
            © {new Date().getFullYear()} {storeName} — {cityName}
          </span>
          <button
            type="button"
            onClick={scrollToTop}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#E6DDD0] bg-[#FFFDF9] hover:bg-[#231710] text-[#231710] hover:text-[#FAF6F0] font-cairo font-bold transition cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
            <span>العودة للأعلى</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
