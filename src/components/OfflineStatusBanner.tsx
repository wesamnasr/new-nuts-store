'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Cloud, CloudOff, RefreshCw, CheckCircle2 } from 'lucide-react';
import {
  CONNECTIVITY_CHANGED_EVENT,
  getOfflineMirrorMeta,
  isAppOfflineNow,
  markNetworkConnectivityState,
} from '@/lib/offline-data-cache';
import {
  getCombinedOfflinePendingCount,
  HYBRID_SYNC_CONFIG,
  syncAllOfflineQueuesUnified,
} from '@/lib/admin-offline-outbox';
import { OFFLINE_OUTBOX_CHANGED_EVENT } from '@/lib/pos-offline-returns';
import { useStore } from '@/context/StoreContext';

interface OfflineStatusBannerProps {
  token?: string;
  onSynced?: () => void;
}

/**
 * Single Persistent Sticky Offline & Sync Status Strip (Web Browsers).
 * - Automatically yields to `DesktopStatusBar` inside Electron so there is NEVER a duplicate bar.
 * - Eliminates repetitive per-tab "no connection" alerts by giving ONE calm, persistent indicator
 *   at the very top of the screen + Hybrid Smart Sync (instant on reconnect + adaptive backoff probe).
 */
export default function OfflineStatusBanner({
  token,
  onSynced,
}: OfflineStatusBannerProps = {}) {
  const pathname = usePathname() || '';
  const isStaffRoute =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/pos') ||
    pathname.startsWith('/rider') ||
    pathname.startsWith('/cashier') ||
    pathname.startsWith('/accountant');
  const { refreshStore, showToast } = useStore();
  const [isDesktop, setIsDesktop] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [justSyncedCount, setJustSyncedCount] = useState(0);
  const syncLockRef = useRef(false);
  const probeStepRef = useRef(0);

  const refreshLocalCounts = useCallback(() => {
    setIsOffline(isAppOfflineNow());
    setPendingTotal(getCombinedOfflinePendingCount().total);
    setLastSyncedAt(getOfflineMirrorMeta().lastSyncedAt);
  }, []);

  const runSync = useCallback(
    async (manual = false) => {
      if (syncLockRef.current) return;
      const counts = getCombinedOfflinePendingCount();
      if (counts.total === 0) {
        setPendingTotal(0);
        return;
      }
      if (isAppOfflineNow() && !manual) return;

      syncLockRef.current = true;
      setSyncing(true);
      try {
        const res = await syncAllOfflineQueuesUnified(token);
        refreshLocalCounts();
        if (res.totalSynced > 0) {
          setJustSyncedCount(res.totalSynced);
          await refreshStore({ force: true });
          onSynced?.();
          showToast(
            'تمت مزامنة التغييرات مع السحابة تلقائياً',
            `تم رفع ${res.totalSynced} عملية محفوظة محلياً بنجاح`
          );
          setTimeout(() => setJustSyncedCount(0), 5000);
        } else if (manual && res.error && !res.networkError) {
          showToast('تنبيه المزامنة', res.error);
        }
      } finally {
        syncLockRef.current = false;
        setSyncing(false);
      }
    },
    [token, refreshLocalCounts, refreshStore, onSynced, showToast]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as unknown as { mizanDesktop?: { isDesktop?: boolean } };
    if (win.mizanDesktop?.isDesktop) {
      setIsDesktop(true);
      return;
    }

    refreshLocalCounts();

    const handleOnline = () => {
      probeStepRef.current = 0;
      markNetworkConnectivityState(true);
      refreshLocalCounts();
      void runSync(false);
    };
    const handleOffline = () => {
      markNetworkConnectivityState(false);
      refreshLocalCounts();
    };
    const handleConnectivityChange = () => refreshLocalCounts();
    const handleOutboxChange = () => refreshLocalCounts();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(CONNECTIVITY_CHANGED_EVENT, handleConnectivityChange);
    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, handleOutboxChange);

    // Calm 3-minute safety sync check ONLY when online & pending > 0 (0 bytes when idle)
    const safetyTimer = window.setInterval(() => {
      if (document.hidden) return;
      if (!isAppOfflineNow() && getCombinedOfflinePendingCount().total > 0) {
        void runSync(false);
      }
    }, HYBRID_SYNC_CONFIG.OFFLINE_UPLOAD_SAFETY_MS);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(CONNECTIVITY_CHANGED_EVENT, handleConnectivityChange);
      window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, handleOutboxChange);
      window.clearInterval(safetyTimer);
    };
  }, [refreshLocalCounts, runSync]);

  // Adaptive lightweight connectivity probe while offline (15s -> 30s -> 60s -> 120s -> 180s)
  useEffect(() => {
    if (isDesktop || !isOffline || typeof window === 'undefined') return;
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
            refreshLocalCounts();
            await runSync(false);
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
  }, [isDesktop, isOffline, refreshLocalCounts, runSync, refreshStore]);

  // Inside Electron, `DesktopStatusBar` is already the single sticky top status strip.
  // On public customer storefront pages (and preview), stay hidden so shopping UI stays clean.
  if (isDesktop || !isStaffRoute || pathname.startsWith('/storefront-preview')) return null;
  if (!isOffline && pendingTotal === 0 && justSyncedCount === 0) return null;

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className={`sticky top-0 z-[55] w-full px-3 sm:px-5 py-1.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2 border-b shadow-xs print:hidden ${
        isOffline
          ? 'bg-[#231710] text-[#FAF6F0] border-[#D4AF37]/40'
          : pendingTotal > 0
            ? 'bg-amber-50 text-amber-950 border-amber-300'
            : 'bg-emerald-50 text-emerald-900 border-emerald-200'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isOffline ? (
          <CloudOff className="w-4 h-4 text-[#D4AF37] shrink-0" />
        ) : syncing ? (
          <RefreshCw className="w-4 h-4 text-amber-700 animate-spin shrink-0" />
        ) : pendingTotal > 0 ? (
          <Cloud className="w-4 h-4 text-amber-700 shrink-0" />
        ) : (
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
        )}
        <span className="truncate">
          {isOffline
            ? `وضع أوفلاين — تعمل على النسخة المحلية الكاملة${pendingTotal > 0 ? ` • ${pendingTotal} عملية بانتظار الرفع التلقائي` : ' • كل تعديلاتك تُحفظ وتُرفع تلقائياً فور عودة الاتصال'}`
            : pendingTotal > 0
              ? syncing
                ? `جاري رفع ${pendingTotal} عملية معلّقة إلى السحابة...`
                : `تم الاتصال — يوجد ${pendingTotal} عملية بانتظار المزامنة`
              : `تمت المزامنة بنجاح (${justSyncedCount} عملية)`}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0 text-[11px]">
        {formattedLastSync && isOffline && (
          <span className="hidden sm:inline text-[#F4D393]/85">
            آخر تحديث: {formattedLastSync}
          </span>
        )}
        {isOffline && pendingTotal === 0 && (
          <button
            type="button"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                const res = await fetch('/api/desktop-update', { method: 'HEAD', cache: 'no-store' });
                if (res.ok) {
                  markNetworkConnectivityState(true);
                  refreshLocalCounts();
                  await refreshStore({ force: true });
                  showToast('تم استعادة الاتصال بالسحابة', 'البيانات محدثة الآن');
                }
              } catch {
                showToast('لا يزال الجهاز أوفلاين', 'سيتم الاتصال تلقائياً فور عودة الإنترنت');
              } finally {
                setSyncing(false);
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-black transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'جاري الفحص...' : 'إعادة الاتصال الآن'}</span>
          </button>
        )}
        {pendingTotal > 0 && (
          <button
            type="button"
            disabled={syncing}
            onClick={() => void runSync(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-black transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'جاري الرفع...' : 'مزامنة الآن'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
