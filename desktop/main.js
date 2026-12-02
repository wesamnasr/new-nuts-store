const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const {
  printThermalHtml,
  openCashDrawer,
  printTestReceipt,
  warmupDrawerWorker,
  shutdownDrawerWorker,
} = require('./printer');
const {
  getDefaultBackupDir,
  getBackupStatus,
  runLocalBackupNow,
} = require('./backup-manager');
const {
  checkForDesktopUpdate,
  downloadAndLaunchUpdate,
} = require('./updater');
const { LocalOfflinePosStore } = require('./local-sqlite-store');

const LOCAL_PORT = Number(process.env.MIZAN_DESKTOP_PORT || 3456);
const DEFAULT_CLOUD_URL = 'https://hafsahnuts.com';
const APP_ROOT = app.isPackaged ? path.join(process.resourcesPath, 'app') : path.resolve(__dirname, '..');
const PUBLIC_ROOT = path.join(APP_ROOT, 'public');
const BUNDLED_SEED_DB_PATH = path.join(APP_ROOT, 'data', 'store-db.json');

// CRITICAL DATA-PROTECTION FIX (Task 1):
// Store live local DB in Electron's persistent userData folder (%APPDATA%\Hafsa Roastery POS\data\store-db.json)
// so NSIS updates/reinstalls NEVER wipe user products, QR codes, barcodes, or invoices!
const PERSISTENT_DATA_DIR = path.join(app.getPath('userData'), 'data');
const PERSISTENT_DB_PATH = path.join(PERSISTENT_DATA_DIR, 'store-db.json');
const CONFIG_PATH = path.join(app.getPath('userData'), 'desktop-config.json');
const APP_ICON = path.join(APP_ROOT, 'public', 'images', 'brand', 'hafsa-sticker-gold-512.png');

let mainWindow = null;
let splashWindow = null;
let wizardWindow = null;
let serverProcess = null;
let backupTimer = null;
let backupBootTimer = null;
let updateCheckTimer = null;
let activeBaseUrl = DEFAULT_CLOUD_URL;
let activeConnectionKind = 'remote'; // 'remote' | 'local'
let lastUpdateInfo = null;
let offlinePosStore = null;

function getOfflinePosStore() {
  if (!offlinePosStore) {
    offlinePosStore = new LocalOfflinePosStore(path.join(PERSISTENT_DATA_DIR, 'offline'));
  }
  return offlinePosStore;
}

function ensurePersistentLocalDb() {
  try {
    fs.mkdirSync(PERSISTENT_DATA_DIR, { recursive: true });
    if (fs.existsSync(PERSISTENT_DB_PATH)) {
      // Never overwrite existing user data! Take an automatic pre-upgrade safety copy if version changed.
      const cfg = readConfig();
      const currentVer = app.getVersion();
      if (cfg.lastAppVersion && cfg.lastAppVersion !== currentVer) {
        try {
          const preUpgradePath = path.join(
            PERSISTENT_DATA_DIR,
            `store-db.pre-upgrade-v${cfg.lastAppVersion}-${Date.now()}.json`
          );
          fs.copyFileSync(PERSISTENT_DB_PATH, preUpgradePath);
          // Keep at most 5 pre-upgrade copies
          const oldCopies = fs
            .readdirSync(PERSISTENT_DATA_DIR)
            .filter((f) => f.startsWith('store-db.pre-upgrade-') && f.endsWith('.json'))
            .sort()
            .reverse();
          for (const extra of oldCopies.slice(5)) {
            try {
              fs.unlinkSync(path.join(PERSISTENT_DATA_DIR, extra));
            } catch {}
          }
        } catch {}
      }
      if (cfg.lastAppVersion !== currentVer) {
        saveConfig({ ...cfg, lastAppVersion: currentVer });
      }
      return PERSISTENT_DB_PATH;
    }

    // First-time migration / fresh install ONLY: copy bundled seed once
    if (fs.existsSync(BUNDLED_SEED_DB_PATH)) {
      fs.copyFileSync(BUNDLED_SEED_DB_PATH, PERSISTENT_DB_PATH);
    }
    const cfg = readConfig();
    saveConfig({ ...cfg, lastAppVersion: app.getVersion() });
  } catch (err) {
    console.error('ensurePersistentLocalDb failed:', err);
  }
  return PERSISTENT_DB_PATH;
}

