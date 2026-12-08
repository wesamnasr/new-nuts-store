'use client';

import React, { useEffect, useState } from 'react';
import { Banknote, CheckCircle2, ShieldCheck, Unlock, UserCheck } from 'lucide-react';
import {
  defaultShiftPeriodByHour,
  FLOAT_QUICK_PRESETS,
  formatCleanStaffName,
  formatMoneyEgp,
  SHIFT_PERIOD_OPTIONS,
  type ShiftPeriodLabel,
} from './shift-drawer.helpers';

interface PosOpenShiftPanelProps {
  lockedCashierName: string;
  lockedCashierUsername: string;
  roleLabel?: string;
  canSeeProfits: boolean;
  suggestedOpeningFloat: number;
  posLoading: boolean;
  compact?: boolean;
  onOpenNewShift: (
    cashierName: string,
    shiftPeriod: ShiftPeriodLabel,
    openingCash: number,
    cupsOpeningCount?: number,
    packagingOpeningCounts?: Record<string, number>,
    credentials?: {
      employeeUsername?: string;
      employeePassword?: string;
      managerPin?: string;
      floatDifferenceReason?: 'returned_to_safe' | 'opening_shortage';
      notes?: string;
    }
  ) => Promise<void | { ok: boolean; error?: string }>;
  onOpenedSuccess?: () => void;
}

