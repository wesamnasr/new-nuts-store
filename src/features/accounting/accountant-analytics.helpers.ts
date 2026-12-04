import type {
  DateRangePreset,
  FinancialSummaryReport,
} from '@/lib/financials';
import type {
  Order,
  PosExpense,
  PosShift,
  SupplyInvoice,
} from '@/types/store';
import {
  buildReportNavItems,
  TABLE_PAGE_SIZE,
  VALID_SUBTABS,
  type AccountantReportSubTab,
  type AccountantReportView,
  type ReportNavItem,
} from './accounting.constants';
import type { InventoryValuation, TodaySnapshot } from './accounting.metrics';

export function parseAccountantUrlParams(params: URLSearchParams, posShifts: PosShift[]) {
  const sub = params.get('subtab') as AccountantReportSubTab | null;
  const activeSubTab: AccountantReportView =
    sub && VALID_SUBTABS.includes(sub) ? sub : 'hub';

  const rng = params.get('range');
  const datePreset: DateRangePreset =
    rng && ['all', 'today', 'this_week', 'this_month', 'custom'].includes(rng)
      ? (rng as DateRangePreset)
      : 'all';

  const ch = params.get('channel');
  const channelFilter: 'all' | 'pos' | 'online' =
    ch && ['all', 'pos', 'online'].includes(ch) ? (ch as 'all' | 'pos' | 'online') : 'all';

  const pm = params.get('pay');
  const paymentFilter: 'all' | 'cod' | 'instapay' | 'vodafone_cash' | 'vip_wallet' =
    pm && ['all', 'cod', 'instapay', 'vodafone_cash', 'vip_wallet'].includes(pm)
      ? (pm as 'all' | 'cod' | 'instapay' | 'vodafone_cash' | 'vip_wallet')
      : 'all';

  const zParam = params.get('zreport');
  const selectedShift =
    zParam && posShifts.length > 0
      ? posShifts.find((s) => s.id === zParam || s.shiftNumber === zParam) || null
      : null;

  return {
    activeSubTab,
    datePreset,
    channelFilter,
    paymentFilter,
    hasZParam: Boolean(zParam),
    selectedShift,
  };
}

