'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, Banknote, PlusCircle } from 'lucide-react';
import type { PosExpense, PosShift } from '@/types/store';
import {
  EXPENSE_CATEGORY_LABELS,
  filterCurrentShiftExpenses,
  formatMoneyEgp,
  QUICK_EXPENSE_PRESETS,
} from './shift-drawer.helpers';

interface PosDrawerOpsTabProps {
  activeShift: PosShift;
  posExpenses: PosExpense[];
  canSeeProfits: boolean;
  maxCashierExpenseWithoutPin: number;
  expenseCategories: Array<{ key: string; label: string }>;
  posLoading: boolean;
  onAddExpense: (
    title: string,
    amount: number,
    category: string
  ) => Promise<{ ok: boolean; error?: string } | void>;
  onCashMovement?: (payload: {
    movementType: 'cash_drop' | 'cash_topup';
    amount: number;
    reason: string;
  }) => Promise<void>;
}

export default function PosDrawerOpsTab({
  activeShift,
  posExpenses,
  canSeeProfits,
  maxCashierExpenseWithoutPin,
  expenseCategories,
  posLoading,
  onAddExpense,
  onCashMovement,
}: PosDrawerOpsTabProps) {
  const [opsMode, setOpsMode] = useState<'expense' | 'movement'>('expense');
  const [expenseScope, setExpenseScope] = useState<'shift' | 'all'>('shift');

  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseAmount, setExpenseAmount] = useState<number>(50);
  const [expenseCategory, setExpenseCategory] = useState<string>('packaging');

  const [movementType, setMovementType] = useState<'cash_drop' | 'cash_topup'>('cash_drop');
  const [movementAmount, setMovementAmount] = useState<number>(500);
  const [movementReason, setMovementReason] = useState('');

  const prevExpensesCountRef = useRef<number>(posExpenses.length);
  useEffect(() => {
    if (posExpenses.length > prevExpensesCountRef.current) {
      setExpenseTitle('');
      setExpenseAmount(50);
    }
    prevExpensesCountRef.current = posExpenses.length;
  }, [posExpenses.length]);

  const shiftExpenses = useMemo(
    () => filterCurrentShiftExpenses(posExpenses, activeShift),
    [posExpenses, activeShift]
  );
  const displayedExpenses = expenseScope === 'shift' ? shiftExpenses : posExpenses;
  const displayedTotal = useMemo(
    () => displayedExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [displayedExpenses]
  );
  const shiftMovements = activeShift.cashMovements || [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Right Column (5 cols): Action Form Card (Petty Cash OR Mid-Shift Cash Movement) */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs">
        <div className="p-2 bg-[#FAF6F0] border-b border-[#E8E0D5] grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setOpsMode('expense')}
            className={`min-h-[40px] rounded-xl text-xs font-cairo font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              opsMode === 'expense'
                ? 'bg-[#231710] text-[#FAF6F0] shadow-xs'
                : 'bg-white text-[#231710] border border-[#E8E0D5] hover:bg-[#F3ECE1]'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>مصروف نثري من الدرج</span>
          </button>

          <button
            type="button"
            disabled={!onCashMovement}
            onClick={() => setOpsMode('movement')}
            className={`min-h-[40px] rounded-xl text-xs font-cairo font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-40 ${
              opsMode === 'movement'
                ? 'bg-[#231710] text-[#FAF6F0] shadow-xs'
                : 'bg-white text-[#231710] border border-[#E8E0D5] hover:bg-[#F3ECE1]'
            }`}
          >
            <ArrowDownUp className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>سحب فائض / تغذية فكّة</span>
          </button>
        </div>

        {opsMode === 'expense' ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!expenseTitle.trim() || expenseAmount <= 0) return;
              const expRes = await onAddExpense(expenseTitle.trim(), expenseAmount, expenseCategory);
              if (!expRes || expRes.ok) {
                setExpenseTitle('');
                setExpenseAmount(50);
              }
            }}
            className="p-4 space-y-3.5"
          >
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[#6B5B4E] block">اختصارات سريعة باللمس:</span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_EXPENSE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setExpenseTitle(preset.label);
                      setExpenseCategory(preset.category);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#FAF6F0] hover:bg-[#F3ECE1] border border-[#E8E0D5] text-[11px] font-bold text-[#231710] cursor-pointer transition"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold block mb-1 text-[#231710]">بيان المصروف:</label>
              <input
                type="text"
                value={expenseTitle}
                onChange={(e) => setExpenseTitle(e.target.value)}
                placeholder="مثال: ثلج وحليب لبار القهوة / أكياس..."
                className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-bold block mb-1 text-[#231710]">المبلغ (ج.م):</label>
                <input
                  type="number"
                  min={1}
                  value={expenseAmount || ''}
                  onChange={(e) => setExpenseAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-sm font-extrabold tabular-nums outline-none"
                />
                <div className="flex items-center gap-1 mt-1.5 tabular-nums">
                  {[20, 50, 100, 150].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setExpenseAmount(amt)}
                      className={`flex-1 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                        expenseAmount === amt
                          ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B]'
                          : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                      }`}
                    >
                      {amt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold block mb-1 text-[#231710]">التصنيف:</label>
                <select
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value)}
                  className="w-full min-h-[42px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-2.5 py-2 text-xs font-bold outline-none"
                >
                  {expenseCategories.length > 0 ? (
                    expenseCategories.map((ec) => (
                      <option key={ec.key} value={ec.key}>
                        {ec.label}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="packaging">أكياس وتغليف واستيكرات</option>
                      <option value="raw_materials">خامات ومستلزمات بار القهوة</option>
                      <option value="delivery_rider">حساب طيار دليفري</option>
                      <option value="utilities">كهرباء / مياه / نظافة</option>
                      <option value="other">مصروفات نثرية أخرى</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            {!canSeeProfits && (
              <p className="text-[11px] text-[#6B5B4E] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 font-bold">
                المصروفات الأعلى من {maxCashierExpenseWithoutPin} ج.م تطلب اعتماد كود المدير السري تلقائياً.
              </p>
            )}

            <button
              type="submit"
              disabled={posLoading || !expenseTitle.trim() || expenseAmount <= 0}
              className="w-full min-h-[44px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 text-white font-cairo font-extrabold text-xs py-3 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <PlusCircle className="w-4 h-4 text-[#D4AF37]" />
              <span>خصم المصروف من الدرج وتوثيقه</span>
            </button>
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!onCashMovement || !movementReason.trim() || movementAmount <= 0) return;
              await onCashMovement({
                movementType,
                amount: movementAmount,
                reason: movementReason.trim(),
              });
              setMovementReason('');
              setMovementAmount(500);
            }}
            className="p-4 space-y-3.5"
          >
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMovementType('cash_drop')}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-cairo font-extrabold border cursor-pointer transition ${
                  movementType === 'cash_drop'
                    ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                }`}
              >
                سحب فائض للخزينة
              </button>
              <button
                type="button"
                onClick={() => setMovementType('cash_topup')}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-cairo font-extrabold border cursor-pointer transition ${
                  movementType === 'cash_topup'
                    ? 'bg-[#166534] text-white border-[#166534]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                }`}
              >
                تغذية فكّة للدرج
              </button>
            </div>

            <div>
              <label className="text-xs font-bold block mb-1 text-[#231710]">المبلغ (ج.م):</label>
              <input
                type="number"
                min={1}
                value={movementAmount || ''}
                onChange={(e) => setMovementAmount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-sm font-extrabold tabular-nums outline-none"
              />
              <div className="flex items-center gap-1.5 mt-1.5 tabular-nums">
                {[200, 500, 1000, 2000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setMovementAmount(amt)}
                    className={`flex-1 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                      movementAmount === amt
                        ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B]'
                        : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                    }`}
                  >
                    {amt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold block mb-1 text-[#231710]">
                البيان / السبب {!canSeeProfits && '(يتطلب كود المدير)'}:
              </label>
              <input
                type="text"
                value={movementReason}
                onChange={(e) => setMovementReason(e.target.value)}
                placeholder={
                  movementType === 'cash_drop'
                    ? 'مثال: توريد فائض النقدية للخزينة الرئيسية'
                    : 'مثال: تغذية فكّة فئات 10 و20 ج.م للدرج'
                }
                className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={posLoading || !movementReason.trim() || movementAmount <= 0}
              className="w-full min-h-[44px] bg-[#D4AF37] hover:bg-[#c39e2b] disabled:opacity-40 text-[#231710] font-cairo font-extrabold text-xs py-3 rounded-xl cursor-pointer transition"
            >
              تنفيذ وتوثيق الحركة بالدرج
            </button>

            {shiftMovements.length > 0 && (
              <div className="pt-2 border-t border-[#E8E0D5] space-y-1.5">
                <span className="text-[11px] font-bold text-[#6B5B4E] block">
                  حركات السحب والتغذية في الوردية الحالية ({shiftMovements.length}):
                </span>
                <div className="space-y-1 max-h-36 overflow-y-auto tabular-nums">
                  {shiftMovements.map((mv) => (
                    <div
                      key={mv.id}
                      className="flex items-center justify-between gap-2 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="font-bold text-[#231710] truncate">{mv.reason || 'حركة نقدية'}</span>
                      <strong
                        className={mv.type === 'cash_drop' ? 'text-[#B91C1C]' : 'text-[#166534]'}
                      >
                        {mv.type === 'cash_drop' ? '-' : '+'}
                        {formatMoneyEgp(mv.amount)} ج.م
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </form>
        )}
      </div>

      {/* Left Column (7 cols): Clean Filtered Drawer Expenses Log */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-[#FAF6F0] border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Banknote className="w-4 h-4 text-[#C88A4B]" />
            <h3 className="font-cairo font-extrabold text-xs sm:text-sm text-[#231710]">
              سجل المصروفات المسحوبة من الدرج ({displayedExpenses.length})
            </h3>
            <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[#B91C1C] text-[11px] font-extrabold tabular-nums">
              -{formatMoneyEgp(displayedTotal)} ج.م
            </span>
          </div>

          <div className="inline-flex items-center rounded-xl bg-white border border-[#E8E0D5] p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setExpenseScope('shift')}
              className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                expenseScope === 'shift' ? 'bg-[#231710] text-white' : 'text-[#6B5B4E]'
              }`}
            >
              الوردية الحالية ({shiftExpenses.length})
            </button>
            <button
              type="button"
              onClick={() => setExpenseScope('all')}
              className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                expenseScope === 'all' ? 'bg-[#231710] text-white' : 'text-[#6B5B4E]'
              }`}
            >
              كل السجل ({posExpenses.length})
            </button>
          </div>
        </div>

        {displayedExpenses.length === 0 ? (
          <div className="p-10 text-center text-xs font-bold text-[#6B5B4E]">
            {expenseScope === 'shift'
              ? 'لا توجد مصروفات نثرية مسحوبة من الدرج في هذه الوردية حتى الآن.'
              : 'لا توجد مصروفات نثرية مسجلة حتى الآن.'}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[380px]">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF6F0]/60 text-[#6B5B4E] font-cairo font-bold border-b border-[#E8E0D5]">
                  <th className="py-2.5 px-3.5">البيان</th>
                  <th className="py-2.5 px-3">التصنيف</th>
                  <th className="py-2.5 px-3">الوقت</th>
                  <th className="py-2.5 px-3.5 text-left">المبلغ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D5] tabular-nums">
                {displayedExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#FAF6F0]/60 transition">
                    <td className="py-2.5 px-3.5 font-bold text-[#231710]">{exp.title}</td>
                    <td className="py-2.5 px-3 text-[11px] text-[#6B5B4E]">
                      {EXPENSE_CATEGORY_LABELS[exp.category] || exp.category}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-[#6B5B4E]">
                      {new Date(exp.createdAt).toLocaleTimeString('ar-EG', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-3.5 text-left font-cairo font-extrabold text-[#B91C1C]">
                      -{formatMoneyEgp(exp.amount)} ج.م
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
