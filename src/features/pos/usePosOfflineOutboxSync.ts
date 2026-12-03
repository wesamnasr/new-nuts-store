'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Order, PosReturnRecord, PosShift } from '@/types/store';
import {
  getPosOfflineQueue,
  hydratePosOfflineQueueFromDesktop,
  POS_OFFLINE_QUEUE_STORAGE_KEY,
  syncPosOfflineQueue,
} from '@/lib/pos-offline';
import {
  getPosOfflineReturnsQueue,
  hydratePosOfflineReturnsFromDesktop,
  OFFLINE_OUTBOX_CHANGED_EVENT,
  POS_OFFLINE_RETURNS_STORAGE_KEY,
} from '@/lib/pos-offline-returns';
import {
  applyOfflineDeltasToShift,
  mergeOrdersWithOfflineOutbox,
  mergeReturnsWithOfflineOutbox,
} from '@/lib/pos-offline-state';

interface UsePosOfflineOutboxSyncParams {
  posAuthenticated: boolean;
  posToken: string;
  selectedRegisterId: string;
  activeShift: PosShift | null;
  recentPosOrders: Order[];
  posReturns: PosReturnRecord[];
  fetchPosData: (overrideToken?: string, overrideRegisterId?: string) => Promise<void>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (title: string, sub?: string) => void;
}

export function usePosOfflineOutboxSync({
  posAuthenticated,
  posToken,
  selectedRegisterId,
  activeShift,
  recentPosOrders,
  posReturns,
  fetchPosData,
  refreshStore,
  showToast,
}: UsePosOfflineOutboxSyncParams) {
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [offlineInvoices, setOfflineInvoices] = useState<Order[]>([]);
  const [offlineReturns, setOfflineReturns] = useState<PosReturnRecord[]>([]);
  const autoSyncedOnBootRef = useRef(false);

  const reloadLocalQueues = useCallback(() => {
    const invs = getPosOfflineQueue();
    const rets = getPosOfflineReturnsQueue();
    setOfflineInvoices(invs);
    setOfflineReturns(rets);
  }, []);

  const offlineQueueCount = offlineInvoices.length + offlineReturns.length;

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
      if (isSyncingOffline) return;
      const [invs, rets] = await Promise.all([
        hydratePosOfflineQueueFromDesktop(),
        hydratePosOfflineReturnsFromDesktop(),
      ]);
      setOfflineInvoices(invs);
      setOfflineReturns(rets);
      if (invs.length === 0 && rets.length === 0) return;

      setIsSyncingOffline(true);
      try {
        const res = await syncPosOfflineQueue(posToken, {
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
        });
        reloadLocalQueues();
        if (res.success) {
          setIsOnline(true);
          await fetchPosData();
          await refreshStore();
          const totalSynced = res.syncedCount + res.syncedReturnsCount;
          if (totalSynced > 0) {
            const details: string[] = [];
            if (res.syncedCount > 0) details.push(`${res.syncedCount} فاتورة`);
            if (res.syncedReturnsCount > 0) details.push(`${res.syncedReturnsCount} مرتجع`);
            showToast(
              `تمت مزامنة ${details.join(' و ')} مع السيرفر بنجاح`,
              res.remainingCount > 0 ? `المتبقي: ${res.remainingCount}` : 'تمت مطابقة كل السجلات بالكامل'
            );
          }
        } else if (!silent) {
          showToast('تعذر إتمام مزامنة العمليات المحلية', res.error);
        } else {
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
      }
    },
    [
      isSyncingOffline,
      posToken,
      selectedRegisterId,
      activeShift?.id,
      fetchPosData,
      refreshStore,
      showToast,
      reloadLocalQueues,
    ]
  );

  // Hydrate crash-safe SQLite outbox + live outbox event listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    reloadLocalQueues();
    void Promise.all([
      hydratePosOfflineQueueFromDesktop(),
      hydratePosOfflineReturnsFromDesktop(),
    ]).then(([invs, rets]) => {
      setOfflineInvoices(invs);
      setOfflineReturns(rets);
    });

    const onOutboxChanged = () => reloadLocalQueues();
    const onStorage = (e: StorageEvent) => {
      if (e.key === POS_OFFLINE_QUEUE_STORAGE_KEY || e.key === POS_OFFLINE_RETURNS_STORAGE_KEY) {
        reloadLocalQueues();
      }
    };
    const handleOnline = () => {
      setIsOnline(true);
      reloadLocalQueues();
      if (getPosOfflineQueue().length > 0 || getPosOfflineReturnsQueue().length > 0) {
        void handleSyncOfflineQueue({ silent: true });
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      reloadLocalQueues();
    };

    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [handleSyncOfflineQueue, reloadLocalQueues]);

  // Silent auto-replay on boot once authenticated & online (never spams error toasts if offline)
  useEffect(() => {
    if (!posAuthenticated || !isOnline || offlineQueueCount <= 0 || isSyncingOffline) return;
    if (autoSyncedOnBootRef.current) return;
    autoSyncedOnBootRef.current = true;
    void handleSyncOfflineQueue({ silent: true });
  }, [posAuthenticated, isOnline, offlineQueueCount, isSyncingOffline, handleSyncOfflineQueue]);

  // Quiet background connectivity probe when offline so sync resumes automatically upon reconnect
  useEffect(() => {
    if (!posAuthenticated || isOnline) return;
    const probeTimer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      try {
        const res = await fetch('/api/desktop-update', { cache: 'no-store', signal: ctrl.signal });
        clearTimeout(t);
        if (res.ok) {
          setIsOnline(true);
          if (getPosOfflineQueue().length > 0 || getPosOfflineReturnsQueue().length > 0) {
            void handleSyncOfflineQueue({ silent: true });
          } else {
            void fetchPosData();
          }
        }
      } catch {
        clearTimeout(t);
      }
    }, 15000);
    return () => clearInterval(probeTimer);
  }, [posAuthenticated, isOnline, handleSyncOfflineQueue, fetchPosData]);

  // Live merged views — offline invoices & offline returns appear IMMEDIATELY in tables & shift totals
  const effectiveRecentPosOrders = useMemo(
    () => mergeOrdersWithOfflineOutbox(recentPosOrders, offlineInvoices, offlineReturns),
    [recentPosOrders, offlineInvoices, offlineReturns]
  );

  const effectivePosReturns = useMemo(
    () => mergeReturnsWithOfflineOutbox(posReturns, offlineReturns),
    [posReturns, offlineReturns]
  );

  const effectiveActiveShift = useMemo(() => {
    const syncedKeys = new Set<string>();
    for (const o of recentPosOrders) {
      syncedKeys.add(o.id);
      if (o.orderNumber) syncedKeys.add(o.orderNumber);
      if (o.clientIdempotencyKey) syncedKeys.add(o.clientIdempotencyKey);
    }
    return applyOfflineDeltasToShift(activeShift, offlineInvoices, offlineReturns, syncedKeys);
  }, [activeShift, offlineInvoices, offlineReturns, recentPosOrders]);

  return {
    isOnline,
    offlineQueueCount,
    setOfflineQueueCount,
    isSyncingOffline,
    markNetworkOffline,
    handleSyncOfflineQueue,
    effectiveRecentPosOrders,
    effectivePosReturns,
    effectiveActiveShift,
  };
}