export function filterAccountantOrders(
  orders: Order[],
  params: {
    channelFilter: 'all' | 'pos' | 'online';
    paymentFilter: 'all' | 'cod' | 'instapay' | 'vodafone_cash' | 'vip_wallet';
    statusFilter: 'all' | 'completed' | 'pending' | 'cancelled';
    searchQuery: string;
  }
): Order[] {
  const q = params.searchQuery.trim().toLowerCase();
  return orders.filter((ord) => {
    const isPos = ord.orderSource === 'pos' || ord.orderNumber?.startsWith('POS-');
    if (params.channelFilter === 'pos' && !isPos) return false;
    if (params.channelFilter === 'online' && isPos) return false;

    if (params.paymentFilter !== 'all') {
      const pm = (ord.paymentMethod as string) === 'cash' ? 'cod' : ord.paymentMethod;
      if (pm !== params.paymentFilter) return false;
    }

    if (params.statusFilter === 'completed' && ord.status !== 'delivered' && !isPos) return false;
    if (
      params.statusFilter === 'pending' &&
      (ord.status === 'delivered' || ord.status === 'cancelled')
    ) {
      return false;
    }
    if (params.statusFilter === 'cancelled' && ord.status !== 'cancelled') return false;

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
}

export function filterAccountantShifts(
  shifts: PosShift[],
  statusFilter: 'all' | 'completed' | 'pending' | 'cancelled',
  searchQuery: string
): PosShift[] {
  const q = searchQuery.trim().toLowerCase();
  return shifts.filter((sh) => {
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
}

export function filterAccountantExpenses(
  expenses: PosExpense[],
  searchQuery: string
): PosExpense[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return expenses;
  return expenses.filter(
    (exp) =>
      (exp.title || '').toLowerCase().includes(q) ||
      (exp.category || '').toLowerCase().includes(q) ||
      (exp.notes || '').toLowerCase().includes(q) ||
      (exp.shiftId || '').toLowerCase().includes(q)
  );
}

export function filterAccountantSupplyInvoices(
  invoices: SupplyInvoice[],
  statusFilter: 'all' | 'completed' | 'pending' | 'cancelled',
  searchQuery: string
): SupplyInvoice[] {
  const q = searchQuery.trim().toLowerCase();
  return invoices.filter((inv) => {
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
}

export function paginateSlice<T>(items: T[], page: number, pageSize = TABLE_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  return {
    safePage,
    totalPages,
    slice: items.slice((safePage - 1) * pageSize, safePage * pageSize),
  };
}

export function formatPeriodScopeLabel(
  datePreset: DateRangePreset,
  customStart: string,
  customEnd: string
): string {
  if (datePreset === 'today') return 'اليوم الحالي';
  if (datePreset === 'this_week') return 'آخر 7 أيام';
  if (datePreset === 'this_month') return 'هذا الشهر';
  if (datePreset === 'custom') {
    return customStart || customEnd
      ? `من ${customStart || 'البداية'} إلى ${customEnd || 'اليوم'}`
      : 'فترة مخصصة';
  }
  return 'كل الفترات';
}

export function buildAccountantNavItemsWithMetrics(params: {
  filteredOrders: Order[];
  filteredSupplyInvoices: SupplyInvoice[];
  filteredExpensesCount: number;
  dailyIncomeCount: number;
  marginsCount: number;
  auditLogsCount: number;
  adjustmentsCount: number;
  journalEntriesCount?: number;
  supplyReturnsCount: number;
  report: FinancialSummaryReport;
  todaySnapshot: TodaySnapshot;
  inventoryValuation: InventoryValuation;
  fmtMoney: (val: number) => string;
}): ReportNavItem[] {
  const { filteredOrders, filteredSupplyInvoices, report, todaySnapshot, inventoryValuation, fmtMoney } =
    params;

  let posOrdersCount = 0;
  let onlineOrdersCount = 0;
  let returnedOrdersCount = 0;
  for (const o of filteredOrders) {
    const isPos = o.orderSource === 'pos' || o.orderNumber?.startsWith('POS-');
    if (isPos) posOrdersCount += 1;
    else onlineOrdersCount += 1;
    if ((o.returnedAmountTotal || 0) > 0 || (o.returnRecords?.length || 0) > 0) {
      returnedOrdersCount += 1;
    }
  }

  const supplierSet = new Set<string>();
  for (const inv of filteredSupplyInvoices) {
    if (inv.status === 'rejected') continue;
    supplierSet.add((inv.supplierId || inv.supplierName || '').trim().toLowerCase());
  }

  const netSupplyApproved =
    report.supplyFinancials.netApprovedTotal ??
    Math.max(
      0,
      (report.supplyFinancials.approvedTotal || 0) - (report.supplyFinancials.returnedTotal || 0)
    );

  return buildReportNavItems({
    dailyIncomeCount: params.dailyIncomeCount,
    posOrdersCount,
    onlineOrdersCount,
    shiftAuditsCount: report.shiftAudits.length,
    expensesCount: params.filteredExpensesCount,
    marginsCount: params.marginsCount,
    supplyCount: filteredSupplyInvoices.length,
    returnsCount: returnedOrdersCount + params.supplyReturnsCount,
    suppliersCount: supplierSet.size,
    auditLogsCount: params.auditLogsCount,
    adjustmentsCount: params.adjustmentsCount,
    journalEntriesCount: params.journalEntriesCount,
    metrics: {
      todayRevenue: fmtMoney(todaySnapshot.revenue),
      posNetSales: fmtMoney(report.posMetrics.grossRevenue),
      onlineRealizedSales: fmtMoney(report.onlineMetrics.grossRevenue),
      netProfit: fmtMoney(report.netOperatingProfit),
      netProfitPositive: report.netOperatingProfit >= 0,
      treasuryLiquidity: fmtMoney(report.treasuryLiquidity),
      expensesTotal: fmtMoney(report.operatingExpenses),
      inventoryCostValue: fmtMoney(inventoryValuation.totalWholesaleValue),
      netSupplyTotal: fmtMoney(netSupplyApproved),
      supplierPayables: fmtMoney(report.supplierPayablesTotal),
      returnsTotal: fmtMoney(
        report.posReturnsTotal + (report.supplyFinancials.returnedTotal || 0)
      ),
    },
  });
}
