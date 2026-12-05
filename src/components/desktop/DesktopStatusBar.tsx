'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Cloud, CloudOff, Printer, RefreshCw, ShieldCheck, Wrench } from 'lucide-react';
import DesktopTopRightMenus from '@/components/desktop/DesktopTopRightMenus';
import { getSafeImageUrl } from '@/lib/defaults';
import { useStore } from '@/context/StoreContext';
import { OFFLINE_OUTBOX_CHANGED_EVENT } from '@/lib/pos-offline-returns';
import { readStoredPosSession } from '@/features/pos/pos-session-storage';
import {
  CONNECTIVITY_CHANGED_EVENT,
  isAppOfflineNow,
  markNetworkConnectivityState,
} from '@/lib/offline-data-cache';
import {
  getCombinedOfflinePendingCount,
  HYBRID_SYNC_CONFIG,
  syncAllOfflineQueuesUnified,
} from '@/lib/admin-offline-outbox';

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
 * Dedicated Slim Sticky Native Desktop Status & Command Strip (Electron Only)
 * - Always pinned at the top (`sticky top-0`) so connection state stays visible across all tabs
 *   with ZERO repetitive per-page offline alerts.
 * - Immediately reflects mid-session offline drops, shows combined POS + Catalog + Admin pending
 *   count, and uses Hybrid Smart Sync (instant on reconnect + adaptive backoff probe + 3m safety sync).
 */
