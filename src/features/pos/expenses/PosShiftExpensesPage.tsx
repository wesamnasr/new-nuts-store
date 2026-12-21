'use client';

import React, { useMemo, useState } from 'react';
import { Banknote, FileText, PlusCircle, Printer, Receipt, Wallet } from 'lucide-react';
import type { PosExpense, PosShift } from '@/types/store';
import {
  formatExpenseVoucherCode,
  getExpenseCategoryLabelAr,
} from '@/components/receipt/ThermalExpenseVoucherContent';
import {
  filterCurrentShiftExpenses,
  formatMoneyEgp,
  QUICK_EXPENSE_PRESETS,
} from '@/features/pos/shift-drawer/shift-drawer.helpers';
import { triggerDesktopCashDrawerAutoOpen } from '@/lib/desktop-cash-drawer';

const DEFAULT_CATEGORIES: Array<{ key: string; label: string }> = [
  { key: 'packaging', label: 'أكياس وعلب وتغليف' },
  { key: 'hospitality', label: 'ضيافة ومشروبات للمحل' },
  { key: 'cleaning', label: 'نظافة ومستلزمات فرع' },
  { key: 'transport', label: 'نقل ومشال وتوصيل' },
  { key: 'maintenance', label: 'صيانة سريعة وأدوات' },
  { key: 'utilities', label: 'كهرباء ومياه وإنترنت' },
  { key: 'other', label: 'مصروفات نثرية أخرى' },
];

interface PosShiftExpensesPageProps {
  activeShift: PosShift | null;
  posExpenses: PosExpense[];
  expenseCategories: Array<{ key: string; label: string }>;
  currency: string;
  posLoading: boolean;
  onAddExpense: (
    title: string,
    amount: number,
    category: string,
    notes?: string
  ) => Promise<{ ok: boolean; error?: string; expense?: PosExpense } | void>;
  onPrintExpenseVoucher: (expense: PosExpense) => void;
}

