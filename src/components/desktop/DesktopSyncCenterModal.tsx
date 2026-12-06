'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Link2,
  RefreshCw,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { DesktopSyncStateSnapshot } from './DesktopActivationModal';

interface DesktopSyncCenterModalProps {
  open: boolean;
  syncState: DesktopSyncStateSnapshot | null;
  cloudUrl: string;
  syncing: boolean;
  onClose: () => void;
  onSyncNow: (forcePush?: boolean) => Promise<void>;
  onOpenActivation: () => void;
  onClearQuarantine: (id?: string) => Promise<void>;
}

function formatArabicTime(iso?: string): string {
  if (!iso) return 'لم تتم بعد';
  try {
    return new Date(iso).toLocaleString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function DesktopSyncCenterModal({
  open,
  syncState,
  cloudUrl,
  syncing,
  onClose,
  onSyncNow,
  onOpenActivation,
  onClearQuarantine,
}: DesktopSyncCenterModalProps) {
  if (!open) return null;

  const isPaired = Boolean(syncState?.paired);
  const isOnline = Boolean(syncState?.cloudReachable);
  const pendingRevisions = syncState?.pendingRevisions ?? 0;
  const quarantine = syncState?.quarantine || [];

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[115] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#FAF6F0] border-2 border-[#D4AF37]/40 shadow-2xl overflow-hidden text-[#231710]">
        <div className="bg-[#231710] text-[#FAF6F0] px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37]">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-cairo font-extrabold text-base">
                مركز المزامنة والعمل المحلي — محمصة حفصة
              </h2>
              <p className="text-[11px] text-[#FAF6F0]/75">
                جهاز المحل يعمل محلياً بالكامل (SQLite WAL) ويزامن تلقائياً مع {cloudUrl}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {/* Status Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-white border border-[#231710]/10 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 mb-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>المحرك المحلي</span>
              </div>
              <div className="text-sm font-extrabold">يعمل محلياً ١٠٠٪</div>
              <div className="text-[11px] text-[#231710]/65 mt-1">
                {syncState?.counts?.products ?? 0} صنف • {syncState?.counts?.orders ?? 0} فاتورة •{' '}
                {syncState?.counts?.staffAccounts ?? 0} حساب موظف
              </div>
            </div>

            <div className="rounded-xl bg-white border border-[#231710]/10 p-3.5">
              <div
                className={`flex items-center gap-2 text-xs font-bold mb-1 ${
                  !isPaired ? 'text-amber-700' : isOnline ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {isOnline ? <Cloud className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
                <span>الربط السحابي</span>
              </div>
              <div className="text-sm font-extrabold">
                {!isPaired ? 'غير مربوط بعد' : isOnline ? 'متصل بالسحابة' : 'أوفلاين (محفوظ محلياً)'}
              </div>
              <div className="text-[11px] text-[#231710]/65 mt-1">
                تعديلات بانتظار الرفع: <strong>{pendingRevisions}</strong>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-[#231710]/10 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-700 mb-1">
                <ShoppingBag className="w-4 h-4" />
                <span>طلبات المتجر الأونلاين</span>
              </div>
              <div className="text-sm font-extrabold">
                {syncState?.totalOnlineOrdersPulled ?? 0} طلب مسحوب
              </div>
              <div className="text-[11px] text-[#231710]/65 mt-1">
                مرات الرفع المكتملة: <strong>{syncState?.totalPushesCompleted ?? 0}</strong>
              </div>
            </div>
          </div>

          {/* Timestamps & Engine Details */}
          <div className="rounded-xl bg-white border border-[#231710]/10 p-3.5 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-[#231710]/65">آخر سحب لطلبات المتجر وشكل الموقع:</span>
              <span className="font-bold">{formatArabicTime(syncState?.lastPullAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#231710]/65">آخر رفع للمبيعات والورديات والتقارير:</span>
              <span className="font-bold">{formatArabicTime(syncState?.lastPushAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#231710]/65">محرك التخزين الآمن ضد انقطاع الكهرباء:</span>
              <span className="font-mono font-bold">
                {syncState?.engine === 'node_sqlite_wal' ? 'SQLite WAL (ACID)' : 'Atomic WAL JSON'}
              </span>
            </div>
          </div>

          {syncState?.lastSyncError && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">آخر ملاحظة مزامنة:</div>
                <div>{syncState.lastSyncError}</div>
              </div>
            </div>
          )}

          {/* Quarantine / Dead-Letter Queue */}
          {quarantine.length > 0 && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-red-800">
                  <AlertTriangle className="w-4 h-4" />
                  <span>عمليات معزولة في الحجر الصحي ({quarantine.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => void onClearQuarantine('*')}
                  className="text-[11px] font-bold text-red-700 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>مسح الكل</span>
                </button>
              </div>
              <div className="space-y-2">
                {quarantine.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg bg-white border border-red-200/80 p-2.5 text-xs flex items-start justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-red-900">
                        {item.summary} {item.statusCode ? `(كود ${item.statusCode})` : ''}
                      </div>
                      <div className="text-red-700">{item.errorMessage}</div>
                      {item.payloadPreview && (
                        <div className="text-[11px] text-slate-500">{item.payloadPreview}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void onClearQuarantine(item.id)}
                      className="shrink-0 px-2 py-1 rounded bg-red-100 hover:bg-red-200 text-red-800 text-[11px] font-bold cursor-pointer"
                    >
                      تخطي
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {isPaired ? (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void onSyncNow(true)}
                className="flex-1 min-w-[200px] py-2.5 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#c49f2e] text-[#231710] font-cairo font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'جاري المزامنة الآن...' : 'مزامنة الآن مع السحابة'}</span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={syncing}
              onClick={onOpenActivation}
              className={`py-2.5 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                isPaired
                  ? 'bg-[#231710]/10 hover:bg-[#231710]/15 text-[#231710]'
                  : 'flex-1 bg-[#D4AF37] hover:bg-[#c49f2e] text-[#231710] font-cairo font-extrabold text-sm'
              }`}
            >
              <Link2 className="w-4 h-4" />
              <span>{isPaired ? 'إعادة ربط أو سحب نسخة كاملة' : 'ربط جهاز المحل بالسحابة الآن'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
