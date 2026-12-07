'use client';

import React, { useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { PosShift } from '@/types/store';
import {
  DateRangePreset,
  FinancialSummaryReport,
  generateShiftsAuditCsv,
} from '@/lib/financials';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { downloadBlobCsv, TABLE_PAGE_SIZE } from './accounting.constants';
import AdminLiveShiftControlCard from '@/features/admin/shifts/AdminLiveShiftControlCard';
import { formatCleanStaffName } from '@/features/pos/shift-drawer/shift-drawer.helpers';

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
  canMutate?: boolean;
  onRefreshStore?: (opts?: { force?: boolean }) => void | Promise<void>;
  onSelectShiftForZReport: (shift: PosShift) => void;
}

export default function ShiftsAuditTab({
  report,
  posShifts,
  paginatedShiftAudits,
  shiftsSafePage,
  setShiftsPage,
  datePreset,
  canMutate = false,
  onRefreshStore,
  onSelectShiftForZReport,
}: ShiftsAuditTabProps) {
  const totals = useMemo(
    () =>
      report.shiftAudits.reduce(
        (acc, s) => ({
          cash: acc.cash + (s.cashSalesTotal || 0),
          elec: acc.elec + (s.electronicSalesTotal || 0),
          exp: acc.exp + (s.expensesTotal || 0),
          variance: acc.variance + (s.variance || 0),
          profit: acc.profit + (s.totalNetProfit || 0),
        }),
        { cash: 0, elec: 0, exp: 0, variance: 0, profit: 0 }
      ),
    [report.shiftAudits]
  );

  return (
    <div className="space-y-3 tabular-nums">
      <AdminLiveShiftControlCard
        posShifts={posShifts}
        canMutate={canMutate}
        onRefreshStore={onRefreshStore}
        onSelectShiftForZReport={onSelectShiftForZReport}
      />

      {report.shiftAudits.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 text-center border border-[#E8E0D5] text-[#6B5A4E] font-bold text-xs">
          لا توجد ورديات كاشير مسجلة في هذه الفترة الزمنية المحددة
        </div>
      ) : (
        <>
          {/* Single-Row Top Summary Bar */}
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="text-[#6B5A4E]">الورديات: <strong className="text-[#231710]">{report.shiftAudits.length}</strong></span>
          <span className="text-[#6B5A4E]">نقدي: <strong className="text-[#231710]">{Math.round(totals.cash).toLocaleString('en-US')} ج.م</strong></span>
          <span className="text-[#6B5A4E]">إلكتروني: <strong className="text-indigo-700">{Math.round(totals.elec).toLocaleString('en-US')} ج.م</strong></span>
          <span className="text-[#6B5A4E]">المصروفات: <strong className="text-rose-700">-{Math.round(totals.exp).toLocaleString('en-US')} ج.م</strong></span>
          <span className="text-[#6B5A4E]">صافي الفروق: <strong className={totals.variance === 0 ? 'text-emerald-700' : 'text-rose-700'}>{totals.variance > 0 ? `+${totals.variance}` : totals.variance} ج.م</strong></span>
          <span className="text-[#6B5A4E]">الربح: <strong className="text-emerald-700">{Math.round(totals.profit).toLocaleString('en-US')} ج.م</strong></span>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadBlobCsv(
              generateShiftsAuditCsv(report.shiftAudits as unknown as PosShift[]),
              `hafsa-shifts-audit-${datePreset}`
            )
          }
          className="py-1 px-2.5 bg-white hover:bg-[#F3ECE1] text-[#0F1E3A] font-bold text-[11px] rounded-lg inline-flex items-center gap-1 border border-[#E8E0D5] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>CSV</span>
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <DataTableShell
          totalItems={report.shiftAudits.length}
          currentPage={shiftsSafePage}
          pageSize={TABLE_PAGE_SIZE}
          onPageChange={setShiftsPage}
        >
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5 whitespace-nowrap">رقم الوردية</th>
                <th className="p-2.5 whitespace-nowrap">الكاشير</th>
                <th className="p-2.5 whitespace-nowrap">الحالة</th>
                <th className="p-2.5 whitespace-nowrap">الافتتاح</th>
                <th className="p-2.5 whitespace-nowrap">نقدي</th>
                <th className="p-2.5 whitespace-nowrap">إلكتروني</th>
                <th className="p-2.5 whitespace-nowrap">المصروفات</th>
                <th className="p-2.5 whitespace-nowrap">المتوقع</th>
                <th className="p-2.5 whitespace-nowrap">الفعلي</th>
                <th className="p-2.5 whitespace-nowrap">الفارق</th>
                <th className="p-2.5 whitespace-nowrap">صافي الربح</th>
                <th className="p-2.5 text-center whitespace-nowrap">تقرير الإقفال</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC] bg-white">
              {paginatedShiftAudits.map((shift) => {
                const origShift =
                  posShifts.find((s) => s.id === shift.shiftId) ||
                  (shift as unknown as PosShift);
                return (
                  <tr key={shift.shiftId} className="hover:bg-[#FAF6F0]/60 transition">
                    <td className="p-2.5 font-mono font-black text-[#231710]">{shift.shiftNumber}</td>
                    <td className="p-2.5 font-bold text-[#231710]">{formatCleanStaffName(shift.cashierName)}</td>
                    <td className="p-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          shift.status === 'open'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-[#FAF6F0] text-[#6B5A4E]'
                        }`}
                      >
                        {shift.status === 'open' ? 'مفتوحة' : 'مغلقة'}
                      </span>
                    </td>
                    <td className="p-2.5">{shift.openingCash.toLocaleString('en-US')}</td>
                    <td className="p-2.5 font-black text-[#231710]">{shift.cashSalesTotal.toLocaleString('en-US')}</td>
                    <td className="p-2.5 font-bold text-indigo-700">{shift.electronicSalesTotal.toLocaleString('en-US')}</td>
                    <td className="p-2.5 font-bold text-rose-600">-{shift.expensesTotal.toLocaleString('en-US')}</td>
                    <td className="p-2.5 font-black text-[#231710]">{shift.expectedCashInDrawer.toLocaleString('en-US')}</td>
                    <td className="p-2.5">
                      {shift.actualClosingCash !== undefined ? shift.actualClosingCash.toLocaleString('en-US') : '—'}
                    </td>
                    <td className="p-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          shift.varianceType === 'balanced'
                            ? 'bg-emerald-100 text-emerald-800'
                            : shift.varianceType === 'surplus'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {shift.varianceType === 'balanced'
                          ? 'مطابق'
                          : shift.varianceType === 'surplus'
                            ? `+${shift.variance}`
                            : `${shift.variance}`}
                      </span>
                    </td>
                    <td className="p-2.5 font-black text-emerald-700">{shift.totalNetProfit.toLocaleString('en-US')}</td>
                    <td className="p-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectShiftForZReport(origShift);
                          updateUrlQueryParams({ zreport: origShift.shiftNumber || origShift.id });
                        }}
                        className="py-1 px-2 bg-[#FAF6F0] hover:bg-[#0F1E3A] text-[#0F1E3A] hover:text-white rounded-lg font-bold text-[11px] border border-[#E8E0D5] inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Z</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#0F1E3A] text-white font-black">
                <td className="p-2.5" colSpan={4}>الإجمالي ({report.shiftAudits.length} وردية)</td>
                <td className="p-2.5">{Math.round(totals.cash).toLocaleString('en-US')}</td>
                <td className="p-2.5">{Math.round(totals.elec).toLocaleString('en-US')}</td>
                <td className="p-2.5">-{Math.round(totals.exp).toLocaleString('en-US')}</td>
                <td className="p-2.5" colSpan={2}>—</td>
                <td className="p-2.5">{totals.variance > 0 ? `+${totals.variance}` : totals.variance}</td>
                <td className="p-2.5 text-[#D4AF37]" colSpan={2}>{Math.round(totals.profit).toLocaleString('en-US')} ج.م</td>
              </tr>
            </tfoot>
          </table>
        </DataTableShell>
      </div>
        </>
      )}
    </div>
  );
}
