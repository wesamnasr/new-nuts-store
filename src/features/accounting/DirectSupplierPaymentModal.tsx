'use client';

import React from 'react';
import { Printer, X } from 'lucide-react';
import type { SupplyInvoice, TreasuryAccountId } from '@/types/store';
import { TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { ACCOUNT_ORDER, type SupplierStatementRow } from './treasury/treasury.constants';

interface DirectSupplierPaymentModalProps {
  isOpen: boolean;
  currency: string;
  payableSuppliers: SupplierStatementRow[];
  suppliersStatement: SupplierStatementRow[];
  activeSupplierInvoices: SupplyInvoice[];
  selectedSupplierKey: string;
  setSelectedSupplierKey: (v: string) => void;
  selectedInvoiceId: string;
  setSelectedInvoiceId: (v: string) => void;
  payAmountInput: string;
  setPayAmountInput: (v: string) => void;
  payAccount: TreasuryAccountId;
  setPayAccount: (a: TreasuryAccountId) => void;
  payReference: string;
  setPayReference: (v: string) => void;
  payNotes: string;
  setPayNotes: (v: string) => void;
  maxPayableNow: number;
  submittingPay: boolean;
  payError: string;
  onClose: () => void;
  onSubmitPayment: (shouldPrint: boolean) => void;
}

export default function DirectSupplierPaymentModal({
  isOpen,
  currency,
  payableSuppliers,
  suppliersStatement,
  activeSupplierInvoices,
  selectedSupplierKey,
  setSelectedSupplierKey,
  selectedInvoiceId,
  setSelectedInvoiceId,
  payAmountInput,
  setPayAmountInput,
  payAccount,
  setPayAccount,
  payReference,
  setPayReference,
  payNotes,
  setPayNotes,
  maxPayableNow,
  submittingPay,
  payError,
  onClose,
  onSubmitPayment,
}: DirectSupplierPaymentModalProps) {
  if (!isOpen) return null;

  const activeSupplierRow =
    suppliersStatement.find(
      (s) => s.supplierId === selectedSupplierKey || s.supplierName === selectedSupplierKey
    ) || null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 font-cairo tabular-nums"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submittingPay) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmitPayment(true);
        }}
        className="bg-white rounded-2xl max-w-lg w-full border border-[#E8E0D5] shadow-2xl overflow-hidden"
      >
        <div className="bg-[#231710] text-white px-5 py-3.5 flex items-center justify-between">
          <h3 className="font-extrabold text-sm">تسجيل دفعة سداد لمورد</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div>
            <label className="block font-extrabold text-[#231710] mb-1">اختر المورد:</label>
            <select
              value={selectedSupplierKey}
              onChange={(e) => {
                const nextKey = e.target.value;
                setSelectedSupplierKey(nextKey);
                setSelectedInvoiceId('fifo_account');
                const row = suppliersStatement.find(
                  (s) => s.supplierId === nextKey || s.supplierName === nextKey
                );
                setPayAmountInput(row && row.remainingPayable > 0 ? String(row.remainingPayable) : '');
              }}
              className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold text-[#231710]"
            >
              {payableSuppliers.map((s) => (
                <option key={s.supplierId} value={s.supplierId}>
                  {s.supplierName} — المتبقي: {s.remainingPayable.toLocaleString('ar-EG')} {currency}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-extrabold text-[#231710] mb-1">
              توجيه الدفعة (فاتورة محددة أو دفعة من الحساب):
            </label>
            <select
              value={selectedInvoiceId}
              onChange={(e) => {
                const nextInv = e.target.value;
                setSelectedInvoiceId(nextInv);
                if (nextInv === 'fifo_account' && activeSupplierRow) {
                  setPayAmountInput(String(activeSupplierRow.remainingPayable));
                } else {
                  const inv = activeSupplierInvoices.find((i) => i.id === nextInv);
                  if (inv) {
                    const rem =
                      typeof inv.remainingAmount === 'number'
                        ? inv.remainingAmount
                        : Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0) - (inv.returnedAmount || 0));
                    setPayAmountInput(String(rem));
                  }
                }
              }}
              className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold text-[#231710]"
            >
              <option value="fifo_account">
                دفعة من الحساب العام للمورد (توزع أقدم الفواتير أولاً)
              </option>
              {activeSupplierInvoices.map((inv) => {
                const rem =
                  typeof inv.remainingAmount === 'number'
                    ? inv.remainingAmount
                    : Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0) - (inv.returnedAmount || 0));
                return (
                  <option key={inv.id} value={inv.id}>
                    فاتورة #{inv.invoiceNumber} — متبقي: {rem.toLocaleString('ar-EG')} {currency}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block font-extrabold text-[#231710] mb-1.5">حساب السداد:</label>
            <div className="grid grid-cols-2 gap-1.5">
              {ACCOUNT_ORDER.map((accId) => (
                <button
                  key={accId}
                  type="button"
                  onClick={() => setPayAccount(accId)}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                    payAccount === accId
                      ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B]'
                      : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                  }`}
                >
                  {TREASURY_ACCOUNT_META[accId].label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-extrabold text-[#231710]">المبلغ المسدد ({currency}):</label>
                <button
                  type="button"
                  onClick={() => setPayAmountInput(String(maxPayableNow))}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  كامل المستحق ({maxPayableNow})
                </button>
              </div>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max={maxPayableNow || undefined}
                required
                value={payAmountInput}
                onChange={(e) => setPayAmountInput(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#C88A4B]/60 rounded-xl px-3 py-1.5 text-sm font-black text-[#231710]"
              />
            </div>

            <div>
              <label className="block font-bold text-[#6B5A4E] mb-1">
                مرجع التحويل / رقم الشيك (اختياري):
              </label>
              <input
                type="text"
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="رقم العملية إن وجد..."
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-[#6B5A4E] mb-1">ملاحظات السداد (اختياري):</label>
            <input
              type="text"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder="اسم المندوب المستلم أو بيان الدفعة..."
              className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5"
            />
          </div>

          {payError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 font-bold">
              {payError}
            </div>
          )}
        </div>

        <div className="px-4 py-3 bg-[#FAF6F0] border-t border-[#E8E0D5] flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={submittingPay}
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#E8E0D5] text-xs font-bold cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={submittingPay}
            onClick={() => onSubmitPayment(false)}
            className="px-4 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            حفظ فقط
          </button>
          <button
            type="submit"
            disabled={submittingPay}
            className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] border border-[#C88A4B] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{submittingPay ? 'جارٍ التسجيل...' : 'سداد وطباعة إيصال'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
