'use client';

import React from 'react';
import {
  Calculator,
  LayoutGrid,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  Scale,
  Table as TableIcon,
} from 'lucide-react';
import ExportMenu from '@/components/ui/ExportMenu';
import type { DateRangePreset } from '@/lib/financials';
import { buildUrlWithParams, updateUrlQueryParams } from '@/lib/url-sync';
import {
  AccountantDisplayMode,
  AccountantReportSubTab,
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
  selectReportTab: (tabId: AccountantReportSubTab) => void;
  handlePrintCurrentReport: () => void;
  exportMenuItems: ExportMenuItemConfig[];
  reportSheetRef: React.RefObject<HTMLDivElement | null>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  children: React.ReactNode;
}

export default function AccountantShellChrome(props: AccountantShellChromeProps) {
  const {
    activeSubTab,
    displayMode,
    setDisplayMode,
    tableDensity,
    setTableDensity,
    directoryOpen,
    setDirectoryOpen,
    setShowInventoryModal,
    canMutate,
    datePreset,
    setDatePreset,
    resetPagination,
    reportNavItems,
    currentTabInfo,
    selectReportTab,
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
      {/* RIGHT COLUMN: SLIM COLLAPSIBLE 4-GROUP REPORTS DIRECTORY */}
      {directoryOpen && (
        <aside className="w-full lg:w-[215px] xl:w-[225px] shrink-0 lg:sticky lg:top-16 lg:self-start lg:h-[calc(100vh-84px)] lg:max-h-[calc(100vh-84px)] overflow-hidden lg:rounded-r-2xl bg-[#FAF6F0]/80 border-b lg:border-b-0 lg:border-l border-[#E8E0D5] flex flex-col justify-between">
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="shrink-0 px-3.5 py-2.5 border-b border-[#E8E0D5] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Calculator className="w-4 h-4 text-[#9A6836] shrink-0" />
                <span className="text-xs font-black text-[#231710] truncate">فهرس التقارير</span>
              </div>
              <button
                type="button"
                onClick={() => setDirectoryOpen(false)}
                title="طي فهرس التقارير لتوسيع الجدول"
                className="p-1.5 rounded-lg text-[#6B5A4E] hover:text-[#231710] hover:bg-white border border-transparent hover:border-[#E8E0D5] transition cursor-pointer"
              >
                <PanelRightClose className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 min-h-0 p-2.5 space-y-3 overflow-y-auto">
              {REPORT_GROUPS.map((grp) => {
                const items = reportNavItems.filter((item) => item.group === grp.id);
                return (
                  <div key={grp.id} className="space-y-0.5">
                    <div className="px-2 py-1 text-[11px] font-black text-[#8A735E] tracking-tight">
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
                            subtab: item.id === 'executive_pnl' ? null : item.id,
                          })}
                          onClick={(e) => {
                            e.preventDefault();
                            selectReportTab(item.id);
                          }}
                          className={`min-h-[34px] w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                            isActive
                              ? 'bg-[#231710] text-white font-bold shadow-subtle'
                              : 'text-[#231710] hover:bg-white font-medium'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-[#D4AF37]' : 'text-[#8A735E]'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.count !== undefined && (
                            <span
                              className={`text-[11px] px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0 ${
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

          <div className="shrink-0 p-2.5 border-t border-[#E8E0D5] bg-[#FAF6F0]">
            <button
              type="button"
              onClick={() => setShowInventoryModal(true)}
              className="w-full min-h-[36px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#231710] text-[#231710] hover:text-white border border-[#E8E0D5] font-bold text-xs transition cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">دفتر تسويات وهالك الجرد</span>
            </button>
          </div>
        </aside>
      )}

      {/* LEFT COLUMN: FOCUSED CLEAN WHITE ACCOUNTING REPORT SHEET */}
      <div className="flex-1 min-w-0 w-full bg-white flex flex-col lg:rounded-l-2xl">
        {/* FULL-WIDTH HORIZONTAL REPORT SWITCHER STRIP */}
        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {reportNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSubTab === item.id;
            return (
              <a
                key={item.id}
                href={buildUrlWithParams('/admin', {
                  tab: 'accounting_portal',
                  subtab: item.id === 'executive_pnl' ? null : item.id,
                })}
                onClick={(e) => {
                  e.preventDefault();
                  selectReportTab(item.id);
                }}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs whitespace-nowrap shrink-0 transition cursor-pointer border ${
                  isActive
                    ? 'bg-blue-700 text-white border-blue-700 font-extrabold shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900 font-semibold'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`}
                />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold tabular-nums ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </a>
            );
          })}
        </div>

        {/* SINGLE SLIM CONTEXTUAL REPORT COMMAND BAR */}
        <header className="px-4 py-2.5 bg-white border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {!directoryOpen && (
              <button
                type="button"
                onClick={() => setDirectoryOpen(true)}
                title="إظهار فهرس التقارير"
                className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer shrink-0"
              >
                <PanelRightOpen className="w-3.5 h-3.5 text-[#9A6836]" />
                <span>الفهرس</span>
              </button>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-[#231710] truncate">
                  {currentTabInfo.fullTitle}
                </h2>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#FAF6F0] text-[#6B5A4E] border border-[#E8E0D5] shrink-0">
                  {canMutate ? 'مراجعة وتحكم' : 'تدقيق مالي'}
                </span>
              </div>
              <p className="text-[11px] text-[#6B5A4E] truncate hidden sm:block">
                {currentTabInfo.description}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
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
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    datePreset === p.id
                      ? 'bg-[#231710] text-white'
                      : 'text-[#6B5A4E] hover:text-[#231710]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {currentTabInfo.supportsViewToggle && displayMode !== 'cards' && (
              <div
                title="التحكم في كثافة صفوف الجداول للمراجعة السريعة"
                className="hidden sm:inline-flex items-center bg-[#FAF6F0] p-0.5 rounded-xl border border-[#E8E0D5] gap-0.5"
              >
                {(
                  [
                    { id: 'compact' as const, label: 'مضغوط' },
                    { id: 'normal' as const, label: 'قياسي' },
                    { id: 'relaxed' as const, label: 'مريح' },
                  ]
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setTableDensity(d.id)}
                    className={`min-h-[30px] px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      tableDensity === d.id
                        ? 'bg-[#231710] text-white'
                        : 'text-[#6B5A4E] hover:text-[#231710]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            )}

            {currentTabInfo.supportsViewToggle && (
              <div className="inline-flex items-center bg-[#FAF6F0] p-0.5 rounded-xl border border-[#E8E0D5] gap-0.5">
                <button
                  type="button"
                  onClick={() => setDisplayMode('table')}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                    displayMode !== 'cards'
                      ? 'bg-[#231710] text-white'
                      : 'text-[#6B5A4E] hover:text-[#231710]'
                  }`}
                >
                  <TableIcon className="w-3 h-3" />
                  <span>جدول</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('cards')}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                    displayMode === 'cards'
                      ? 'bg-[#231710] text-white'
                      : 'text-[#6B5A4E] hover:text-[#231710]'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>بطاقات</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handlePrintCurrentReport}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer"
              title="طباعة التقرير الحالي بصيغة A4 منظمة"
            >
              <Printer className="w-3.5 h-3.5 text-[#9A6836]" />
              <span className="hidden sm:inline">طباعة</span>
            </button>

            <ExportMenu label="تصدير ▾" items={exportMenuItems} />
          </div>
        </header>

        {showContextualFilterBar && <AccountantFilterStrip {...props} />}

        <div
          ref={reportSheetRef}
          className={`flex-1 min-w-0 p-4 sm:p-5 bg-white space-y-5 acct-density-${tableDensity}`}
        >
          {children}
        </div>
      </div>
    </section>
  );
}
