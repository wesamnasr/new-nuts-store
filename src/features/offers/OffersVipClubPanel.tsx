'use client';

import React, { useMemo, useState } from 'react';
import { Crown, Scale, Search, Wallet } from 'lucide-react';
import type { StoreSettings, VipMember } from '@/types/store';

interface OffersVipClubPanelProps {
  vipMembers: VipMember[];
  settings: StoreSettings;
  currency: string;
}

export default function OffersVipClubPanel({
  vipMembers,
  settings,
  currency,
}: OffersVipClubPanelProps) {
  const [search, setSearch] = useState('');

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return vipMembers;
    return vipMembers.filter(
      (m) =>
        (m.customerName || m.name || '').toLowerCase().includes(q) ||
        (m.phone || '').includes(q) ||
        (m.membershipCode || '').toLowerCase().includes(q)
    );
  }, [vipMembers, search]);

  const totalBalance = useMemo(
    () => vipMembers.reduce((s, m) => s + (m.pointsBalance || 0), 0),
    [vipMembers]
  );

  const totalSpent = useMemo(
    () => vipMembers.reduce((s, m) => s + (m.totalSpent || 0), 0),
    [vipMembers]
  );

  const cashbackPct = settings.vipCashbackPercent ?? settings.vipCashbackPercentage ?? 5;
  const minThreshold = settings.vipMinOrderForCashback ?? 150;

  return (
    <div className="space-y-4">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#6B5644]">أعضاء نادي VIP المسجلين</div>
            <div className="font-cairo text-xl font-black text-[#231710] mt-0.5">
              {vipMembers.length.toLocaleString('ar-EG')} عضو
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 flex items-center justify-center">
            <Crown className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#6B5644]">إجمالي رصيد الكاش باك المستحق</div>
            <div className="font-cairo text-xl font-black text-emerald-700 mt-0.5">
              {totalBalance.toLocaleString('ar-EG')} {currency}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
            <Wallet className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-[#6B5644]">قاعدة الكاش باك النشطة</div>
            <div className="font-cairo text-base font-black text-[#231710] mt-0.5">
              {cashbackPct}% فوق {minThreshold} {currency}
            </div>
            <div className="text-[10px] text-[#6B5644]">
              إجمالي مشتريات الأعضاء: {totalSpent.toLocaleString('ar-EG')} {currency}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] text-[#9A6836] border border-[#E8E0D5] flex items-center justify-center">
            <Scale className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bg-[#FAF6F0] text-[#231710] rounded-2xl p-5 border border-[#E8E0D5] flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 bg-white text-[#231710] border border-[#E8E0D5] px-2.5 py-0.5 rounded-full text-[11px] font-bold">
              <Scale className="w-3.5 h-3.5 text-[#9A6836]" />
              <span>نظام الكاشير والميزان الموحد</span>
            </span>
            <h3 className="font-cairo text-base font-bold text-[#231710]">
              إضافة واستبدال رصيد VIP عبر نقطة البيع
            </h3>
            <p className="text-xs text-[#6B5644] leading-relaxed">
              تتم إضافة النقاط تلقائياً للعميل برقم الموبايل عند تخطي حد {minThreshold} {currency} في المتجر الإلكتروني أو شاشة الكاشير، ويمكن استبدالها مباشرة عند الدفع.
            </p>
          </div>

          <a
            href="/pos"
            className="w-full bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-extrabold text-xs py-3 px-4 rounded-xl text-center transition"
          >
            انتقال فوري لشاشة الكاشير والميزان (/pos)
          </a>
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E8E0D5] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-cairo text-sm font-extrabold text-[#231710]">
              دليل أعضاء نادي الولاء VIP ({filteredMembers.length})
            </h3>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالاسم أو رقم الموبايل..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl pr-8 pl-3 py-1.5 text-xs font-medium"
              />
            </div>
          </div>

          {filteredMembers.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 font-bold">
              لا يوجد أعضاء VIP مطابقين للبحث حالياً
            </div>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {filteredMembers.map((m) => (
                <div
                  key={m.phone}
                  className="p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
                >
                  <div>
                    <div className="font-extrabold text-[#231710]">
                      {m.customerName || m.name || 'عميل VIP'}{' '}
                      <span className="font-mono text-[#6B5644]" dir="ltr">({m.phone})</span>
                    </div>
                    <div className="text-[11px] text-[#6B5644]">
                      إجمالي المشتريات: {(m.totalSpent || 0).toLocaleString('ar-EG')} {currency} • عدد الطلبات: {m.ordersCount || 0}
                    </div>
                  </div>
                  <span className="bg-white text-emerald-700 border border-[#E8E0D5] px-3 py-1 rounded-full font-extrabold">
                    الرصيد: {(m.pointsBalance || 0).toLocaleString('ar-EG')} {currency}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
