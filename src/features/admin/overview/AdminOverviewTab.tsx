'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Scale,
  TrendingUp,
} from 'lucide-react';
import StatCard from '@/components/ui/StatCard';
import AdminOverviewCharts from '@/components/admin/AdminOverviewCharts';
import { useStore } from '@/context/StoreContext';
import AdminLiveShiftControlCard from '@/features/admin/shifts/AdminLiveShiftControlCard';
import type {
  AdminRole,
  Category,
  DatabaseSchema,
  Order,
  OrderStatus,
  Product,
  StoreSettings,
  SupplyInvoice,
} from '@/types/store';
import {
  calculateFinancialSummary,
  filterItemsByDateRange,
  type DateRangePreset,
  type FinancialDateRangeFilter,
} from '@/lib/financials';
import type { AdminTab } from '@/features/admin/admin.constants';
import AdminOverviewSecondaryPanels from './AdminOverviewSecondaryPanels';
import AdminOverviewControlCenter from './AdminOverviewControlCenter';

interface AdminOverviewTabProps {
  storeData: DatabaseSchema;
  settings: StoreSettings;
  orders: Order[];
  products: Product[];
  categories: Category[];
  effectiveSupplyInvoices: SupplyInvoice[];
  pendingSupplyInvoicesCount: number;
  currencySymbol: string;
  isFullAdmin: boolean;
  currentRole: AdminRole;
  overviewDatePreset: DateRangePreset;
  overviewCustomStart: string;
  overviewCustomEnd: string;
  onDatePresetChange: (preset: DateRangePreset) => void;
  onCustomStartChange: (val: string) => void;
  onCustomEndChange: (val: string) => void;
  orderStatusFilter: 'all' | OrderStatus;
  onOrderStatusFilterChange: (status: 'all' | OrderStatus) => void;
  onOrderStatusChange: (orderId: string, status: OrderStatus) => void;
  onSelectTab: (tab: AdminTab, extraParams?: Record<string, string | null>) => void;
  onOpenProductsStockFilter: (filter: 'low' | 'out') => void;
  onToggleProductStock: (productId: string) => void;
  onPrintInvoice: (order: Order) => void;
}

