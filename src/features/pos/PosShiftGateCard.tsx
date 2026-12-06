'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Lock, RefreshCw, ShieldCheck, UserCheck, WifiOff, X } from 'lucide-react';
import type { AdminRole } from '@/types/store';

interface PosOfflineBannerProps {
  isOnline: boolean;
  offlineQueueCount: number;
  isSyncingOffline: boolean;
  syncProgressText?: string;
  onSyncNow: () => void;
  onDismiss: () => void;
}

export function PosOfflineBanner({
  isOnline,
  offlineQueueCount,
  isSyncingOffline,
  syncProgressText,
  onSyncNow,
  onDismiss,
}: PosOfflineBannerProps) {
  return (
    <div className="bg-amber-50/95 text-amber-950 rounded-xl px-3 py-1.5 border border-amber-200 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span className="font-cairo font-bold text-[11px] sm:text-xs text-amber-950 truncate">
          {!isOnline
            ? `وضع أوفلاين نشط — الورديات والبيع والمصروفات والمرتجعات والطباعة تعمل بالكامل محلياً${
                offlineQueueCount > 0 ? ` (${offlineQueueCount} عملية محفوظة للمزامنة التلقائية)` : ''
              }`
            : `طابور المزامنة السحابية: ${offlineQueueCount} عملية محلية (ورديات / فواتير / مصروفات / مرتجعات) بانتظار الرفع`}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {offlineQueueCount > 0 && (
          <button
            type="button"
            disabled={isSyncingOffline}
            onClick={onSyncNow}
            className="min-h-[28px] bg-[#231710] text-white hover:bg-[#3A271C] font-cairo font-bold text-[11px] px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3 h-3 ${isSyncingOffline ? 'animate-spin' : ''}`} />
            <span>
              {isSyncingOffline
                ? syncProgressText || 'جارٍ المزامنة...'
                : `مزامنة الآن (${offlineQueueCount})`}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          title="إخفاء شريط وضع الأوفلاين لتوسيع مساحة الشاشة"
          className="p-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 cursor-pointer transition"
          aria-label="إغلاق تنبيه الأوفلاين"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

const ROLE_LABELS_AR: Record<string, string> = {
  super_admin: 'المدير العام',
  admin: 'مدير النظام',
  accountant: 'المحاسب المالي',
  cashier: 'كاشير نقطة البيع',
  supplier: 'المشتريات والتوريد',
  delivery_rider: 'مندوب التوصيل',
};

function defaultShiftPeriodByHour(): 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل' {
  const hour = new Date().getHours();
  return hour >= 15 ? 'الوردية المسائية' : 'الوردية الصباحية';
}

interface PosShiftGateCardProps {
  currency: string;
  posStaffDisplayName: string;
  posStaffUsername: string;
  posRole: AdminRole;
  selectedRegisterName?: string;
  suggestedOpeningFloat: number;
  posLoading: boolean;
  activeShiftOwnerConflict?: { shiftNumber: string; cashierName: string } | null;
  onGoToCloseOtherShift?: () => void;
  onOpenNewShift: (
    cashierName: string,
    shiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل',
    openingCash: number,
    cupsOpeningCount?: number,
    packagingOpeningCounts?: Record<string, number>,
    credentials?: {
      employeeUsername?: string;
      employeePassword?: string;
      managerPin?: string;
      floatDifferenceReason?: 'returned_to_safe' | 'opening_shortage';
    }
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function PosShiftGateCard({
  currency,
  posStaffDisplayName,
  posStaffUsername,
  posRole,
  selectedRegisterName,
  suggestedOpeningFloat,
  posLoading,
  activeShiftOwnerConflict,
  onGoToCloseOtherShift,
  onOpenNewShift,
}: PosShiftGateCardProps) {
  const [gateEmpPassword, setGateEmpPassword] = useState<string>('');
  const [gateManagerPin, setGateManagerPin] = useState<string>('');
  const [gateFloatDiffReason, setGateFloatDiffReason] = useState<'returned_to_safe' | 'opening_shortage'>('returned_to_safe');
  const [gateOpeningCash, setGateOpeningCash] = useState<string>(
    suggestedOpeningFloat > 0 ? String(suggestedOpeningFloat) : ''
  );
  const [gateShiftPeriod, setGateShiftPeriod] = useState<
    'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل'
  >(defaultShiftPeriodByHour);
  const [gateError, setGateError] = useState<string>('');

  useEffect(() => {
    if (suggestedOpeningFloat > 0) {
      setGateOpeningCash((prev) => (prev === '' || prev === '0' ? String(suggestedOpeningFloat) : prev));
    }
  }, [suggestedOpeningFloat]);

  const resolvedName = (posStaffDisplayName || posStaffUsername || 'الموظف الحالي').trim();
  const resolvedUsername = (posStaffUsername || '').trim();
  const roleLabel = ROLE_LABELS_AR[posRole] || 'موظف النظام';
  const isAdminRole = posRole === 'super_admin' || posRole === 'admin';
  const parsedGateOpening = gateOpeningCash.trim() === '' ? NaN : Number(gateOpeningCash);
  const hasGateFloatShortfall =
    suggestedOpeningFloat > 0 &&
    Number.isFinite(parsedGateOpening) &&
    parsedGateOpening >= 0 &&
    parsedGateOpening < suggestedOpeningFloat;
  const gateFloatShortfallAmt = hasGateFloatShortfall
    ? Math.round((suggestedOpeningFloat - parsedGateOpening) * 100) / 100
    : 0;

  if (activeShiftOwnerConflict) {
    return (
      <div className="max-w-md mx-auto my-8 bg-white rounded-2xl border-2 border-amber-300 shadow-lg p-6 space-y-4">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="font-cairo font-black text-lg text-[#231710]">
            توجد وردية مفتوحة باسم موظف آخر
          </h2>
          <p className="text-xs text-[#6B5A4E] leading-relaxed">
            الوردية الحالية رقم <strong dir="ltr">{activeShiftOwnerConflict.shiftNumber}</strong> مفتوحة
            باسم <strong className="text-[#231710]">«{activeShiftOwnerConflict.cashierName}»</strong>.
            لا يُسمح بالبيع بحسابك (<strong className="text-[#231710]">{resolvedName}</strong>) قبل
            تقفيل الوردية الحالية وفتح وردية جديدة باسمك.
          </p>
        </div>

        {onGoToCloseOtherShift && (
          <button
            type="button"
            onClick={onGoToCloseOtherShift}
            className="w-full min-h-[46px] px-4 py-2.5 bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-extrabold text-sm rounded-xl cursor-pointer transition"
          >
            الانتقال لتقفيل وردية «{activeShiftOwnerConflict.cashierName}» وفتح ورديتي
          </button>
        )}
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    const trimmedOpening = gateOpeningCash.trim();
    const numericOpening = trimmedOpening === '' ? NaN : Number(trimmedOpening);
    if (!Number.isFinite(numericOpening) || numericOpening < 0) {
      setGateError('يرجى إدخال المبلغ الافتتاحي بالدرج (أدخل 0 إذا كان الدرج فارغاً)');
      return;
    }
    if (!gateEmpPassword.trim()) {
      setGateError('يرجى إدخال كلمة سر حسابك للتحقق وفتح الوردية');
      return;
    }
    if (hasGateFloatShortfall && !isAdminRole && !gateManagerPin.trim()) {
      setGateError('فتح وردية بمبلغ أقل من الفكة المرحّلة يتطلب إدخال كود المدير السري');
      return;
    }
    const res = await onOpenNewShift(
      resolvedName,
      gateShiftPeriod,
      Math.round(numericOpening * 100) / 100,
      0,
      undefined,
      {
        employeeUsername: resolvedUsername || undefined,
        employeePassword: gateEmpPassword,
        ...(hasGateFloatShortfall
          ? {
              floatDifferenceReason: gateFloatDiffReason,
              ...(isAdminRole ? {} : { managerPin: gateManagerPin.trim() }),
            }
          : {}),
      }
    );
    if (res?.ok) {
      setGateEmpPassword('');
      setGateManagerPin('');
      setGateFloatDiffReason('returned_to_safe');
      setGateError('');
    } else if (res?.error) {
      setGateError(res.error);
    }
  };

  return (
    <div className="max-w-md mx-auto my-6 sm:my-8 bg-white rounded-2xl border border-[#E8E0D5] shadow-xl p-6 space-y-4">
      <div className="text-center space-y-1.5">
        <div className="w-12 h-12 rounded-2xl bg-[#FAF6F0] border border-[#DEC9AF] text-[#9A6836] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="font-cairo font-black text-lg text-[#231710]">
          افتح ورديتك للبدء في البيع
        </h2>
        <p className="text-xs text-[#6B5A4E] leading-relaxed">
          نظام الورديات الإلزامي مفعّل — لا يمكن إصدار أي فاتورة قبل فتح وردية باسم الحساب المسجّل دخوله وإدخال المبلغ الافتتاحي وكلمة السر.
        </p>
      </div>

      {/* Locked Logged-In Employee Identity Card */}
      <div className="bg-[#FAF6F0] border border-[#DEC9AF] rounded-xl p-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#231710] text-[#D4AF37] flex items-center justify-center shrink-0">
            <UserCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#231710] truncate">{resolvedName}</div>
            <div className="text-[11px] text-[#6B5A4E] flex items-center gap-1.5 flex-wrap">
              <span className="font-bold">{roleLabel}</span>
              {resolvedUsername && (
                <span dir="ltr" className="font-mono text-[10px] bg-white border border-[#E8E0D5] px-1.5 py-0.2 rounded">
                  @{resolvedUsername}
                </span>
              )}
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1 rounded-lg shrink-0">
          <ShieldCheck className="w-3 h-3" />
          <span>{selectedRegisterName || 'ماكينة الكاشير'}</span>
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1">
              المبلغ الافتتاحي بالدرج ({currency}) *
            </label>
            <input
              type="number"
              required
              min={0}
              step="any"
              value={gateOpeningCash}
              onChange={(e) => setGateOpeningCash(e.target.value)}
              placeholder="مثال: 500 أو 0"
              className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#DEC9AF] focus:border-[#231710] rounded-xl px-3 py-2 text-sm font-extrabold tabular-nums text-[#231710] outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1">فترة الوردية</label>
            <select
              value={gateShiftPeriod}
              onChange={(e) =>
                setGateShiftPeriod(
                  e.target.value as 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل'
                )
              }
              className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#DEC9AF] focus:border-[#231710] rounded-xl px-2.5 py-2 text-xs font-bold text-[#231710] outline-none"
            >
              <option value="الوردية الصباحية">الوردية الصباحية</option>
              <option value="الوردية المسائية">الوردية المسائية</option>
              <option value="وردية اليوم الكامل">وردية اليوم الكامل</option>
            </select>
          </div>
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-bold text-[#231710] mb-1">
            <KeyRound className="w-3.5 h-3.5 text-[#9A6836]" />
            <span>كلمة سر حسابك لتأكيد فتح الوردية *</span>
          </label>
          <input
            type="password"
            required
            dir="ltr"
            autoComplete="current-password"
            value={gateEmpPassword}
            onChange={(e) => setGateEmpPassword(e.target.value)}
            placeholder="أدخل كلمة المرور الخاصة بك..."
            className="w-full min-h-[44px] bg-[#FAF6F0] focus:bg-white border-2 border-[#9A6836]/60 focus:border-[#231710] rounded-xl px-3.5 py-2 text-sm font-mono font-bold text-[#231710] outline-none"
          />
        </div>

        {hasGateFloatShortfall && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2">
            <div className="text-[11px] font-bold text-amber-900">
              المبلغ الافتتاحي أقل من الفكة المرحّلة من الوردية السابقة بمقدار{' '}
              <span className="tabular-nums">{gateFloatShortfallAmt} {currency}</span> (مرحّل {suggestedOpeningFloat} {currency})
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">سبب فرق الفكة:</label>
              <select
                value={gateFloatDiffReason}
                onChange={(e) => setGateFloatDiffReason(e.target.value as 'returned_to_safe' | 'opening_shortage')}
                className="w-full min-h-[38px] bg-white border border-amber-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none"
              >
                <option value="returned_to_safe">رد الفرق للخزينة الرئيسية (1120)</option>
                <option value="opening_shortage">عجز تسليم بين الورديتين (5230)</option>
              </select>
            </div>
            {!isAdminRole && (
              <div>
                <label className="block text-[11px] font-bold text-[#231710] mb-1">كود المدير السري للاعتماد *:</label>
                <input
                  type="password"
                  inputMode="numeric"
                  dir="ltr"
                  required
                  value={gateManagerPin}
                  onChange={(e) => setGateManagerPin(e.target.value)}
                  placeholder="أدخل كود المدير..."
                  className="w-full min-h-[40px] bg-white border border-amber-400 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-[#231710] outline-none"
                />
              </div>
            )}
          </div>
        )}

        {gateError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 text-xs font-bold">
            {gateError}
          </div>
        )}

        <button
          type="submit"
          disabled={posLoading}
          className="w-full min-h-[46px] px-4 py-2.5 bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-extrabold text-sm rounded-xl cursor-pointer transition disabled:opacity-50 shadow-subtle"
        >
          {posLoading ? 'جارٍ التحقق وفتح الوردية...' : `فتح الوردية وبدء البيع — ${resolvedName}`}
        </button>
      </form>
    </div>
  );
}
