const crypto = require('crypto');
const { app, BrowserWindow, dialog, Menu, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile, spawn } = require('child_process');
const { warmupDrawerWorker, shutdownDrawerWorker } = require('./printer');
const { runLocalBackupNow } = require('./backup-manager');
const { checkForDesktopUpdate } = require('./updater');
const { LocalOfflinePosStore } = require('./local-sqlite-store');
const { registerDesktopIpcHandlers } = require('./ipc-handlers');
const { createDesktopSyncEngine } = require('./sync-engine');
const {
  DEFAULT_CLOUD_URL,
  createDesktopRuntimeHelpers,
  checkUrlReachable,
  waitForServer,
} = require('./runtime-config');

const LOCAL_PORT = Number(process.env.MIZAN_DESKTOP_PORT || 3456);
const LOCAL_IPC_SECRET = crypto.randomBytes(24).toString('hex');
const LAUNCH_SESSION_ID = crypto.randomBytes(16).toString('hex');
const LAUNCH_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');
const APP_ROOT = app.isPackaged ? path.join(process.resourcesPath, 'app') : path.resolve(__dirname, '..');
const PUBLIC_ROOT = path.join(APP_ROOT, 'public');
const BUNDLED_SEED_DB_PATH = path.join(APP_ROOT, 'data', 'store-db.json');
const APP_ICON = path.join(APP_ROOT, 'public', 'images', 'brand', 'hafsa-sticker-gold-512.png');

const {
  PERSISTENT_DATA_DIR,
  PERSISTENT_DB_PATH,
  PERSISTENT_SQLITE_PATH,
  readConfig,
  saveConfig,
  resolveBackupDir,
  ensurePersistentLocalDb,
  applyAutoLaunch,
} = createDesktopRuntimeHelpers({ app, bundledSeedDbPath: BUNDLED_SEED_DB_PATH });

let mainWindow = null;
let splashWindow = null;
let wizardWindow = null;
let serverProcess = null;
let backupTimer = null;
let backupBootTimer = null;
let updateCheckTimer = null;
let activeBaseUrl = `http://127.0.0.1:${LOCAL_PORT}`;
let activeConnectionKind = 'local_hub';
let lastUpdateInfo = null;
let offlinePosStore = null;
let desktopSyncEngine = null;

function getOfflinePosStore() {
  if (!offlinePosStore) {
    offlinePosStore = new LocalOfflinePosStore(path.join(PERSISTENT_DATA_DIR, 'offline'));
  }
  return offlinePosStore;
}

function sendWindowEvent(channel, payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
    if (wizardWindow && !wizardWindow.isDestroyed()) wizardWindow.webContents.send(channel, payload);
  } catch {}
}

const sendConnectionEvent = (payload) => sendWindowEvent('mizan:connection-changed', payload);
const sendUpdateEvent = (payload) => sendWindowEvent('mizan:update-event', payload);
const sendSyncEvent = (payload) => sendWindowEvent('mizan:sync-event', payload);

function getDesktopSyncEngine() {
  if (!desktopSyncEngine) {
    desktopSyncEngine = createDesktopSyncEngine({
      getLocalBaseUrl: () => activeBaseUrl,
      getLocalIpcSecret: () => LOCAL_IPC_SECRET,
      getCloudBaseUrl: () => (readConfig().remoteUrl || DEFAULT_CLOUD_URL).trim().replace(/\/+$/, ''),
      getSyncSecret: () => (readConfig().backupSecret || '').trim(),
      saveSyncSecret: (secret, cloudUrl) => {
        const cur = readConfig();
        saveConfig({
          ...cur,
          backupSecret: String(secret || '').trim(),
          ...(cloudUrl ? { remoteUrl: String(cloudUrl).trim().replace(/\/+$/, '') } : {}),
        });
      },
      getAppVersion: () => app.getVersion(),
      onSyncEvent: (ev) => {
        sendSyncEvent(ev);
        if (ev.type === 'offline' || ev.type === 'sync_completed' || ev.type === 'bootstrap_completed') {
          sendConnectionEvent({
            type: ev.type,
            activeConnectionKind,
            activeBaseUrl,
            cloudReachable: Boolean(ev.state?.cloudReachable),
          });
        }
      },
    });
  }
  return desktopSyncEngine;
}

