'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Printer,
  Unlock,
} from 'lucide-react';
import type { PosShift } from '@/types/store';
import { readStoredAdminToken, recheckAdminSessionOn401 } from '@/features/admin/admin-offline.helpers';
import { broadcastLiveSync } from '@/lib/live-sync';
import { triggerDesktopShiftCloseVaultBackup } from '@/lib/offline-data-cache';
import {
  defaultShiftPeriodByHour,
  FLOAT_QUICK_PRESETS,
  formatCleanStaffName,
  formatElapsedShiftDuration,
  formatMoneyEgp,
  SHIFT_PERIOD_OPTIONS,
  type ShiftPeriodLabel,
} from '@/features/pos/shift-drawer/shift-drawer.helpers';

interface AdminLiveShiftControlCardProps {
  posShifts: PosShift[];
  canMutate: boolean;
  compact?: boolean;
  onRefreshStore?: (opts?: { force?: boolean }) => void | Promise<void>;
  onSelectShiftForZReport?: (shift: PosShift) => void;
  onOpenFullShiftsTab?: () => void;
}

export default function AdminLiveShiftControlCard({
  posShifts,
  canMutate,
  compact = false,
  onRefreshStore,
  onSelectShiftForZReport,
  onOpenFullShiftsTab,
}: AdminLiveShiftControlCardProps) {
  const openShift = useMemo(
    () => (posShifts || []).find((s) => s.status === 'open') || null,
    [posShifts]
  );
  const lastClosedShift = useMemo(
    () => (posShifts || []).find((s) => s.status === 'closed') || null,
    [posShifts]
  );
  const suggestedFloat = lastClosedShift?.floatCarriedForward ?? 0;

  const [panelMode, setPanelMode] = useState<'idle' | 'open' | 'close' | 'handover'>('idle');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [openFloatInput, setOpenFloatInput] = useState<string>(String(suggestedFloat || 0));
  const [openPeriod, setOpenPeriod] = useState<ShiftPeriodLabel>(defaultShiftPeriodByHour);

  const [closeActualInput, setCloseActualInput] = useState<string>('');
  const [closeCarryForward, setCloseCarryForward] = useState<number>(0);
  const [closeNotes, setCloseNotes] = useState<string>('');

  const buildHeaders = (): Record<string, string> => {
    const token = readStoredAdminToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {}),
    };
  };

  const expectedCash = Math.round(((openShift?.expectedCashInDrawer ?? openShift?.expectedCash) || 0) * 100) / 100;
  const hasTypedActual = closeActualInput.trim() !== '';
  const actualCash = hasTypedActual
    ? Math.max(0, Math.round((Number(closeActualInput) || 0) * 100) / 100)
    : 0;
  const variance = Math.round((actualCash - expectedCash) * 100) / 100;
  const safeCarryForward = Math.max(0, Math.min(actualCash, closeCarryForward));
  const netToSafe = Math.max(0, Math.round((actualCash - safeCarryForward) * 100) / 100);

  const beginCloseMode = (mode: 'close' | 'handover') => {
    setStatusMsg(null);
    setCloseActualInput(String(expectedCash));
    setCloseCarryForward(0);
    setCloseNotes('');
    setPanelMode(mode);
  };

  const beginOpenMode = () => {
    setStatusMsg(null);
    setOpenFloatInput(String(suggestedFloat || 0));
    setOpenPeriod(defaultShiftPeriodByHour());
    setPanelMode('open');
  };

  const handleOpenShiftFromAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const openingCash = Math.max(0, Math.round((Number(openFloatInput) || 0) * 100) / 100);
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: buildHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'open_shift',
          registerId: 'reg-1',
          shiftPeriod: openPeriod,
          openingCash,
        }),
      });
      if (res.status === 401) {
        await recheckAdminSessionOn401();
        setStatusMsg({ ok: false, text: 'انتهت جلسة الدخول — أعد تسجيل الدخول وحاول مرة أخرى' });
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg({ ok: false, text: data.error || 'تعذر فتح الوردية' });
        return;
      }
      broadcastLiveSync('shift');
      await onRefreshStore?.({ force: true });
      setPanelMode('idle');
      setStatusMsg({ ok: true, text: 'تم فتح الوردية الجديدة بنجاح' });
    } catch {
      setStatusMsg({ ok: false, text: 'حدث خطأ في الاتصال أثناء فتح الوردية' });
    } finally {
      setBusy(false);
    }
  };

  const handleCloseOrHandoverFromAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openShift || !hasTypedActual) return;
    setBusy(true);
    setStatusMsg(null);
    const isHandover = panelMode === 'handover';
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: buildHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify(
          isHandover
            ? {
                action: 'handover_shift',
                registerId: openShift.registerId || 'reg-1',
                shiftId: openShift.id,
                actualClosingCash: actualCash,
                floatCarriedForward: safeCarryForward,
                nextOpeningCash: safeCarryForward,
                nextShiftPeriod: openPeriod,
                notes: closeNotes.trim() || undefined,
              }
            : {
                action: 'close_shift',
                registerId: openShift.registerId || 'reg-1',
                shiftId: openShift.id,
                actualClosingCash: actualCash,
                floatCarriedForward: safeCarryForward,
                notes: closeNotes.trim() || undefined,
              }
        ),
      });
      if (res.status === 401) {
        await recheckAdminSessionOn401();
        setStatusMsg({ ok: false, text: 'انتهت جلسة الدخول — أعد تسجيل الدخول وحاول مرة أخرى' });
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg({ ok: false, text: data.error || 'تعذر تقفيل الوردية' });
        return;
      }
      broadcastLiveSync('shift');
      triggerDesktopShiftCloseVaultBackup();
      await onRefreshStore?.({ force: true });
      setPanelMode('idle');
      if (data.closedShift && onSelectShiftForZReport) {
        onSelectShiftForZReport(data.closedShift);
      }
      setStatusMsg({
        ok: true,
        text: isHandover
          ? 'تم تقفيل الوردية السابقة وتوريد الخزينة وفتح الوردية الجديدة بنجاح'
          : 'تم تقفيل الوردية وتوريد الصافي للخزينة الرئيسية بنجاح',
      });
    } catch {
      setStatusMsg({ ok: false, text: 'حدث خطأ في الاتصال أثناء تقفيل الوردية' });
    } finally {
      setBusy(false);
    }
  };

  const electronicTotal = openShift
    ? (openShift.cardSales || openShift.cardSalesTotal || 0) +
      (openShift.vodafoneCashTotal || 0) +
      (openShift.instapayTotal || 0)
    : 0;

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-xs tabular-nums">
      {/* Top Status Strip */}
      <div className="bg-[#231710] text-[#FAF6F0] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {openShift ? (
            <>
              <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>وردية نشطة الآن</span>
              </span>
              <span className="font-cairo font-extrabold text-xs sm:text-sm text-white">
                <span dir="ltr" className="text-[#D4AF37]">
                  {openShift.shiftNumber}
                </span>{' '}
                • {openShift.shiftPeriod} ({formatCleanStaffName(openShift.cashierName)})
              </span>
              <span className="text-[11px] text-[#FAF6F0]/75 inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#D4AF37]" />
                <span>{formatElapsedShiftDuration(openShift.openedAt)}</span>
              </span>
              <span className="text-[11px] text-[#FAF6F0]/75 inline-flex items-center gap-1">
                <FileText className="w-3 h-3 text-[#D4AF37]" />
                <span>{openShift.ordersCount || 0} فاتورة</span>
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 bg-amber-500/20 text-amber-200 border border-amber-400/30 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                <span>لا توجد وردية مفتوحة حالياً</span>
              </span>
              {suggestedFloat > 0 && (
                <span className="text-xs font-bold text-[#D4AF37]">
                  فكّة مرحّلة بالدرج: {formatMoneyEgp(suggestedFloat)} ج.م
                </span>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {openShift && onSelectShiftForZReport && (
            <button
              type="button"
              onClick={() => onSelectShiftForZReport(openShift)}
              className="min-h-[32px] px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-cairo font-bold inline-flex items-center gap-1 cursor-pointer transition"
            >
              <Printer className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>تقرير Z الحي</span>
            </button>
          )}

          {canMutate && openShift && (
            <>
              <button
                type="button"
                onClick={() =>
                  panelMode === 'handover' ? setPanelMode('idle') : beginCloseMode('handover')
                }
                className="min-h-[32px] px-2.5 py-1 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] text-[11px] font-cairo font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>تسليم وردية جديدة</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  panelMode === 'close' ? setPanelMode('idle') : beginCloseMode('close')
                }
                className="min-h-[32px] px-3 py-1 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-[11px] font-cairo font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>تقفيل الوردية</span>
              </button>
            </>
          )}

          {canMutate && !openShift && (
            <button
              type="button"
              onClick={() => (panelMode === 'open' ? setPanelMode('idle') : beginOpenMode())}
              className="min-h-[32px] px-3 py-1 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] text-[11px] font-cairo font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>فتح وردية جديدة</span>
            </button>
          )}

          {compact && onOpenFullShiftsTab && (
            <button
              type="button"
              onClick={onOpenFullShiftsTab}
              className="min-h-[32px] px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[#FAF6F0] text-[11px] font-cairo font-bold cursor-pointer transition"
            >
              سجل الورديات
            </button>
          )}
        </div>
      </div>

      {/* Live Metrics Row when a shift is open */}
      {openShift && (
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#E8E0D5] text-xs">
          <div className="p-3">
            <span className="text-[11px] text-[#6B5B4E] block">عهدة البداية</span>
            <strong className="text-sm font-cairo font-extrabold text-[#231710]">{formatMoneyEgp(openShift.openingCash)} ج.م</strong>
          </div>
          <div className="p-3">
            <span className="text-[11px] text-[#6B5B4E] block">مبيعات الكاش</span>
            <strong className="text-sm font-cairo font-extrabold text-[#166534]">+{formatMoneyEgp(openShift.cashSalesTotal)} ج.م</strong>
          </div>
          <div className="p-3">
            <span className="text-[11px] text-[#6B5B4E] block">إلكتروني وفيزا</span>
            <strong className="text-sm font-cairo font-extrabold text-[#231710]">{formatMoneyEgp(electronicTotal)} ج.م</strong>
          </div>
          <div className="p-3">
            <span className="text-[11px] text-[#6B5B4E] block">مصروفات الدرج</span>
            <strong className="text-sm font-cairo font-extrabold text-[#B91C1C]">-{formatMoneyEgp(openShift.expensesTotal)} ج.م</strong>
          </div>
          <div className="p-3 bg-[#FAF6F0]">
            <span className="text-[11px] font-extrabold text-[#231710] block">المتوقع بالدرج الآن</span>
            <strong className="text-base font-cairo font-black text-[#231710]">{formatMoneyEgp(expectedCash)} ج.م</strong>
          </div>
        </div>
      )}

      {/* Inline Open Shift Form */}
      {panelMode === 'open' && !openShift && (
        <form onSubmit={handleOpenShiftFromAdmin} className="p-4 bg-[#FAF6F0] border-t border-[#E8E0D5] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-cairo font-extrabold text-[#231710] block mb-1">فترة الوردية:</label>
              <div className="grid grid-cols-3 gap-1.5">
                {SHIFT_PERIOD_OPTIONS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setOpenPeriod(p)}
                    className={`min-h-[36px] rounded-xl text-[11px] font-cairo font-extrabold border cursor-pointer ${
                      openPeriod === p ? 'bg-[#231710] text-white border-[#231710]' : 'bg-white text-[#231710] border-[#E8E0D5]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-cairo font-extrabold text-[#231710] block mb-1">عهدة الفكّة الافتتاحية بالدرج (ج.م):</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={openFloatInput}
                  onChange={(e) => setOpenFloatInput(e.target.value)}
                  className="w-28 min-h-[36px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1 text-xs font-black outline-none"
                />
                {FLOAT_QUICK_PRESETS.slice(0, 4).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setOpenFloatInput(String(v))}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F3ECE1] border border-[#E8E0D5] text-[11px] font-bold text-[#231710] cursor-pointer"
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPanelMode('idle')} className="px-3.5 py-1.5 rounded-xl bg-white border border-[#E8E0D5] text-xs font-bold text-[#231710] cursor-pointer">
              إلغاء
            </button>
            <button type="submit" disabled={busy} className="px-4 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] text-xs font-cairo font-extrabold cursor-pointer">
              {busy ? 'جارٍ الفتح...' : 'تأكيد فتح الوردية الآن'}
            </button>
          </div>
        </form>
      )}

      {/* Inline Close or Handover Form */}
      {(panelMode === 'close' || panelMode === 'handover') && openShift && (
        <form
          onSubmit={handleCloseOrHandoverFromAdmin}
          className="p-4 bg-[#FAF6F0] border-t border-[#E8E0D5] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-cairo font-extrabold text-[#231710]">
                  النقدية الفعلية بالدرج (ج.م):
                </label>
                <button
                  type="button"
                  onClick={() => setCloseActualInput(String(expectedCash))}
                  className="text-[10px] font-extrabold text-[#166534] underline cursor-pointer"
                >
                  مطابقة ({formatMoneyEgp(expectedCash)})
                </button>
              </div>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={closeActualInput}
                onChange={(e) => setCloseActualInput(e.target.value)}
                className="w-full min-h-[38px] bg-white border border-[#C88A4B] rounded-xl px-3 py-1.5 text-sm font-black outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-cairo font-extrabold text-[#231710] block mb-1">
                فكّة متروكة بالدرج للوردية القادمة:
              </label>
              <input
                type="number"
                min={0}
                max={actualCash}
                value={safeCarryForward}
                onChange={(e) => setCloseCarryForward(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-sm font-extrabold outline-none"
              />
            </div>

            <div className="bg-[#231710] text-[#FAF6F0] rounded-xl px-3.5 py-2 flex flex-col justify-center">
              <span className="text-[10px] text-[#FAF6F0]/75">الصافي المورّد للخزينة الرئيسية:</span>
              <strong className="font-cairo font-black text-base text-[#D4AF37]">
                {formatMoneyEgp(netToSafe)} ج.م
              </strong>
              <span className="text-[10px] text-[#FAF6F0]/80">
                {variance === 0
                  ? 'مطابق للمتوقع تماماً'
                  : variance > 0
                    ? `زيادة +${formatMoneyEgp(variance)} ج`
                    : `عجز ${formatMoneyEgp(variance)} ج`}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={closeNotes}
              onChange={(e) => setCloseNotes(e.target.value)}
              placeholder="ملاحظة إقفال الوردية (اختياري)..."
              className="flex-1 min-w-[200px] min-h-[36px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1 text-xs font-bold outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPanelMode('idle')}
                className="px-3.5 py-1.5 rounded-xl bg-white border border-[#E8E0D5] text-xs font-bold text-[#231710] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy || !hasTypedActual}
                className={`px-4 py-1.5 rounded-xl text-xs font-cairo font-extrabold cursor-pointer ${
                  panelMode === 'handover'
                    ? 'bg-[#D4AF37] text-[#231710]'
                    : 'bg-[#B91C1C] text-white'
                }`}
              >
                {busy
                  ? 'جارٍ التنفيذ...'
                  : panelMode === 'handover'
                    ? 'تأكيد تقفيل السابقة وفتح الجديدة'
                    : 'تأكيد تقفيل الوردية وتوريد الخزينة'}
              </button>
            </div>
          </div>
        </form>
      )}

      {statusMsg && (
        <div
          className={`px-4 py-2 text-xs font-bold flex items-center gap-1.5 border-t ${
            statusMsg.ok
              ? 'bg-emerald-50 border-emerald-200 text-[#166534]'
              : 'bg-rose-50 border-rose-200 text-[#B91C1C]'
          }`}
        >
          {statusMsg.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{statusMsg.text}</span>
        </div>
      )}
    </div>
  );
}
