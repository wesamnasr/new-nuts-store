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

const LOCAL_PORT = Number(process.env.MIZAN_DESKTOP_PORT || 3456);
const DEFAULT_CLOUD_URL = 'https://hafsahnuts.com';
const APP_ROOT = app.isPackaged ? path.join(process.resourcesPath, 'app') : path.resolve(__dirname, '..');
const LOCAL_DB_PATH = path.join(APP_ROOT, 'data', 'store-db.json');
const CONFIG_PATH = path.join(app.getPath('userData'), 'desktop-config.json');
const APP_ICON = path.join(APP_ROOT, 'public', 'images', 'brand', 'hafsa-sticker-gold-512.png');

let mainWindow = null;
let splashWindow = null;
let wizardWindow = null;
let serverProcess = null;
let backupTimer = null;
let backupBootTimer = null;
let activeBaseUrl = DEFAULT_CLOUD_URL;
let activeConnectionKind = 'remote'; // 'remote' | 'local'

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
    startRoute: '/pos', // Opens directly on Cashier POS screen
    printerName: '',
    localDbOnly: false,
    openAtLogin: false,
    autoBackupEnabled: true,
    backupDir: '',
    backupSecret: '',
    lastAutoBackupAt: '',
    lastAutoBackupStatus: '',
  };
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      return { ...defaults, ...parsed };
    }
  } catch {}
  return defaults;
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
    localDbPath: LOCAL_DB_PATH,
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
  if (mainWindow && !mainWindow.isDestroyed()) {
    buildAppMenu(activeBaseUrl).catch(() => {});
  }
  return res;
}

function startBackupScheduler() {
  if (backupBootTimer) clearTimeout(backupBootTimer);
  if (backupTimer) clearInterval(backupTimer);
  // First daily check 15s after app launch, then every 6 hours while desktop PC stays open
  backupBootTimer = setTimeout(() => {
    triggerLocalAutoBackup(false).catch(() => {});
  }, 15000);
  backupTimer = setInterval(() => {
    triggerLocalAutoBackup(false).catch(() => {});
  }, 6 * 60 * 60 * 1000);
}