export default function PosOpenShiftPanel({
  lockedCashierName,
  lockedCashierUsername,
  roleLabel,
  canSeeProfits,
  suggestedOpeningFloat,
  posLoading,
  compact = false,
  onOpenNewShift,
  onOpenedSuccess,
}: PosOpenShiftPanelProps) {
  const [managerPin, setManagerPin] = useState('');
  const [floatDiffReason, setFloatDiffReason] = useState<'returned_to_safe' | 'opening_shortage'>(
    'returned_to_safe'
  );
  const [shiftPeriod, setShiftPeriod] = useState<ShiftPeriodLabel>(defaultShiftPeriodByHour);
  const [openingCashInput, setOpeningCashInput] = useState<string>(
    String(suggestedOpeningFloat > 0 ? suggestedOpeningFloat : 0)
  );
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (suggestedOpeningFloat > 0) {
      setOpeningCashInput((prev) =>
        prev === '' || prev === '0' ? String(suggestedOpeningFloat) : prev
      );
    }
  }, [suggestedOpeningFloat]);

  const parsedOpening =
    openingCashInput.trim() === '' ? NaN : Math.round(Number(openingCashInput) * 100) / 100;
  const isOpeningValid = Number.isFinite(parsedOpening) && parsedOpening >= 0;
  const openingCash = isOpeningValid ? parsedOpening : 0;

  const hasShortfall =
    suggestedOpeningFloat > 0 && isOpeningValid && openingCash < suggestedOpeningFloat;
  const shortfallAmt = hasShortfall
    ? Math.round((suggestedOpeningFloat - openingCash) * 100) / 100
    : 0;
  const cleanName = formatCleanStaffName(lockedCashierName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!isOpeningValid) {
      setErrorMsg('يرجى إدخال عهدة الدرج الافتتاحية (أدخل 0 إذا كان الدرج فارغاً)');
      return;
    }
    if (hasShortfall && !canSeeProfits && !managerPin.trim()) {
      setErrorMsg('فتح الوردية بمبلغ أقل من الفكّة المرحّلة يتطلب كود المدير السري');
      return;
    }

    const res = await onOpenNewShift(
      cleanName,
      shiftPeriod,
      openingCash,
      undefined,
      undefined,
      {
        employeeUsername: lockedCashierUsername || undefined,
        notes: notes.trim() || undefined,
        ...(hasShortfall
          ? {
              floatDifferenceReason: floatDiffReason,
              ...(canSeeProfits ? {} : { managerPin: managerPin.trim() }),
            }
          : {}),
      }
    );

    if (res && res.ok === false) {
      setErrorMsg(res.error || 'تعذر فتح الوردية — تحقق من البيانات وحاول مرة أخرى');
      return;
    }

    setManagerPin('');
    setNotes('');
    onOpenedSuccess?.();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`${
        compact ? 'max-w-lg my-4 sm:my-6' : 'max-w-xl'
      } mx-auto bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-md`}
    >
      {/* Clean Espresso Header */}
      <div className="bg-[#231710] text-[#FAF6F0] px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37] text-[#231710] flex items-center justify-center shrink-0">
            <Unlock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-cairo font-extrabold text-sm sm:text-base text-white">
              فتح وردية جديدة وبدء البيع
            </h3>
            <p className="text-[11px] text-[#FAF6F0]/75">
              تُفتح الوردية مباشرة بحسابك الحالي بمجرد تحديد عهدة الفكّة في الدرج
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Verified Logged-In User Identity */}
        <div className="bg-[#FAF6F0] border border-[#DEC9AF] rounded-xl p-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#231710] text-[#D4AF37] flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-[#6B5B4E] block">
                مسؤول الوردية (الحساب النشط):
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-extrabold text-[#231710] truncate">{cleanName}</span>
                {roleLabel && (
                  <span className="text-[10px] font-bold bg-white border border-[#E8E0D5] text-[#6B5B4E] px-1.5 py-0.5 rounded">
                    {roleLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 text-[#166534] border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{lockedCashierUsername ? `@${lockedCashierUsername}` : 'درج الكاشير'}</span>
          </span>
        </div>

        {/* Carried-Forward Float Banner (if previous shift left change in drawer) */}
        {suggestedOpeningFloat > 0 && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 tabular-nums">
            <span className="text-xs font-bold text-[#166534] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>فكّة مرحّلة بالدرج من الوردية السابقة:</span>
            </span>
            <button
              type="button"
              onClick={() => setOpeningCashInput(String(suggestedOpeningFloat))}
              className="px-2.5 py-1 rounded-lg bg-[#166534] text-white text-xs font-cairo font-extrabold cursor-pointer"
            >
              {formatMoneyEgp(suggestedOpeningFloat)} ج.م
            </button>
          </div>
        )}

        {/* Shift Period Touch Pills */}
        <div className="space-y-1.5">
          <label className="text-xs font-cairo font-extrabold text-[#231710] block">
            فترة الوردية:
          </label>
          <div className="grid grid-cols-3 gap-2">
            {SHIFT_PERIOD_OPTIONS.map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setShiftPeriod(period)}
                className={`min-h-[42px] rounded-xl text-xs font-cairo font-extrabold border cursor-pointer transition ${
                  shiftPeriod === period
                    ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                }`}
              >
                {period}
              </button>
            ))}
          </div>
        </div>

        {/* Opening Drawer Float Cash */}
        <div className="space-y-2 tabular-nums">
          <label className="text-xs font-cairo font-extrabold text-[#231710] flex items-center gap-1.5">
            <Banknote className="w-4 h-4 text-[#C88A4B]" />
            <span>عهدة الفكّة الافتتاحية الموجودة بالدرج الآن (ج.م):</span>
          </label>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            required
            value={openingCashInput}
            onChange={(e) => setOpeningCashInput(e.target.value.replace(/[^0-9.]/g, ''))}
            placeholder="0"
            className="w-full min-h-[48px] bg-[#FAF6F0] focus:bg-white border-2 border-[#C88A4B]/50 focus:border-[#231710] rounded-xl px-4 py-2 text-lg font-black text-right text-[#231710] outline-none"
          />
          <div className="grid grid-cols-5 gap-1.5">
            {FLOAT_QUICK_PRESETS.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setOpeningCashInput(String(val))}
                className={`min-h-[36px] rounded-xl text-xs font-bold border cursor-pointer transition ${
                  isOpeningValid && openingCash === val
                    ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B] font-extrabold'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                }`}
              >
                {val === 0 ? 'بدون (0)' : `${val} ج`}
              </button>
            ))}
          </div>
        </div>

        {/* Shortfall Guard ONLY if opening with less cash than previous shift carried forward */}
        {hasShortfall && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2 tabular-nums">
            <div className="text-xs font-bold text-amber-950">
              المبلغ الافتتاحي أقل من الفكّة المرحّلة بمقدار {formatMoneyEgp(shortfallAmt)} ج.م (المرحّل:{' '}
              {formatMoneyEgp(suggestedOpeningFloat)} ج.م)
            </div>
            <select
              value={floatDiffReason}
              onChange={(e) =>
                setFloatDiffReason(e.target.value as 'returned_to_safe' | 'opening_shortage')
              }
              className="w-full min-h-[38px] bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none"
            >
              <option value="returned_to_safe">تم رد الفرق للخزينة الرئيسية</option>
              <option value="opening_shortage">عجز تسليم بين الورديتين</option>
            </select>
            {!canSeeProfits && (
              <input
                type="password"
                inputMode="numeric"
                dir="ltr"
                required
                value={managerPin}
                onChange={(e) => setManagerPin(e.target.value)}
                placeholder="أدخل كود المدير السري للاعتماد..."
                className="w-full min-h-[40px] bg-white border border-amber-400 rounded-lg px-3 py-1.5 text-xs font-mono font-bold outline-none"
              />
            )}
          </div>
        )}

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="ملاحظة افتتاحية للوردية (اختياري)..."
          className="w-full min-h-[40px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-1.5 text-xs font-bold text-[#231710] outline-none"
        />

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-[#B91C1C] rounded-xl px-3.5 py-2.5 text-xs font-bold">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={posLoading || !isOpeningValid}
          className="w-full min-h-[48px] bg-[#D4AF37] hover:bg-[#c39e2b] disabled:opacity-40 text-[#231710] font-cairo font-extrabold text-sm py-3 rounded-xl cursor-pointer transition shadow-xs"
        >
          {posLoading ? 'جارٍ فتح الوردية...' : `فتح الوردية وبدء البيع فوراً — ${cleanName}`}
        </button>
      </div>
    </form>
  );
}
