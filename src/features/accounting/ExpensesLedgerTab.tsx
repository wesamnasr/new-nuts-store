'use client';

import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type {
  CustomExpenseCategory,
  PosExpense,
  PosShift,
  TreasuryAccountId,
} from '@/types/store';
import { type DateRangePreset, generateExpensesLedgerCsv } from '@/lib/financials';
import { TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { broadcastLiveSync } from '@/lib/live-sync';
import { triggerDesktopCashDrawerAutoOpen } from '@/lib/desktop-cash-drawer';
import {
  isAppOfflineNow,
  isLikelyOfflineError,
  markNetworkConnectivityState,
} from '@/lib/offline-data-cache';
import {
  enqueueAdminOfflineMutation,
  removePendingOfflineAdminMutationByTempId,
  updatePendingOfflineAdminMutationByTempId,
} from '@/lib/admin-offline-outbox';
import { OFFLINE_EXPENSE_ID_PREFIX } from '@/lib/admin-offline-projection';
import {
  downloadBlobCsv,
  getAdminAuthHeaders,
  resolveExpenseCategoryLabel,
  TABLE_PAGE_SIZE,
} from './accounting.constants';
import type { ExpenseCategoryCard } from './accounting.metrics';
import AccountingExpenseFormModal from './AccountingExpenseFormModal';

interface ExpensesLedgerTabProps {
  expenseCategoryCards: ExpenseCategoryCard[];
  filteredExpenses: PosExpense[];
  paginatedExpenses: PosExpense[];
  expensesSafePage: number;
  setExpensesPage: (page: number) => void;
  datePreset: DateRangePreset;
  showTables: boolean;
  showCards: boolean;
  canMutate: boolean;
  canAdminister?: boolean;
  posShifts?: PosShift[];
  expenseCategories?: CustomExpenseCategory[];
  onPrintExpense?: (exp: PosExpense) => void;
  onRefreshStore?: (opts?: { force?: boolean }) => void | Promise<void>;
}

export default function ExpensesLedgerTab({
  expenseCategoryCards,
  filteredExpenses,
  paginatedExpenses,
  expensesSafePage,
  setExpensesPage,
  datePreset,
  canMutate,
  canAdminister = canMutate,
  posShifts = [],
  expenseCategories,
  onPrintExpense,
  onRefreshStore,
}: ExpensesLedgerTabProps) {
  const [expenseModalMode, setExpenseModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingExpenseTarget, setEditingExpenseTarget] = useState<PosExpense | null>(null);
  const [expTitleInput, setExpTitleInput] = useState('');
  const [expAmountInput, setExpAmountInput] = useState('');
  const [expCategoryInput, setExpCategoryInput] = useState('other');
  const [expAccountInput, setExpAccountInput] = useState<TreasuryAccountId>('main_safe');
  const [expNotesInput, setExpNotesInput] = useState('');
  const [expSaving, setExpSaving] = useState(false);
  const [expFeedback, setExpFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const shiftLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of posShifts) {
      if (s.id) map.set(s.id, s.shiftNumber || s.id);
    }
    return map;
  }, [posShifts]);

  const totalExpensesAmount = useMemo(
    () => Math.round(filteredExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100,
    [filteredExpenses]
  );

  const openAddExpenseModal = () => {
    setEditingExpenseTarget(null);
    setExpTitleInput('');
    setExpAmountInput('');
    setExpCategoryInput(expenseCategories?.[0]?.key || 'other');
    setExpAccountInput('main_safe');
    setExpNotesInput('');
    setExpFeedback(null);
    setExpenseModalMode('add');
  };

  const openEditExpenseModal = (exp: PosExpense) => {
    setEditingExpenseTarget(exp);
    setExpTitleInput(exp.title || '');
    setExpAmountInput(String(exp.amount || 0));
    setExpCategoryInput(exp.category || 'other');
    setExpAccountInput(exp.accountId || 'main_safe');
    setExpNotesInput(exp.notes || '');
    setExpFeedback(null);
    setExpenseModalMode('edit');
  };

  const buildExpensePayload = () => {
    const amount = Math.round((Number(expAmountInput) || 0) * 100) / 100;
    if (expenseModalMode === 'edit' && editingExpenseTarget) {
      return {
        action: 'edit_expense',
        expenseId: editingExpenseTarget.id,
        title: expTitleInput.trim(),
        amount,
        category: expCategoryInput,
        ...(editingExpenseTarget.shiftId ? {} : { accountId: expAccountInput }),
        notes: expNotesInput.trim(),
      };
    }
    return {
      action: 'add_expense',
      sourceScope: 'accounting',
      accountId: expAccountInput,
      title: expTitleInput.trim(),
      amount,
      category: expCategoryInput,
      notes: expNotesInput.trim(),
    };
  };

  const handleSaveExpenseModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(expAmountInput) || 0;
    if (!expTitleInput.trim() || amount <= 0) {
      setExpFeedback({ type: 'error', text: 'يرجى إدخال بيان المصروف ومبلغ أكبر من صفر' });
      return;
    }
    setExpSaving(true);
    setExpFeedback(null);
    const payload = buildExpensePayload();
    const isEditingUnsyncedOffline =
      expenseModalMode === 'edit' &&
      Boolean(editingExpenseTarget?.id?.startsWith(OFFLINE_EXPENSE_ID_PREFIX));

    const applyOfflineSave = () => {
      if (isEditingUnsyncedOffline && editingExpenseTarget) {
        updatePendingOfflineAdminMutationByTempId(editingExpenseTarget.id, (prev) => ({
          ...prev,
          ...payload,
        }));
      } else {
        enqueueAdminOfflineMutation({
          endpoint: '/api/pos',
          method: 'POST',
          body: payload as Record<string, unknown>,
          label: expenseModalMode === 'edit' ? 'تعديل مصروف' : 'تسجيل مصروف محاسبي',
        });
        if (expenseModalMode !== 'edit') {
          triggerDesktopCashDrawerAutoOpen();
        }
      }
      setExpenseModalMode(null);
      setEditingExpenseTarget(null);
      setExpFeedback({
        type: 'success',
        text: 'تم حفظ المصروف محلياً (أوفلاين) — سيُرفع تلقائياً فور عودة الاتصال',
      });
    };

    try {
      if (isEditingUnsyncedOffline || isAppOfflineNow()) {
        applyOfflineSave();
        return;
      }
      const res = await fetch('/api/pos', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setExpFeedback({ type: 'error', text: data.error || 'تعذر حفظ المصروف' });
      } else {
        setExpenseModalMode(null);
        setEditingExpenseTarget(null);
        setExpFeedback({
          type: 'success',
          text:
            data.message ||
            (expenseModalMode === 'edit'
              ? 'تم تعديل المصروف وتحديث الحساب المالي'
              : `تم صرف المصروف من ${TREASURY_ACCOUNT_META[expAccountInput].label} بنجاح`),
        });
        void onRefreshStore?.({ force: true });
        broadcastLiveSync('expense');
        if (expenseModalMode !== 'edit') {
          triggerDesktopCashDrawerAutoOpen();
        }
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        applyOfflineSave();
      } else {
        setExpFeedback({ type: 'error', text: 'تعذر حفظ المصروف حالياً' });
      }
    } finally {
      setExpSaving(false);
    }
  };

  const handleDeleteExpense = async (exp: PosExpense) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`هل أنت متأكد من حذف المصروف "${exp.title}" بقيمة ${exp.amount} ج.م؟`)
    ) {
      return;
    }
    setExpFeedback(null);
    const isUnsyncedOffline = exp.id.startsWith(OFFLINE_EXPENSE_ID_PREFIX);
    const queueDelOffline = () => {
      if (isUnsyncedOffline && removePendingOfflineAdminMutationByTempId(exp.id)) {
        setExpFeedback({ type: 'success', text: 'تم إلغاء وحذف المصروف المحلي غير المرفوع' });
        return;
      }
      enqueueAdminOfflineMutation({
        endpoint: '/api/pos',
        method: 'POST',
        body: { action: 'delete_expense', expenseId: exp.id },
        label: 'حذف مصروف',
      });
      setExpFeedback({ type: 'success', text: 'تم تسجيل حذف المصروف محلياً — سيُرفع تلقائياً' });
    };
    if (isUnsyncedOffline || isAppOfflineNow()) {
      queueDelOffline();
      return;
    }
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ action: 'delete_expense', expenseId: exp.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setExpFeedback({ type: 'error', text: data.error || 'تعذر حذف المصروف' });
      else {
        setExpFeedback({ type: 'success', text: data.message || 'تم حذف المصروف ورد المبلغ للحساب' });
        void onRefreshStore?.({ force: true });
        broadcastLiveSync('expense');
        if (expenseModalMode !== 'edit') {
          triggerDesktopCashDrawerAutoOpen();
        }
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        queueDelOffline();
      } else setExpFeedback({ type: 'error', text: 'تعذر حذف المصروف حالياً' });
    }
  };

  const resolveExpenseSourceBadge = (exp: PosExpense) => {
    if (exp.shiftId) {
      const shLabel = shiftLabelById.get(exp.shiftId) || exp.shiftId.slice(-6);
      return {
        label: `درج وردية ${shLabel}`,
        cls: 'bg-amber-50 text-amber-900 border-amber-200',
      };
    }
    const accId: TreasuryAccountId = exp.accountId || 'main_safe';
    return {
      label: TREASURY_ACCOUNT_META[accId]?.label || 'الخزينة الرئيسية',
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  };

  return (
    <div className="space-y-3 tabular-nums font-cairo">
      <div className="px-4 py-3 rounded-2xl bg-white border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-[#6B5A4E]">
            إجمالي المصروفات ({filteredExpenses.length}):{' '}
            <strong className="text-rose-700 font-black">
              -{totalExpensesAmount.toLocaleString('ar-EG')} ج.م
            </strong>
          </span>
          {expenseCategoryCards.slice(0, 3).map((cat) => (
            <span key={cat.category} className="text-[#6B5A4E]">
              {cat.label}:{' '}
              <strong className="text-[#231710]">
                {cat.total.toLocaleString('ar-EG')} ج.م ({cat.count})
              </strong>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {canMutate && (
            <button
              type="button"
              onClick={openAddExpenseModal}
              className="min-h-[36px] py-1.5 px-3.5 bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] border border-[#C88A4B] font-extrabold text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل مصروف جديد</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              downloadBlobCsv(
                generateExpensesLedgerCsv(filteredExpenses),
                `hafsa-operating-expenses-${datePreset}`
              )
            }
            className="min-h-[36px] py-1.5 px-3 bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] font-bold text-xs rounded-xl inline-flex items-center gap-1.5 border border-[#E8E0D5] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير إكسل</span>
          </button>
        </div>
      </div>

      {expFeedback && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold ${
            expFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {expFeedback.text}
        </div>
      )}

      {filteredExpenses.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center border border-[#E8E0D5] text-[#6B5A4E] font-bold text-xs">
          لا توجد مصروفات مسجلة في هذه الفترة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs">
          <DataTableShell
            totalItems={filteredExpenses.length}
            currentPage={expensesSafePage}
            pageSize={TABLE_PAGE_SIZE}
            onPageChange={setExpensesPage}
          >
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF6F0] text-[#231710] font-extrabold border-b border-[#E8E0D5]">
                  <th className="p-3">مصدر الصرف</th>
                  <th className="p-3">بيان المصروف</th>
                  <th className="p-3">التصنيف</th>
                  <th className="p-3">المبلغ</th>
                  <th className="p-3">المسؤول والتاريخ</th>
                  <th className="p-3 text-left">إيصال / إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7DC] bg-white">
                {paginatedExpenses.map((exp) => {
                  const srcBadge = resolveExpenseSourceBadge(exp);
                  return (
                    <tr key={exp.id} className="hover:bg-[#FAF6F0]/60 transition">
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${srcBadge.cls}`}
                        >
                          {srcBadge.label}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="font-extrabold text-[#231710]">
                          <span>{exp.title}</span>
                          {exp.offlinePendingSync && (
                            <span className="mr-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                              أوفلاين
                            </span>
                          )}
                        </div>
                        {exp.notes && (
                          <div className="text-[11px] text-[#6B5A4E] mt-0.5">{exp.notes}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          {resolveExpenseCategoryLabel(exp.category, expenseCategories)}
                        </span>
                      </td>
                      <td className="p-3 font-black text-rose-700 whitespace-nowrap">
                        -{exp.amount.toLocaleString('ar-EG')} ج.م
                      </td>
                      <td className="p-3 text-[#6B5A4E] text-[11px]">
                        <div className="font-bold text-[#231710]">{exp.createdBy || '—'}</div>
                        <div>{new Date(exp.createdAt).toLocaleString('ar-EG')}</div>
                      </td>
                      <td className="p-3 text-left whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {onPrintExpense && (
                            <button
                              type="button"
                              onClick={() => onPrintExpense(exp)}
                              className="px-2.5 py-1 bg-[#FAF6F0] hover:bg-[#D4AF37] text-[#231710] border border-[#E8E0D5] rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>إيصال</span>
                            </button>
                          )}
                          {canAdminister && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditExpenseModal(exp)}
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>تعديل</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteExpense(exp)}
                                className="p-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-lg cursor-pointer"
                                title="حذف المصروف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataTableShell>
        </div>
      )}

      <AccountingExpenseFormModal
        mode={expenseModalMode}
        editingTarget={editingExpenseTarget}
        titleInput={expTitleInput}
        setTitleInput={setExpTitleInput}
        amountInput={expAmountInput}
        setAmountInput={setExpAmountInput}
        categoryInput={expCategoryInput}
        setCategoryInput={setExpCategoryInput}
        accountInput={expAccountInput}
        setAccountInput={setExpAccountInput}
        notesInput={expNotesInput}
        setNotesInput={setExpNotesInput}
        expenseCategories={expenseCategories}
        saving={expSaving}
        onClose={() => setExpenseModalMode(null)}
        onSubmit={handleSaveExpenseModal}
      />
    </div>
  );
}
