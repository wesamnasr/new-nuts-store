'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Clock,
  CreditCard,
  Download,
  Landmark,
  Package,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import type {
  DatabaseSchema,
  Order,
  Product,
  SupplyInvoice,
} from '@/types/store';
import {
  calculateFinancialSummary,
  type DateRangePreset,
  filterItemsByDateRange,
  type FinancialDateRangeFilter,
  generateFinancialSummaryCsv,
} from '@/lib/financials';
import { calculateTreasuryBalances } from '@/lib/treasury';
import { broadcastLiveSync } from '@/lib/live-sync';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { downloadBlobCsv } from './accounting.constants';
import {
  computeDailyIncomeCards,
  computeInventoryValuation,
  computePaymentBreakdown,
  computeTodaySnapshot,
} from './accounting.metrics';
import type { AccountingHubSection } from './AccountingHubWorkspace';
import OwnerDailyIncomeTable from './OwnerDailyIncomeTable';

interface OwnerProfitSummaryPanelProps {
  storeData: DatabaseSchema;
  orders: Order[];
  products: Product[];
  supplyInvoices: SupplyInvoice[];
  currency: string;
  onNavigateSection: (section: AccountingHubSection) => void;
  onRefreshStore: (opts?: { force?: boolean }) => Promise<void>;
}

const DATE_PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'today', label: 'اليوم' },
  { id: 'this_week', label: 'آخر ٧ أيام' },
  { id: 'this_month', label: 'هذا الشهر' },
  { id: 'all', label: 'كل الفترات' },
  { id: 'custom', label: 'فترة مخصصة' },
];

function fmtNum(val: number | undefined | null): string {
  const n = Math.round((Number(val) || 0) * 100) / 100;
  return n.toLocaleString('ar-EG', { maximumFractionDigits: 2 });
}

