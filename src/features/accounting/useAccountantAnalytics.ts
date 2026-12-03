'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Order, PosExpense, PosShift, Product, SupplyInvoice, VipMember } from '@/types/store';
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
  AccountantTableDensity,
  buildReportNavItems,
  TABLE_PAGE_SIZE,
  VALID_SUBTABS,
} from './accounting.constants';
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
  vipMembers: VipMember[];
  supplyInvoices: SupplyInvoice[];
  settings?: any;
}

export function useAccountantAnalytics({
  products,
  orders,
  posShifts,
  posExpenses,
  vipMembers,
  supplyInvoices,
  settings,
}: UseAccountantAnalyticsParams) {
  const [activeSubTab, setActiveSubTab] = useState<AccountantReportSubTab>('daily_income');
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'pending' | 'cancelled'>(
    'all'
  );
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
    const sub = params.get('subtab') as AccountantReportSubTab | null;
    if (sub && VALID_SUBTABS.includes(sub)) {
      setActiveSubTab(sub);
    } else if (!sub) {
      setActiveSubTab('executive_pnl');
    }

    const rng = params.get('range');
    if (rng && ['all', 'today', 'this_week', 'this_month', 'custom'].includes(rng)) {
      setDatePreset(rng as DateRangePreset);
    } else if (!rng) {
      setDatePreset('all');
    }

    const ch = params.get('channel');
    if (ch && ['all', 'pos', 'online'].includes(ch)) {
      setChannelFilter(ch as 'all' | 'pos' | 'online');
    } else if (!ch) {
      setChannelFilter('all');
    }

    const pm = params.get('pay');
    if (pm && ['all', 'cod', 'instapay', 'vodafone_cash', 'vip_wallet'].includes(pm)) {
      setPaymentFilter(pm as any);
    } else if (!pm) {
      setPaymentFilter('all');
    }

    const zParam = params.get('zreport');
    if (zParam && posShifts.length > 0) {
      const found = posShifts.find((s) => s.id === zParam || s.shiftNumber === zParam);
      if (found) setSelectedShiftForZReport(found);
    } else if (!zParam) {
      setSelectedShiftForZReport(null);
    }
  });

  const dateFilter: FinancialDateRangeFilter = useMemo(
    () => ({
      preset: datePreset,
      startDate: datePreset === 'custom' ? customStart : undefined,
      endDate: datePreset === 'custom' ? customEnd : undefined,
    }),
    [datePreset, customStart, customEnd]
  );

  const dateFilteredOrders = useMemo(
    () => filterItemsByDateRange(orders, dateFilter),
    [orders, dateFilter]
  );
  const dateFilteredShifts = useMemo(
    () => filterItemsByDateRange(posShifts, dateFilter),
    [posShifts, dateFilter]
  );
  const dateFilteredExpenses = useMemo(
    () => filterItemsByDateRange(posExpenses, dateFilter),
    [posExpenses, dateFilter]
  );
  const dateFilteredSupplyInvoices = useMemo(
    () => filterItemsByDateRange(supplyInvoices, dateFilter),
    [supplyInvoices, dateFilter]
  );

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredOrders.filter((ord) => {
      const isPos = ord.orderSource === 'pos' || ord.orderNumber?.startsWith('POS-');
      if (channelFilter === 'pos' && !isPos) return false;
      if (channelFilter === 'online' && isPos) return false;

      if (paymentFilter !== 'all') {
        const pm = (ord.paymentMethod as string) === 'cash' ? 'cod' : ord.paymentMethod;
        if (pm !== paymentFilter) return false;
      }

      if (statusFilter === 'completed' && ord.status !== 'delivered' && !isPos) return false;
      if (
        statusFilter === 'pending' &&
        (ord.status === 'delivered' || ord.status === 'cancelled')
      ) {
        return false;
      }
      if (statusFilter === 'cancelled' && ord.status !== 'cancelled') return false;

      if (q) {
        const match =
          (ord.orderNumber || '').toLowerCase().includes(q) ||
          (ord.customerName || '').toLowerCase().includes(q) ||
          (ord.customerPhone || '').includes(q) ||
          (ord.governorate || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [dateFilteredOrders, channelFilter, paymentFilter, statusFilter, searchQuery]);

  const filteredShifts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredShifts.filter((sh) => {
      if (statusFilter === 'completed' && sh.status !== 'closed') return false;
      if (statusFilter === 'pending' && sh.status !== 'open') return false;
      if (q) {
        const match =
          (sh.shiftNumber || '').toLowerCase().includes(q) ||
          (sh.cashierName || '').toLowerCase().includes(q) ||
          (sh.shiftPeriod || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [dateFilteredShifts, statusFilter, searchQuery]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredExpenses.filter((exp) => {
      if (q) {
        const match =
          (exp.title || '').toLowerCase().includes(q) ||
          (exp.category || '').toLowerCase().includes(q) ||
          (exp.notes || '').toLowerCase().includes(q) ||
          (exp.shiftId || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [dateFilteredExpenses, searchQuery]);

  const filteredSupplyInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredSupplyInvoices.filter((inv) => {
      if (statusFilter === 'completed' && inv.status !== 'approved') return false;
      if (statusFilter === 'pending' && inv.status !== 'pending') return false;
      if (statusFilter === 'cancelled' && inv.status !== 'rejected') return false;
      if (q) {
        const match =
          (inv.invoiceNumber || '').toLowerCase().includes(q) ||
          (inv.supplierName || '').toLowerCase().includes(q) ||
          (inv.notes || '').toLowerCase().includes(q) ||
          inv.items.some((it) => it.productName.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [dateFilteredSupplyInvoices, statusFilter, searchQuery]);

  const report = useMemo(() => {
    return calculateFinancialSummary({
      orders: filteredOrders,
      products,
      posShifts: filteredShifts,
      posExpenses: filteredExpenses,
      supplyInvoices: filteredSupplyInvoices,
      vipMembers,
      dateFilter: { preset: 'all' },
    });
  }, [
    filteredOrders,
    products,
    filteredShifts,
    filteredExpenses,
    filteredSupplyInvoices,
    vipMembers,
  ]);

  const dailyIncomeCards = useMemo(
    () => computeDailyIncomeCards(filteredOrders, filteredExpenses, filteredSupplyInvoices),
    [filteredOrders, filteredExpenses, filteredSupplyInvoices]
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
    () => computeExpenseCategoryCards(filteredExpenses),
    [filteredExpenses]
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

  const channelsTotalPages = Math.max(1, Math.ceil(filteredOrders.length / TABLE_PAGE_SIZE));
  const channelsSafePage = Math.min(channelsPage, channelsTotalPages);
  const paginatedOrders = filteredOrders.slice(
    (channelsSafePage - 1) * TABLE_PAGE_SIZE,
    channelsSafePage * TABLE_PAGE_SIZE
  );

  const shiftsTotalPages = Math.max(1, Math.ceil(report.shiftAudits.length / TABLE_PAGE_SIZE));
  const shiftsSafePage = Math.min(shiftsPage, shiftsTotalPages);
  const paginatedShiftAudits = report.shiftAudits.slice(
    (shiftsSafePage - 1) * TABLE_PAGE_SIZE,
    shiftsSafePage * TABLE_PAGE_SIZE
  );

  const supplyTotalPages = Math.max(1, Math.ceil(filteredSupplyInvoices.length / TABLE_PAGE_SIZE));
  const supplySafePage = Math.min(supplyPage, supplyTotalPages);
  const paginatedSupplyInvoices = filteredSupplyInvoices.slice(
    (supplySafePage - 1) * TABLE_PAGE_SIZE,
    supplySafePage * TABLE_PAGE_SIZE
  );

  const expensesTotalPages = Math.max(1, Math.ceil(filteredExpenses.length / TABLE_PAGE_SIZE));
  const expensesSafePage = Math.min(expensesPage, expensesTotalPages);
  const paginatedExpenses = filteredExpenses.slice(
    (expensesSafePage - 1) * TABLE_PAGE_SIZE,
    expensesSafePage * TABLE_PAGE_SIZE
  );

  const marginsTotalPages = Math.max(1, Math.ceil(productMarginAnalytics.length / TABLE_PAGE_SIZE));
  const marginsSafePage = Math.min(marginsPage, marginsTotalPages);
  const paginatedProductMargins = productMarginAnalytics.slice(
    (marginsSafePage - 1) * TABLE_PAGE_SIZE,
    marginsSafePage * TABLE_PAGE_SIZE
  );

  const showCards = displayMode === 'both' || displayMode === 'cards';
  const showTables = displayMode === 'both' || displayMode === 'table';

  const periodScopeLabel =
    datePreset === 'today'
      ? 'اليوم الحالي'
      : datePreset === 'this_week'
        ? 'آخر 7 أيام'
        : datePreset === 'this_month'
          ? 'هذا الشهر'
          : datePreset === 'custom'
            ? customStart || customEnd
              ? `من ${customStart || 'البداية'} إلى ${customEnd || 'اليوم'}`
              : 'فترة مخصصة'
            : 'كل الفترات';

  const currency = settings?.currencySymbol || 'ج.م';
  const storeName = settings?.storeName || 'النظام المالي';
  const fmtMoney = (val: number) =>
    `${Math.round(Number(val) || 0).toLocaleString('en-US')} ${currency}`;

  const posOrdersCount = filteredOrders.filter(
    (o) => o.orderSource === 'pos' || o.orderNumber?.startsWith('POS-')
  ).length;
  const onlineOrdersCount = filteredOrders.filter(
    (o) => o.orderSource !== 'pos' && !o.orderNumber?.startsWith('POS-')
  ).length;

  const reportNavItems = buildReportNavItems({
    dailyIncomeCount: dailyIncomeCards.length,
    posOrdersCount,
    onlineOrdersCount,
    shiftAuditsCount: report.shiftAudits.length,
    expensesCount: filteredExpenses.length,
    marginsCount: productMarginAnalytics.length,
    supplyCount: filteredSupplyInvoices.length,
  });

  const currentTabInfo = reportNavItems.find((t) => t.id === activeSubTab) || reportNavItems[0];

  const selectReportTab = (tabId: AccountantReportSubTab) => {
    setActiveSubTab(tabId);
    updateUrlQueryParams({ subtab: tabId === 'executive_pnl' ? null : tabId });
  };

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
    report,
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
    hasPeriodSales: report.totalRevenue > 0,
    hasShiftAudits: report.shiftAudits.length > 0,
    totalOrdersCount: report.onlineMetrics.orderCount + report.posMetrics.orderCount,
    currency,
    storeName,
    fmtMoney,
    reportNavItems,
    currentTabInfo,
    selectReportTab,
  };
}
