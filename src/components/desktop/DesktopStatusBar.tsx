'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Cloud, CloudOff, Printer, RefreshCw, ShieldCheck, Wrench } from 'lucide-react';
import DesktopTopRightMenus from '@/components/desktop/DesktopTopRightMenus';
import { getSafeImageUrl } from '@/lib/defaults';
import { useStore } from '@/context/StoreContext';
import { syncPosOfflineQueue } from '@/lib/pos-offline';
import { OFFLINE_OUTBOX_CHANGED_EVENT } from '@/lib/pos-offline-returns';
import { readStoredPosSession } from '@/features/pos/pos-session-storage';

interface DesktopBridgeSnapshot {
  isDesktop?: boolean;
  getConfig?: () => Promise<{
    activeConnectionKind?: 'remote' | 'local' | 'local_failover';
    printerName?: string;
    appVersion?: string;
    pendingOutboxCount?: number;
    backupStatus?: { totalFiles?: number; maxFiles?: number; latestDate?: string | null };
  }>;
  reconnectCloud?: () => Promise<{ ok: boolean; error?: string }>;
  onConnectionEvent?: (cb: (ev: { activeConnectionKind?: 'remote' | 'local_failover' }) => void) => () => void;
  offlineQueue?: {
    getInfo?: () => Promise<{ totalPendingCount?: number; pendingCount?: number; pendingReturnsCount?: number; pendingOpsCount?: number }>;
  };
  openHardwareWizard?: () => Promise<{ ok: boolean }>;
}

/**
 * Dedicated Slim Native Desktop Status & Command Strip (Electron Only)
 * - Renders ONLY inside the Electron desktop shell (returns null on regular web browsers).
 * - Displays Cloud-First connection state, live SQLite outbox counter, and auto-syncs pending
 *   offline operations whenever Cloud is reachable and a staff session is active (even on /admin).
 */
