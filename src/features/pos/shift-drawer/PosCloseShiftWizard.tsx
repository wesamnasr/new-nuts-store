'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Minus,
  Package,
  Plus,
} from 'lucide-react';
import type { PosShift } from '@/types/store';
import { PACKAGING_CATEGORY_SPECS } from '@/lib/packaging-custody';
import {
  BANKNOTE_DENOMINATIONS,
  formatCleanStaffName,
  formatMoneyEgp,
} from './shift-drawer.helpers';

interface PosCloseShiftWizardProps {
  activeShift: PosShift;
  canSeeProfits: boolean;
  isBlindCloseActive: boolean;
  isClosingOtherCashierShift: boolean;
  posLoading: boolean;
  onCloseShift: (
    actualClosingCash: number,
    notes?: string,
    cupsActualRemaining?: number,
    floatCarriedForward?: number,
    packagingActualCounts?: Record<string, number>,
    managerPin?: string
  ) => Promise<boolean | void>;
  onClosedSuccess?: () => void;
}

export default function PosCloseShiftWizard({
  activeShift,
  canSeeProfits,
  isBlindCloseActive,
  isClosingOtherCashierShift,
  posLoading,
  onCloseShift,
  onClosedSuccess,
}: PosCloseShiftWizardProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [closingPkgActual, setClosingPkgActual] = useState<Record<string, string>>({
    turkish_cup: '',
    espresso_cold_cup: '',
    snacks_cup: '',
    gift_box: '',
  });
  const [closingActualCashInput, setClosingActualCashInput] = useState<string>('');
  const [closingFloatCarryForward, setClosingFloatCarryForward] = useState<number>(0);
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [closeManagerPin, setCloseManagerPin] = useState<string>('');
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({
    200: 0,
    100: 0,
    50: 0,
    20: 0,
    10: 0,
    5: 0,
    1: 0,
  });

  useEffect(() => {
    setStep(1);
    setClosingActualCashInput('');
    setClosingFloatCarryForward(0);
    setClosingNotes('');
    setCloseManagerPin('');
    setDenomCounts({ 200: 0, 100: 0, 50: 0, 20: 0, 10: 0, 5: 0, 1: 0 });
    setClosingPkgActual({ turkish_cup: '', espresso_cold_cup: '', snacks_cup: '', gift_box: '' });
  }, [activeShift.id]);

  const hasTypedCash = closingActualCashInput.trim() !== '';
  const closingActualCash = hasTypedCash
    ? Math.max(0, Number(closingActualCashInput) || 0)
    : 0;

  const updateDenomCount = (bill: number, nextCount: number) => {
    const safeCount = Math.max(0, Math.round(nextCount) || 0);
    setDenomCounts((prev) => {
      const updated = { ...prev, [bill]: safeCount };
      const sum = Object.entries(updated).reduce(
        (acc, [k, v]) => acc + Number(k) * Number(v || 0),
        0
      );
      setClosingActualCashInput(sum > 0 ? String(sum) : '');
      return updated;
    });
  };

  const adjustPkgValue = (key: string, delta: number) => {
    setClosingPkgActual((prev) => {
      const curr = prev[key] === '' ? 0 : Math.max(0, Math.round(Number(prev[key]) || 0));
      const next = Math.max(0, curr + delta);
      return { ...prev, [key]: String(next) };
    });
  };

  const hasAnyPkgEntered = PACKAGING_CATEGORY_SPECS.some(
    (s) => closingPkgActual[s.key] !== undefined && closingPkgActual[s.key] !== ''
  );
  const derivedTotalCups =
    (Number(closingPkgActual.turkish_cup) || 0) +
    (Number(closingPkgActual.espresso_cold_cup) || 0) +
    (Number(closingPkgActual.snacks_cup) || 0);

  const isCupsTracked =
    (activeShift.cupsOpeningCount || 0) > 0 || (activeShift.cupsSoldCount || 0) > 0;
  const expectedClosingCups = Math.max(
    0,
    (activeShift.cupsOpeningCount || 0) - (activeShift.cupsSoldCount || 0)
  );
  const expectedCash = Math.round((activeShift.expectedCashInDrawer || 0) * 100) / 100;
  const cashDiff = Math.round((closingActualCash - expectedCash) * 100) / 100;
  const safeCarryForward = Math.max(0, Math.min(closingActualCash, closingFloatCarryForward));
  const netToMainSafe = Math.max(0, Math.round((closingActualCash - safeCarryForward) * 100) / 100);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPkgActual: Record<string, number> = {};
    for (const spec of PACKAGING_CATEGORY_SPECS) {
      const rawVal = closingPkgActual[spec.key];
      if (rawVal !== undefined && rawVal !== '') {
        parsedPkgActual[spec.key] = Math.max(0, Math.round(Number(rawVal) || 0));
      }
    }
    const closedOk = await onCloseShift(
      closingActualCash,
      closingNotes.trim() || undefined,
      hasAnyPkgEntered ? derivedTotalCups : undefined,
      safeCarryForward,
      hasAnyPkgEntered ? parsedPkgActual : undefined,
      isClosingOtherCashierShift ? closeManagerPin.trim() || undefined : undefined
    );
    if (closedOk !== false) {
      onClosedSuccess?.();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs"
    >
      {/* 2-Step Guided Stepper Header (UX Constitution §4.2) */}
      <div className="px-4 py-3 bg-[#FAF6F0] border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#B91C1C]" />
          <h3 className="font-cairo font-extrabold text-sm text-[#231710]">
            تقفيل الوردية وجرد الدرج ({activeShift.shiftNumber})
          </h3>
        </div>

        <div className="inline-flex items-center gap-1.5 bg-white border border-[#E8E0D5] rounded-xl p-1">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`px-3 py-1.5 rounded-lg text-xs font-cairo font-extrabold cursor-pointer transition ${
              step === 1 ? 'bg-[#231710] text-white' : 'text-[#6B5B4E] hover:text-[#231710]'
            }`}
          >
            ١. جرد الأكواب والعلب
          </button>
          <button
            type="button"
            onClick={() => setStep(2)}
            className={`px-3 py-1.5 rounded-lg text-xs font-cairo font-extrabold cursor-pointer transition ${
              step === 2 ? 'bg-[#231710] text-white' : 'text-[#6B5B4E] hover:text-[#231710]'
            }`}
          >
            ٢. عدّ النقدية وتوريد الخزينة
          </button>
        </div>
      </div>

      {step === 1 ? (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-cairo font-extrabold text-sm text-[#231710] flex items-center gap-1.5">
                <Package className="w-4 h-4 text-[#C88A4B]" />
                <span>الخطوة الأولى: جرد الأكواب والعلب الفارغة المتبقية على البار</span>
              </h4>
              <p className="text-xs text-[#6B5B4E] mt-0.5">
                أدخل العدد الفعلي المتبقي لكل نوع (أو اضغط التالي مباشرة إذا لم تكن هناك عهدة أكواب مسجلة).
              </p>
            </div>
            {!isBlindCloseActive && isCupsTracked && (
              <span className="px-3 py-1 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] text-xs font-bold text-[#231710] tabular-nums">
                بداية {activeShift.cupsOpeningCount || 0} • مباع {activeShift.cupsSoldCount || 0} • المتوقع{' '}
                {expectedClosingCups}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            {PACKAGING_CATEGORY_SPECS.map((spec) => {
              const pkgState = activeShift.packagingCounts?.[spec.key];
              return (
                <div
                  key={spec.key}
                  className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-cairo font-extrabold text-xs text-[#231710]">
                      {spec.shortLabel}
                    </span>
                    {!isBlindCloseActive && pkgState && (pkgState.opening > 0 || pkgState.sold > 0) && (
                      <span className="text-[11px] font-bold text-[#6B5B4E]">
                        متوقع: {pkgState.expected}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => adjustPkgValue(spec.key, -1)}
                      className="w-9 h-9 rounded-xl bg-white border border-[#E8E0D5] hover:bg-[#F3ECE1] flex items-center justify-center text-[#231710] cursor-pointer transition shrink-0"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={closingPkgActual[spec.key] ?? ''}
                      onChange={(e) =>
                        setClosingPkgActual((prev) => ({ ...prev, [spec.key]: e.target.value }))
                      }
                      placeholder="العدد الفعلي"
                      className="w-full min-h-[38px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-2 py-1 text-center text-sm font-extrabold outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => adjustPkgValue(spec.key, 1)}
                      className="w-9 h-9 rounded-xl bg-white border border-[#E8E0D5] hover:bg-[#F3ECE1] flex items-center justify-center text-[#231710] cursor-pointer transition shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E8E0D5]">
            <span className="text-xs font-bold text-[#6B5B4E] tabular-nums">
              {hasAnyPkgEntered
                ? `إجمالي الأكواب الفارغة المُدخلة: ${derivedTotalCups} كوب`
                : 'لم يتم إدخال جرد أكواب (اختياري عند عدم تفعيل عهدة البار)'}
            </span>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[44px] bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] font-cairo font-extrabold text-xs px-5 py-2.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <span>التالي: عدّ النقدية بالدرج</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Banknote Counter Helper (5 cols) */}
            <div className="lg:col-span-5 bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-4 space-y-3 tabular-nums">
              <div className="flex items-center justify-between">
                <span className="font-cairo font-extrabold text-xs text-[#231710] flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-[#C88A4B]" />
                  <span>آلة عدّ الفئات الورقية (تجمع تلقائياً)</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDenomCounts({ 200: 0, 100: 0, 50: 0, 20: 0, 10: 0, 5: 0, 1: 0 });
                    setClosingActualCashInput('');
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
                      className="bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-extrabold text-[#231710]">{bill} ج.م</span>
                      <input
                        type="number"
                        min={0}
                        value={count || ''}
                        placeholder="0"
                        onChange={(e) => updateDenomCount(bill, Number(e.target.value))}
                        className="w-16 bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2 py-1 text-center text-xs font-extrabold outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Actual Cash, Variance & Safe Handover Summary (7 cols) */}
            <div className="lg:col-span-7 space-y-3.5 tabular-nums">
              <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-cairo font-extrabold text-[#231710]">
                    النقدية الفعلية المعدودة في الدرج الآن (ج.م) *:
                  </label>
                  {!isBlindCloseActive && (
                    <button
                      type="button"
                      onClick={() => setClosingActualCashInput(String(expectedCash))}
                      className="px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] text-[11px] font-cairo font-extrabold cursor-pointer transition"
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
                  onChange={(e) => setClosingActualCashInput(e.target.value.replace(/[^0-9.]/g, ''))}
                  placeholder="عدّ النقدية في الدرج وأدخل الإجمالي هنا..."
                  className="w-full min-h-[48px] bg-white border-2 border-[#C88A4B]/50 focus:border-[#231710] rounded-xl px-3.5 py-2 text-lg font-black text-right text-[#231710] outline-none"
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
                            ? 'توجد زيادة في النقدية المعدودة:'
                            : 'يوجد عجز في النقدية المعدودة:'}
                      </span>
                    </span>
                    <strong className="font-cairo text-sm">
                      {cashDiff > 0 ? `+${formatMoneyEgp(cashDiff)}` : formatMoneyEgp(cashDiff)} ج.م
                    </strong>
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
                    value={closingFloatCarryForward || ''}
                    onChange={(e) =>
                      setClosingFloatCarryForward(Math.max(0, Number(e.target.value) || 0))
                    }
                    placeholder="0 ج.م"
                    className="w-full min-h-[40px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-sm font-extrabold outline-none"
                  />
                  <div className="flex items-center gap-1">
                    {[0, 200, 500, 1000].map((flt) => (
                      <button
                        key={flt}
                        type="button"
                        onClick={() => setClosingFloatCarryForward(Math.min(closingActualCash || flt, flt))}
                        className="flex-1 py-1 rounded-lg bg-white hover:bg-[#F3ECE1] border border-[#E8E0D5] text-[11px] font-bold text-[#231710] cursor-pointer transition"
                      >
                        {flt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-[#231710] text-[#FAF6F0] rounded-2xl p-3.5 flex flex-col justify-between">
                  <span className="text-[11px] text-[#FAF6F0]/75 font-bold">
                    الصافي المورّد للخزينة الرئيسية الآن:
                  </span>
                  <strong className="font-cairo font-black text-xl text-[#D4AF37] my-1">
                    {formatMoneyEgp(netToMainSafe)} ج.م
                  </strong>
                  <span className="text-[10px] text-[#FAF6F0]/70">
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E8E0D5]">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[44px] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs px-4 py-2.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <ChevronRight className="w-4 h-4" />
              <span>رجوع لجرد الأكواب</span>
            </button>

            <button
              type="submit"
              disabled={posLoading || !hasTypedCash}
              className="min-h-[46px] bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-40 text-white font-cairo font-extrabold text-xs sm:text-sm px-6 py-2.5 rounded-xl cursor-pointer transition"
            >
              اعتماد تقفيل الوردية وتوريد الخزينة
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
