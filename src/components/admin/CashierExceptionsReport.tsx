'use client';

import React, { useMemo, useState } from 'react';
import { ShieldAlert, AlertTriangle, CheckCircle2, Eye } from 'lucide-react';
import { AuditLogEntry } from '@/types/store';

interface CashierExceptionsReportProps {
  logs: AuditLogEntry[];
}

interface StaffExceptionRow {
  actorKey: string;
  displayName: string;
  role: string;
  cartRemovals: number;
  heldDeletions: number;
  manualDrawerOpens: number;
  reprints: number;
  manualDiscounts: number;
  stockOverrides: number;
  paymentSwitches: number;
  returnsCount: number;
  sellByAmountCount: number;
  failedPins: number;
  riskScore: number;
}

type RangeFilter = 'today' | 'week' | 'all';

export default function CashierExceptionsReport({ logs }: CashierExceptionsReportProps) {
  const [range, setRange] = useState<RangeFilter>('today');

  const summary = useMemo(() => {
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    const weekMs = now - 7 * 24 * 60 * 60 * 1000;

    const byStaff = new Map<string, StaffExceptionRow>();
    const totals = {
      cartRemovals: 0,
      heldDeletions: 0,
      manualDrawerOpens: 0,
      reprints: 0,
      manualDiscounts: 0,
      stockOverrides: 0,
      paymentSwitches: 0,
      returnsCount: 0,
      sellByAmountCount: 0,
      failedPins: 0,
    };

    for (const log of logs || []) {
      const ts = Date.parse(log.createdAt || '');
      if (range === 'today' && (Number.isNaN(ts) || ts < todayMs)) continue;
      if (range === 'week' && (Number.isNaN(ts) || ts < weekMs)) continue;

      const isTracked =
        log.action === 'pos_cart_item_removed' ||
        log.action === 'pos_held_invoice_deleted' ||
        log.action === 'manual_drawer_open' ||
        log.action === 'pos_receipt_reprint' ||
        log.action === 'pos_manual_discount' ||
        log.action === 'pos_out_of_stock_override' ||
        log.action === 'pos_payment_correction' ||
        log.action === 'pos_return' ||
        log.action === 'pos_sell_by_amount' ||
        log.action === 'manager_pin_failed';
      if (!isTracked) continue;

      const key = (log.actorUsername || 'unknown').toLowerCase();
      if (!byStaff.has(key)) {
        byStaff.set(key, {
          actorKey: key,
          displayName: log.actorDisplayName || log.actorUsername || 'موظف',
          role: String(log.actorRole || 'cashier'),
          cartRemovals: 0,
          heldDeletions: 0,
          manualDrawerOpens: 0,
          reprints: 0,
          manualDiscounts: 0,
          stockOverrides: 0,
          paymentSwitches: 0,
          returnsCount: 0,
          sellByAmountCount: 0,
          failedPins: 0,
          riskScore: 0,
        });
      }
      const row = byStaff.get(key)!;
      switch (log.action) {
        case 'pos_cart_item_removed':
          row.cartRemovals += 1;
          totals.cartRemovals += 1;
          row.riskScore += 1;
          break;
        case 'pos_held_invoice_deleted':
          row.heldDeletions += 1;
          totals.heldDeletions += 1;
          row.riskScore += 3;
          break;
        case 'manual_drawer_open':
          row.manualDrawerOpens += 1;
          totals.manualDrawerOpens += 1;
          row.riskScore += 4;
          break;
        case 'pos_receipt_reprint':
          row.reprints += 1;
          totals.reprints += 1;
          row.riskScore += 2;
          break;
        case 'pos_manual_discount':
          row.manualDiscounts += 1;
          totals.manualDiscounts += 1;
          row.riskScore += 2;
          break;
        case 'pos_out_of_stock_override':
          row.stockOverrides += 1;
          totals.stockOverrides += 1;
          row.riskScore += 2;
          break;
        case 'pos_payment_correction':
          row.paymentSwitches += 1;
          totals.paymentSwitches += 1;
          row.riskScore += 3;
          break;
        case 'pos_return':
          row.returnsCount += 1;
          totals.returnsCount += 1;
          row.riskScore += 2;
          break;
        case 'pos_sell_by_amount':
          row.sellByAmountCount += 1;
          totals.sellByAmountCount += 1;
          break;
        case 'manager_pin_failed':
          row.failedPins += 1;
          totals.failedPins += 1;
          row.riskScore += 5;
          break;
      }
    }

    const rows = Array.from(byStaff.values()).sort((a, b) => b.riskScore - a.riskScore);
    return { rows, totals };
  }, [logs, range]);

  const totalEvents =
    summary.totals.cartRemovals +
    summary.totals.heldDeletions +
    summary.totals.manualDrawerOpens +
    summary.totals.reprints +
    summary.totals.manualDiscounts +
    summary.totals.stockOverrides +
    summary.totals.paymentSwitches +
    summary.totals.returnsCount +
    summary.totals.failedPins;

  return (
    <div className="bg-[#FAF6F0] rounded-2xl border border-[#E8E0D5] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#231710] text-[#D4AF37] flex items-center justify-center shrink-0">
            <Eye className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-cairo font-bold text-sm text-[#231710]">
              تقرير استثناءات الكاشير ومؤشرات كشف التلاعب (Anti-Theft Telemetry)
            </h4>
            <p className="text-[11px] text-[#6B5644]">
              رصد تلقائي لحذف السطور، إلغاء الفواتير المعلقة، فتح الدرج بدون بيع، إعادة الطباعة، والمرتجعات لكل كاشير
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[#E8E0D5]">
          {(
            [
              { id: 'today', label: 'اليوم' },
              { id: 'week', label: 'آخر 7 أيام' },
              { id: 'all', label: 'كل السجل' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-cairo font-bold cursor-pointer transition ${
                range === opt.id
                  ? 'bg-[#231710] text-white'
                  : 'text-[#6B5644] hover:text-[#231710]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Chips */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 tabular-nums">
        <div className="bg-white rounded-xl p-2.5 border border-[#E8E0D5]">
          <span className="text-[10px] text-[#6B5644] block">فتح درج بدون بيع</span>
          <span className={`font-cairo font-bold text-base ${summary.totals.manualDrawerOpens > 0 ? 'text-[#B83B2B]' : 'text-[#231710]'}`}>
            {summary.totals.manualDrawerOpens}
          </span>
        </div>
        <div className="bg-white rounded-xl p-2.5 border border-[#E8E0D5]">
          <span className="text-[10px] text-[#6B5644] block">حذف أصناف / فواتير معلقة</span>
          <span className="font-cairo font-bold text-base text-[#231710]">
            {summary.totals.cartRemovals} / {summary.totals.heldDeletions}
          </span>
        </div>
        <div className="bg-white rounded-xl p-2.5 border border-[#E8E0D5]">
          <span className="text-[10px] text-[#6B5644] block">إعادة طباعة بون</span>
          <span className="font-cairo font-bold text-base text-[#9A6836]">
            {summary.totals.reprints}
          </span>
        </div>
        <div className="bg-white rounded-xl p-2.5 border border-[#E8E0D5]">
          <span className="text-[10px] text-[#6B5644] block">مرتجعات / تبديل دفع</span>
          <span className="font-cairo font-bold text-base text-[#231710]">
            {summary.totals.returnsCount} / {summary.totals.paymentSwitches}
          </span>
        </div>
        <div className="bg-white rounded-xl p-2.5 border border-[#E8E0D5]">
          <span className="text-[10px] text-[#6B5644] block">خصم يدوي / تجاوز مخزون</span>
          <span className="font-cairo font-bold text-base text-[#231710]">
            {summary.totals.manualDiscounts} / {summary.totals.stockOverrides}
          </span>
        </div>
        <div className="bg-white rounded-xl p-2.5 border border-[#E8E0D5]">
          <span className="text-[10px] text-[#6B5644] block">كود مدير خاطئ / بيع بالمبلغ</span>
          <span className={`font-cairo font-bold text-base ${summary.totals.failedPins > 0 ? 'text-[#B83B2B]' : 'text-[#231710]'}`}>
            {summary.totals.failedPins} / {summary.totals.sellByAmountCount}
          </span>
        </div>
      </div>

      {/* Per-Staff Breakdown Table */}
      {totalEvents === 0 && summary.rows.length === 0 ? (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>لا توجد استثناءات كاشير مسجلة خلال الفترة المختارة — سجل التشغيل نظيف تماماً</span>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-[#E8E0D5] overflow-x-auto">
          <table className="w-full text-right text-[11px] border-collapse tabular-nums">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#231710] font-cairo font-bold border-b border-[#E8E0D5]">
                <th className="py-2 px-3">الموظف</th>
                <th className="py-2 px-2 text-center">حذف سطر</th>
                <th className="py-2 px-2 text-center">حذف معلق</th>
                <th className="py-2 px-2 text-center">فتح درج</th>
                <th className="py-2 px-2 text-center">إعادة طبع</th>
                <th className="py-2 px-2 text-center">تبديل دفع</th>
                <th className="py-2 px-2 text-center">مرتجع</th>
                <th className="py-2 px-2 text-center">كود خطأ</th>
                <th className="py-2 px-3 text-center">تقييم الرقابة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]">
              {summary.rows.map((row) => {
                const level =
                  row.riskScore >= 12 ? 'high' : row.riskScore >= 5 ? 'medium' : 'normal';
                return (
                  <tr key={row.actorKey} className="hover:bg-[#FAF6F0]/60">
                    <td className="py-2 px-3 font-bold text-[#231710]">
                      <div>{row.displayName}</div>
                      <div className="text-[10px] text-[#6B5644]">{row.actorKey}</div>
                    </td>
                    <td className="py-2 px-2 text-center font-bold">{row.cartRemovals}</td>
                    <td className="py-2 px-2 text-center font-bold">{row.heldDeletions}</td>
                    <td className={`py-2 px-2 text-center font-bold ${row.manualDrawerOpens > 0 ? 'text-[#B83B2B]' : ''}`}>
                      {row.manualDrawerOpens}
                    </td>
                    <td className="py-2 px-2 text-center font-bold">{row.reprints}</td>
                    <td className="py-2 px-2 text-center font-bold">{row.paymentSwitches}</td>
                    <td className="py-2 px-2 text-center font-bold">{row.returnsCount}</td>
                    <td className={`py-2 px-2 text-center font-bold ${row.failedPins > 0 ? 'text-[#B83B2B]' : ''}`}>
                      {row.failedPins}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          level === 'high'
                            ? 'bg-red-50 text-[#B83B2B] border-red-200'
                            : level === 'medium'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {level === 'high' ? (
                          <>
                            <ShieldAlert className="w-3 h-3" />
                            <span>مراجعة عاجلة</span>
                          </>
                        ) : level === 'medium' ? (
                          <>
                            <AlertTriangle className="w-3 h-3" />
                            <span>تحت المراقبة</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3" />
                            <span>طبيعي</span>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
