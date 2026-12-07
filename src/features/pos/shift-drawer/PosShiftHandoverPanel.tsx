'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  Minus,
  Plus,
  UserCheck,
} from 'lucide-react';
import type { PosShift } from '@/types/store';
import {
  BANKNOTE_DENOMINATIONS,
  defaultShiftPeriodByHour,
  FLOAT_QUICK_PRESETS,
  formatCleanStaffName,
  formatMoneyEgp,
  SHIFT_PERIOD_OPTIONS,
  type ShiftPeriodLabel,
} from './shift-drawer.helpers';

interface PosShiftHandoverPanelProps {
  activeShift: PosShift;
  incomingCashierName: string;
  incomingCashierUsername: string;
  canSeeProfits: boolean;
  isBlindCloseActive: boolean;
  posLoading: boolean;
  compact?: boolean;
  onHandoverShift: (params: {
    actualClosingCash: number;
    floatCarriedForward: number;
    nextShiftPeriod: ShiftPeriodLabel;
    notes?: string;
    managerPin?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onHandoverSuccess?: () => void;
}

export default function PosShiftHandoverPanel({
  activeShift,
  incomingCashierName,
  incomingCashierUsername,
  canSeeProfits,
  isBlindCloseActive,
  posLoading,
  compact = false,
  onHandoverShift,
  onHandoverSuccess,
}: PosShiftHandoverPanelProps) {
  const [actualCashInput, setActualCashInput] = useState('');
  const [carryForwardFloat, setCarryForwardFloat] = useState<number>(0);
  const [nextPeriod, setNextPeriod] = useState<ShiftPeriodLabel>(defaultShiftPeriodByHour);
  const [notes, setNotes] = useState('');
  const [managerPin, setManagerPin] = useState('');
  const [showBillCounter, setShowBillCounter] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({});
  const [errorMsg, setErrorMsg] = useState('');

  const outgoingName = formatCleanStaffName(activeShift.cashierName);
  const incomingName = formatCleanStaffName(incomingCashierName);
  const isDifferentEmployee =
    Boolean(activeShift.cashierId) &&
    Boolean(incomingCashierUsername) &&
    (activeShift.cashierId || '').trim().toLowerCase() !== incomingCashierUsername.trim().toLowerCase();
  const requiresPin = isDifferentEmployee && !canSeeProfits;

  const hasTypedCash = actualCashInput.trim() !== '';
  const actualCash = hasTypedCash
    ? Math.max(0, Math.round((Number(actualCashInput) || 0) * 100) / 100)
    : 0;
  const expectedCash = Math.round((activeShift.expectedCashInDrawer || 0) * 100) / 100;
  const cashDiff = Math.round((actualCash - expectedCash) * 100) / 100;
  const safeCarryForward = Math.max(0, Math.min(actualCash, carryForwardFloat));
  const netToSafe = Math.max(0, Math.round((actualCash - safeCarryForward) * 100) / 100);

  const updateBillCount = (denom: number, count: number) => {
    const safe = Math.max(0, Math.round(count) || 0);
    setDenomCounts((prev) => {
      const next = { ...prev, [denom]: safe };
      const sum = Object.entries(next).reduce((acc, [k, v]) => acc + Number(k) * Number(v || 0), 0);
      setActualCashInput(String(Math.round(sum * 100) / 100));
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!hasTypedCash) {
      setErrorMsg('يرجى عدّ النقدية الموجودة بالدرج وإدخال المبلغ أولاً');
      return;
    }
    if (requiresPin && !managerPin.trim()) {
      setErrorMsg('تسليم وردية موظف آخر يتطلب إدخال كود المدير السري');
      return;
    }
    const res = await onHandoverShift({
      actualClosingCash: actualCash,
      floatCarriedForward: safeCarryForward,
      nextShiftPeriod: nextPeriod,
      notes: notes.trim() || undefined,
      managerPin: requiresPin ? managerPin.trim() : undefined,
    });
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر إتمام تسليم واستلام الوردية');
      return;
    }
    setManagerPin('');
    onHandoverSuccess?.();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`${
        compact ? 'max-w-xl my-4 sm:my-6' : 'max-w-2xl'
      } mx-auto bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-md`}
    >
      <div className="bg-[#231710] text-[#FAF6F0] px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37] text-[#231710] flex items-center justify-center shrink-0">
            <ArrowLeftRight className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-cairo font-extrabold text-sm sm:text-base text-white">
              تسليم واستلام الوردية في خطوة واحدة
            </h3>
            <p className="text-[11px] text-[#FAF6F0]/75">
              إقفال الوردية الحالية وتوريد الخزينة وفتح ورديتك الجديدة فوراً بالفكّة المستلمة
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-4 tabular-nums">
        {/* Outgoing -> Incoming Visual Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
            <span className="text-[10px] font-bold text-amber-900 block">١. إقفال الوردية الحالية:</span>
            <div className="font-cairo font-extrabold text-xs text-[#231710] mt-0.5">
              <span dir="ltr">{activeShift.shiftNumber}</span> • {outgoingName}
            </div>
            <span className="text-[10px] text-amber-800 block mt-0.5">{activeShift.shiftPeriod}</span>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold text-[#166534] block">٢. استلام وردية جديدة باسمك:</span>
              <div className="font-cairo font-extrabold text-xs text-[#231710] mt-0.5 flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5 text-[#166534]" />
                <span>{incomingName}</span>
              </div>
              {incomingCashierUsername && (
                <span dir="ltr" className="text-[10px] font-mono text-[#166534] block">
                  @{incomingCashierUsername}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Step A: Count Actual Drawer Cash */}
        <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-cairo font-extrabold text-[#231710]">
              النقدية الفعلية الموجودة بالدرج الآن (ج.م) *:
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowBillCounter((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F3ECE1] border border-[#E8E0D5] text-[11px] font-bold text-[#231710] inline-flex items-center gap-1 cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5 text-[#C88A4B]" />
                <span>{showBillCounter ? 'إخفاء عدّاد الفئات' : 'عدّاد الفئات'}</span>
              </button>
              {!isBlindCloseActive && (
                <button
                  type="button"
                  onClick={() => {
                    setDenomCounts({});
                    setActualCashInput(String(expectedCash));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] text-[11px] font-cairo font-extrabold cursor-pointer"
                >
                  مطابقة ({formatMoneyEgp(expectedCash)} ج.م)
                </button>
              )}
            </div>
          </div>

          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            required
            value={actualCashInput}
            onChange={(e) => {
              setDenomCounts({});
              setActualCashInput(e.target.value.replace(/[^0-9.]/g, ''));
            }}
            placeholder="أدخل إجمالي النقدية المعدودة في الدرج..."
            className="w-full min-h-[48px] bg-white border-2 border-[#C88A4B]/50 focus:border-[#231710] rounded-xl px-4 py-2 text-lg font-black text-right text-[#231710] outline-none"
          />

          {showBillCounter && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
              {BANKNOTE_DENOMINATIONS.map((bill) => {
                const cnt = denomCounts[bill] || 0;
                return (
                  <div
                    key={bill}
                    className="bg-white border border-[#E8E0D5] rounded-xl px-2 py-1.5 flex items-center justify-between gap-1"
                  >
                    <span className="text-[11px] font-extrabold text-[#231710]">{bill} ج</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateBillCount(bill, cnt - 1)}
                        className="w-6 h-6 rounded bg-[#FAF6F0] flex items-center justify-center text-[#231710] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-black">{cnt}</span>
                      <button
                        type="button"
                        onClick={() => updateBillCount(bill, cnt + 1)}
                        className="w-6 h-6 rounded bg-[#FAF6F0] flex items-center justify-center text-[#231710] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {!isBlindCloseActive && hasTypedCash && (
            <div
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between border ${
                cashDiff === 0
                  ? 'bg-emerald-50 border-emerald-200 text-[#166534]'
                  : cashDiff > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-[#B91C1C]'
              }`}
            >
              <span className="flex items-center gap-1.5">
                {cashDiff === 0 ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                <span>
                  {cashDiff === 0 ? 'مطابق تماماً للمتوقع' : cashDiff > 0 ? 'زيادة بالدرج:' : 'عجز بالدرج:'}
                </span>
              </span>
              <strong>{cashDiff > 0 ? `+${formatMoneyEgp(cashDiff)}` : formatMoneyEgp(cashDiff)} ج.م</strong>
            </div>
          )}
        </div>

        {/* Step B: Float Kept for Incoming Shift vs Net Sent to Main Safe */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-3.5 space-y-2">
            <label className="text-xs font-cairo font-extrabold text-[#231710] block">
              الفكّة المستلمة في ورديتك الجديدة (ج.م):
            </label>
            <input
              type="number"
              min={0}
              max={actualCash}
              value={safeCarryForward}
              onChange={(e) =>
                setCarryForwardFloat(Math.max(0, Math.min(actualCash, Number(e.target.value) || 0)))
              }
              className="w-full min-h-[40px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-sm font-extrabold outline-none"
            />
            <div className="flex items-center gap-1">
              {FLOAT_QUICK_PRESETS.map((flt) => {
                const capped = hasTypedCash ? Math.min(actualCash, flt) : flt;
                return (
                  <button
                    key={flt}
                    type="button"
                    onClick={() => setCarryForwardFloat(capped)}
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
              {formatMoneyEgp(netToSafe)} ج.م
            </strong>
            <span className="text-[10px] text-[#FAF6F0]/75">
              وتبدأ ورديتك بعهدة فكّة: {formatMoneyEgp(safeCarryForward)} ج.م
            </span>
          </div>
        </div>

        {/* Incoming Shift Period */}
        <div className="grid grid-cols-3 gap-2">
          {SHIFT_PERIOD_OPTIONS.map((period) => (
            <button
              key={period}
              type="button"
              onClick={() => setNextPeriod(period)}
              className={`min-h-[38px] rounded-xl text-xs font-cairo font-extrabold border cursor-pointer transition ${
                nextPeriod === period
                  ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
              }`}
            >
              {period}
            </button>
          ))}
        </div>

        {requiresPin && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-1.5">
            <label className="text-[11px] font-bold text-amber-950 block">
              أدخل كود المدير السري لاعتماد تقفيل وردية «{outgoingName}» *:
            </label>
            <input
              type="password"
              inputMode="numeric"
              dir="ltr"
              required
              value={managerPin}
              onChange={(e) => setManagerPin(e.target.value)}
              placeholder="كود المدير السري..."
              className="w-full min-h-[40px] bg-white border border-amber-400 rounded-lg px-3 py-1.5 text-xs font-mono font-bold outline-none"
            />
          </div>
        )}

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="ملاحظات التسليم أو سبب الفرق إن وجد (اختياري)..."
          className="w-full min-h-[38px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
        />

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-[#B91C1C] rounded-xl px-3.5 py-2.5 text-xs font-bold">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={posLoading || !hasTypedCash}
          className="w-full min-h-[48px] bg-[#D4AF37] hover:bg-[#c39e2b] disabled:opacity-40 text-[#231710] font-cairo font-extrabold text-sm py-3 rounded-xl cursor-pointer transition shadow-xs"
        >
          {posLoading ? 'جارٍ إقفال السابقة وفتح ورديتك...' : `تقفيل الوردية السابقة وبدء ورديتي — ${incomingName}`}
        </button>
      </div>
    </form>
  );
}
