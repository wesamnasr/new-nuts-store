/**
 * Desktop Cloud-First Failover, Auto-Recovery & Legacy Local DB Drain (`desktop/cloud-failover.js`)
 *
 * Guarantees that:
 * 1. Cloud (`https://hafsahnuts.com`) is ALWAYS the permanent primary operational source of truth.
 * 2. When offline at boot, Desktop starts an emergency local UI shell (`local_failover`) while
 *    continuously monitoring Cloud reachability in the background.
 * 3. The moment internet returns (even after 30+ days offline), Desktop automatically transitions
 *    back to Cloud and triggers full chronological merge of the shared SQLite outbox.
 * 4. Any legacy orders created while previously stuck in `mode: "local"` are safely drained once
 *    into the SQLite outbox with deterministic idempotency keys so zero invoices are lost.
 */

const fs = require('fs');
const { checkUrlReachable } = require('./runtime-config');

/**
 * Safely drains any legacy un-synced orders/returns from `AppData/data/store-db.json`
 * into the crash-safe SQLite outbox (idempotent — tracks drained IDs in `desktop-config.json`).
 */
function drainLegacyLocalDbToOutbox({ persistentDbPath, offlineStore, readConfig, saveConfig }) {
  try {
    if (!persistentDbPath || !fs.existsSync(persistentDbPath)) {
      return { drainedInvoices: 0, drainedReturns: 0 };
    }
    const raw = fs.readFileSync(persistentDbPath, 'utf-8');
    if (!raw || !raw.trim()) return { drainedInvoices: 0, drainedReturns: 0 };
    const parsed = JSON.parse(raw);
    const localOrders = Array.isArray(parsed?.orders) ? parsed.orders : [];
    const localReturns = Array.isArray(parsed?.posReturns) ? parsed.posReturns : [];
    if (localOrders.length === 0 && localReturns.length === 0) {
      return { drainedInvoices: 0, drainedReturns: 0 };
    }

    const cfg = readConfig();
    const drainedOrderIds = new Set(
      Array.isArray(cfg.drainedLegacyOrderIds) ? cfg.drainedLegacyOrderIds.map(String) : []
    );
    const drainedReturnIds = new Set(
      Array.isArray(cfg.drainedLegacyReturnIds) ? cfg.drainedLegacyReturnIds.map(String) : []
    );

    let drainedInvoices = 0;
    let drainedReturns = 0;

    for (const ord of localOrders) {
      if (!ord || typeof ord !== 'object') continue;
      const ordKey = String(ord.clientIdempotencyKey || ord.id || ord.orderNumber || '').trim();
      if (!ordKey || drainedOrderIds.has(ordKey)) continue;
      if (!Array.isArray(ord.items) || ord.items.length === 0) continue;

      const deterministicKey = ord.clientIdempotencyKey || `legacy-local-ord-${ord.id || ord.orderNumber}`;
      offlineStore.enqueueInvoice({
        ...ord,
        clientIdempotencyKey: deterministicKey,
        queuedAt: ord.createdAt || new Date().toISOString(),
        notes: ord.notes
          ? `[ترحيل تلقائي من الوضع المحلي] ${ord.notes}`
          : '[ترحيل تلقائي من الوضع المحلي]',
      });
      drainedOrderIds.add(ordKey);
      drainedOrderIds.add(deterministicKey);
      drainedInvoices++;
    }

    for (const ret of localReturns) {
      if (!ret || typeof ret !== 'object') continue;
      const retKey = String(ret.clientIdempotencyKey || ret.id || ret.returnNumber || '').trim();
      if (!retKey || drainedReturnIds.has(retKey)) continue;
      if (!Array.isArray(ret.items) || ret.items.length === 0) continue;

      const deterministicKey = ret.clientIdempotencyKey || `legacy-local-ret-${ret.id || ret.returnNumber}`;
      offlineStore.enqueueReturn({
        ...ret,
        clientIdempotencyKey: deterministicKey,
        queuedAt: ret.createdAt || new Date().toISOString(),
      });
      drainedReturnIds.add(retKey);
      drainedReturnIds.add(deterministicKey);
      drainedReturns++;
    }

    if (drainedInvoices > 0 || drainedReturns > 0) {
      saveConfig({
        ...cfg,
        drainedLegacyOrderIds: Array.from(drainedOrderIds).slice(-500),
        drainedLegacyReturnIds: Array.from(drainedReturnIds).slice(-500),
        lastLegacyDrainAt: new Date().toISOString(),
      });
    }

    return { drainedInvoices, drainedReturns };
  } catch (err) {
    console.warn('[Desktop Failover] Legacy local DB drain skipped:', err?.message);
    return { drainedInvoices: 0, drainedReturns: 0 };
  }
}

/**
 * Monitors Cloud reachability while running in `local_failover` using Hybrid Smart Sync
 * adaptive backoff (15s -> 30s -> 60s -> 120s -> 180s) with an ultra-lightweight HEAD probe
 * (`HEAD /api/desktop-update`, ~200 bytes, zero DB query) and automatically transitions back to Cloud.
 */
const DEFAULT_BACKOFF_STEPS_MS = [15000, 30000, 60000, 120000, 180000];

function createCloudRecoveryMonitor({
  getConnectionKind,
  getCloudUrl,
  onCloudRestored,
  backoffStepsMs = DEFAULT_BACKOFF_STEPS_MS,
}) {
  let timer = null;
  let probing = false;
  let running = false;
  let stepIdx = 0;

  async function probeOnce() {
    if (probing) return false;
    if (getConnectionKind() !== 'local_failover') {
      stop();
      return false;
    }
    probing = true;
    try {
      const cloudUrl = getCloudUrl();
      const reachable = await checkUrlReachable(`${cloudUrl}/api/desktop-update`, 4500, 'HEAD');
      if (reachable && getConnectionKind() === 'local_failover') {
        stop();
        await onCloudRestored(cloudUrl);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      probing = false;
    }
  }

  function scheduleNext() {
    if (!running || timer) return;
    const steps = Array.isArray(backoffStepsMs) && backoffStepsMs.length > 0 ? backoffStepsMs : DEFAULT_BACKOFF_STEPS_MS;
    const delay = steps[Math.min(stepIdx, steps.length - 1)];
    timer = setTimeout(async () => {
      timer = null;
      if (!running) return;
      const restored = await probeOnce();
      if (!restored && running) {
        stepIdx = Math.min(stepIdx + 1, steps.length - 1);
        scheduleNext();
      }
    }, delay);
  }

  function start() {
    if (running) return;
    running = true;
    stepIdx = 0;
    scheduleNext();
  }

  function stop() {
    running = false;
    stepIdx = 0;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  return { start, stop, probeOnce };
}

function resolveCurrentRoutePath(mainWindow, fallbackRoute) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const current = new URL(mainWindow.webContents.getURL());
      const pathAndQuery = `${current.pathname || '/'}${current.search || ''}`;
      if (pathAndQuery && pathAndQuery !== '/blank') return pathAndQuery;
    }
  } catch {}
  return fallbackRoute || '/admin?tab=overview';
}

module.exports = {
  drainLegacyLocalDbToOutbox,
  createCloudRecoveryMonitor,
  resolveCurrentRoutePath,
};
