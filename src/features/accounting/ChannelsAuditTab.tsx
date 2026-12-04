'use client';

import React, { useMemo } from 'react';
import { Printer } from 'lucide-react';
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
  onOpenOrdersTab,
  onSelectInvoiceOrder,
}: ChannelsAuditTabProps) {
  const totals = useMemo(
    () =>
      filteredOrders.reduce(
        (acc, ord) => {
          const rawCost = ord.rawCostTotal || Math.round((ord.total || 0) * 0.68);
          const net = ord.netProfitEgp ?? (ord.total || 0) - rawCost;
          return {
            total: acc.total + (ord.total || 0),
            cogs: acc.cogs + rawCost,
            profit: acc.profit + net,
          };
        },
        { total: 0, cogs: 0, profit: 0 }
      ),
    [filteredOrders]
  );

  return (
    <div className="space-y-3.5 tabular-nums">
      {/* Single-Row Channel & Payment Summary Bar */}
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <span className="text-[#6B5A4E]">
          كاشير ({report.posMetrics.orderCount}): <strong className="text-[#231710]">{report.posMetrics.grossRevenue.toLocaleString('en-US')} ج.م</strong>
        </span>
        <span className="text-[#6B5A4E]">
          أونلاين ({report.onlineMetrics.orderCount}): <strong className="text-[#231710]">{report.onlineMetrics.grossRevenue.toLocaleString('en-US')} ج.م</strong>
        </span>
        <span className="text-[#6B5A4E]">
          نقدي: <strong className="text-[#231710]">{paymentBreakdown.cod.toLocaleString('en-US')} ج.م</strong>
        </span>
        <span className="text-[#6B5A4E]">
          إلكتروني: <strong className="text-indigo-700">{(paymentBreakdown.instapay + paymentBreakdown.vodafone_cash + paymentBreakdown.card).toLocaleString('en-US')} ج.م</strong>
        </span>
        <span className="text-[#6B5A4E]">
          محفظة VIP: <strong className="text-amber-800">{paymentBreakdown.vip_wallet.toLocaleString('en-US')} ج.م</strong>
        </span>
        {onOpenOrdersTab && (
          <button
            type="button"
            onClick={onOpenOrdersTab}
            className="text-[11px] font-bold text-[#0F1E3A] hover:underline cursor-pointer"
          >
            سجل الطلبات ←
          </button>
        )}
      </div>

      {/* Invoices Financial Audit Table */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 text-center border border-[#E8E0D5] text-[#6B5A4E] font-bold text-xs">
          لا توجد فواتير مطابقة للفلاتر المحددة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
          <DataTableShell
            totalItems={filteredOrders.length}
            currentPage={channelsSafePage}
            pageSize={TABLE_PAGE_SIZE}
            onPageChange={setChannelsPage}
          >
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                  <th className="p-2.5 whitespace-nowrap">رقم الفاتورة</th>
                  <th className="p-2.5 whitespace-nowrap">القناة</th>
                  <th className="p-2.5 whitespace-nowrap">العميل</th>
                  <th className="p-2.5 whitespace-nowrap">الدفع</th>
                  <th className="p-2.5 whitespace-nowrap">الإجمالي</th>
                  <th className="p-2.5 whitespace-nowrap">التكلفة</th>
                  <th className="p-2.5 whitespace-nowrap">صافي الربح</th>
                  <th className="p-2.5 whitespace-nowrap">التاريخ</th>
                  <th className="p-2.5 text-center whitespace-nowrap">طباعة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7DC] bg-white">
                {paginatedOrders.map((ord) => {
                  const isPos = ord.orderSource === 'pos' || ord.orderNumber?.startsWith('POS-');
                  const rawCost = ord.rawCostTotal || Math.round((ord.total || 0) * 0.68);
                  const netProfit = ord.netProfitEgp ?? (ord.total || 0) - rawCost;
                  return (
                    <tr key={ord.id} className="hover:bg-[#FAF6F0]/60 transition">
                      <td className="p-2.5 whitespace-nowrap font-mono font-bold text-[#231710]">{ord.orderNumber}</td>
                      <td className="p-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isPos ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {isPos ? 'كاشير' : 'أونلاين'}
                        </span>
                      </td>
                      <td className="p-2.5 whitespace-nowrap font-bold text-[#231710]">{ord.customerName}</td>
                      <td className="p-2.5 whitespace-nowrap text-[11px] text-[#6B5A4E]">
                        {PAYMENT_METHOD_LABELS[ord.paymentMethod] || ord.paymentMethod}
                      </td>
                      <td className="p-2.5 whitespace-nowrap font-black text-[#231710]">{(ord.total || 0).toLocaleString('en-US')} ج.م</td>
                      <td className="p-2.5 whitespace-nowrap font-bold text-amber-800">{rawCost.toLocaleString('en-US')} ج.م</td>
                      <td className={`p-2.5 whitespace-nowrap font-black ${netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {netProfit >= 0 ? '+' : ''}{netProfit.toLocaleString('en-US')} ج.م
                      </td>
                      <td className="p-2.5 whitespace-nowrap text-[11px] font-mono text-[#6B5A4E]">
                        {new Date(ord.createdAt).toLocaleString('en-US')}
                      </td>
                      <td className="p-2.5 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectInvoiceOrder(ord)}
                          className="px-2 py-1 bg-[#0F1E3A] hover:bg-[#172E54] text-white rounded text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#0F1E3A] text-white font-black">
                  <td className="p-2.5" colSpan={4}>الإجمالي ({filteredOrders.length} فاتورة)</td>
                  <td className="p-2.5">{Math.round(totals.total).toLocaleString('en-US')} ج.م</td>
                  <td className="p-2.5">{Math.round(totals.cogs).toLocaleString('en-US')} ج.م</td>
                  <td className="p-2.5 text-[#D4AF37]" colSpan={3}>
                    {totals.profit >= 0 ? '+' : ''}{Math.round(totals.profit).toLocaleString('en-US')} ج.م
                  </td>
                </tr>
              </tfoot>
            </table>
          </DataTableShell>
        </div>
      )}
    </div>
  );
}
