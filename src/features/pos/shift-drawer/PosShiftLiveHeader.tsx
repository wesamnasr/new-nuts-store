'use client';

import React from 'react';
import { ArrowLeftRight, Clock, FileText, Lock, Printer } from 'lucide-react';
import type { PosShift } from '@/types/store';
import {
  formatCleanStaffName,
  formatElapsedShiftDuration,
  formatMoneyEgp,
} from './shift-drawer.helpers';

interface PosShiftLiveHeaderProps {
  activeShift: PosShift;
  canSeeProfits: boolean;
  isBlindCloseActive: boolean;
  onPrintShiftZReport: (shift: PosShift) => void;
  onJumpToCloseShift?: () => void;
  onJumpToHandover?: () => void;
}

export default function PosShiftLiveHeader({
  activeShift,
  canSeeProfits,
  isBlindCloseActive,
  onPrintShiftZReport,
  onJumpToCloseShift,
  onJumpToHandover,
}: PosShiftLiveHeaderProps) {
  const cleanCashier = formatCleanStaffName(activeShift.cashierName);
  const elapsedLabel = formatElapsedShiftDuration(activeShift.openedAt);
  const electronicTotal =
    (activeShift.cardSales || activeShift.cardSalesTotal || 0) +
    (activeShift.vodafoneCashTotal || 0) +
    (activeShift.instapayTotal || 0);
  const outflowsTotal = (activeShift.expensesTotal || 0) + (activeShift.cashReturnsTotal || 0);

  const extraBadges: Array<{ label: string; value: string; tone: string }> = [];
  if ((activeShift.riderCodSettledTotal || 0) > 0) {
    extraBadges.push({
      label: 'توريد عهدة المناديب',
      value: `+${formatMoneyEgp(activeShift.riderCodSettledTotal)} ج.م`,
      tone: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    });
  }
  if ((activeShift.cashDropTotal || 0) > 0) {
    extraBadges.push({
      label: 'سحب فائض للخزينة',
      value: `-${formatMoneyEgp(activeShift.cashDropTotal)} ج.م`,
      tone: 'bg-rose-50 text-rose-900 border-rose-200',
    });
  }
  if ((activeShift.cashTopupTotal || 0) > 0) {
    extraBadges.push({
      label: 'تغذية فكّة للدرج',
      value: `+${formatMoneyEgp(activeShift.cashTopupTotal)} ج.م`,
      tone: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    });
  }
  if ((activeShift.debtCollectionsCashTotal || 0) > 0) {
    extraBadges.push({
      label: 'تحصيل مديونيات نقداً',
      value: `+${formatMoneyEgp(activeShift.debtCollectionsCashTotal)} ج.م`,
      tone: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    });
  }
  if ((activeShift.creditSalesTotal || 0) > 0) {
    extraBadges.push({
      label: 'مبيعات آجلة',
      value: `${formatMoneyEgp(activeShift.creditSalesTotal)} ج.م`,
      tone: 'bg-amber-50 text-amber-900 border-amber-200',
    });
  }
  if ((activeShift.vipRedeemedTotal || 0) > 0) {
    extraBadges.push({
      label: 'رصيد عملاء مسترد',
      value: `${formatMoneyEgp(activeShift.vipRedeemedTotal)} ج.م`,
      tone: 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]',
    });
  }
  if ((activeShift.vipCashbackIssuedTotal || 0) > 0) {
    extraBadges.push({
      label: 'كاش باك صادر (5%)',
      value: `+${formatMoneyEgp(activeShift.vipCashbackIssuedTotal)} ج.م`,
      tone: 'bg-[#FAF6F0] text-[#166534] border-[#E8E0D5]',
    });
  }

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs">
      {/* Top Identity & Quick Actions Strip */}
      <div className="bg-[#231710] text-[#FAF6F0] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>وردية نشطة</span>
          </span>
          <div className="min-w-0">
            <div className="font-cairo font-extrabold text-sm sm:text-base text-white flex flex-wrap items-center gap-1.5">
              <span dir="ltr" className="text-[#D4AF37]">
                {activeShift.shiftNumber}
              </span>
              <span className="text-[#C88A4B]">•</span>
              <span>{activeShift.shiftPeriod}</span>
              <span className="text-xs font-bold text-[#FAF6F0]/85">({cleanCashier})</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
          <span className="inline-flex items-center gap-1 bg-white/10 text-[#FAF6F0]/90 text-[11px] font-bold px-2.5 py-1 rounded-lg">
            <FileText className="w-3 h-3 text-[#D4AF37]" />
            <span>{activeShift.ordersCount || 0} فاتورة</span>
          </span>
          <span className="inline-flex items-center gap-1 bg-white/10 text-[#FAF6F0]/90 text-[11px] font-bold px-2.5 py-1 rounded-lg">
            <Clock className="w-3 h-3 text-[#D4AF37]" />
            <span>
              فُتحت{' '}
              {new Date(activeShift.openedAt).toLocaleTimeString('ar-EG', {
                hour: '2-digit',
                minute: '2-digit',
              })}
              {elapsedLabel ? ` (${elapsedLabel})` : ''}
            </span>
          </span>

          {onJumpToHandover && (
            <button
              type="button"
              onClick={onJumpToHandover}
              className="min-h-[34px] bg-white/10 hover:bg-white/20 text-[#FAF6F0] border border-white/15 font-cairo font-bold text-xs px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>تسليم واستلام</span>
            </button>
          )}

          {onJumpToCloseShift && (
            <button
              type="button"
              onClick={onJumpToCloseShift}
              className="min-h-[34px] bg-[#B91C1C] hover:bg-[#991B1B] text-white font-cairo font-extrabold text-xs px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>تقفيل الوردية</span>
            </button>
          )}

          {!(isBlindCloseActive && activeShift.status === 'open') && (
            <button
              type="button"
              onClick={() => onPrintShiftZReport(activeShift)}
              className="min-h-[34px] bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] font-cairo font-extrabold text-xs px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة التقرير</span>
            </button>
          )}
        </div>
      </div>

      {/* Body: Blind Mode Notice OR Clean Hairline Cash Equation */}
      {isBlindCloseActive && activeShift.status === 'open' ? (
        <div className="p-4 bg-[#FAF6F0] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="font-cairo font-bold text-xs sm:text-sm text-[#231710] flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-[#C88A4B]" />
              <span>وضع الجرد الأعمى مفعّل لحماية عهدة الدرج</span>
            </p>
            <p className="text-xs text-[#6B5B4E]">
              الرصيد المتوقع بالدرج مخفي أثناء الوردية — عند انتهاء العمل اضغط «تقفيل الوردية» لعدّ النقدية الفعلية وتوريد الخزينة.
            </p>
          </div>
          <div className="bg-white rounded-xl px-3.5 py-2 border border-[#E8E0D5] tabular-nums">
            <span className="text-[11px] text-[#6B5B4E] block">عهدة بداية الدرج</span>
            <strong className="font-cairo font-extrabold text-sm text-[#231710]">
              {formatMoneyEgp(activeShift.openingCash)} ج.م
            </strong>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-[#E8E0D5]">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#E8E0D5] tabular-nums">
            <div className="p-3.5 bg-white">
              <span className="text-[11px] font-bold text-[#6B5B4E] block">عهدة بداية الدرج</span>
              <span className="font-cairo font-extrabold text-base sm:text-lg text-[#231710]">
                {formatMoneyEgp(activeShift.openingCash)} ج.م
              </span>
            </div>

            <div className="p-3.5 bg-white">
              <span className="text-[11px] font-bold text-[#6B5B4E] block">مبيعات الكاش النقدية</span>
              <span className="font-cairo font-extrabold text-base sm:text-lg text-[#166534]">
                +{formatMoneyEgp(activeShift.cashSalesTotal)} ج.م
              </span>
            </div>

            <div className="p-3.5 bg-white">
              <span className="text-[11px] font-bold text-[#6B5B4E] block">فيزا ومحافظ إلكترونية</span>
              <span className="font-cairo font-extrabold text-base sm:text-lg text-[#231710]">
                {formatMoneyEgp(electronicTotal)} ج.م
              </span>
              {electronicTotal > 0 && (
                <span className="text-[10px] text-[#6B5B4E] block mt-0.5">
                  فيزا {formatMoneyEgp(activeShift.cardSales || activeShift.cardSalesTotal || 0)} • فودافون{' '}
                  {formatMoneyEgp(activeShift.vodafoneCashTotal)} • إنستا {formatMoneyEgp(activeShift.instapayTotal)}
                </span>
              )}
            </div>

            <div className="p-3.5 bg-white">
              <span className="text-[11px] font-bold text-[#6B5B4E] block">مصروفات ومرتجعات الدرج</span>
              <span className="font-cairo font-extrabold text-base sm:text-lg text-[#B91C1C]">
                -{formatMoneyEgp(outflowsTotal)} ج.م
              </span>
              {outflowsTotal > 0 && (
                <span className="text-[10px] text-[#6B5B4E] block mt-0.5">
                  مصروفات {formatMoneyEgp(activeShift.expensesTotal)} • مرتجعات{' '}
                  {formatMoneyEgp(activeShift.cashReturnsTotal || 0)}
                </span>
              )}
            </div>

            <div className="p-3.5 bg-[#FAF6F0]">
              <span className="text-[11px] font-extrabold text-[#231710] block">النقدية المتوقعة بالدرج</span>
              <span className="font-cairo font-black text-lg sm:text-xl text-[#231710]">
                {formatMoneyEgp(activeShift.expectedCashInDrawer)} ج.م
              </span>
              <span className="text-[10px] text-[#6B5B4E] block mt-0.5">الرصيد النقدي الفعلي بالدرج</span>
            </div>

            {canSeeProfits && typeof activeShift.totalNetProfit === 'number' ? (
              <div className="p-3.5 bg-emerald-50/60">
                <span className="text-[11px] font-extrabold text-[#166534] block">صافي الربح الفعلي</span>
                <span className="font-cairo font-black text-lg sm:text-xl text-[#166534]">
                  +{formatMoneyEgp(activeShift.totalNetProfit)} ج.م
                </span>
                <span className="text-[10px] text-[#6B5B4E] block mt-0.5">
                  إجمالي المبيعات: {formatMoneyEgp(activeShift.totalRevenue)} ج.م
                </span>
              </div>
            ) : (
              <div className="p-3.5 bg-white">
                <span className="text-[11px] font-bold text-[#6B5B4E] block">إجمالي مبيعات الوردية</span>
                <span className="font-cairo font-extrabold text-base sm:text-lg text-[#231710]">
                  {formatMoneyEgp(activeShift.totalRevenue)} ج.م
                </span>
              </div>
            )}
          </div>

          {extraBadges.length > 0 && (
            <div className="px-4 py-2.5 bg-[#FAF6F0]/70 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
              {extraBadges.map((b) => (
                <span
                  key={b.label}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-bold ${b.tone}`}
                >
                  <span className="opacity-80">{b.label}:</span>
                  <strong>{b.value}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
