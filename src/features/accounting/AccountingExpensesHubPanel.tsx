'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CustomExpenseCategory, PosExpense } from '@/types/store';
import { fetchErpModulesSnapshot, saveErpCollection } from '@/features/hr-delivery/erp-collections.api';
import { computeExpenseCategoryCards } from './accounting.metrics';
import { TABLE_PAGE_SIZE } from './accounting.constants';
import ExpenseCategoriesManager from './ExpenseCategoriesManager';
import ExpensesLedgerTab from './ExpensesLedgerTab';

interface AccountingExpensesHubPanelProps {
  posExpenses: PosExpense[];
  initialExpenseCategories?: CustomExpenseCategory[];
  currency: string;
  canMutate: boolean;
  onRefreshStore: () => void;
  showToast: (title: string, subtitle?: string) => void;
}

export default function AccountingExpensesHubPanel({
  posExpenses,
  initialExpenseCategories = [],
  currency,
  canMutate,
  onRefreshStore,
  showToast,
}: AccountingExpensesHubPanelProps) {
  const [categories, setCategories] = useState<CustomExpenseCategory[]>(initialExpenseCategories);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [page, setPage] = useState(1);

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
    if (!canMutate || savingRef.current) return false;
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

  const sortedExpenses = useMemo(
    () =>
      [...posExpenses].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [posExpenses]
  );

  const totalPages = Math.max(1, Math.ceil(sortedExpenses.length / TABLE_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedExpenses = useMemo(() => {
    const start = (safePage - 1) * TABLE_PAGE_SIZE;
    return sortedExpenses.slice(start, start + TABLE_PAGE_SIZE);
  }, [sortedExpenses, safePage]);

  const expenseCategoryCards = useMemo(
    () => computeExpenseCategoryCards(sortedExpenses, categories),
    [sortedExpenses, categories]
  );

  return (
    <div className="space-y-5">
      <ExpenseCategoriesManager
        categories={categories}
        expenses={sortedExpenses}
        currency={currency}
        canMutate={canMutate}
        saving={saving}
        onSaveCategories={handleSaveCategories}
        showToast={showToast}
      />

      <ExpensesLedgerTab
        expenseCategoryCards={expenseCategoryCards}
        filteredExpenses={sortedExpenses}
        paginatedExpenses={paginatedExpenses}
        expensesSafePage={safePage}
        setExpensesPage={setPage}
        datePreset="all"
        showTables={true}
        showCards={false}
        canMutate={canMutate}
        expenseCategories={categories}
        onRefreshStore={onRefreshStore}
      />
    </div>
  );
}
