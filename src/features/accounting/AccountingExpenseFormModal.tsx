'use client';

import React from 'react';
import { Save, X } from 'lucide-react';
import type {
  CustomExpenseCategory,
  PosExpense,
  TreasuryAccountId,
} from '@/types/store';
import { TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { EXPENSE_CATEGORY_LABELS } from './accounting.constants';
import { ACCOUNT_ORDER } from './treasury/treasury.constants';

interface AccountingExpenseFormModalProps {
  mode: 'add' | 'edit' | null;
  editingTarget: PosExpense | null;
  titleInput: string;
  setTitleInput: (v: string) => void;
  amountInput: string;
  setAmountInput: (v: string) => void;
  categoryInput: string;
  setCategoryInput: (v: string) => void;
  accountInput: TreasuryAccountId;
  setAccountInput: (a: TreasuryAccountId) => void;
  notesInput: string;
  setNotesInput: (v: string) => void;
  expenseCategories?: CustomExpenseCategory[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function AccountingExpenseFormModal({
  mode,
  editingTarget,
  titleInput,
  setTitleInput,
  amountInput,
  setAmountInput,
  categoryInput,
  setCategoryInput,
  accountInput,
  setAccountInput,
  notesInput,
  setNotesInput,
  expenseCategories,
  saving,
  onClose,
  onSubmit,
}: AccountingExpenseFormModalProps) {
  if (!mode) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={onSubmit}
        className="bg-white w-full max-w-lg rounded-2xl border border-[#E8E0D5] shadow-2xl overflow-hidden font-cairo"
      >
        <div className="bg-[#231710] text-white px-5 py-3.5 flex items-center justify-between">
          <h4 className="font-extrabold text-sm">
            {mode === 'edit'
              ? 'تعديل مصروف تشغيلي'
              : 'تسجيل مصروف من الخزينة أو الحسابات البنكية'}
          </h4>
          <button
            type="button"
            onClick={onClose}
            className="p-1 bg-white/10 hover:bg-white/20 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {(!editingTarget || !editingTarget.shiftId) && (
            <div>
              <label className="block font-extrabold text-[#231710] mb-1.5">
                حساب الصرف (مستقل عن درج الكاشير المفتوح):
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {ACCOUNT_ORDER.map((accId) => (
                  <button
                    key={accId}
                    type="button"
                    onClick={() => setAccountInput(accId)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                      accountInput === accId
                        ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B]'
                        : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                    }`}
                  >
                    {TREASURY_ACCOUNT_META[accId].label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block font-bold text-[#6B5A4E] mb-1">بيان المصروف</label>
            <input
              type="text"
              required
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="مثال: إيجار المحل، فاتورة كهرباء، رواتب، صيانة..."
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
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-black"
              />
            </div>
            <div>
              <label className="block font-bold text-[#6B5A4E] mb-1">التصنيف</label>
              <select
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
              >
                {expenseCategories && expenseCategories.length > 0
                  ? expenseCategories
                      .filter((ec) => ec.active !== false || ec.key === categoryInput)
                      .map((ec) => (
                        <option key={ec.key} value={ec.key}>
                          {ec.label}
                        </option>
                      ))
                  : Object.entries(EXPENSE_CATEGORY_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-[#6B5A4E] mb-1">ملاحظات (اختياري)</label>
            <input
              type="text"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="رقم إيصال أو اسم المستلم..."
              className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5"
            />
          </div>
        </div>

        <div className="px-4 py-3 bg-[#FAF6F0] border-t border-[#E8E0D5] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-white border border-[#E8E0D5] text-xs font-bold cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ وصرف المصروف'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
