'use client';

import { useEffect, useRef } from 'react';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

interface UsePosRealtimeSseParams {
  enabled: boolean;
  onOrderEvent: (eventType: 'new_online_order' | 'orders_updated', payload: Record<string, unknown>) => void;
}

/**
 * Lightweight EventSource client for `GET /api/pos/events`.
 * Delivers real-time mobile/web order arrivals to Desktop POS and Admin within seconds
 * without leaking EventSource connections on unmount or offline states.
 */
export function usePosRealtimeSse({ enabled, onOrderEvent }: UsePosRealtimeSseParams) {
  const callbackRef = useRef(onOrderEvent);
  callbackRef.current = onOrderEvent;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof EventSource === 'undefined') return;

    let es: EventSource | null = null;

    const closeStream = () => {
      try {
        es?.close();
      } catch {}
      es = null;
    };

    const openStream = () => {
      if (es || isBrowserNetworkOffline()) return;
      try {
        es = new EventSource('/api/pos/events', { withCredentials: true });
        const handleIncoming =
          (type: 'new_online_order' | 'orders_updated') => (ev: MessageEvent) => {
            try {
              const parsed = ev.data ? JSON.parse(ev.data) : {};
              callbackRef.current(type, parsed);
            } catch {
              callbackRef.current(type, {});
            }
          };
        es.addEventListener('new_online_order', handleIncoming('new_online_order') as EventListener);
        es.addEventListener('orders_updated', handleIncoming('orders_updated') as EventListener);
      } catch {
        es = null;
      }
    };

    if (!isBrowserNetworkOffline()) openStream();

    const onOffline = () => {
      if (isBrowserNetworkOffline()) closeStream();
    };
    const onOnline = () => openStream();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      closeStream();
    };
  }, [enabled]);
}
