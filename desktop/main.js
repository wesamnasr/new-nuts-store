const { app, BrowserWindow, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { warmupDrawerWorker, shutdownDrawerWorker } = require('./printer');
const { runLocalBackupNow } = require('./backup-manager');
const { checkForDesktopUpdate } = require('./updater');
const { LocalOfflinePosStore } = require('./local-sqlite-store');
const { registerDesktopIpcHandlers } = require('./ipc-handlers');
const {
  drainLegacyLocalDbToOutbox,
  createCloudRecoveryMonitor,
  resolveCurrentRoutePath,
} = require('./cloud-failover');
const {
  DEFAULT_CLOUD_URL,
  createDesktopRuntimeHelpers,
  checkUrlReachable,
  waitForServer,
} = require('./runtime-config');

const LOCAL_PORT = Number(process.env.MIZAN_DESKTOP_PORT || 3456);
const APP_ROOT = app.isPackaged ? path.join(process.resourcesPath, 'app') : path.resolve(__dirname, '..');
const PUBLIC_ROOT = path.join(APP_ROOT, 'public');
const BUNDLED_SEED_DB_PATH = path.join(APP_ROOT, 'data', 'store-db.json');
const APP_ICON = path.join(APP_ROOT, 'public', 'images', 'brand', 'hafsa-sticker-gold-512.png');

const {
  PERSISTENT_DATA_DIR,
  PERSISTENT_DB_PATH,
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
let activeBaseUrl = DEFAULT_CLOUD_URL;
let activeConnectionKind = 'remote'; // 'remote' | 'local_failover'
let lastUpdateInfo = null;
let offlinePosStore = null;
let cloudRecoveryMonitor = null;
let localServerShutdownTimer = null;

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

async function runDesktopUpdateCheck(silent = true) {
  if (silent && activeConnectionKind !== 'remote') {
    return { ok: false, skippedOffline: true, updateAvailable: false };
  }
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
    localDbPath: PERSISTENT_DB_PATH,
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
  }, 8000);
}

