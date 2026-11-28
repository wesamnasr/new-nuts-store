'use client';

import React from 'react';
import Link from 'next/link';
import { Wallet, MapPin, Clock, ArrowLeft, ExternalLink } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import {
  getCurrencySymbol,
  getResolvedFeatureFlags,
  getSafeImageUrl,
} from '@/lib/defaults';

export default function StoreBranchAndVipSection() {
  const { activeVipMember, storeData } = useStore();
  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const currency = getCurrencySymbol(settings);

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
      <div
        className={`grid grid-cols-1 ${
          featureFlags.enableVipWallet ? 'lg:grid-cols-2' : ''
        } gap-6`}
      >
        {/* 1. VIP Cashback Card */}
        {featureFlags.enableVipWallet && (
          <div className="bg-[#FFFDF9] rounded-card p-6 sm:p-8 border border-[#E6DDD0] shadow-card hover:border-[#C88A4B] transition-all duration-300 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-cairo font-extrabold text-[#9A6836] bg-[#F3ECE1] px-3.5 py-1.5 rounded-full border border-[#E6DDD0]">
                <Wallet className="w-4 h-4" />
                <span>محفظة ومكافآت العملاء VIP</span>
              </div>
              <h2 className="font-cairo text-xl sm:text-2xl font-black text-[#231710] leading-snug">
                استرد {settings?.vipCashbackPercent ?? 5}% كاش باك تلقائياً برقم هاتفك مع كل طلب
              </h2>
              <p className="text-sm text-[#5C493C] leading-relaxed">
                تُضاف النقاط إلى محفظتك الرقمية تلقائياً عند الشراء من الموقع أو كاشير الفرع، ويمكنك خصمها من قيمة طلبك القادم.
              </p>
            </div>

            <div className="pt-4 border-t border-[#EFE7DB] flex flex-wrap items-center justify-between gap-3">
              <div className="tabular-nums">
                <span className="text-xs text-[#5C493C] block">
                  {activeVipMember
                    ? `مرحباً ${activeVipMember.customerName}`
                    : 'مكافأة التسجيل الأولى'}
                </span>
                <span className="font-cairo text-base font-extrabold text-[#231710]">
                  {activeVipMember
                    ? `الرصيد المتاح: ${activeVipMember.pointsBalance} ${currency}`
                    : 'انضمام مجاني فوري برقم الموبايل'}
                </span>
              </div>

              <Link
                href="/vip"
                className="min-h-[46px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-sm px-6 py-2.5 rounded-control flex items-center gap-2 transition-all duration-200 active:scale-[0.98] shadow-subtle"
              >
                <span>
                  {activeVipMember ? 'عرض المحفظة' : 'استعلم عن محفظتك'}
                </span>
                <ArrowLeft className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}

        {/* 2. Branch Location Card */}
        <div className="bg-[#FFFDF9] rounded-card p-6 sm:p-8 border border-[#E6DDD0] shadow-card hover:border-[#C88A4B] transition-all duration-300 flex flex-col justify-between gap-5">
          <div className="flex flex-col sm:flex-row gap-4 items-start justify-between">
            <div className="space-y-2.5 flex-1">
              <div className="inline-flex items-center gap-2 text-xs font-cairo font-extrabold text-[#9A6836] bg-[#F3ECE1] px-3.5 py-1.5 rounded-full border border-[#E6DDD0]">
                <MapPin className="w-4 h-4" />
                <span>فرع محمصة حفصة — بني مزار</span>
              </div>
              <h2 className="font-cairo text-xl sm:text-2xl font-black text-[#231710] leading-snug">
                {settings?.address || 'مركز بني مزار — أمام مسجد الزراعيين مباشرة'}
              </h2>
              <p className="text-sm text-[#5C493C] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#9A6836] shrink-0" />
                <span>
                  {settings?.workingHours ||
                    'يومياً من 9 صباحاً حتى 2 بعد منتصف الليل'}
                </span>
              </p>
              <p className="text-xs sm:text-sm text-[#5C493C] leading-relaxed">
                توصيل فوري داخل بندر بني مزار (30 دقيقة) + دورية حفصة اليومية لقرى المركز (القيس، صندفا، بني علي، شلقام، أبشاق — 2 ظهراً و8 مساءً).
              </p>
            </div>
            <div className="w-full sm:w-32 h-28 sm:h-32 rounded-2xl overflow-hidden border border-[#E6DDD0] shrink-0 bg-[#F3ECE1]">
              <img
                src={getSafeImageUrl('/images/branch/store-exterior.webp')}
                alt="واجهة محمصة حفصة — بني مزار أمام مسجد الزراعيين"
                loading="lazy"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#EFE7DB] flex flex-wrap items-center gap-3">
            <a
              href={
                settings?.googleMapsUrl ||
                'https://maps.google.com/?q=28.5036,30.8004'
              }
              target="_blank"
              rel="noreferrer"
              className="min-h-[46px] bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] font-cairo font-extrabold text-sm px-5 py-2.5 rounded-control inline-flex items-center gap-2 transition-all duration-200 shadow-subtle"
            >
              <span>الموقع على الخريطة</span>
              <ExternalLink className="w-4 h-4" />
            </a>
            <Link
              href="/about"
              className="min-h-[46px] inline-flex items-center text-sm font-cairo font-bold text-[#5C493C] hover:text-[#231710] px-3 py-2.5 transition-colors"
            >
              جولة داخل المحل والتواصل
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
