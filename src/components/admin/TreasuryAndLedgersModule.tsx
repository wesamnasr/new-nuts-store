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
  canAdminister = !readOnly,
  treasuryOnly = false,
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
    <div className="space-y-3.5 tabular-nums">
      {/* Compact Header + Single-Row Summary + Sub-Tabs */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#FAF6F0]/80 border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span>
              إجمالي السيولة بالأربع حسابات:{' '}
              <strong className="text-emerald-700 font-black">
                {ws.loading && ws.accounts === null ? '...' : `${ws.totalLiquidity.toLocaleString('ar-EG')} ج.م`}
              </strong>
            </span>
            {!treasuryOnly && (
              <>
                <span className="text-[#6B5A4E]">
                  ذمم العملاء:{' '}
                  <strong className="text-blue-700">
                    {ws.loading && ws.accounts === null ? '...' : `${ws.totalReceivables.toLocaleString('ar-EG')} ج.م`}
                  </strong>
                </span>
                <span className="text-[#6B5A4E]">
                  ذمم الموردين:{' '}
                  <strong className="text-amber-800">
                    {ws.loading && ws.accounts === null ? '...' : `${ws.totalSupplierPayables.toLocaleString('ar-EG')} ج.م`}
                  </strong>
                </span>
              </>
            )}
            <span className="inline-flex items-center gap-1 text-[#6B5A4E]">
              {ws.accountingLockDate ? (
                <Lock className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-[#8A735E]" />
              )}
              <strong>{ws.accountingLockDate ? `مغلق حتى ${ws.accountingLockDate}` : 'غير مقفل'}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canAdminister && (
              <>
                <input
                  type="date"
                  value={ws.lockDateInput}
                  onChange={(e) => ws.setLockDateInput(e.target.value)}
                  className="min-h-[30px] px-2 py-0.5 rounded-lg bg-white border border-[#E8E0D5] text-[11px] font-bold"
                />
                <button
                  type="button"
                  disabled={ws.savingLockDate || !ws.lockDateInput}
                  onClick={() => ws.handleSaveAccountingLock(ws.lockDateInput)}
                  className="min-h-[30px] px-2.5 py-0.5 rounded-lg bg-[#0F1E3A] hover:bg-[#172E54] disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                >
                  {ws.savingLockDate ? '...' : 'قفل'}
                </button>
                {ws.accountingLockDate && (
                  <button
                    type="button"
                    disabled={ws.savingLockDate}
                    onClick={() => ws.handleSaveAccountingLock(null)}
                    className="min-h-[30px] px-2 py-0.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                  >
                    فك
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={ws.fetchAllFinancialData}
              disabled={ws.loading}
              className="min-h-[30px] px-2.5 py-0.5 rounded-lg bg-white hover:bg-[#F2EAE0] text-[#0F1E3A] border border-[#E8E0D5] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${ws.loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {!treasuryOnly && (
          <div className="px-4 py-2 flex flex-wrap items-center gap-1.5 bg-white">
            {[
              { id: 'treasury' as const, label: 'الخزينة والبنوك', icon: Landmark },
              {
                id: 'credit' as const,
                label: `ذمم العملاء (${ws.enableCreditSales ? 'مفعل' : 'مقفل'})`,
                icon: Users,
              },
              {
                id: 'suppliers_ap' as const,
                label: `حساب الموردين (${ws.suppliersStatement.length})`,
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-[#0F1E3A] text-white'
                      : 'bg-[#FAF6F0] text-[#231710] hover:bg-[#F2EAE0] border border-[#E8E0D5]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {ws.feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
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

      {(treasuryOnly || ws.subTab === 'treasury') && (
        <TreasuryAccountsTab
          readOnly={readOnly}
          canAdminister={canAdminister}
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
