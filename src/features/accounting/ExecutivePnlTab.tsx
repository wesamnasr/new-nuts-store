'use client';

import React from 'react';
import { FinancialSummaryReport, roundCurrency } from '@/lib/financials';
import type { AccountantReportSubTab } from './accounting.constants';
import type {
  InventoryValuation,
  PaymentBreakdown,
  RiderCodCustodyAudit,
  TodaySnapshot,
} from './accounting.metrics';

interface ExecutivePnlTabProps {
  report: FinancialSummaryReport;
  periodScopeLabel: string;
  totalOrdersCount: number;
  hasPeriodSales: boolean;
  hasShiftAudits: boolean;
  filteredExpensesCount: number;
  paymentBreakdown: PaymentBreakdown;
  riderCodCustodyAudit: RiderCodCustodyAudit;
  todaySnapshot: TodaySnapshot;
  inventoryValuation: InventoryValuation;
  productsCount: number;
  fmtMoney: (val: number) => string;
  selectReportTab: (tabId: AccountantReportSubTab) => void;
}

export default function ExecutivePnlTab({
  report,
  periodScopeLabel,
  totalOrdersCount,
  hasPeriodSales,
  hasShiftAudits,
  filteredExpensesCount,
  paymentBreakdown,
  riderCodCustodyAudit,
  todaySnapshot,
  inventoryValuation,
  productsCount,
  fmtMoney,
  selectReportTab,
}: ExecutivePnlTabProps) {
  const netSupplyApproved =
    report.supplyFinancials.netApprovedTotal ??
    Math.max(
      0,
      (report.supplyFinancials.approvedTotal || 0) - (report.supplyFinancials.returnedTotal || 0)
    );

  return (
    <div className="space-y-3.5 tabular-nums">
      {/* Single-Row Top Summary Bar */}
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs">
        <span className="text-[#6B5A4E]">
          النطاق: <strong className="text-[#0F1E3A]">{periodScopeLabel} ({totalOrdersCount})</strong>
        </span>
        <span className="text-[#6B5A4E]">
          المبيعات: <strong className="text-[#231710]">{fmtMoney(report.totalRevenue)}</strong>
        </span>
        <span className="text-[#6B5A4E]">
          مجمل الربح: <strong className="text-emerald-700">{fmtMoney(report.grossProfit)}</strong>
        </span>
        <span className="text-[#6B5A4E]">
          المصروفات: <strong className="text-rose-700">{fmtMoney(report.operatingExpenses)}</strong>
        </span>
        <span className="text-[#6B5A4E]">
          صافي الربح:{' '}
          <strong className={report.netOperatingProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
            {fmtMoney(report.netOperatingProfit)}
          </strong>
        </span>
        <span className="text-[#6B5A4E]">
          رأس مال المخزون: <strong className="text-[#231710]">{fmtMoney(inventoryValuation.totalWholesaleValue)}</strong>
        </span>
      </div>

      {(report.missingCostItemsCount || 0) > 0 && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs text-rose-900 font-bold">
          تنبيه تكلفة: {report.missingCostItemsCount} بند بدون تكلفة شراء مسجلة (
          {(report.costAnomalyProducts || []).slice(0, 5).join('، ')})
        </div>
      )}

      {/* Primary Income Statement Table */}
      <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-3">قائمة الدخل — البند</th>
                <th className="p-3">التفصيل</th>
                <th className="p-3 whitespace-nowrap">القيمة</th>
                <th className="p-3 whitespace-nowrap">النسبة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              <tr className="hover:bg-[#FAF6F0]/40">
                <td className="p-3 font-black text-[#231710]">إجمالي إيرادات المبيعات</td>
                <td className="p-3 text-[#6B5A4E]">
                  كاشير: {fmtMoney(report.posMetrics.grossRevenue)} ({report.posMetrics.orderCount}) • أونلاين: {fmtMoney(report.onlineMetrics.grossRevenue)} ({report.onlineMetrics.orderCount})
                </td>
                <td className="p-3 font-black text-[#231710]">{fmtMoney(report.totalRevenue)}</td>
                <td className="p-3 text-[#6B5A4E]">{hasPeriodSales ? '100%' : '—'}</td>
              </tr>
              <tr className="hover:bg-[#FAF6F0]/40">
                <td className="p-3 font-bold text-[#6B5A4E]">(−) تكلفة البضاعة المباعة</td>
                <td className="p-3 text-[#6B5A4E]">خامات وتغليف</td>
                <td className="p-3 font-bold text-[#9A6836]">
                  {report.totalCogs > 0 ? `−${fmtMoney(report.totalCogs)}` : fmtMoney(0)}
                </td>
                <td className="p-3 text-[#6B5A4E]">
                  {hasPeriodSales ? `${roundCurrency((report.totalCogs / report.totalRevenue) * 100)}%` : '—'}
                </td>
              </tr>
              <tr className="bg-[#FAF6F0]/50">
                <td className="p-3 font-black text-[#231710]">(=) مجمل الربح التجاري</td>
                <td className="p-3 text-[#6B5A4E]">المبيعات − التكلفة</td>
                <td className="p-3 font-black text-emerald-700">{fmtMoney(report.grossProfit)}</td>
                <td className="p-3 font-bold text-emerald-700">
                  {hasPeriodSales ? `${report.grossMarginPercent}%` : '—'}
                </td>
              </tr>
              <tr className="hover:bg-[#FAF6F0]/40">
                <td className="p-3 font-bold text-[#6B5A4E]">(−) المصروفات التشغيلية وفروق الجرد</td>
                <td className="p-3 text-[#6B5A4E]">
                  الدرج ({filteredExpensesCount}): {fmtMoney(report.posExpensesTotal ?? 0)}
                  {(report.treasuryExpensesTotal || 0) > 0 && ` • الخزينة: ${fmtMoney(report.treasuryExpensesTotal || 0)}`}
                  {(report.inventoryAdjustmentsCount || 0) > 0 &&
                    ` • الجرد (${report.inventoryAdjustmentsCount}): ${(report.inventoryAdjustmentsNetImpact || 0) > 0 ? '+' : ''}${fmtMoney(report.inventoryAdjustmentsNetImpact || 0)}`}
                </td>
                <td className={`p-3 font-bold ${report.operatingExpenses >= 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {report.operatingExpenses > 0
                    ? `−${fmtMoney(report.operatingExpenses)}`
                    : report.operatingExpenses < 0
                      ? `+${fmtMoney(Math.abs(report.operatingExpenses))}`
                      : fmtMoney(0)}
                </td>
                <td className="p-3 text-[#6B5A4E]">
                  {hasPeriodSales ? `${roundCurrency((report.operatingExpenses / report.totalRevenue) * 100)}%` : '—'}
                </td>
              </tr>
              <tr className="hover:bg-[#FAF6F0]/40 text-[#6B5A4E]">
                <td className="p-3 font-bold">بنود خارج الإيراد (معلّق / فاشل / ضريبة)</td>
                <td className="p-3">
                  معلّق ({report.pendingOnlinePipeline?.count || 0}): {fmtMoney(report.pendingOnlinePipeline?.totalAmount || 0)} •
                  فاشل ({report.failedOnlineOrders?.count || 0}): {fmtMoney(report.failedOnlineOrders?.totalAmount || 0)} •
                  ضريبة: {fmtMoney(report.taxCollectedTotal || 0)}
                </td>
                <td className="p-3 font-bold text-[#6B5A4E]">—</td>
                <td className="p-3">—</td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="bg-[#0F1E3A] text-white font-black">
                <td className="p-3">(=) صافي الربح التشغيلي للفترة</td>
                <td className="p-3 text-white/80 font-medium">{periodScopeLabel}</td>
                <td className="p-3 text-sm">{fmtMoney(report.netOperatingProfit)}</td>
                <td className="p-3 text-[#D4AF37]">
                  {hasPeriodSales ? `${report.netMarginPercent}%` : '—'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Compact 2-Column Analytical Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden bg-white">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5">وسائل التحصيل</th>
                <th className="p-2.5">العدد</th>
                <th className="p-2.5 text-left">
                  <button
                    type="button"
                    onClick={() => selectReportTab('channels')}
                    className="text-[11px] font-bold text-[#0F1E3A] hover:underline cursor-pointer"
                  >
                    التفاصيل ←
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              <tr><td className="p-2.5 text-[#6B5A4E]">نقدي وعند الاستلام</td><td className="p-2.5">{paymentBreakdown.codCount}</td><td className="p-2.5 font-bold text-left">{fmtMoney(paymentBreakdown.cod)}</td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">فيزا ماكينة الفرع</td><td className="p-2.5">{paymentBreakdown.cardCount}</td><td className="p-2.5 font-bold text-left">{fmtMoney(paymentBreakdown.card)}</td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">إنستا باي</td><td className="p-2.5">{paymentBreakdown.instapayCount}</td><td className="p-2.5 font-bold text-left">{fmtMoney(paymentBreakdown.instapay)}</td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">فودافون كاش</td><td className="p-2.5">{paymentBreakdown.vodafoneCount}</td><td className="p-2.5 font-bold text-left">{fmtMoney(paymentBreakdown.vodafone_cash)}</td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">محفظة VIP</td><td className="p-2.5">{paymentBreakdown.vipCount}</td><td className="p-2.5 font-bold text-left">{fmtMoney(paymentBreakdown.vip_wallet)}</td></tr>
              {paymentBreakdown.credit > 0 && (
                <tr><td className="p-2.5 text-amber-800 font-bold">بيع آجل / ذمم</td><td className="p-2.5">{paymentBreakdown.creditCount}</td><td className="p-2.5 font-bold text-amber-800 text-left">{fmtMoney(paymentBreakdown.credit)}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden bg-white">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5">الموقف المالي والمخزون</th>
                <th className="p-2.5 text-left">
                  <button
                    type="button"
                    onClick={() => selectReportTab('margins')}
                    className="text-[11px] font-bold text-[#0F1E3A] hover:underline cursor-pointer"
                  >
                    المخزون ({productsCount}) ←
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              <tr><td className="p-2.5 text-[#6B5A4E]">مبيعات اليوم / نقدية الدرج الآن</td><td className="p-2.5 font-bold text-left">{fmtMoney(todaySnapshot.revenue)} / <span className="text-emerald-700">{fmtMoney(todaySnapshot.drawerCash)}</span></td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">مطابقة الورديات ({report.shiftAudits.length}) • عُهد المناديب ({riderCodCustodyAudit.unsettledOrdersCount})</td><td className="p-2.5 font-bold text-left">{hasShiftAudits ? fmtMoney(report.totalDrawerVariance) : '—'} • {fmtMoney(riderCodCustodyAudit.unsettledAmount)}</td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">المخزون بالتكلفة / بسعر البيع</td><td className="p-2.5 font-bold text-left">{fmtMoney(inventoryValuation.totalWholesaleValue)} / {fmtMoney(inventoryValuation.totalRetailValue)}</td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">الربح الكامن بالمخزون ({inventoryValuation.totalStockKg} كجم{inventoryValuation.totalUnitStockCount > 0 ? ` + ${inventoryValuation.totalUnitStockCount} قطعة` : ''})</td><td className="p-2.5 font-bold text-emerald-700 text-left">+{fmtMoney(inventoryValuation.expectedInventoryProfit)}</td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">التوريدات المعتمدة / ذمم الموردين</td><td className="p-2.5 font-bold text-left">{fmtMoney(netSupplyApproved)} / <span className="text-amber-800">{fmtMoney(report.supplierPayablesTotal)}</span></td></tr>
              <tr><td className="p-2.5 text-[#6B5A4E]">أرصدة محافظ VIP ({report.vipLiabilities.membersCount})</td><td className="p-2.5 font-bold text-left">{fmtMoney(report.vipLiabilities.totalPointsBalance)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
