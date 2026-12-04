'use client';

import React from 'react';
import {
  ArrowRight,
  Calculator,
  LayoutGrid,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  RefreshCw,
  Scale,
} from 'lucide-react';
import ExportMenu from '@/components/ui/ExportMenu';
import type { DateRangePreset } from '@/lib/financials';
import { buildUrlWithParams, updateUrlQueryParams } from '@/lib/url-sync';
import {
  AccountantDisplayMode,
  AccountantReportSubTab,
  AccountantReportView,
  AccountantTableDensity,
  REPORT_GROUPS,
  ReportNavItem,
} from './accounting.constants';
import AccountantFilterStrip from './AccountantFilterStrip';

export interface ExportMenuItemConfig {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  onClick: () => void;
}

interface AccountantShellChromeProps {
  activeSubTab: AccountantReportSubTab;
  displayMode: AccountantDisplayMode;
  setDisplayMode: (mode: AccountantDisplayMode) => void;
  tableDensity: AccountantTableDensity;
  setTableDensity: (density: AccountantTableDensity) => void;
  directoryOpen: boolean;
  setDirectoryOpen: (open: boolean) => void;
  setShowInventoryModal: (open: boolean) => void;
  canMutate: boolean;
  datePreset: DateRangePreset;
  setDatePreset: (preset: DateRangePreset) => void;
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
  reportNavItems: ReportNavItem[];
  currentTabInfo: ReportNavItem;
  selectReportTab: (tabId: AccountantReportView) => void;
  onBackToHub: () => void;
  onRefreshNow?: () => void;
  refreshing?: boolean;
  lastSyncedAt?: string;
  handlePrintCurrentReport: () => void;
  exportMenuItems: ExportMenuItemConfig[];
  reportSheetRef: React.RefObject<HTMLDivElement | null>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  children: React.ReactNode;
}