export default function PosShiftExpensesPage({
  activeShift,
  posExpenses,
  expenseCategories,
  currency,
  posLoading,
  onAddExpense,
  onPrintExpenseVoucher,
}: PosShiftExpensesPageProps) {
  const categories = useMemo(() => {
    if (Array.isArray(expenseCategories) && expenseCategories.length > 0) {
      return expenseCategories;
    }
    return DEFAULT_CATEGORIES;
  }, [expenseCategories]);

  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState(categories[0]?.key || 'other');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const shiftExpenses = useMemo(
    () => filterCurrentShiftExpenses(posExpenses, activeShift),
    [posExpenses, activeShift]
  );

  const shiftExpensesTotal = useMemo(
    () =>
      Math.round(
        shiftExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100
      ) / 100,
    [shiftExpenses]
  );

  const parsedAmount =
    amountInput.trim() === '' ? NaN : Math.round(Number(amountInput) * 100) / 100;
  const isFormValid = title.trim().length >= 2 && Number.isFinite(parsedAmount) && parsedAmount > 0;

  const submitExpense = async (shouldPrint: boolean) => {
    setErrorMsg('');
    if (!activeShift) {
      setErrorMsg('لا توجد وردية مفتوحة حالياً لتسجيل المصروف عليها.');
      return;
    }
    if (!isFormValid) {
      setErrorMsg('يرجى إدخال بيان المصروف والمبلغ بشكل صحيح أكبر من صفر.');
      return;
    }
    const res = await onAddExpense(
      title.trim(),
      parsedAmount,
      category || 'other',
      notes.trim() || undefined
    );
    if (res && res.ok === false) {
      setErrorMsg(res.error || 'تعذر تسجيل المصروف — حاول مرة أخرى');
      return;
    }
    const created = res && 'expense' in res ? res.expense : undefined;
    setTitle('');
    setAmountInput('');
    setNotes('');
    if (shouldPrint && created) {
      onPrintExpenseVoucher(created);
    } else {
      // Open cash drawer automatically even when saving an expense without printing
      triggerDesktopCashDrawerAutoOpen();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
      {/* Right Column: New Shift Expense Voucher Form */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E8E0D5] shadow-xs overflow-hidden">
        <div className="bg-[#231710] text-[#FAF6F0] px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37] text-[#231710] flex items-center justify-center shrink-0">
              <PlusCircle className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-cairo font-extrabold text-sm text-white">
                تسجيل فاتورة مصروف من الدرج
              </h2>
              <p className="text-[11px] text-[#FAF6F0]/75">
                يُخصم المصروف تلقائياً من النقدية المتوقعة للوردية الحالية
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitExpense(true);
          }}
          className="p-4 space-y-3.5"
        >
          <div className="space-y-1.5">
            <span className="text-[11px] font-cairo font-bold text-[#6B5B4E] block">
              اختصارات سريعة للبيان:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_EXPENSE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setTitle(preset.label);
                    if (categories.some((c) => c.key === preset.category)) {
                      setCategory(preset.category);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] text-xs font-cairo font-bold cursor-pointer transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-cairo font-extrabold text-[#231710] block">
              بيان المصروف:
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: شراء أكياس تعبئة / ثلج للبار / ضيافة..."
              className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2 text-xs font-bold text-[#231710] outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1 tabular-nums">
              <label className="text-xs font-cairo font-extrabold text-[#231710] flex items-center gap-1">
                <Banknote className="w-3.5 h-3.5 text-[#C88A4B]" />
                <span>المبلغ ({currency}):</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value.replace(/[^0-9.]/g, ''))}
                placeholder="0"
                className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#C88A4B]/60 focus:border-[#231710] rounded-xl px-3.5 py-2 text-base font-black text-right text-[#231710] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-cairo font-extrabold text-[#231710] block">
                التصنيف:
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold text-[#231710] outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat.key} value={cat.key}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-cairo font-bold text-[#6B5B4E] block">
              ملاحظات إضافية (اختياري):
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="اسم المستلم أو رقم الفاتورة الورقية إن وجد..."
              className="w-full min-h-[38px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-1.5 text-xs font-bold text-[#231710] outline-none"
            />
          </div>

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-[#B91C1C] rounded-xl px-3 py-2 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch gap-2 pt-1">
            <button
              type="submit"
              disabled={posLoading || !isFormValid}
              className="flex-1 min-h-[44px] bg-[#D4AF37] hover:bg-[#c39e2b] disabled:opacity-40 text-[#231710] rounded-xl px-4 py-2.5 text-xs font-cairo font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>{posLoading ? 'جارٍ التسجيل...' : 'حفظ وطباعة إيصال مصروف'}</span>
            </button>

            <button
              type="button"
              disabled={posLoading || !isFormValid}
              onClick={() => void submitExpense(false)}
              className="min-h-[44px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 text-[#FAF6F0] rounded-xl px-4 py-2.5 text-xs font-cairo font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Wallet className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span>حفظ فقط</span>
            </button>
          </div>
        </form>
      </div>

      {/* Left Column: Current Open Shift Expense Vouchers Only */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8E0D5] shadow-xs overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#E8E0D5] bg-[#FAF6F0] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#231710]" />
            <div>
              <h3 className="font-cairo font-extrabold text-sm text-[#231710]">
                فواتير مصروفات الوردية الحالية
              </h3>
              <p className="text-[11px] text-[#6B5B4E]">
                {activeShift
                  ? `وردية ${activeShift.shiftNumber} • يعرض مصروفات هذه الوردية المفتوحة فقط`
                  : 'لا توجد وردية مفتوحة'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 tabular-nums">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E0D5] text-xs font-cairo font-bold text-[#231710]">
              العدد: {shiftExpenses.length}
            </span>
            <span className="px-3 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs font-cairo font-extrabold text-rose-800">
              إجمالي مصروفات الوردية: {formatMoneyEgp(shiftExpensesTotal)} {currency}
            </span>
          </div>
        </div>

        {shiftExpenses.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="w-9 h-9 text-slate-300 mx-auto" />
            <p className="font-cairo font-bold text-xs text-slate-600">
              لم يتم تسجيل أي فواتير مصروفات في الوردية الحالية حتى الآن
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs font-cairo">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-extrabold">رقم السند</th>
                  <th className="px-3 py-2.5 font-extrabold">البيان والتصنيف</th>
                  <th className="px-3 py-2.5 font-extrabold">الوقت</th>
                  <th className="px-3 py-2.5 font-extrabold">الموظف</th>
                  <th className="px-3 py-2.5 font-extrabold">المبلغ</th>
                  <th className="px-3 py-2.5 font-extrabold text-left">إيصال حراري</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shiftExpenses.map((exp) => {
                  const voucherCode = formatExpenseVoucherCode(exp);
                  const catLabel = getExpenseCategoryLabelAr(exp.category, categories);
                  return (
                    <tr key={exp.id} className="hover:bg-[#FAF6F0]/60 transition">
                      <td className="px-3 py-2.5 font-mono font-extrabold text-[#231710]" dir="ltr">
                        {voucherCode}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-extrabold text-[#231710]">{exp.title}</div>
                        <div className="text-[11px] text-[#6B5B4E]">
                          {catLabel}
                          {exp.notes && exp.notes !== '[مزامنة طوارئ أوفلاين]'
                            ? ` • ${exp.notes}`
                            : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                        {new Date(exp.createdAt).toLocaleTimeString('ar-EG', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-slate-700">
                        {exp.createdBy || 'كاشير'}
                      </td>
                      <td className="px-3 py-2.5 font-black text-rose-700 tabular-nums whitespace-nowrap">
                        -{formatMoneyEgp(exp.amount)} {currency}
                      </td>
                      <td className="px-3 py-2.5 text-left">
                        <button
                          type="button"
                          onClick={() => onPrintExpenseVoucher(exp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FAF6F0] hover:bg-[#D4AF37] text-[#231710] border border-[#E8E0D5] text-[11px] font-cairo font-extrabold cursor-pointer transition whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5 shrink-0" />
                          <span>طباعة إيصال</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
