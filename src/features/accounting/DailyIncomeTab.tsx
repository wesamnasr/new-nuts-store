'use client';

import React from 'react';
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
  showTables,
  showCards,
  fmtMoney,
}: DailyIncomeTabProps) {
  return (
    <div className="space-y-4">
      {/* Compact Horizontal Daily Liquidity Ribbon */}
      <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden bg-white">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[#E8E0D5] tabular-nums">
          <div className="p-3 space-y-0.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#6B5A4E]">
              <span>مبيعات اليوم</span>
              <span>{todaySnapshot.ordersCount} فاتورة</span>
            </div>
            <p className="text-base font-black text-[#231710]">{fmtMoney(todaySnapshot.revenue)}</p>
            <div className="text-[11px] text-[#8A735E]">
              كاشير: {todaySnapshot.posRevenue.toLocaleString('en-US')} • أونلاين:{' '}
              {todaySnapshot.onlineRevenue.toLocaleString('en-US')}
            </div>
          </div>

          <div className="p-3 space-y-0.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#6B5A4E]">
              <span>النقدية بالدرج الآن</span>
              <span className={todaySnapshot.hasOpenShift ? 'text-emerald-700' : ''}>
                {todaySnapshot.hasOpenShift ? 'مفتوحة' : 'مغلقة'}
              </span>
            </div>
            <p className="text-base font-black text-emerald-700">
              {fmtMoney(todaySnapshot.drawerCash)}
            </p>
            <div className="text-[11px] text-[#8A735E]">
              إجمالي الكاش: {fmtMoney(paymentBreakdown.cod)}
            </div>
          </div>

          <div className="p-3 space-y-0.5">
            <div className="text-[11px] font-bold text-[#6B5A4E]">المحافظ والتحويلات</div>
            <p className="text-base font-black text-[#231710]">
              {fmtMoney(paymentBreakdown.instapay + paymentBreakdown.vodafone_cash)}
            </p>
            <div className="text-[11px] text-[#8A735E]">
              إنستا باي: {paymentBreakdown.instapay.toLocaleString('en-US')} • فودافون:{' '}
              {paymentBreakdown.vodafone_cash.toLocaleString('en-US')}
            </div>
          </div>

          <div className="p-3 space-y-0.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#6B5A4E]">
              <span>صافي اليوم</span>
              <span className="text-rose-700">
                مصروفات: {todaySnapshot.expenses.toLocaleString('en-US')}
              </span>
            </div>
            <p className="text-base font-black text-[#231710]">
              {fmtMoney(todaySnapshot.netProfit)}
            </p>
            <div className="text-[11px] text-[#8A735E]">بعد الخامات والمصروفات</div>
          </div>
        </div>
      </div>

      {dailyIncomeCards.length === 0 ? (
        <div className="rounded-2xl p-8 border border-dashed border-[#D6C2A6] bg-[#FAF6F0]/40 text-center space-y-2.5">
          <Calendar className="w-7 h-7 text-[#9A6836] mx-auto opacity-80" />
          <h4 className="text-xs sm:text-sm font-black text-[#231710]">
            لا توجد حركات مبيعات مسجلة في ({periodScopeLabel})
          </h4>
          <p className="text-xs text-[#6B5A4E] max-w-md mx-auto">
            سيتم إنشاء صف محاسبي تلقائياً لكل يوم فور تسجيل أول فاتورة أو مصروف.
          </p>
        </div>
      ) : (
        <>
          {/* Day-by-Day Income Table View */}
          {showTables && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E8E0D5] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-bold text-[#231710]">
                  جدول تقارير الدخل اليومي التفصيلي ({dailyIncomeCards.length} يوم)
                </h3>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-[#E8E0D5]">
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                      <th className="p-3 whitespace-nowrap">التاريخ واليوم</th>
                      <th className="p-3 whitespace-nowrap">عدد الفواتير</th>
                      <th className="p-3 whitespace-nowrap">مبيعات الكاشير</th>
                      <th className="p-3 whitespace-nowrap">مبيعات الأونلاين</th>
                      <th className="p-3 whitespace-nowrap">إجمالي الإيراد</th>
                      <th className="p-3 whitespace-nowrap">تكلفة البضاعة</th>
                      <th className="p-3 whitespace-nowrap">المصروفات اليومية</th>
                      <th className="p-3 whitespace-nowrap">صافي الربح اليومي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E0D5] bg-white">
                    {dailyIncomeCards.map((day) => (
                      <tr key={day.dateKey} className="hover:bg-[#FAF6F0]/70 transition">
                        <td className="p-3 whitespace-nowrap">
                          <div className="font-bold text-[#231710]">{day.dateLabel}</div>
                          <div className="text-xs font-mono text-[#6B5A4E]">{day.dateKey}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap font-bold text-[#231710]">
                          {day.ordersCount} فاتورة
                        </td>
                        <td className="p-3 whitespace-nowrap font-bold text-[#9A6836]">
                          {day.posRevenue.toLocaleString('en-US')} ج.م ({day.posCount})
                        </td>
                        <td className="p-3 whitespace-nowrap font-bold text-[#231710]">
                          {day.onlineRevenue.toLocaleString('en-US')} ج.م ({day.onlineCount})
                        </td>
                        <td className="p-3 whitespace-nowrap font-bold text-[#231710]">
                          {day.totalRevenue.toLocaleString('en-US')} ج.م
                        </td>
                        <td className="p-3 whitespace-nowrap font-bold text-[#9A6836]">
                          {day.cogs.toLocaleString('en-US')} ج.م
                        </td>
                        <td className="p-3 whitespace-nowrap font-bold text-rose-600">
                          -{day.expenses.toLocaleString('en-US')} ج.م
                        </td>
                        <td
                          className={`p-3 whitespace-nowrap font-bold ${
                            day.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {day.netProfit >= 0 ? '+' : ''}
                          {day.netProfit.toLocaleString('en-US')} ج.م
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Day-by-Day Income Cards Grid */}
          {showCards && (
            <div className="space-y-3">
              <h3 className="text-sm sm:text-base font-bold text-[#231710]">
                بطاقات تقارير الدخل اليومي ({dailyIncomeCards.length} يوم)
              </h3>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
                {dailyIncomeCards.map((day) => (
                  <div
                    key={day.dateKey}
                    className="bg-white rounded-2xl p-5 border border-[#E8E0D5] space-y-3.5"
                  >
                    <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-3">
                      <div>
                        <span className="text-xs font-bold text-[#231710] block">
                          {day.dateLabel}
                        </span>
                        <span className="text-xs font-mono text-[#6B5A4E]">{day.dateKey}</span>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] text-xs font-bold">
                        {day.ordersCount} فاتورة
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5]">
                        <span className="text-xs text-[#6B5A4E] font-medium block">
                          إجمالي الدخل اليومي
                        </span>
                        <span className="text-sm font-bold text-[#231710]">
                          {day.totalRevenue.toLocaleString('en-US')} ج.م
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200">
                        <span className="text-xs text-emerald-700 font-medium block">
                          صافي الربح اليومي
                        </span>
                        <span className="text-sm font-bold text-emerald-800">
                          {day.netProfit.toLocaleString('en-US')} ج.م
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs font-medium text-[#6B5A4E]">
                      <div className="flex justify-between px-2.5 py-1.5 rounded-xl bg-[#FAF6F0]">
                        <span>مبيعات الكاشير ({day.posCount}):</span>
                        <span className="font-bold text-[#231710]">
                          {day.posRevenue.toLocaleString('en-US')} ج.م
                        </span>
                      </div>
                      <div className="flex justify-between px-2.5 py-1.5 rounded-xl bg-[#FAF6F0]">
                        <span>مبيعات الأونلاين ({day.onlineCount}):</span>
                        <span className="font-bold text-[#231710]">
                          {day.onlineRevenue.toLocaleString('en-US')} ج.م
                        </span>
                      </div>
                      <div className="flex justify-between px-2.5 py-1.5 rounded-xl bg-[#FAF6F0]">
                        <span>تكلفة الخامات:</span>
                        <span className="font-bold text-[#9A6836]">
                          {day.cogs.toLocaleString('en-US')} ج.م
                        </span>
                      </div>
                      <div className="flex justify-between px-2.5 py-1.5 rounded-xl bg-rose-50/50">
                        <span>المصروفات اليومية:</span>
                        <span className="font-bold text-rose-700">
                          -{day.expenses.toLocaleString('en-US')} ج.م
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs font-medium text-[#6B5A4E] pt-2 border-t border-[#E8E0D5]">
                      <span>كاش: {day.cashRevenue.toLocaleString('en-US')} ج.م</span>
                      <span>إلكتروني: {day.digitalRevenue.toLocaleString('en-US')} ج.م</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
