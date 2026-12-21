/**
 * Lightweight Cashier PC Lifecycle: Single-Instance Guard, Chromium RAM/GPU Flags & System Tray
 * (`desktop/tray-lifecycle.js` — <= 150 lines)
 */

const fs = require('fs');
const path = require('path');
const { BrowserWindow, Menu, Tray, nativeImage } = require('electron');
const { checkForDesktopUpdate } = require('./updater');
const { createDesktopSyncEngine } = require('./sync-engine');

function applyLightweightChromiumFlags(app) {
  try {
    // Eliminate all Chromium background cloud/telemetry probes & cap V8 heap on 4GB-8GB Cashier PCs
    app.commandLine.appendSwitch('disable-background-networking');
    app.commandLine.appendSwitch('disable-component-update');
    app.commandLine.appendSwitch('disable-domain-reliability');
    app.commandLine.appendSwitch('disable-sync');
    app.commandLine.appendSwitch('disable-features', 'Translate,MediaRouter,OptimizationHints');
    app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');
  } catch {}
}

function restoreAndFocusMainWindow(getMainWindow) {
  const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
  if (!win || win.isDestroyed()) return;
  if (!win.isVisible()) win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
}

function createDesktopTrayManager({
  app,
  iconPath,
  getMainWindow,
  navigateToPos,
  onRunBackupNow,
  onExplicitQuit,
}) {
  let tray = null;

  function ensureTray() {
    if (tray && !tray.isDestroyed()) return tray;
    if (!iconPath || !fs.existsSync(iconPath)) return null;
    try {
      const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
      tray = new Tray(img);
      tray.setToolTip('محمصة حفصة — الكاشير والإدارة (جاهز للفتح الفوري)');

      const contextMenu = Menu.buildFromTemplate([
        {
          label: 'فتح برنامج محمصة حفصة فوراً',
          click: () => restoreAndFocusMainWindow(getMainWindow),
        },
        {
          label: 'فتح شاشة الكاشير السريعة',
          click: () => {
            restoreAndFocusMainWindow(getMainWindow);
            if (typeof navigateToPos === 'function') navigateToPos();
          },
        },
        { type: 'separator' },
        {
          label: 'حفظ نسخة احتياطية شاملة الآن',
          click: () => {
            if (typeof onRunBackupNow === 'function') onRunBackupNow();
          },
        },
        { type: 'separator' },
        {
          label: 'إغلاق البرنامج نهائياً وحفظ الخزنة',
          click: () => {
            if (typeof onExplicitQuit === 'function') onExplicitQuit();
            else app.quit();
          },
        },
      ]);

      tray.setContextMenu(contextMenu);
      tray.on('click', () => restoreAndFocusMainWindow(getMainWindow));
      tray.on('double-click', () => restoreAndFocusMainWindow(getMainWindow));
      return tray;
    } catch {
      return null;
    }
  }

  function destroyTray() {
    try {
      if (tray && !tray.isDestroyed()) {
        tray.destroy();
      }
    } catch {}
    tray = null;
  }

  return { ensureTray, destroyTray };
}

function buildMainSyncEngine({
  app,
  defaultCloudUrl,
  readConfig,
  saveConfig,
  getLocalBaseUrl,
  getLocalIpcSecret,
  sendSyncEvent,
  sendConnectionEvent,
  getActiveState,
}) {
  return createDesktopSyncEngine({
    getLocalBaseUrl,
    getLocalIpcSecret,
    getCloudBaseUrl: () => (readConfig().remoteUrl || defaultCloudUrl).trim().replace(/\/+$/, ''),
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
        const st = getActiveState();
        sendConnectionEvent({
          type: ev.type,
          activeConnectionKind: st.activeConnectionKind,
          activeBaseUrl: st.activeBaseUrl,
          cloudReachable: Boolean(ev.state?.cloudReachable),
        });
      }
    },
  });
}

async function checkDesktopUpdateWithEvents({ app, defaultCloudUrl, readConfig, sendUpdateEvent, silent = true }) {
  const cfg = readConfig();
  const baseCloud = (cfg.remoteUrl || defaultCloudUrl).trim().replace(/\/+$/, '');
  const manifestUrl = (cfg.updateManifestUrl || '').trim() || `${baseCloud}/api/desktop-update`;
  const res = await checkForDesktopUpdate({ currentVersion: app.getVersion(), manifestUrl });
  if (res.ok && res.updateAvailable) sendUpdateEvent({ type: 'available', ...res });
  else if (!silent) sendUpdateEvent({ type: res.ok ? 'up-to-date' : 'error', ...res });
  return res;
}

function createSplashBrowserWindow(iconPath) {
  const win = new BrowserWindow({
    width: 480,
    height: 320,
    frame: false,
    resizable: false,
    center: true,
    alwaysOnTop: true,
    icon: iconPath && fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#231710',
  });
  win.loadFile(path.join(__dirname, 'splash.html'));
  return win;
}

function createHardwareWizardBrowserWindow({ parent, iconPath, launchSessionId, onClosed }) {
  const win = new BrowserWindow({
    width: 820,
    height: 820,
    minWidth: 660,
    minHeight: 640,
    parent: parent || undefined,
    modal: false,
    center: true,
    icon: iconPath && fs.existsSync(iconPath) ? iconPath : undefined,
    title: 'معالج اختبار وتوصيل أجهزة الكاشير والتحديثات — محمصة حفصة',
    backgroundColor: '#FAF6F0',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: [`--hafsa-launch-id=${launchSessionId}`],
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'hardware-wizard.html'));
  win.on('closed', () => {
    if (typeof onClosed === 'function') onClosed();
  });
  return win;
}

module.exports = {
  applyLightweightChromiumFlags,
  restoreAndFocusMainWindow,
  createDesktopTrayManager,
  buildMainSyncEngine,
  checkDesktopUpdateWithEvents,
  createSplashBrowserWindow,
  createHardwareWizardBrowserWindow,
};
