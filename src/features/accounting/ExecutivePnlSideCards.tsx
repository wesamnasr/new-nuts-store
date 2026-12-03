'use client';

import React from 'react';
import { Clock, Crown, Layers } from 'lucide-react';
import { FinancialSummaryReport, roundCurrency } from '@/lib/financials';
import type { AccountantReportSubTab } from './accounting.constants';
import type { InventoryValuation, TodaySnapshot } from './accounting.metrics';

interface ExecutivePnlSideCardsProps {
  todaySnapshot: TodaySnapshot;
  inventoryValuation: InventoryValuation;
  productsCount: number;
  report: FinancialSummaryReport;
  fmtMoney: (val: number) => string;
  selectReportTab: (tabId: AccountantReportSubTab) => void;
}

export default function ExecutivePnlSideCards({
  todaySnapshot,
  inventoryValuation,
  productsCount,
  report,
  fmtMoney,
  selectReportTab,
}: ExecutivePnlSideCardsProps) {
  return (
    <div className="xl:col-span-5 space-y-4 tabular-nums">
      {/* Block 1: Live Today Liquidity */}
      <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center justify-between gap-2">
          <span className="text-xs font-black text-[#231710] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#9A6836]" />
            <span>موقف اليوم الحالي</span>
          </span>
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
              todaySnapshot.hasOpenShift
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-white text-[#6B5A4E] border-[#E8E0D5]'
            }`}
          >
            {todaySnapshot.hasOpenShift ? 'وردية مفتوحة' : 'الوردية مغلقة'}
          </span>
        </div>
        <div className="grid grid-cols-2 divide-y divide-x divide-x-reverse divide-[#EFE7DC]">
          <div className="p-3 space-y-0.5">
            <span className="text-[11px] font-bold text-[#6B5A4E] block">
              مبيعات اليوم ({todaySnapshot.ordersCount})
            </span>
            <span className="text-base font-black text-[#231710]">
              {fmtMoney(todaySnapshot.revenue)}
            </span>
          </div>
          <div className="p-3 space-y-0.5">
            <span className="text-[11px] font-bold text-[#6B5A4E] block">نقدية الدرج الآن</span>
            <span className="text-base font-black text-emerald-700">
              {fmtMoney(todaySnapshot.drawerCash)}
            </span>
          </div>
          <div className="p-3 space-y-0.5">
            <span className="text-[11px] font-bold text-[#6B5A4E] block">مصروفات اليوم</span>
            <span className="text-sm font-black text-rose-700">
              {fmtMoney(todaySnapshot.expenses)}
            </span>
          </div>
          <div className="p-3 space-y-0.5">
            <span className="text-[11px] font-bold text-[#6B5A4E] block">صافي دخل اليوم</span>
            <span className="text-sm font-black text-[#231710]">
              {fmtMoney(todaySnapshot.netProfit)}
            </span>
          </div>
        </div>
      </div>

      {/* Block 2: Live Inventory Capital Valuation (Always Real Data!) */}
      <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center justify-between gap-2">
          <span className="text-xs font-black text-[#231710] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#9A6836]" />
            <span>أصول المخزون ورأس المال</span>
          </span>
          <button
            type="button"
            onClick={() => selectReportTab('margins')}
            className="text-[11px] font-bold text-[#9A6836] hover:underline cursor-pointer"
          >
            عرض {productsCount} صنف ←
          </button>
        </div>
        <div className="p-3.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-2.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5]">
              <span className="block text-[11px] font-bold text-[#6B5A4E]">القيمة بالتكلفة</span>
              <span className="text-sm font-black text-[#231710]">
                {fmtMoney(inventoryValuation.totalWholesaleValue)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5]">
              <span className="block text-[11px] font-bold text-[#6B5A4E]">القيمة بسعر البيع</span>
              <span className="text-sm font-black text-[#9A6836]">
                {fmtMoney(inventoryValuation.totalRetailValue)}
              </span>
            </div>
          </div>

          <div className="px-3 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
            <div>
              <span className="block text-[11px] font-bold text-emerald-800">
                الربح الكامن في المخزون
              </span>
              <span className="text-sm font-black text-emerald-800">
                +{fmtMoney(inventoryValuation.expectedInventoryProfit)}
              </span>
            </div>
            <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-white text-emerald-700 border border-emerald-200">
              {inventoryValuation.totalRetailValue > 0
                ? `${roundCurrency(
                    (inventoryValuation.expectedInventoryProfit /
                      inventoryValuation.totalRetailValue) *
                      100
                  )}%`
                : '0%'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs pt-1 border-t border-[#EFE7DC]">
            <span className="text-[#6B5A4E]">
              إجمالي الرصيد:{' '}
              <strong className="text-[#231710]">
                {inventoryValuation.totalStockKg.toLocaleString('en-US')} كجم/وحدة
              </strong>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                نواقص: {inventoryValuation.lowStockCount}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                نافد: {inventoryValuation.outOfStockCount}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Block 3: Supply & VIP Obligations */}
      <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center justify-between gap-2">
          <span className="text-xs font-black text-[#231710] flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5 text-[#9A6836]" />
            <span>التوريدات والالتزامات</span>
          </span>
          <button
            type="button"
            onClick={() => selectReportTab('treasury_ledgers')}
            className="text-[11px] font-bold text-[#9A6836] hover:underline cursor-pointer"
          >
            الخزينة والذمم ←
          </button>
        </div>
        <div className="divide-y divide-[#EFE7DC] text-xs">
          <div className="px-3.5 py-2 flex items-center justify-between">
            <span className="text-[#6B5A4E]">فواتير توريد معتمدة</span>
            <span className="font-bold text-[#231710]">
              {fmtMoney(report.supplyFinancials.approvedTotal)}
            </span>
          </div>
          <div className="px-3.5 py-2 flex items-center justify-between">
            <span className="text-[#6B5A4E]">فواتير توريد معلقة</span>
            <span className="font-bold text-[#9A6836]">
              {fmtMoney(report.supplyFinancials.pendingTotal)}
            </span>
          </div>
          <div className="px-3.5 py-2 flex items-center justify-between">
            <span className="text-[#6B5A4E]">
              أرصدة محافظ VIP ({report.vipLiabilities.membersCount} عضو)
            </span>
            <span className="font-bold text-[#231710]">
              {fmtMoney(report.vipLiabilities.totalPointsBalance)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
