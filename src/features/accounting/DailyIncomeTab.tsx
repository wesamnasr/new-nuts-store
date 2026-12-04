'use client';

import React, { useMemo } from 'react';
import { Calendar } from 'lucide-react';
import type { DailyIncomeCardItem, PaymentBreakdown, TodaySnapshot } from './accounting.metrics';

interface DailyIncomeTabProps {
  todaySnapshot: TodaySnapshot;
  paymentBreakdown: PaymentBreakdown;
  dailyIncomeCards: DailyIncomeCardItem[];
  periodScopeLabel: string;
  showTables: boolean;
  showCards: boolean;
  fmtMoney: (val: number) => string;
}

export default function DailyIncomeTab({
  todaySnapshot,
  paymentBreakdown,
  dailyIncomeCards,
  periodScopeLabel,
  fmtMoney,
}: DailyIncomeTabProps) {
  const totals = useMemo(
    () =>
      dailyIncomeCards.reduce(
        (acc, d) => ({
          orders: acc.orders + d.ordersCount,
          pos: acc.pos + d.posRevenue,
          online: acc.online + d.onlineRevenue,
          revenue: acc.revenue + d.totalRevenue,
          cogs: acc.cogs + d.cogs,
          expenses: acc.expenses + d.expenses,
          net: acc.net + d.netProfit,
        }),
        { orders: 0, pos: 0, online: 0, revenue: 0, cogs: 0, expenses: 0, net: 0 }
      ),
    [dailyIncomeCards]
  );

  return (
    <div className="space-y-3 tabular-nums">
      {/* Single-Row Top Summary Bar */}
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs">
        <span className="text-[#6B5A4E]">
          مبيعات اليوم ({todaySnapshot.ordersCount}): <strong className="text-[#231710]">{fmtMoney(todaySnapshot.revenue)}</strong>
        </span>
        <span className="text-[#6B5A4E]">
          الدرج الآن ({todaySnapshot.hasOpenShift ? 'مفتوحة' : 'مغلقة'}): <strong className="text-emerald-700">{fmtMoney(todaySnapshot.drawerCash)}</strong>
        </span>
        <span className="text-[#6B5A4E]">
          المحافظ والتحويلات: <strong className="text-[#231710]">{fmtMoney(paymentBreakdown.instapay + paymentBreakdown.vodafone_cash)}</strong>
        </span>
        <span className="text-[#6B5A4E]">
          مصروفات اليوم: <strong className="text-rose-700">{fmtMoney(todaySnapshot.expenses)}</strong>
        </span>
        <span className="text-[#6B5A4E]">
          صافي اليوم: <strong className={todaySnapshot.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{fmtMoney(todaySnapshot.netProfit)}</strong>
        </span>
      </div>

      {dailyIncomeCards.length === 0 ? (
        <div className="rounded-2xl p-6 border border-dashed border-[#D6C2A6] bg-[#FAF6F0]/40 text-center">
          <Calendar className="w-6 h-6 text-[#0F1E3A] mx-auto mb-1 opacity-70" />
          <p className="text-xs font-bold text-[#231710]">لا توجد حركات مسجلة في ({periodScopeLabel})</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E8E0D5] bg-white">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-3 whitespace-nowrap">التاريخ</th>
                <th className="p-3 whitespace-nowrap">الفواتير</th>
                <th className="p-3 whitespace-nowrap">الكاشير</th>
                <th className="p-3 whitespace-nowrap">الأونلاين</th>
                <th className="p-3 whitespace-nowrap">الإيراد</th>
                <th className="p-3 whitespace-nowrap">التكلفة</th>
                <th className="p-3 whitespace-nowrap">المصروفات</th>
                <th className="p-3 whitespace-nowrap">صافي الربح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              {dailyIncomeCards.map((day) => (
                <tr key={day.dateKey} className="hover:bg-[#FAF6F0]/60 transition">
                  <td className="p-3 whitespace-nowrap">
                    <span className="font-bold text-[#231710]">{day.dateLabel}</span>
                    <span className="text-[10px] font-mono text-[#6B5A4E] mr-1.5">{day.dateKey}</span>
                  </td>
                  <td className="p-3 whitespace-nowrap font-bold text-[#231710]">{day.ordersCount}</td>
                  <td className="p-3 whitespace-nowrap font-bold text-[#9A6836]">
                    {day.posRevenue.toLocaleString('en-US')} ج.م ({day.posCount})
                  </td>
                  <td className="p-3 whitespace-nowrap font-bold text-[#231710]">
                    {day.onlineRevenue.toLocaleString('en-US')} ج.م ({day.onlineCount})
                  </td>
                  <td className="p-3 whitespace-nowrap font-black text-[#231710]">
                    {day.totalRevenue.toLocaleString('en-US')} ج.م
                  </td>
                  <td className="p-3 whitespace-nowrap font-bold text-[#9A6836]">
                    {day.cogs.toLocaleString('en-US')} ج.م
                  </td>
                  <td className="p-3 whitespace-nowrap font-bold text-rose-600">
                    -{day.expenses.toLocaleString('en-US')} ج.م
                  </td>
                  <td className={`p-3 whitespace-nowrap font-black ${day.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {day.netProfit >= 0 ? '+' : ''}{day.netProfit.toLocaleString('en-US')} ج.م
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#0F1E3A] text-white font-black">
                <td className="p-3">الإجمالي ({dailyIncomeCards.length} يوم)</td>
                <td className="p-3">{totals.orders}</td>
                <td className="p-3">{Math.round(totals.pos).toLocaleString('en-US')} ج.م</td>
                <td className="p-3">{Math.round(totals.online).toLocaleString('en-US')} ج.م</td>
                <td className="p-3">{Math.round(totals.revenue).toLocaleString('en-US')} ج.م</td>
                <td className="p-3">{Math.round(totals.cogs).toLocaleString('en-US')} ج.م</td>
                <td className="p-3">-{Math.round(totals.expenses).toLocaleString('en-US')} ج.م</td>
                <td className="p-3 text-[#D4AF37]">
                  {totals.net >= 0 ? '+' : ''}{Math.round(totals.net).toLocaleString('en-US')} ج.م
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