export default function OwnerProfitSummaryPanel({
  storeData,
  orders,
  products,
  supplyInvoices,
  currency,
  onNavigateSection,
  onRefreshStore,
}: OwnerProfitSummaryPanelProps) {
  const [datePreset, setDatePreset] = useState<DateRangePreset>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const dateFilter = useMemo<FinancialDateRangeFilter>(
    () => ({
      preset: datePreset,
      startDate: datePreset === 'custom' ? customStart : undefined,
      endDate: datePreset === 'custom' ? customEnd : undefined,
    }),
    [datePreset, customStart, customEnd]
  );

  const posShifts = storeData.posShifts || [];
  const posExpenses = storeData.posExpenses || [];
  const posReturns = storeData.posReturns || [];
  const treasuryTransactions = storeData.treasuryTransactions || [];
  const inventoryAdjustments = storeData.inventoryAdjustments || [];
  const vipMembers = storeData.vipMembers || [];

  const filteredOrders = useMemo(() => filterItemsByDateRange(orders, dateFilter), [orders, dateFilter]);
  const filteredShifts = useMemo(() => filterItemsByDateRange(posShifts, dateFilter), [posShifts, dateFilter]);
  const filteredExpenses = useMemo(() => filterItemsByDateRange(posExpenses, dateFilter), [posExpenses, dateFilter]);
  const filteredReturns = useMemo(() => filterItemsByDateRange(posReturns, dateFilter), [posReturns, dateFilter]);
  const filteredSupply = useMemo(() => filterItemsByDateRange(supplyInvoices, dateFilter), [supplyInvoices, dateFilter]);
  const filteredTreasury = useMemo(() => filterItemsByDateRange(treasuryTransactions, dateFilter), [treasuryTransactions, dateFilter]);
  const filteredAdjustments = useMemo(() => filterItemsByDateRange(inventoryAdjustments, dateFilter), [inventoryAdjustments, dateFilter]);

  const report = useMemo(
    () =>
      calculateFinancialSummary({
        orders: filteredOrders,
        products,
        posShifts: filteredShifts,
        posExpenses: filteredExpenses,
        posReturns: filteredReturns,
        supplyInvoices: filteredSupply,
        treasuryTransactions: filteredTreasury,
        inventoryAdjustments: filteredAdjustments,
        vipMembers,
        dateFilter: { preset: 'all' },
      }),
    [
      filteredOrders,
      products,
      filteredShifts,
      filteredExpenses,
      filteredReturns,
      filteredSupply,
      filteredTreasury,
      filteredAdjustments,
      vipMembers,
    ]
  );

  const liveTreasury = useMemo(
    () => calculateTreasuryBalances(treasuryTransactions),
    [treasuryTransactions]
  );

  const liveSupplierPayables = useMemo(
    () =>
      Math.round(
        supplyInvoices
          .filter((s) => s.status === 'approved')
          .reduce((sum, inv) => {
            const rem =
              typeof inv.remainingAmount === 'number'
                ? inv.remainingAmount
                : Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0) - (inv.returnedAmount || 0));
            return sum + rem;
          }, 0) * 100
      ) / 100,
    [supplyInvoices]
  );

  const liveCustomerReceivables = useMemo(
    () =>
      Math.round(
        vipMembers.reduce((sum, m) => sum + (Number(m.creditBalanceDue ?? m.creditBalance ?? 0) || 0), 0) * 100
      ) / 100,
    [vipMembers]
  );

  const inventoryValuation = useMemo(() => computeInventoryValuation(products), [products]);
  const paymentBreakdown = useMemo(() => computePaymentBreakdown(filteredOrders), [filteredOrders]);

  const dailyIncomeCards = useMemo(
    () =>
      computeDailyIncomeCards(
        filteredOrders,
        filteredExpenses,
        filteredSupply,
        products,
        filteredTreasury,
        filteredAdjustments
      ),
    [filteredOrders, filteredExpenses, filteredSupply, products, filteredTreasury, filteredAdjustments]
  );

  const allTimeDailyForToday = useMemo(
    () =>
      computeDailyIncomeCards(
        orders,
        posExpenses,
        supplyInvoices,
        products,
        treasuryTransactions,
        inventoryAdjustments
      ),
    [orders, posExpenses, supplyInvoices, products, treasuryTransactions, inventoryAdjustments]
  );

  const todaySnapshot = useMemo(
    () => computeTodaySnapshot(allTimeDailyForToday, posShifts),
    [allTimeDailyForToday, posShifts]
  );

  const totalOperatingExpenses = Math.round(
    ((report.posExpensesTotal || 0) + (report.treasuryExpensesTotal || 0)) * 100
  ) / 100;

  const grossMarginPct =
    report.totalRevenue > 0
      ? Math.round((report.grossProfit / report.totalRevenue) * 1000) / 10
      : 0;
  const netMarginPct =
    report.totalRevenue > 0
      ? Math.round((report.netOperatingProfit / report.totalRevenue) * 1000) / 10
      : 0;

  const handleExportCsv = () =>
    downloadBlobCsv(
      generateFinancialSummaryCsv({
        ...report,
        treasuryLiquidity: liveTreasury.totalLiquidity,
        supplierPayablesTotal: liveSupplierPayables,
      }),
      `hafsa-profit-summary-${datePreset}`
    );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStore({ force: true });
      broadcastLiveSync('all');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-4 font-cairo tabular-nums">
      {/* Top Filter & Actions Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setDatePreset(p.id);
                updateUrlQueryParams({ range: p.id === 'this_month' ? null : p.id });
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition border ${
                datePreset === p.id
                  ? 'bg-[#231710] text-white border-[#231710]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
              }`}
            >
              {p.label}
            </button>
          ))}

          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="min-h-[36px] px-2.5 py-1 rounded-xl border border-[#E8E0D5] bg-[#FAF6F0] text-xs font-bold text-[#231710] outline-none"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="min-h-[36px] px-2.5 py-1 rounded-xl border border-[#E8E0D5] bg-[#FAF6F0] text-xs font-bold text-[#231710] outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>تحديث الأرقام</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] border border-[#C88A4B] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير الملخص إكسل</span>
          </button>
        </div>
      </div>

      {/* Row 1: The 5 Clear Profit Equation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 shadow-xs space-y-1">
          <span className="text-xs font-bold text-[#6B5B4E] flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5 text-[#C88A4B]" />
            <span>صافي المبيعات المحققة</span>
          </span>
          <div className="text-xl font-black text-[#231710]">
            {fmtNum(report.totalRevenue)} <span className="text-xs font-bold">{currency}</span>
          </div>
          <div className="text-[11px] text-[#6B5B4E]">
            كاشير: {fmtNum(report.posMetrics.grossRevenue)} • أونلاين مسلم: {fmtNum(report.onlineMetrics.grossRevenue)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 shadow-xs space-y-1">
          <span className="text-xs font-bold text-[#6B5B4E]">تكلفة البضاعة المباعة</span>
          <div className="text-xl font-black text-slate-800">
            {fmtNum(report.totalCogs)} <span className="text-xs font-bold">{currency}</span>
          </div>
          <div className="text-[11px] text-[#6B5B4E]">سعر شراء الخامات المباعة فعلياً</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 shadow-xs space-y-1">
          <span className="text-xs font-bold text-[#6B5B4E]">مجمل ربح البيع</span>
          <div className="text-xl font-black text-blue-800">
            {fmtNum(report.grossProfit)} <span className="text-xs font-bold">{currency}</span>
          </div>
          <div className="text-[11px] text-blue-700 font-bold">
            هامش مجمل الربح: {grossMarginPct}%
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateSection('expenses')}
          className="text-right bg-white hover:bg-[#FAF6F0] rounded-2xl border border-[#E8E0D5] p-4 shadow-xs space-y-1 cursor-pointer transition"
        >
          <span className="text-xs font-bold text-[#6B5B4E] flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-rose-700" />
              <span>المصروفات التشغيلية</span>
            </span>
            <ArrowLeft className="w-3.5 h-3.5 text-[#6B5B4E]" />
          </span>
          <div className="text-xl font-black text-rose-700">
            -{fmtNum(totalOperatingExpenses)} <span className="text-xs font-bold">{currency}</span>
          </div>
          <div className="text-[11px] text-[#6B5B4E]">شامل مصروفات الخزينة والورديات</div>
        </button>

        <div
          className={`rounded-2xl border p-4 shadow-xs space-y-1 ${
            report.netOperatingProfit >= 0
              ? 'bg-[#231710] text-white border-[#231710]'
              : 'bg-rose-950 text-white border-rose-900'
          }`}
        >
          <span className="text-xs font-bold text-[#FAF6F0]/80 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
            <span>صافي الربح الفعلي</span>
          </span>
          <div className="text-xl font-black text-[#D4AF37]">
            {fmtNum(report.netOperatingProfit)} <span className="text-xs font-bold">{currency}</span>
          </div>
          <div className="text-[11px] text-[#FAF6F0]/80 font-bold">
            نسبة صافي الربح: {netMarginPct}%
          </div>
        </div>
      </div>

      {/* Row 2: Live Treasury, Drawers, Inventory Value & Supplier/Customer Balances */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateSection('treasury')}
          className="text-right bg-[#FAF6F0] hover:bg-[#F3ECE1] rounded-2xl border border-[#DEC9AF] p-3.5 flex items-center justify-between gap-2 cursor-pointer transition"
        >
          <div>
            <span className="text-[11px] font-bold text-[#6B5B4E] flex items-center gap-1">
              <Landmark className="w-3.5 h-3.5 text-emerald-700" />
              <span>إجمالي رصيد الخزينة والبنوك الآن</span>
            </span>
            <strong className="text-base font-black text-emerald-800 block mt-0.5">
              {fmtNum(liveTreasury.totalLiquidity)} {currency}
            </strong>
          </div>
          <ArrowLeft className="w-4 h-4 text-[#6B5B4E] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateSection('shifts')}
          className="text-right bg-[#FAF6F0] hover:bg-[#F3ECE1] rounded-2xl border border-[#DEC9AF] p-3.5 flex items-center justify-between gap-2 cursor-pointer transition"
        >
          <div>
            <span className="text-[11px] font-bold text-[#6B5B4E] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#231710]" />
              <span>نقدية درج الكاشير المفتوح حالياً</span>
            </span>
            <strong className="text-base font-black text-[#231710] block mt-0.5">
              {fmtNum(todaySnapshot.drawerCash)} {currency}
            </strong>
          </div>
          <ArrowLeft className="w-4 h-4 text-[#6B5B4E] shrink-0" />
        </button>

        <div className="bg-[#FAF6F0] rounded-2xl border border-[#DEC9AF] p-3.5">
          <span className="text-[11px] font-bold text-[#6B5B4E] flex items-center gap-1">
            <Package className="w-3.5 h-3.5 text-[#C88A4B]" />
            <span>قيمة بضاعة المخزن بسعر التكلفة</span>
          </span>
          <strong className="text-base font-black text-[#231710] block mt-0.5">
            {fmtNum(inventoryValuation.totalWholesaleValue)} {currency}
          </strong>
        </div>

        <button
          type="button"
          onClick={() => onNavigateSection('suppliers_credit')}
          className="text-right bg-[#FAF6F0] hover:bg-[#F3ECE1] rounded-2xl border border-[#DEC9AF] p-3.5 flex items-center justify-between gap-2 cursor-pointer transition"
        >
          <div>
            <span className="text-[11px] font-bold text-[#6B5B4E] flex items-center gap-1">
              <Truck className="w-3.5 h-3.5 text-amber-800" />
              <span>مستحقات الموردين (وذمم العملاء)</span>
            </span>
            <strong className="text-base font-black text-amber-900 block mt-0.5">
              {fmtNum(liveSupplierPayables)} {currency}
              {liveCustomerReceivables > 0 && (
                <span className="text-[11px] font-bold text-blue-800 mr-1.5">
                  (لنا ذمم: {fmtNum(liveCustomerReceivables)})
                </span>
              )}
            </strong>
          </div>
          <ArrowLeft className="w-4 h-4 text-[#6B5B4E] shrink-0" />
        </button>
      </div>

      {/* Row 3: Payment Methods Breakdown */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 shadow-xs">
        <div className="text-xs font-extrabold text-[#231710] mb-2.5 flex items-center gap-1.5">
          <CreditCard className="w-4 h-4 text-[#C88A4B]" />
          <span>توزيع مقبوضات الفترة حسب وسيلة الدفع</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#E8E0D5]">
            <span className="text-[11px] text-[#6B5B4E] flex items-center gap-1">
              <Banknote className="w-3.5 h-3.5 text-emerald-700" />
              <span>نقدي (كاش)</span>
            </span>
            <strong className="text-sm font-black text-[#231710] block mt-0.5">
              {fmtNum(paymentBreakdown.cod)} {currency}
            </strong>
          </div>
          <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#E8E0D5]">
            <span className="text-[11px] text-[#6B5B4E] block">بطاقات بنكية (فيزا)</span>
            <strong className="text-sm font-black text-[#231710] block mt-0.5">
              {fmtNum(paymentBreakdown.card)} {currency}
            </strong>
          </div>
          <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#E8E0D5]">
            <span className="text-[11px] text-[#6B5B4E] block">إنستاباي</span>
            <strong className="text-sm font-black text-[#231710] block mt-0.5">
              {fmtNum(paymentBreakdown.instapay)} {currency}
            </strong>
          </div>
          <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#E8E0D5]">
            <span className="text-[11px] text-[#6B5B4E] block">فودافون كاش</span>
            <strong className="text-sm font-black text-[#231710] block mt-0.5">
              {fmtNum(paymentBreakdown.vodafone_cash)} {currency}
            </strong>
          </div>
        </div>
      </div>

      <OwnerDailyIncomeTable
        dailyIncomeCards={dailyIncomeCards}
        currency={currency}
        onExportCsv={handleExportCsv}
      />
    </div>
  );
}
