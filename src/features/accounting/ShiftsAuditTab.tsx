'use client';

import React from 'react';
import { Clock, Download, Printer } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { PosShift } from '@/types/store';
import {
  DateRangePreset,
  FinancialSummaryReport,
  generateShiftsAuditCsv,
} from '@/lib/financials';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { downloadBlobCsv, TABLE_PAGE_SIZE } from './accounting.constants';

interface ShiftsAuditTabProps {
  report: FinancialSummaryReport;
  posShifts: PosShift[];
  filteredShifts: PosShift[];
  paginatedShiftAudits: FinancialSummaryReport['shiftAudits'];
  shiftsSafePage: number;
  setShiftsPage: (page: number) => void;
  datePreset: DateRangePreset;
  showTables: boolean;
  showCards: boolean;
  onSelectShiftForZReport: (shift: PosShift) => void;
}

export default function ShiftsAuditTab({
  report,
  posShifts,
  filteredShifts,
  paginatedShiftAudits,
  shiftsSafePage,
  setShiftsPage,
  datePreset,
  showTables,
  showCards,
  onSelectShiftForZReport,
}: ShiftsAuditTabProps) {
  return (
    <div className="space-y-4">
      {report.shiftAudits.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 text-center border border-brand-200 text-brand-500 font-bold text-xs">
          لا توجد ورديات كاشير مسجلة في هذه الفترة
        </div>
      ) : (
        <>
          {/* Full 12-Column Shifts Audit Table */}
          {showTables && (
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-brand-200 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-black text-sm sm:text-base text-brand-950">
                    جدول سجل ورديات الكاشير وجرد النقدية بالدرج ({report.shiftAudits.length} وردية)
                  </h3>
                  <p className="text-xs text-brand-500">
                    مقارنة النقدية الفعلية المحصية مع الرصيد المتوقع برمجياً وطباعة تقارير Z-Report
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadBlobCsv(
                      generateShiftsAuditCsv(report.shiftAudits as unknown as PosShift[]),
                      `hafsa-shifts-audit-${datePreset}`
                    )
                  }
                  className="py-1.5 px-3 bg-brand-50 hover:bg-brand-100 text-brand-900 font-black text-xs rounded-xl flex items-center gap-1.5 border border-brand-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تصدير الورديات CSV</span>
                </button>
              </div>

              <DataTableShell
                totalItems={report.shiftAudits.length}
                currentPage={shiftsSafePage}
                pageSize={TABLE_PAGE_SIZE}
                onPageChange={setShiftsPage}
              >
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                      <th className="p-3 whitespace-nowrap">رقم الوردية</th>
                      <th className="p-3 whitespace-nowrap">الكاشير</th>
                      <th className="p-3 whitespace-nowrap">الحالة</th>
                      <th className="p-3 whitespace-nowrap">رصيد الافتتاح</th>
                      <th className="p-3 whitespace-nowrap">المبيعات النقدية</th>
                      <th className="p-3 whitespace-nowrap">إلكتروني</th>
                      <th className="p-3 whitespace-nowrap">المصروفات</th>
                      <th className="p-3 whitespace-nowrap">المتوقع بالدرج</th>
                      <th className="p-3 whitespace-nowrap">الفعلي المحصي</th>
                      <th className="p-3 whitespace-nowrap">الفارق (عجز/فائض)</th>
                      <th className="p-3 whitespace-nowrap">صافي الربح</th>
                      <th className="p-3 text-center whitespace-nowrap">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-100 bg-white">
                    {paginatedShiftAudits.map((shift) => {
                      const origShift =
                        posShifts.find((s) => s.id === shift.shiftId) ||
                        (shift as unknown as PosShift);
                      return (
                        <tr key={shift.shiftId} className="hover:bg-brand-50/70 transition">
                          <td className="p-3 font-mono font-black text-brand-950">
                            {shift.shiftNumber}
                          </td>
                          <td className="p-3 font-bold text-brand-800">{shift.cashierName}</td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                shift.status === 'open'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-brand-100 text-brand-800'
                              }`}
                            >
                              {shift.status === 'open' ? 'مفتوحة' : 'مغلقة'}
                            </span>
                          </td>
                          <td className="p-3 font-bold text-brand-800">
                            {shift.openingCash.toLocaleString('en-US')} ج.م
                          </td>
                          <td className="p-3 font-black text-brand-950">
                            {shift.cashSalesTotal.toLocaleString('en-US')} ج.م
                          </td>
                          <td className="p-3 font-bold text-indigo-700">
                            {shift.electronicSalesTotal.toLocaleString('en-US')} ج.م
                          </td>
                          <td className="p-3 font-bold text-rose-600">
                            -{shift.expensesTotal.toLocaleString('en-US')} ج.م
                          </td>
                          <td className="p-3 font-black text-brand-950">
                            {shift.expectedCashInDrawer.toLocaleString('en-US')} ج.م
                          </td>
                          <td className="p-3 font-bold text-brand-800">
                            {shift.actualClosingCash !== undefined
                              ? `${shift.actualClosingCash.toLocaleString('en-US')} ج.م`
                              : '—'}
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                                shift.varianceType === 'balanced'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : shift.varianceType === 'surplus'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {shift.varianceType === 'balanced'
                                ? 'مطابق تماماً'
                                : shift.varianceType === 'surplus'
                                  ? `فائض (+${shift.variance})`
                                  : `عجز (${shift.variance})`}
                            </span>
                          </td>
                          <td className="p-3 font-black text-emerald-700">
                            {shift.totalNetProfit.toLocaleString('en-US')} ج.م
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectShiftForZReport(origShift);
                                updateUrlQueryParams({
                                  zreport: origShift.shiftNumber || origShift.id,
                                });
                              }}
                              className="min-h-[38px] py-1 px-2.5 bg-[#FAF6F0] hover:bg-[#F2EAE0] text-[#231710] rounded-lg font-bold text-[11px] border border-[#E8E0D5] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>تقرير Z</span>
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

          {/* Shifts Cards View */}
          {showCards && (
            <div className="space-y-3">
              <h3 className="text-sm sm:text-base font-black text-brand-950">
                بطاقات تدقيق ورديات الكاشير والدرج ({filteredShifts.length} وردية)
              </h3>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
                {filteredShifts.map((shift) => {
                  const diff = shift.cashDifference ?? shift.variance ?? 0;
                  return (
                    <div
                      key={shift.id}
                      className="bg-white rounded-3xl p-5 border border-brand-200 shadow-sm hover:shadow-md transition space-y-3.5"
                    >
                      <div className="flex items-center justify-between border-b border-brand-100 pb-3">
                        <div>
                          <span className="font-mono font-bold text-xs bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] px-2.5 py-1 rounded-lg">
                            {shift.shiftNumber}
                          </span>
                          <p className="text-xs font-black text-brand-950 mt-1.5">
                            الكاشير: {shift.cashierName}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black ${
                            shift.status === 'open'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-brand-100 text-brand-800'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {shift.status === 'open' ? 'مفتوحة الآن' : 'مغلقة'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-2xl bg-brand-50">
                          <span className="text-[11px] text-brand-600 font-bold block">
                            إجمالي مبيعات الوردية
                          </span>
                          <span className="text-sm font-black text-brand-950">
                            {(shift.totalRevenue || 0).toLocaleString('en-US')} ج.م
                          </span>
                        </div>
                        <div className="p-2.5 rounded-2xl bg-emerald-50">
                          <span className="text-[11px] text-emerald-800 font-bold block">
                            صافي ربح الوردية
                          </span>
                          <span className="text-sm font-black text-emerald-800">
                            {(shift.totalNetProfit || 0).toLocaleString('en-US')} ج.م
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-xs font-bold text-brand-700">
                        <div className="flex justify-between px-2.5 py-1.5 rounded-xl bg-brand-50/60">
                          <span>عهدة بداية الدرج:</span>
                          <span className="font-black text-brand-950">
                            {(shift.openingCash || 0).toLocaleString('en-US')} ج.م
                          </span>
                        </div>
                        <div className="flex justify-between px-2.5 py-1.5 rounded-xl bg-rose-50/60">
                          <span>المصروفات من الدرج:</span>
                          <span className="font-black text-rose-700">
                            -{(shift.expensesTotal || 0).toLocaleString('en-US')} ج.م
                          </span>
                        </div>
                        <div className="flex justify-between px-2.5 py-1.5 rounded-xl bg-indigo-50/70">
                          <span>المتوقع بالدرج:</span>
                          <span className="font-black text-indigo-800">
                            {(shift.expectedCashInDrawer || 0).toLocaleString('en-US')} ج.م
                          </span>
                        </div>

                        {shift.status === 'closed' && (
                          <div className="flex justify-between px-2.5 py-1.5 rounded-xl border border-brand-200">
                            <span>الجرد الفعلي والمطابقة:</span>
                            <span
                              className={`font-black ${
                                diff === 0
                                  ? 'text-emerald-700'
                                  : diff > 0
                                    ? 'text-blue-700'
                                    : 'text-rose-700'
                              }`}
                            >
                              {(
                                shift.actualClosingCash ??
                                shift.expectedCashInDrawer ??
                                0
                              ).toLocaleString('en-US')}{' '}
                              ج ({diff === 0 ? 'مطابق' : diff > 0 ? `+${diff}` : diff})
                            </span>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectShiftForZReport(shift);
                          updateUrlQueryParams({ zreport: shift.shiftNumber || shift.id });
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>عرض وطباعة تقرير Z-Report</span>
                      </button>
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
