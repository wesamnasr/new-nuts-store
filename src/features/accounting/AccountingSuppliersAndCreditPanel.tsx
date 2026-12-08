'use client';

import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Plus, Printer, RefreshCw, Truck, Users } from 'lucide-react';
import type {
  StoreSettings,
  SupplierPaymentRecord,
  SupplyInvoice,
  TreasuryAccountId,
} from '@/types/store';
import { TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { broadcastLiveSync } from '@/lib/live-sync';
import CreditReceivablesTab from './treasury/CreditReceivablesTab';
import { getTokenHeader } from './treasury/treasury.constants';
import { useTreasuryWorkspace } from './treasury/useTreasuryWorkspace';
import DirectSupplierPaymentModal from './DirectSupplierPaymentModal';
import SupplierPaymentVoucherModal, {
  formatSupplierPaymentCode,
} from './SupplierPaymentVoucherModal';

interface AccountingSuppliersAndCreditPanelProps {
  supplyInvoices: SupplyInvoice[];
  settings: StoreSettings;
  currency: string;
  canRecord: boolean;
  canAdminister: boolean;
  onRefreshStore: () => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function AccountingSuppliersAndCreditPanel({
  supplyInvoices,
  settings,
  currency,
  canRecord,
  canAdminister,
  onRefreshStore,
  showToast,
}: AccountingSuppliersAndCreditPanelProps) {
  const [section, setSection] = useState<'suppliers' | 'customers'>('suppliers');
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedSupplierKey, setSelectedSupplierKey] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('fifo_account');
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payAccount, setPayAccount] = useState<TreasuryAccountId>('main_safe');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payError, setPayError] = useState('');
  const [printedVoucher, setPrintedVoucher] = useState<{
    payment: SupplierPaymentRecord;
    remainingBalance?: number;
  } | null>(null);

  const ws = useTreasuryWorkspace({
    readOnly: !canRecord,
    supplyInvoices,
    onRefreshStore,
  });

  const unpaidApprovedBySupplier = useMemo(() => {
    const map = new Map<string, SupplyInvoice[]>();
    for (const inv of supplyInvoices) {
      if (inv.status !== 'approved') continue;
      const rem =
        typeof inv.remainingAmount === 'number'
          ? inv.remainingAmount
          : Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0) - (inv.returnedAmount || 0));
      if (rem <= 0.01) continue;
      const key = (inv.supplierId || inv.supplierName || '').trim();
      if (!key) continue;
      const arr = map.get(key) || [];
      arr.push(inv);
      map.set(key, arr);
    }
    return map;
  }, [supplyInvoices]);

  const payableSuppliers = useMemo(
    () => ws.suppliersStatement.filter((s) => s.remainingPayable > 0.01),
    [ws.suppliersStatement]
  );

  const activeSupplierRow = useMemo(
    () =>
      ws.suppliersStatement.find(
        (s) => s.supplierId === selectedSupplierKey || s.supplierName === selectedSupplierKey
      ) || null,
    [ws.suppliersStatement, selectedSupplierKey]
  );

  const activeSupplierInvoices = useMemo(() => {
    if (!activeSupplierRow) return [];
    return (
      unpaidApprovedBySupplier.get(activeSupplierRow.supplierId) ||
      unpaidApprovedBySupplier.get(activeSupplierRow.supplierName) ||
      []
    );
  }, [activeSupplierRow, unpaidApprovedBySupplier]);

  const maxPayableNow = useMemo(() => {
    if (!activeSupplierRow) return 0;
    if (selectedInvoiceId === 'fifo_account') return activeSupplierRow.remainingPayable;
    const inv = activeSupplierInvoices.find((i) => i.id === selectedInvoiceId);
    if (!inv) return activeSupplierRow.remainingPayable;
    return typeof inv.remainingAmount === 'number'
      ? inv.remainingAmount
      : Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0) - (inv.returnedAmount || 0));
  }, [activeSupplierRow, selectedInvoiceId, activeSupplierInvoices]);

  const openPaymentModalForSupplier = (supplierIdOrName?: string) => {
    const firstKey =
      supplierIdOrName ||
      payableSuppliers[0]?.supplierId ||
      ws.suppliersStatement[0]?.supplierId ||
      '';
    setSelectedSupplierKey(firstKey);
    setSelectedInvoiceId('fifo_account');
    const row = ws.suppliersStatement.find(
      (s) => s.supplierId === firstKey || s.supplierName === firstKey
    );
    setPayAmountInput(row && row.remainingPayable > 0 ? String(row.remainingPayable) : '');
    setPayAccount('main_safe');
    setPayReference('');
    setPayNotes('');
    setPayError('');
    setPayModalOpen(true);
  };

  const submitSupplierPayment = async (shouldPrint: boolean) => {
    setPayError('');
    const amt = Math.round((Number(payAmountInput) || 0) * 100) / 100;
    if (!activeSupplierRow || amt <= 0) {
      setPayError('يرجى اختيار المورد وإدخال مبلغ سداد صحيح أكبر من صفر');
      return;
    }
    if (amt > maxPayableNow + 0.01) {
      setPayError(`المبلغ المدخل يتجاوز الرصيد المتبقي (${maxPayableNow} ${currency})`);
      return;
    }

    setSubmittingPay(true);
    try {
      const payload =
        selectedInvoiceId === 'fifo_account'
          ? {
              action: 'record_supplier_account_payment',
              supplierId: activeSupplierRow.supplierId,
              supplierName: activeSupplierRow.supplierName,
              amount: amt,
              accountId: payAccount,
              reference: payReference.trim() || undefined,
              notes: payNotes.trim() || undefined,
            }
          : {
              action: 'record_payment',
              invoiceId: selectedInvoiceId,
              amount: amt,
              accountId: payAccount,
              reference: payReference.trim() || undefined,
              notes: payNotes.trim() || undefined,
            };

      const res = await fetch('/api/supply-invoices', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getTokenHeader() },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPayError(data.error || 'تعذر تسجيل دفعة المورد');
        return;
      }

      const paidNow = Number(data.totalPaid ?? data.payment?.amount ?? amt) || amt;
      const nextRemaining = Math.max(
        0,
        Math.round((activeSupplierRow.remainingPayable - paidNow) * 100) / 100
      );

      setPayModalOpen(false);
      await ws.fetchAllFinancialData();
      onRefreshStore();
      broadcastLiveSync('treasury');
      showToast(data.message || 'تم تسجيل دفعة السداد للمورد وتحديث الخزينة بنجاح', 'success');

      if (shouldPrint && data.payment) {
        const mergedPayment: SupplierPaymentRecord =
          Array.isArray(data.payments) && data.payments.length > 1
            ? {
                ...data.payment,
                amount: paidNow,
                invoiceNumber: data.payments.map((p: SupplierPaymentRecord) => p.invoiceNumber).join(' + '),
              }
            : data.payment;
        setPrintedVoucher({ payment: mergedPayment, remainingBalance: nextRemaining });
      }
    } catch {
      setPayError('حدث خطأ في الاتصال أثناء تسجيل دفعة السداد');
    } finally {
      setSubmittingPay(false);
    }
  };

  return (
    <div className="space-y-4 font-cairo tabular-nums">
      {/* Sub-Switch: Supplier Accounts & Direct Payment vs Customer Credit Receivables */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSection('suppliers')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition border ${
              section === 'suppliers'
                ? 'bg-[#231710] text-white border-[#231710]'
                : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>حسابات وسداد الموردين ({ws.suppliersStatement.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('customers')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition border ${
              section === 'customers'
                ? 'bg-[#231710] text-white border-[#231710]'
                : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              ذمم العملاء الآجلة ({ws.totalReceivables.toLocaleString('ar-EG')} {currency})
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {section === 'suppliers' && canRecord && payableSuppliers.length > 0 && (
            <button
              type="button"
              onClick={() => openPaymentModalForSupplier()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] border border-[#C88A4B] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل دفعة سداد لمورد</span>
            </button>
          )}

          <button
            type="button"
            disabled={ws.loading}
            onClick={() => void ws.fetchAllFinancialData()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${ws.loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {section === 'suppliers' ? (
        <div className="space-y-4">
          {/* Suppliers Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-xs">
              <span className="text-xs font-bold text-[#6B5B4E] block">عدد الموردين المسجلين</span>
              <strong className="text-lg font-black text-[#231710]">
                {ws.suppliersStatement.length} مورد
              </strong>
            </div>
            <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-xs">
              <span className="text-xs font-bold text-[#6B5B4E] block">إجمالي الدفعات المسددة</span>
              <strong className="text-lg font-black text-emerald-700">
                {ws.suppliersStatement
                  .reduce((s, r) => s + r.totalPaid, 0)
                  .toLocaleString('ar-EG')}{' '}
                {currency}
              </strong>
            </div>
            <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-xs">
              <span className="text-xs font-bold text-[#6B5B4E] block">إجمالي المستحق للموردين الآن</span>
              <strong className="text-lg font-black text-amber-900">
                {ws.totalSupplierPayables.toLocaleString('ar-EG')} {currency}
              </strong>
            </div>
          </div>

          {/* Suppliers Balances Table with Direct Payment Button */}
          <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs">
            <div className="p-3.5 bg-[#FAF6F0] border-b border-[#E8E0D5] text-xs font-extrabold text-[#231710]">
              أرصدة وكشف حساب الموردين المعتمدين
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-[#6B5A4E] font-bold border-b border-[#E8E0D5]">
                  <tr>
                    <th className="p-3">المورد</th>
                    <th className="p-3">الفواتير</th>
                    <th className="p-3">إجمالي التوريدات</th>
                    <th className="p-3">المسدد</th>
                    <th className="p-3">المرتجعات</th>
                    <th className="p-3">المتبقي للمورد</th>
                    {canRecord && <th className="p-3 text-left">سداد مباشر</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECE2]">
                  {ws.suppliersStatement.length === 0 ? (
                    <tr>
                      <td colSpan={canRecord ? 7 : 6} className="p-8 text-center text-[#6B5A4E] font-bold">
                        لا توجد فواتير توريد معتمدة بعد
                      </td>
                    </tr>
                  ) : (
                    ws.suppliersStatement.map((s) => (
                      <tr key={s.supplierId} className="hover:bg-[#FAF6F0]/50">
                        <td className="p-3">
                          <div className="font-black text-[#231710]">{s.supplierName}</div>
                          {s.phone && (
                            <div className="text-[11px] text-[#6B5A4E] font-mono">{s.phone}</div>
                          )}
                        </td>
                        <td className="p-3 font-bold">{s.invoicesCount}</td>
                        <td className="p-3 font-bold">
                          {s.totalApproved.toLocaleString('ar-EG')} {currency}
                        </td>
                        <td className="p-3 font-bold text-emerald-700">
                          {s.totalPaid.toLocaleString('ar-EG')} {currency}
                        </td>
                        <td className="p-3 font-bold text-rose-700">
                          {s.totalReturned.toLocaleString('ar-EG')} {currency}
                        </td>
                        <td className="p-3 font-black text-amber-900">
                          {s.remainingPayable.toLocaleString('ar-EG')} {currency}
                        </td>
                        {canRecord && (
                          <td className="p-3 text-left">
                            {s.remainingPayable > 0.01 ? (
                              <button
                                type="button"
                                onClick={() => openPaymentModalForSupplier(s.supplierId)}
                                className="px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] border border-[#C88A4B] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                <span>سداد دفعة</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>خالص</span>
                              </span>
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

          {/* Recent Supplier Payments Ledger with Print Receipt */}
          <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs">
            <div className="p-3.5 bg-[#FAF6F0] border-b border-[#E8E0D5] text-xs font-extrabold text-[#231710]">
              سجل دفعات سداد الموردين ({ws.supplierPayments.length})
            </div>
            {ws.supplierPayments.length === 0 ? (
              <div className="p-6 text-center text-xs font-bold text-[#6B5A4E]">
                لم تُسجل دفعات سداد للموردين بعد
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 text-[#6B5A4E] font-bold border-b border-[#E8E0D5]">
                    <tr>
                      <th className="p-3">رقم السند</th>
                      <th className="p-3">المورد</th>
                      <th className="p-3">الفاتورة</th>
                      <th className="p-3">المبلغ المسدد</th>
                      <th className="p-3">حساب السداد</th>
                      <th className="p-3">المسؤول والتاريخ</th>
                      <th className="p-3 text-left">إيصال سداد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2ECE2]">
                    {ws.supplierPayments.map((sp) => (
                      <tr key={sp.id} className="hover:bg-[#FAF6F0]/50">
                        <td className="p-3 font-mono font-extrabold text-[#231710]" dir="ltr">
                          {formatSupplierPaymentCode(sp)}
                        </td>
                        <td className="p-3 font-bold text-[#231710]">{sp.supplierName}</td>
                        <td className="p-3 font-mono font-bold" dir="ltr">
                          {sp.invoiceNumber ? `#${sp.invoiceNumber}` : '—'}
                        </td>
                        <td className="p-3 font-black text-emerald-700">
                          {sp.amount.toLocaleString('ar-EG')} {currency}
                        </td>
                        <td className="p-3 font-bold">
                          {TREASURY_ACCOUNT_META[sp.accountId]?.label || sp.accountId}
                        </td>
                        <td className="p-3 text-[11px] text-[#6B5A4E]">
                          <div className="font-bold text-[#231710]">{sp.recordedBy}</div>
                          <div>{new Date(sp.createdAt).toLocaleString('ar-EG')}</div>
                        </td>
                        <td className="p-3 text-left">
                          <button
                            type="button"
                            onClick={() => setPrintedVoucher({ payment: sp })}
                            className="px-2.5 py-1 rounded-lg bg-[#FAF6F0] hover:bg-[#D4AF37] text-[#231710] border border-[#E8E0D5] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>طباعة إيصال</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <CreditReceivablesTab
          readOnly={!canRecord}
          canAdminister={canAdminister}
          enableCreditSales={ws.enableCreditSales}
          creditSalesRequireApproval={ws.creditSalesRequireApproval}
          togglingCreditLock={ws.togglingCreditLock}
          onToggleMasterCredit={ws.handleToggleMasterCredit}
          custPhone={ws.custPhone}
          setCustPhone={ws.setCustPhone}
          custName={ws.custName}
          setCustName={ws.setCustName}
          custLimit={ws.custLimit}
          setCustLimit={ws.setCustLimit}
          custAllow={ws.custAllow}
          setCustAllow={ws.setCustAllow}
          savingCustomerCredit={ws.savingCustomerCredit}
          onSaveCustomerCredit={ws.handleSaveCustomerCredit}
          collectingCustomer={ws.collectingCustomer}
          setCollectingCustomer={ws.setCollectingCustomer}
          collectAmount={ws.collectAmount}
          setCollectAmount={ws.setCollectAmount}
          collectAccount={ws.collectAccount}
          setCollectAccount={ws.setCollectAccount}
          collectNotes={ws.collectNotes}
          setCollectNotes={ws.setCollectNotes}
          submittingCollect={ws.submittingCollect}
          onCollectDebtSubmit={ws.handleCollectDebtSubmit}
          creditCustomers={ws.creditCustomers}
          creditOrders={ws.creditOrders}
        />
      )}

      <DirectSupplierPaymentModal
        isOpen={payModalOpen}
        currency={currency}
        payableSuppliers={payableSuppliers}
        suppliersStatement={ws.suppliersStatement}
        activeSupplierInvoices={activeSupplierInvoices}
        selectedSupplierKey={selectedSupplierKey}
        setSelectedSupplierKey={setSelectedSupplierKey}
        selectedInvoiceId={selectedInvoiceId}
        setSelectedInvoiceId={setSelectedInvoiceId}
        payAmountInput={payAmountInput}
        setPayAmountInput={setPayAmountInput}
        payAccount={payAccount}
        setPayAccount={setPayAccount}
        payReference={payReference}
        setPayReference={setPayReference}
        payNotes={payNotes}
        setPayNotes={setPayNotes}
        maxPayableNow={maxPayableNow}
        submittingPay={submittingPay}
        payError={payError}
        onClose={() => setPayModalOpen(false)}
        onSubmitPayment={(shouldPrint) => void submitSupplierPayment(shouldPrint)}
      />

      <SupplierPaymentVoucherModal
        payment={printedVoucher?.payment || null}
        remainingSupplierBalance={printedVoucher?.remainingBalance}
        currency={currency}
        settings={settings}
        onClose={() => setPrintedVoucher(null)}
      />
    </div>
  );
}