async function runDesktopUpdateCheck(silent = true) {
  const cfg = readConfig();
  const baseCloud = (cfg.remoteUrl || DEFAULT_CLOUD_URL).trim().replace(/\/+$/, '');
  const manifestUrl = (cfg.updateManifestUrl || '').trim() || `${baseCloud}/api/desktop-update`;
  const res = await checkForDesktopUpdate({
    currentVersion: app.getVersion(),
    manifestUrl,
  });
  lastUpdateInfo = res;
  if (res.ok && res.updateAvailable) {
    sendUpdateEvent({ type: 'available', ...res });
  } else if (!silent) {
    sendUpdateEvent({ type: res.ok ? 'up-to-date' : 'error', ...res });
  }
  return res;
}

async function triggerLocalAutoBackup(force = false) {
  const cfg = readConfig();
  if (!force && !cfg.autoBackupEnabled) {
    return { ok: false, skippedDisabled: true };
  }
  const backupDir = resolveBackupDir(cfg);
  const res = await runLocalBackupNow({
    backupDir,
    backupSecret: cfg.backupSecret,
    activeBaseUrl,
    activeConnectionKind,
    localDbPath: PERSISTENT_SQLITE_PATH,
    localIpcSecret: LOCAL_IPC_SECRET,
    force,
  });
  const nextStatus = res.ok
    ? res.skippedAlreadyDoneToday
      ? 'تم أخذ نسخة اليوم بالفعل'
      : `تم حفظ النسخة بنجاح (${res.totalFiles}/30)`
    : res.error || 'تعذر أخذ النسخة الاحتياطية';
  saveConfig({
    ...readConfig(),
    ...(res.ok && res.savedAt ? { lastAutoBackupAt: res.savedAt } : {}),
    lastAutoBackupStatus: nextStatus,
  });
  return res;
}

function startBackupScheduler() {
  if (backupBootTimer) clearTimeout(backupBootTimer);
  if (backupTimer) clearInterval(backupTimer);
  backupBootTimer = setTimeout(() => {
    triggerLocalAutoBackup(false).catch(() => {});
  }, 15000);
  backupTimer = setInterval(() => {
    triggerLocalAutoBackup(false).catch(() => {});
  }, 6 * 60 * 60 * 1000);
}

function startAutoUpdateChecker() {
  if (updateCheckTimer) clearTimeout(updateCheckTimer);
  const cfg = readConfig();
  if (cfg.autoCheckUpdates === false) return;
  updateCheckTimer = setTimeout(() => {
    runDesktopUpdateCheck(true).catch(() => {});
  }, 12000);
}

async function ensureLocalServer() {
  const persistentDbPath = ensurePersistentLocalDb();
  const localUrl = `http://127.0.0.1:${LOCAL_PORT}`;
  if (await checkUrlReachable(`${localUrl}/pos`, 1200)) {
    return localUrl;
  }

  const nextBin = path.join(APP_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(LOCAL_PORT),
    HOSTNAME: '127.0.0.1',
    HAFSA_DB_PATH: persistentDbPath,
    HAFSA_SQLITE_PATH: PERSISTENT_SQLITE_PATH,
    HAFSA_LOCAL_DB_ONLY: '1',
    HAFSA_LOCAL_SQLITE: '1',
    HAFSA_LOCAL_IPC_SECRET: LOCAL_IPC_SECRET,
    HAFSA_DESKTOP_HUB: '1',
    ADMIN_SESSION_SECRET: LAUNCH_SIGNING_SECRET,
  };

  let stderrTail = '';
  serverProcess = spawn(process.execPath, [nextBin, 'start', '-p', String(LOCAL_PORT), '-H', '127.0.0.1'], {
    cwd: APP_ROOT,
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });

  if (serverProcess.stderr) {
    serverProcess.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString('utf-8')).slice(-800);
    });
  }

  const ready = await waitForServer(`${localUrl}/pos`, 35000);
  if (!ready) {
    const details = stderrTail.trim() ? `\n\nتفاصيل:\n${stderrTail.trim()}` : '';
    throw new Error(`تعذر تشغيل خادم النظام المحلي — تأكد من تنفيذ npm run build أولاً.${details}`);
  }
  return localUrl;
}

