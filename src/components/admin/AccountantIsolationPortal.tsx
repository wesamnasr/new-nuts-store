'use client';

import React, { useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import type { PosShift } from '@/types/store';
import {
  generateExpensesLedgerCsv,
  generateFinancialSummaryCsv,
  generateShiftsAuditCsv,
  generateSupplyLedgerCsv,
} from '@/lib/financials';
import { generateOrdersCsv } from '@/lib/csv';
import { broadcastLiveSync } from '@/lib/live-sync';
import { updateUrlQueryParams } from '@/lib/url-sync';
import SupermarketReceiptModal from '@/components/SupermarketReceiptModal';
import InventoryAdjustmentModal from '@/components/admin/InventoryAdjustmentModal';
import TreasuryAndLedgersModule from '@/components/admin/TreasuryAndLedgersModule';
import AuditLogsViewer from '@/components/admin/AuditLogsViewer';
import TrialBalanceAndLedgerPanel from '@/components/admin/accounting/TrialBalanceAndLedgerPanel';
import {
  OnlineOrdersReportPanel,
  PosInvoicesReportPanel,
  ReturnsAndBestSellersReportPanel,
  SuppliersReportPanel,
} from '@/components/admin/SimpleCoreReportsPanels';
import {
  AccountantDisplayMode,
  AccountantIsolationPortalProps,
  AccountantReportSubTab,
  AccountantReportView,
  AccountantTableDensity,
  downloadBlobCsv,
  printAccountantReportHtml,
} from '@/features/accounting/accounting.constants';
import { useAccountantAnalytics } from '@/features/accounting/useAccountantAnalytics';
import AccountantShellChrome from '@/features/accounting/AccountantShellChrome';
import ReportsHubView from '@/features/accounting/ReportsHubView';
import ExecutivePnlTab from '@/features/accounting/ExecutivePnlTab';
import DailyIncomeTab from '@/features/accounting/DailyIncomeTab';
import ChannelsAuditTab from '@/features/accounting/ChannelsAuditTab';
import ShiftsAuditTab from '@/features/accounting/ShiftsAuditTab';
import SupplyLedgerTab from '@/features/accounting/SupplyLedgerTab';
import ExpensesLedgerTab from '@/features/accounting/ExpensesLedgerTab';
import MarginsValuationTab from '@/features/accounting/MarginsValuationTab';

export type { AccountantReportSubTab, AccountantReportView, AccountantDisplayMode, AccountantTableDensity };

export default function AccountantIsolationPortal({
  products,
  categories: _categories = [],
  orders,
  posShifts,
  posExpenses,
  expenseCategories,
  posReturns = [],
  inventoryAdjustments = [],
  journalEntriesCount = 0,
  treasuryTransactions = [],
  supplyReturns = [],
  vipMembers,
  supplyInvoices = [],
  partnerWithdrawals: _partnerWithdrawals = [],
  auditLogs = [],
  adminToken = '',
  settings,
  canMutate = false,
  onRefreshStore,
  onExportCsv,
  onExportOrdersCsv,
  onOpenOrdersTab,
  onOpenSupplyInvoicesTab,
}: AccountantIsolationPortalProps) {
  const [refreshingNow, setRefreshingNow] = useState(false);

  const analytics = useAccountantAnalytics({
    products,
    orders,
    posShifts,
    posExpenses,
    posReturns,
    inventoryAdjustments,
    journalEntriesCount,
    treasuryTransactions,
    supplyReturns,
    auditLogs,
    expenseCategories,
    vipMembers,
    supplyInvoices,
    settings,
  });

  const handleRefreshNow = async () => {
    setRefreshingNow(true);
    try {
      await onRefreshStore?.({ force: true });
      broadcastLiveSync('all');
    } finally {
      setRefreshingNow(false);
    }
  };

  const exportMenuItems = [
    {
      id: 'income_csv',
      label: 'قائمة الدخل والأرباح (إكسل)',
      description: 'ملخص الإيرادات والتكاليف وصافي الربح',
      icon: <Download className="w-4 h-4" />,
      onClick: () =>
        downloadBlobCsv(
          generateFinancialSummaryCsv(analytics.report),
          `hafsa-financial-summary-${analytics.datePreset}`
        ),
    },
    {
      id: 'orders_csv',
      label: 'تصدير الفواتير (إكسل)',
      description: `سجل فواتير الأونلاين والكاشير (${analytics.filteredOrders.length})`,
      icon: <FileSpreadsheet className="w-4 h-4" />,
      onClick: () => {
        if (onExportCsv) onExportCsv();
        else if (onExportOrdersCsv) onExportOrdersCsv();
        else {
          downloadBlobCsv(
            generateOrdersCsv(analytics.filteredOrders),
            `hafsa-orders-audit-${analytics.datePreset}`
          );
        }
      },
    },
    {
      id: 'shifts_csv',
      label: 'تصدير الورديات (إكسل)',
      description: `تدقيق الدرج وتقارير إقفال الورديات (${analytics.report.shiftAudits.length})`,
      icon: <Download className="w-4 h-4" />,
      onClick: () =>
        downloadBlobCsv(
          generateShiftsAuditCsv(analytics.report.shiftAudits as unknown as PosShift[]),
          `hafsa-shifts-zreport-${analytics.datePreset}`
        ),
    },
    {
      id: 'expenses_csv',
      label: 'دفتر المصروفات (إكسل)',
      description: `مصروفات التشغيل المسحوبة من الدرج (${analytics.filteredExpenses.length})`,
      icon: <Download className="w-4 h-4" />,
      onClick: () =>
        downloadBlobCsv(
          generateExpensesLedgerCsv(analytics.filteredExpenses),
          `hafsa-operating-expenses-${analytics.datePreset}`
        ),
    },
    {
      id: 'supply_csv',
      label: 'سجل التوريدات (إكسل)',
      description: `فواتير التوريد والموردين (${analytics.filteredSupplyInvoices.length})`,
      icon: <Download className="w-4 h-4" />,
      onClick: () =>
        downloadBlobCsv(
          generateSupplyLedgerCsv(analytics.filteredSupplyInvoices),
          `hafsa-supply-invoices-${analytics.datePreset}`
        ),
    },
  ];

  const handlePrintCurrentReport = () => {
    if (!analytics.reportSheetRef.current) return;
    printAccountantReportHtml({
      storeName: analytics.storeName,
      fullTitle: analytics.currentTabInfo.fullTitle,
      periodScopeLabel: analytics.periodScopeLabel,
      contentHtml: analytics.reportSheetRef.current.innerHTML,
    });
  };

  return (
    <div className="animate-fade-in">
      {analytics.activeSubTab === 'hub' ? (
        <ReportsHubView
          report={analytics.report}
          todaySnapshot={analytics.todaySnapshot}
          inventoryValuation={analytics.inventoryValuation}
          productsCount={products.length}
          reportNavItems={analytics.reportNavItems}
          datePreset={analytics.datePreset}
          setDatePreset={analytics.setDatePreset}
          customStart={analytics.customStart}
          setCustomStart={analytics.setCustomStart}
          customEnd={analytics.customEnd}
          setCustomEnd={analytics.setCustomEnd}
          periodScopeLabel={analytics.periodScopeLabel}
          resetPagination={analytics.resetPagination}
          selectReportTab={(tabId) => analytics.selectReportTab(tabId)}
          canMutate={canMutate}
          onOpenInventoryModal={() => analytics.setShowInventoryModal(true)}
          onRefreshNow={handleRefreshNow}
          refreshing={refreshingNow}
          lastSyncedAt={analytics.lastSyncedAt}
          fmtMoney={analytics.fmtMoney}
        />
      ) : (
      <AccountantShellChrome
        activeSubTab={analytics.activeSubTab}
        displayMode={analytics.displayMode}
        setDisplayMode={analytics.setDisplayMode}
        tableDensity={analytics.tableDensity}
        setTableDensity={analytics.setTableDensity}
        directoryOpen={analytics.directoryOpen}
        setDirectoryOpen={analytics.setDirectoryOpen}
        setShowInventoryModal={analytics.setShowInventoryModal}
        canMutate={canMutate}
        datePreset={analytics.datePreset}
        setDatePreset={analytics.setDatePreset}
        customStart={analytics.customStart}
        setCustomStart={analytics.setCustomStart}
        customEnd={analytics.customEnd}
        setCustomEnd={analytics.setCustomEnd}
        channelFilter={analytics.channelFilter}
        setChannelFilter={analytics.setChannelFilter}
        paymentFilter={analytics.paymentFilter}
        setPaymentFilter={analytics.setPaymentFilter}
        statusFilter={analytics.statusFilter}
        setStatusFilter={analytics.setStatusFilter}
        marginStockFilter={analytics.marginStockFilter}
        setMarginStockFilter={analytics.setMarginStockFilter}
        marginTierFilter={analytics.marginTierFilter}
        setMarginTierFilter={analytics.setMarginTierFilter}
        searchQuery={analytics.searchQuery}
        setSearchQuery={analytics.setSearchQuery}
        activeFiltersCount={analytics.activeFiltersCount}
        resetPagination={analytics.resetPagination}
        resetAllFilters={analytics.resetAllFilters}
        reportNavItems={analytics.reportNavItems}
        currentTabInfo={analytics.currentTabInfo}
        selectReportTab={analytics.selectReportTab}
        onBackToHub={() => analytics.selectReportTab('hub')}
        onRefreshNow={handleRefreshNow}
        refreshing={refreshingNow}
        lastSyncedAt={analytics.lastSyncedAt}
        handlePrintCurrentReport={handlePrintCurrentReport}
        exportMenuItems={exportMenuItems}
        reportSheetRef={analytics.reportSheetRef}
        searchInputRef={analytics.searchInputRef}
      >
        {analytics.activeSubTab === 'executive_pnl' && (
          <ExecutivePnlTab
            report={analytics.report}
            periodScopeLabel={analytics.periodScopeLabel}
            totalOrdersCount={analytics.totalOrdersCount}
            hasPeriodSales={analytics.hasPeriodSales}
            hasShiftAudits={analytics.hasShiftAudits}
            filteredExpensesCount={analytics.filteredExpenses.length}
            paymentBreakdown={analytics.paymentBreakdown}
            riderCodCustodyAudit={analytics.riderCodCustodyAudit}
            todaySnapshot={analytics.todaySnapshot}
            inventoryValuation={analytics.inventoryValuation}
            productsCount={products.length}
            fmtMoney={analytics.fmtMoney}
            selectReportTab={analytics.selectReportTab}
          />
        )}

        {analytics.activeSubTab === 'daily_income' && (
          <DailyIncomeTab
            todaySnapshot={analytics.todaySnapshot}
            paymentBreakdown={analytics.paymentBreakdown}
            dailyIncomeCards={analytics.dailyIncomeCards}
            periodScopeLabel={analytics.periodScopeLabel}
            showTables={analytics.showTables}
            showCards={analytics.showCards}
            fmtMoney={analytics.fmtMoney}
          />
        )}

        {analytics.activeSubTab === 'channels' && (
          <ChannelsAuditTab
            report={analytics.report}
            paymentBreakdown={analytics.paymentBreakdown}
            filteredOrders={analytics.filteredOrders}
            paginatedOrders={analytics.paginatedOrders}
            channelsSafePage={analytics.channelsSafePage}
            setChannelsPage={analytics.setChannelsPage}
            showTables={analytics.showTables}
            showCards={analytics.showCards}
            onOpenOrdersTab={onOpenOrdersTab}
            onSelectInvoiceOrder={analytics.setSelectedInvoiceOrder}
          />
        )}

        {analytics.activeSubTab === 'shifts' && (
          <ShiftsAuditTab
            report={analytics.report}
            posShifts={posShifts}
            filteredShifts={analytics.filteredShifts}
            paginatedShiftAudits={analytics.paginatedShiftAudits}
            shiftsSafePage={analytics.shiftsSafePage}
            setShiftsPage={analytics.setShiftsPage}
            datePreset={analytics.datePreset}
            showTables={analytics.showTables}
            showCards={analytics.showCards}
            canMutate={canMutate}
            onRefreshStore={onRefreshStore}
            onSelectShiftForZReport={analytics.setSelectedShiftForZReport}
          />
        )}

        {analytics.activeSubTab === 'supply' && (
          <SupplyLedgerTab
            report={analytics.report}
            filteredSupplyInvoices={analytics.filteredSupplyInvoices}
            paginatedSupplyInvoices={analytics.paginatedSupplyInvoices}
            supplySafePage={analytics.supplySafePage}
            setSupplyPage={analytics.setSupplyPage}
            datePreset={analytics.datePreset}
            showTables={analytics.showTables}
            showCards={analytics.showCards}
          />
        )}

        {analytics.activeSubTab === 'expenses' && (
          <ExpensesLedgerTab
            expenseCategoryCards={analytics.expenseCategoryCards}
            filteredExpenses={analytics.filteredExpenses}
            paginatedExpenses={analytics.paginatedExpenses}
            expensesSafePage={analytics.expensesSafePage}
            setExpensesPage={analytics.setExpensesPage}
            datePreset={analytics.datePreset}
            showTables={analytics.showTables}
            showCards={analytics.showCards}
            canMutate={canMutate}
            expenseCategories={expenseCategories}
            onRefreshStore={onRefreshStore}
          />
        )}

        {analytics.activeSubTab === 'margins' && (
          <MarginsValuationTab
            inventoryValuation={analytics.inventoryValuation}
            productsCount={products.length}
            productMarginAnalytics={analytics.productMarginAnalytics}
            paginatedProductMargins={analytics.paginatedProductMargins}
            marginsSafePage={analytics.marginsSafePage}
            setMarginsPage={analytics.setMarginsPage}
            marginStockFilter={analytics.marginStockFilter}
            setMarginStockFilter={analytics.setMarginStockFilter}
            marginTierFilter={analytics.marginTierFilter}
            setMarginTierFilter={analytics.setMarginTierFilter}
            resetPagination={analytics.resetPagination}
            showTables={analytics.showTables}
            showCards={analytics.showCards}
            recentAdjustments={analytics.filteredAdjustments}
            canMutate={canMutate}
            onOpenInventoryModal={() => analytics.setShowInventoryModal(true)}
          />
        )}

        {analytics.activeSubTab === 'pos_invoices' && (
          <PosInvoicesReportPanel
            orders={analytics.filteredOrders}
            currency={analytics.currency}
            onPrintOrder={(ord) => analytics.setSelectedInvoiceOrder(ord)}
          />
        )}

        {analytics.activeSubTab === 'online_orders' && (
          <OnlineOrdersReportPanel
            orders={analytics.filteredOrders}
            currency={analytics.currency}
            onPrintOrder={(ord) => analytics.setSelectedInvoiceOrder(ord)}
          />
        )}

        {analytics.activeSubTab === 'suppliers_ledger' && (
          <SuppliersReportPanel
            supplyInvoices={analytics.filteredSupplyInvoices}
            currency={analytics.currency}
          />
        )}

        {analytics.activeSubTab === 'returns_bestsellers' && (
          <ReturnsAndBestSellersReportPanel
            orders={analytics.filteredOrders}
            products={products}
            supplyReturns={analytics.filteredSupplyReturns}
            currency={analytics.currency}
          />
        )}

        {analytics.activeSubTab === 'treasury_ledgers' && (
          <TreasuryAndLedgersModule
            readOnly={!canMutate}
            supplyInvoices={supplyInvoices}
            onOpenSupplyTab={onOpenSupplyInvoicesTab}
            onRefreshStore={() => {
              void onRefreshStore?.({ force: true });
              broadcastLiveSync('treasury');
            }}
          />
        )}

        {analytics.activeSubTab === 'audit_exceptions' && (
          <AuditLogsViewer adminToken={adminToken} initialLogs={auditLogs} />
        )}

        {analytics.activeSubTab === 'trial_balance_ledger' && (
          <TrialBalanceAndLedgerPanel
            products={products}
            dateFilter={analytics.dateFilter}
            adminToken={adminToken}
            currency={analytics.currency}
            canMutate={canMutate}
          />
        )}
      </AccountantShellChrome>
      )}

      {analytics.selectedShiftForZReport && (
        <SupermarketReceiptModal
          shift={analytics.selectedShiftForZReport}
          mode="zreport"
          settings={settings || undefined}
          showProfit={true}
          onClose={() => {
            analytics.setSelectedShiftForZReport(null);
            updateUrlQueryParams({ zreport: null });
          }}
        />
      )}

      {analytics.selectedInvoiceOrder && (
        <SupermarketReceiptModal
          order={analytics.selectedInvoiceOrder}
          mode="receipt"
          settings={settings || undefined}
          showProfit={true}
          onClose={() => analytics.setSelectedInvoiceOrder(null)}
        />
      )}

      <InventoryAdjustmentModal
        isOpen={analytics.showInventoryModal}
        onClose={() => analytics.setShowInventoryModal(false)}
        products={products}
        currentRole={canMutate ? 'super_admin' : 'accountant'}
      />
    </div>
  );
}

export { AccountantIsolationPortal };
