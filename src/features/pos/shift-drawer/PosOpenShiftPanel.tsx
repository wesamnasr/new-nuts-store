'use client';

import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, KeyRound, Package, Unlock, UserCheck } from 'lucide-react';
import { PACKAGING_CATEGORY_SPECS } from '@/lib/packaging-custody';
import {
  defaultShiftPeriodByHour,
  formatCleanStaffName,
  formatMoneyEgp,
  SHIFT_PERIOD_OPTIONS,
  type ShiftPeriodLabel,
} from './shift-drawer.helpers';

interface PosOpenShiftPanelProps {
  registerName?: string;
  lockedCashierName: string;
  lockedCashierUsername: string;
  canSeeProfits: boolean;
  suggestedOpeningFloat: number;
  requireEmployeeCredentials: boolean;
  posLoading: boolean;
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
    }
  ) => Promise<void | { ok: boolean; error?: string }>;
  onOpenedSuccess?: () => void;
}

export default function PosOpenShiftPanel({
  registerName,
  lockedCashierName,
  lockedCashierUsername,
  canSeeProfits,
  suggestedOpeningFloat,
  requireEmployeeCredentials,
  posLoading,
  onOpenNewShift,
  onOpenedSuccess,
}: PosOpenShiftPanelProps) {
  const [empPassword, setEmpPassword] = useState('');
  const [managerPin, setManagerPin] = useState('');
  const [floatDiffReason, setFloatDiffReason] = useState<'returned_to_safe' | 'opening_shortage'>(
    'returned_to_safe'
  );
  const [shiftPeriod, setShiftPeriod] = useState<ShiftPeriodLabel>(defaultShiftPeriodByHour);
  const [openingCash, setOpeningCash] = useState<number>(
    suggestedOpeningFloat > 0 ? suggestedOpeningFloat : 0
  );
  const [showPackagingCustody, setShowPackagingCustody] = useState(false);
  const [pkgOpening, setPkgOpening] = useState<Record<string, number>>({
    turkish_cup: 0,
    espresso_cold_cup: 0,
    snacks_cup: 0,
    gift_box: 0,
  });
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (suggestedOpeningFloat > 0) {
      setOpeningCash(suggestedOpeningFloat);
    }
  }, [suggestedOpeningFloat]);

  const hasShortfall =
    suggestedOpeningFloat > 0 &&
    Number.isFinite(openingCash) &&
    openingCash >= 0 &&
    openingCash < suggestedOpeningFloat;
  const shortfallAmt = hasShortfall
    ? Math.round((suggestedOpeningFloat - openingCash) * 100) / 100
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const hasPkg = Object.values(pkgOpening).some((v) => v > 0);
    const totalCups =
      (pkgOpening.turkish_cup || 0) +
      (pkgOpening.espresso_cold_cup || 0) +
      (pkgOpening.snacks_cup || 0);

    const res = await onOpenNewShift(
      formatCleanStaffName(lockedCashierName),
      shiftPeriod,
      Math.max(0, Number(openingCash) || 0),
      totalCups > 0 ? totalCups : undefined,
      hasPkg ? pkgOpening : undefined,
      {
        employeeUsername: lockedCashierUsername || undefined,
        employeePassword: empPassword,
        ...(hasShortfall
          ? {
              floatDifferenceReason: floatDiffReason,
              ...(canSeeProfits ? {} : { managerPin: managerPin.trim() }),
            }
          : {}),
      }
    );

    if (res && res.ok === false) {
      setErrorMsg(res.error || 'تعذر فتح الوردية — تحقق من كلمة المرور والمبلغ الافتتاحي');
      return;
    }

    setEmpPassword('');
    setManagerPin('');
    setPkgOpening({ turkish_cup: 0, espresso_cold_cup: 0, snacks_cup: 0, gift_box: 0 });
    onOpenedSuccess?.();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-2xl mx-auto bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs"
    >
      <div className="bg-[#231710] text-[#FAF6F0] px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37] text-[#231710] flex items-center justify-center shrink-0">
            <Unlock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-cairo font-extrabold text-sm sm:text-base text-white">
              فتح وردية عمل جديدة {registerName ? `(${registerName})` : ''}
            </h3>
            <p className="text-[11px] text-[#FAF6F0]/75">
              استلم عهدة الدرج الآن لبدء إصدار فواتير البيع وتوثيق الحركات النقدية
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Logged-In Cashier Identity */}
        <div className="bg-[#FAF6F0] border border-[#DEC9AF] rounded-xl p-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#231710] text-[#D4AF37] flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-[#6B5B4E] block">
                الموظف المستلم للوردية:
              </span>
              <span className="text-xs font-extrabold text-[#231710] truncate block">
                {formatCleanStaffName(lockedCashierName)}
              </span>
            </div>
          </div>
          {lockedCashierUsername && (
            <span
              dir="ltr"
              className="text-[11px] font-mono font-bold bg-white border border-[#E8E0D5] text-[#231710] px-2.5 py-1 rounded-lg shrink-0"
            >
              @{lockedCashierUsername}
            </span>
          )}
        </div>

        {/* Period Touch Buttons */}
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

        {/* Opening Cash & Password */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
          <div className="space-y-1.5">
            <label className="text-xs font-cairo font-extrabold text-[#231710] block">
              عهدة الفكّة الافتتاحية بالدرج (ج.م):
            </label>
            <input
              type="number"
              min={0}
              value={openingCash}
              onChange={(e) => setOpeningCash(Math.max(0, Number(e.target.value) || 0))}
              className="w-full min-h-[44px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2 text-sm font-black outline-none"
            />
            <div className="flex items-center gap-1">
              {[0, 200, 500, 1000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOpeningCash(val)}
                  className={`flex-1 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                    openingCash === val
                      ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B]'
                      : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {requireEmployeeCredentials && (
            <div className="space-y-1.5">
              <label className="text-xs font-cairo font-extrabold text-[#231710] flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5 text-[#C88A4B]" />
                <span>كلمة مرور حسابك للتأكيد *:</span>
              </label>
              <input
                type="password"
                dir="ltr"
                required
                autoComplete="current-password"
                value={empPassword}
                onChange={(e) => setEmpPassword(e.target.value)}
                placeholder="أدخل كلمة المرور..."
                className="w-full min-h-[44px] bg-[#FAF6F0] focus:bg-white border-2 border-[#C88A4B]/50 focus:border-[#231710] rounded-xl px-3.5 py-2 text-xs font-mono font-bold outline-none"
              />
            </div>
          )}
        </div>

        {/* Shortfall Guard */}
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
                placeholder="كود المدير السري للاعتماد..."
                className="w-full min-h-[38px] bg-white border border-amber-400 rounded-lg px-3 py-1.5 text-xs font-mono font-bold outline-none"
              />
            )}
          </div>
        )}

        {/* Collapsible Optional Bar Cups Custody */}
        <div className="border border-[#E8E0D5] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPackagingCustody((v) => !v)}
            className="w-full px-3.5 py-2.5 bg-[#FAF6F0] hover:bg-[#F3ECE1] flex items-center justify-between text-xs font-cairo font-bold text-[#231710] cursor-pointer transition"
          >
            <span className="flex items-center gap-1.5">
              <Package className="w-4 h-4 text-[#C88A4B]" />
              <span>تسجيل عهدة الأكواب والعلب الفارغة أول الوردية (اختياري)</span>
            </span>
            {showPackagingCustody ? (
              <ChevronUp className="w-4 h-4 text-[#6B5B4E]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#6B5B4E]" />
            )}
          </button>

          {showPackagingCustody && (
            <div className="p-3 bg-white grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
              {PACKAGING_CATEGORY_SPECS.map((spec) => (
                <div
                  key={spec.key}
                  className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-2 space-y-1"
                >
                  <span className="text-[11px] font-bold text-[#231710] block">{spec.shortLabel}</span>
                  <input
                    type="number"
                    min={0}
                    value={pkgOpening[spec.key] || ''}
                    onChange={(e) =>
                      setPkgOpening((prev) => ({
                        ...prev,
                        [spec.key]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                      }))
                    }
                    placeholder="0"
                    className="w-full min-h-[34px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2 py-1 text-center text-xs font-extrabold outline-none"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-[#B91C1C] rounded-xl px-3.5 py-2.5 text-xs font-bold">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={posLoading}
          className="w-full min-h-[46px] bg-[#D4AF37] hover:bg-[#c39e2b] disabled:opacity-40 text-[#231710] font-cairo font-extrabold text-sm py-3 rounded-xl cursor-pointer transition"
        >
          تأكيد وفتح الوردية الآن
        </button>
      </div>
    </form>
  );
}
