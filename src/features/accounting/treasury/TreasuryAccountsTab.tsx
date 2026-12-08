'use client';

import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CreditCard,
  Pencil,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type { TreasuryAccountId, TreasuryTransaction } from '@/types/store';
import { TREASURY_ACCOUNT_META, TreasuryAccountBalance } from '@/lib/treasury';
import { ACCOUNT_ORDER, CATEGORY_LABELS } from './treasury.constants';
import TreasuryVouchersForms from './TreasuryVouchersForms';

interface TreasuryAccountsTabProps {
  readOnly: boolean;
  canAdminister?: boolean;
  accounts: Record<TreasuryAccountId, TreasuryAccountBalance> | null;
  filteredTransactions: TreasuryTransaction[];
  txAccountFilter: TreasuryAccountId | 'all';
  setTxAccountFilter: (val: TreasuryAccountId | 'all') => void;
  reversingTxId: string | null;
  onOpenEditTxModal: (tx: TreasuryTransaction) => void;
  onReverseTx: (tx: TreasuryTransaction) => void;
  editingTx: TreasuryTransaction | null;
  setEditingTx: (tx: TreasuryTransaction | null) => void;
  editTxTitle: string;
  setEditTxTitle: (v: string) => void;
  editTxAmount: string;
  setEditTxAmount: (v: string) => void;
  editTxAccount: TreasuryAccountId;
  setEditTxAccount: (a: TreasuryAccountId) => void;
  editTxDirection: 'in' | 'out';
  setEditTxDirection: (d: 'in' | 'out') => void;
  editTxNotes: string;
  setEditTxNotes: (v: string) => void;
  savingTxEdit: boolean;
  onSaveTxEdit: (e: React.FormEvent) => void;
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

export default function TreasuryAccountsTab(props: TreasuryAccountsTabProps) {
  const {
    readOnly,
    canAdminister = !readOnly,
    accounts,
    filteredTransactions,
    txAccountFilter,
    setTxAccountFilter,
    reversingTxId,
    onOpenEditTxModal,
    onReverseTx,
    editingTx,
    setEditingTx,
    editTxTitle,
    setEditTxTitle,
    editTxAmount,
    setEditTxAmount,
    editTxAccount,
    setEditTxAccount,
    editTxDirection,
    setEditTxDirection,
    editTxNotes,
    setEditTxNotes,
    savingTxEdit,
    onSaveTxEdit,
  } = props;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        {ACCOUNT_ORDER.map((accKey) => {
          const acc = accounts?.[accKey] || {
            accountId: accKey,
            label: TREASURY_ACCOUNT_META[accKey].label,
            subtitle: TREASURY_ACCOUNT_META[accKey].subtitle,
            totalIn: 0,
            totalOut: 0,
            balance: 0,
          };
          const isSelected = txAccountFilter === accKey;
          return (
            <button
              key={accKey}
              type="button"
              onClick={() => setTxAccountFilter(isSelected ? 'all' : accKey)}
              className={`text-right rounded-2xl p-3.5 border transition cursor-pointer ${
                isSelected
                  ? 'bg-[#231710] text-white border-[#231710] shadow-sm'
                  : 'bg-white hover:bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className={isSelected ? 'text-[#FAF6F0]/85' : 'text-[#6B5A4E]'}>
                  {acc.label}
                </span>
                {accKey === 'main_safe' ? (
                  <Banknote className={`w-4 h-4 ${isSelected ? 'text-[#D4AF37]' : 'text-emerald-700'}`} />
                ) : (
                  <CreditCard className={`w-4 h-4 ${isSelected ? 'text-[#D4AF37]' : 'text-[#0F1E3A]'}`} />
                )}
              </div>
              <div className={`text-lg font-black mt-1 ${isSelected ? 'text-[#D4AF37]' : 'text-[#231710]'}`}>
                {acc.balance.toLocaleString('ar-EG')} ج.م
              </div>
              <div className="flex items-center gap-2 text-[11px] mt-1">
                <span className={isSelected ? 'text-emerald-300' : 'text-emerald-700'}>
                  وارد: +{acc.totalIn.toLocaleString('ar-EG')}
                </span>
                <span className={isSelected ? 'text-rose-300' : 'text-rose-700'}>
                  صادر: -{acc.totalOut.toLocaleString('ar-EG')}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {!readOnly && <TreasuryVouchersForms {...props} />}

      {/* Treasury Transactions Ledger */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="p-4 border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black text-[#231710]">
            دفتر حركات الخزينة والحسابات البنكية ({filteredTransactions.length} حركة)
          </span>
          <select
            value={txAccountFilter}
            onChange={(e) => setTxAccountFilter(e.target.value as any)}
            className="px-3 py-1.5 rounded-xl border border-[#E8E0D5] bg-[#FAF6F0] text-xs font-bold"
          >
            <option value="all">كل الحسابات المالية</option>
            {ACCOUNT_ORDER.map((k) => (
              <option key={k} value={k}>
                {TREASURY_ACCOUNT_META[k].label}
              </option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#FAF6F0] text-[#6B5A4E] font-bold border-b border-[#E8E0D5]">
              <tr>
                <th className="p-3">رقم السند</th>
                <th className="p-3">الحساب</th>
                <th className="p-3">النوع</th>
                <th className="p-3">البيان</th>
                <th className="p-3">المبلغ</th>
                <th className="p-3">المسؤول</th>
                <th className="p-3">التوقيت</th>
                {canAdminister && <th className="p-3 text-center">إجراءات المدير</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2ECE2]">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={canAdminister ? 8 : 7} className="p-6 text-center text-[#6B5A4E] font-bold">
                    لا توجد حركات خزينة مسجلة بعد — تُرحَّل تقفيلات الورديات والسندات هنا تلقائياً
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#FAF6F0]/50">
                    <td className="p-3 font-mono font-bold text-[#231710]">{tx.txNumber}</td>
                    <td className="p-3 font-bold">
                      {TREASURY_ACCOUNT_META[tx.accountId]?.label || tx.accountId}
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          tx.direction === 'in'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {tx.direction === 'in' ? (
                          <ArrowDownLeft className="w-3 h-3" />
                        ) : (
                          <ArrowUpRight className="w-3 h-3" />
                        )}
                        {CATEGORY_LABELS[tx.category] || tx.category}
                      </span>
                    </td>
                    <td className="p-3 font-bold text-[#231710]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={tx.reversed ? 'line-through opacity-65' : ''}>
                          {tx.title}
                        </span>
                        {tx.reversed && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                            تم عكسه
                          </span>
                        )}
                        {tx.reversalOfTxId && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold">
                            قيد عكسي
                          </span>
                        )}
                      </div>
                      {tx.notes && (
                        <span className="block text-[11px] text-[#6B5A4E] font-normal">
                          {tx.notes}
                        </span>
                      )}
                    </td>
                    <td
                      className={`p-3 font-mono font-black ${
                        tx.direction === 'in' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {tx.direction === 'in' ? '+' : '-'}
                      {tx.amount.toLocaleString('ar-EG')} ج.م
                    </td>
                    <td className="p-3 text-[#6B5A4E] font-bold">{tx.recordedBy}</td>
                    <td className="p-3 text-[#6B5A4E]">
                      {new Date(tx.createdAt).toLocaleString('ar-EG')}
                    </td>
                    {canAdminister && (
                      <td className="p-3 text-center whitespace-nowrap">
                        {tx.reversed || tx.reversalOfTxId ? (
                          <span className="text-[11px] text-[#6B5A4E] font-bold">مؤرشف</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenEditTxModal(tx)}
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              title="تعديل الحركة (خارج الفترة المغلقة)"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>تعديل</span>
                            </button>
                            <button
                              type="button"
                              disabled={reversingTxId === tx.id}
                              onClick={() => onReverseTx(tx)}
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                              title="إصدار قيد عكسي محاسبي غير قابل للحذف"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>قيد عكسي</span>
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Treasury Voucher Modal */}
      {editingTx && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3"
        >
          <form
            onSubmit={onSaveTxEdit}
            className="bg-white w-full max-w-lg rounded-3xl border border-[#E8E0D5] shadow-2xl overflow-hidden"
          >
            <div className="bg-[#231710] text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="font-cairo font-black text-sm text-[#D4AF37]">
                تعديل حركة الخزينة #{editingTx.txNumber}
              </h4>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="p-1.5 bg-white/10 hover:bg-white/20 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#6B5A4E] mb-1">الحساب المالي</label>
                  <select
                    value={editTxAccount}
                    onChange={(e) => setEditTxAccount(e.target.value as TreasuryAccountId)}
                    className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
                  >
                    {ACCOUNT_ORDER.map((k) => (
                      <option key={k} value={k}>
                        {TREASURY_ACCOUNT_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#6B5A4E] mb-1">النوع</label>
                  <select
                    value={editTxDirection}
                    onChange={(e) => setEditTxDirection(e.target.value as 'in' | 'out')}
                    className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
                  >
                    <option value="in">وارد / إيداع (+)</option>
                    <option value="out">صادر / صرف (-)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#6B5A4E] mb-1">المبلغ (ج.م)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={editTxAmount}
                  onChange={(e) => setEditTxAmount(e.target.value)}
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-black"
                />
              </div>
              <div>
                <label className="block font-bold text-[#6B5A4E] mb-1">البيان</label>
                <input
                  type="text"
                  required
                  value={editTxTitle}
                  onChange={(e) => setEditTxTitle(e.target.value)}
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-[#6B5A4E] mb-1">ملاحظات</label>
                <input
                  type="text"
                  value={editTxNotes}
                  onChange={(e) => setEditTxNotes(e.target.value)}
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-[#FAF6F0] border-t border-[#E8E0D5] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="px-4 py-2 rounded-xl bg-white border border-[#E8E0D5] text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingTxEdit}
                className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingTxEdit ? 'جاري الحفظ...' : 'حفظ التعديل'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