function saveConfig(next) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf-8');
  } catch {}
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
      // Prevent silent split-brain writes into local store-db.json when Cloud mode is configured!
      const choice = dialog.showMessageBoxSync(mainWindow || splashWindow || undefined, {
        type: 'warning',
        buttons: [
          'إعادة محاولة الاتصال بالسحابة (موصى به)',
          'تشغيل الوضع المحلي الطارئ (بيانات منفصلة)',
          'إغلاق البرنامج',
        ],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
        title: 'تعذر الوصول للخادم السحابي',
        message: 'لا يوجد اتصال بالإنترنت أو تعذر الوصول للخادم السحابي حالياً.',
        detail:
          'لحماية بيانات الفرع من التضارب بين قاعدة البيانات السحابية والمحلية، يُنصح بإعادة المحاولة فور عودة الإنترنت. اختر الوضع المحلي الطارئ فقط إذا كنت ترغب في العمل على قاعدة البيانات المحلية مؤقتاً.',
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
    width: 780,
    height: 760,
    minWidth: 640,
    minHeight: 620,
    parent: mainWindow || undefined,
    modal: false,
    center: true,
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    title: 'معالج اختبار وتوصيل أجهزة الكاشير — محمصة حفصة',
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
  mainWindow.loadURL(`${baseUrl}${routePath}`);
}

async function switchConnectionMode(nextMode) {
  const cfg = { ...readConfig(), mode: nextMode };
  saveConfig(cfg);
  try {
    const nextUrl = await resolveTargetBaseUrl(cfg);
    activeBaseUrl = nextUrl;
    const targetRoute = cfg.startRoute === '/admin' ? '/admin' : '/pos';
    navigateTo(activeBaseUrl, targetRoute);
    await buildAppMenu(activeBaseUrl);
  } catch (err) {
    dialog.showErrorBox('تعذر تبديل وضع الاتصال', err.message || String(err));
  }
}

async function buildAppMenu(baseUrl) {
  const cfg = readConfig();
  let printers = [];
  try {
    if (mainWindow) printers = await mainWindow.webContents.getPrintersAsync();
  } catch {}

  const printerSubmenu = [
    {
      label: 'معالج اختبار وتوصيل الأجهزة (الطابعة + الدرج + الماسح + الميزان)',
      accelerator: 'CmdOrCtrl+H',
      click: () => openHardwareWizardWindow(),
    },
    { type: 'separator' },
    {
      label: `الطابعة الافتراضية للويندوز${!cfg.printerName ? ' ✓' : ''}`,
      click: () => {
        saveConfig({ ...readConfig(), printerName: '' });
        buildAppMenu(baseUrl);
      },
    },
    ...printers.map((p) => ({
      label: `${p.displayName || p.name}${cfg.printerName === p.name ? ' ✓' : ''}`,
      click: () => {
        saveConfig({ ...readConfig(), printerName: p.name });
        buildAppMenu(baseUrl);
      },
    })),
    { type: 'separator' },
    {
      label: 'طباعة بون اختبار 80mm صامت الآن',
      click: async () => {
        const res = await printTestReceipt(readConfig().printerName || '');
        if (!res.ok) {
          dialog.showErrorBox('فشل طباعة بون الاختبار', res.error || 'تأكد من توصيل الطابعة الحرارية وتشغيلها.');
        }
      },
    },
    {
      label: 'طلب فتح درج النقدية يدوياً (بكود المدير والتوثيق)',
      accelerator: 'CmdOrCtrl+D',
      click: async () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          await mainWindow.webContents
            .executeJavaScript(
              "window.dispatchEvent(new CustomEvent('mizan:request-manual-drawer-open'))"
            )
            .catch(() => {});
        }
      },
    },
  ];

  const startRoute = cfg.startRoute === '/admin' ? '/admin' : '/pos';

  const menu = Menu.buildFromTemplate([
    {
      label: 'محمصة حفصة — التنقل',
      submenu: [
        { label: 'شاشة الكاشير المباشرة (POS)', accelerator: 'CmdOrCtrl+Shift+2', click: () => navigateTo(baseUrl, '/pos') },
        { label: 'لوحة الإدارة الكاملة (الرئيسية)', accelerator: 'CmdOrCtrl+Shift+1', click: () => navigateTo(baseUrl, '/admin?tab=overview') },
        { label: 'نقطة البيع داخل لوحة الإدارة', accelerator: 'CmdOrCtrl+Shift+P', click: () => navigateTo(baseUrl, '/admin?tab=cashier_portal') },
        { type: 'separator' },
        { label: 'الطلبات والفواتير', accelerator: 'CmdOrCtrl+Shift+3', click: () => navigateTo(baseUrl, '/admin?tab=orders') },
        { label: 'المنتجات والأسعار والمخزون', accelerator: 'CmdOrCtrl+Shift+4', click: () => navigateTo(baseUrl, '/admin?tab=products') },
        { label: 'أدوات التشغيل والورديات والعروض', accelerator: 'CmdOrCtrl+Shift+6', click: () => navigateTo(baseUrl, '/admin?tab=operations') },
        { label: 'التقارير والمحاسبة وتوزيع الـ 25%', accelerator: 'CmdOrCtrl+Shift+7', click: () => navigateTo(baseUrl, '/admin?tab=accounting_portal') },
        { label: 'التوريدات الداخلية والطزاجة', accelerator: 'CmdOrCtrl+Shift+8', click: () => navigateTo(baseUrl, '/admin?tab=supply_invoices') },
        { label: 'الإعدادات وتصميم الفاتورة', accelerator: 'CmdOrCtrl+Shift+9', click: () => navigateTo(baseUrl, '/admin?tab=settings') },
        { type: 'separator' },
        { label: 'معاينة المتجر الإلكتروني', accelerator: 'CmdOrCtrl+Shift+0', click: () => navigateTo(baseUrl, '/') },
        { type: 'separator' },
        { label: 'تحديث الشاشة', accelerator: 'CmdOrCtrl+R', click: () => mainWindow?.reload() },
        { label: 'ملء الشاشة', accelerator: 'F11', click: () => mainWindow?.setFullScreen(!mainWindow.isFullScreen()) },
        { type: 'separator' },
        { label: 'إغلاق البرنامج', accelerator: 'Alt+F4', role: 'quit' },
      ],
    },
    {
      label: 'الأجهزة والطابعة والدرج',
      submenu: printerSubmenu,
    },
    {
      label: 'الربط والتشغيل والنسخ الاحتياطي',
      submenu: [
        {
          label: `الوضع السحابي المباشر (hafsahnuts.com)${cfg.mode === 'remote' ? ' ✓' : ''}${
            cfg.mode === 'remote' && activeConnectionKind === 'local' ? ' [احتياطي محلي]' : ''
          }`,
          click: () => switchConnectionMode('remote'),
        },
        {
          label: `الوضع المحلي الاحتياطي المدمج (127.0.0.1)${cfg.mode === 'local' ? ' ✓' : ''}`,
          click: () => switchConnectionMode('local'),
        },
        { type: 'separator' },
        {
          label: `شاشة البداية: شاشة الكاشير السريعة (/pos)${startRoute === '/pos' ? ' ✓' : ''}`,
          click: () => {
            saveConfig({ ...readConfig(), startRoute: '/pos' });
            buildAppMenu(baseUrl);
          },
        },
        {
          label: `شاشة البداية: لوحة الإدارة الكاملة (/admin)${startRoute === '/admin' ? ' ✓' : ''}`,
          click: () => {
            saveConfig({ ...readConfig(), startRoute: '/admin' });
            buildAppMenu(baseUrl);
          },
        },
        { type: 'separator' },
        {
          label: `تشغيل البرنامج تلقائياً مع فتح ويندوز${cfg.openAtLogin ? ' ✓' : ''}`,
          click: () => {
            const nextVal = !readConfig().openAtLogin;
            saveConfig({ ...readConfig(), openAtLogin: nextVal });
            applyAutoLaunch(nextVal);
            buildAppMenu(baseUrl);
          },
        },
        { type: 'separator' },
        {
          label: (() => {
            const bStatus = getBackupStatus(resolveBackupDir(cfg));
            return bStatus.latestDate
              ? `آخر نسخة محلية: ${new Date(bStatus.latestDate).toLocaleDateString('ar-EG')} (${bStatus.totalFiles}/30)`
              : 'النسخ المحلي التلقائي: لم تُحفظ نسخة بعد (0/30)';
          })(),
          enabled: false,
        },
        {
          label: 'أخذ نسخة احتياطية محلية الآن (على هارد الجهاز)',
          click: async () => {
            const res = await triggerLocalAutoBackup(true);
            if (res.ok) {
              dialog.showMessageBox(mainWindow || undefined, {
                type: 'info',
                title: 'النسخ الاحتياطي المحلي',
                message: 'تم حفظ النسخة الاحتياطية المحلية بنجاح',
                detail: `الملف: ${res.filePath}\nالنسخ المحفوظة: ${res.totalFiles} من 30`,
              });
            } else {
              dialog.showErrorBox(
                'تعذر أخذ النسخة الاحتياطية المحلية',
                res.error || 'تأكد من ضبط رمز النسخ الاحتياطي في معالج الأجهزة (Ctrl+H).'
              );
            }
          },
        },
        {
          label: 'فتح مجلد النسخ الاحتياطي المحلي',
          click: () => {
            const dir = resolveBackupDir(readConfig());
            try {
              fs.mkdirSync(dir, { recursive: true });
            } catch {}
            shell.openPath(dir);
          },
        },
        {
          label: 'إعدادات النسخ الاحتياطي والرمز (لوحة الإدارة)',
          click: () => navigateTo(baseUrl, '/admin?tab=settings'),
        },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

async function createMainWindow() {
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

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    title: 'محمصة حفصة للبن والمكسرات — نظام الكاشير والإدارة',
    backgroundColor: '#FAF6F0',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Internal routes stay inside Electron; external links (e.g. WhatsApp PO) open in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank') {
      return { action: 'allow' };
    }
    if (url.startsWith(activeBaseUrl)) {
      mainWindow.loadURL(url);
      return { action: 'deny' };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'deny' };
  });

  const initialRoute = cfg.startRoute === '/admin' ? '/admin' : '/pos';
  await mainWindow.loadURL(`${activeBaseUrl}${initialRoute}`);
  await buildAppMenu(activeBaseUrl);
  splashWindow?.close();
  splashWindow = null;
  mainWindow.maximize();
  mainWindow.show();
  // Pre-compile the persistent PowerShell ESC/POS drawer worker once in the background
  warmupDrawerWorker();
  // Start local 30-day rolling daily backup scheduler (zero Telegram traffic)
  startBackupScheduler();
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
    });
    // Decoupled Cash-Only Automatic Raw ESC/POS Drawer Kick:
    // Fires EVEN IF printRes.ok is false (e.g. paper roll ran out!) so cash is never locked inside drawer.
    let drawerKicked = false;
    let drawerError = null;
    if (payload?.openDrawer === true) {
      const kickRes = await openCashDrawer(targetPrinter);
      drawerKicked = Boolean(kickRes.ok);
      drawerError = kickRes.error || null;
    }
    return { ...printRes, drawerKicked, drawerError };
  });

  ipcMain.handle('mizan:open-drawer', async (_event, printerName) => {
    const cfg = readConfig();
    return openCashDrawer(printerName || cfg.printerName || '');
  });

  ipcMain.handle('mizan:print-test-receipt', async (_event, printerName) => {
    const cfg = readConfig();
    return printTestReceipt(printerName || cfg.printerName || '');
  });

  ipcMain.handle('mizan:get-printers', async () => {
    if (!mainWindow) return [];
    return mainWindow.webContents.getPrintersAsync();
  });

  ipcMain.handle('mizan:set-printer', async (_event, printerName) => {
    saveConfig({ ...readConfig(), printerName: printerName || '' });
    await buildAppMenu(activeBaseUrl);
    return { ok: true };
  });

  ipcMain.handle('mizan:get-config', async () => {
    const cfg = readConfig();
    const { backupSecret, ...safeCfg } = cfg;
    const backupDir = resolveBackupDir(cfg);
    return {
      ...safeCfg,
      backupDir,
      backupSecretConfigured: Boolean(backupSecret && backupSecret.trim().length >= 24),
      backupStatus: getBackupStatus(backupDir),
      activeBaseUrl,
      activeConnectionKind,
    };
  });

  ipcMain.handle('mizan:update-config', async (_event, partial) => {
    const prev = readConfig();
    const cleanPartial = partial && typeof partial === 'object' ? { ...partial } : {};
    // Only overwrite stored backupSecret when a new non-empty value is explicitly supplied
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
      navigateTo(activeBaseUrl, next.startRoute === '/admin' ? '/admin' : '/pos');
    }
    await buildAppMenu(activeBaseUrl);
    const { backupSecret: _hidden, ...safeNext } = next;
    return {
      ok: true,
      config: {
        ...safeNext,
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
    await buildAppMenu(activeBaseUrl);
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
