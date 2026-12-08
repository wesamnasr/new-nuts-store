'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  X,
} from 'lucide-react';
import type { PosShift } from '@/types/store';
import {
  BANKNOTE_DENOMINATIONS,
  formatCleanStaffName,
  formatElapsedShiftDuration,
  formatMoneyEgp,
} from './shift-drawer.helpers';

interface PosCloseShiftModalProps {
  isOpen: boolean;
  activeShift: PosShift | null;
  currency: string;
  posLoading: boolean;
  heldInvoicesCount?: number;
  unsettledRiderOrdersCount?: number;
  unsettledRiderCodAmount?: number;
  onCloseModal: () => void;
  onConfirmCloseShift: (
    actualClosingCash: number,
    notes?: string,
    cupsActualRemaining?: number,
    floatCarriedForward?: number
  ) => Promise<boolean | void>;
}

const CARRY_FLOAT_PRESETS = [0, 100, 200, 300, 500] as const;

export default function PosCloseShiftModal({
  isOpen,
  activeShift,
  currency,
  posLoading,
  heldInvoicesCount = 0,
  unsettledRiderOrdersCount = 0,
  unsettledRiderCodAmount = 0,
  onCloseModal,
  onConfirmCloseShift,
}: PosCloseShiftModalProps) {
  const [actualCashInput, setActualCashInput] = useState('');
  const [floatCarriedInput, setFloatCarriedInput] = useState('0');
  const [notes, setNotes] = useState('');
  const [showDenomCalc, setShowDenomCalc] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen || !activeShift) return;
    setActualCashInput('');
    setFloatCarriedInput('0');
    setNotes('');
    setShowDenomCalc(false);
    setDenomCounts({});
    setErrorMsg('');
  }, [isOpen, activeShift?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !posLoading) {
        e.preventDefault();
        onCloseModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, posLoading, onCloseModal]);

  const summary = useMemo(() => {
    if (!activeShift) {
      return {
        openingCash: 0,
        cashSales: 0,
        extraCashIn: 0,
        expenses: 0,
        cashReturns: 0,
        cashDrops: 0,
        expectedCash: 0,
        electronicTotal: 0,
      };
    }
    const openingCash = Number(activeShift.openingCash ?? activeShift.startingCash ?? 0);
    const cashSales = Number(activeShift.cashSalesTotal ?? activeShift.cashSales ?? 0);
    const extraCashIn =
      Number(activeShift.riderCodSettledTotal || 0) +
      Number(activeShift.debtCollectionsCashTotal || 0) +
      Number(activeShift.cashTopupTotal || 0);
    const expenses = Number(activeShift.expensesTotal ?? activeShift.expenses ?? 0);
    const cashReturns = Number(activeShift.cashReturnsTotal || 0);
    const cashDrops = Number(activeShift.cashDropTotal || 0);
    const computedExpected = Math.max(
      0,
      Math.round((openingCash + cashSales + extraCashIn - expenses - cashReturns - cashDrops) * 100) / 100
    );
    const expectedCash = Number.isFinite(Number(activeShift.expectedCashInDrawer))
      ? Number(activeShift.expectedCashInDrawer)
      : computedExpected;
    const electronicTotal =
      Math.round(
        (Number(activeShift.cardSalesTotal ?? activeShift.cardSales ?? 0) +
          Number(activeShift.vodafoneCashTotal || 0) +
          Number(activeShift.instapayTotal || 0)) *
          100
      ) / 100;
    return {
      openingCash,
      cashSales,
      extraCashIn,
      expenses,
      cashReturns,
      cashDrops,
      expectedCash,
      electronicTotal,
    };
  }, [activeShift]);

  if (!isOpen || !activeShift) return null;

  const parsedActual =
    actualCashInput.trim() === '' ? NaN : Math.round(Number(actualCashInput) * 100) / 100;
  const hasValidActual = Number.isFinite(parsedActual) && parsedActual >= 0;
  const actualCash = hasValidActual ? parsedActual : 0;
  const variance = hasValidActual
    ? Math.round((actualCash - summary.expectedCash) * 100) / 100
    : 0;

  const rawFloat = Math.max(0, Math.round((Number(floatCarriedInput) || 0) * 100) / 100);
  const floatCarried = hasValidActual ? Math.min(actualCash, rawFloat) : rawFloat;
  const netToSafe = hasValidActual
    ? Math.max(0, Math.round((actualCash - floatCarried) * 100) / 100)
    : 0;

  const handleDenomChange = (denom: number, val: string) => {
    const clean = val.replace(/[^0-9]/g, '');
    const next = { ...denomCounts, [String(denom)]: clean };
    setDenomCounts(next);
    let sum = 0;
    for (const d of BANKNOTE_DENOMINATIONS) {
      sum += d * (Number(next[String(d)]) || 0);
    }
    setActualCashInput(String(Math.round(sum * 100) / 100));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!hasValidActual) {
      setErrorMsg('يرجى إدخال النقدية الفعلية المعدودة بالدرج أولاً (أدخل 0 إذا كان الدرج فارغاً)');
      return;
    }
    const ok = await onConfirmCloseShift(
      actualCash,
      notes.trim() || undefined,
      undefined,
      floatCarried
    );
    if (ok !== false) {
      onCloseModal();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !posLoading) onCloseModal();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-xl w-full border border-[#E8E0D5] shadow-2xl overflow-hidden max-h-[94vh] flex flex-col"
      >
        <div className="bg-[#B91C1C] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="font-cairo font-extrabold text-sm sm:text-base text-white truncate">
                إغلاق الوردية وتقفيل درج النقدية
              </h3>
              <p className="text-[11px] text-white/85 truncate">
                وردية {activeShift.shiftNumber} • فُتحت بواسطة {formatCleanStaffName(activeShift.cashierName)}
                {activeShift.openedAt ? ` • المدة: ${formatElapsedShiftDuration(activeShift.openedAt)}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={posLoading}
            onClick={onCloseModal}
            aria-label="إغلاق النافذة والعودة للبيع"
            className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          {(heldInvoicesCount > 0 || unsettledRiderOrdersCount > 0) && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2.5 text-xs text-amber-950 space-y-1">
              {heldInvoicesCount > 0 && (
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>تنبيه: توجد {heldInvoicesCount} فاتورة معلّقة لم تكتمل بعد.</span>
                </div>
              )}
              {unsettledRiderOrdersCount > 0 && (
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>
                    تنبيه: يوجد {unsettledRiderOrdersCount} طلب دليفري غير مسوّى ({formatMoneyEgp(unsettledRiderCodAmount)}{' '}
                    {currency}).
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Expected Drawer Cash Summary — Visible to BOTH Cashier and Manager */}
          <div className="bg-[#FAF6F0] border border-[#DEC9AF] rounded-xl p-3.5 space-y-2 tabular-nums">
            <div className="flex items-center justify-between text-xs font-cairo font-extrabold text-[#231710] border-b border-[#E8E0D5] pb-1.5">
              <span>ملخص حركة الدرج للوردية الحالية</span>
              <span className="text-[11px] text-[#6B5B4E]">
                عدد الفواتير: {activeShift.ordersCount || 0}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="bg-white rounded-lg px-2.5 py-1.5 border border-[#E8E0D5]">
                <span className="text-[10px] text-[#6B5B4E] block">عهدة البداية</span>
                <strong className="text-[#231710] font-extrabold">
                  {formatMoneyEgp(summary.openingCash)} {currency}
                </strong>
              </div>
              <div className="bg-white rounded-lg px-2.5 py-1.5 border border-[#E8E0D5]">
                <span className="text-[10px] text-[#6B5B4E] block">+ مبيعات الكاش</span>
                <strong className="text-emerald-700 font-extrabold">
                  +{formatMoneyEgp(summary.cashSales)} {currency}
                </strong>
              </div>
              <div className="bg-white rounded-lg px-2.5 py-1.5 border border-[#E8E0D5]">
                <span className="text-[10px] text-[#6B5B4E] block">- مصروفات الوردية</span>
                <strong className="text-rose-700 font-extrabold">
                  -{formatMoneyEgp(summary.expenses)} {currency}
                </strong>
              </div>
              {summary.extraCashIn > 0 && (
                <div className="bg-white rounded-lg px-2.5 py-1.5 border border-[#E8E0D5]">
                  <span className="text-[10px] text-[#6B5B4E] block">+ توريدات دليفري/ذمم</span>
                  <strong className="text-emerald-700 font-extrabold">
                    +{formatMoneyEgp(summary.extraCashIn)} {currency}
                  </strong>
                </div>
              )}
              {summary.cashReturns > 0 && (
                <div className="bg-white rounded-lg px-2.5 py-1.5 border border-[#E8E0D5]">
                  <span className="text-[10px] text-[#6B5B4E] block">- مرتجعات نقدية</span>
                  <strong className="text-rose-700 font-extrabold">
                    -{formatMoneyEgp(summary.cashReturns)} {currency}
                  </strong>
                </div>
              )}
              <div className="bg-white rounded-lg px-2.5 py-1.5 border border-[#E8E0D5]">
                <span className="text-[10px] text-[#6B5B4E] block">تحصيلات إلكترونية (للعلم)</span>
                <strong className="text-blue-700 font-extrabold">
                  {formatMoneyEgp(summary.electronicTotal)} {currency}
                </strong>
              </div>
            </div>

            <div className="bg-[#231710] text-[#FAF6F0] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-cairo font-bold">الرصيد النقدي المتوقع بالدرج الآن:</span>
              <span className="text-base font-black text-[#D4AF37]">
                {formatMoneyEgp(summary.expectedCash)} {currency}
              </span>
            </div>
          </div>

          {/* Counted Actual Cash Input */}
          <div className="space-y-2 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-cairo font-extrabold text-[#231710] flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-[#C88A4B]" />
                <span>النقدية الفعلية المعدودة بالدرج (ج.م):</span>
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActualCashInput(String(summary.expectedCash))}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-cairo font-bold cursor-pointer"
                >
                  مطابق للمتوقع ({formatMoneyEgp(summary.expectedCash)})
                </button>
                <button
                  type="button"
                  onClick={() => setShowDenomCalc((v) => !v)}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-cairo font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Calculator className="w-3 h-3" />
                  <span>عدّ الفئات</span>
                  {showDenomCalc ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
            </div>

            {showDenomCalc && (
              <div className="grid grid-cols-4 gap-1.5 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                {BANKNOTE_DENOMINATIONS.map((d) => (
                  <div key={d} className="bg-white border border-slate-200 rounded-lg px-2 py-1">
                    <span className="text-[10px] font-bold text-slate-500 block" dir="ltr">
                      {d} {currency} ×
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      value={denomCounts[String(d)] || ''}
                      onChange={(e) => handleDenomChange(d, e.target.value)}
                      placeholder="0"
                      className="w-full text-xs font-extrabold text-slate-900 outline-none text-center"
                    />
                  </div>
                ))}
              </div>
            )}

            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              required
              autoFocus
              value={actualCashInput}
              onChange={(e) => setActualCashInput(e.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="أدخل المبلغ الفعلي الموجود بالدرج..."
              className="w-full min-h-[46px] bg-[#FAF6F0] focus:bg-white border-2 border-[#C88A4B]/60 focus:border-[#231710] rounded-xl px-4 py-2 text-lg font-black text-right text-[#231710] outline-none"
            />

            {hasValidActual && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-cairo font-extrabold flex items-center justify-between border ${
                  Math.abs(variance) < 0.01
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : variance > 0
                      ? 'bg-blue-50 text-blue-900 border-blue-200'
                      : 'bg-rose-50 text-rose-900 border-rose-200'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {Math.abs(variance) < 0.01
                      ? 'الجرد مطابق تماماً للرصيد المتوقع'
                      : variance > 0
                        ? 'فائض نقدي بالدرج عن المتوقع'
                        : 'عجز نقدي بالدرج عن المتوقع'}
                  </span>
                </span>
                <span dir="ltr">
                  {variance > 0 ? `+${formatMoneyEgp(variance)}` : formatMoneyEgp(variance)} {currency}
                </span>
              </div>
            )}
          </div>

          {/* Carried-Forward Float & Net Safe Deposit */}
          <div className="space-y-2 tabular-nums">
            <label className="text-xs font-cairo font-extrabold text-[#231710] block">
              الفكّة المتروكة بالدرج للوردية القادمة (ج.م):
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={floatCarriedInput}
                onChange={(e) => setFloatCarriedInput(e.target.value.replace(/[^0-9.]/g, ''))}
                placeholder="0"
                className="w-28 min-h-[38px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-sm font-black text-right text-[#231710] outline-none"
              />
              {CARRY_FLOAT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setFloatCarriedInput(String(preset))}
                  className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-bold border cursor-pointer transition ${
                    rawFloat === preset
                      ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B] font-extrabold'
                      : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                  }`}
                >
                  {preset === 0 ? 'تصفير (0)' : `${preset} ج`}
                </button>
              ))}
            </div>

            {hasValidActual && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2 flex items-center justify-between text-xs font-cairo font-extrabold text-emerald-950">
                <span>صافي المبلغ المورّد للخزينة الرئيسية:</span>
                <span className="text-sm">
                  {formatMoneyEgp(netToSafe)} {currency}
                </span>
              </div>
            )}
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظات تقفيل الوردية (اختياري)..."
            className="w-full min-h-[40px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-1.5 text-xs font-bold text-[#231710] outline-none"
          />

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-[#B91C1C] rounded-xl px-3.5 py-2 text-xs font-bold">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="bg-[#FAF6F0] border-t border-[#E8E0D5] px-4 sm:px-5 py-3 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={posLoading}
            onClick={onCloseModal}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-[#231710] border border-[#E8E0D5] text-xs font-cairo font-bold cursor-pointer transition"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={posLoading || !hasValidActual}
            className="min-h-[42px] flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-40 text-white text-xs sm:text-sm font-cairo font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>{posLoading ? 'جارٍ إغلاق الوردية...' : 'إغلاق الوردية وتوريد الخزينة'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