async function ensureLocalServer(config) {
  const persistentDbPath = ensurePersistentLocalDb();
  const localUrl = `http://127.0.0.1:${LOCAL_PORT}`;
  if (await checkUrlReachable(`${localUrl}/pos`, 1200)) {
    return localUrl;
  }

  if (!app.isPackaged && (await checkUrlReachable('http://127.0.0.1:3000/pos', 1200))) {
    return 'http://127.0.0.1:3000';
  }

  const nextBin = path.join(APP_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(LOCAL_PORT),
    HOSTNAME: '127.0.0.1',
    HAFSA_DB_PATH: persistentDbPath,
    HAFSA_OFFLINE_FAILOVER: '1',
    ...(config.localDbOnly ? { HAFSA_LOCAL_DB_ONLY: '1' } : {}),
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

function scheduleFailoverServerShutdown() {
  if (localServerShutdownTimer) clearTimeout(localServerShutdownTimer);
  localServerShutdownTimer = setTimeout(() => {
    localServerShutdownTimer = null;
    if (activeConnectionKind === 'remote' && serverProcess && !serverProcess.killed) {
      try {
        serverProcess.kill();
      } catch {}
      serverProcess = null;
    }
  }, 5000);
}

function ensureCloudRecoveryMonitor() {
  if (!cloudRecoveryMonitor) {
    cloudRecoveryMonitor = createCloudRecoveryMonitor({
      getConnectionKind: () => activeConnectionKind,
      getCloudUrl: () => (readConfig().remoteUrl || DEFAULT_CLOUD_URL).trim().replace(/\/+$/, ''),
      onCloudRestored: async (cloudUrl) => {
        activeConnectionKind = 'remote';
        activeBaseUrl = cloudUrl;
        sendConnectionEvent({ type: 'cloud_restored', activeConnectionKind: 'remote', activeBaseUrl: cloudUrl });
        navigateTo(cloudUrl, resolveCurrentRoutePath(mainWindow, readConfig().startRoute || '/pos'));
        scheduleFailoverServerShutdown();
        runDesktopUpdateCheck(true).catch(() => {});
      },
      intervalMs: 15000,
    });
  }
  return cloudRecoveryMonitor;
}

async function resolveTargetBaseUrl(cfg) {
  const envOverride = (process.env.MIZAN_POS_URL || '').trim().replace(/\/+$/, '');
  if (envOverride) {
    activeConnectionKind = envOverride.includes('127.0.0.1') ? 'local_failover' : 'remote';
    return envOverride;
  }

  // Cloud-First Single Source of Truth (`AGENTS.md` §1): ALWAYS prefer Cloud PostgreSQL.
  // If internet is unavailable at boot, enter temporary `local_failover` UI shell automatically
  // (storing all operations in the shared SQLite outbox) and auto-return to Cloud when online.
  const cloudUrl = (cfg.remoteUrl || DEFAULT_CLOUD_URL).trim().replace(/\/+$/, '');
  const cloudOnline = await checkUrlReachable(`${cloudUrl}/api/store`, 4500);
  if (cloudOnline) {
    activeConnectionKind = 'remote';
    cloudRecoveryMonitor?.stop();
    return cloudUrl;
  }

  activeConnectionKind = 'local_failover';
  const localUrl = await ensureLocalServer(cfg);
  ensureCloudRecoveryMonitor().start();
  return localUrl;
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
  const cfg = { ...readConfig(), mode: 'remote' };
  saveConfig(cfg);
  const cloudUrl = (cfg.remoteUrl || DEFAULT_CLOUD_URL).trim().replace(/\/+$/, '');
  const reachable = await checkUrlReachable(`${cloudUrl}/api/store`, 4500);
  if (!reachable) {
    return {
      ok: false,
      offline: true,
      activeBaseUrl,
      activeConnectionKind,
      error: 'لا يوجد اتصال بالإنترنت حالياً — سيعود البرنامج للسحابة ويزامن كل البيانات تلقائياً فور عودة الاتصال.',
    };
  }
  activeConnectionKind = 'remote';
  activeBaseUrl = cloudUrl;
  cloudRecoveryMonitor?.stop();
  sendConnectionEvent({ type: 'cloud_restored', activeConnectionKind: 'remote', activeBaseUrl: cloudUrl });
  navigateTo(cloudUrl, resolveCurrentRoutePath(mainWindow, cfg.startRoute || '/admin?tab=overview'));
  scheduleFailoverServerShutdown();
  return { ok: true, activeBaseUrl, activeConnectionKind };
}

async function switchConnectionMode(_nextMode) {
  return reconnectToCloud();
}

async function createMainWindow() {
  ensurePersistentLocalDb();
  drainLegacyLocalDbToOutbox({
    persistentDbPath: PERSISTENT_DB_PATH,
    offlineStore: getOfflinePosStore(),
    readConfig,
    saveConfig,
  });
  createSplashWindow();
  const cfg = readConfig();
  applyAutoLaunch(Boolean(cfg.openAtLogin));

  try {
    activeBaseUrl = await resolveTargetBaseUrl(cfg);
  } catch (err) {
    splashWindow?.close();
    dialog.showErrorBox('تعذر تشغيل النظام', err.message || String(err));
    app.quit();
    return;
  }

  // Hide the native LTR Windows menu bar (Task 15) — the 3 Arabic desktop menus are now integrated
  // inside the app's RTL top-right header bar aligned with "لوحة إدارة محمصة حفصة"!
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    title: 'محمصة حفصة للبن والمكسرات — نظام الكاشير والإدارة',
    backgroundColor: '#FAF6F0',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // Preserve essential keyboard shortcuts even without the native LTR menu bar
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
        // Only the authenticated POS screen's PIN-gated modal may handle manual drawer opening.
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

  // Internal routes stay inside Electron; external links open in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank') {
      return { action: 'allow' };
    }
    if (url.startsWith(activeBaseUrl)) {
      // Allow customer display to open as a second window on second monitor!
      if (url.includes('/pos/customer-display')) {
        return { action: 'allow' };
      }
      mainWindow.loadURL(url);
      return { action: 'deny' };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'deny' };
  });

  const initialRoute = cfg.startRoute || '/admin?tab=overview';
  await mainWindow.loadURL(`${activeBaseUrl}${initialRoute}`);
  splashWindow?.close();
  splashWindow = null;
  mainWindow.maximize();
  mainWindow.show();

  warmupDrawerWorker();
  startBackupScheduler();
  startAutoUpdateChecker();
}

app.whenReady().then(() => {
  createMainWindow();
  registerDesktopIpcHandlers({
    app,
    PUBLIC_ROOT,
    PERSISTENT_DB_PATH,
    getMainWindow: () => mainWindow,
    getWizardWindow: () => wizardWindow,
    getActiveBaseUrl: () => activeBaseUrl,
    setActiveBaseUrl: (next) => {
      activeBaseUrl = next;
    },
    getActiveConnectionKind: () => activeConnectionKind,
    getLastUpdateInfo: () => lastUpdateInfo,
    getOfflinePosStore,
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
  cloudRecoveryMonitor?.stop();
  if (localServerShutdownTimer) {
    clearTimeout(localServerShutdownTimer);
    localServerShutdownTimer = null;
  }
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
    try {
      serverProcess.kill();
    } catch {}
    serverProcess = null;
  }
}

app.on('before-quit', killChildServer);
app.on('window-all-closed', () => {
  killChildServer();
  if (process.platform !== 'darwin') app.quit();
});
