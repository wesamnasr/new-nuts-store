'use client';

/**
 * Unified Client Live-Sync Bus (`src/lib/live-sync.ts`)
 *
 * Broadcasts instant data mutation signals across:
 * 1) Same browser tab (`window` custom event) — immediately refreshes standalone report views
 *    (Trial Balance, Stock Card, Treasury, Audit Logs, Supply Ledger) and `StoreContext`.
 * 2) Other open tabs/windows on the same machine (`localStorage` storage event + BroadcastChannel).
 */

export const STORE_SYNC_STORAGE_KEY = 'new_nuts_store_sync_v1';
export const STORE_SYNC_EVENT_NAME = 'hafsa:store-sync-updated';
const BROADCAST_CHANNEL_NAME = 'hafsa_roastery_live_sync_v1';

export type LiveSyncScope =
  | 'all'
  | 'sale'
  | 'return'
  | 'supply'
  | 'supply_return'
  | 'inventory'
  | 'treasury'
  | 'shift'
  | 'expense';

export interface LiveSyncDetail {
  scope: LiveSyncScope;
  ts: number;
}

/**
 * Broadcasts a live update signal after any financial or inventory mutation completes.
 */
export function broadcastLiveSync(scope: LiveSyncScope = 'all'): void {
  if (typeof window === 'undefined') return;
  const detail: LiveSyncDetail = { scope, ts: Date.now() };
  try {
    window.dispatchEvent(new CustomEvent<LiveSyncDetail>(STORE_SYNC_EVENT_NAME, { detail }));
  } catch {
    try {
      window.dispatchEvent(new Event(STORE_SYNC_EVENT_NAME));
    } catch {}
  }
  try {
    localStorage.setItem(STORE_SYNC_STORAGE_KEY, JSON.stringify(detail));
  } catch {}
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage(detail);
      ch.close();
    }
  } catch {}
}

/**
 * Subscribes a report or workspace component to live mutation signals (same tab + cross-tab).
 */
export function subscribeLiveSync(onSync: (detail: LiveSyncDetail) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleCustom = (ev: Event) => {
    const custom = ev as CustomEvent<LiveSyncDetail | undefined>;
    onSync(custom.detail && typeof custom.detail.ts === 'number' ? custom.detail : { scope: 'all', ts: Date.now() });
  };

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key !== STORE_SYNC_STORAGE_KEY) return;
    let parsed: LiveSyncDetail = { scope: 'all', ts: Date.now() };
    if (ev.newValue) {
      try {
        const obj = JSON.parse(ev.newValue);
        if (obj && typeof obj.ts === 'number') {
          parsed = { scope: obj.scope || 'all', ts: obj.ts };
        }
      } catch {}
    }
    onSync(parsed);
  };

  window.addEventListener(STORE_SYNC_EVENT_NAME, handleCustom);
  window.addEventListener('storage', handleStorage);

  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.onmessage = (ev: MessageEvent) => {
        const data = ev.data as LiveSyncDetail | undefined;
        onSync(data && typeof data.ts === 'number' ? data : { scope: 'all', ts: Date.now() });
      };
    }
  } catch {
    ch = null;
  }

  return () => {
    window.removeEventListener(STORE_SYNC_EVENT_NAME, handleCustom);
    window.removeEventListener('storage', handleStorage);
    try {
      ch?.close();
    } catch {}
  };
}
