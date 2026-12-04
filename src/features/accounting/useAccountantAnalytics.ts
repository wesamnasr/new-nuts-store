'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuditLogEntry,
  CustomExpenseCategory,
  InventoryAdjustment,
  Order,
  PosExpense,
  PosReturnRecord,
  PosShift,
  Product,
  SupplyInvoice,
  SupplyReturnRecord,
  TreasuryTransaction,
  VipMember,
} from '@/types/store';
import {
  calculateFinancialSummary,
  DateRangePreset,
  FinancialDateRangeFilter,
  filterItemsByDateRange,
} from '@/lib/financials';
import { updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import {
  AccountantDisplayMode,
  AccountantReportSubTab,
  AccountantReportView,
  AccountantTableDensity,
  VALID_SUBTABS,
} from './accounting.constants';
import {
  buildAccountantNavItemsWithMetrics,
  filterAccountantExpenses,
  filterAccountantOrders,
  filterAccountantShifts,
  filterAccountantSupplyInvoices,
  formatPeriodScopeLabel,
  paginateSlice,
  parseAccountantUrlParams,
} from './accountant-analytics.helpers';
import {
  computeDailyIncomeCards,
  computeExpenseCategoryCards,
  computeInventoryValuation,
  computePaymentBreakdown,
  computeProductMarginAnalytics,
  computeRiderCodCustodyAudit,
  computeTodaySnapshot,
} from './accounting.metrics';

interface UseAccountantAnalyticsParams {
  products: Product[];
  orders: Order[];
  posShifts: PosShift[];
  posExpenses: PosExpense[];
  posReturns?: PosReturnRecord[];
  inventoryAdjustments?: InventoryAdjustment[];
  journalEntriesCount?: number;
  treasuryTransactions?: TreasuryTransaction[];
  supplyReturns?: SupplyReturnRecord[];
  auditLogs?: AuditLogEntry[];
  expenseCategories?: CustomExpenseCategory[];
  vipMembers: VipMember[];
  supplyInvoices: SupplyInvoice[];
  settings?: any;
}

export function useAccountantAnalytics({
  products,
  orders,
  posShifts,
  posExpenses,
  posReturns = [],
  inventoryAdjustments = [],
  journalEntriesCount = 0,
  treasuryTransactions = [],
  supplyReturns = [],
  auditLogs = [],
  expenseCategories,
  vipMembers,
  supplyInvoices,
  settings,
}: UseAccountantAnalyticsParams) {
  const [activeSubTab, setActiveSubTab] = useState<AccountantReportView>(() => {
    if (typeof window !== 'undefined') {
      const sub = new URLSearchParams(window.location.search).get('subtab') as AccountantReportSubTab | null;
      if (sub && VALID_SUBTABS.includes(sub)) return sub;
    }
    return 'hub';
  });
  const [displayMode, setDisplayMode] = useState<AccountantDisplayMode>('table');
  const [tableDensity, setTableDensity] = useState<AccountantTableDensity>('normal');
  const [directoryOpen, setDirectoryOpen] = useState<boolean>(false);
  const [showInventoryModal, setShowInventoryModal] = useState<boolean>(false);
  const reportSheetRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [datePreset, setDatePreset] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [channelFilter, setChannelFilter] = useState<'all' | 'pos' | 'online'>('all');
  const [paymentFilter, setPaymentFilter] = useState<
    'all' | 'cod' | 'instapay' | 'vodafone_cash' | 'vip_wallet'
  >('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'pending' | 'cancelled'>('all');
  const [marginTierFilter, setMarginTierFilter] = useState<'all' | 'high' | 'low'>('all');
  const [marginStockFilter, setMarginStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [channelsPage, setChannelsPage] = useState<number>(1);
  const [shiftsPage, setShiftsPage] = useState<number>(1);
  const [supplyPage, setSupplyPage] = useState<number>(1);
  const [expensesPage, setExpensesPage] = useState<number>(1);
  const [marginsPage, setMarginsPage] = useState<number>(1);
  const [selectedShiftForZReport, setSelectedShiftForZReport] = useState<PosShift | null>(null);
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<Order | null>(null);

  const resetPagination = () => {
    setChannelsPage(1);
    setShiftsPage(1);
    setSupplyPage(1);
    setExpensesPage(1);
    setMarginsPage(1);
  };

  useBrowserUrlSync((params) => {
    const parsed = parseAccountantUrlParams(params, posShifts);
    setActiveSubTab(parsed.activeSubTab);
    setDatePreset(parsed.datePreset);
    setChannelFilter(parsed.channelFilter);
    setPaymentFilter(parsed.paymentFilter);
    if (parsed.selectedShift) setSelectedShiftForZReport(parsed.selectedShift);
    else if (!parsed.hasZParam) setSelectedShiftForZReport(null);
  });

  const dateFilter: FinancialDateRangeFilter = useMemo(
    () => ({
      preset: datePreset,
      startDate: datePreset === 'custom' ? customStart : undefined,
      endDate: datePreset === 'custom' ? customEnd : undefined,
    }),
    [datePreset, customStart, customEnd]
  );

  const dateFilteredOrders = useMemo(() => filterItemsByDateRange(orders, dateFilter), [orders, dateFilter]);
  const dateFilteredShifts = useMemo(() => filterItemsByDateRange(posShifts, dateFilter), [posShifts, dateFilter]);
  const dateFilteredExpenses = useMemo(() => filterItemsByDateRange(posExpenses, dateFilter), [posExpenses, dateFilter]);
  const dateFilteredSupplyInvoices = useMemo(() => filterItemsByDateRange(supplyInvoices, dateFilter), [supplyInvoices, dateFilter]);
  const dateFilteredPosReturns = useMemo(() => filterItemsByDateRange(posReturns, dateFilter), [posReturns, dateFilter]);
  const dateFilteredAdjustments = useMemo(() => filterItemsByDateRange(inventoryAdjustments, dateFilter), [inventoryAdjustments, dateFilter]);
  const dateFilteredTreasuryTx = useMemo(() => filterItemsByDateRange(treasuryTransactions, dateFilter), [treasuryTransactions, dateFilter]);
  const dateFilteredSupplyReturns = useMemo(() => filterItemsByDateRange(supplyReturns, dateFilter), [supplyReturns, dateFilter]);

  const filteredOrders = useMemo(
    () =>
      filterAccountantOrders(dateFilteredOrders, {
        channelFilter,
        paymentFilter,
        statusFilter,
        searchQuery,
      }),
    [dateFilteredOrders, channelFilter, paymentFilter, statusFilter, searchQuery]
  );

  const filteredShifts = useMemo(
    () => filterAccountantShifts(dateFilteredShifts, statusFilter, searchQuery),
    [dateFilteredShifts, statusFilter, searchQuery]
  );

  const filteredExpenses = useMemo(
    () => filterAccountantExpenses(dateFilteredExpenses, searchQuery),
    [dateFilteredExpenses, searchQuery]
  );

  const filteredSupplyInvoices = useMemo(
    () => filterAccountantSupplyInvoices(dateFilteredSupplyInvoices, statusFilter, searchQuery),
    [dateFilteredSupplyInvoices, statusFilter, searchQuery]
  );

  const report = useMemo(() => {
    return calculateFinancialSummary({
      orders: filteredOrders,
      products,
      posShifts: filteredShifts,
      posExpenses: filteredExpenses,
      posReturns: dateFilteredPosReturns,
      supplyInvoices: filteredSupplyInvoices,
      treasuryTransactions: dateFilteredTreasuryTx,
      inventoryAdjustments: dateFilteredAdjustments,
      vipMembers,
      dateFilter: { preset: 'all' },
    });
  }, [
    filteredOrders,
    products,
    filteredShifts,
    filteredExpenses,
    dateFilteredPosReturns,
    filteredSupplyInvoices,
    dateFilteredTreasuryTx,
    dateFilteredAdjustments,
    vipMembers,
  ]);

  // All-time treasury liquidity (matches live safe/wallet/bank balances even when period filter is active)
  const liveAllTimeSummary = useMemo(() => {
    return calculateFinancialSummary({
      orders: [],
      products,
      posShifts: [],
      posExpenses: [],
      posReturns: [],
      supplyInvoices,
      treasuryTransactions,
      inventoryAdjustments: [],
      vipMembers,
      dateFilter: { preset: 'all' },
    });
  }, [products, supplyInvoices, treasuryTransactions, vipMembers]);

  const effectiveReport = useMemo(
    () => ({
      ...report,
      treasuryLiquidity: liveAllTimeSummary.treasuryLiquidity,
      supplierPayablesTotal: liveAllTimeSummary.supplierPayablesTotal,
    }),
    [report, liveAllTimeSummary.treasuryLiquidity, liveAllTimeSummary.supplierPayablesTotal]
  );

  const dailyIncomeCards = useMemo(
    () =>
      computeDailyIncomeCards(
        filteredOrders,
        filteredExpenses,
        filteredSupplyInvoices,
        products,
        dateFilteredTreasuryTx,
        dateFilteredAdjustments
      ),
    [
      filteredOrders,
      filteredExpenses,
      filteredSupplyInvoices,
      products,
      dateFilteredTreasuryTx,
      dateFilteredAdjustments,
    ]
  );

  const todaySnapshot = useMemo(
    () => computeTodaySnapshot(dailyIncomeCards, posShifts),
    [dailyIncomeCards, posShifts]
  );

  const riderCodCustodyAudit = useMemo(
    () => computeRiderCodCustodyAudit(filteredOrders, posShifts),
    [filteredOrders, posShifts]
  );

  const paymentBreakdown = useMemo(() => computePaymentBreakdown(filteredOrders), [filteredOrders]);

  const expenseCategoryCards = useMemo(
    () => computeExpenseCategoryCards(filteredExpenses, expenseCategories),
    [filteredExpenses, expenseCategories]
  );

  const inventoryValuation = useMemo(() => computeInventoryValuation(products), [products]);

  const productMarginAnalytics = useMemo(
    () =>
      computeProductMarginAnalytics(products, marginStockFilter, marginTierFilter, searchQuery),
    [products, marginStockFilter, marginTierFilter, searchQuery]
  );

  const resetAllFilters = () => {
    setDatePreset('all');
    setCustomStart('');
    setCustomEnd('');
    setChannelFilter('all');
    setPaymentFilter('all');
    setStatusFilter('all');
    setMarginTierFilter('all');
    setMarginStockFilter('all');
    setSearchQuery('');
    resetPagination();
    updateUrlQueryParams({ range: null, channel: null, pay: null });
  };

  const activeFiltersCount = [
    datePreset !== 'all',
    channelFilter !== 'all',
    paymentFilter !== 'all',
    statusFilter !== 'all',
    marginTierFilter !== 'all',
    marginStockFilter !== 'all',
  ].filter(Boolean).length;

  const { safePage: channelsSafePage, slice: paginatedOrders } = paginateSlice(
    filteredOrders,
    channelsPage
  );
  const { safePage: shiftsSafePage, slice: paginatedShiftAudits } = paginateSlice(
    effectiveReport.shiftAudits,
    shiftsPage
  );
  const { safePage: supplySafePage, slice: paginatedSupplyInvoices } = paginateSlice(
    filteredSupplyInvoices,
    supplyPage
  );
  const { safePage: expensesSafePage, slice: paginatedExpenses } = paginateSlice(
    filteredExpenses,
    expensesPage
  );
  const { safePage: marginsSafePage, slice: paginatedProductMargins } = paginateSlice(
    productMarginAnalytics,
    marginsPage
  );

  const showCards = displayMode === 'both' || displayMode === 'cards';
  const showTables = displayMode === 'both' || displayMode === 'table';
  const periodScopeLabel = formatPeriodScopeLabel(datePreset, customStart, customEnd);
  const currency = settings?.currencySymbol || 'ج.م';
  const storeName = settings?.storeName || 'النظام المالي';
  const fmtMoney = (val: number) =>
    `${Math.round(Number(val) || 0).toLocaleString('en-US')} ${currency}`;

  const reportNavItems = buildAccountantNavItemsWithMetrics({
    filteredOrders,
    filteredSupplyInvoices,
    filteredExpensesCount: filteredExpenses.length,
    dailyIncomeCount: dailyIncomeCards.length,
    marginsCount: productMarginAnalytics.length,
    auditLogsCount: auditLogs.length,
    adjustmentsCount: dateFilteredAdjustments.length,
    journalEntriesCount,
    supplyReturnsCount: dateFilteredSupplyReturns.length,
    report: effectiveReport,
    todaySnapshot,
    inventoryValuation,
    fmtMoney,
  });

  const currentTabInfo =
    reportNavItems.find((t) => t.id === activeSubTab) || reportNavItems[0];

  const selectReportTab = (tabId: AccountantReportView) => {
    setActiveSubTab(tabId);
    updateUrlQueryParams({ subtab: tabId === 'hub' ? null : tabId });
  };

  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() =>
    new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  useEffect(() => {
    setLastSyncedAt(
      new Date().toLocaleTimeString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
  }, [
    orders,
    products,
    posShifts,
    posExpenses,
    posReturns,
    inventoryAdjustments,
    treasuryTransactions,
    supplyInvoices,
    supplyReturns,
    auditLogs,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (e.key === 'Escape') {
        if (selectedShiftForZReport) {
          setSelectedShiftForZReport(null);
          updateUrlQueryParams({ zreport: null });
        } else if (selectedInvoiceOrder) {
          setSelectedInvoiceOrder(null);
        } else if (showInventoryModal) {
          setShowInventoryModal(false);
        }
      } else if (e.key === '/' && !isInput && searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedShiftForZReport, selectedInvoiceOrder, showInventoryModal]);

  return {
    activeSubTab,
    displayMode,
    setDisplayMode,
    tableDensity,
    setTableDensity,
    directoryOpen,
    setDirectoryOpen,
    showInventoryModal,
    setShowInventoryModal,
    reportSheetRef,
    searchInputRef,
    datePreset,
    setDatePreset,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    channelFilter,
    setChannelFilter,
    paymentFilter,
    setPaymentFilter,
    statusFilter,
    setStatusFilter,
    marginTierFilter,
    setMarginTierFilter,
    marginStockFilter,
    setMarginStockFilter,
    searchQuery,
    setSearchQuery,
    dateFilter,
    filteredOrders,
    filteredShifts,
    filteredExpenses,
    filteredSupplyInvoices,
    filteredAdjustments: dateFilteredAdjustments,
    filteredSupplyReturns: dateFilteredSupplyReturns,
    report: effectiveReport,
    dailyIncomeCards,
    todaySnapshot,
    riderCodCustodyAudit,
    paymentBreakdown,
    expenseCategoryCards,
    inventoryValuation,
    productMarginAnalytics,
    channelsSafePage,
    setChannelsPage,
    paginatedOrders,
    shiftsSafePage,
    setShiftsPage,
    paginatedShiftAudits,
    supplySafePage,
    setSupplyPage,
    paginatedSupplyInvoices,
    expensesSafePage,
    setExpensesPage,
    paginatedExpenses,
    marginsSafePage,
    setMarginsPage,
    paginatedProductMargins,
    selectedShiftForZReport,
    setSelectedShiftForZReport,
    selectedInvoiceOrder,
    setSelectedInvoiceOrder,
    resetPagination,
    resetAllFilters,
    activeFiltersCount,
    showCards,
    showTables,
    periodScopeLabel,
    hasPeriodSales: effectiveReport.totalRevenue > 0,
    hasShiftAudits: effectiveReport.shiftAudits.length > 0,
    totalOrdersCount:
      effectiveReport.onlineMetrics.orderCount + effectiveReport.posMetrics.orderCount,
    currency,
    storeName,
    fmtMoney,
    reportNavItems,
    currentTabInfo,
    selectReportTab,
    lastSyncedAt,
  };
}
