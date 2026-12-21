'use client';

import React from 'react';
import Link from 'next/link';
import {
  MapPin,
  Clock,
  Phone,
  Award,
  Coffee,
  Leaf,
  Gift,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { getSafeImageUrl } from '@/lib/defaults';
import { getResolvedAboutZones, getResolvedBranchMedia } from '@/lib/dynamic-storefront';
import { STORE_GEO, resolveStoreFacebookUrl, resolveStoreGoogleMapsUrl } from '@/lib/seo';
import { formatWhatsAppPhone } from '@/lib/validation';

function renderAboutZoneIcon(iconName: string) {
  switch (iconName) {
    case 'Coffee':
      return Coffee;
    case 'Leaf':
      return Leaf;
    case 'Gift':
      return Gift;
    default:
      return Award;
  }
}

export default function AboutPage() {
  const { storeData, trackPixelEvent } = useStore();
  const settings = storeData?.settings;
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const cityName = settings?.cityName || 'بني مزار';
  const branchMedia = getResolvedBranchMedia(settings);
  const storeZones = getResolvedAboutZones(settings);
  const whatsappNumber = formatWhatsAppPhone(settings?.whatsappNumber);
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    `مرحباً ${storeName} (بني مزار)، أود الاستفسار عن موقع الفرع والطلبات.`
  )}`;
  const facebookPageUrl = resolveStoreFacebookUrl(settings?.facebookPageUrl);

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-24 lg:pb-16">
      {/* Calm Light Page Header with Official Hafsa Logo */}
      <div className="bg-white border-b border-[#E8E0D5] py-5 sm:py-10 px-3 sm:px-4">
        <div className="max-w-4xl mx-auto text-center space-y-2.5 sm:space-y-3">
          <img
            src="/images/brand/hafsa-sticker-gold.webp"
            alt={storeName}
            width={88}
            height={88}
            decoding="async"
            className="w-16 h-16 sm:w-24 sm:h-24 mx-auto rounded-full object-contain shadow-sm ring-2 ring-[#D4AF37]/40"
          />
          <h1 className="font-cairo text-xl sm:text-3xl font-bold text-[#231710]">
            {storeName} — {cityName}
          </h1>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-5 sm:pt-10 space-y-6 sm:space-y-10">
        {/* Visual Store Tour (Real Hafsa Design Showcase) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5">
          <div className="bg-white rounded-2xl overflow-hidden border border-[#E8E0D5] shadow-sm">
            <img
              src={getSafeImageUrl(branchMedia.exteriorImage)}
              alt="الواجهة الخارجية لمحمصة حفصة — بني مزار أمام مسجد الزراعيين"
              loading="lazy"
              decoding="async"
              className="w-full h-44 sm:h-72 object-cover"
            />
            <div className="p-3 sm:p-4">
              <h3 className="font-cairo font-extrabold text-xs sm:text-sm text-[#231710]">
                {branchMedia.branchBadgeLabel}
              </h3>
            </div>
          </div>

          <div className="bg-white rounded-2xl overflow-hidden border border-[#E8E0D5] shadow-sm">
            <img
              src={getSafeImageUrl(branchMedia.interiorImage)}
              alt="التصميم الداخلي لركن القهوة والبار وبنك المكسرات بمحمصة حفصة"
              loading="lazy"
              decoding="async"
              className="w-full h-44 sm:h-72 object-cover"
            />
            <div className="p-3 sm:p-4">
              <h3 className="font-cairo font-extrabold text-xs sm:text-sm text-[#231710]">
                {storeZones[0]?.title || 'بنك المكسرات + ركن القهوة + خلية العسل'}
              </h3>
            </div>
          </div>
        </div>
        {/* 4 Store Pillars */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
          {storeZones.map((zone) => {
            const IconComp = renderAboutZoneIcon(zone.icon);
            return (
              <div
                key={zone.id}
                className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-6 border border-[#E8E0D5] space-y-2 sm:space-y-3"
              >
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] flex items-center justify-center text-[#231710]">
                  <IconComp className="w-4 h-4 stroke-[1.75]" />
                </div>
                <h3 className="font-cairo text-xs sm:text-base font-bold text-[#231710]">
                  {zone.title}
                </h3>
              </div>
            );
          })}
        </div>

        {/* Location, Contact & Interactive Map Card */}
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#E8E0D5] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-[#9A6836]">
                موقع الفرع ومواعيد العمل
              </span>
              <h2 className="font-cairo text-xl sm:text-2xl font-bold text-[#231710]">
                {settings?.address || 'مركز بني مزار — أمام مسجد الزراعيين مباشرة'}
              </h2>
            </div>

            <div className="space-y-2.5 text-sm text-[#5C4A3D]">
              <p className="flex items-center gap-2.5">
                <MapPin className="w-4 h-4 text-[#9A6836] shrink-0" />
                <span>{settings?.address || 'مركز بني مزار — أمام مسجد الزراعيين مباشرة'}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-[#9A6836] shrink-0" />
                <span>{settings?.workingHours || 'يومياً من 9 صباحاً حتى 2 بعد منتصف الليل'}</span>
              </p>
              <p className="flex items-center gap-2.5 tabular-nums">
                <Phone className="w-4 h-4 text-[#9A6836] shrink-0" />
                <span>خدمة العملاء والطلبات: {settings?.supportPhone || '01107677672'}</span>
              </p>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => trackPixelEvent('Contact', { source: 'about_page_whatsapp' })}
                className="bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] font-cairo font-bold text-xs sm:text-sm px-5 py-3 rounded-xl inline-flex items-center gap-2 transition"
              >
                <MessageCircle className="w-4 h-4 text-emerald-400" />
                <span>تواصل عبر واتساب</span>
              </a>
              <a
                href={facebookPageUrl}
                target="_blank"
                rel="noreferrer"
                className="bg-[#FFFDF9] hover:bg-[#F4EFE6] text-[#1877F2] border border-[#E8E0D5] font-cairo font-bold text-xs sm:text-sm px-5 py-3 rounded-xl inline-flex items-center gap-2 transition"
              >
                <span>صفحة فيسبوك الرسمية</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={resolveStoreGoogleMapsUrl(settings?.googleMapsUrl)}
                target="_blank"
                rel="noreferrer"
                className="bg-[#FAF6F0] hover:bg-[#F4EFE6] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs sm:text-sm px-5 py-3 rounded-xl inline-flex items-center gap-2 transition"
              >
                <span>خرائط جوجل</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <Link
                href="/shop"
                className="bg-white hover:bg-[#FAF6F0] text-[#5C4A3D] hover:text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs sm:text-sm px-4 py-3 rounded-xl transition"
              >
                تصفح المتجر
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl overflow-hidden border border-[#E8E0D5] h-64 sm:h-72 bg-[#FAF6F0]">
              <iframe
                title={`موقع ${storeName}`}
                src={STORE_GEO.embedMapsUrl}
                className="w-full h-full border-0"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
