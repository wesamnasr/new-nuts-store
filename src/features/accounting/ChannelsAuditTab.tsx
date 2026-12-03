'use client';

import React from 'react';
import { Printer, ShoppingCart, Store, Wallet } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { Order } from '@/types/store';
import type { FinancialSummaryReport } from '@/lib/financials';
import { PAYMENT_METHOD_LABELS, TABLE_PAGE_SIZE } from './accounting.constants';
import type { PaymentBreakdown } from './accounting.metrics';

interface ChannelsAuditTabProps {
  report: FinancialSummaryReport;
  paymentBreakdown: PaymentBreakdown;
  filteredOrders: Order[];
  paginatedOrders: Order[];
  channelsSafePage: number;
  setChannelsPage: (page: number) => void;
  showTables: boolean;
  showCards: boolean;
  onOpenOrdersTab?: () => void;
  onSelectInvoiceOrder: (order: Order) => void;
}

export default function ChannelsAuditTab({
  report,
  paymentBreakdown,
  filteredOrders,
  paginatedOrders,
  channelsSafePage,
  setChannelsPage,
  showTables,
  showCards,
  onOpenOrdersTab,
  onSelectInvoiceOrder,
}: ChannelsAuditTabProps) {
  return (
    <div className="space-y-5">
      {/* Detailed Side-by-Side Channel P&L Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Online Storefront Full P&L Card */}
        <div className="bg-white border border-[#E8E0D5] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-[#FAF6F0] border border-[#E8E0D5] text-[#9A6836] rounded-xl">
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-[#231710]">
                  المتجر الإلكتروني الأونلاين
                </h3>
                <p className="text-xs text-[#6B5A4E]">طلبات التوصيل للمنازل والضواحي والمحافظات</p>
              </div>
            </div>
            <span className="text-xs bg-[#FAF6F0] text-[#231710] px-3 py-1 rounded-full font-bold border border-[#E8E0D5]">
              {report.onlineMetrics.orderCount} طلب
            </span>
          </div>

          <div className="space-y-2.5 divide-y divide-[#E8E0D5] text-xs">
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">إجمالي المبيعات:</span>
              <span className="font-bold text-[#231710] text-sm">
                {report.onlineMetrics.grossRevenue.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">المجموع الفرعي:</span>
              <span className="font-bold text-[#231710]">
                {report.onlineMetrics.subtotal.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">إيرادات الشحن والتوصيل:</span>
              <span className="font-bold text-[#231710]">
                {report.onlineMetrics.shippingRevenue.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">الخصومات وكوبونات الترويج:</span>
              <span className="font-bold text-rose-600">
                -{report.onlineMetrics.discountTotal.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">تكلفة البضاعة المباعة:</span>
              <span className="font-bold text-[#9A6836]">
                {report.onlineMetrics.cogs.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2 bg-[#FAF6F0] border border-[#E8E0D5] p-2.5 rounded-xl">
              <span className="text-[#231710] font-bold">إجمالي الربح التجاري:</span>
              <span className="font-bold text-emerald-700 text-sm">
                {report.onlineMetrics.grossProfit.toLocaleString('en-US')} ج.م (
                {report.onlineMetrics.grossMarginPercent}%)
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">متوسط قيمة الطلب:</span>
              <span className="font-bold text-[#231710]">
                {report.onlineMetrics.avgTicket.toLocaleString('en-US')} ج.م
              </span>
            </div>
          </div>
        </div>

        {/* POS Store Terminal Full P&L Card */}
        <div className="bg-white border border-[#E8E0D5] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-[#FAF6F0] border border-[#E8E0D5] text-[#9A6836] rounded-xl">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-[#231710]">كاشير الفرع المباشر</h3>
                <p className="text-xs text-[#6B5A4E]">مبيعات الفرع المباشرة ونقطة البيع والميزان</p>
              </div>
            </div>
            <span className="text-xs bg-[#FAF6F0] text-[#231710] px-3 py-1 rounded-full font-bold border border-[#E8E0D5]">
              {report.posMetrics.orderCount} فاتورة
            </span>
          </div>

          <div className="space-y-2.5 divide-y divide-[#E8E0D5] text-xs">
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">إجمالي المبيعات:</span>
              <span className="font-bold text-[#231710] text-sm">
                {report.posMetrics.grossRevenue.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">المجموع الفرعي:</span>
              <span className="font-bold text-[#231710]">
                {report.posMetrics.subtotal.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">خصومات فورية واستبدال نقاط VIP:</span>
              <span className="font-bold text-rose-600">
                -{report.posMetrics.discountTotal.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">تكلفة الخامات والمواد المباعة:</span>
              <span className="font-bold text-[#9A6836]">
                {report.posMetrics.cogs.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="flex justify-between pt-2 bg-[#FAF6F0] border border-[#E8E0D5] p-2.5 rounded-xl">
              <span className="text-[#231710] font-bold">إجمالي الربح التجاري:</span>
              <span className="font-bold text-emerald-700 text-sm">
                {report.posMetrics.grossProfit.toLocaleString('en-US')} ج.م (
                {report.posMetrics.grossMarginPercent}%)
              </span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-[#6B5A4E] font-medium">متوسط قيمة الفاتورة:</span>
              <span className="font-bold text-[#231710]">
                {report.posMetrics.avgTicket.toLocaleString('en-US')} ج.م
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Payment Methods Breakdown + VIP Liabilities Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-2xl p-5 border border-[#E8E0D5] space-y-3">
          <h3 className="font-bold text-[#231710] text-sm">توزيع المقبوضات حسب طريقة الدفع</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-bold">
            <div className="p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5]">
              <span className="text-xs text-[#6B5A4E] font-medium block">
                نقدي وعند الاستلام ({paymentBreakdown.codCount})
              </span>
              <span className="text-sm font-bold text-[#231710] mt-0.5 block">
                {paymentBreakdown.cod.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5]">
              <span className="text-xs text-[#6B5A4E] font-medium block">
                إنستا باي ({paymentBreakdown.instapayCount})
              </span>
              <span className="text-sm font-bold text-[#231710] mt-0.5 block">
                {paymentBreakdown.instapay.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5]">
              <span className="text-xs text-[#6B5A4E] font-medium block">
                فودافون كاش ({paymentBreakdown.vodafoneCount})
              </span>
              <span className="text-sm font-bold text-[#231710] mt-0.5 block">
                {paymentBreakdown.vodafone_cash.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5]">
              <span className="text-xs text-[#6B5A4E] font-medium block">
                محفظة VIP ({paymentBreakdown.vipCount})
              </span>
              <span className="text-sm font-bold text-[#9A6836] mt-0.5 block">
                {paymentBreakdown.vip_wallet.toLocaleString('en-US')} ج.م
              </span>
            </div>
          </div>
        </div>

        <div className="p-5 bg-white border border-[#E8E0D5] rounded-2xl flex flex-col justify-between text-xs">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#FAF6F0] border border-[#E8E0D5] text-[#9A6836] rounded-xl shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-[#231710] text-sm">التزامات نادي الولاء VIP</div>
              <div className="text-[#6B5A4E] text-xs">
                أرصدة الكاش باك المعلقة في محافظ العملاء المستحقة للاستبدال
              </div>
            </div>
          </div>
          <div className="flex items-baseline justify-between pt-3 mt-3 border-t border-[#E8E0D5]">
            <span className="text-[#6B5A4E] font-medium">
              إجمالي {report.vipLiabilities.membersCount} عميل مسجل
            </span>
            <span className="text-lg font-bold text-[#231710]">
              {report.vipLiabilities.totalPointsBalance.toLocaleString('en-US')} ج.م
            </span>
          </div>
        </div>
      </div>

      {/* Invoices Financial Audit (Table + Cards) */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 text-center border border-brand-200 text-brand-500 font-bold text-xs">
          لا توجد فواتير مطابقة للفلاتر المحددة
        </div>
      ) : (
        <>
          {showTables && (
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-brand-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-black text-brand-950">
                  جدول التدقيق المالي للفواتير ({filteredOrders.length} فاتورة)
                </h3>
                {onOpenOrdersTab && (
                  <button
                    type="button"
                    onClick={onOpenOrdersTab}
                    className="text-xs font-black text-indigo-700 hover:underline cursor-pointer"
                  >
                    فتح سجل الطلبات الكامل ←
                  </button>
                )}
              </div>
              <DataTableShell
                totalItems={filteredOrders.length}
                currentPage={channelsSafePage}
                pageSize={TABLE_PAGE_SIZE}
                onPageChange={setChannelsPage}
              >
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                      <th className="p-3 whitespace-nowrap">رقم الفاتورة</th>
                      <th className="p-3 whitespace-nowrap">القناة</th>
                      <th className="p-3 whitespace-nowrap">العميل والمنطقة</th>
                      <th className="p-3 whitespace-nowrap">طريقة الدفع</th>
                      <th className="p-3 whitespace-nowrap">الإجمالي</th>
                      <th className="p-3 whitespace-nowrap">تكلفة الخامات (COGS)</th>
                      <th className="p-3 whitespace-nowrap">صافي الربح</th>
                      <th className="p-3 whitespace-nowrap">التاريخ</th>
                      <th className="p-3 text-center whitespace-nowrap">الفاتورة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-100 bg-white">
                    {paginatedOrders.map((ord) => {
                      const isPos = ord.orderSource === 'pos' || ord.orderNumber?.startsWith('POS-');
                      const rawCost = ord.rawCostTotal || Math.round((ord.total || 0) * 0.68);
                      const netProfit = ord.netProfitEgp ?? (ord.total || 0) - rawCost;
                      return (
                        <tr key={ord.id} className="hover:bg-brand-50/70 transition">
                          <td className="p-3 whitespace-nowrap">
                            <span className="font-mono font-bold text-xs bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] px-2.5 py-1 rounded-lg">
                              {ord.orderNumber}
                            </span>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                isPos
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                              }`}
                            >
                              {isPos ? 'كاشير POS' : 'متجر أونلاين'}
                            </span>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <div className="font-black text-brand-950">{ord.customerName}</div>
                            <div className="text-[11px] text-brand-600 font-mono">
                              {ord.customerPhone} • {ord.governorate}
                            </div>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <span className="text-[11px] font-bold bg-brand-50 text-brand-800 px-2 py-1 rounded-lg border border-brand-200">
                              {PAYMENT_METHOD_LABELS[ord.paymentMethod] || ord.paymentMethod}
                            </span>
                          </td>
                          <td className="p-3 whitespace-nowrap font-black text-brand-950">
                            {(ord.total || 0).toLocaleString('en-US')} ج.م
                          </td>
                          <td className="p-3 whitespace-nowrap font-bold text-amber-800">
                            {rawCost.toLocaleString('en-US')} ج.م
                          </td>
                          <td
                            className={`p-3 whitespace-nowrap font-black ${
                              netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {netProfit >= 0 ? '+' : ''}
                            {netProfit.toLocaleString('en-US')} ج.م
                          </td>
                          <td className="p-3 whitespace-nowrap text-[11px] text-brand-500">
                            {new Date(ord.createdAt).toLocaleString('en-US')}
                          </td>
                          <td className="p-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onSelectInvoiceOrder(ord)}
                              className="min-h-[38px] px-2.5 py-1 bg-[#231710] hover:bg-[#3A271C] text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>طباعة</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </DataTableShell>
            </div>
          )}

          {showCards && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-black text-brand-950">
                  بطاقات التدقيق المالي للفواتير ({filteredOrders.length} فاتورة)
                </h3>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
                {paginatedOrders.map((ord) => {
                  const isPos = ord.orderSource === 'pos' || ord.orderNumber?.startsWith('POS-');
                  const rawCost = ord.rawCostTotal || Math.round((ord.total || 0) * 0.68);
                  const netProfit = ord.netProfitEgp ?? (ord.total || 0) - rawCost;
                  return (
                    <div
                      key={ord.id}
                      className="bg-white rounded-3xl p-4 sm:p-5 border border-brand-200 shadow-sm hover:shadow-md transition space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-brand-100 pb-2.5">
                        <span className="font-mono font-bold text-xs bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] px-2.5 py-1 rounded-lg">
                          {ord.orderNumber}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            isPos
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          }`}
                        >
                          {isPos ? 'كاشير POS' : 'متجر أونلاين'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <div>
                          <p className="font-black text-brand-950">{ord.customerName}</p>
                          <p className="text-[11px] text-brand-600 font-mono">
                            {ord.customerPhone} • {ord.governorate}
                          </p>
                        </div>
                        <span className="text-[11px] font-bold bg-brand-50 text-brand-700 px-2 py-1 rounded-lg border border-brand-200">
                          {PAYMENT_METHOD_LABELS[ord.paymentMethod] || ord.paymentMethod}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center pt-1">
                        <div className="p-2 rounded-xl bg-brand-50">
                          <span className="text-[11px] text-brand-600 font-bold block">الإجمالي</span>
                          <span className="text-xs font-black text-brand-950">
                            {(ord.total || 0).toLocaleString('en-US')} ج
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-amber-50">
                          <span className="text-[11px] text-amber-800 font-bold block">
                            تكلفة الخامات
                          </span>
                          <span className="text-xs font-black text-amber-800">
                            {rawCost.toLocaleString('en-US')} ج
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-emerald-50">
                          <span className="text-[11px] text-emerald-800 font-bold block">
                            صافي الربح
                          </span>
                          <span
                            className={`text-xs font-black ${
                              netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {netProfit >= 0 ? '+' : ''}
                            {netProfit.toLocaleString('en-US')} ج
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-brand-600 pt-2 border-t border-brand-100">
                        <span>
                          {ord.items?.length || 0} أصناف •{' '}
                          {new Date(ord.createdAt).toLocaleString('en-US')}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectInvoiceOrder(ord)}
                          className="min-h-[38px] px-2.5 py-1 bg-brand-100 hover:bg-brand-200 text-brand-950 rounded-lg font-black inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          <span>الفاتورة</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
