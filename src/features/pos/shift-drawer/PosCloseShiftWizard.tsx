'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  Lock,
  Minus,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import type { PosShift } from '@/types/store';
import {
  BANKNOTE_DENOMINATIONS,
  defaultShiftPeriodByHour,
  FLOAT_QUICK_PRESETS,
  formatCleanStaffName,
  formatMoneyEgp,
  type ShiftPeriodLabel,
} from './shift-drawer.helpers';

interface PosCloseShiftWizardProps {
  activeShift: PosShift;
  canSeeProfits: boolean;
  isBlindCloseActive: boolean;
  isClosingOtherCashierShift: boolean;
  heldInvoicesCount?: number;
  unsettledRiderOrdersCount?: number;
  unsettledRiderCodAmount?: number;
  posLoading: boolean;
  onCloseShift: (
    actualClosingCash: number,
    notes?: string,
    cupsActualRemaining?: number,
    floatCarriedForward?: number,
    packagingActualCounts?: Record<string, number>,
    managerPin?: string
  ) => Promise<boolean | void>;
  onHandoverShift?: (params: {
    actualClosingCash: number;
    floatCarriedForward: number;
    nextShiftPeriod: ShiftPeriodLabel;
    notes?: string;
    managerPin?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onClosedSuccess?: () => void;
}

export default function PosCloseShiftWizard({
  activeShift,
  canSeeProfits,
  isBlindCloseActive,
  isClosingOtherCashierShift,
  heldInvoicesCount = 0,
  unsettledRiderOrdersCount = 0,
  unsettledRiderCodAmount = 0,
  posLoading,
  onCloseShift,
  onHandoverShift,
  onClosedSuccess,
}: PosCloseShiftWizardProps) {
  const [closingActualCashInput, setClosingActualCashInput] = useState<string>('');
  const [closingFloatCarryForward, setClosingFloatCarryForward] = useState<number>(0);
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [closeManagerPin, setCloseManagerPin] = useState<string>('');
  const [confirmingClose, setConfirmingClose] = useState<boolean>(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({});

  useEffect(() => {
    setClosingActualCashInput('');
    setClosingFloatCarryForward(0);
    setClosingNotes('');
    setCloseManagerPin('');
    setConfirmingClose(false);
    setDenomCounts({});
  }, [activeShift.id]);

  const hasTypedCash = closingActualCashInput.trim() !== '';
  const closingActualCash = hasTypedCash
    ? Math.max(0, Math.round((Number(closingActualCashInput) || 0) * 100) / 100)
    : 0;

  const updateDenomCount = (bill: number, nextCount: number) => {
    const safeCount = Math.max(0, Math.round(nextCount) || 0);
    setDenomCounts((prev) => {
      const updated = { ...prev, [bill]: safeCount };
      const sum = Object.entries(updated).reduce(
        (acc, [k, v]) => acc + Number(k) * Number(v || 0),
        0
      );
      setClosingActualCashInput(String(Math.round(sum * 100) / 100));
      setConfirmingClose(false);
      return updated;
    });
  };

  const expectedCash = Math.round((activeShift.expectedCashInDrawer || 0) * 100) / 100;
  const cashDiff = Math.round((closingActualCash - expectedCash) * 100) / 100;
  const safeCarryForward = Math.max(0, Math.min(closingActualCash, closingFloatCarryForward));
  const netToMainSafe = Math.max(
    0,
    Math.round((closingActualCash - safeCarryForward) * 100) / 100
  );
  const electronicTotal =
    (activeShift.cardSales || activeShift.cardSalesTotal || 0) +
    (activeShift.vodafoneCashTotal || 0) +
    (activeShift.instapayTotal || 0);

  const executeFinalCloseOnly = async () => {
    const closedOk = await onCloseShift(
      closingActualCash,
      closingNotes.trim() || undefined,
      undefined,
      safeCarryForward,
      undefined,
      isClosingOtherCashierShift ? closeManagerPin.trim() || undefined : undefined
    );
    if (closedOk !== false) {
      setConfirmingClose(false);
      onClosedSuccess?.();
    }
  };

  const executeCloseAndOpenNext = async () => {
    if (!onHandoverShift) return;
    const res = await onHandoverShift({
      actualClosingCash: closingActualCash,
      floatCarriedForward: safeCarryForward,
      nextShiftPeriod: defaultShiftPeriodByHour(),
      notes: closingNotes.trim() || undefined,
      managerPin: isClosingOtherCashierShift ? closeManagerPin.trim() || undefined : undefined,
    });
    if (res.ok) {
      setConfirmingClose(false);
    }
  };

  const handleReviewBeforeClose = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasTypedCash) return;
    if (isClosingOtherCashierShift && !canSeeProfits && !closeManagerPin.trim()) return;
    setConfirmingClose(true);
  };

  return (
    <form
      onSubmit={handleReviewBeforeClose}
      className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs"
    >
      {/* Clean Single-Step Header */}
      <div className="px-4 py-3 bg-[#FAF6F0] border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#B91C1C]" />
          <h3 className="font-cairo font-extrabold text-sm text-[#231710]">
            تقفيل الوردية وتوريد الخزينة (<span dir="ltr">{activeShift.shiftNumber}</span> —{' '}
            {formatCleanStaffName(activeShift.cashierName)})
          </h3>
        </div>
        <span className="text-[11px] font-bold text-[#6B5B4E]">
          عدّ النقدية الفعلية بالدرج وحدد الفكّة المتروكة للوردية القادمة
        </span>
      </div>

      <div className="p-5 space-y-4">
        {/* Operational Pre-Close Warnings (Held Invoices / Unsettled Rider COD) */}
        {(heldInvoicesCount > 0 || unsettledRiderOrdersCount > 0) && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-1 text-xs font-bold text-amber-950 tabular-nums">
            {heldInvoicesCount > 0 && (
              <div className="flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  تنبيه قبل الإغلاق: توجد {heldInvoicesCount} فاتورة معلّقة على الكاشير لم يتم إتمامها بعد.
                </span>
              </div>
            )}
            {unsettledRiderOrdersCount > 0 && (
              <div className="flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  تنبيه عهدة المناديب: توجد {unsettledRiderOrdersCount} طلبات توصيل بعهدة الطيارين (
                  {formatMoneyEgp(unsettledRiderCodAmount)} ج.م) لم تُسوَّ في الدرج بعد.
                </span>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Right Column (5 cols): Touch Banknote & Coin Calculator */}
          <div className="lg:col-span-5 bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-4 space-y-3 tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-cairo font-extrabold text-xs text-[#231710] flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-[#C88A4B]" />
                <span>آلة عدّ الفئات الورقية والمعدنية</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setDenomCounts({});
                  setClosingActualCashInput('');
                  setConfirmingClose(false);
                }}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-[#B91C1C] border border-[#E8E0D5] text-[11px] font-bold cursor-pointer transition"
              >
                تصفير العدّ
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {BANKNOTE_DENOMINATIONS.map((bill) => {
                const count = denomCounts[bill] || 0;
                return (
                  <div
                    key={bill}
                    className="bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-2 flex items-center justify-between gap-1.5"
                  >
                    <span className="text-xs font-extrabold text-[#231710] whitespace-nowrap">
                      {bill} ج
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateDenomCount(bill, count - 1)}
                        className="w-6 h-6 rounded-lg bg-[#FAF6F0] hover:bg-[#F3ECE1] flex items-center justify-center text-[#231710] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={count || ''}
                        placeholder="0"
                        onChange={(e) => updateDenomCount(bill, Number(e.target.value))}
                        className="w-11 bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-1 py-0.5 text-center text-xs font-extrabold outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => updateDenomCount(bill, count + 1)}
                        className="w-6 h-6 rounded-lg bg-[#FAF6F0] hover:bg-[#F3ECE1] flex items-center justify-center text-[#231710] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Left Column (7 cols): Actual Cash, Expenses/Electronic Recap & Treasury Transfer */}
          <div className="lg:col-span-7 space-y-3.5 tabular-nums">
            <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-cairo font-extrabold text-[#231710]">
                  النقدية الفعلية المعدودة في الدرج الآن (ج.م) *:
                </label>
                {!isBlindCloseActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setDenomCounts({});
                      setClosingActualCashInput(String(expectedCash));
                      setConfirmingClose(false);
                    }}
                    className="px-3 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] text-[11px] font-cairo font-extrabold cursor-pointer transition"
                  >
                    مطابقة مع المتوقع ({formatMoneyEgp(expectedCash)} ج.م)
                  </button>
                )}
              </div>

              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                required
                value={closingActualCashInput}
                onChange={(e) => {
                  setDenomCounts({});
                  setClosingActualCashInput(e.target.value.replace(/[^0-9.]/g, ''));
                  setConfirmingClose(false);
                }}
                placeholder="عدّ النقدية في الدرج وأدخل الإجمالي هنا..."
                className="w-full min-h-[48px] bg-white border-2 border-[#C88A4B]/50 focus:border-[#231710] rounded-xl px-4 py-2 text-lg font-black text-right text-[#231710] outline-none"
              />

              {!isBlindCloseActive && hasTypedCash && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-bold flex items-center justify-between border ${
                    cashDiff === 0
                      ? 'bg-emerald-50 border-emerald-200 text-[#166534]'
                      : cashDiff > 0
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-[#B91C1C]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {cashDiff === 0 ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                    <span>
                      {cashDiff === 0
                        ? 'الدرج مطابق تماماً للرصيد المتوقع'
                        : cashDiff > 0
                          ? 'زيادة في النقدية المعدودة:'
                          : 'عجز في النقدية المعدودة:'}
                    </span>
                  </span>
                  <strong className="font-cairo text-sm">
                    {cashDiff > 0 ? `+${formatMoneyEgp(cashDiff)}` : formatMoneyEgp(cashDiff)} ج.م
                  </strong>
                </div>
              )}

              {!isBlindCloseActive && (
                <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold text-[#6B5B4E]">
                  <span>عهدة البداية: {formatMoneyEgp(activeShift.openingCash)} ج</span>
                  <span>مبيعات كاش: +{formatMoneyEgp(activeShift.cashSalesTotal)} ج</span>
                  <span>مصروفات الدرج: -{formatMoneyEgp(activeShift.expensesTotal)} ج</span>
                  {electronicTotal > 0 && (
                    <span>مدفوعات إلكترونية: {formatMoneyEgp(electronicTotal)} ج</span>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-3.5 space-y-2">
                <label className="text-xs font-cairo font-extrabold text-[#231710] block">
                  الفكّة المتروكة بالدرج للوردية القادمة:
                </label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, closingActualCash)}
                  value={safeCarryForward}
                  onChange={(e) => {
                    setClosingFloatCarryForward(Math.max(0, Number(e.target.value) || 0));
                    setConfirmingClose(false);
                  }}
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-sm font-extrabold outline-none"
                />
                <div className="flex items-center gap-1">
                  {FLOAT_QUICK_PRESETS.map((flt) => {
                    const capped = hasTypedCash ? Math.min(closingActualCash, flt) : flt;
                    return (
                      <button
                        key={flt}
                        type="button"
                        onClick={() => {
                          setClosingFloatCarryForward(capped);
                          setConfirmingClose(false);
                        }}
                        className={`flex-1 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                          safeCarryForward === flt
                            ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B]'
                            : 'bg-white hover:bg-[#F3ECE1] border-[#E8E0D5] text-[#231710]'
                        }`}
                      >
                        {flt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#231710] text-[#FAF6F0] rounded-2xl p-3.5 flex flex-col justify-between">
                <span className="text-[11px] text-[#FAF6F0]/75 font-bold">
                  الصافي المورّد للخزينة الرئيسية الآن:
                </span>
                <strong className="font-cairo font-black text-xl text-[#D4AF37] my-1">
                  {formatMoneyEgp(netToMainSafe)} ج.م
                </strong>
                <span className="text-[10px] text-[#FAF6F0]/75">
                  متروك بالدرج كفكّة: {formatMoneyEgp(safeCarryForward)} ج.م
                </span>
              </div>
            </div>

            <input
              type="text"
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder="ملاحظات إقفال الوردية أو سبب الفرق إن وجد (اختياري)..."
              className="w-full min-h-[40px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold outline-none"
            />

            {isClosingOtherCashierShift && !canSeeProfits && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-1.5">
                <span className="text-[11px] font-bold text-amber-950 block">
                  الوردية مفتوحة باسم «{formatCleanStaffName(activeShift.cashierName)}» — أدخل كود المدير السري للاعتماد:
                </span>
                <input
                  type="password"
                  inputMode="numeric"
                  dir="ltr"
                  required
                  value={closeManagerPin}
                  onChange={(e) => setCloseManagerPin(e.target.value)}
                  placeholder="كود المدير السري..."
                  className="w-full min-h-[38px] bg-white border border-amber-400 rounded-lg px-3 py-1.5 text-xs font-mono font-bold outline-none"
                />
              </div>
            )}
          </div>
        </div>

        {/* Inline Final Confirmation Guard Before Irreversible Treasury & GL Posting */}
        {!confirmingClose ? (
          <div className="flex justify-end pt-3 border-t border-[#E8E0D5]">
            <button
              type="submit"
              disabled={posLoading || !hasTypedCash}
              className="min-h-[46px] bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-40 text-white font-cairo font-extrabold text-xs sm:text-sm px-6 py-2.5 rounded-xl cursor-pointer transition"
            >
              مراجعة واعتماد تقفيل الوردية
            </button>
          </div>
        ) : (
          <div className="bg-[#FAF6F0] border-2 border-[#C88A4B] rounded-2xl p-4 space-y-3 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-cairo font-extrabold text-[#231710]">
                تأكيد التقفيل النهائي للوردية (<span dir="ltr">{activeShift.shiftNumber}</span>):
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-[#231710]">
                <span>النقدية الفعلية: {formatMoneyEgp(closingActualCash)} ج.م</span>
                <span>•</span>
                <span>فكّة مرحّلة: {formatMoneyEgp(safeCarryForward)} ج.م</span>
                <span>•</span>
                <span className="text-[#166534] font-extrabold">
                  توريد الخزينة: {formatMoneyEgp(netToMainSafe)} ج.م
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={posLoading}
                onClick={() => setConfirmingClose(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-[#F3ECE1] border border-[#E8E0D5] text-xs font-cairo font-bold text-[#231710] cursor-pointer"
              >
                تراجع لتعديل العدّ
              </button>

              {onHandoverShift && (
                <button
                  type="button"
                  disabled={posLoading}
                  onClick={() => void executeCloseAndOpenNext()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] text-xs font-cairo font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>{posLoading ? 'جارٍ التنفيذ...' : 'تقفيل وبدء وردية جديدة فوراً'}</span>
                </button>
              )}

              <button
                type="button"
                disabled={posLoading}
                onClick={() => void executeFinalCloseOnly()}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-cairo font-extrabold cursor-pointer transition"
              >
                {posLoading ? 'جارٍ التقفيل...' : 'تأكيد إغلاق الوردية وطباعة التقرير'}
              </button>
            </div>
          </div>
        )}
      </div>
    </form>
  );
}