function resolveBackupDir(cfg) {
  if (cfg && typeof cfg.backupDir === 'string' && cfg.backupDir.trim()) {
    return cfg.backupDir.trim();
  }
  return getDefaultBackupDir(app.getPath('documents'));
}

function readConfig() {
  const defaults = {
    mode: 'remote', // Cloud-first live sync with explicit user-confirmed local fallback
    remoteUrl: DEFAULT_CLOUD_URL,
    startRoute: '/admin?tab=overview', // Default admin route; cashiers auto-route to /pos on login
    printerName: '',
    drawerProfile: 'strong_100ms', // Stronger 100ms default works with far more cash drawers
    localDbOnly: false,
    openAtLogin: false,
    autoBackupEnabled: true,
    backupDir: '',
    backupSecret: '',
    lastAutoBackupAt: '',
    lastAutoBackupStatus: '',
    updateManifestUrl: '', // Empty => auto-uses ${remoteUrl}/api/desktop-update
    autoCheckUpdates: true,
    lastAppVersion: '',
  };
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      return { ...defaults, ...parsed };
    }
  } catch {}
  return defaults;
}

function saveConfig(next) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf-8');
  } catch {}
}

function sendUpdateEvent(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mizan:update-event', payload);
    }
    if (wizardWindow && !wizardWindow.isDestroyed()) {
      wizardWindow.webContents.send('mizan:update-event', payload);
    }
  } catch {}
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

function applyAutoLaunch(enabled) {
  try {
    if (process.platform === 'win32' || process.platform === 'darwin') {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    }
  } catch {}
}

function checkUrlReachable(targetUrl, timeoutMs = 4500) {
  return new Promise((resolve) => {
    try {
      const client = targetUrl.startsWith('https://') ? https : http;
      const req = client.get(targetUrl, (res) => {
        res.resume();
        resolve(res.statusCode >= 200 && res.statusCode < 500);
      });
      req.on('error', () => resolve(false));
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        resolve(false);
      });
    } catch {
      resolve(false);
    }
  });
}

