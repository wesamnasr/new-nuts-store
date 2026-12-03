'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Download } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { SupplyInvoice } from '@/types/store';
import {
  DateRangePreset,
  FinancialSummaryReport,
  generateSupplyLedgerCsv,
} from '@/lib/financials';
import { downloadBlobCsv, TABLE_PAGE_SIZE } from './accounting.constants';

interface SupplyLedgerTabProps {
  report: FinancialSummaryReport;
  filteredSupplyInvoices: SupplyInvoice[];
  paginatedSupplyInvoices: SupplyInvoice[];
  supplySafePage: number;
  setSupplyPage: (page: number) => void;
  datePreset: DateRangePreset;
  showTables: boolean;
  showCards: boolean;
}

export default function SupplyLedgerTab({
  report,
  filteredSupplyInvoices,
  paginatedSupplyInvoices,
  supplySafePage,
  setSupplyPage,
  datePreset,
  showTables,
  showCards,
}: SupplyLedgerTabProps) {
  const [expandedSupplyInvoiceId, setExpandedSupplyInvoiceId] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      {/* Supply Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-3xl p-4 border border-emerald-200 shadow-sm">
          <span className="text-xs font-bold text-emerald-700 block">
            فواتير مشتريات معتمدة ومضافة للمخزون
          </span>
          <p className="text-xl font-black text-emerald-800 mt-1">
            {report.supplyFinancials.approvedTotal.toLocaleString('en-US')} ج.م
          </p>
          <span className="text-[11px] text-emerald-700 font-bold">
            ({report.supplyFinancials.approvedCount} فاتورة معتمدة)
          </span>
        </div>
        <div className="bg-white rounded-3xl p-4 border border-amber-200 shadow-sm">
          <span className="text-xs font-bold text-amber-700 block">
            فواتير مشتريات قيد المراجعة
          </span>
          <p className="text-xl font-black text-amber-800 mt-1">
            {report.supplyFinancials.pendingTotal.toLocaleString('en-US')} ج.م
          </p>
          <span className="text-[11px] text-amber-700 font-bold">
            ({report.supplyFinancials.pendingCount} فاتورة معلقة)
          </span>
        </div>
        <div className="bg-white rounded-3xl p-4 border border-brand-200 shadow-sm">
          <span className="text-xs font-bold text-brand-600 block">فواتير توريد مرفوضة</span>
          <p className="text-xl font-black text-brand-950 mt-1">
            {report.supplyFinancials.rejectedTotal.toLocaleString('en-US')} ج.م
          </p>
          <span className="text-[11px] text-brand-500 font-bold">
            ({report.supplyFinancials.rejectedCount} فاتورة مرفوضة)
          </span>
        </div>
      </div>

      {filteredSupplyInvoices.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 text-center border border-brand-200 text-brand-500 font-bold text-xs">
          لا توجد فواتير شراء أو توريد مسجلة في هذه الفترة
        </div>
      ) : (
        <>
          {/* Expandable Supply Invoices Accounting Table */}
          {showTables && (
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-brand-200 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-black text-sm sm:text-base text-brand-950">
                    جدول سجل فواتير التوريد والالتزامات للموردين ({filteredSupplyInvoices.length})
                  </h3>
                  <p className="text-xs text-brand-500">
                    اضغط على أي فاتورة لاستعراض بنود الكميات وتكلفة الكيلو وملاحظات الاعتماد
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadBlobCsv(
                      generateSupplyLedgerCsv(filteredSupplyInvoices),
                      `hafsa-supply-ledger-${datePreset}`
                    )
                  }
                  className="py-1.5 px-3 bg-brand-50 hover:bg-brand-100 text-brand-900 font-black text-xs rounded-xl flex items-center gap-1.5 border border-brand-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تصدير التوريدات CSV</span>
                </button>
              </div>

              <DataTableShell
                totalItems={filteredSupplyInvoices.length}
                currentPage={supplySafePage}
                pageSize={TABLE_PAGE_SIZE}
                onPageChange={setSupplyPage}
              >
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                      <th className="p-3">رقم الفاتورة</th>
                      <th className="p-3">المورد</th>
                      <th className="p-3">الحالة</th>
                      <th className="p-3">تاريخ الإنشاء</th>
                      <th className="p-3">المعتمد بواسطة</th>
                      <th className="p-3">إجمالي القيمة</th>
                      <th className="p-3">عدد الأصناف</th>
                      <th className="p-3 text-center">التفاصيل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-100 bg-white">
                    {paginatedSupplyInvoices.map((inv) => {
                      const isExpanded = expandedSupplyInvoiceId === inv.id;
                      return (
                        <React.Fragment key={inv.id}>
                          <tr className="hover:bg-brand-50/70 transition">
                            <td className="p-3 font-mono font-black text-brand-950">
                              {inv.invoiceNumber}
                            </td>
                            <td className="p-3 font-bold text-brand-800">
                              {inv.supplierName || 'مورد المحمصة'}
                            </td>
                            <td className="p-3">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                                  inv.status === 'approved'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : inv.status === 'pending'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {inv.status === 'approved'
                                  ? 'معتمدة ومضافة للمخزون'
                                  : inv.status === 'pending'
                                    ? 'معلقة (بانتظار الإدارة)'
                                    : 'مرفوضة'}
                              </span>
                            </td>
                            <td className="p-3 text-brand-600 font-mono text-[11px]">
                              {inv.createdAt?.slice(0, 10)}
                            </td>
                            <td className="p-3 text-brand-700 font-bold">
                              {inv.reviewedBy || '—'}
                            </td>
                            <td className="p-3 font-black text-emerald-800">
                              {inv.totalAmount.toLocaleString('en-US')} ج.م
                            </td>
                            <td className="p-3 font-bold text-brand-700">
                              {(inv.items || []).length} أصناف
                            </td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSupplyInvoiceId(isExpanded ? null : inv.id)
                                }
                                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center p-1.5 text-brand-600 hover:text-brand-950 rounded-lg hover:bg-brand-100 cursor-pointer"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </button>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-brand-50/60 border-t border-brand-200">
                              <td colSpan={8} className="p-4">
                                <div className="bg-white p-3.5 rounded-2xl border border-brand-200 space-y-2.5">
                                  <div className="text-xs font-black text-brand-950">
                                    بنود أصناف الفاتورة ({inv.invoiceNumber}):
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                    {(inv.items || []).map((it, idx) => (
                                      <div
                                        key={idx}
                                        className="p-2.5 bg-brand-50 rounded-xl border border-brand-200 text-xs"
                                      >
                                        <div className="font-black text-brand-950">
                                          {it.productName}
                                        </div>
                                        <div className="text-brand-600 text-[11px] mt-0.5">
                                          الكمية:{' '}
                                          <span className="font-bold text-brand-900">
                                            {it.quantityKg} كجم
                                          </span>{' '}
                                          × التكلفة:{' '}
                                          <span className="font-bold text-brand-900">
                                            {it.costPerKg} ج.م
                                          </span>
                                        </div>
                                        <div className="font-black text-amber-800 text-xs mt-1">
                                          الإجمالي: {it.totalCost.toLocaleString('en-US')} ج.م
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  {inv.notes && (
                                    <div className="text-xs text-brand-700 pt-2 border-t border-brand-100">
                                      <span className="font-black">ملاحظات المورد:</span> {inv.notes}
                                    </div>
                                  )}
                                  {inv.adminNotes && (
                                    <div className="text-xs text-amber-900 font-bold">
                                      <span className="font-black">ملاحظات الإدارة:</span>{' '}
                                      {inv.adminNotes}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </DataTableShell>
            </div>
          )}

          {/* Supply Invoices Cards View */}
          {showCards && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSupplyInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="bg-white rounded-3xl p-5 border border-brand-200 shadow-sm hover:shadow-md transition space-y-3"
                >
                  <div className="flex items-center justify-between border-b border-brand-100 pb-2.5">
                    <span className="font-mono font-bold text-xs bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] px-2.5 py-1 rounded-lg">
                      {inv.invoiceNumber}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                        inv.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : inv.status === 'rejected'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {inv.status === 'approved'
                        ? 'معتمدة ✓'
                        : inv.status === 'rejected'
                          ? 'مرفوضة ✕'
                          : 'قيد المراجعة'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-black text-brand-950">
                        المورد: {inv.supplierName || 'مورد المحمصة'}
                      </p>
                      <p className="text-[11px] text-brand-600">
                        {new Date(inv.createdAt).toLocaleString('en-US')}
                      </p>
                    </div>
                    <div className="text-left">
                      <span className="text-[11px] text-brand-600 font-bold block">الإجمالي</span>
                      <span className="text-sm font-black text-emerald-800">
                        {inv.totalAmount.toLocaleString('en-US')} ج.م
                      </span>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-2xl bg-brand-50/70 border border-brand-100 space-y-1 max-h-32 overflow-y-auto">
                    {inv.items.map((it, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-[11px] font-bold text-brand-800"
                      >
                        <span className="truncate">{it.productName}</span>
                        <span className="font-mono text-brand-600 shrink-0">
                          {it.quantityKg} كجم × {it.costPerKg} ج
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
