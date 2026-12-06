'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CloudUpload, RefreshCw } from 'lucide-react';
import {
  getPendingCatalogProductsCount,
  syncPendingCatalogBatches,
} from '@/lib/catalog-offline-outbox';
import { OFFLINE_OUTBOX_CHANGED_EVENT } from '@/lib/pos-offline-returns';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

interface CatalogPendingSyncBannerProps {
  adminToken?: string;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function CatalogPendingSyncBanner({
  adminToken,
  refreshStore,
  showToast,
}: CatalogPendingSyncBannerProps) {
  const [pending, setPending] = useState({ batchesCount: 0, productsCount: 0 });
  const [syncing, setSyncing] = useState(false);
  const lockRef = useRef(false);

  const refreshPendingCount = useCallback(async () => {
    const info = await getPendingCatalogProductsCount().catch(() => ({
      batchesCount: 0,
      productsCount: 0,
    }));
    setPending(info);
    return info;
  }, []);

  const runSyncNow = useCallback(
    async (explicitClick: boolean) => {
      if (lockRef.current) return;
      const info = await refreshPendingCount();
      if (info.batchesCount === 0) return;
      if (isBrowserNetworkOffline()) {
        if (explicitClick) {
          showToast('لا يوجد اتصال بالإنترنت حالياً — سيتم الرفع تلقائياً فور عودة الاتصال', 'error');
        }
        return;
      }

      lockRef.current = true;
      setSyncing(true);
      try {
        const res = await syncPendingCatalogBatches(adminToken);
        await refreshPendingCount();
        if (res.success && res.syncedProductsCount > 0) {
          await refreshStore({ force: true });
          showToast(
            `تم رفع ومزامنة ${res.syncedProductsCount} منتج مع قاعدة البيانات السحابية بنجاح`
          );
        } else if (explicitClick && !res.success && res.error) {
          showToast(res.error, 'error');
        }
      } finally {
        lockRef.current = false;
        setSyncing(false);
      }
    },
    [adminToken, refreshPendingCount, refreshStore, showToast]
  );

  useEffect(() => {
    void refreshPendingCount().then((info) => {
      if (info.batchesCount > 0) void runSyncNow(false);
    });

    const onOutboxChanged = () => void refreshPendingCount();
    const onOnline = () => void runSyncNow(false);

    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
    window.addEventListener('online', onOnline);

    const desktopApi = (
      window as unknown as {
        mizanDesktop?: {
          onConnectionEvent?: (cb: () => void) => () => void;
        };
      }
    ).mizanDesktop;
    const unsubDesktop = desktopApi?.onConnectionEvent?.(() => {
      void runSyncNow(false);
    });

    return () => {
      window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, onOutboxChanged);
      window.removeEventListener('online', onOnline);
      unsubDesktop?.();
    };
  }, [refreshPendingCount, runSyncNow]);

  if (pending.batchesCount === 0) return null;

  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 text-xs font-bold text-amber-950">
        <CloudUpload className="w-4 h-4 text-amber-700 shrink-0" />
        <span>
          يوجد <strong>{pending.productsCount}</strong> منتج محفوظ محلياً ({pending.batchesCount}{' '}
          دفعة) بانتظار الرفع والمزامنة مع قاعدة البيانات السحابية فور توفر الاتصال.
        </span>
      </div>

      <button
        type="button"
        disabled={syncing}
        onClick={() => void runSyncNow(true)}
        className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition shrink-0"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
        <span>{syncing ? 'جاري الرفع والمزامنة...' : 'رفع ومزامنة الآن'}</span>
      </button>
    </div>
  );
}