async function resolveTargetBaseUrl() {
  const envOverride = (process.env.MIZAN_POS_URL || '').trim().replace(/\/+$/, '');
  if (envOverride) {
    activeConnectionKind = envOverride.includes('127.0.0.1') ? 'local_hub' : 'remote';
    return envOverride;
  }
  // Local-First Desktop Hub (`v2.0.0`): ALWAYS run on local SQLite WAL server (ZERO origin switching!)
  activeConnectionKind = 'local_hub';
  return ensureLocalServer();
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 480,
    height: 320,
    frame: false,
    resizable: false,
    center: true,
    alwaysOnTop: true,
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    backgroundColor: '#231710',
  });
  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
}

function openHardwareWizardWindow() {
  if (wizardWindow && !wizardWindow.isDestroyed()) {
    wizardWindow.focus();
    return;
  }
  wizardWindow = new BrowserWindow({
    width: 820,
    height: 820,
    minWidth: 660,
    minHeight: 640,
    parent: mainWindow || undefined,
    modal: false,
    center: true,
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    title: 'معالج اختبار وتوصيل أجهزة الكاشير والتحديثات — محمصة حفصة',
    backgroundColor: '#FAF6F0',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: [`--hafsa-launch-id=${LAUNCH_SESSION_ID}`],
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  wizardWindow.loadFile(path.join(__dirname, 'hardware-wizard.html'));
  wizardWindow.on('closed', () => {
    wizardWindow = null;
  });
}

function navigateTo(baseUrl, routePath) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`;
  mainWindow.loadURL(`${baseUrl}${cleanRoute}`);
}

async function reconnectToCloud() {
  const engine = getDesktopSyncEngine();
  const syncRes = await engine.runSyncCycle({ forcePush: true, reason: 'manual_reconnect' });
  return {
    ok: Boolean(syncRes.ok),
    offline: Boolean(syncRes.offline),
    unpaired: Boolean(syncRes.unpaired),
    activeBaseUrl,
    activeConnectionKind,
    syncState: syncRes.state || engine.getState(),
    error: syncRes.error || (syncRes.offline ? 'لا يوجد اتصال بالإنترنت حالياً — كل عملياتك محفوظة بأمان محلياً وستُزامَن تلقائياً فور عودة النت.' : undefined),
  };
}

async function switchConnectionMode() {
  return reconnectToCloud();
}

async function clearDesktopAuthCookies() {
  try {
    const ses = session.defaultSession;
    if (!ses) return;
    const cookies = await ses.cookies.get({ name: 'admin_session' });
    for (const c of cookies) {
      const host = String(c.domain || '127.0.0.1').replace(/^\./, '');
      const scheme = c.secure ? 'https' : 'http';
      await ses.cookies.remove(`${scheme}://${host}${c.path || '/'}`, 'admin_session').catch(() => {});
    }
    await ses.cookies.remove(`${activeBaseUrl}/`, 'admin_session').catch(() => {});
  } catch {}
}

