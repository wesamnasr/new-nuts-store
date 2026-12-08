'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Order, PosExpense, PosReturnRecord, PosShift } from '@/types/store';
import {
  getPosOfflineQueue,
  hydratePosOfflineQueueFromDesktop,
  POS_OFFLINE_QUEUE_STORAGE_KEY,
  syncPosOfflineQueue,
} from '@/lib/pos-offline';
import {
  detectDesktopLocalFailover,
  getPosOfflineOpsQueue,
  hydratePosOfflineOpsFromDesktop,
  POS_OFFLINE_OPS_STORAGE_KEY,
  type PosOfflineOpRecord,
} from '@/lib/pos-offline-ops';
import {
  getPosOfflineReturnsQueue,
  hydratePosOfflineReturnsFromDesktop,
  OFFLINE_OUTBOX_CHANGED_EVENT,
  POS_OFFLINE_RETURNS_STORAGE_KEY,
} from '@/lib/pos-offline-returns';
import { projectOfflineOperationsState } from '@/lib/pos-offline-state';
import { HYBRID_SYNC_CONFIG } from '@/lib/admin-offline-outbox';
import { markNetworkConnectivityState, isBrowserNetworkOffline } from '@/lib/offline-data-cache';

interface UsePosOfflineOutboxSyncParams {
  posAuthenticated: boolean;
  posToken: string;
  posStaffUsername?: string;
  selectedRegisterId: string;
  activeShift: PosShift | null;
  posShifts: PosShift[];
  posExpenses: PosExpense[];
  recentPosOrders: Order[];
  posReturns: PosReturnRecord[];
  suggestedOpeningFloat: number;
  fetchPosData: (overrideToken?: string, overrideRegisterId?: string) => Promise<void>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (title: string, sub?: string) => void;
  onRequiresRelogin?: () => void;
}