export default function DesktopStatusBar() {
  const pathname = usePathname();
  const { showToast, refreshStore } = useStore();
  const [bridge, setBridge] = useState<DesktopBridgeSnapshot | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [syncingPending, setSyncingPending] = useState(false);
  const [browserOffline, setBrowserOffline] = useState(false);
  const syncLockRef = useRef(false);
  const probeStepRef = useRef(0);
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
      const sqlitePending =
        typeof outboxInfo?.totalPendingCount === 'number'
          ? outboxInfo.totalPendingCount
          : cfg?.pendingOutboxCount ?? 0;
      const webCombined = getCombinedOfflinePendingCount();
      const pendingTotal = Math.max(
        sqlitePending + webCombined.adminMutations,
        webCombined.total
      );
      setBrowserOffline(isAppOfflineNow());
      if (cfg) {
        setStatus({
          connectionKind: cfg.activeConnectionKind || 'remote',
          printerName: cfg.printerName || '',
          appVersion: cfg.appVersion || '1.3.1',
          backupCount: cfg.backupStatus?.totalFiles ?? 0,
          backupMax: cfg.backupStatus?.maxFiles ?? 30,
          pendingOutboxCount: pendingTotal,
        });
      }
      return { kind: cfg?.activeConnectionKind || 'remote', pendingTotal };
    } catch {
      setBrowserOffline(isAppOfflineNow());
      return { kind: 'remote', pendingTotal: getCombinedOfflinePendingCount().total };
    }
  }, []);

  const triggerBackgroundSyncIfReady = useCallback(
    async (api: DesktopBridgeSnapshot, forceNotify = false) => {
      if (syncLockRef.current) return;
      if (typeof window === 'undefined' || isAppOfflineNow()) return;
      const { kind, pendingTotal } = await refreshStatus(api);
      if (kind !== 'remote' || pendingTotal <= 0) return;

      // Let POS screen handle pure POS-only sync unless user clicks manually or Admin/Catalog items wait
      const combined = getCombinedOfflinePendingCount();
      const hasAdminOrCatalog = combined.adminMutations > 0 || combined.catalogBatches > 0;
      if (!forceNotify && !hasAdminOrCatalog && window.location.pathname.startsWith('/pos')) return;

      const session = readStoredPosSession();
      const activeToken =
        session.token ||
        sessionStorage.getItem('admin_token') ||
        localStorage.getItem('admin_token') ||
        '';
      if (!activeToken) return;

      syncLockRef.current = true;
      setSyncingPending(true);
      try {
        const res = await syncAllOfflineQueuesUnified(activeToken);
        await refreshStatus(api);
        if (res.totalSynced > 0) {
          await refreshStore({ force: true });
          showToast(
            'تمت مزامنة البيانات المحلية مع السحابة تلقائياً',
            `تم رفع ${res.totalSynced} عملية معلّقة ودمجها مع السحابة بنجاح`
          );
        } else if (forceNotify && res.error && !res.networkError) {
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
    const onOffline = () => {
      markNetworkConnectivityState(false);
      setBrowserOffline(true);
      void refreshStatus(api);
    };
    const onOnline = () => {
      probeStepRef.current = 0;
      markNetworkConnectivityState(true);
      setBrowserOffline(false);
      void triggerBackgroundSyncIfReady(api, false);
    };
    const onConnEvent = () => {
      setBrowserOffline(isAppOfflineNow());
      void refreshStatus(api);
    };
    const unsubConn = api.onConnectionEvent?.(() => {
      void refreshStatus(api).then(() => void triggerBackgroundSyncIfReady(api, false));
    });

    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
    window.addEventListener(CONNECTIVITY_CHANGED_EVENT, onConnEvent);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // Hybrid Smart Sync: calm 3-minute safety sweep (0 bytes when nothing pending)
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void refreshStatus(api);
      if (!isAppOfflineNow() && getCombinedOfflinePendingCount().total > 0) {
        void triggerBackgroundSyncIfReady(api, false);
      }
    }, HYBRID_SYNC_CONFIG.OFFLINE_UPLOAD_SAFETY_MS);

    return () => {
      window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
      window.removeEventListener(CONNECTIVITY_CHANGED_EVENT, onConnEvent);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      unsubConn?.();
      window.clearInterval(timer);
    };
  }, [refreshStatus, triggerBackgroundSyncIfReady]);

  // Adaptive lightweight HEAD connectivity probe when offline mid-session on Cloud origin
  useEffect(() => {
    if (!bridge || !browserOffline || status.connectionKind === 'local_failover') return;
    let cancelled = false;
    let timerId: number | null = null;

    const scheduleNext = () => {
      const steps = HYBRID_SYNC_CONFIG.OFFLINE_PROBE_BACKOFF_STEPS_MS;
      const delay = steps[Math.min(probeStepRef.current, steps.length - 1)];
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        if (document.hidden) {
          scheduleNext();
          return;
        }
        const ctrl = new AbortController();
        const abortTimer = window.setTimeout(() => ctrl.abort(), 3000);
        try {
          const res = await fetch('/api/desktop-update', {
            method: 'HEAD',
            cache: 'no-store',
            signal: ctrl.signal,
          });
          window.clearTimeout(abortTimer);
          if (res.ok) {
            probeStepRef.current = 0;
            markNetworkConnectivityState(true);
            setBrowserOffline(false);
            await triggerBackgroundSyncIfReady(bridge, false);
            await refreshStore({ force: true });
            return;
          }
        } catch {
          window.clearTimeout(abortTimer);
        }
        probeStepRef.current = Math.min(
          probeStepRef.current + 1,
          HYBRID_SYNC_CONFIG.OFFLINE_PROBE_BACKOFF_STEPS_MS.length - 1
        );
        scheduleNext();
      }, delay);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [bridge, browserOffline, status.connectionKind, triggerBackgroundSyncIfReady, refreshStore]);

  if (!bridge || pathname?.startsWith('/storefront-preview')) return null;

  const isCloudReachable =
    (status.connectionKind === 'remote' || !status.connectionKind) && !browserOffline;
  const pendingCount = status.pendingOutboxCount || 0;

  const handleReconnectOrSync = async () => {
    if (status.connectionKind === 'local_failover') {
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
    if (!isCloudReachable) {
      setReconnecting(true);
      try {
        const res = await fetch('/api/desktop-update', { method: 'HEAD', cache: 'no-store' });
        if (res.ok) {
          markNetworkConnectivityState(true);
          setBrowserOffline(false);
          await triggerBackgroundSyncIfReady(bridge, true);
          await refreshStore({ force: true });
        }
      } catch {
        // Stay calmly in offline mode without spamming errors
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
      className="h-9 bg-slate-900 text-slate-100 border-b border-slate-800 px-3 flex items-center justify-between gap-2 text-[11px] select-none print:hidden z-[60] sticky top-0"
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

      {/* Left Side: Live Cloud-First, Offline Mode Indicator, Outbox Sync & Hardware Pills */}
      <div className="flex items-center gap-2 shrink-0 tabular-nums">
        <button
          type="button"
          onClick={() => void handleReconnectOrSync()}
          disabled={reconnecting || syncingPending}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-bold transition cursor-pointer ${
            isCloudReachable
              ? pendingCount > 0
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40 hover:bg-amber-500/30'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-amber-500/25 text-amber-100 border border-amber-400/50 hover:bg-amber-500/35'
          }`}
          title={
            isCloudReachable
              ? pendingCount > 0
                ? 'اضغط لمزامنة العمليات المحلية المعلّقة مع السحابة الآن'
                : 'متصل بالسحابة المباشرة (hafsahnuts.com)'
              : 'وضع أوفلاين — كل البيانات متاحة وتعديلاتك تُحفظ وتُرفع تلقائياً فور عودة الإنترنت'
          }
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isCloudReachable && pendingCount === 0 ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
            }`}
          />
          {reconnecting || syncingPending ? (
            <RefreshCw className="w-3 h-3 animate-spin" />
          ) : isCloudReachable ? (
            <Cloud className="w-3 h-3" />
          ) : (
            <CloudOff className="w-3 h-3" />
          )}
          <span>
            {!isCloudReachable
              ? `أوفلاين (عمل محلي)${pendingCount > 0 ? ` • ${pendingCount} معلّقة` : ''}`
              : syncingPending
                ? 'جاري الرفع...'
                : pendingCount > 0
                  ? `بانتظار الرفع (${pendingCount})`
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
          <span className="font-mono">v{status.appVersion || '1.3.1'}</span>
        </button>
      </div>
    </div>
  );
}
