'use client';

import React from 'react';
import { Archive, ArrowUpRight, CreditCard, DollarSign, Percent, Receipt } from 'lucide-react';
import { FinancialSummaryReport, roundCurrency } from '@/lib/financials';
import type { AccountantReportSubTab } from './accounting.constants';
import type {
  InventoryValuation,
  PaymentBreakdown,
  RiderCodCustodyAudit,
  TodaySnapshot,
} from './accounting.metrics';
import ExecutivePnlSideCards from './ExecutivePnlSideCards';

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
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* RIGHT 7 COLS: FORMAL INCOME STATEMENT (P&L) + CONTROLS */}
      <div className="xl:col-span-7 space-y-4">
        {/* Formal P&L Accounting Sheet */}
        <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden bg-white">
          <div className="px-4 py-3 bg-[#FAF6F0] border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-[#9A6836]" />
              <h3 className="text-xs sm:text-sm font-black text-[#231710]">
                قائمة الدخل المختصرة (الإيرادات والأرباح)
              </h3>
            </div>
            <span className="text-[11px] font-bold text-[#6B5A4E] tabular-nums">
              النطاق: {periodScopeLabel} • {totalOrdersCount.toLocaleString('en-US')} فاتورة
            </span>
          </div>

          <div className="divide-y divide-[#EFE7DC] text-xs tabular-nums">
            {/* Row 1: Gross Revenue */}
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-black text-[#231710]">إجمالي إيرادات المبيعات</div>
                <div className="text-[11px] text-[#6B5A4E] flex flex-wrap items-center gap-3">
                  <span>
                    كاشير الفرع: {fmtMoney(report.posMetrics.grossRevenue)} (
                    {report.posMetrics.orderCount})
                  </span>
                  <span>•</span>
                  <span>
                    المتجر الأونلاين: {fmtMoney(report.onlineMetrics.grossRevenue)} (
                    {report.onlineMetrics.orderCount})
                  </span>
                </div>
              </div>
              <div className="text-left shrink-0">
                <div className="text-sm font-black text-[#231710]">
                  {fmtMoney(report.totalRevenue)}
                </div>
                <div className="text-[11px] text-[#8A735E]">{hasPeriodSales ? '100%' : '—'}</div>
              </div>
            </div>

            {/* Row 2: COGS */}
            <div className="px-4 py-3 flex items-center justify-between gap-3 bg-[#FDFBF8]">
              <div className="space-y-0.5">
                <div className="font-bold text-[#6B5A4E] flex items-center gap-1.5">
                  <Archive className="w-3.5 h-3.5 text-[#9A6836]" />
                  <span>(−) تكلفة البضاعة المباعة (خامات وتغليف)</span>
                </div>
                <div className="text-[11px] text-[#8A735E]">
                  محسوبة على أساس تكلفة الشراء والتغليف للأصناف المباعة
                </div>
              </div>
              <div className="text-left shrink-0">
                <div className="text-sm font-bold text-[#9A6836]">
                  {report.totalCogs > 0 ? `−${fmtMoney(report.totalCogs)}` : fmtMoney(0)}
                </div>
                <div className="text-[11px] text-[#8A735E]">
                  {hasPeriodSales
                    ? `${roundCurrency((report.totalCogs / report.totalRevenue) * 100)}%`
                    : '—'}
                </div>
              </div>
            </div>

            {/* Row 3: Gross Profit Subtotal */}
            <div className="px-4 py-3 flex items-center justify-between gap-3 bg-[#FAF6F0]/55">
              <div className="font-black text-[#231710]">(=) مجمل الربح التجاري</div>
              <div className="text-left shrink-0">
                <div className="text-sm font-black text-emerald-700">
                  {fmtMoney(report.grossProfit)}
                </div>
                <div className="text-[11px] font-bold text-emerald-700">
                  {hasPeriodSales ? `هامش ${report.grossMarginPercent}%` : '—'}
                </div>
              </div>
            </div>

            {/* Row 4: Operating Expenses */}
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-bold text-[#6B5A4E]">(−) المصروفات التشغيلية والنثرية</div>
                <div className="text-[11px] text-[#8A735E]">
                  عدد بنود المصروفات المسجلة: {filteredExpensesCount} حركة
                </div>
              </div>
              <div className="text-left shrink-0">
                <div className="text-sm font-bold text-rose-700">
                  {report.operatingExpenses > 0
                    ? `−${fmtMoney(report.operatingExpenses)}`
                    : fmtMoney(0)}
                </div>
                <div className="text-[11px] text-[#8A735E]">
                  {hasPeriodSales
                    ? `${roundCurrency((report.operatingExpenses / report.totalRevenue) * 100)}%`
                    : '—'}
                </div>
              </div>
            </div>

            {/* Row 5: NET OPERATING PROFIT HIGHLIGHT BAR */}
            <div className="px-4 py-3.5 bg-[#231710] text-white flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs sm:text-sm font-black flex items-center gap-1.5">
                  <ArrowUpRight className="w-4 h-4 text-[#D4AF37]" />
                  <span>(=) صافي الربح التشغيلي للفترة</span>
                </div>
                <div className="text-[11px] text-white/70">
                  {!hasPeriodSales
                    ? 'لا توجد مبيعات محققة مسجلة في هذه الفترة لحساب هامش الربح'
                    : report.netMarginPercent >= 15
                      ? 'هامش ربح صحي ومطابق لمعايير المحمصة (≥ 15%) — محسوب على الإيراد المحقق بدون ضريبة مخرجات'
                      : 'هامش الربح أقل من المستهدف المرجعي (15%) — راجع التكاليف والمصروفات'}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-left">
                  <div className="text-lg font-black text-white">
                    {fmtMoney(report.netOperatingProfit)}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border ${
                    !hasPeriodSales
                      ? 'bg-white/10 text-white/85 border-white/20'
                      : report.netMarginPercent >= 15
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                        : 'bg-amber-500/20 text-amber-200 border-amber-400/30'
                  }`}
                >
                  <Percent className="w-3 h-3" />
                  <span>
                    {hasPeriodSales ? `${report.netMarginPercent}%` : 'بانتظار أول مبيعة'}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Certified Accounting Transparency Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 tabular-nums">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
            <div className="text-[11px] font-bold text-amber-900">
              طلبات أونلاين قيد التوصيل (معلّقة)
            </div>
            <div className="text-base font-black text-amber-950 mt-0.5">
              {fmtMoney(report.pendingOnlinePipeline?.totalAmount || 0)}
            </div>
            <div className="text-[11px] text-amber-800/80">
              {report.pendingOnlinePipeline?.count || 0} طلب — تدخل في الأرباح فور تأكيد التسليم فقط
            </div>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3">
            <div className="text-[11px] font-bold text-rose-900">طلبات فشل تسليمها (مستبعدة)</div>
            <div className="text-base font-black text-rose-950 mt-0.5">
              {fmtMoney(report.failedOnlineOrders?.totalAmount || 0)}
            </div>
            <div className="text-[11px] text-rose-800/80">
              {report.failedOnlineOrders?.count || 0} طلب — مستبعدة بالكامل من الإيراد والربح
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="text-[11px] font-bold text-slate-700">
              ضريبة القيمة المضافة (التزام منفصل)
            </div>
            <div className="text-base font-black text-slate-900 mt-0.5">
              {fmtMoney(report.taxCollectedTotal || 0)}
            </div>
            <div className="text-[11px] text-slate-600">
              مستبعدة من الإيراد والربح • التوقيت المعتمد: القاهرة
            </div>
          </div>
        </div>

        {(report.missingCostItemsCount || 0) > 0 && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-950 font-bold">
            تنبيه دقة محاسبية: يوجد {report.missingCostItemsCount} بند مبيعات بدون تكلفة شراء مسجلة (
            {(report.costAnomalyProducts || []).slice(0, 5).join('، ')}) — يرجى إدخال التكلفة الفعلية
            لضمان دقة صافي الربح ١٠٠٪.
          </div>
        )}

        {/* Secondary Audit Grid: Payment Mix + Shifts & Rider Custody */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
          <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#FAF6F0]/75 border-b border-[#E8E0D5] flex items-center justify-between">
              <span className="text-xs font-black text-[#231710] flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#9A6836]" />
                <span>تحليل وسائل التحصيل</span>
              </span>
              <button
                type="button"
                onClick={() => selectReportTab('channels')}
                className="text-[11px] font-bold text-[#9A6836] hover:underline cursor-pointer"
              >
                التفاصيل ←
              </button>
            </div>
            <div className="divide-y divide-[#EFE7DC] text-xs">
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[#6B5A4E]">نقدي وعند الاستلام ({paymentBreakdown.codCount})</span>
                <span className="font-bold text-[#231710]">{fmtMoney(paymentBreakdown.cod)}</span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[#6B5A4E]">فيزا ماكينة الفرع ({paymentBreakdown.cardCount})</span>
                <span className="font-bold text-[#231710]">{fmtMoney(paymentBreakdown.card)}</span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[#6B5A4E]">إنستا باي ({paymentBreakdown.instapayCount})</span>
                <span className="font-bold text-[#231710]">
                  {fmtMoney(paymentBreakdown.instapay)}
                </span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[#6B5A4E]">
                  فودافون كاش ({paymentBreakdown.vodafoneCount})
                </span>
                <span className="font-bold text-[#231710]">
                  {fmtMoney(paymentBreakdown.vodafone_cash)}
                </span>
              </div>
              {paymentBreakdown.credit > 0 && (
                <div className="px-3.5 py-2 flex items-center justify-between">
                  <span className="text-[#9A6836] font-bold">
                    بيع آجل / ذمم ({paymentBreakdown.creditCount})
                  </span>
                  <span className="font-bold text-[#9A6836]">
                    {fmtMoney(paymentBreakdown.credit)}
                  </span>
                </div>
              )}
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[#6B5A4E]">محفظة VIP ({paymentBreakdown.vipCount})</span>
                <span className="font-bold text-[#231710]">
                  {fmtMoney(paymentBreakdown.vip_wallet)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#FAF6F0]/75 border-b border-[#E8E0D5] flex items-center justify-between">
              <span className="text-xs font-black text-[#231710] flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-[#9A6836]" />
                <span>رقابة الورديات وعُهد المناديب</span>
              </span>
              <button
                type="button"
                onClick={() => selectReportTab('shifts')}
                className="text-[11px] font-bold text-[#9A6836] hover:underline cursor-pointer"
              >
                الورديات ←
              </button>
            </div>
            <div className="divide-y divide-[#EFE7DC] text-xs">
              <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="text-[#6B5A4E]">
                  مطابقة الدروج ({report.shiftAudits.length} وردية)
                </span>
                {!hasShiftAudits ? (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#FAF6F0] text-[#6B5A4E] border border-[#E8E0D5]">
                    لا توجد ورديات بعد
                  </span>
                ) : (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                      report.totalDrawerVariance === 0
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : report.totalDrawerVariance < 0
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {report.totalDrawerVariance === 0
                      ? 'مطابق تماماً'
                      : `${report.totalDrawerVariance > 0 ? '+' : ''}${fmtMoney(report.totalDrawerVariance)}`}
                  </span>
                )}
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[#6B5A4E]">
                  عُهد طرف المناديب ({riderCodCustodyAudit.unsettledOrdersCount} طلب)
                </span>
                <span className="font-bold text-amber-800">
                  {fmtMoney(riderCodCustodyAudit.unsettledAmount)}
                </span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[#6B5A4E]">
                  مورَّد للدرج من المناديب ({riderCodCustodyAudit.settledOrdersCount} طلب)
                </span>
                <span className="font-bold text-emerald-700">
                  {fmtMoney(riderCodCustodyAudit.settledAmount)}
                </span>
              </div>
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[#6B5A4E]">إجمالي المسجل بالورديات</span>
                <span className="font-bold text-[#231710]">
                  {fmtMoney(riderCodCustodyAudit.drawerSettledShiftsTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* LEFT 5 COLS: LIVE TODAY SNAPSHOT + INVENTORY CAPITAL + OBLIGATIONS */}
      <ExecutivePnlSideCards
        todaySnapshot={todaySnapshot}
        inventoryValuation={inventoryValuation}
        productsCount={productsCount}
        report={report}
        fmtMoney={fmtMoney}
        selectReportTab={selectReportTab}
      />
    </div>
  );
}
