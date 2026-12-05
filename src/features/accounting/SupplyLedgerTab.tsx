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
import {
  getSupplyInvoiceCreatorActor,
  getSupplyInvoiceReviewerActor,
  getSupplyReturnActor,
} from '@/lib/actor-label';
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
}: SupplyLedgerTabProps) {
  const [expandedSupplyInvoiceId, setExpandedSupplyInvoiceId] = useState<string | null>(null);
  const netApproved =
    report.supplyFinancials.netApprovedTotal ??
    Math.max(
      0,
      (report.supplyFinancials.approvedTotal || 0) - (report.supplyFinancials.returnedTotal || 0)
    );

  return (
    <div className="space-y-3 tabular-nums">
      {/* Single-Row Top Summary Bar */}
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="text-[#6B5A4E]">
            صافي المعتمد ({report.supplyFinancials.approvedCount}):{' '}
            <strong className="text-emerald-700">{netApproved.toLocaleString('en-US')} ج.م</strong>
          </span>
          <span className="text-[#6B5A4E]">
            مرتجع التوريد:{' '}
            <strong className="text-rose-700">{(report.supplyFinancials.returnedTotal || 0).toLocaleString('en-US')} ج.م</strong>
          </span>
          <span className="text-[#6B5A4E]">
            المسدد:{' '}
            <strong className="text-emerald-700">{(report.supplyFinancials.paidTotal || 0).toLocaleString('en-US')} ج.م</strong>
          </span>
          <span className="text-[#6B5A4E]">
            ذمم الموردين:{' '}
            <strong className="text-amber-800">{(report.supplyFinancials.remainingPayableTotal || 0).toLocaleString('en-US')} ج.م</strong>
          </span>
          <span className="text-[#6B5A4E]">
            معلقة: <strong className="text-[#231710]">{report.supplyFinancials.pendingCount}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() =>
            downloadBlobCsv(
              generateSupplyLedgerCsv(filteredSupplyInvoices),
              `hafsa-supply-ledger-${datePreset}`
            )
          }
          className="py-1 px-2.5 bg-white hover:bg-[#F3ECE1] text-[#0F1E3A] font-bold text-[11px] rounded-lg inline-flex items-center gap-1 border border-[#E8E0D5] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>CSV</span>
        </button>
      </div>

      {filteredSupplyInvoices.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 text-center border border-[#E8E0D5] text-[#6B5A4E] font-bold text-xs">
          لا توجد فواتير شراء أو توريد في هذه الفترة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
          <DataTableShell
            totalItems={filteredSupplyInvoices.length}
            currentPage={supplySafePage}
            pageSize={TABLE_PAGE_SIZE}
            onPageChange={setSupplyPage}
          >
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                  <th className="p-2.5">رقم الفاتورة</th>
                  <th className="p-2.5">المورد</th>
                  <th className="p-2.5">الحالة</th>
                  <th className="p-2.5">التاريخ</th>
                  <th className="p-2.5">الإجمالي</th>
                  <th className="p-2.5">مرتجع</th>
                  <th className="p-2.5">الصافي</th>
                  <th className="p-2.5">المدفوع / المتبقي</th>
                  <th className="p-2.5 text-center">البنود</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7DC] bg-white">
                {paginatedSupplyInvoices.map((inv) => {
                  const isExpanded = expandedSupplyInvoiceId === inv.id;
                  const invRet = Number(inv.returnedAmount) || 0;
                  const invNet = Math.max(0, Math.round((inv.totalAmount - invRet) * 100) / 100);
                  const invPaid = Number(inv.paidAmount) || 0;
                  const invRem =
                    typeof inv.remainingAmount === 'number'
                      ? inv.remainingAmount
                      : Math.max(0, Math.round((invNet - invPaid) * 100) / 100);
                  const invReturnsList = inv.supplyReturns || inv.returns || [];
                  const rev = getSupplyInvoiceReviewerActor(inv);

                  return (
                    <React.Fragment key={inv.id}>
                      <tr className="hover:bg-[#FAF6F0]/60 transition">
                        <td className="p-2.5 font-mono font-black text-[#231710]">{inv.invoiceNumber}</td>
                        <td className="p-2.5">
                          <div className="font-bold text-[#231710]">{inv.supplierName || '—'}</div>
                          <div className="text-[10px] text-[#6B5A4E]">
                            {getSupplyInvoiceCreatorActor(inv).formatted}
                            {rev ? ` • اعتماد: ${rev.formatted}` : ''}
                          </div>
                        </td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              inv.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : inv.status === 'pending'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {inv.status === 'approved' ? 'معتمدة' : inv.status === 'pending' ? 'معلقة' : 'مرفوضة'}
                          </span>
                        </td>
                        <td className="p-2.5 text-[#6B5A4E] font-mono text-[11px]">{inv.createdAt?.slice(0, 10)}</td>
                        <td className="p-2.5 font-bold text-[#231710]">{inv.totalAmount.toLocaleString('en-US')} ج.م</td>
                        <td className="p-2.5 font-bold text-rose-700">{invRet > 0 ? `-${invRet.toLocaleString('en-US')}` : '—'}</td>
                        <td className="p-2.5 font-black text-emerald-800">{invNet.toLocaleString('en-US')} ج.م</td>
                        <td className="p-2.5 text-[11px]">
                          <span className="font-bold text-emerald-700">{invPaid.toLocaleString('en-US')}</span>
                          {' / '}
                          <span className={invRem > 0 ? 'font-black text-amber-800' : 'text-slate-500'}>
                            {invRem.toLocaleString('en-US')}
                          </span>
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => setExpandedSupplyInvoiceId(isExpanded ? null : inv.id)}
                            className="p-1 text-[#6B5A4E] hover:text-[#0F1E3A] rounded hover:bg-[#FAF6F0] cursor-pointer"
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[#FAF6F0]/60">
                          <td colSpan={9} className="p-3">
                            <div className="bg-white p-3 rounded-xl border border-[#E8E0D5] space-y-2">
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                                {(inv.items || []).map((it, idx) => {
                                  const isUnit = it.sellingMode === 'unit';
                                  const unitTxt = isUnit ? it.unitLabel || 'قطعة' : 'كجم';
                                  const qtyVal = isUnit ? (it.unitsCount ?? it.quantityKg) : (it.actualScaleQty ?? it.quantityKg);
                                  const costVal = isUnit ? (it.unitCost ?? it.costPerKg) : it.costPerKg;
                                  return (
                                    <div key={idx} className="p-2 bg-[#FAF6F0] rounded-lg border border-[#E8E0D5] text-[11px] flex items-center justify-between gap-2">
                                      <span className="font-bold text-[#231710] truncate">{it.productName}</span>
                                      <span className="text-[#6B5A4E] shrink-0">
                                        {qtyVal} {unitTxt} × {costVal} = <strong className="text-amber-800">{it.totalCost.toLocaleString('en-US')}</strong>
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                              {invReturnsList.length > 0 && (
                                <div className="pt-2 border-t border-rose-200 space-y-1">
                                  {invReturnsList.map((sr) => (
                                    <div key={sr.id} className="p-1.5 rounded-lg bg-rose-50 text-[11px] flex flex-wrap justify-between gap-2">
                                      <span>
                                        <strong className="font-mono">#{sr.returnNumber}</strong>{' '}
                                        {(sr.items || []).map((ri) => `${ri.productName} (${ri.returnQty ?? ri.quantity})`).join('، ')}
                                        {' • '}{getSupplyReturnActor(sr).formatted}
                                        {sr.cashRefundAmount && sr.cashRefundAmount > 0
                                          ? ` • استرداد: +${sr.cashRefundAmount.toLocaleString('en-US')} ج.م`
                                          : ''}
                                      </span>
                                      <strong className="text-rose-800">-{sr.totalReturnAmount.toLocaleString('en-US')} ج.م من المخزون</strong>
                                    </div>
                                  ))}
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
              <tfoot>
                <tr className="bg-[#0F1E3A] text-white font-black">
                  <td className="p-2.5" colSpan={4}>الإجمالي ({filteredSupplyInvoices.length} فاتورة)</td>
                  <td className="p-2.5">{report.supplyFinancials.approvedTotal.toLocaleString('en-US')} ج.م</td>
                  <td className="p-2.5">-{(report.supplyFinancials.returnedTotal || 0).toLocaleString('en-US')}</td>
                  <td className="p-2.5 text-[#D4AF37]">{netApproved.toLocaleString('en-US')} ج.م</td>
                  <td className="p-2.5" colSpan={2}>
                    {(report.supplyFinancials.paidTotal || 0).toLocaleString('en-US')} / {(report.supplyFinancials.remainingPayableTotal || 0).toLocaleString('en-US')} ج.م
                  </td>
                </tr>
              </tfoot>
            </table>
          </DataTableShell>
        </div>
      )}
    </div>
  );
}