export default function AdminOverviewTab({
  storeData,
  settings,
  orders,
  products,
  categories,
  effectiveSupplyInvoices,
  pendingSupplyInvoicesCount,
  currencySymbol,
  isFullAdmin,
  currentRole,
  overviewDatePreset,
  overviewCustomStart,
  overviewCustomEnd,
  onDatePresetChange,
  onCustomStartChange,
  onCustomEndChange,
  orderStatusFilter,
  onOrderStatusFilterChange,
  onOrderStatusChange,
  onSelectTab,
  onOpenProductsStockFilter,
  onToggleProductStock,
  onPrintInvoice,
}: AdminOverviewTabProps) {
  const { refreshStore } = useStore();
  const [overviewDetailsOpen, setOverviewDetailsOpen] = useState(false);

  const overviewDateFilter = useMemo<FinancialDateRangeFilter>(
    () => ({
      preset: overviewDatePreset,
      startDate: overviewDatePreset === 'custom' ? overviewCustomStart : undefined,
      endDate: overviewDatePreset === 'custom' ? overviewCustomEnd : undefined,
    }),
    [overviewDatePreset, overviewCustomStart, overviewCustomEnd]
  );

  const dateFilteredOrders = useMemo(
    () => filterItemsByDateRange(orders, overviewDateFilter),
    [orders, overviewDateFilter]
  );

  const overviewFinancialSummary = useMemo(
    () =>
      calculateFinancialSummary({
        orders,
        products,
        posShifts: storeData.posShifts || [],
        posExpenses: storeData.posExpenses || [],
        supplyInvoices: effectiveSupplyInvoices,
        vipMembers: storeData.vipMembers || [],
        dateFilter: overviewDateFilter,
      }),
    [
      orders,
      products,
      storeData.posShifts,
      storeData.posExpenses,
      effectiveSupplyInvoices,
      storeData.vipMembers,
      overviewDateFilter,
    ]
  );

  const productsInventoryValuation = useMemo(() => {
    let totalStockKg = 0;
    let totalCostValuation = 0;
    let totalRetailValuation = 0;
    let marginSum = 0;
    let marginCount = 0;
    for (const p of products) {
      const stockKg = typeof p.stockKg === 'number' ? Math.max(0, p.stockKg) : 0;
      const w1000 = p.weights?.find((w) => w.weightGrams === 1000 || w.grams === 1000);
      const retailPerKg =
        typeof p.pricePerKg === 'number' && p.pricePerKg > 0
          ? p.pricePerKg
          : w1000?.price || (p.weights?.[0]?.price ? p.weights[0].price * 4 : 400);
      const costPerKg =
        typeof p.costPerKg === 'number' && p.costPerKg > 0
          ? p.costPerKg
          : Math.round(retailPerKg * 0.68);
      const fullCostPerKg = costPerKg + (typeof p.packagingCost === 'number' ? p.packagingCost : 0);
      totalStockKg += stockKg;
      totalCostValuation += stockKg * fullCostPerKg;
      totalRetailValuation += stockKg * retailPerKg;
      if (retailPerKg > 0) {
        marginSum += ((retailPerKg - fullCostPerKg) / retailPerKg) * 100;
        marginCount += 1;
      }
    }
    return {
      totalStockKg: Math.round(totalStockKg * 100) / 100,
      totalCostValuation: Math.round(totalCostValuation * 100) / 100,
      totalRetailValuation: Math.round(totalRetailValuation * 100) / 100,
      potentialInventoryProfit: Math.round((totalRetailValuation - totalCostValuation) * 100) / 100,
      avgMarginPercent: marginCount > 0 ? Math.round((marginSum / marginCount) * 10) / 10 : 0,
    };
  }, [products]);

  const validOrders = dateFilteredOrders.filter((o) => o.status !== 'cancelled');
  const validOrderIds = new Set(validOrders.map((o) => o.id));
  const dateFilteredReturnsTotal = (storeData.posReturns || [])
    .filter((r) => validOrderIds.has(r.orderId))
    .reduce((sum, r) => sum + Number(r.totalRefundAmount || 0), 0);
  const grossOrdersRevenue = validOrders.reduce((sum, o) => sum + o.total, 0);
  const totalRevenue = Math.max(
    0,
    Math.round((grossOrdersRevenue - dateFilteredReturnsTotal) * 100) / 100
  );
  const activeOrdersCount = dateFilteredOrders.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled'
  ).length;
  const deliveredOrdersCount = dateFilteredOrders.filter((o) => o.status === 'delivered').length;
  const averageOrderValue =
    validOrders.length > 0 ? Math.round(totalRevenue / validOrders.length) : 0;
  const outOfStockProducts = products.filter(
    (p) => !p.inStock || (typeof p.stockKg === 'number' && p.stockKg <= 0)
  );
  const lowStockProducts = products.filter(
    (p) => p.inStock && typeof p.stockKg === 'number' && p.stockKg > 0 && p.stockKg <= 5
  );
  const averageStoreRating =
    products.length > 0
      ? (products.reduce((s, p) => s + (p.rating || 5), 0) / products.length).toFixed(1)
      : '5.0';
  const totalReviewsCount = products.reduce((sum, p) => sum + (p.reviews?.length || 0), 0);

  const latestFilteredOrders = useMemo(() => {
    return dateFilteredOrders
      .filter((o) => {
        if (orderStatusFilter === 'all') return true;
        const norm = (o.status as string) === 'preparing' ? 'roasting_packing' : o.status;
        return norm === orderStatusFilter;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6);
  }, [dateFilteredOrders, orderStatusFilter]);

  return (
    <div className="space-y-4">
      {/* Financial & Operational Date Range Filter Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-brand-200 shadow-subtle flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-brand-950">
            <Calendar className="w-4 h-4 text-gold-600" />
            <span>الفترة الزمنية للتقارير والمؤشرات:</span>
          </div>
          <div className="inline-flex flex-wrap bg-brand-50 p-1 rounded-xl border border-brand-200 gap-1">
            {(
              [
                { id: 'all', label: 'كل الفترات' },
                { id: 'today', label: 'اليوم' },
                { id: 'this_week', label: 'آخر 7 أيام' },
                { id: 'this_month', label: 'هذا الشهر' },
                { id: 'custom', label: 'فترة مخصصة' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onDatePresetChange(preset.id)}
                className={`px-3 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  overviewDatePreset === preset.id
                    ? 'bg-[#231710] text-white'
                    : 'text-[#6E5D4F] hover:bg-[#FAF6F0]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {overviewDatePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1">
              <span className="font-bold text-brand-700">من:</span>
              <input
                type="date"
                value={overviewCustomStart}
                onChange={(e) => onCustomStartChange(e.target.value)}
                className="bg-brand-50 border border-brand-200 rounded-lg px-2 py-1 text-xs font-bold"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="font-bold text-brand-700">إلى:</span>
              <input
                type="date"
                value={overviewCustomEnd}
                onChange={(e) => onCustomEndChange(e.target.value)}
                className="bg-brand-50 border border-brand-200 rounded-lg px-2 py-1 text-xs font-bold"
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          {(lowStockProducts.length > 0 || outOfStockProducts.length > 0) && (
            <button
              type="button"
              onClick={() => onOpenProductsStockFilter(lowStockProducts.length > 0 ? 'low' : 'out')}
              className="bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-[11px] font-black px-2.5 py-1 rounded-xl flex items-center gap-1 transition cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
              <span>
                تنبيه المخزون: {outOfStockProducts.length} نافد • {lowStockProducts.length} نواقص حرجة
              </span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Primary Executive StatCard KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          title="صافي مبيعات اليوم / الفترة"
          value={`${totalRevenue.toLocaleString('ar-EG')} ${currencySymbol}`}
          subtitle={`من ${validOrders.length} طلب مؤكدة • متوسط ${averageOrderValue} ${currencySymbol}`}
          icon={<TrendingUp className="w-4 h-4" />}
          tone="emerald"
          trend={
            isFullAdmin || currentRole === 'accountant'
              ? {
                  label: `هامش ${overviewFinancialSummary.netMarginPercent}%`,
                  tone: overviewFinancialSummary.netOperatingProfit >= 0 ? 'positive' : 'negative',
                }
              : undefined
          }
          onClick={() => onSelectTab('orders')}
        />

        <StatCard
          title="الطلبات النشطة الآن"
          value={activeOrdersCount}
          subtitle={`مكتملة: ${deliveredOrdersCount} • إجمالي الفترة: ${dateFilteredOrders.length}`}
          icon={<Clock className="w-4 h-4" />}
          tone={activeOrdersCount > 0 ? 'amber' : 'default'}
          trend={{
            label: activeOrdersCount > 0 ? 'بانتظار التجهيز/التوصيل' : 'لا توجد طلبات معلقة',
            tone: activeOrdersCount > 0 ? 'warning' : 'positive',
          }}
          onClick={() => onSelectTab('orders')}
        />

        <StatCard
          title="حالة الوردية والدرج"
          value={
            overviewFinancialSummary.totalDrawerVariance === 0
              ? 'مطابق تماماً'
              : `${
                  overviewFinancialSummary.totalDrawerVariance > 0
                    ? `+${overviewFinancialSummary.totalDrawerVariance}`
                    : overviewFinancialSummary.totalDrawerVariance
                } ${currencySymbol}`
          }
          subtitle={`إجمالي الورديات: ${overviewFinancialSummary.shiftAudits.length} • مفتوحة: ${
            (storeData.posShifts || []).filter((s) => s.status === 'open').length
          }`}
          icon={<Scale className="w-4 h-4" />}
          tone={
            overviewFinancialSummary.totalDrawerVariance < 0
              ? 'rose'
              : overviewFinancialSummary.totalDrawerVariance > 0
                ? 'accent'
                : 'emerald'
          }
          onClick={() => onSelectTab('accounting_portal', { subtab: 'shifts' })}
        />

        <StatCard
          title="التنبيهات والمواقف الحرجة"
          value={outOfStockProducts.length + lowStockProducts.length + pendingSupplyInvoicesCount}
          subtitle={`نافد: ${outOfStockProducts.length} • نواقص: ${lowStockProducts.length} • توريد معلق: ${pendingSupplyInvoicesCount}`}
          icon={<AlertTriangle className="w-4 h-4" />}
          tone={
            outOfStockProducts.length + lowStockProducts.length + pendingSupplyInvoicesCount > 0
              ? 'rose'
              : 'default'
          }
          trend={{
            label:
              outOfStockProducts.length > 0
                ? 'يتطلب مراجعة المخزون'
                : pendingSupplyInvoicesCount > 0
                  ? 'فواتير توريد بانتظار الاعتماد'
                  : 'المخزون مستقر',
            tone:
              outOfStockProducts.length > 0
                ? 'negative'
                : pendingSupplyInvoicesCount > 0
                  ? 'warning'
                  : 'positive',
          }}
          onClick={() =>
            outOfStockProducts.length + lowStockProducts.length > 0
              ? onSelectTab('products')
              : onSelectTab('supply_invoices')
          }
        />
      </div>

      {/* Live Active Shift Monitor & Direct Open/Close Control (Manager & Accountant) */}
      {(isFullAdmin || currentRole === 'accountant') && (
        <AdminLiveShiftControlCard
          posShifts={storeData.posShifts || []}
          canMutate={isFullAdmin}
          compact
          onRefreshStore={refreshStore}
          onOpenFullShiftsTab={() => onSelectTab('accounting_portal', { subtab: 'shifts' })}
        />
      )}

      {/* Executive Visual Analytics Charts */}
      <AdminOverviewCharts orders={dateFilteredOrders} currencySymbol={currencySymbol} />

      {/* Progressive Disclosure Toggle */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <button
          type="button"
          onClick={() => setOverviewDetailsOpen((prev) => !prev)}
          aria-expanded={overviewDetailsOpen}
          className="w-full min-h-[44px] px-4 py-3 flex items-center justify-between gap-2 text-right hover:bg-[#FAF6F0]/70 transition cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#9A6836]" />
            <span className="text-xs font-bold text-[#231710]">تفاصيل ومؤشرات إضافية ▾</span>
            <span className="text-[11px] font-medium text-[#6E5D4F] hidden sm:inline">
              (توزيع القنوات، تقييم المخزون، التزامات الموردين، مراحل الطلبات)
            </span>
          </div>
          <span className="text-[11px] font-bold text-[#9A6836] flex items-center gap-1 shrink-0">
            <span>{overviewDetailsOpen ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}</span>
            {overviewDetailsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {overviewDetailsOpen && (
          <AdminOverviewSecondaryPanels
            deliveredOrdersCount={deliveredOrdersCount}
            averageOrderValue={averageOrderValue}
            currencySymbol={currencySymbol}
            settings={settings}
            products={products}
            categories={categories}
            orders={orders}
            averageStoreRating={averageStoreRating}
            totalReviewsCount={totalReviewsCount}
            isFullAdmin={isFullAdmin}
            currentRole={currentRole}
            overviewFinancialSummary={overviewFinancialSummary}
            productsInventoryValuation={productsInventoryValuation}
            onSelectTab={onSelectTab}
            onSelectOrderStatus={(stKey) => {
              onOrderStatusFilterChange(stKey);
              onSelectTab('orders', { status: stKey });
            }}
          />
        )}
      </div>

      {/* Quick Control Center Grid */}
      <AdminOverviewControlCenter
        orders={orders}
        latestFilteredOrders={latestFilteredOrders}
        products={products}
        outOfStockProducts={outOfStockProducts}
        lowStockProducts={lowStockProducts}
        isFullAdmin={isFullAdmin}
        currentRole={currentRole}
        orderStatusFilter={orderStatusFilter}
        onOrderStatusFilterChange={onOrderStatusFilterChange}
        onOrderStatusChange={onOrderStatusChange}
        onSelectTab={onSelectTab}
        onOpenProductsStockFilter={onOpenProductsStockFilter}
        onToggleProductStock={onToggleProductStock}
        onPrintInvoice={onPrintInvoice}
      />
    </div>
  );
}
