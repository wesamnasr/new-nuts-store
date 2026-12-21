const crypto = require('crypto');
const { app, BrowserWindow, dialog, Menu, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFileSync, spawn } = require('child_process');
const { warmupDrawerWorker, shutdownDrawerWorker } = require('./printer');
const { runLocalBackupNow, runDirectSqliteVaultBackupSync } = require('./backup-manager');
const { LocalOfflinePosStore } = require('./local-sqlite-store');
const { registerDesktopIpcHandlers } = require('./ipc-handlers');
const {
  DEFAULT_CLOUD_URL,
  createDesktopRuntimeHelpers,
  checkUrlReachable,
  waitForServer,
} = require('./runtime-config');
const {
  applyLightweightChromiumFlags,
  restoreAndFocusMainWindow,
  createDesktopTrayManager,
  buildMainSyncEngine,
  checkDesktopUpdateWithEvents,
  createSplashBrowserWindow,
  createHardwareWizardBrowserWindow,
} = require('./tray-lifecycle');

applyLightweightChromiumFlags(app);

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
let trayManager = null;
let isExplicitQuitting = false;
let shutdownCompleted = false;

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
    desktopSyncEngine = buildMainSyncEngine({
      app,
      defaultCloudUrl: DEFAULT_CLOUD_URL,
      readConfig,
      saveConfig,
      getLocalBaseUrl: () => activeBaseUrl,
      getLocalIpcSecret: () => LOCAL_IPC_SECRET,
      sendSyncEvent,
      sendConnectionEvent,
      getActiveState: () => ({ activeConnectionKind, activeBaseUrl }),
    });
  }
  return desktopSyncEngine;
}

async function runDesktopUpdateCheck(silent = true) {
  const res = await checkDesktopUpdateWithEvents({
    app,
    defaultCloudUrl: DEFAULT_CLOUD_URL,
    readConfig,
    sendUpdateEvent,
    silent,
  });
  lastUpdateInfo = res;
  return res;
}

async function triggerLocalAutoBackup(force = false, reason = 'auto') {
  const cfg = readConfig();
  if (!force && cfg.autoBackupEnabled === false) {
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
    reason,
  });
  const nextStatus = res.ok
    ? res.skippedAlreadyDoneToday
      ? 'تم أخذ نسخة اليوم بالفعل'
      : `تم حفظ النسخة الشاملة بنجاح (${res.totalFiles}/30)`
    : res.error || 'تعذر أخذ النسخة الاحتياطية';
  saveConfig({
    ...readConfig(),
    ...(res.ok && res.savedAt ? { lastAutoBackupAt: res.savedAt } : {}),
    lastAutoBackupStatus: nextStatus,
  });
  if (res.ok) {
    sendConnectionEvent({
      type: 'backup_completed',
      activeConnectionKind,
      activeBaseUrl,
      cloudReachable: false,
    });
  }
  return res;
}

function startBackupScheduler() {
  if (backupBootTimer) clearTimeout(backupBootTimer);
  if (backupTimer) clearInterval(backupTimer);
  // Automatic boot vault backup 4 seconds after window opens (non-blocking)
  backupBootTimer = setTimeout(() => {
    triggerLocalAutoBackup(false, 'boot').catch(() => {});
  }, 4000);
  backupTimer = setInterval(() => {
    triggerLocalAutoBackup(false, 'auto').catch(() => {});
  }, 6 * 60 * 60 * 1000);
}

function startAutoUpdateChecker() {
  if (updateCheckTimer) clearTimeout(updateCheckTimer);
  const cfg = readConfig();
  if (cfg.standaloneLocalOnly !== false || cfg.autoCheckUpdates !== true) return;
  updateCheckTimer = setTimeout(() => {
    runDesktopUpdateCheck(true).catch(() => {});
  }, 12000);
}

async function ensureLocalServer() {
  const persistentDbPath = ensurePersistentLocalDb();
  const cfg = readConfig();
  const localUrl = `http://127.0.0.1:${LOCAL_PORT}`;
  if (await checkUrlReachable(`${localUrl}/api/health`, 700)) {
    return localUrl;
  }

  const standaloneRootJs = path.join(APP_ROOT, 'server.js');
  const standaloneNestedJs = path.join(APP_ROOT, '.next', 'standalone', 'server.js');
  const nextBin = path.join(APP_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
  const serverSpawnArgs = fs.existsSync(standaloneRootJs)
    ? { args: [standaloneRootJs], cwd: APP_ROOT }
    : fs.existsSync(standaloneNestedJs)
      ? { args: [standaloneNestedJs], cwd: path.dirname(standaloneNestedJs) }
      : { args: [nextBin, 'start', '-p', String(LOCAL_PORT), '-H', '127.0.0.1'], cwd: APP_ROOT };

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(LOCAL_PORT),
    HOSTNAME: '127.0.0.1',
    HAFSA_DB_PATH: persistentDbPath,
    HAFSA_SQLITE_PATH: PERSISTENT_SQLITE_PATH,
    HAFSA_BACKUP_DIR: resolveBackupDir(cfg),
    HAFSA_PERSISTENT_UPLOADS_DIR: path.join(PERSISTENT_DATA_DIR, 'uploads'),
    HAFSA_LOCAL_DB_ONLY: '1',
    HAFSA_LOCAL_SQLITE: '1',
    HAFSA_LOCAL_IPC_SECRET: LOCAL_IPC_SECRET,
    HAFSA_DESKTOP_HUB: '1',
    NEXT_TELEMETRY_DISABLED: '1',
    ADMIN_SESSION_SECRET: LAUNCH_SIGNING_SECRET,
  };

  let stderrTail = '';
  serverProcess = spawn(process.execPath, serverSpawnArgs.args, {
    cwd: serverSpawnArgs.cwd,
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });

  if (serverProcess.stderr) {
    serverProcess.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString('utf-8')).slice(-800);
    });
  }

  const ready = await waitForServer(`${localUrl}/api/health`, 35000);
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
  splashWindow = createSplashBrowserWindow(APP_ICON);
}

