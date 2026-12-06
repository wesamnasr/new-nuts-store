'use client';

import React, { useState } from 'react';
import { Banknote, Clock, Printer } from 'lucide-react';
import type { PosExpense, PosShift } from '@/types/store';
import {
  EXPENSE_CATEGORY_LABELS,
  formatCleanStaffName,
  formatMoneyEgp,
} from './shift-drawer.helpers';

interface PosShiftsArchiveTableProps {
  posShifts: PosShift[];
  posExpenses: PosExpense[];
  isBlindCloseActive: boolean;
  onPrintShiftZReport: (shift: PosShift) => void;
}

export default function PosShiftsArchiveTable({
  posShifts,
  posExpenses,
  isBlindCloseActive,
  onPrintShiftZReport,
}: PosShiftsArchiveTableProps) {
  const [subView, setSubView] = useState<'shifts' | 'expenses'>('shifts');

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-[#FAF6F0] border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {subView === 'shifts' ? (
            <Clock className="w-4 h-4 text-[#C88A4B]" />
          ) : (
            <Banknote className="w-4 h-4 text-[#C88A4B]" />
          )}
          <h3 className="font-cairo font-extrabold text-xs sm:text-sm text-[#231710]">
            {subView === 'shifts'
              ? `سجل الورديات وتقارير الإقفال (${posShifts.length})`
              : `الأرشيف الكامل للمصروفات النثرية (${posExpenses.length})`}
          </h3>
        </div>

        <div className="inline-flex items-center rounded-xl bg-white border border-[#E8E0D5] p-0.5 text-xs font-cairo font-bold">
          <button
            type="button"
            onClick={() => setSubView('shifts')}
            className={`px-3 py-1 rounded-lg cursor-pointer transition ${
              subView === 'shifts' ? 'bg-[#231710] text-white' : 'text-[#6B5B4E]'
            }`}
          >
            سجل الورديات ({posShifts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('expenses')}
            className={`px-3 py-1 rounded-lg cursor-pointer transition ${
              subView === 'expenses' ? 'bg-[#231710] text-white' : 'text-[#6B5B4E]'
            }`}
          >
            كل المصروفات ({posExpenses.length})
          </button>
        </div>
      </div>

      {subView === 'shifts' ? (
        posShifts.length === 0 ? (
          <div className="p-10 text-center text-xs font-bold text-[#6B5B4E]">
            لا توجد ورديات مسجلة حتى الآن.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px]">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF6F0]/60 text-[#6B5B4E] font-cairo font-bold border-b border-[#E8E0D5]">
                  <th className="py-3 px-3.5">الوردية</th>
                  <th className="py-3 px-3">الكاشير / الفترة</th>
                  <th className="py-3 px-3">التوقيت</th>
                  <th className="py-3 px-3">الفواتير</th>
                  <th className="py-3 px-3">إجمالي المبيعات</th>
                  <th className="py-3 px-3">المتوقع بالدرج</th>
                  <th className="py-3 px-3">الفعلي والفرق</th>
                  <th className="py-3 px-3.5 text-center">التقرير</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D5] tabular-nums">
                {posShifts.map((sh) => {
                  const hideBlind = isBlindCloseActive && sh.status === 'open';
                  const diff = sh.cashDifference || 0;
                  return (
                    <tr key={sh.id} className="hover:bg-[#FAF6F0]/60 transition">
                      <td className="py-2.5 px-3.5 font-cairo font-bold">
                        <span dir="ltr" className="block text-[#231710] font-extrabold">
                          {sh.shiftNumber}
                        </span>
                        <span
                          className={`inline-block mt-0.5 text-[10px] px-2 py-0.5 rounded-full font-bold ${
                            sh.status === 'open'
                              ? 'bg-emerald-50 text-[#166534] border border-emerald-200'
                              : 'bg-[#FAF6F0] text-[#6B5B4E] border border-[#E8E0D5]'
                          }`}
                        >
                          {sh.status === 'open' ? 'مفتوحة الآن' : 'مغلقة'}
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#231710]">
                          {formatCleanStaffName(sh.cashierName)}
                        </div>
                        <div className="text-[11px] text-[#6B5B4E]">{sh.shiftPeriod}</div>
                      </td>

                      <td className="py-2.5 px-3 text-[11px] text-[#6B5B4E]">
                        <div>
                          فتح:{' '}
                          {new Date(sh.openedAt).toLocaleString('ar-EG', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </div>
                        {sh.closedAt && (
                          <div>
                            إغلاق:{' '}
                            {new Date(sh.closedAt).toLocaleTimeString('ar-EG', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 font-extrabold text-[#231710]">{sh.ordersCount}</td>

                      <td className="py-2.5 px-3 font-cairo font-extrabold text-[#231710]">
                        {hideBlind ? 'مخفي (جرد أعمى)' : `${formatMoneyEgp(sh.totalRevenue)} ج.م`}
                      </td>

                      <td className="py-2.5 px-3 font-extrabold text-[#231710]">
                        {hideBlind
                          ? 'مخفي'
                          : `${formatMoneyEgp(sh.expectedCashInDrawer)} ج.م`}
                      </td>

                      <td className="py-2.5 px-3">
                        {sh.status === 'closed' && sh.actualClosingCash !== undefined ? (
                          <div>
                            <span className="font-extrabold text-[#231710] block">
                              {formatMoneyEgp(sh.actualClosingCash)} ج.م
                            </span>
                            <span
                              className={`text-[11px] font-bold ${
                                diff === 0
                                  ? 'text-[#166534]'
                                  : diff > 0
                                    ? 'text-amber-800'
                                    : 'text-[#B91C1C]'
                              }`}
                            >
                              {diff === 0
                                ? 'مطابق'
                                : diff > 0
                                  ? `زيادة +${formatMoneyEgp(diff)} ج`
                                  : `عجز ${formatMoneyEgp(diff)} ج`}
                            </span>
                            {sh.cupsActualRemaining !== undefined && (
                              <span className="block text-[10px] text-[#6B5B4E]">
                                أكواب: {sh.cupsActualRemaining} (فرق {sh.cupsDifference || 0})
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#6B5B4E] font-bold">قيد العمل</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3.5 text-center">
                        {hideBlind ? (
                          <span className="text-[11px] text-[#6B5B4E]">بعد التقفيل</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onPrintShiftZReport(sh)}
                            className="min-h-[34px] bg-[#231710] hover:bg-[#3A271C] text-white px-3 py-1.5 rounded-xl text-[11px] font-cairo font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                          >
                            <Printer className="w-3.5 h-3.5 text-[#D4AF37]" />
                            <span>تقرير الإقفال</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : posExpenses.length === 0 ? (
        <div className="p-10 text-center text-xs font-bold text-[#6B5B4E]">
          لا توجد مصروفات نثرية مسجلة حتى الآن.
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[460px]">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF6F0]/60 text-[#6B5B4E] font-cairo font-bold border-b border-[#E8E0D5]">
                <th className="py-3 px-3.5">البيان</th>
                <th className="py-3 px-3">التصنيف</th>
                <th className="py-3 px-3">التاريخ والوقت</th>
                <th className="py-3 px-3.5 text-left">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5] tabular-nums">
              {posExpenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-[#FAF6F0]/60 transition">
                  <td className="py-2.5 px-3.5 font-bold text-[#231710]">{exp.title}</td>
                  <td className="py-2.5 px-3 text-[11px] text-[#6B5B4E]">
                    {EXPENSE_CATEGORY_LABELS[exp.category] || exp.category}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] text-[#6B5B4E]">
                    {new Date(exp.createdAt).toLocaleString('ar-EG', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="py-2.5 px-3.5 text-left font-cairo font-extrabold text-[#B91C1C]">
                    -{formatMoneyEgp(exp.amount)} ج.م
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
