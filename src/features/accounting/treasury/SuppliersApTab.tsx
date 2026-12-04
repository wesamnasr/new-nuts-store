'use client';

import React from 'react';
import type { SupplierPaymentRecord } from '@/types/store';
import { TREASURY_ACCOUNT_META } from '@/lib/treasury';
import type { SupplierStatementRow } from './treasury.constants';

interface SuppliersApTabProps {
  suppliersStatement: SupplierStatementRow[];
  supplierPayments: SupplierPaymentRecord[];
  onOpenSupplyTab?: () => void;
}

export default function SuppliersApTab({
  suppliersStatement,
  supplierPayments,
  onOpenSupplyTab,
}: SuppliersApTabProps) {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="p-4 border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black text-[#231710]">
            ملخص أرصدة وكشف حساب الموردين المعتمدين
          </span>
          {onOpenSupplyTab && (
            <button
              type="button"
              onClick={onOpenSupplyTab}
              className="px-3 py-1.5 rounded-xl bg-[#231710] text-white text-xs font-bold cursor-pointer"
            >
              فتح فواتير التوريد للسداد أو المرتجع
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#FAF6F0] text-[#6B5A4E] font-bold border-b border-[#E8E0D5]">
              <tr>
                <th className="p-3">المورد</th>
                <th className="p-3">فواتير معتمدة</th>
                <th className="p-3">إجمالي التوريدات</th>
                <th className="p-3">إجمالي المسدد</th>
                <th className="p-3">مرتجعات مشتريات</th>
                <th className="p-3">الرصيد المتبقي للمورد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2ECE2]">
              {suppliersStatement.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-[#6B5A4E] font-bold">
                    لا توجد فواتير توريد معتمدة بعد
                  </td>
                </tr>
              ) : (
                suppliersStatement.map((s) => (
                  <tr key={s.supplierId} className="hover:bg-[#FAF6F0]/50">
                    <td className="p-3">
                      <div className="font-black text-[#231710]">{s.supplierName}</div>
                      {(s.phone || s.specialty || s.paymentTerms) && (
                        <div className="text-[10px] text-[#6B5A4E] mt-0.5 flex flex-wrap gap-1.5">
                          {s.phone && <span className="font-mono">{s.phone}</span>}
                          {s.specialty && <span>• {s.specialty}</span>}
                          {s.paymentTerms && <span>• {s.paymentTerms}</span>}
                        </div>
                      )}
                    </td>
                    <td className="p-3 font-bold">{s.invoicesCount} فاتورة</td>
                    <td className="p-3 font-mono font-bold">
                      {s.totalApproved.toLocaleString('ar-EG')} ج.م
                    </td>
                    <td className="p-3 font-mono font-bold text-emerald-700">
                      {s.totalPaid.toLocaleString('ar-EG')} ج.م
                    </td>
                    <td className="p-3 font-mono font-bold text-rose-700">
                      {s.totalReturned.toLocaleString('ar-EG')} ج.م
                    </td>
                    <td className="p-3 font-mono font-black text-amber-900">
                      {s.remainingPayable.toLocaleString('ar-EG')} ج.م
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {supplierPayments.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
          <div className="p-4 border-b border-[#E8E0D5] text-xs font-black text-[#231710]">
            سجل دفعات سداد الموردين الأخيرة ({supplierPayments.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#FAF6F0] text-[#6B5A4E] font-bold border-b border-[#E8E0D5]">
                <tr>
                  <th className="p-3">المورد</th>
                  <th className="p-3">رقم الفاتورة</th>
                  <th className="p-3">المبلغ المسدد</th>
                  <th className="p-3">الحساب المالي</th>
                  <th className="p-3">بواسطة</th>
                  <th className="p-3">التوقيت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECE2]">
                {supplierPayments.map((sp) => (
                  <tr key={sp.id} className="hover:bg-[#FAF6F0]/50">
                    <td className="p-3 font-bold text-[#231710]">{sp.supplierName}</td>
                    <td className="p-3 font-mono font-bold">{sp.invoiceNumber || '—'}</td>
                    <td className="p-3 font-mono font-black text-emerald-700">
                      {sp.amount.toLocaleString('ar-EG')} ج.م
                    </td>
                    <td className="p-3 font-bold">
                      {TREASURY_ACCOUNT_META[sp.accountId]?.label || sp.accountId}
                    </td>
                    <td className="p-3 text-[#6B5A4E]">{sp.recordedBy}</td>
                    <td className="p-3 text-[#6B5A4E]">
                      {new Date(sp.createdAt).toLocaleString('ar-EG')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
