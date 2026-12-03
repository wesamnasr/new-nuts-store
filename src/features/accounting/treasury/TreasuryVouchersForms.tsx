'use client';

import React from 'react';
import { ArrowRightLeft, Wallet } from 'lucide-react';
import type { TreasuryAccountId, TreasuryTransaction } from '@/types/store';
import { TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { ACCOUNT_ORDER } from './treasury.constants';

interface TreasuryVouchersFormsProps {
  voucherDirection: 'in' | 'out';
  setVoucherDirection: (d: 'in' | 'out') => void;
  voucherAccount: TreasuryAccountId;
  setVoucherAccount: (a: TreasuryAccountId) => void;
  voucherCategory: TreasuryTransaction['category'];
  setVoucherCategory: (c: TreasuryTransaction['category']) => void;
  voucherAmount: string;
  setVoucherAmount: (v: string) => void;
  voucherTitle: string;
  setVoucherTitle: (v: string) => void;
  voucherNotes: string;
  setVoucherNotes: (v: string) => void;
  submittingVoucher: boolean;
  onCreateVoucher: (e: React.FormEvent) => void;
  fromAccount: TreasuryAccountId;
  setFromAccount: (a: TreasuryAccountId) => void;
  toAccount: TreasuryAccountId;
  setToAccount: (a: TreasuryAccountId) => void;
  transferAmount: string;
  setTransferAmount: (v: string) => void;
  transferNotes: string;
  setTransferNotes: (v: string) => void;
  submittingTransfer: boolean;
  onTransferFunds: (e: React.FormEvent) => void;
}

export default function TreasuryVouchersForms({
  voucherDirection,
  setVoucherDirection,
  voucherAccount,
  setVoucherAccount,
  voucherCategory,
  setVoucherCategory,
  voucherAmount,
  setVoucherAmount,
  voucherTitle,
  setVoucherTitle,
  voucherNotes,
  setVoucherNotes,
  submittingVoucher,
  onCreateVoucher,
  fromAccount,
  setFromAccount,
  toAccount,
  setToAccount,
  transferAmount,
  setTransferAmount,
  transferNotes,
  setTransferNotes,
  submittingTransfer,
  onTransferFunds,
}: TreasuryVouchersFormsProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <form
        onSubmit={onCreateVoucher}
        className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E8E0D5] space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-black text-[#231710]">
          <Wallet className="w-4 h-4 text-[#9A6836]" />
          <span>تسجيل سند قبض (إيداع) أو سند صرف (مصروفات/سحب)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">نوع السند</label>
            <select
              value={voucherDirection}
              onChange={(e) => {
                const dir = e.target.value as 'in' | 'out';
                setVoucherDirection(dir);
                setVoucherCategory(dir === 'in' ? 'owner_deposit' : 'general_expense');
              }}
              className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-bold bg-[#FAF6F0]"
            >
              <option value="in">سند قبض / إيداع وارد (+)</option>
              <option value="out">سند صرف / مصروف صادر (-)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">الحساب المالي</label>
            <select
              value={voucherAccount}
              onChange={(e) => setVoucherAccount(e.target.value as TreasuryAccountId)}
              className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-bold bg-[#FAF6F0]"
            >
              {ACCOUNT_ORDER.map((k) => (
                <option key={k} value={k}>
                  {TREASURY_ACCOUNT_META[k].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">المبلغ (ج.م)</label>
            <input
              type="number"
              min="1"
              step="0.5"
              required
              value={voucherAmount}
              onChange={(e) => setVoucherAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-black"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">
              التصنيف المحاسبي
            </label>
            <select
              value={voucherCategory}
              onChange={(e) =>
                setVoucherCategory(e.target.value as TreasuryTransaction['category'])
              }
              className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-bold"
            >
              {voucherDirection === 'in' ? (
                <>
                  <option value="owner_deposit">إيداع تمويل / رأس مال</option>
                  <option value="electronic_settlement">تسوية مقبوضات إلكترونية</option>
                </>
              ) : (
                <>
                  <option value="general_expense">مصروفات إدارية / إيجار / رواتب</option>
                  <option value="owner_withdrawal">مسحوبات مالك / أرباح</option>
                </>
              )}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            required
            value={voucherTitle}
            onChange={(e) => setVoucherTitle(e.target.value)}
            placeholder="بيان السند (مثال: سداد إيجار المحل / تغذية الخزينة)..."
            className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-bold"
          />
          <input
            type="text"
            value={voucherNotes}
            onChange={(e) => setVoucherNotes(e.target.value)}
            placeholder="ملاحظات إضافية (اختياري)..."
            className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={submittingVoucher}
          className="px-4 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {submittingVoucher ? 'جاري التسجيل...' : 'حفظ السند بالخزينة'}
        </button>
      </form>

      <form
        onSubmit={onTransferFunds}
        className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E8E0D5] space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-black text-[#231710]">
          <ArrowRightLeft className="w-4 h-4 text-[#9A6836]" />
          <span>تحويل مالي داخلي بين الخزينة والبنوك / المحافظ</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">
              السحب من حساب
            </label>
            <select
              value={fromAccount}
              onChange={(e) => setFromAccount(e.target.value as TreasuryAccountId)}
              className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-bold bg-[#FAF6F0]"
            >
              {ACCOUNT_ORDER.map((k) => (
                <option key={k} value={k}>
                  {TREASURY_ACCOUNT_META[k].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">
              الإيداع في حساب
            </label>
            <select
              value={toAccount}
              onChange={(e) => setToAccount(e.target.value as TreasuryAccountId)}
              className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-bold bg-[#FAF6F0]"
            >
              {ACCOUNT_ORDER.map((k) => (
                <option key={k} value={k}>
                  {TREASURY_ACCOUNT_META[k].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">
              قيمة التحويل (ج.م)
            </label>
            <input
              type="number"
              min="1"
              step="0.5"
              required
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-black"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">
              بيان / مرجع التحويل
            </label>
            <input
              type="text"
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              placeholder="مثال: تسييل محفظة فودافون كاش للخزينة..."
              className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={submittingTransfer}
          className="px-4 py-2 rounded-xl bg-[#9A6836] hover:bg-[#82562B] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {submittingTransfer ? 'جاري التحويل...' : 'تنفيذ التحويل بين الحسابين'}
        </button>
      </form>
    </div>
  );
}
