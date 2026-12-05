'use client';

import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { CustomExpenseCategory, PosExpense } from '@/types/store';
import { DateRangePreset, generateExpensesLedgerCsv } from '@/lib/financials';
import { broadcastLiveSync } from '@/lib/live-sync';
import { isAppOfflineNow, isLikelyOfflineError, markNetworkConnectivityState } from '@/lib/offline-data-cache';
import {
  enqueueAdminOfflineMutation,
  removePendingOfflineAdminMutationByTempId,
  updatePendingOfflineAdminMutationByTempId,
} from '@/lib/admin-offline-outbox';
import { OFFLINE_EXPENSE_ID_PREFIX } from '@/lib/admin-offline-projection';
import {
  downloadBlobCsv,
  EXPENSE_CATEGORY_LABELS,
  getAdminAuthHeaders,
  resolveExpenseCategoryLabel,
  TABLE_PAGE_SIZE,
} from './accounting.constants';
import type { ExpenseCategoryCard } from './accounting.metrics';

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
  expenseCategories?: CustomExpenseCategory[];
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
  expenseCategories,
  onRefreshStore,
}: ExpensesLedgerTabProps) {
  const [expenseModalMode, setExpenseModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingExpenseTarget, setEditingExpenseTarget] = useState<PosExpense | null>(null);
  const [expTitleInput, setExpTitleInput] = useState<string>('');
  const [expAmountInput, setExpAmountInput] = useState<string>('');
  const [expCategoryInput, setExpCategoryInput] = useState<string>('raw_materials');
  const [expNotesInput, setExpNotesInput] = useState<string>('');
  const [expSaving, setExpSaving] = useState<boolean>(false);
  const [expFeedback, setExpFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const totalExpensesAmount = useMemo(
    () => Math.round(filteredExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100,
    [filteredExpenses]
  );

  const openAddExpenseModal = () => {
    setEditingExpenseTarget(null);
    setExpTitleInput('');
    setExpAmountInput('');
    setExpCategoryInput('raw_materials');
    setExpNotesInput('');
    setExpFeedback(null);
    setExpenseModalMode('add');
  };

  const openEditExpenseModal = (exp: PosExpense) => {
    setEditingExpenseTarget(exp);
    setExpTitleInput(exp.title || '');
    setExpAmountInput(String(exp.amount || 0));
    setExpCategoryInput(exp.category || 'other');
    setExpNotesInput(exp.notes || '');
    setExpFeedback(null);
    setExpenseModalMode('edit');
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
    try {
      const payload =
        expenseModalMode === 'edit' && editingExpenseTarget
          ? {
              action: 'edit_expense',
              expenseId: editingExpenseTarget.id,
              title: expTitleInput.trim(),
              amount,
              category: expCategoryInput,
              notes: expNotesInput.trim(),
            }
          : {
              action: 'add_expense',
              title: expTitleInput.trim(),
              amount,
              category: expCategoryInput,
              notes: expNotesInput.trim(),
            };
      const isEditingUnsyncedOffline =
        expenseModalMode === 'edit' &&
        Boolean(editingExpenseTarget?.id?.startsWith(OFFLINE_EXPENSE_ID_PREFIX));

      const applyOfflineSave = () => {
        if (isEditingUnsyncedOffline && editingExpenseTarget) {
          updatePendingOfflineAdminMutationByTempId(editingExpenseTarget.id, (prev) => ({
            ...prev,
            title: expTitleInput.trim(),
            amount,
            category: expCategoryInput,
            notes: expNotesInput.trim(),
          }));
        } else {
          enqueueAdminOfflineMutation({
            endpoint: '/api/pos',
            method: 'POST',
            body: payload as Record<string, unknown>,
            label: expenseModalMode === 'edit' ? 'تعديل مصروف' : 'تسجيل مصروف',
          });
        }
        setExpenseModalMode(null);
        setEditingExpenseTarget(null);
        setExpFeedback({
          type: 'success',
          text:
            expenseModalMode === 'edit'
              ? 'تم حفظ تعديل المصروف محلياً (أوفلاين) — سيُرفع تلقائياً فور عودة الاتصال'
              : 'تم حفظ المصروف محلياً (أوفلاين) — سيُرفع تلقائياً فور عودة الاتصال',
        });
      };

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
      const data = await res.json();
      if (!res.ok) {
        setExpFeedback({ type: 'error', text: data.error || 'تعذر حفظ المصروف' });
      } else {
        setExpenseModalMode(null);
        setEditingExpenseTarget(null);
        setExpFeedback({
          type: 'success',
          text: data.message || (expenseModalMode === 'edit' ? 'تم تعديل المصروف' : 'تم إضافة المصروف'),
        });
        onRefreshStore?.({ force: true });
        broadcastLiveSync('expense');
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        const isEditingUnsyncedOffline =
          expenseModalMode === 'edit' &&
          Boolean(editingExpenseTarget?.id?.startsWith(OFFLINE_EXPENSE_ID_PREFIX));
        if (isEditingUnsyncedOffline && editingExpenseTarget) {
          updatePendingOfflineAdminMutationByTempId(editingExpenseTarget.id, (prev) => ({
            ...prev,
            title: expTitleInput.trim(),
            amount,
            category: expCategoryInput,
            notes: expNotesInput.trim(),
          }));
        } else {
          const fallbackPayload =
            expenseModalMode === 'edit' && editingExpenseTarget
              ? {
                  action: 'edit_expense',
                  expenseId: editingExpenseTarget.id,
                  title: expTitleInput.trim(),
                  amount,
                  category: expCategoryInput,
                  notes: expNotesInput.trim(),
                }
              : {
                  action: 'add_expense',
                  title: expTitleInput.trim(),
                  amount,
                  category: expCategoryInput,
                  notes: expNotesInput.trim(),
                };
          enqueueAdminOfflineMutation({
            endpoint: '/api/pos',
            method: 'POST',
            body: fallbackPayload as Record<string, unknown>,
            label: expenseModalMode === 'edit' ? 'تعديل مصروف' : 'تسجيل مصروف',
          });
        }
        setExpenseModalMode(null);
        setEditingExpenseTarget(null);
        setExpFeedback({ type: 'success', text: 'تم حفظ المصروف محلياً (أوفلاين) — سيُرفع تلقائياً فور عودة الاتصال' });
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
      enqueueAdminOfflineMutation({ endpoint: '/api/pos', method: 'POST', body: { action: 'delete_expense', expenseId: exp.id }, label: 'حذف مصروف' });
      setExpFeedback({ type: 'success', text: 'تم تسجيل حذف المصروف محلياً — سيُرفع تلقائياً فور عودة الاتصال' });
    };
    if (isUnsyncedOffline || isAppOfflineNow()) { queueDelOffline(); return; }
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ action: 'delete_expense', expenseId: exp.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExpFeedback({ type: 'error', text: data.error || 'تعذر حذف المصروف' });
      } else {
        setExpFeedback({ type: 'success', text: data.message || 'تم حذف المصروف' });
        onRefreshStore?.({ force: true });
        broadcastLiveSync('expense');
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) { markNetworkConnectivityState(false); queueDelOffline(); }
      else setExpFeedback({ type: 'error', text: 'تعذر حذف المصروف حالياً' });
    }
  };

  return (
    <div className="space-y-3 tabular-nums">
      {/* Single-Row Summary & Action Bar */}
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-[#6B5A4E]">
            الإجمالي ({filteredExpenses.length}):{' '}
            <strong className="text-rose-700">-{totalExpensesAmount.toLocaleString('en-US')} ج.م</strong>
          </span>
          {expenseCategoryCards.slice(0, 4).map((cat) => (
            <span key={cat.category} className="text-[#6B5A4E]">
              {cat.label}: <strong className="text-[#231710]">{cat.total.toLocaleString('en-US')} ج.م ({cat.count})</strong>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {canMutate && (
            <button
              type="button"
              onClick={openAddExpenseModal}
              className="py-1 px-3 bg-[#0F1E3A] hover:bg-[#172E54] text-white font-bold text-[11px] rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة مصروف</span>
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
            className="py-1 px-2.5 bg-white hover:bg-[#F3ECE1] text-[#0F1E3A] font-bold text-[11px] rounded-lg inline-flex items-center gap-1 border border-[#E8E0D5] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {expFeedback && (
        <div
          className={`px-3.5 py-2 rounded-xl border text-xs font-bold ${
            expFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {expFeedback.text}
        </div>
      )}

      {filteredExpenses.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 text-center border border-[#E8E0D5] text-[#6B5A4E] font-bold text-xs">
          لا توجد مصروفات مسجلة في هذه الفترة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
          <DataTableShell
            totalItems={filteredExpenses.length}
            currentPage={expensesSafePage}
            pageSize={TABLE_PAGE_SIZE}
            onPageChange={setExpensesPage}
          >
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                  <th className="p-2.5">الوردية</th>
                  <th className="p-2.5">بيان المصروف</th>
                  <th className="p-2.5">التصنيف</th>
                  <th className="p-2.5">المبلغ</th>
                  <th className="p-2.5">التاريخ</th>
                  <th className="p-2.5">ملاحظات</th>
                  {canMutate && <th className="p-2.5 text-center">إجراءات</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7DC] bg-white">
                {paginatedExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#FAF6F0]/60 transition">
                    <td className="p-2.5 font-mono text-[11px] text-[#6B5A4E]">{exp.shiftId || 'عام'}</td>
                    <td className="p-2.5 font-black text-[#231710]">
                      <span>{exp.title}</span>
                      {exp.offlinePendingSync && (
                        <span className="mr-1.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                          أوفلاين • بانتظار الرفع
                        </span>
                      )}
                    </td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        {resolveExpenseCategoryLabel(exp.category, expenseCategories)}
                      </span>
                    </td>
                    <td className="p-2.5 font-black text-rose-600">-{exp.amount.toLocaleString('en-US')} ج.م</td>
                    <td className="p-2.5 text-[#6B5A4E] font-mono text-[11px]">
                      {new Date(exp.createdAt).toLocaleString('en-US')}
                    </td>
                    <td className="p-2.5 text-[#6B5A4E]">{exp.notes || '—'}</td>
                    {canMutate && (
                      <td className="p-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditExpenseModal(exp)}
                            className="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 rounded text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>تعديل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp)}
                            className="p-1 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#0F1E3A] text-white font-black">
                  <td className="p-2.5" colSpan={3}>الإجمالي ({filteredExpenses.length} حركة)</td>
                  <td className="p-2.5 text-[#D4AF37]" colSpan={canMutate ? 4 : 3}>
                    -{totalExpensesAmount.toLocaleString('en-US')} ج.م
                  </td>
                </tr>
              </tfoot>
            </table>
          </DataTableShell>
        </div>
      )}

      {expenseModalMode && (
        <div dir="rtl" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleSaveExpenseModal} className="bg-white w-full max-w-lg rounded-2xl border border-[#E8E0D5] shadow-2xl overflow-hidden">
            <div className="bg-[#0F1E3A] text-white px-5 py-3 flex items-center justify-between">
              <h4 className="font-cairo font-black text-sm">
                {expenseModalMode === 'edit' ? 'تعديل مصروف تشغيلي' : 'إضافة مصروف تشغيلي'}
              </h4>
              <button type="button" onClick={() => setExpenseModalMode(null)} className="p-1 bg-white/10 hover:bg-white/20 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#6B5A4E] mb-1">بيان المصروف</label>
                <input
                  type="text"
                  required
                  value={expTitleInput}
                  onChange={(e) => setExpTitleInput(e.target.value)}
                  placeholder="مثال: كهرباء، أكياس، توصيل..."
                  className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#6B5A4E] mb-1">المبلغ (ج.م)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    value={expAmountInput}
                    onChange={(e) => setExpAmountInput(e.target.value)}
                    className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-black"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#6B5A4E] mb-1">التصنيف</label>
                  <select
                    value={expCategoryInput}
                    onChange={(e) => setExpCategoryInput(e.target.value)}
                    className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
                  >
                    {expenseCategories && expenseCategories.length > 0
                      ? expenseCategories
                          .filter((ec) => ec.active !== false || ec.key === expCategoryInput)
                          .map((ec) => (
                            <option key={ec.key} value={ec.key}>{ec.label}</option>
                          ))
                      : Object.entries(EXPENSE_CATEGORY_LABELS).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#6B5A4E] mb-1">ملاحظات (اختياري)</label>
                <input
                  type="text"
                  value={expNotesInput}
                  onChange={(e) => setExpNotesInput(e.target.value)}
                  className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5"
                />
              </div>
            </div>
            <div className="px-4 py-3 bg-[#FAF6F0] border-t border-[#E8E0D5] flex justify-end gap-2">
              <button type="button" onClick={() => setExpenseModalMode(null)} className="px-4 py-1.5 rounded-xl bg-white border border-[#E8E0D5] text-xs font-bold cursor-pointer">
                إلغاء
              </button>
              <button type="submit" disabled={expSaving} className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                <Save className="w-3.5 h-3.5" />
                <span>{expSaving ? 'جاري الحفظ...' : 'حفظ'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