export function usePosOfflineOutboxSync({
  posAuthenticated,
  posToken,
  posStaffUsername,
  selectedRegisterId,
  activeShift,
  posShifts,
  posExpenses,
  recentPosOrders,
  posReturns,
  suggestedOpeningFloat,
  fetchPosData,
  refreshStore,
  showToast,
  onRequiresRelogin,
}: UsePosOfflineOutboxSyncParams) {
  const [isOnline, setIsOnline] = useState(true);
  const [isLocalFailover, setIsLocalFailover] = useState(false);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [syncProgressText, setSyncProgressText] = useState('');
  const [offlineInvoices, setOfflineInvoices] = useState<Order[]>([]);
  const [offlineReturns, setOfflineReturns] = useState<PosReturnRecord[]>([]);
  const [offlineOps, setOfflineOps] = useState<PosOfflineOpRecord[]>([]);
  const autoSyncedOnBootRef = useRef(false);

  const reloadLocalQueues = useCallback(() => {
    setOfflineInvoices(getPosOfflineQueue());
    setOfflineReturns(getPosOfflineReturnsQueue());
    setOfflineOps(getPosOfflineOpsQueue());
  }, []);

  const offlineQueueCount = offlineInvoices.length + offlineReturns.length + offlineOps.length;

  const setOfflineQueueCount = useCallback(
    (_count: number) => {
      reloadLocalQueues();
    },
    [reloadLocalQueues]
  );

  const markNetworkOffline = useCallback(() => {
    setIsOnline(false);
  }, []);

  const handleSyncOfflineQueue = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (isSyncingOffline || isLocalFailover) return;
      const [invs, rets, ops] = await Promise.all([
        hydratePosOfflineQueueFromDesktop(),
        hydratePosOfflineReturnsFromDesktop(),
        hydratePosOfflineOpsFromDesktop(),
      ]);
      setOfflineInvoices(invs);
      setOfflineReturns(rets);
      setOfflineOps(ops);
      if (invs.length === 0 && rets.length === 0 && ops.length === 0) return;

      setIsSyncingOffline(true);
      setSyncProgressText('');
      try {
        const res = await syncPosOfflineQueue(posToken, {
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          onProgress: ({ done, total }) => {
            if (total > 0) setSyncProgressText(`جارٍ المزامنة ${done} / ${total}...`);
          },
        });
        reloadLocalQueues();
        if (res.requiresRelogin) {
          showToast(
            'انتهت صلاحية الجلسة بعد فترة الانقطاع',
            'سجّل الدخول أونلاين الآن لإتمام رفع كل العمليات المحفوظة تلقائياً'
          );
          onRequiresRelogin?.();
          return;
        }
        if (res.success) {
          setIsOnline(true);
          await fetchPosData();
          await refreshStore({ force: true });
          const totalSynced = res.syncedCount + res.syncedReturnsCount + (res.syncedOpsCount || 0);
          if (totalSynced > 0) {
            const details: string[] = [];
            if (res.syncedCount > 0) details.push(`${res.syncedCount} فاتورة`);
            if (res.syncedReturnsCount > 0) details.push(`${res.syncedReturnsCount} مرتجع`);
            if ((res.syncedOpsCount || 0) > 0) details.push(`${res.syncedOpsCount} عملية وردية/مصروف`);
            showToast(
              `تمت مزامنة ${details.join(' و ')} مع السحابة بنجاح`,
              res.remainingCount > 0 ? `المتبقي: ${res.remainingCount}` : 'تمت مطابقة الداتابيز المحلية والأونلاين بالكامل'
            );
          }
        } else if (!silent) {
          showToast('تعذر إتمام مزامنة العمليات المحلية', res.error);
        } else if (res.networkError) {
          setIsOnline(false);
        }
      } catch (e: unknown) {
        if (!silent) {
          showToast('خطأ في الاتصال أثناء المزامنة', e instanceof Error ? e.message : undefined);
        } else {
          setIsOnline(false);
        }
      } finally {
        setIsSyncingOffline(false);
        setSyncProgressText('');
      }
    },
    [
      isSyncingOffline,
      isLocalFailover,
      posToken,
      selectedRegisterId,
      activeShift?.id,
      fetchPosData,
      refreshStore,
      showToast,
      onRequiresRelogin,
      reloadLocalQueues,
    ]
  );

  // Hydrate crash-safe SQLite outbox + detect Desktop `local_failover` mode + listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    void detectDesktopLocalFailover().then((inFailover) => {
      if (!active) return;
      setIsLocalFailover(inFailover);
      setIsOnline(inFailover ? false : !isBrowserNetworkOffline());
    });

    reloadLocalQueues();
    void Promise.all([
      hydratePosOfflineQueueFromDesktop(),
      hydratePosOfflineReturnsFromDesktop(),
      hydratePosOfflineOpsFromDesktop(),
    ]).then(([invs, rets, ops]) => {
      if (!active) return;
      setOfflineInvoices(invs);
      setOfflineReturns(rets);
      setOfflineOps(ops);
    });

    const onOutboxChanged = () => reloadLocalQueues();
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === POS_OFFLINE_QUEUE_STORAGE_KEY ||
        e.key === POS_OFFLINE_RETURNS_STORAGE_KEY ||
        e.key === POS_OFFLINE_OPS_STORAGE_KEY
      ) {
        reloadLocalQueues();
      }
    };
    const handleOnline = () => {
      void detectDesktopLocalFailover().then((inFailover) => {
        if (inFailover) {
          setIsLocalFailover(true);
          setIsOnline(false);
          return;
        }
        setIsOnline(true);
        reloadLocalQueues();
        const hasPending =
          getPosOfflineQueue().length > 0 ||
          getPosOfflineReturnsQueue().length > 0 ||
          getPosOfflineOpsQueue().length > 0;
        if (hasPending) {
          void handleSyncOfflineQueue({ silent: true });
        } else {
          void fetchPosData();
          void refreshStore({ force: true });
        }
      });
    };
    const handleOffline = () => {
      // Local-First Hub: the loopback server stays reachable without internet
      if (!isBrowserNetworkOffline()) return;
      setIsOnline(false);
      reloadLocalQueues();
    };

    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      active = false;
      window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [handleSyncOfflineQueue, reloadLocalQueues, fetchPosData, refreshStore]);

  // Silent auto-replay on boot / post-login once authenticated & connected to Cloud
  useEffect(() => {
    if (!posAuthenticated || !isOnline || isLocalFailover || offlineQueueCount <= 0 || isSyncingOffline) return;
    if (autoSyncedOnBootRef.current) return;
    autoSyncedOnBootRef.current = true;
    void handleSyncOfflineQueue({ silent: true });
  }, [posAuthenticated, isOnline, isLocalFailover, offlineQueueCount, isSyncingOffline, handleSyncOfflineQueue]);

  // Reset boot sync flag if user logs in fresh or queue grows while offline
  useEffect(() => {
    if (!posAuthenticated || !isOnline) {
      autoSyncedOnBootRef.current = false;
    }
  }, [posAuthenticated, isOnline]);

  // Hybrid Smart Sync: adaptive lightweight HEAD connectivity probe (15s -> 30s -> 60s -> 120s -> 180s)
  useEffect(() => {
    if (!posAuthenticated || isOnline || isLocalFailover) return;
    let cancelled = false;
    let stepIdx = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const scheduleProbe = () => {
      const steps = HYBRID_SYNC_CONFIG.OFFLINE_PROBE_BACKOFF_STEPS_MS;
      const delay = steps[Math.min(stepIdx, steps.length - 1)];
      timerId = setTimeout(async () => {
        if (cancelled) return;
        if (typeof document !== 'undefined' && document.hidden) {
          scheduleProbe();
          return;
        }
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3000);
        try {
          const res = await fetch('/api/desktop-update', {
            method: 'HEAD',
            cache: 'no-store',
            signal: ctrl.signal,
          });
          clearTimeout(t);
          if (res.ok) {
            markNetworkConnectivityState(true);
            setIsOnline(true);
            const hasPending =
              getPosOfflineQueue().length > 0 ||
              getPosOfflineReturnsQueue().length > 0 ||
              getPosOfflineOpsQueue().length > 0;
            if (hasPending) {
              void handleSyncOfflineQueue({ silent: true });
            } else {
              void fetchPosData();
              void refreshStore({ force: true });
            }
            return;
          }
        } catch {
          clearTimeout(t);
        }
        stepIdx = Math.min(stepIdx + 1, steps.length - 1);
        scheduleProbe();
      }, delay);
    };

    scheduleProbe();
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [posAuthenticated, isOnline, isLocalFailover, handleSyncOfflineQueue, fetchPosData, refreshStore]);

  // Full chronological projection — shifts, expenses, cash movements, invoices & returns stay live offline
  const projected = useMemo(
    () =>
      projectOfflineOperationsState({
        baseActiveShift: activeShift,
        baseShifts: posShifts,
        baseExpenses: posExpenses,
        baseOrders: recentPosOrders,
        baseReturns: posReturns,
        selectedRegisterId,
        actorUsername: posStaffUsername,
        offlineOps,
        offlineInvoices,
        offlineReturns,
      }),
    [
      activeShift,
      posShifts,
      posExpenses,
      recentPosOrders,
      posReturns,
      selectedRegisterId,
      posStaffUsername,
      offlineOps,
      offlineInvoices,
      offlineReturns,
    ]
  );

  const effectiveSuggestedOpeningFloat =
    offlineOps.length > 0 ? projected.effectiveSuggestedOpeningFloat : suggestedOpeningFloat;

  return {
    isOnline: isOnline && !isLocalFailover,
    isLocalFailover,
    offlineQueueCount,
    setOfflineQueueCount,
    isSyncingOffline,
    syncProgressText,
    markNetworkOffline,
    handleSyncOfflineQueue,
    effectiveRecentPosOrders: projected.effectiveRecentPosOrders,
    effectivePosReturns: projected.effectivePosReturns,
    effectiveActiveShift: projected.effectiveActiveShift,
    effectivePosShifts: projected.effectivePosShifts,
    effectivePosExpenses: projected.effectivePosExpenses,
    effectiveSuggestedOpeningFloat,
  };
}
