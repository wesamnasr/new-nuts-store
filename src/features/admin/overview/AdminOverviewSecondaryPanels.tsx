'use client';

import React from 'react';
import type { AdminRole, Category, Order, OrderStatus, Product, StoreSettings } from '@/types/store';
import {
  generateFinancialSummaryCsv,
  triggerCsvDownload,
  type FinancialSummaryReport,
} from '@/lib/financials';
import {
  CANONICAL_ORDER_STATUSES,
  getOrderStatusMeta,
  type AdminTab,
} from '@/features/admin/admin.constants';

interface InventoryValuation {
  totalStockKg: number;
  totalCostValuation: number;
  totalRetailValuation: number;
  potentialInventoryProfit: number;
  avgMarginPercent: number;
}

interface AdminOverviewSecondaryPanelsProps {
  deliveredOrdersCount: number;
  averageOrderValue: number;
  currencySymbol: string;
  settings: StoreSettings;
  products: Product[];
  categories: Category[];
  orders: Order[];
  averageStoreRating: string;
  totalReviewsCount: number;
  isFullAdmin: boolean;
  currentRole: AdminRole;
  overviewFinancialSummary: FinancialSummaryReport;
  productsInventoryValuation: InventoryValuation;
  onSelectTab: (tab: AdminTab, extraParams?: Record<string, string | null>) => void;
  onSelectOrderStatus: (status: OrderStatus) => void;
}

