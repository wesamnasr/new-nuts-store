'use client';

import React from 'react';
import Link from 'next/link';
import { Wallet, MapPin, Clock, ArrowLeft, ExternalLink } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import {
  getCurrencySymbol,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getSafeImageUrl,
} from '@/lib/defaults';
import { getResolvedBranchMedia } from '@/lib/dynamic-storefront';

export default function StoreBranchAndVipSection() {
  const { activeVipMember, storeData } = useStore();
  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const pageContent = getResolvedPageContent(settings);
  const isVipEnabled =
    featureFlags.enableVipWallet && pageContent.enableVipWallet !== false;
  const currency = getCurrencySymbol(settings);
  const branchMedia = getResolvedBranchMedia(settings);

  return (
    <section className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8">
      <div
        className={`grid grid-cols-1 ${
          isVipEnabled ? 'lg:grid-cols-2' : ''
        } gap-3 sm:gap-6`}
      >
        {/* 1. VIP Cashback Card */}
        {isVipEnabled && (
          <div className="bg-[#FFFDF9] rounded-xl sm:rounded-card p-3.5 sm:p-8 border border-[#E6DDD0] shadow-card hover:border-[#C88A4B] transition-all duration-300 flex flex-col justify-between gap-3 sm:gap-6">
            <div className="space-y-2 sm:space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-cairo font-extrabold text-[#9A6836] bg-[#F3ECE1] px-3 py-1 rounded-full border border-[#E6DDD0]">
                <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>محفظة ومكافآت العملاء VIP</span>
              </div>
              <h2 className="font-cairo text-base sm:text-2xl font-black text-[#231710] leading-snug">
                استرد {settings?.vipCashbackPercent ?? 5}% كاش باك تلقائياً برقم هاتفك
              </h2>
            </div>

            <div className="pt-2.5 sm:pt-4 border-t border-[#EFE7DB] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
              <div className="tabular-nums">
                <span className="font-cairo text-sm sm:text-base font-extrabold text-[#231710]">
                  {activeVipMember
                    ? `الرصيد المتاح: ${activeVipMember.pointsBalance} ${currency}`
                    : 'انضمام مجاني فوري برقم الموبايل'}
                </span>
              </div>

              <Link
                href="/vip"
                className="min-h-[36px] sm:min-h-[46px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-xs sm:text-sm px-4 sm:px-6 py-2 sm:py-2.5 rounded-control flex items-center gap-1.5 sm:gap-2 transition-all duration-200 active:scale-[0.98] shadow-subtle"
              >
                <span>
                  {activeVipMember ? 'عرض المحفظة' : 'استعلم عن محفظتك'}
                </span>
                <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </Link>
            </div>
          </div>
        )}

        {/* 2. Branch Location Card */}
        <div className="bg-[#FFFDF9] rounded-xl sm:rounded-card p-3.5 sm:p-8 border border-[#E6DDD0] shadow-card hover:border-[#C88A4B] transition-all duration-300 flex flex-col justify-between gap-3 sm:gap-5">
          <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 items-start justify-between">
            <div className="space-y-2 flex-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-cairo font-extrabold text-[#9A6836] bg-[#F3ECE1] px-3 py-1 rounded-full border border-[#E6DDD0]">
                <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>{branchMedia.branchBadgeLabel}</span>
              </div>
              <h2 className="font-cairo text-base sm:text-2xl font-black text-[#231710] leading-snug">
                {settings?.address ||
                  'مركز بني مزار، المنيا — أمام مسجد ومجمع الزراعيين مباشرة'}
              </h2>
              <p className="text-xs sm:text-sm text-[#5C493C] flex items-center gap-1.5 sm:gap-2">
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9A6836] shrink-0" />
                <span>
                  {settings?.workingHours ||
                    'يومياً من 9 صباحاً حتى 2 بعد منتصف الليل'}
                </span>
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-1 gap-2 w-full sm:w-36 shrink-0">
              <div className="h-20 sm:h-[76px] rounded-xl sm:rounded-2xl overflow-hidden border border-[#E6DDD0] bg-[#F3ECE1]">
                <img
                  src={getSafeImageUrl(branchMedia.exteriorImage)}
                  alt="واجهة محمصة حفصة للبن والمكسرات"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                />
              </div>
              <div className="h-20 sm:h-[76px] rounded-xl sm:rounded-2xl overflow-hidden border border-[#E6DDD0] bg-[#F3ECE1]">
                <img
                  src={getSafeImageUrl(branchMedia.interiorImage)}
                  alt="داخل فرع محمصة حفصة للبن والمكسرات"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                />
              </div>
            </div>
          </div>

          <div className="pt-2.5 sm:pt-4 border-t border-[#EFE7DB] flex flex-wrap items-center gap-2 sm:gap-3">
            <a
              href={
                settings?.googleMapsUrl ||
                'https://maps.google.com/?q=28.5036,30.8004'
              }
              target="_blank"
              rel="noreferrer"
              className="min-h-[36px] sm:min-h-[46px] bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] font-cairo font-extrabold text-xs sm:text-sm px-4 sm:px-5 py-2 sm:py-2.5 rounded-control inline-flex items-center gap-1.5 sm:gap-2 transition-all duration-200 shadow-subtle"
            >
              <span>الموقع على الخريطة</span>
              <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </a>
            <Link
              href="/about"
              className="min-h-[36px] sm:min-h-[46px] inline-flex items-center text-xs sm:text-sm font-cairo font-bold text-[#5C493C] hover:text-[#231710] px-2.5 sm:px-3 py-2 transition-colors"
            >
              جولة داخل المحل والتواصل
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
