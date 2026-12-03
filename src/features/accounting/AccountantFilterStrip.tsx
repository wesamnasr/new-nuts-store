'use client';

import React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import type { DateRangePreset } from '@/lib/financials';
import { updateUrlQueryParams } from '@/lib/url-sync';
import type { AccountantReportSubTab, ReportNavItem } from './accounting.constants';

interface AccountantFilterStripProps {
  activeSubTab: AccountantReportSubTab;
  currentTabInfo: ReportNavItem;
  datePreset: DateRangePreset;
  customStart: string;
  setCustomStart: (val: string) => void;
  customEnd: string;
  setCustomEnd: (val: string) => void;
  channelFilter: 'all' | 'pos' | 'online';
  setChannelFilter: (val: 'all' | 'pos' | 'online') => void;
  paymentFilter: 'all' | 'cod' | 'instapay' | 'vodafone_cash' | 'vip_wallet';
  setPaymentFilter: (val: 'all' | 'cod' | 'instapay' | 'vodafone_cash' | 'vip_wallet') => void;
  statusFilter: 'all' | 'completed' | 'pending' | 'cancelled';
  setStatusFilter: (val: 'all' | 'completed' | 'pending' | 'cancelled') => void;
  marginStockFilter: 'all' | 'low' | 'out';
  setMarginStockFilter: (val: 'all' | 'low' | 'out') => void;
  marginTierFilter: 'all' | 'high' | 'low';
  setMarginTierFilter: (val: 'all' | 'high' | 'low') => void;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  activeFiltersCount: number;
  resetPagination: () => void;
  resetAllFilters: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

export default function AccountantFilterStrip({
  activeSubTab,
  currentTabInfo,
  datePreset,
  customStart,
  setCustomStart,
  customEnd,
  setCustomEnd,
  channelFilter,
  setChannelFilter,
  paymentFilter,
  setPaymentFilter,
  statusFilter,
  setStatusFilter,
  marginStockFilter,
  setMarginStockFilter,
  marginTierFilter,
  setMarginTierFilter,
  searchQuery,
  setSearchQuery,
  activeFiltersCount,
  resetPagination,
  resetAllFilters,
  searchInputRef,
}: AccountantFilterStripProps) {
  return (
    <div className="px-4 py-2 bg-[#FAF6F0]/55 border-b border-[#E8E0D5] flex flex-wrap items-center gap-2">
      {datePreset === 'custom' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-[#6B5A4E]">من:</span>
          <input
            type="date"
            value={customStart}
            onChange={(e) => {
              setCustomStart(e.target.value);
              resetPagination();
            }}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E8E0D5] bg-white text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
          />
          <span className="text-[11px] font-bold text-[#6B5A4E]">إلى:</span>
          <input
            type="date"
            value={customEnd}
            onChange={(e) => {
              setCustomEnd(e.target.value);
              resetPagination();
            }}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#E8E0D5] bg-white text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
          />
        </div>
      )}

      {currentTabInfo.supportsSearch && (
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#8A735E] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              resetPagination();
            }}
            placeholder={
              activeSubTab === 'margins'
                ? 'ابحث باسم الصنف أو المنشأ...'
                : activeSubTab === 'shifts'
                  ? 'ابحث برقم الوردية أو اسم الكاشير...'
                  : activeSubTab === 'supply'
                    ? 'ابحث برقم فاتورة التوريد أو المورد أو الصنف...'
                    : activeSubTab === 'expenses'
                      ? 'ابحث ببند المصروف أو الملاحظة...'
                      : 'بحث سريع برقم الفاتورة، العميل، أو الصنف...'
            }
            className="w-full min-h-[34px] ps-8 pe-3 py-1 rounded-lg border border-[#E8E0D5] bg-white text-xs font-medium text-[#231710] placeholder:text-[#8A735E] focus:outline-none focus:border-[#231710]"
          />
        </div>
      )}

      {(activeSubTab === 'channels' || activeSubTab === 'daily_income') && (
        <>
          <select
            value={channelFilter}
            onChange={(e) => {
              const next = e.target.value as 'all' | 'pos' | 'online';
              setChannelFilter(next);
              resetPagination();
              updateUrlQueryParams({ channel: next === 'all' ? null : next });
            }}
            className="min-h-[34px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          >
            <option value="all">كل القنوات</option>
            <option value="pos">كاشير الفرع فقط</option>
            <option value="online">المتجر الأونلاين فقط</option>
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => {
              const next = e.target.value as any;
              setPaymentFilter(next);
              resetPagination();
              updateUrlQueryParams({ pay: next === 'all' ? null : next });
            }}
            className="min-h-[34px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          >
            <option value="all">كل طرق الدفع</option>
            <option value="cod">نقدي وعند الاستلام</option>
            <option value="instapay">إنستا باي</option>
            <option value="vodafone_cash">فودافون كاش</option>
            <option value="vip_wallet">محفظة VIP</option>
          </select>
        </>
      )}

      {(activeSubTab === 'channels' || activeSubTab === 'shifts' || activeSubTab === 'supply') && (
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as any);
            resetPagination();
          }}
          className="min-h-[34px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
        >
          <option value="all">كل الحالات</option>
          <option value="completed">مكتملة / معتمدة / مغلقة</option>
          <option value="pending">جارية / معلقة / مفتوحة</option>
          <option value="cancelled">ملغاة / مرفوضة</option>
        </select>
      )}

      {activeSubTab === 'margins' && (
        <>
          <select
            value={marginStockFilter}
            onChange={(e) => {
              setMarginStockFilter(e.target.value as 'all' | 'low' | 'out');
              resetPagination();
            }}
            className="min-h-[34px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          >
            <option value="all">المخزون: الكل</option>
            <option value="low">نواقص حرجة (≤ 5)</option>
            <option value="out">أصناف نافدة (0)</option>
          </select>

          <select
            value={marginTierFilter}
            onChange={(e) => {
              setMarginTierFilter(e.target.value as 'all' | 'high' | 'low');
              resetPagination();
            }}
            className="min-h-[34px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          >
            <option value="all">الهامش: الكل</option>
            <option value="high">هامش مرتفع (≥ 20%)</option>
            <option value="low">هامش منخفض (&lt; 15%)</option>
          </select>
        </>
      )}

      {(activeFiltersCount > 0 || searchQuery.trim().length > 0) && (
        <button
          type="button"
          onClick={resetAllFilters}
          className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#6B5A4E] hover:text-[#231710] transition cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>إعادة ضبط</span>
        </button>
      )}
    </div>
  );
}