async function createMainWindow() {
  ensurePersistentLocalDb();
  createSplashWindow();
  const cfg = readConfig();
  applyAutoLaunch(Boolean(cfg.openAtLogin));

  try {
    activeBaseUrl = await resolveTargetBaseUrl();
  } catch (err) {
    splashWindow?.close();
    dialog.showErrorBox('تعذر تشغيل النظام', err.message || String(err));
    app.quit();
    return;
  }

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    title: 'محمصة حفصة للبن والمكسرات — نظام الكاشير والإدارة (Local-First Hub)',
    backgroundColor: '#FAF6F0',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: [`--hafsa-launch-id=${LAUNCH_SESSION_ID}`],
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      return;
    }
    if ((input.control || input.meta) && !input.alt) {
      const k = String(input.key || '').toLowerCase();
      if (k === 'h' && !input.shift) {
        event.preventDefault();
        openHardwareWizardWindow();
      } else if (k === 'd' && !input.shift) {
        event.preventDefault();
        // UX Constitution & Security: Ctrl+D NEVER bypasses Manager PIN & Audit Log.
        mainWindow.webContents
          .executeJavaScript(
            "(() => { const ev = new CustomEvent('mizan:request-manual-drawer-open', { cancelable: true }); window.dispatchEvent(ev); })()"
          )
          .catch(() => {});
      } else if (k === 'r' && !input.shift) {
        event.preventDefault();
        mainWindow.reload();
      }
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank') return { action: 'allow' };
    if (url.startsWith(activeBaseUrl)) {
      if (url.includes('/pos/customer-display')) return { action: 'allow' };
      mainWindow.loadURL(url);
      return { action: 'deny' };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'deny' };
  });

  await clearDesktopAuthCookies();
  const initialRoute =
    cfg.startRoute && cfg.startRoute !== '/' ? cfg.startRoute : '/admin?tab=overview';
  await mainWindow.loadURL(`${activeBaseUrl}${initialRoute}`);
  splashWindow?.close();
  splashWindow = null;
  mainWindow.maximize();
  mainWindow.show();

  warmupDrawerWorker();
  startBackupScheduler();
  startAutoUpdateChecker();
  getDesktopSyncEngine().start();
}

app.whenReady().then(() => {
  createMainWindow();
  registerDesktopIpcHandlers({
    app,
    PUBLIC_ROOT,
    PERSISTENT_DB_PATH: PERSISTENT_SQLITE_PATH,
    getMainWindow: () => mainWindow,
    getWizardWindow: () => wizardWindow,
    getActiveBaseUrl: () => activeBaseUrl,
    setActiveBaseUrl: (next) => {
      activeBaseUrl = next;
    },
    getActiveConnectionKind: () => activeConnectionKind,
    getLastUpdateInfo: () => lastUpdateInfo,
    getOfflinePosStore,
    getDesktopSyncEngine,
    readConfig,
    saveConfig,
    resolveBackupDir,
    applyAutoLaunch,
    resolveTargetBaseUrl,
    navigateTo,
    switchConnectionMode,
    reconnectToCloud,
    openHardwareWizardWindow,
    triggerLocalAutoBackup,
    runDesktopUpdateCheck,
    sendUpdateEvent,
    killChildServer,
  });
});

function killChildServer() {
  desktopSyncEngine?.stop();
  if (backupBootTimer) {
    clearTimeout(backupBootTimer);
    backupBootTimer = null;
  }
  if (backupTimer) {
    clearInterval(backupTimer);
    backupTimer = null;
  }
  if (updateCheckTimer) {
    clearTimeout(updateCheckTimer);
    updateCheckTimer = null;
  }
  shutdownDrawerWorker();
  if (serverProcess && !serverProcess.killed) {
    const pid = serverProcess.pid;
    try {
      if (process.platform === 'win32' && pid) {
        execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
      } else {
        serverProcess.kill();
      }
    } catch {}
    serverProcess = null;
  }
}

app.on('before-quit', killChildServer);
app.on('window-all-closed', () => {
  killChildServer();
  if (process.platform !== 'darwin') app.quit();
});
