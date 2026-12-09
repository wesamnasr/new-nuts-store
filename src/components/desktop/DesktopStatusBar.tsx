'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  HardDrive,
  Printer,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import DesktopTopRightMenus from '@/components/desktop/DesktopTopRightMenus';
import DesktopActivationModal, {
  DesktopSyncStateSnapshot,
} from '@/components/desktop/DesktopActivationModal';
import DesktopSyncCenterModal from '@/components/desktop/DesktopSyncCenterModal';
import { getSafeImageUrl } from '@/lib/defaults';
import { useStore } from '@/context/StoreContext';
import { OFFLINE_OUTBOX_CHANGED_EVENT } from '@/lib/pos-offline-returns';
import {
  CONNECTIVITY_CHANGED_EVENT,
  isAppOfflineNow,
  markNetworkConnectivityState,
} from '@/lib/offline-data-cache';
import {
  HYBRID_SYNC_CONFIG,
  syncAllOfflineQueuesUnified,
} from '@/lib/admin-offline-outbox';
import { broadcastLiveSync, subscribeLiveSync } from '@/lib/live-sync';
import { notifyAdminSessionUpdated } from '@/features/admin/admin-offline.helpers';
import type { AdminRole } from '@/types/store';

interface DesktopBridgeSnapshot {
  isDesktop?: boolean;
  getConfig?: () => Promise<{
    activeConnectionKind?: 'local_hub' | 'remote' | 'local' | 'local_failover';
    remoteUrl?: string;
    printerName?: string;
    appVersion?: string;
    pendingOutboxCount?: number;
    syncState?: DesktopSyncStateSnapshot | null;
    backupStatus?: { totalFiles?: number; maxFiles?: number; latestDate?: string | null };
  }>;
  reconnectCloud?: () => Promise<{ ok: boolean; error?: string }>;
  onConnectionEvent?: (cb: (ev: { activeConnectionKind?: string }) => void) => () => void;
  openHardwareWizard?: () => Promise<{ ok: boolean }>;
  sync?: {
    getStatus?: () => Promise<{ ok: boolean; state?: DesktopSyncStateSnapshot }>;
    syncNow?: (forcePush?: boolean) => Promise<{ ok: boolean; error?: string; state?: DesktopSyncStateSnapshot }>;
      bootstrapFromCloud?: (payload: {
      username?: string;
      password?: string;
      syncSecret?: string;
      cloudUrl?: string;
    }) => Promise<{
      ok: boolean;
      error?: string;
      counts?: { products?: number; orders?: number };
      preservedLocalRecordsCount?: number;
      freshSession?: { token: string; role: AdminRole; username?: string; displayName?: string; expiresAt?: number } | null;
      state?: DesktopSyncStateSnapshot;
    }>;
    markOfflineStarted?: () => Promise<{ ok: boolean; state?: DesktopSyncStateSnapshot }>;
    clearQuarantine?: (id?: string) => Promise<{ ok: boolean; state?: DesktopSyncStateSnapshot }>;
    notifyLocalMutation?: () => Promise<{ ok: boolean }>;
    onSyncEvent?: (
      cb: (ev: {
        type: string;
        state?: DesktopSyncStateSnapshot;
        preservedLocalRecordsCount?: number;
        freshSession?: { token: string; role: AdminRole; username?: string; displayName?: string; expiresAt?: number } | null;
        orders?: Array<{ id: string; orderNumber: string; customerName: string; total: number }>;
      }) => void
    ) => () => void;
  };
}

function playOnlineOrderAlertChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.24);
    });
  } catch {
    // Ignore audio context block before user gesture
  }
}

/**
 * Dedicated Slim Sticky Native Desktop Status & Command Strip (Electron Only — Local-First Hub v2.0)
 * - Always pinned at `sticky top-0` showing local hub health, background cloud sync state,
 *   pending changes, quarantine alerts, printer & 30-day local backup counter.
 */