export default function AccountantShellChrome(props: AccountantShellChromeProps) {
  const {
    activeSubTab,
    tableDensity,
    setTableDensity,
    directoryOpen,
    setDirectoryOpen,
    setShowInventoryModal,
    datePreset,
    setDatePreset,
    resetPagination,
    reportNavItems,
    currentTabInfo,
    selectReportTab,
    onBackToHub,
    onRefreshNow,
    refreshing = false,
    handlePrintCurrentReport,
    exportMenuItems,
    reportSheetRef,
    children,
  } = props;

  const showContextualFilterBar = Boolean(
    currentTabInfo.supportsSearch || datePreset === 'custom'
  );

  return (
    <section className="bg-white rounded-2xl border border-[#E8E0D5] overflow-x-clip flex flex-col lg:flex-row lg:items-start min-h-[calc(100vh-110px)]">
      {/* Collapsible Slim Reports Directory */}
      {directoryOpen && (
        <aside className="w-full lg:w-[210px] shrink-0 lg:sticky lg:top-16 lg:self-start lg:h-[calc(100vh-84px)] lg:max-h-[calc(100vh-84px)] overflow-hidden lg:rounded-r-2xl bg-[#FAF6F0]/80 border-b lg:border-b-0 lg:border-l border-[#E8E0D5] flex flex-col justify-between">
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="shrink-0 px-3 py-2.5 border-b border-[#E8E0D5] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Calculator className="w-3.5 h-3.5 text-[#0F1E3A] shrink-0" />
                <span className="text-xs font-black text-[#0F1E3A] truncate">فهرس التقارير</span>
              </div>
              <button
                type="button"
                onClick={() => setDirectoryOpen(false)}
                title="طي الفهرس"
                className="p-1 rounded-lg text-[#6B5A4E] hover:text-[#0F1E3A] hover:bg-white transition cursor-pointer"
              >
                <PanelRightClose className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 min-h-0 p-2 space-y-2.5 overflow-y-auto">
              <button
                type="button"
                onClick={onBackToHub}
                className="min-h-[34px] w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02f] text-[#231710] font-cairo font-extrabold text-xs transition cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>مركز التقارير</span>
              </button>

              {REPORT_GROUPS.map((grp) => {
                const items = reportNavItems.filter((item) => item.group === grp.id);
                return (
                  <div key={grp.id} className="space-y-0.5">
                    <div className="px-2 py-0.5 text-[10px] font-black text-[#8A735E]">
                      {grp.title}
                    </div>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeSubTab === item.id;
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
                          className={`min-h-[32px] w-full flex items-center justify-between gap-1.5 px-2.5 py-1 rounded-lg text-xs transition cursor-pointer ${
                            isActive
                              ? 'bg-[#0F1E3A] text-white font-bold'
                              : 'text-[#231710] hover:bg-white font-medium'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-[#D4AF37]' : 'text-[#8A735E]'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.count !== undefined && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-bold tabular-nums shrink-0 ${
                                isActive
                                  ? 'bg-white/15 text-white'
                                  : 'bg-white text-[#6B5A4E] border border-[#E8E0D5]'
                              }`}
                            >
                              {item.count}
                            </span>
                          )}
                        </a>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
          </div>

          <div className="shrink-0 p-2 border-t border-[#E8E0D5] bg-[#FAF6F0]">
            <button
              type="button"
              onClick={() => setShowInventoryModal(true)}
              className="w-full min-h-[34px] flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-xl bg-white hover:bg-[#0F1E3A] text-[#0F1E3A] hover:text-white border border-[#E8E0D5] font-bold text-xs transition cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">الجرد والتسوية</span>
            </button>
          </div>
        </aside>
      )}

      {/* Focused Report Table Sheet */}
      <div className="flex-1 min-w-0 w-full bg-white flex flex-col lg:rounded-l-2xl">
        {/* Compact Single Header Bar */}
        <header className="px-4 py-2.5 bg-[#FAF6F0]/70 border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToHub}
              className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02f] text-[#231710] font-cairo font-extrabold text-xs transition cursor-pointer shrink-0"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>مركز التقارير</span>
            </button>

            {!directoryOpen && (
              <button
                type="button"
                onClick={() => setDirectoryOpen(true)}
                title="إظهار الفهرس"
                className="min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-[#F3ECE1] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer shrink-0"
              >
                <PanelRightOpen className="w-3.5 h-3.5 text-[#0F1E3A]" />
              </button>
            )}

            <h2 className="font-cairo text-sm sm:text-base font-black text-[#0F1E3A] truncate">
              {currentTabInfo.label}
            </h2>

            <select
              id="quick-report-switcher"
              value={activeSubTab}
              onChange={(e) => selectReportTab(e.target.value as AccountantReportSubTab)}
              aria-label="الانتقال السريع بين التقارير"
              className="hidden xl:block min-h-[30px] max-w-[200px] bg-white border border-[#E8E0D5] rounded-lg px-2 py-0.5 text-[11px] font-bold text-[#231710] outline-none cursor-pointer"
            >
              {REPORT_GROUPS.map((grp) => (
                <optgroup key={grp.id} label={grp.title}>
                  {reportNavItems
                    .filter((item) => item.group === grp.id)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center bg-white p-0.5 rounded-lg border border-[#E8E0D5] gap-0.5">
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
                  className={`min-h-[28px] px-2 py-0.5 rounded text-[11px] font-bold transition cursor-pointer ${
                    datePreset === p.id
                      ? 'bg-[#0F1E3A] text-white'
                      : 'text-[#6B5A4E] hover:text-[#0F1E3A]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {currentTabInfo.supportsViewToggle && (
              <div className="hidden md:inline-flex items-center bg-white p-0.5 rounded-lg border border-[#E8E0D5] gap-0.5">
                {(
                  [
                    { id: 'compact' as const, label: 'مضغوط' },
                    { id: 'normal' as const, label: 'قياسي' },
                  ]
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setTableDensity(d.id)}
                    className={`min-h-[28px] px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                      tableDensity === d.id
                        ? 'bg-[#0F1E3A] text-white'
                        : 'text-[#6B5A4E] hover:text-[#0F1E3A]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            )}

            {onRefreshNow && (
              <button
                type="button"
                onClick={onRefreshNow}
                disabled={refreshing}
                title="تحديث"
                className="min-h-[30px] inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-[#F3ECE1] border border-[#E8E0D5] text-[11px] font-bold text-[#231710] transition cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#0F1E3A] ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintCurrentReport}
              className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#F3ECE1] border border-[#E8E0D5] text-[11px] font-bold text-[#231710] transition cursor-pointer"
              title="طباعة التقرير"
            >
              <Printer className="w-3.5 h-3.5 text-[#0F1E3A]" />
              <span className="hidden sm:inline">طباعة</span>
            </button>

            <ExportMenu label="تصدير ▾" items={exportMenuItems} />
          </div>
        </header>

        {showContextualFilterBar && <AccountantFilterStrip {...props} />}

        <div
          ref={reportSheetRef}
          className={`flex-1 min-w-0 p-3.5 sm:p-4 bg-white space-y-3.5 acct-density-${tableDensity}`}
        >
          {children}
        </div>
      </div>
    </section>
  );
}