async function waitForServer(url, maxMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < maxMs) {
    if (await checkUrlReachable(url, 1200)) return true;
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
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

async function resolveTargetBaseUrl(cfg) {
  const envOverride = (process.env.MIZAN_POS_URL || '').trim().replace(/\/+$/, '');
  if (envOverride) {
    activeConnectionKind = envOverride.includes('127.0.0.1') ? 'local' : 'remote';
    return envOverride;
  }

  if (cfg.mode === 'remote') {
    const cloudUrl = (cfg.remoteUrl || DEFAULT_CLOUD_URL).trim().replace(/\/+$/, '');
    while (true) {
      const cloudOnline = await checkUrlReachable(`${cloudUrl}/api/store`, 5000);
      if (cloudOnline) {
        activeConnectionKind = 'remote';
        return cloudUrl;
      }
      const choice = dialog.showMessageBoxSync(mainWindow || splashWindow || undefined, {
        type: 'warning',
        buttons: [
          'إعادة محاولة الاتصال بالسحابة (موصى به)',
          'تشغيل الوضع المحلي الطارئ (بيانات دائمة محمية)',
          'إغلاق البرنامج',
        ],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
        title: 'تعذر الوصول للخادم السحابي',
        message: 'لا يوجد اتصال بالإنترنت أو تعذر الوصول للخادم السحابي حالياً.',
        detail:
          'لحماية بيانات الفرع من التضارب بين قاعدة البيانات السحابية والمحلية، يُنصح بإعادة المحاولة فور عودة الإنترنت. اختر الوضع المحلي الطارئ فقط إذا كنت ترغب في العمل محلياً مؤقتاً.',
      });
      if (choice === 0) {
        continue;
      }
      if (choice === 1) {
        activeConnectionKind = 'local';
        return ensureLocalServer(cfg);
      }
      throw new Error('تم إلغاء التشغيل لعدم توفر الاتصال بالخادم السحابي.');
    }
  }

  activeConnectionKind = 'local';
  return ensureLocalServer(cfg);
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

async function switchConnectionMode(nextMode) {
  const cfg = { ...readConfig(), mode: nextMode };
  saveConfig(cfg);
  try {
    const nextUrl = await resolveTargetBaseUrl(cfg);
    activeBaseUrl = nextUrl;
    const targetRoute = cfg.startRoute || '/admin?tab=overview';
    navigateTo(activeBaseUrl, targetRoute);
    return { ok: true, activeBaseUrl, activeConnectionKind };
  } catch (err) {
    dialog.showErrorBox('تعذر تبديل وضع الاتصال', err.message || String(err));
    return { ok: false, error: err.message || String(err) };
  }
}

async function createMainWindow() {
  ensurePersistentLocalDb();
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
        mainWindow.webContents
          .executeJavaScript(
            "(() => { const ev = new CustomEvent('mizan:request-manual-drawer-open', { cancelable: true }); window.dispatchEvent(ev); if (!ev.defaultPrevented && window.mizanDesktop?.openCashDrawer) { window.mizanDesktop.openCashDrawer(); } })()"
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

  ipcMain.handle('mizan:print-silent', async (_event, payload) => {
    const cfg = readConfig();
    const targetPrinter = payload?.printerName || cfg.printerName || '';
    const printRes = await printThermalHtml({
      html: payload.html,
      printerName: targetPrinter,
      paperWidthMm: payload.paperWidthMm || 80,
      publicRootDir: PUBLIC_ROOT,
    });
    let drawerKicked = false;
    let drawerError = null;
    if (payload?.openDrawer === true) {
      const kickRes = await openCashDrawer(targetPrinter, cfg.drawerProfile || 'strong_100ms');
      drawerKicked = Boolean(kickRes.ok);
      drawerError = kickRes.error || null;
    }
    return { ...printRes, drawerKicked, drawerError };
  });

  ipcMain.handle('mizan:open-drawer', async (_event, printerName, profileId) => {
    const cfg = readConfig();
    return openCashDrawer(
      printerName || cfg.printerName || '',
      profileId || cfg.drawerProfile || 'strong_100ms'
    );
  });

  ipcMain.handle('mizan:print-test-receipt', async (_event, printerName) => {
    const cfg = readConfig();
    return printTestReceipt(printerName || cfg.printerName || '', PUBLIC_ROOT);
  });

  ipcMain.handle('mizan:get-printers', async () => {
    if (!mainWindow) return [];
    return mainWindow.webContents.getPrintersAsync();
  });

  ipcMain.handle('mizan:set-printer', async (_event, printerName) => {
    saveConfig({ ...readConfig(), printerName: printerName || '' });
    return { ok: true };
  });

  ipcMain.handle('mizan:get-app-version', async () => {
    return {
      version: app.getVersion(),
      persistentDbPath: PERSISTENT_DB_PATH,
      lastUpdateInfo,
    };
  });

  ipcMain.handle('mizan:check-updates', async () => {
    return runDesktopUpdateCheck(false);
  });

  ipcMain.handle('mizan:install-update', async (_event, payload) => {
    const targetUrl = payload?.downloadUrl || lastUpdateInfo?.downloadUrl || '';
    const latestVersion = payload?.latestVersion || lastUpdateInfo?.latestVersion || '';
    const sha256 = payload?.sha256 || lastUpdateInfo?.sha256 || '';
    return downloadAndLaunchUpdate({
      downloadUrl: targetUrl,
      latestVersion,
      sha256,
      onProgress: (prog) => sendUpdateEvent({ type: 'progress', ...prog }),
      onBeforeQuit: () => {
        killChildServer();
        app.quit();
      },
    });
  });

  ipcMain.handle('mizan:navigate', async (_event, routePath) => {
    navigateTo(activeBaseUrl, String(routePath || '/admin?tab=overview'));
    return { ok: true };
  });

  ipcMain.handle('mizan:reload-window', async () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
    return { ok: true };
  });

  ipcMain.handle('mizan:toggle-fullscreen', async () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
    return { ok: true };
  });

  ipcMain.handle('mizan:quit-app', async () => {
    killChildServer();
    app.quit();
    return { ok: true };
  });

  ipcMain.handle('mizan:switch-mode', async (_event, mode) => {
    return switchConnectionMode(mode === 'local' ? 'local' : 'remote');
  });

  ipcMain.handle('mizan:get-config', async () => {
    const cfg = readConfig();
    const { backupSecret, ...safeCfg } = cfg;
    const backupDir = resolveBackupDir(cfg);
    return {
      ...safeCfg,
      appVersion: app.getVersion(),
      persistentDbPath: PERSISTENT_DB_PATH,
      backupDir,
      backupSecretConfigured: Boolean(backupSecret && backupSecret.trim().length >= 24),
      backupStatus: getBackupStatus(backupDir),
      activeBaseUrl,
      activeConnectionKind,
      lastUpdateInfo,
    };
  });

  ipcMain.handle('mizan:update-config', async (_event, partial) => {
    const prev = readConfig();
    const cleanPartial = partial && typeof partial === 'object' ? { ...partial } : {};
    if (cleanPartial.backupSecret !== undefined && String(cleanPartial.backupSecret).trim() === '') {
      delete cleanPartial.backupSecret;
    }
    const next = {
      ...prev,
      ...cleanPartial,
    };
    saveConfig(next);
    if (typeof cleanPartial.openAtLogin === 'boolean') {
      applyAutoLaunch(cleanPartial.openAtLogin);
    }
    const modeChanged = cleanPartial.mode && cleanPartial.mode !== prev.mode;
    const urlChanged = cleanPartial.remoteUrl && cleanPartial.remoteUrl !== prev.remoteUrl;
    if (modeChanged || urlChanged) {
      activeBaseUrl = await resolveTargetBaseUrl(next);
      navigateTo(activeBaseUrl, next.startRoute || '/admin?tab=overview');
    }
    const { backupSecret: _hidden, ...safeNext } = next;
    return {
      ok: true,
      config: {
        ...safeNext,
        appVersion: app.getVersion(),
        persistentDbPath: PERSISTENT_DB_PATH,
        backupDir: resolveBackupDir(next),
        backupSecretConfigured: Boolean(next.backupSecret && next.backupSecret.trim().length >= 24),
        backupStatus: getBackupStatus(resolveBackupDir(next)),
        activeBaseUrl,
        activeConnectionKind,
      },
    };
  });

  ipcMain.handle('mizan:get-backup-status', async () => {
    const cfg = readConfig();
    return {
      ok: true,
      autoBackupEnabled: Boolean(cfg.autoBackupEnabled),
      backupSecretConfigured: Boolean(cfg.backupSecret && cfg.backupSecret.trim().length >= 24),
      lastAutoBackupAt: cfg.lastAutoBackupAt || null,
      lastAutoBackupStatus: cfg.lastAutoBackupStatus || '',
      ...getBackupStatus(resolveBackupDir(cfg)),
    };
  });

  ipcMain.handle('mizan:run-backup-now', async () => {
    return triggerLocalAutoBackup(true);
  });

  ipcMain.handle('mizan:choose-backup-dir', async () => {
    const res = await dialog.showOpenDialog(wizardWindow || mainWindow || undefined, {
      title: 'اختر مجلد حفظ النسخ الاحتياطية اليومية',
      defaultPath: resolveBackupDir(readConfig()),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) {
      return { ok: false, canceled: true };
    }
    const chosen = res.filePaths[0];
    saveConfig({ ...readConfig(), backupDir: chosen });
    return { ok: true, backupDir: chosen, backupStatus: getBackupStatus(chosen) };
  });

  ipcMain.handle('mizan:open-backup-dir', async () => {
    const dir = resolveBackupDir(readConfig());
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
    await shell.openPath(dir);
    return { ok: true, backupDir: dir };
  });

  ipcMain.handle('mizan:open-hardware-wizard', async () => {
    openHardwareWizardWindow();
    return { ok: true };
  });

  ipcMain.handle('mizan:save-local-backup', async (_event, jsonContent) => {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'حفظ نسخة احتياطية محلية على الجهاز أو الفلاشة',
      defaultPath: `hafsa-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(res.filePath, jsonContent, 'utf-8');
    return { ok: true, filePath: res.filePath };
  });

  // Crash-Safe Local Offline POS WAL / SQLite Store IPC Handlers
  ipcMain.handle('mizan:offline-info', async () => {
    return getOfflinePosStore().getEngineInfo();
  });
  ipcMain.handle('mizan:offline-list', async () => {
    return getOfflinePosStore().listInvoices();
  });
  ipcMain.handle('mizan:offline-enqueue', async (_event, invoice) => {
    return getOfflinePosStore().enqueueInvoice(invoice);
  });
  ipcMain.handle('mizan:offline-remove', async (_event, keysOrNumbers) => {
    return getOfflinePosStore().removeInvoices(keysOrNumbers);
  });
  ipcMain.handle('mizan:offline-clear', async () => {
    return getOfflinePosStore().clearInvoices();
  });
  ipcMain.handle('mizan:offline-save-snapshot', async (_event, snapshot) => {
    return getOfflinePosStore().saveSnapshot(snapshot);
  });
  ipcMain.handle('mizan:offline-load-snapshot', async () => {
    return getOfflinePosStore().loadSnapshot();
  });
});

function killChildServer() {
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
