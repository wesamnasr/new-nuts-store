'use client';

import React, { useState } from 'react';
import { Download } from 'lucide-react';
import type { DailyIncomeCardItem } from './accounting.metrics';

interface OwnerDailyIncomeTableProps {
  dailyIncomeCards: DailyIncomeCardItem[];
  currency: string;
  onExportCsv: () => void;
}

function fmtNum(val: number | undefined | null): string {
  const n = Math.round((Number(val) || 0) * 100) / 100;
  return n.toLocaleString('ar-EG', { maximumFractionDigits: 2 });
}

export default function OwnerDailyIncomeTable({
  dailyIncomeCards,
  currency,
  onExportCsv,
}: OwnerDailyIncomeTableProps) {
  const [daysPage, setDaysPage] = useState(1);
  const PAGE_SIZE = 14;
  const totalPages = Math.max(1, Math.ceil(dailyIncomeCards.length / PAGE_SIZE));
  const safePage = Math.min(daysPage, totalPages);
  const visibleDays = dailyIncomeCards.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] shadow-xs overflow-hidden">
      <div className="px-4 py-3 bg-[#FAF6F0] border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs sm:text-sm font-extrabold text-[#231710]">
          حركة الدخل وصافي الربح اليومي ({dailyIncomeCards.length} يوم)
        </h3>
        <div className="flex items-center gap-2 text-xs">
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setDaysPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E0D5] disabled:opacity-40 font-bold cursor-pointer"
              >
                السابق
              </button>
              <span className="font-bold text-[#6B5B4E]">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setDaysPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E0D5] disabled:opacity-40 font-bold cursor-pointer"
              >
                التالي
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onExportCsv}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>إكسل</span>
          </button>
        </div>
      </div>

      {visibleDays.length === 0 ? (
        <div className="p-8 text-center text-xs font-bold text-[#6B5B4E]">
          لا توجد حركات مبيعات أو مصروفات في الفترة المحددة
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3.5 py-2.5 font-extrabold">التاريخ</th>
                <th className="px-3 py-2.5 font-extrabold">الفواتير</th>
                <th className="px-3 py-2.5 font-extrabold">مبيعات الكاشير</th>
                <th className="px-3 py-2.5 font-extrabold">الأونلاين المسلّم</th>
                <th className="px-3 py-2.5 font-extrabold">إجمالي المبيعات</th>
                <th className="px-3 py-2.5 font-extrabold">تكلفة البضاعة</th>
                <th className="px-3 py-2.5 font-extrabold">المصروفات</th>
                <th className="px-3.5 py-2.5 font-extrabold">صافي ربح اليوم</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleDays.map((day) => (
                <tr key={day.dateKey} className="hover:bg-[#FAF6F0]/60">
                  <td className="px-3.5 py-2.5 font-extrabold text-[#231710]">{day.dateLabel}</td>
                  <td className="px-3 py-2.5 font-bold text-slate-700">{day.ordersCount}</td>
                  <td className="px-3 py-2.5 font-bold">{fmtNum(day.posRevenue)}</td>
                  <td className="px-3 py-2.5 font-bold">{fmtNum(day.onlineRevenue)}</td>
                  <td className="px-3 py-2.5 font-black text-[#231710]">
                    {fmtNum(day.totalRevenue)} {currency}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">{fmtNum(day.cogs)}</td>
                  <td className="px-3 py-2.5 text-rose-700 font-bold">
                    {day.expenses > 0 ? `-${fmtNum(day.expenses)}` : '0'}
                  </td>
                  <td
                    className={`px-3.5 py-2.5 font-black ${
                      day.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {fmtNum(day.netProfit)} {currency}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