function openHardwareWizardWindow() {
  if (wizardWindow && !wizardWindow.isDestroyed()) {
    wizardWindow.focus();
    return;
  }
  wizardWindow = createHardwareWizardBrowserWindow({
    parent: mainWindow,
    iconPath: APP_ICON,
    launchSessionId: LAUNCH_SESSION_ID,
    onClosed: () => { wizardWindow = null; },
  });
}

function navigateTo(baseUrl, routePath) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`;
  mainWindow.loadURL(`${baseUrl}${cleanRoute}`);
}

async function reconnectToCloud() {
  const engine = getDesktopSyncEngine();
  const r = await engine.runSyncCycle({ forcePush: true, reason: 'manual_reconnect' });
  return {
    ok: Boolean(r.ok), offline: Boolean(r.offline), unpaired: Boolean(r.unpaired),
    activeBaseUrl, activeConnectionKind, syncState: r.state || engine.getState(),
    error: r.error || (r.offline ? 'لا يوجد اتصال بالإنترنت حالياً — كل عملياتك محفوظة محلياً.' : undefined),
  };
}
const switchConnectionMode = () => reconnectToCloud();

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
    cfg.startRoute && cfg.startRoute !== '/' ? cfg.startRoute : '/pos';
  await mainWindow.loadURL(`${activeBaseUrl}${initialRoute}`);
  splashWindow?.close();
  splashWindow = null;
  mainWindow.maximize();
  mainWindow.show();

  mainWindow.on('close', (ev) => {
    if (!isExplicitQuitting && readConfig().minimizeToTray !== false) {
      ev.preventDefault();
      mainWindow.hide();
      triggerLocalAutoBackup(false, 'shift_close').catch(() => {});
    }
  });

  trayManager = createDesktopTrayManager({
    app,
    iconPath: APP_ICON,
    getMainWindow: () => mainWindow,
    navigateToPos: () => navigateTo(activeBaseUrl, '/pos'),
    onRunBackupNow: () => triggerLocalAutoBackup(true, 'manual').catch(() => {}),
    onExplicitQuit: () => {
      isExplicitQuitting = true;
      killChildServer();
      app.quit();
    },
  });
  trayManager.ensureTray();

  warmupDrawerWorker();
  startBackupScheduler();
  if (cfg.standaloneLocalOnly === false) {
    startAutoUpdateChecker();
    getDesktopSyncEngine().start();
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    restoreAndFocusMainWindow(() => mainWindow);
  });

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
      killChildServer: () => {
        isExplicitQuitting = true;
        killChildServer();
      },
    });
  });
}

function killChildServer() {
  if (shutdownCompleted) return;
  shutdownCompleted = true;
  desktopSyncEngine?.stop();
  if (backupBootTimer) { clearTimeout(backupBootTimer); backupBootTimer = null; }
  if (backupTimer) { clearInterval(backupTimer); backupTimer = null; }
  if (updateCheckTimer) { clearTimeout(updateCheckTimer); updateCheckTimer = null; }
  trayManager?.destroyTray();
  shutdownDrawerWorker();
  if (serverProcess && !serverProcess.killed) {
    const pid = serverProcess.pid;
    try {
      if (process.platform === 'win32' && pid) {
        try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 2500 }); } catch {}
      } else {
        serverProcess.kill();
      }
    } catch {}
    serverProcess = null;
  }
  try {
    const cfg = readConfig();
    if (cfg.autoBackupEnabled !== false) {
      const res = runDirectSqliteVaultBackupSync({
        backupDir: resolveBackupDir(cfg),
        localDbPath: PERSISTENT_SQLITE_PATH,
        reason: 'shutdown',
      });
      if (res?.ok) {
        saveConfig({
          ...cfg,
          lastAutoBackupAt: new Date().toISOString(),
          lastAutoBackupStatus: `نسخة إغلاق كاملة محفوظة (${res.vaultTotalFiles || 1}/30)`,
        });
      }
    }
  } catch {}
}

app.on('before-quit', () => {
  isExplicitQuitting = true;
  killChildServer();
});
app.on('window-all-closed', () => {
  if (isExplicitQuitting || readConfig().minimizeToTray === false) {
    killChildServer();
    if (process.platform !== 'darwin') app.quit();
  }
});
