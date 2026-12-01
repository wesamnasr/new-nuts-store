'use client';

import React, { useState, type JSX } from 'react';
import { ChevronDown, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';

export interface FilterToolbarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  activeFiltersCount?: number;
  onResetFilters?: () => void;
  primarySlot?: React.ReactNode;
  actionsSlot?: React.ReactNode;
  advancedChildren?: React.ReactNode;
  defaultAdvancedOpen?: boolean;
  className?: string;
}

export function FilterToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'ابحث بالاسم أو الكود أو الرقم...',
  activeFiltersCount = 0,
  onResetFilters,
  primarySlot,
  actionsSlot,
  advancedChildren,
  defaultAdvancedOpen = false,
  className = '',
}: FilterToolbarProps): JSX.Element {
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(defaultAdvancedOpen);
  const showReset = Boolean(
    onResetFilters && (activeFiltersCount > 0 || searchValue.trim().length > 0)
  );

  return (
    <div
      dir="rtl"
      className={`rounded-xl border border-slate-200 bg-white p-3 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[210px]">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full min-h-[40px] ps-9 pe-9 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-xs font-semibold focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
          {searchValue.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="مسح البحث"
              className="absolute end-1.5 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {primarySlot && (
          <div className="flex flex-wrap items-center gap-2">{primarySlot}</div>
        )}

        {advancedChildren && (
          <button
            type="button"
            onClick={() => setAdvancedOpen((prev) => !prev)}
            aria-expanded={advancedOpen}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              advancedOpen || activeFiltersCount > 0
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-blue-700" />
            <span>فلاتر متقدمة</span>
            {activeFiltersCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-blue-700 text-white text-[11px] font-bold tabular-nums">
                {activeFiltersCount}
              </span>
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                advancedOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}

        {showReset && onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>إعادة ضبط</span>
          </button>
        )}

        {actionsSlot && (
          <div className="flex flex-wrap items-center gap-2 ms-auto">
            {actionsSlot}
          </div>
        )}
      </div>

      {advancedChildren && advancedOpen && (
        <div className="pt-3 border-t border-[var(--theme-border)]">
          {advancedChildren}
        </div>
      )}
    </div>
  );
}

export default FilterToolbar;