export default function AdminOverviewSecondaryPanels({
  deliveredOrdersCount,
  averageOrderValue,
  currencySymbol,
  settings,
  products,
  categories,
  orders,
  averageStoreRating,
  totalReviewsCount,
  isFullAdmin,
  currentRole,
  overviewFinancialSummary,
  productsInventoryValuation,
  onSelectTab,
  onSelectOrderStatus,
}: AdminOverviewSecondaryPanelsProps) {
  return (
    <div className="p-4 pt-2 border-t border-[#E8E0D5] space-y-4 bg-[#FAF6F0]/40">
      {/* Auxiliary Catalog & Service Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5]">
          <div className="text-xs font-bold text-[#6E5D4F]">طلبات مكتملة</div>
          <div className="text-base font-bold text-[#231710] mt-1 tabular-nums">
            {deliveredOrdersCount}
          </div>
          <div className="text-[11px] text-[#6E5D4F] mt-0.5">تم تسليمها للعملاء</div>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5]">
          <div className="text-xs font-bold text-[#6E5D4F]">متوسط قيمة الطلب</div>
          <div className="text-base font-bold text-[#231710] mt-1 tabular-nums">
            {averageOrderValue} {currencySymbol}
          </div>
          <div className="text-[11px] text-[#6E5D4F] mt-0.5">
            شحن مجاني فوق {settings.freeShippingThreshold}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5]">
          <div className="text-xs font-bold text-[#6E5D4F]">المنتجات والأقسام</div>
          <div className="text-base font-bold text-[#231710] mt-1 tabular-nums">
            {products.length} صنف
          </div>
          <div className="text-[11px] text-[#6E5D4F] mt-0.5">
            موزعة على {categories.length} أقسام
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5]">
          <div className="text-xs font-bold text-[#6E5D4F]">التقييم العام</div>
          <div className="text-base font-bold text-[#231710] mt-1 tabular-nums">
            {averageStoreRating} / 5
          </div>
          <div className="text-[11px] text-[#6E5D4F] mt-0.5">
            {totalReviewsCount} تقييم مسجل
          </div>
        </div>
      </div>

      {/* Financial Profit & Channel Breakdown Strip */}
      {(isFullAdmin || currentRole === 'accountant') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-[#E8E0D5]">
            <div className="text-xs font-medium text-[#6E5D4F]">مبيعات المتجر الأونلاين</div>
            <div className="text-base font-bold text-[#231710] mt-1 tabular-nums">
              {overviewFinancialSummary.onlineMetrics.grossRevenue.toLocaleString()} ج.م
            </div>
            <div className="text-[11px] text-[#6E5D4F] mt-0.5">
              {overviewFinancialSummary.onlineMetrics.orderCount} طلب أونلاين
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-[#E8E0D5]">
            <div className="text-xs font-medium text-[#6E5D4F]">مبيعات كاشير الفرع POS</div>
            <div className="text-base font-bold text-[#231710] mt-1 tabular-nums">
              {overviewFinancialSummary.posMetrics.grossRevenue.toLocaleString()} ج.م
            </div>
            <div className="text-[11px] text-[#6E5D4F] mt-0.5">
              {overviewFinancialSummary.posMetrics.orderCount} فاتورة كاشير
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-[#E8E0D5]">
            <div className="text-xs font-medium text-[#6E5D4F]">تكلفة البضاعة والمصروفات</div>
            <div className="text-base font-bold text-[#231710] mt-1 tabular-nums">
              {(overviewFinancialSummary.totalCogs + overviewFinancialSummary.operatingExpenses).toLocaleString()} ج.م
            </div>
            <div className="text-[11px] text-[#6E5D4F] mt-0.5">
              خامات: {overviewFinancialSummary.totalCogs.toLocaleString()} • مصروفات: {overviewFinancialSummary.operatingExpenses.toLocaleString()}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-[#E8E0D5]">
            <div className="flex items-center justify-between text-xs font-medium text-[#6E5D4F]">
              <span>صافي الربح الفعلي</span>
              <span className="bg-[#FAF6F0] text-[#3B6E4C] border border-[#E8E0D5] px-2 py-0.5 rounded-md font-bold tabular-nums text-[11px]">
                {overviewFinancialSummary.netMarginPercent}%
              </span>
            </div>
            <div
              className={`text-base font-bold mt-1 tabular-nums ${
                overviewFinancialSummary.netOperatingProfit >= 0
                  ? 'text-[#3B6E4C]'
                  : 'text-[#B83B2B]'
              }`}
            >
              {overviewFinancialSummary.netOperatingProfit.toLocaleString()} ج.م
            </div>
            <div className="text-[11px] text-[#6E5D4F] mt-0.5">
              بعد خصم تكلفة الجملة والمصروفات
            </div>
          </div>
        </div>
      )}

      {/* Inventory Valuation, Supply & VIP Liabilities, and Accounting Portal Shortcut */}
      {(isFullAdmin || currentRole === 'accountant') && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-[#E8E0D5] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-medium text-[#6E5D4F]">
                <span>تقييم المخزون ({productsInventoryValuation.totalStockKg} كجم)</span>
                <span className="bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] px-2 py-0.5 rounded-md font-bold text-[11px]">
                  هامش {productsInventoryValuation.avgMarginPercent}%
                </span>
              </div>
              <div className="text-xs font-bold text-[#231710] mt-1.5">
                بالتكلفة: {productsInventoryValuation.totalCostValuation.toLocaleString()} ج.م • بالبيع:{' '}
                {productsInventoryValuation.totalRetailValuation.toLocaleString()} ج.م
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('products')}
              className="mt-2.5 text-xs font-bold text-[#9A6836] hover:underline text-right cursor-pointer"
            >
              ربح المخزون الكامن: +{productsInventoryValuation.potentialInventoryProfit.toLocaleString()} ج.م ←
            </button>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-[#E8E0D5] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-medium text-[#6E5D4F]">
                <span>التزامات الموردين ومحافظ VIP</span>
                <span className="bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] px-2 py-0.5 rounded-md font-bold text-[11px]">
                  {overviewFinancialSummary.supplyFinancials.pendingCount} معلقة
                </span>
              </div>
              <div className="text-xs font-bold text-[#231710] mt-1.5">
                توريد معتمد: {overviewFinancialSummary.supplyFinancials.approvedTotal.toLocaleString()} ج.م • معلق:{' '}
                {overviewFinancialSummary.supplyFinancials.pendingTotal.toLocaleString()} ج.م
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('supply_invoices')}
              className="mt-2.5 text-xs font-bold text-[#9A6836] hover:underline text-right cursor-pointer"
            >
              رصيد نقاط VIP: {overviewFinancialSummary.vipLiabilities.totalPointsBalance.toLocaleString()} ج.م ←
            </button>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-[#E8E0D5] flex flex-col justify-between">
            <div>
              <div className="text-xs font-bold text-[#9A6836]">
                المراجعة والتقارير المالية
              </div>
              <div className="text-xs font-medium text-[#6E5D4F] mt-1">
                6 سجلات محاسبية تفصيلية وتصدير CSV
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2.5">
              <button
                type="button"
                onClick={() => onSelectTab('accounting_portal')}
                className="flex-1 min-h-[40px] bg-[#231710] hover:bg-[#3A2519] text-white text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
              >
                التقارير المالية
              </button>
              <button
                type="button"
                onClick={() => {
                  const csv = generateFinancialSummaryCsv(overviewFinancialSummary);
                  triggerCsvDownload(
                    `hafsa_financial_summary_${new Date().toISOString().slice(0, 10)}.csv`,
                    csv
                  );
                }}
                className="min-h-[40px] bg-[#FAF6F0] hover:bg-[#F4EFE6] text-[#231710] text-xs font-bold px-3 py-2 rounded-xl border border-[#E8E0D5] transition cursor-pointer"
                title="تصدير الملخص المالي CSV"
              >
                CSV
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Status Pipeline Breakdown */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5] space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black text-[#231710]">
            مراحل تنفيذ الطلبات (اضغط لفلترة الطلبات)
          </h3>
          <button
            type="button"
            onClick={() => onSelectTab('orders')}
            className="text-[11px] font-bold text-[#9A6836] hover:text-[#231710] underline cursor-pointer"
          >
            عرض كل الطلبات ({orders.length})
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {CANONICAL_ORDER_STATUSES.map((stKey) => {
            const count = orders.filter(
              (o) =>
                o.status === stKey ||
                (stKey === 'roasting_packing' && (o.status as string) === 'preparing')
            ).length;
            const info = getOrderStatusMeta(stKey);
            return (
              <button
                key={stKey}
                type="button"
                onClick={() => onSelectOrderStatus(stKey)}
                className="min-h-[44px] p-2.5 rounded-xl border border-[#E8E0D5] hover:border-[#231710] bg-[#FAF6F0]/70 hover:bg-[#FAF6F0] text-right transition space-y-0.5 cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className={`w-2 h-2 rounded-full ${info.dotClass}`} />
                  <span className="text-sm font-black text-[#231710] tabular-nums">{count}</span>
                </div>
                <div className="text-[11px] font-extrabold text-[#231710] truncate">
                  {info.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
