'use client';

import React, { useMemo, useState } from 'react';
import { RefreshCw, Scale, Search, X } from 'lucide-react';
import type { DateRangePreset, FinancialSummaryReport } from '@/lib/financials';
import { buildUrlWithParams, updateUrlQueryParams } from '@/lib/url-sync';
import {
  AccountantReportSubTab,
  REPORT_GROUPS,
  ReportNavItem,
} from './accounting.constants';
import type { InventoryValuation, TodaySnapshot } from './accounting.metrics';

interface ReportsHubViewProps {
  report: FinancialSummaryReport;
  todaySnapshot: TodaySnapshot;
  inventoryValuation: InventoryValuation;
  productsCount: number;
  reportNavItems: ReportNavItem[];
  datePreset: DateRangePreset;
  setDatePreset: (preset: DateRangePreset) => void;
  customStart: string;
  setCustomStart: (val: string) => void;
  customEnd: string;
  setCustomEnd: (val: string) => void;
  periodScopeLabel: string;
  resetPagination: () => void;
  selectReportTab: (tabId: AccountantReportSubTab) => void;
  canMutate: boolean;
  onOpenInventoryModal: () => void;
  onRefreshNow: () => void;
  refreshing: boolean;
  lastSyncedAt: string;
  fmtMoney: (val: number) => string;
}

export default function ReportsHubView({
  report,
  todaySnapshot: _todaySnapshot,
  inventoryValuation,
  productsCount: _productsCount,
  reportNavItems,
  datePreset,
  setDatePreset,
  customStart,
  setCustomStart,
  customEnd,
  setCustomEnd,
  periodScopeLabel: _periodScopeLabel,
  resetPagination,
  selectReportTab,
  canMutate,
  onOpenInventoryModal,
  onRefreshNow,
  refreshing,
  lastSyncedAt: _lastSyncedAt,
  fmtMoney,
}: ReportsHubViewProps) {
  const [hubSearch, setHubSearch] = useState('');

  const filteredItemsByGroup = useMemo(() => {
    const q = hubSearch.trim().toLowerCase();
    return REPORT_GROUPS.map((grp) => {
      const items = reportNavItems.filter((item) => {
        if (item.group !== grp.id) return false;
        if (!q) return true;
        return item.label.toLowerCase().includes(q) || item.fullTitle.toLowerCase().includes(q);
      });
      return { ...grp, items };
    }).filter((g) => g.items.length > 0);
  }, [reportNavItems, hubSearch]);

  return (
    <section className="space-y-4 animate-fade-in">
      {/* Compact Header & Single-Row Summary Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs">
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-cairo text-sm sm:text-base font-black text-[#0F1E3A]">
              مركز التقارير
            </h2>
            <div className="inline-flex items-center bg-[#FAF6F0] p-0.5 rounded-xl border border-[#E8E0D5] gap-0.5">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'today', label: 'اليوم' },
                  { id: 'this_week', label: '7 أيام' },
                  { id: 'this_month', label: 'الشهر' },
                  { id: 'custom', label: 'مخصص' },
                ] as { id: DateRangePreset; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setDatePreset(p.id);
                    resetPagination();
                    updateUrlQueryParams({ range: p.id === 'all' ? null : p.id });
                  }}
                  className={`min-h-[30px] px-2.5 py-0.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    datePreset === p.id
                      ? 'bg-[#0F1E3A] text-white'
                      : 'text-[#6B5A4E] hover:text-[#0F1E3A]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {datePreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => {
                    setCustomStart(e.target.value);
                    resetPagination();
                  }}
                  className="min-h-[30px] px-2 py-0.5 rounded-lg border border-[#E8E0D5] bg-[#FAF6F0] text-[11px] font-bold text-[#231710] outline-none"
                />
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => {
                    setCustomEnd(e.target.value);
                    resetPagination();
                  }}
                  className="min-h-[30px] px-2 py-0.5 rounded-lg border border-[#E8E0D5] bg-[#FAF6F0] text-[11px] font-bold text-[#231710] outline-none"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-44 sm:w-52">
              <Search className="w-3.5 h-3.5 text-[#8A735E] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={hubSearch}
                onChange={(e) => setHubSearch(e.target.value)}
                placeholder="بحث عن تقرير..."
                className="w-full min-h-[32px] ps-8 pe-7 py-1 rounded-xl border border-[#E8E0D5] bg-[#FAF6F0]/70 focus:bg-white text-xs text-[#231710] placeholder:text-[#8A735E] outline-none focus:border-[#0F1E3A]"
              />
              {hubSearch && (
                <button
                  type="button"
                  onClick={() => setHubSearch('')}
                  className="absolute end-2 top-1/2 -translate-y-1/2 text-[#8A735E] hover:text-[#231710] cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onRefreshNow}
              disabled={refreshing}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#0F1E3A] ${refreshing ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>

            <button
              type="button"
              onClick={onOpenInventoryModal}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02f] text-[#231710] font-cairo font-extrabold text-xs transition cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>{canMutate ? 'الجرد والتسوية' : 'دفتر الجرد'}</span>
            </button>
          </div>
        </div>

        {/* Single-Row Financial Summary Strip */}
        <div className="px-4 py-2 bg-[#FAF6F0]/70 border-t border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs tabular-nums">
          <span className="text-[#6B5A4E]">
            المبيعات: <strong className="text-[#231710]">{fmtMoney(report.totalRevenue)}</strong>
          </span>
          <span className="text-[#6B5A4E]">
            صافي الربح:{' '}
            <strong className={report.netOperatingProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
              {fmtMoney(report.netOperatingProfit)}
            </strong>
          </span>
          <span className="text-[#6B5A4E]">
            الخزينة: <strong className="text-emerald-700">{fmtMoney(report.treasuryLiquidity)}</strong>
          </span>
          <span className="text-[#6B5A4E]">
            المخزون: <strong className="text-[#231710]">{fmtMoney(inventoryValuation.totalWholesaleValue)}</strong>
          </span>
          <span className="text-[#6B5A4E]">
            ذمم الموردين: <strong className="text-amber-800">{fmtMoney(report.supplierPayablesTotal)}</strong>
          </span>
        </div>
      </div>

      {/* Closed Dark-Navy Compact Report Cards */}
      {filteredItemsByGroup.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-6 text-center space-y-2">
          <p className="text-xs font-bold text-[#231710]">لا يوجد تقرير مطابق لـ «{hubSearch}»</p>
          <button
            type="button"
            onClick={() => setHubSearch('')}
            className="text-xs font-bold text-[#0F1E3A] underline cursor-pointer"
          >
            إظهار الكل
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItemsByGroup.map((group) => (
            <div key={group.id} className="space-y-2">
              <h3 className="font-cairo text-xs font-black text-[#0F1E3A] px-1">
                {group.title}
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.id}
                      href={buildUrlWithParams('/admin', {
                        tab: 'accounting_portal',
                        subtab: item.id,
                      })}
                      onClick={(e) => {
                        e.preventDefault();
                        selectReportTab(item.id);
                      }}
                      className="group flex items-center justify-between gap-2 rounded-xl bg-[#0F1E3A] hover:bg-[#172E54] border border-[#1E3A64] px-3 py-3 text-white shadow-xs hover:shadow-md transition-all cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="w-4 h-4 text-[#D4AF37] shrink-0" />
                        <span className="font-cairo text-xs font-bold text-white truncate">
                          {item.label}
                        </span>
                      </span>
                      {item.count !== undefined && (
                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-white/15 text-white tabular-nums shrink-0">
                          {item.count}
                        </span>
                      )}
                    </a>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