export default function DesktopStatusBar() {
  const pathname = usePathname();
  const { showToast, refreshStore } = useStore();
  const [bridge, setBridge] = useState<DesktopBridgeSnapshot | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);
  const [showSyncCenter, setShowSyncCenter] = useState(false);
  const [showActivation, setShowActivation] = useState(false);
  const activationPromptedRef = useRef(false);
  const [syncState, setSyncState] = useState<DesktopSyncStateSnapshot | null>(null);
  const [status, setStatus] = useState<{
    connectionKind?: string;
    cloudUrl?: string;
    printerName?: string;
    appVersion?: string;
    backupCount?: number;
    backupMax?: number;
  }>({});

  const refreshStatus = useCallback(async (api: DesktopBridgeSnapshot) => {
    try {
      const [cfg, syncRes] = await Promise.all([api.getConfig?.(), api.sync?.getStatus?.()]);
      const nextSync = syncRes?.state || cfg?.syncState || null;
      if (nextSync) {
        setSyncState(nextSync);
        if (!nextSync.bootstrapCompleted && !nextSync.paired && !activationPromptedRef.current) {
          activationPromptedRef.current = true;
          setShowActivation(true);
        }
      }
      if (cfg) {
        setStatus({
          connectionKind: cfg.activeConnectionKind || 'local_hub',
          cloudUrl: cfg.remoteUrl || 'https://hafsahnuts.com',
          printerName: cfg.printerName || '',
          appVersion: cfg.appVersion || '2.0.0',
          backupCount: cfg.backupStatus?.totalFiles ?? 0,
          backupMax: cfg.backupStatus?.maxFiles ?? 30,
        });
      }
      // In Local-First Hub mode, the local app server is ALWAYS online for UI operations!
      if ((cfg?.activeConnectionKind || 'local_hub') === 'local_hub' && isAppOfflineNow()) {
        markNetworkConnectivityState(true);
      }
    } catch {
      // Non-fatal status read failure
    }
  }, []);

  useEffect(() => {
    const win = window as unknown as { mizanDesktop?: DesktopBridgeSnapshot };
    if (!win.mizanDesktop?.isDesktop) return;
    const api = win.mizanDesktop;
    setBridge(api);

    void refreshStatus(api);

    const onOutboxChanged = () => {
      void api.sync?.notifyLocalMutation?.();
      void refreshStatus(api);
    };
    const onConnChanged = () => void refreshStatus(api);
    const unsubConn = api.onConnectionEvent?.(() => void refreshStatus(api));
    const unsubSync = api.sync?.onSyncEvent?.((ev) => {
      if (ev.state) setSyncState(ev.state);
      if (ev.type === 'sync_started') {
        setSyncingNow(true);
      } else if (
        ev.type === 'sync_completed' ||
        ev.type === 'offline' ||
        ev.type === 'sync_error' ||
        ev.type === 'quarantine_added' ||
        ev.type === 'bootstrap_completed' ||
        ev.type === 'status_updated'
      ) {
        setSyncingNow(Boolean(ev.state?.syncing));
      }
      if (ev.type === 'new_online_orders' && Array.isArray(ev.orders) && ev.orders.length > 0) {
        playOnlineOrderAlertChime();
        const first = ev.orders[0];
        showToast(
          ev.orders.length === 1
            ? `طلب أونلاين جديد #${first.orderNumber}`
            : `وصلت ${ev.orders.length} طلبات أونلاين جديدة`,
          `${first.customerName} — ${Math.round(first.total)} ج.م`
        );
        void refreshStore({ force: true });
        broadcastLiveSync('all');
      } else if (ev.type === 'pull_applied' || ev.type === 'bootstrap_completed') {
        if (ev.type === 'bootstrap_completed' && ev.freshSession?.token) {
          notifyAdminSessionUpdated({
            token: ev.freshSession.token,
            role: ev.freshSession.role || 'super_admin',
            username: ev.freshSession.username,
            displayName: ev.freshSession.displayName,
            expiresAt: ev.freshSession.expiresAt,
          });
        }
        void refreshStore({ force: true });
        broadcastLiveSync('all');
      }
    });

    const unsubLiveMutations = subscribeLiveSync((ev) => {
      if (ev.scope && ev.scope !== 'all') {
        void api.sync?.notifyLocalMutation?.();
        void refreshStatus(api);
      }
    });

    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
    window.addEventListener(CONNECTIVITY_CHANGED_EVENT, onConnChanged);

    // Calm 3-minute safety status refresh
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshStatus(api);
    }, HYBRID_SYNC_CONFIG.OFFLINE_UPLOAD_SAFETY_MS);

    return () => {
      window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
      window.removeEventListener(CONNECTIVITY_CHANGED_EVENT, onConnChanged);
      unsubConn?.();
      unsubSync?.();
      unsubLiveMutations?.();
      window.clearInterval(timer);
    };
  }, [refreshStatus, refreshStore, showToast]);

  if (!bridge || pathname?.startsWith('/storefront-preview')) return null;

  const isPaired = Boolean(syncState?.paired);
  const isCloudReachable = Boolean(syncState?.cloudReachable);
  const pendingRevisions = syncState?.pendingRevisions ?? 0;
  const quarantineCount = syncState?.quarantine?.length ?? 0;

  const handleManualSyncNow = async (forcePush = true) => {
    if (!bridge.sync?.syncNow) return;
    setSyncingNow(true);
    try {
      await syncAllOfflineQueuesUnified().catch(() => {});
      const res = await bridge.sync.syncNow(forcePush);
      if (res?.state) setSyncState(res.state);
      if (res?.ok) {
        await refreshStore({ force: true });
        broadcastLiveSync('all');
        showToast('تمت المزامنة اليدوية بنجاح', 'المنتجات والمستخدمين والطلبات والمصروفات محدّثة الآن بين المحل والموقع');
      } else if (res?.error) {
        showToast('تعذر إتمام المزامنة حالياً', res.error);
      }
    } finally {
      setSyncingNow(false);
    }
  };

  const handleBootstrap = async (payload: {
    username?: string;
    password?: string;
    syncSecret?: string;
    cloudUrl?: string;
  }) => {
    if (!bridge.sync?.bootstrapFromCloud) {
      return { ok: false, error: 'واجهة التفعيل غير متاحة' };
    }
    await syncAllOfflineQueuesUnified().catch(() => {});
    const res = await bridge.sync.bootstrapFromCloud(payload);
    if (res?.state) setSyncState(res.state);
    if (res?.ok) {
      if (res.freshSession?.token) {
        notifyAdminSessionUpdated({
          token: res.freshSession.token,
          role: res.freshSession.role || 'super_admin',
          username: res.freshSession.username,
          displayName: res.freshSession.displayName,
          expiresAt: res.freshSession.expiresAt,
        });
      }
      await refreshStatus(bridge);
      await refreshStore({ force: true });
      broadcastLiveSync('all');
      const preservedMsg =
        (res.preservedLocalRecordsCount ?? 0) > 0
          ? ` وتم الحفاظ على ${res.preservedLocalRecordsCount} عملية محلية غير مرفوعة`
          : '';
      showToast(
        'تم تفعيل جهاز المحل ودمج البيانات بنجاح',
        `تم حفظ ${res.counts?.products ?? 0} صنف محلياً${preservedMsg}`
      );
    }
    return res;
  };

  return (
    <>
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

        {/* Left Side: Local-First Hub Indicator, Cloud Sync Center Trigger & Hardware Pills */}
        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <span
            className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold"
            title="يعمل على قاعدة البيانات المحلية SQLite WAL بسرعة فائقة واستقلالية كاملة عن الإنترنت"
          >
            <HardDrive className="w-3 h-3" />
            <span>محلي فائق</span>
          </span>

          {isPaired ? (
            <button
              type="button"
              disabled={syncingNow}
              onClick={() => void handleManualSyncNow(true)}
              title="تنفيذ أمر مزامنة مباشر الآن (سحب التحديثات وطلبات المتجر ثم رفع عمليات المحل)"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#D4AF37] hover:bg-[#c49f2e] text-[#231710] font-extrabold transition disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${syncingNow ? 'animate-spin' : ''}`} />
              <span>{syncingNow ? 'جاري المزامنة...' : 'مزامنة الآن'}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setShowSyncCenter(true)}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-bold transition cursor-pointer ${
              quarantineCount > 0
                ? 'bg-red-500/25 text-red-100 border border-red-400/50 hover:bg-red-500/35'
                : !isPaired
                  ? 'bg-[#D4AF37] text-[#231710] hover:bg-[#c49f2e]'
                  : pendingRevisions > 0
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40 hover:bg-amber-500/30'
                    : isCloudReachable
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                      : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700'
            }`}
            title="اضغط لفتح مركز المزامنة اليدوية ومراقبة طلبات الأونلاين"
          >
            {syncingNow ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : quarantineCount > 0 ? (
              <AlertTriangle className="w-3 h-3" />
            ) : isPaired && isCloudReachable ? (
              <Cloud className="w-3 h-3" />
            ) : (
              <CloudOff className="w-3 h-3" />
            )}
            <span>
              {quarantineCount > 0
                ? `مراجعة مزامنة (${quarantineCount})`
                : !isPaired
                  ? 'ربط بالسحابة'
                  : syncingNow
                    ? 'تفاصيل المزامنة'
                    : pendingRevisions > 0
                      ? `بانتظار أمر مزامنة (${pendingRevisions})`
                      : 'مزامنة يدوية'}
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
            title="حالة النسخ الاحتياطي المحلي اليومي"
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
            <span className="font-mono">v{status.appVersion || '2.0.0'}</span>
          </button>
        </div>
      </div>

      <DesktopSyncCenterModal
        open={showSyncCenter}
        syncState={syncState}
        cloudUrl={status.cloudUrl || 'https://hafsahnuts.com'}
        syncing={syncingNow}
        onClose={() => setShowSyncCenter(false)}
        onSyncNow={handleManualSyncNow}
        onOpenActivation={() => {
          setShowSyncCenter(false);
          setShowActivation(true);
        }}
        onClearQuarantine={async (id) => {
          const res = await bridge.sync?.clearQuarantine?.(id || '*');
          if (res?.state) setSyncState(res.state);
        }}
      />

      <DesktopActivationModal
        open={showActivation}
        defaultCloudUrl={status.cloudUrl || 'https://hafsahnuts.com'}
        canDismiss={Boolean(syncState?.bootstrapCompleted || syncState?.paired)}
        onClose={() => setShowActivation(false)}
        onBootstrap={handleBootstrap}
        onStartOffline={async () => {
          const res = await bridge.sync?.markOfflineStarted?.();
          if (res?.state) setSyncState(res.state);
        }}
      />
    </>
  );
}
