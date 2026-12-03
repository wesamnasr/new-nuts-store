'use client';

import React, { useState } from 'react';
import { Download, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { PosExpense } from '@/types/store';
import { DateRangePreset, generateExpensesLedgerCsv } from '@/lib/financials';
import {
  downloadBlobCsv,
  EXPENSE_CATEGORY_LABELS,
  getAdminAuthHeaders,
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
  onRefreshStore?: () => void;
}

export default function ExpensesLedgerTab({
  expenseCategoryCards,
  filteredExpenses,
  paginatedExpenses,
  expensesSafePage,
  setExpensesPage,
  datePreset,
  showTables,
  showCards,
  canMutate,
  onRefreshStore,
}: ExpensesLedgerTabProps) {
  const [expenseModalMode, setExpenseModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingExpenseTarget, setEditingExpenseTarget] = useState<PosExpense | null>(null);
  const [expTitleInput, setExpTitleInput] = useState<string>('');
  const [expAmountInput, setExpAmountInput] = useState<string>('');
  const [expCategoryInput, setExpCategoryInput] = useState<string>('raw_materials');
  const [expNotesInput, setExpNotesInput] = useState<string>('');
  const [expSaving, setExpSaving] = useState<boolean>(false);
  const [expFeedback, setExpFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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
          text:
            data.message ||
            (expenseModalMode === 'edit' ? 'تم تعديل المصروف بنجاح' : 'تم إضافة المصروف بنجاح'),
        });
        onRefreshStore?.();
      }
    } catch {
      setExpFeedback({ type: 'error', text: 'خطأ في الاتصال بالخادم أثناء حفظ المصروف' });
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
        setExpFeedback({ type: 'success', text: data.message || 'تم حذف المصروف بنجاح' });
        onRefreshStore?.();
      }
    } catch {
      setExpFeedback({ type: 'error', text: 'خطأ في الاتصال بالخادم أثناء حذف المصروف' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Category Breakdown Cards */}
      {expenseCategoryCards.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {expenseCategoryCards.map((cat) => (
            <div
              key={cat.category}
              className="bg-white rounded-2xl p-4 border border-rose-200 shadow-sm"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-black text-rose-900">{cat.label}</span>
                <span className="text-[11px] font-bold bg-rose-50 text-rose-700 px-2 py-0.5 rounded-full">
                  {cat.count} حركة
                </span>
              </div>
              <p className="text-lg font-black text-rose-600">
                {cat.total.toLocaleString('en-US')} ج.م
              </p>
            </div>
          ))}
        </div>
      )}

      {filteredExpenses.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 text-center border border-brand-200 text-brand-500 font-bold text-xs space-y-3">
          <div>لا توجد مصروفات مسجلة في هذه الفترة</div>
          {canMutate && (
            <button
              type="button"
              onClick={openAddExpenseModal}
              className="min-h-[40px] px-4 py-2 bg-[#231710] hover:bg-[#3A271C] text-white font-black text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة مصروف جديد</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Operating Expenses Ledger Table */}
          {showTables && (
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-brand-200 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-black text-sm sm:text-base text-brand-950">
                    جدول دفتر قيد المصروفات النثرية والتشغيلية ({filteredExpenses.length})
                  </h3>
                  <p className="text-xs text-brand-500">
                    سجل نفقات الفرع المسحوبة من درج الكاشير أثناء الورديات
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canMutate && (
                    <button
                      type="button"
                      onClick={openAddExpenseModal}
                      className="min-h-[40px] py-1.5 px-3.5 bg-[#231710] hover:bg-[#3A271C] text-white font-black text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة مصروف جديد</span>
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
                    className="min-h-[40px] py-1.5 px-3 bg-brand-50 hover:bg-brand-100 text-brand-900 font-black text-xs rounded-xl flex items-center gap-1.5 border border-brand-200 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تصدير المصروفات CSV</span>
                  </button>
                </div>
              </div>

              {expFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold ${
                    expFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {expFeedback.text}
                </div>
              )}

              <DataTableShell
                totalItems={filteredExpenses.length}
                currentPage={expensesSafePage}
                pageSize={TABLE_PAGE_SIZE}
                onPageChange={setExpensesPage}
              >
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                      <th className="p-3">المعرف</th>
                      <th className="p-3">الوردية</th>
                      <th className="p-3">بيان المصروف</th>
                      <th className="p-3">المبلغ</th>
                      <th className="p-3">التصنيف</th>
                      <th className="p-3">التاريخ</th>
                      <th className="p-3">ملاحظات</th>
                      {canMutate && <th className="p-3 text-center">إجراءات</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-100 bg-white">
                    {paginatedExpenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-brand-50/70 transition">
                        <td className="p-3 font-mono text-brand-600">{exp.id.slice(0, 10)}</td>
                        <td className="p-3 font-bold text-brand-800">{exp.shiftId || 'عام'}</td>
                        <td className="p-3 font-black text-brand-950">{exp.title}</td>
                        <td className="p-3 font-black text-rose-600">
                          -{exp.amount.toLocaleString('en-US')} ج.م
                        </td>
                        <td className="p-3">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-50 text-rose-700 border border-rose-200">
                            {EXPENSE_CATEGORY_LABELS[exp.category] || exp.category}
                          </span>
                        </td>
                        <td className="p-3 text-brand-600 font-mono text-[11px]">
                          {new Date(exp.createdAt).toLocaleString('en-US')}
                        </td>
                        <td className="p-3 text-brand-600">{exp.notes || '—'}</td>
                        {canMutate && (
                          <td className="p-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditExpenseModal(exp)}
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>تعديل</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(exp)}
                                className="p-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-lg cursor-pointer"
                                title="حذف المصروف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            </div>
          )}

          {/* Individual Expense Cards */}
          {showCards && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="bg-white rounded-3xl p-4 sm:p-5 border border-brand-200 shadow-sm space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 text-[11px] font-black">
                      {EXPENSE_CATEGORY_LABELS[exp.category] || exp.category}
                    </span>
                    <span className="text-base font-black text-rose-600">
                      -{exp.amount.toLocaleString('en-US')} ج.م
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-black text-brand-950">{exp.title}</p>
                  {exp.notes && <p className="text-[11px] text-brand-600">{exp.notes}</p>}
                  <div className="flex items-center justify-between text-[11px] text-brand-600 pt-2 border-t border-brand-100">
                    <span className="font-mono">وردية: {exp.shiftId || 'عام'}</span>
                    <span>{new Date(exp.createdAt).toLocaleString('en-US')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {expenseModalMode && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3"
        >
          <form
            onSubmit={handleSaveExpenseModal}
            className="bg-white w-full max-w-lg rounded-3xl border border-[#E8E0D5] shadow-2xl overflow-hidden"
          >
            <div className="bg-[#231710] text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="font-cairo font-black text-sm text-[#D4AF37]">
                {expenseModalMode === 'edit' ? 'تعديل مصروف تشغيلي' : 'إضافة مصروف تشغيلي جديد'}
              </h4>
              <button
                type="button"
                onClick={() => setExpenseModalMode(null)}
                className="p-1.5 bg-white/10 hover:bg-white/20 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#6B5A4E] mb-1">بيان المصروف</label>
                <input
                  type="text"
                  required
                  value={expTitleInput}
                  onChange={(e) => setExpTitleInput(e.target.value)}
                  placeholder="مثال: مصاريف توصيل شحنة أو كهرباء أو أكياس..."
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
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
                    className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-black"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#6B5A4E] mb-1">التصنيف</label>
                  <select
                    value={expCategoryInput}
                    onChange={(e) => setExpCategoryInput(e.target.value)}
                    className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
                  >
                    <option value="raw_materials">خامات وتوريدات / شحن</option>
                    <option value="packaging">أكياس وعبوات تغليف</option>
                    <option value="utilities">كهرباء ومرافق وغاز</option>
                    <option value="delivery_rider">طيارين وتوصيل طلبات</option>
                    <option value="other">مصروفات تشغيلية أخرى</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#6B5A4E] mb-1">ملاحظات (اختياري)</label>
                <input
                  type="text"
                  value={expNotesInput}
                  onChange={(e) => setExpNotesInput(e.target.value)}
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-[#FAF6F0] border-t border-[#E8E0D5] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExpenseModalMode(null)}
                className="px-4 py-2 rounded-xl bg-white border border-[#E8E0D5] text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={expSaving}
                className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{expSaving ? 'جاري الحفظ...' : 'حفظ المصروف'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
