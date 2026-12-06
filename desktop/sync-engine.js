/**
 * Background Bidirectional Cloud Sync Engine for Local-First Desktop Hub
 * (`desktop/sync-engine.js`)
 *
 * Runs inside Electron Main Process completely independent of open UI screens:
 *  - Pull-Before-Push cycle every 20s when online (adaptive backoff 15s -> 30s -> 60s when offline).
 *  - Immediate 2.5s debounced push after local sales/catalog/supply/accounting mutations.
 *  - Dead-letter quarantine on 4xx errors (ZERO Head-of-Line Blocking).
 *  - Emits live `mizan:sync-event` notifications to renderer (including new online order chime!).
 */

const http = require('http');
const https = require('https');

const ONLINE_POLL_INTERVAL_MS = 20_000;
const OFFLINE_BACKOFF_STEPS_MS = [15_000, 30_000, 60_000];

function httpJsonRequest(targetUrl, { method = 'GET', headers = {}, body = null, timeoutMs = 20000 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (res) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    try {
      const parsed = new URL(targetUrl);
      const client = parsed.protocol === 'https:' ? https : http;
      const bodyBuf = body !== null && body !== undefined ? Buffer.from(JSON.stringify(body), 'utf8') : null;
      const reqHeaders = {
        Accept: 'application/json',
        ...headers,
        ...(bodyBuf
          ? {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Length': String(bodyBuf.length),
            }
          : {}),
      };

      const req = client.request(
        parsed,
        { method, headers: reqHeaders },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const rawText = Buffer.concat(chunks).toString('utf8');
            let data = null;
            try {
              data = rawText ? JSON.parse(rawText) : null;
            } catch {
              data = null;
            }
            done({
              ok: res.statusCode >= 200 && res.statusCode < 300,
              status: res.statusCode || 0,
              networkError: false,
              data,
              rawText,
            });
          });
        }
      );

      req.on('error', (err) => {
        done({ ok: false, status: 0, networkError: true, error: err?.message || 'Network error', data: null });
      });
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        done({ ok: false, status: 0, networkError: true, error: 'Request timeout', data: null });
      });
      if (bodyBuf) req.write(bodyBuf);
      req.end();
    } catch (err) {
      done({ ok: false, status: 0, networkError: true, error: err?.message || 'Invalid URL', data: null });
    }
  });
}

