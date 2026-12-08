'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CustomExpenseCategory,
  PosExpense,
  PosShift,
  StoreSettings,
} from '@/types/store';
import { type DateRangePreset, filterItemsByDateRange } from '@/lib/financials';
import { fetchErpModulesSnapshot, saveErpCollection } from '@/features/hr-delivery/erp-collections.api';
import SupermarketReceiptModal from '@/components/SupermarketReceiptModal';
import { computeExpenseCategoryCards } from './accounting.metrics';
import { TABLE_PAGE_SIZE } from './accounting.constants';
import ExpenseCategoriesManager from './ExpenseCategoriesManager';
import ExpensesLedgerTab from './ExpensesLedgerTab';

interface AccountingExpensesHubPanelProps {
  posExpenses: PosExpense[];
  posShifts?: PosShift[];
  settings?: StoreSettings;
  initialExpenseCategories?: CustomExpenseCategory[];
  currency: string;
  canRecord: boolean;
  canAdminister: boolean;
  onRefreshStore: () => void;
  showToast: (title: string, subtitle?: string) => void;
}

export default function AccountingExpensesHubPanel({
  posExpenses,
  posShifts = [],
  settings,
  initialExpenseCategories = [],
  currency,
  canRecord,
  canAdminister,
  onRefreshStore,
  showToast,
}: AccountingExpensesHubPanelProps) {
  const [categories, setCategories] = useState<CustomExpenseCategory[]>(initialExpenseCategories);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [page, setPage] = useState(1);
  const [datePreset, setDatePreset] = useState<DateRangePreset>('this_month');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'accounting' | 'pos_shift'>('all');
  const [showCategoriesPanel, setShowCategoriesPanel] = useState(false);
  const [printedExpense, setPrintedExpense] = useState<PosExpense | null>(null);

  const loadCategories = useCallback(async () => {
    const res = await fetchErpModulesSnapshot();
    if (res.ok && res.data) {
      setCategories(res.data.expenseCategories);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    if (initialExpenseCategories.length > 0 && categories.length === 0) {
      setCategories(initialExpenseCategories);
    }
  }, [initialExpenseCategories, categories.length]);

  const handleSaveCategories = async (
    next: CustomExpenseCategory[],
    successMsg: string
  ): Promise<boolean> => {
    if (!canRecord || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await saveErpCollection('expenseCategories', next);
      if (!res.ok) {
        showToast('تعذر حفظ بنود المصروفات', res.error || 'error');
        return false;
      }
      setCategories(res.items || next);
      showToast(successMsg);
      onRefreshStore();
      return true;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const filteredExpenses = useMemo(() => {
    const byDate = filterItemsByDateRange(posExpenses, { preset: datePreset });
    return byDate
      .filter((exp) => {
        if (sourceFilter === 'pos_shift') return Boolean(exp.shiftId);
        if (sourceFilter === 'accounting') return !exp.shiftId;
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [posExpenses, datePreset, sourceFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / TABLE_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedExpenses = useMemo(() => {
    const start = (safePage - 1) * TABLE_PAGE_SIZE;
    return filteredExpenses.slice(start, start + TABLE_PAGE_SIZE);
  }, [filteredExpenses, safePage]);

  const expenseCategoryCards = useMemo(
    () => computeExpenseCategoryCards(filteredExpenses, categories),
    [filteredExpenses, categories]
  );

  const matchedPrintedShift = useMemo(
    () =>
      printedExpense?.shiftId
        ? posShifts.find((s) => s.id === printedExpense.shiftId) || null
        : null,
    [printedExpense, posShifts]
  );

  return (
    <div className="space-y-4 font-cairo">
      {/* Period, Source Filter & Categories Toggle Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'today', label: 'اليوم' },
              { id: 'this_week', label: 'آخر ٧ أيام' },
              { id: 'this_month', label: 'هذا الشهر' },
              { id: 'all', label: 'كل الفترات' },
            ] as Array<{ id: DateRangePreset; label: string }>
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setDatePreset(p.id);
                setPage(1);
              }}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer transition border ${
                datePreset === p.id
                  ? 'bg-[#231710] text-white border-[#231710]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
              }`}
            >
              {p.label}
            </button>
          ))}

          <span className="h-5 w-px bg-[#E8E0D5] mx-1 hidden sm:inline-block" />

          {[
            { id: 'all' as const, label: 'كل المصادر' },
            { id: 'accounting' as const, label: 'خزينة وبنوك الإدارة' },
            { id: 'pos_shift' as const, label: 'مصروفات ورديات الكاشير' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSourceFilter(s.id);
                setPage(1);
              }}
              className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-bold cursor-pointer transition border ${
                sourceFilter === s.id
                  ? 'bg-[#0F1E3A] text-white border-[#0F1E3A]'
                  : 'bg-white text-[#6B5B4E] border-[#E8E0D5] hover:bg-[#FAF6F0]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowCategoriesPanel((v) => !v)}
          className="min-h-[34px] px-3 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] text-xs font-extrabold cursor-pointer transition"
        >
          {showCategoriesPanel ? 'إخفاء تكويد البنود' : `إدارة بنود المصروفات (${categories.length})`}
        </button>
      </div>

      {showCategoriesPanel && (
        <ExpenseCategoriesManager
          categories={categories}
          expenses={filteredExpenses}
          currency={currency}
          canMutate={canRecord}
          canDelete={canAdminister}
          saving={saving}
          onSaveCategories={handleSaveCategories}
          showToast={showToast}
        />
      )}

      <ExpensesLedgerTab
        expenseCategoryCards={expenseCategoryCards}
        filteredExpenses={filteredExpenses}
        paginatedExpenses={paginatedExpenses}
        expensesSafePage={safePage}
        setExpensesPage={setPage}
        datePreset={datePreset}
        showTables={true}
        showCards={false}
        canMutate={canRecord}
        canAdminister={canAdminister}
        posShifts={posShifts}
        expenseCategories={categories}
        onPrintExpense={(exp) => setPrintedExpense(exp)}
        onRefreshStore={onRefreshStore}
      />

      {printedExpense && (
        <SupermarketReceiptModal
          expenseRecord={printedExpense}
          shift={matchedPrintedShift}
          mode="expense"
          settings={settings}
          autoPrintOnMount={false}
          onClose={() => setPrintedExpense(null)}
        />
      )}
    </div>
  );
}