export default function DesktopStatusBar() {
  const { showToast, refreshStore } = useStore();
  const [bridge, setBridge] = useState<DesktopBridgeSnapshot | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [syncingPending, setSyncingPending] = useState(false);
  const syncLockRef = useRef(false);
  const [status, setStatus] = useState<{
    connectionKind?: 'remote' | 'local' | 'local_failover';
    printerName?: string;
    appVersion?: string;
    backupCount?: number;
    backupMax?: number;
    pendingOutboxCount?: number;
  }>({});

  const refreshStatus = useCallback(async (api: DesktopBridgeSnapshot) => {
    try {
      const [cfg, outboxInfo] = await Promise.all([
        api.getConfig?.(),
        api.offlineQueue?.getInfo?.(),
      ]);
      const pendingTotal =
        typeof outboxInfo?.totalPendingCount === 'number'
          ? outboxInfo.totalPendingCount
          : cfg?.pendingOutboxCount ?? 0;
      if (cfg) {
        setStatus({
          connectionKind: cfg.activeConnectionKind || 'remote',
          printerName: cfg.printerName || '',
          appVersion: cfg.appVersion || '1.2.0',
          backupCount: cfg.backupStatus?.totalFiles ?? 0,
          backupMax: cfg.backupStatus?.maxFiles ?? 30,
          pendingOutboxCount: pendingTotal,
        });
      }
      return { kind: cfg?.activeConnectionKind || 'remote', pendingTotal };
    } catch {
      return { kind: 'remote', pendingTotal: 0 };
    }
  }, []);

  const triggerBackgroundSyncIfReady = useCallback(
    async (api: DesktopBridgeSnapshot, forceNotify = false) => {
      if (syncLockRef.current) return;
      if (typeof window === 'undefined' || !navigator.onLine) return;
      const { kind, pendingTotal } = await refreshStatus(api);
      if (kind !== 'remote' || pendingTotal <= 0) return;

      // Avoid competing with the POS screen's dedicated sync loop unless user explicitly clicks sync
      if (!forceNotify && window.location.pathname.startsWith('/pos')) return;

      const session = readStoredPosSession();
      if (!session.token) return;

      syncLockRef.current = true;
      setSyncingPending(true);
      try {
        const res = await syncPosOfflineQueue(session.token);
        await refreshStatus(api);
        if (res.success && (res.syncedCount > 0 || res.syncedReturnsCount > 0 || (res.syncedOpsCount || 0) > 0)) {
          await refreshStore({ force: true });
          showToast(
            'تمت مزامنة البيانات المحلية مع السحابة تلقائياً',
            `تم رفع ${res.syncedCount} فاتورة • ${res.syncedReturnsCount} مرتجع • ${res.syncedOpsCount || 0} عملية وردية/مصروف`
          );
        } else if (forceNotify && !res.success) {
          showToast('تعذر إتمام المزامنة مع السحابة', res.error);
        }
      } finally {
        syncLockRef.current = false;
        setSyncingPending(false);
      }
    },
    [refreshStatus, refreshStore, showToast]
  );

  useEffect(() => {
    const win = window as unknown as { mizanDesktop?: DesktopBridgeSnapshot };
    if (!win.mizanDesktop?.isDesktop) return;
    const api = win.mizanDesktop;
    setBridge(api);

    void refreshStatus(api).then(() => void triggerBackgroundSyncIfReady(api, false));

    const onOutboxChanged = () => void refreshStatus(api);
    const onOnline = () => void triggerBackgroundSyncIfReady(api, false);
    const unsubConn = api.onConnectionEvent?.(() => {
      void refreshStatus(api).then(() => void triggerBackgroundSyncIfReady(api, false));
    });

    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      void refreshStatus(api);
      void triggerBackgroundSyncIfReady(api, false);
    }, 25000);

    return () => {
      window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
      window.removeEventListener('online', onOnline);
      unsubConn?.();
      window.clearInterval(timer);
    };
  }, [refreshStatus, triggerBackgroundSyncIfReady]);

  if (!bridge) return null;

  const isCloud = status.connectionKind === 'remote' || !status.connectionKind;
  const pendingCount = status.pendingOutboxCount || 0;

  const handleReconnectOrSync = async () => {
    if (!isCloud) {
      setReconnecting(true);
      try {
        const res = await bridge.reconnectCloud?.();
        if (res && !res.ok) {
          showToast('السحابة غير متاحة حالياً', res.error || 'سيتم الرجوع تلقائياً فور عودة الإنترنت');
        }
      } finally {
        setReconnecting(false);
      }
      return;
    }
    if (pendingCount > 0) {
      await triggerBackgroundSyncIfReady(bridge, true);
    }
  };

  return (
    <div
      dir="rtl"
      className="h-9 bg-slate-900 text-slate-100 border-b border-slate-800 px-3 flex items-center justify-between gap-2 text-[11px] select-none print:hidden z-[60] relative"
    >
      {/* Right Side: Official Mini Brand + Integrated RTL Desktop Menus */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 pl-2 border-l border-slate-700 shrink-0">
          <img
            src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
            alt="محمصة حفصة"
            className="w-5 h-5 object-contain"
          />
          <span className="font-cairo font-extrabold text-xs text-white hidden sm:inline">
            تطبيق محمصة حفصة
          </span>
        </div>

        <DesktopTopRightMenus compact onNotify={(t, s) => showToast(t, s)} />
      </div>

      {/* Left Side: Live Cloud-First, Outbox Sync & Hardware Health Pills */}
      <div className="flex items-center gap-2 shrink-0 tabular-nums">
        <button
          type="button"
          onClick={() => void handleReconnectOrSync()}
          disabled={reconnecting || syncingPending}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-bold transition cursor-pointer ${
            isCloud
              ? pendingCount > 0
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40 hover:bg-amber-500/30'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-amber-500/20 text-amber-200 border border-amber-500/40 hover:bg-amber-500/30'
          }`}
          title={
            isCloud
              ? pendingCount > 0
                ? 'اضغط لمزامنة العمليات المحلية المعلقة مع السحابة الآن'
                : 'متصل بالسحابة المباشرة (hafsahnuts.com)'
              : 'يعمل في وضع أوفلاين طارئ — اضغط لإعادة المحاولة أو انتظر الرجوع التلقائي فور عودة الإنترنت'
          }
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isCloud && pendingCount === 0 ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
            }`}
          />
          {reconnecting || syncingPending ? (
            <RefreshCw className="w-3 h-3 animate-spin" />
          ) : isCloud ? (
            <Cloud className="w-3 h-3" />
          ) : (
            <CloudOff className="w-3 h-3" />
          )}
          <span className="hidden md:inline">
            {!isCloud
              ? `أوفلاين طارئ${pendingCount > 0 ? ` (${pendingCount} معلقة)` : ''}`
              : syncingPending
                ? 'جاري المزامنة...'
                : pendingCount > 0
                  ? `بانتظار المزامنة (${pendingCount})`
                  : 'سحابي متصل'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void bridge.openHardwareWizard?.()}
          title="إعداد واختبار الطابعة ودرج النقدية"
          className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold transition cursor-pointer"
        >
          <Printer className="w-3 h-3 text-blue-400" />
          <span className="max-w-[120px] truncate">
            {status.printerName || 'طابعة افتراضية'}
          </span>
        </button>

        <span
          className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 font-semibold"
          title="حالة النسخ الاحتياطي المحلي"
        >
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          <span>
            نسخ محلي: {status.backupCount ?? 0}/{status.backupMax ?? 30}
          </span>
        </span>

        <button
          type="button"
          onClick={() => void bridge.openHardwareWizard?.()}
          title="معالج الأجهزة والتحديثات"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-600/20 hover:bg-blue-600/35 text-blue-200 border border-blue-500/35 font-bold transition cursor-pointer"
        >
          <Wrench className="w-3 h-3" />
          <span className="font-mono">v{status.appVersion || '1.2.0'}</span>
        </button>
      </div>
    </div>
  );
}