function createDesktopSyncEngine({
  getLocalBaseUrl,
  getLocalIpcSecret,
  getCloudBaseUrl,
  getSyncSecret,
  saveSyncSecret,
  getAppVersion,
  onSyncEvent,
}) {
  let pollTimer = null;
  let debounceTimer = null;
  let stopped = false;
  let inFlightPromise = null;
  let backoffStep = 0;

  let state = {
    mode: 'local_hub',
    cloudReachable: false,
    syncing: false,
    paired: false,
    bootstrapCompleted: false,
    lastPullAt: '',
    lastPushAt: '',
    lastCloudOnlineAt: '',
    lastSyncError: '',
    localRevision: 0,
    lastPushedRevision: 0,
    pendingRevisions: 0,
    totalOnlineOrdersPulled: 0,
    totalPushesCompleted: 0,
    quarantine: [],
    engine: 'node_sqlite_wal',
    sqlitePath: '',
    counts: { products: 0, orders: 0, staffAccounts: 0 },
  };

  function emit(type, extra = {}) {
    try {
      if (typeof onSyncEvent === 'function') {
        onSyncEvent({ type, state: { ...state }, ...extra });
      }
    } catch {}
  }

  function localHeaders() {
    return { 'x-local-ipc-secret': getLocalIpcSecret() };
  }

  function cloudHeaders(overrideSecret) {
    const secret = String(overrideSecret || getSyncSecret() || '').trim();
    return secret ? { 'x-desktop-sync-secret': secret } : {};
  }

  function applyLocalStatusPayload(payload) {
    if (!payload || !payload.ok) return;
    const meta = payload.meta || {};
    state = {
      ...state,
      paired: Boolean(String(getSyncSecret() || '').trim().length >= 24),
      bootstrapCompleted: Boolean(meta.bootstrapCompletedAt),
      lastPullAt: meta.lastPullAt || '',
      lastPushAt: meta.lastPushAt || '',
      lastCloudOnlineAt: meta.lastCloudOnlineAt || '',
      lastSyncError: meta.lastSyncError || '',
      localRevision: Number(meta.localRevision) || 0,
      lastPushedRevision: Number(meta.lastPushedRevision) || 0,
      pendingRevisions: Number(payload.pendingRevisions) || 0,
      totalOnlineOrdersPulled: Number(meta.totalOnlineOrdersPulled) || 0,
      totalPushesCompleted: Number(meta.totalPushesCompleted) || 0,
      quarantine: Array.isArray(payload.quarantine) ? payload.quarantine : [],
      engine: payload.engineInfo?.engine || state.engine,
      sqlitePath: payload.engineInfo?.sqlitePath || state.sqlitePath,
      counts: payload.counts || state.counts,
    };
  }

  async function refreshLocalStatus() {
    const localUrl = getLocalBaseUrl();
    if (!localUrl) return { ...state };
    const res = await httpJsonRequest(`${localUrl}/api/desktop-sync/local?action=status`, {
      method: 'GET',
      headers: localHeaders(),
      timeoutMs: 6000,
    });
    if (res.ok && res.data) {
      applyLocalStatusPayload(res.data);
    }
    return { ...state };
  }

  async function runSyncCycle({ forcePush = false, reason = 'poll' } = {}) {
    if (inFlightPromise) return inFlightPromise;

    inFlightPromise = (async () => {
      state.syncing = true;
      emit('sync_started', { reason });

      try {
        await refreshLocalStatus();
        const cloudUrl = String(getCloudBaseUrl() || '').trim().replace(/\/+$/, '');
        const localUrl = getLocalBaseUrl();
        const syncSecret = String(getSyncSecret() || '').trim();

        if (!cloudUrl || !localUrl) {
          return { ok: false, state: { ...state } };
        }

        // Unpaired PC: only run lightweight reachability check without spamming 401
        if (syncSecret.length < 24) {
          const pingRes = await httpJsonRequest(`${cloudUrl}/api/desktop-update`, {
            method: 'HEAD',
            timeoutMs: 4500,
          });
          state.cloudReachable = Boolean(!pingRes.networkError && pingRes.status >= 200 && pingRes.status < 500);
          state.paired = false;
          emit('status_updated');
          return { ok: true, unpaired: true, state: { ...state } };
        }

        state.paired = true;

        // STEP 1 (PULL FIRST): Fetch new online orders, reviews, VIP & newer CMS from Cloud
        const sinceParam = state.lastPullAt ? `?since=${encodeURIComponent(state.lastPullAt)}` : '';
        const pullRes = await httpJsonRequest(`${cloudUrl}/api/desktop-sync${sinceParam}`, {
          method: 'GET',
          headers: cloudHeaders(syncSecret),
          timeoutMs: 18000,
        });

        if (pullRes.networkError || pullRes.status === 0 || pullRes.status >= 500) {
          state.cloudReachable = false;
          backoffStep = Math.min(backoffStep + 1, OFFLINE_BACKOFF_STEPS_MS.length - 1);
          emit('offline');
          return { ok: false, offline: true, state: { ...state } };
        }

        state.cloudReachable = true;
        backoffStep = 0;

        if (!pullRes.ok || !pullRes.data) {
          const errMsg =
            pullRes.data?.error ||
            (pullRes.status === 401
              ? 'مفتاح المزامنة السحابية غير مطابق — أعد ربط الجهاز من مركز المزامنة'
              : `تعذر سحب البيانات من السحابة (كود ${pullRes.status})`);
          state.lastSyncError = errMsg;
          await httpJsonRequest(`${localUrl}/api/desktop-sync/local`, {
            method: 'POST',
            headers: localHeaders(),
            body: {
              action: 'record_quarantine',
              id: `pull-${pullRes.status}`,
              channel: 'pull',
              summary: 'فشل سحب تحديثات المتجر الإلكتروني',
              errorMessage: errMsg,
              statusCode: pullRes.status,
            },
          });
          await refreshLocalStatus();
          emit('sync_error', { error: errMsg });
          return { ok: false, error: errMsg, state: { ...state } };
        }

        // STEP 2 (APPLY PULL ATOMICALLY ON LOCAL SQLITE + PREPARE RECONCILED PUSH PAYLOAD)
        const applyRes = await httpJsonRequest(`${localUrl}/api/desktop-sync/local`, {
          method: 'POST',
          headers: localHeaders(),
          body: {
            action: 'apply_cloud_pull',
            pull: pullRes.data,
            forcePush,
            hubVersion: getAppVersion ? getAppVersion() : '2.0.0',
          },
          timeoutMs: 25000,
        });

        if (!applyRes.ok || !applyRes.data) {
          state.lastSyncError = applyRes.data?.error || 'تعذر تطبيق تحديثات السحابة محلياً';
          emit('sync_error', { error: state.lastSyncError });
          return { ok: false, error: state.lastSyncError, state: { ...state } };
        }

        const { pullResult, localRevision, needsPush, pushPayload } = applyRes.data;
        if (pullResult?.newlyPulledOnlineOrders?.length > 0) {
          emit('new_online_orders', { orders: pullResult.newlyPulledOnlineOrders });
        } else if (pullResult?.cmsApplied || pullResult?.updatedOnlineOrdersCount > 0) {
          emit('pull_applied', { pullResult });
        }

        // STEP 3 (PUSH RECONCILED SHOP CHANGES TO CLOUD)
        if (needsPush && pushPayload) {
          const pushRes = await httpJsonRequest(`${cloudUrl}/api/desktop-sync`, {
            method: 'POST',
            headers: cloudHeaders(syncSecret),
            body: pushPayload,
            timeoutMs: 35000,
          });

          if (pushRes.networkError || pushRes.status === 0 || pushRes.status >= 500) {
            state.cloudReachable = false;
            backoffStep = Math.min(backoffStep + 1, OFFLINE_BACKOFF_STEPS_MS.length - 1);
            await refreshLocalStatus();
            emit('offline');
            return { ok: false, offline: true, state: { ...state } };
          }

          if (!pushRes.ok) {
            const errMsg = pushRes.data?.error || `رفض السيرفر حزمة المزامنة (كود ${pushRes.status})`;
            state.lastSyncError = errMsg;
            await httpJsonRequest(`${localUrl}/api/desktop-sync/local`, {
              method: 'POST',
              headers: localHeaders(),
              body: {
                action: 'record_quarantine',
                id: `push-rev-${localRevision}`,
                channel: 'push',
                summary: `فشل رفع تعديلات المراجعة #${localRevision}`,
                errorMessage: errMsg,
                statusCode: pushRes.status,
                payloadPreview: `أصناف: ${pushPayload.products?.length || 0} • طلبات: ${pushPayload.orders?.length || 0}`,
              },
            });
            await refreshLocalStatus();
            emit('quarantine_added', { error: errMsg });
            return { ok: false, error: errMsg, state: { ...state } };
          }

          await httpJsonRequest(`${localUrl}/api/desktop-sync/local`, {
            method: 'POST',
            headers: localHeaders(),
            body: { action: 'ack_push', pushedRevision: localRevision },
            timeoutMs: 10000,
          });
        }

        await refreshLocalStatus();
        state.cloudReachable = true;
        state.lastSyncError = '';
        emit('sync_completed', { pushed: Boolean(needsPush && pushPayload), pullResult });
        return { ok: true, pushed: Boolean(needsPush && pushPayload), pullResult, state: { ...state } };
      } finally {
        state.syncing = false;
        inFlightPromise = null;
        emit('status_updated');
      }
    })();

    return inFlightPromise;
  }

  async function runCloudBootstrap({ username = '', password = '', syncSecret = '', cloudUrl = '' } = {}) {
    const targetCloud = String(cloudUrl || getCloudBaseUrl() || '').trim().replace(/\/+$/, '');
    const localUrl = getLocalBaseUrl();
    if (!targetCloud || !localUrl) {
      return { ok: false, error: 'رابط السحابة أو الخادم المحلي غير مضبوط' };
    }

    state.syncing = true;
    emit('sync_started', { reason: 'bootstrap' });
    try {
      const bootRes = await httpJsonRequest(`${targetCloud}/api/desktop-sync/bootstrap`, {
        method: 'POST',
        headers: syncSecret ? cloudHeaders(syncSecret) : {},
        body: {
          ...(username ? { username } : {}),
          ...(password ? { password } : {}),
          ...(syncSecret ? { syncSecret } : {}),
        },
        timeoutMs: 35000,
      });

      if (bootRes.networkError) {
        return {
          ok: false,
          offline: true,
          error: 'تعذر الوصول إلى السحابة حالياً — يمكنك البدء أوفلاين الآن والربط لاحقاً عند توفر الإنترنت',
        };
      }
      if (!bootRes.ok || !bootRes.data?.snapshot) {
        return {
          ok: false,
          error: bootRes.data?.error || `فشل التفعيل السحابي (كود ${bootRes.status})`,
        };
      }

      if (bootRes.data.pairingSecret && typeof saveSyncSecret === 'function') {
        saveSyncSecret(bootRes.data.pairingSecret, targetCloud);
      }

      const applyRes = await httpJsonRequest(`${localUrl}/api/desktop-sync/local`, {
        method: 'POST',
        headers: localHeaders(),
        body: { action: 'apply_bootstrap', snapshot: bootRes.data.snapshot, username },
        timeoutMs: 25000,
      });

      if (!applyRes.ok || !applyRes.data?.ok) {
        return { ok: false, error: applyRes.data?.error || 'تعذر حفظ نسخة السحابة في قاعدة البيانات المحلية' };
      }

      await refreshLocalStatus();
      state.cloudReachable = true;
      state.paired = true;
      state.bootstrapCompleted = true;
      state.lastSyncError = '';
      backoffStep = 0;
      emit('bootstrap_completed', { counts: applyRes.data.counts, freshSession: applyRes.data.freshSession || null });
      return { ok: true, counts: applyRes.data.counts, freshSession: applyRes.data.freshSession || null, state: { ...state } };
    } finally {
      state.syncing = false;
      emit('status_updated');
    }
  }

  async function markOfflineStarted() {
    const localUrl = getLocalBaseUrl();
    if (!localUrl) return { ok: false };
    await httpJsonRequest(`${localUrl}/api/desktop-sync/local`, {
      method: 'POST',
      headers: localHeaders(),
      body: { action: 'mark_offline_started' },
      timeoutMs: 6000,
    });
    await refreshLocalStatus();
    emit('status_updated');
    return { ok: true, state: { ...state } };
  }

  async function clearQuarantine(id = '*') {
    const localUrl = getLocalBaseUrl();
    if (!localUrl) return { ok: false };
    await httpJsonRequest(`${localUrl}/api/desktop-sync/local`, {
      method: 'POST',
      headers: localHeaders(),
      body: { action: 'clear_quarantine', id },
      timeoutMs: 6000,
    });
    await refreshLocalStatus();
    emit('status_updated');
    return { ok: true, state: { ...state } };
  }

  function scheduleNextPoll() {
    if (stopped) return;
    if (pollTimer) clearTimeout(pollTimer);
    const delayMs = state.cloudReachable
      ? ONLINE_POLL_INTERVAL_MS
      : OFFLINE_BACKOFF_STEPS_MS[Math.min(backoffStep, OFFLINE_BACKOFF_STEPS_MS.length - 1)];
    pollTimer = setTimeout(async () => {
      if (stopped) return;
      try {
        await runSyncCycle({ forcePush: false, reason: 'poll' });
      } catch {}
      scheduleNextPoll();
    }, delayMs);
  }

  function nudgeLocalMutation(delayMs = 2500) {
    if (stopped) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (stopped) return;
      runSyncCycle({ forcePush: false, reason: 'local_mutation' }).catch(() => {});
    }, delayMs);
  }

  function start() {
    stopped = false;
    refreshLocalStatus()
      .then(() => runSyncCycle({ forcePush: false, reason: 'startup' }))
      .catch(() => {})
      .finally(() => scheduleNextPoll());
  }

  function stop() {
    stopped = true;
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  return {
    start,
    stop,
    getState: () => ({ ...state }),
    refreshLocalStatus,
    runSyncCycle,
    runCloudBootstrap,
    markOfflineStarted,
    clearQuarantine,
    nudgeLocalMutation,
  };
}

module.exports = {
  ONLINE_POLL_INTERVAL_MS,
  OFFLINE_BACKOFF_STEPS_MS,
  createDesktopSyncEngine,
  httpJsonRequest,
};
