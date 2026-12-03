'use client';

import React, { useEffect, useState } from 'react';
import { Lock, RefreshCw, WifiOff, X } from 'lucide-react';

interface PosOfflineBannerProps {
  isOnline: boolean;
  offlineQueueCount: number;
  isSyncingOffline: boolean;
  onSyncNow: () => void;
  onDismiss: () => void;
}

export function PosOfflineBanner({
  isOnline,
  offlineQueueCount,
  isSyncingOffline,
  onSyncNow,
  onDismiss,
}: PosOfflineBannerProps) {
  return (
    <div className="bg-amber-50/95 text-amber-950 rounded-xl px-3 py-1.5 border border-amber-200 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span className="font-cairo font-bold text-[11px] sm:text-xs text-amber-950 truncate">
          {!isOnline
            ? 'وضع أوفلاين نشط — البيع والمرتجعات والطباعة والتقارير تعمل محلياً بالكامل (المزامنة تلقائية عند عودة الإنترنت)'
            : `طابور الطوارئ: ${offlineQueueCount} عمليات محلية (فواتير / مرتجعات) بانتظار المزامنة`}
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
            <span>{isSyncingOffline ? 'جارٍ المزامنة...' : `مزامنة الآن (${offlineQueueCount})`}</span>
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

interface PosShiftGateCardProps {
  currency: string;
  posStaffDisplayName: string;
  suggestedOpeningFloat: number;
  posLoading: boolean;
  onOpenNewShift: (
    cashierName: string,
    shiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل',
    openingCash: number,
    cupsOpeningCount?: number,
    packagingOpeningCounts?: Record<string, number>,
    credentials?: { employeeUsername?: string; employeePassword?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function PosShiftGateCard({
  currency,
  posStaffDisplayName,
  suggestedOpeningFloat,
  posLoading,
  onOpenNewShift,
}: PosShiftGateCardProps) {
  const [gateEmpName, setGateEmpName] = useState<string>('');
  const [gateEmpUsername, setGateEmpUsername] = useState<string>('');
  const [gateEmpPassword, setGateEmpPassword] = useState<string>('');
  const [gateOpeningCash, setGateOpeningCash] = useState<string>(String(suggestedOpeningFloat || 0));
  const [gateShiftPeriod, setGateShiftPeriod] = useState<
    'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل'
  >('الوردية الصباحية');
  const [gateError, setGateError] = useState<string>('');

  useEffect(() => {
    if (suggestedOpeningFloat > 0) {
      setGateOpeningCash((prev) => (prev === '0' ? String(suggestedOpeningFloat) : prev));
    }
  }, [suggestedOpeningFloat]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    if (!gateEmpName.trim() && !gateEmpUsername.trim()) {
      setGateError('يرجى إدخال اسم الموظف أو اسم المستخدم');
      return;
    }
    if (!gateEmpPassword.trim()) {
      setGateError('يرجى إدخال كلمة مرور الموظف للتحقق');
      return;
    }
    const res = await onOpenNewShift(
      gateEmpName.trim() || posStaffDisplayName || gateEmpUsername.trim(),
      gateShiftPeriod,
      Math.max(0, Number(gateOpeningCash) || 0),
      0,
      undefined,
      {
        employeeUsername: gateEmpUsername.trim() || gateEmpName.trim(),
        employeePassword: gateEmpPassword,
      }
    );
    if (res?.ok) {
      setGateEmpPassword('');
      setGateError('');
    } else if (res?.error) {
      setGateError(res.error);
    }
  };

  return (
    <div className="max-w-md mx-auto my-8 bg-white rounded-2xl border border-slate-200 shadow-lg p-6 space-y-4">
      <div className="text-center space-y-1.5">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="font-cairo font-black text-lg text-slate-900">
          نظام الورديات مفعّل — افتح وردية للبدء
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          لا يمكن فتح الكاشير أو إصدار أي فاتورة إلا بعد فتح وردية باسم الموظف والمبلغ الافتتاحي بالدرج وكلمة المرور الخاصة به.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">اسم الموظف في الوردية</label>
          <input
            type="text"
            value={gateEmpName}
            onChange={(e) => setGateEmpName(e.target.value)}
            placeholder={posStaffDisplayName || 'اكتب اسم الموظف...'}
            className="w-full min-h-[40px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold outline-none"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">اسم المستخدم / الكود</label>
            <input
              type="text"
              dir="ltr"
              value={gateEmpUsername}
              onChange={(e) => setGateEmpUsername(e.target.value)}
              placeholder="مثال: cash"
              className="w-full min-h-[40px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">كلمة مرور الموظف</label>
            <input
              type="password"
              dir="ltr"
              value={gateEmpPassword}
              onChange={(e) => setGateEmpPassword(e.target.value)}
              placeholder="••••••"
              className="w-full min-h-[40px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold outline-none"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              المبلغ الافتتاحي بالدرج ({currency})
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={gateOpeningCash}
              onChange={(e) => setGateOpeningCash(e.target.value)}
              className="w-full min-h-[40px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">فترة الوردية</label>
            <select
              value={gateShiftPeriod}
              onChange={(e) =>
                setGateShiftPeriod(
                  e.target.value as 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل'
                )
              }
              className="w-full min-h-[40px] bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold outline-none"
            >
              <option value="الوردية الصباحية">الوردية الصباحية</option>
              <option value="الوردية المسائية">الوردية المسائية</option>
              <option value="وردية اليوم الكامل">وردية اليوم الكامل</option>
            </select>
          </div>
        </div>

        {gateError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 text-xs font-bold">
            {gateError}
          </div>
        )}

        <button
          type="submit"
          disabled={posLoading}
          className="w-full min-h-[44px] bg-blue-700 hover:bg-blue-800 text-white font-cairo font-extrabold text-sm rounded-xl cursor-pointer transition disabled:opacity-50"
        >
          {posLoading ? 'جارٍ التحقق وفتح الوردية...' : 'فتح الوردية والبدء في الكاشير'}
        </button>
      </form>
    </div>
  );
}
