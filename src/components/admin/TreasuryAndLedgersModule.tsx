'use client';

import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Landmark,
  Lock,
  RefreshCw,
  Truck,
  Unlock,
  Users,
} from 'lucide-react';
import type { TreasuryAndLedgersModuleProps } from '@/features/accounting/treasury/treasury.constants';
import { useTreasuryWorkspace } from '@/features/accounting/treasury/useTreasuryWorkspace';
import TreasuryAccountsTab from '@/features/accounting/treasury/TreasuryAccountsTab';
import CreditReceivablesTab from '@/features/accounting/treasury/CreditReceivablesTab';
import SuppliersApTab from '@/features/accounting/treasury/SuppliersApTab';

export type { TreasuryAndLedgersModuleProps };

export default function TreasuryAndLedgersModule({
  readOnly = false,
  supplyInvoices = [],
  onOpenSupplyTab,
  onRefreshStore,
}: TreasuryAndLedgersModuleProps) {
  const ws = useTreasuryWorkspace({
    readOnly,
    supplyInvoices,
    onRefreshStore,
  });

  return (
    <div className="space-y-4">
      {/* Top Summary Strip */}
      <div className="bg-white rounded-2xl p-5 border border-[#E8E0D5] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#9A6836] flex items-center justify-center">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-[#231710]">
                  الخزينة الرئيسية، ذمم العملاء الآجلة وكشف حساب الموردين
                </h3>
                {readOnly && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FAF6F0] border border-[#E8E0D5] text-[11px] font-bold text-[#6B5A4E]">
                    وضع المراجعة المحاسبية (للقراءة فقط)
                  </span>
                )}
              </div>
              <p className="text-xs text-[#6B5A4E]">
                متابعة السيولة النقدية والبنكية الفعلية، الرقابة على البيع الآجل، وسداد مستحقات
                الموردين
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={ws.fetchAllFinancialData}
            disabled={ws.loading}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] text-[#231710] border border-[#E8E0D5] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#9A6836] ${ws.loading ? 'animate-spin' : ''}`}
            />
            <span>تحديث الأرصدة</span>
          </button>
        </div>

        {/* Executive Liquidity, AR & AP Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E8E0D5]">
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span className="text-[11px] font-bold text-emerald-800 block">
              إجمالي السيولة بالخزينة والبنوك والمحافظ
            </span>
            <span className="text-lg font-black text-emerald-950 mt-0.5 block">
              {ws.loading && ws.accounts === null
                ? 'جاري التحميل...'
                : `${ws.totalLiquidity.toLocaleString('ar-EG')} ج.م`}
            </span>
          </div>
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200">
            <span className="text-[11px] font-bold text-blue-800 block">
              إجمالي مديونيات العملاء الآجلة (لنا - AR)
            </span>
            <span className="text-lg font-black text-blue-950 mt-0.5 block">
              {ws.loading && ws.accounts === null
                ? 'جاري التحميل...'
                : `${ws.totalReceivables.toLocaleString('ar-EG')} ج.م`}
            </span>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
            <span className="text-[11px] font-bold text-amber-800 block">
              إجمالي مستحقات الموردين القائمة (علينا - AP)
            </span>
            <span className="text-lg font-black text-amber-950 mt-0.5 block">
              {ws.loading && ws.accounts === null
                ? 'جاري التحميل...'
                : `${ws.totalSupplierPayables.toLocaleString('ar-EG')} ج.م`}
            </span>
          </div>
        </div>

        {/* Accounting Period Lock Bar */}
        <div
          className={`rounded-xl p-3 border flex flex-wrap items-center justify-between gap-3 ${
            ws.accountingLockDate
              ? 'bg-emerald-50/60 border-emerald-200'
              : 'bg-[#FAF6F0] border-[#E8E0D5]'
          }`}
        >
          <div className="flex items-center gap-2">
            {ws.accountingLockDate ? (
              <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Unlock className="w-4 h-4 text-[#9A6836] shrink-0" />
            )}
            <div className="text-xs">
              <span className="font-bold text-[#231710] block">
                {ws.accountingLockDate
                  ? `الفترة المحاسبية مغلقة ومحصّنة حتى تاريخ: ${ws.accountingLockDate}`
                  : 'قفل الفترة المحاسبية (يومي / شهري): غير مفعّل بعد'}
              </span>
              <span className="text-[11px] text-[#6B5A4E]">
                يمنع أي تعديل أو حذف بأثر رجعي للفواتير وحركات الخزينة والتوريد حتى التاريخ المحدد
                (التصحيح بقيد عكسي فقط)
              </span>
            </div>
          </div>
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                value={ws.lockDateInput}
                onChange={(e) => ws.setLockDateInput(e.target.value)}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-[#E8E0D5] text-xs font-bold tabular-nums"
              />
              <button
                type="button"
                disabled={ws.savingLockDate || !ws.lockDateInput}
                onClick={() => ws.handleSaveAccountingLock(ws.lockDateInput)}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                {ws.savingLockDate ? 'جاري...' : 'قفل حتى التاريخ'}
              </button>
              {ws.accountingLockDate && (
                <button
                  type="button"
                  disabled={ws.savingLockDate}
                  onClick={() => ws.handleSaveAccountingLock(null)}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
                >
                  فك القفل
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {[
            { id: 'treasury' as const, label: 'الخزينة والحسابات البنكية', icon: Landmark },
            {
              id: 'credit' as const,
              label: `البيع الآجل وذمم العملاء (${ws.enableCreditSales ? 'مفعل' : 'مقفل'})`,
              icon: Users,
            },
            {
              id: 'suppliers_ap' as const,
              label: `كشف حساب الموردين (${ws.suppliersStatement.length})`,
              icon: Truck,
            },
          ].map((t) => {
            const Icon = t.icon;
            const active = ws.subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  ws.setSubTab(t.id);
                  ws.setFeedback(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                  active
                    ? 'bg-[#231710] text-white'
                    : 'bg-[#FAF6F0] text-[#231710] hover:bg-[#F2EAE0] border border-[#E8E0D5]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {ws.feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            ws.feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {ws.feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          )}
          <span>{ws.feedback.message}</span>
        </div>
      )}

      {ws.subTab === 'treasury' && (
        <TreasuryAccountsTab
          readOnly={readOnly}
          accounts={ws.accounts}
          filteredTransactions={ws.filteredTransactions}
          txAccountFilter={ws.txAccountFilter}
          setTxAccountFilter={ws.setTxAccountFilter}
          reversingTxId={ws.reversingTxId}
          onOpenEditTxModal={ws.openEditTxModal}
          onReverseTx={ws.handleReverseTx}
          editingTx={ws.editingTx}
          setEditingTx={ws.setEditingTx}
          editTxTitle={ws.editTxTitle}
          setEditTxTitle={ws.setEditTxTitle}
          editTxAmount={ws.editTxAmount}
          setEditTxAmount={ws.setEditTxAmount}
          editTxAccount={ws.editTxAccount}
          setEditTxAccount={ws.setEditTxAccount}
          editTxDirection={ws.editTxDirection}
          setEditTxDirection={ws.setEditTxDirection}
          editTxNotes={ws.editTxNotes}
          setEditTxNotes={ws.setEditTxNotes}
          savingTxEdit={ws.savingTxEdit}
          onSaveTxEdit={ws.handleSaveTxEdit}
          voucherDirection={ws.voucherDirection}
          setVoucherDirection={ws.setVoucherDirection}
          voucherAccount={ws.voucherAccount}
          setVoucherAccount={ws.setVoucherAccount}
          voucherCategory={ws.voucherCategory}
          setVoucherCategory={ws.setVoucherCategory}
          voucherAmount={ws.voucherAmount}
          setVoucherAmount={ws.setVoucherAmount}
          voucherTitle={ws.voucherTitle}
          setVoucherTitle={ws.setVoucherTitle}
          voucherNotes={ws.voucherNotes}
          setVoucherNotes={ws.setVoucherNotes}
          submittingVoucher={ws.submittingVoucher}
          onCreateVoucher={ws.handleCreateVoucher}
          fromAccount={ws.fromAccount}
          setFromAccount={ws.setFromAccount}
          toAccount={ws.toAccount}
          setToAccount={ws.setToAccount}
          transferAmount={ws.transferAmount}
          setTransferAmount={ws.setTransferAmount}
          transferNotes={ws.transferNotes}
          setTransferNotes={ws.setTransferNotes}
          submittingTransfer={ws.submittingTransfer}
          onTransferFunds={ws.handleTransferFunds}
        />
      )}

      {ws.subTab === 'credit' && (
        <CreditReceivablesTab
          readOnly={readOnly}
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

      {ws.subTab === 'suppliers_ap' && (
        <SuppliersApTab
          suppliersStatement={ws.suppliersStatement}
          supplierPayments={ws.supplierPayments}
          onOpenSupplyTab={onOpenSupplyTab}
        />
      )}
    </div>
  );
}
