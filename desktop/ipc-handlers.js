/**
 * Electron IPC Handler Registration (`desktop/ipc-handlers.js`)
 * Extracted from `desktop/main.js` to keep all desktop modules clean and <= 500 lines.
 */

const fs = require('fs');
const { ipcMain, dialog, shell } = require('electron');
const {
  printThermalHtml,
  openCashDrawer,
  printTestReceipt,
  shouldAllowCashDrawerKick,
  normalizeDrawerArgs,
} = require('./printer');
const { getBackupStatus } = require('./backup-manager');
const { downloadAndLaunchUpdate } = require('./updater');

function registerDesktopIpcHandlers(ctx) {
  const {
    app,
    PUBLIC_ROOT,
    PERSISTENT_DB_PATH,
    getMainWindow,
    getWizardWindow,
    getActiveBaseUrl,
    setActiveBaseUrl,
    getActiveConnectionKind,
    getLastUpdateInfo,
    getOfflinePosStore,
    readConfig,
    saveConfig,
    resolveBackupDir,
    applyAutoLaunch,
    resolveTargetBaseUrl,
    navigateTo,
    switchConnectionMode,
    openHardwareWizardWindow,
    triggerLocalAutoBackup,
    runDesktopUpdateCheck,
    sendUpdateEvent,
    killChildServer,
  } = ctx;

  ipcMain.handle('mizan:print-silent', async (_event, payload) => {
    const cfg = readConfig();
    const targetPrinter = payload?.printerName || cfg.printerName || '';
    const printRes = await printThermalHtml({
      html: payload.html,
      printerName: targetPrinter,
      paperWidthMm: payload.paperWidthMm || 80,
      publicRootDir: PUBLIC_ROOT,
      printEngine: payload?.printEngine || cfg.printEngine || 'auto',
    });
    let drawerKicked = false;
    let drawerError = null;
    // Defense-in-depth Cash-Only Hardware Policy Guard (UX_CONSTITUTION.md §3)
    if (shouldAllowCashDrawerKick(payload)) {
      const kickRes = await openCashDrawer(targetPrinter, cfg.drawerProfile || 'strong_100ms');
      drawerKicked = Boolean(kickRes.ok);
      drawerError = kickRes.error || null;
    }
    return { ...printRes, drawerKicked, drawerError };
  });

  ipcMain.handle('mizan:open-drawer', async (_event, printerNameOrOpts, profileId) => {
    const cfg = readConfig();
    const normalized = normalizeDrawerArgs(printerNameOrOpts, profileId || cfg.drawerProfile || 'strong_100ms');
    return openCashDrawer(
      normalized.printerName || cfg.printerName || '',
      normalized.profileId || cfg.drawerProfile || 'strong_100ms'
    );
  });

  ipcMain.handle('mizan:print-test-receipt', async (_event, printerName) => {
    const cfg = readConfig();
    return printTestReceipt(
      printerName || cfg.printerName || '',
      PUBLIC_ROOT,
      cfg.printEngine || 'auto'
    );
  });

  ipcMain.handle('mizan:get-printers', async () => {
    const win = getMainWindow();
    if (!win) return [];
    return win.webContents.getPrintersAsync();
  });

  ipcMain.handle('mizan:set-printer', async (_event, printerName) => {
    saveConfig({ ...readConfig(), printerName: printerName || '' });
    return { ok: true };
  });

  ipcMain.handle('mizan:get-app-version', async () => ({
    version: app.getVersion(),
    persistentDbPath: PERSISTENT_DB_PATH,
    lastUpdateInfo: getLastUpdateInfo(),
  }));

  ipcMain.handle('mizan:check-updates', async () => runDesktopUpdateCheck(false));

  ipcMain.handle('mizan:install-update', async (_event, payload) => {
    const lastInfo = getLastUpdateInfo();
    const targetUrl = payload?.downloadUrl || lastInfo?.downloadUrl || '';
    const latestVersion = payload?.latestVersion || lastInfo?.latestVersion || '';
    const sha256 = payload?.sha256 || lastInfo?.sha256 || '';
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
    navigateTo(getActiveBaseUrl(), String(routePath || '/admin?tab=overview'));
    return { ok: true };
  });

  ipcMain.handle('mizan:reload-window', async () => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) win.reload();
    return { ok: true };
  });

  ipcMain.handle('mizan:toggle-fullscreen', async () => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.setFullScreen(!win.isFullScreen());
    }
    return { ok: true };
  });

  ipcMain.handle('mizan:quit-app', async () => {
    killChildServer();
    app.quit();
    return { ok: true };
  });

  ipcMain.handle('mizan:switch-mode', async (_event, mode) =>
    switchConnectionMode(mode === 'local' ? 'local' : 'remote')
  );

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
      activeBaseUrl: getActiveBaseUrl(),
      activeConnectionKind: getActiveConnectionKind(),
      lastUpdateInfo: getLastUpdateInfo(),
    };
  });

  ipcMain.handle('mizan:update-config', async (_event, partial) => {
    const prev = readConfig();
    const cleanPartial = partial && typeof partial === 'object' ? { ...partial } : {};
    if (cleanPartial.backupSecret !== undefined && String(cleanPartial.backupSecret).trim() === '') {
      delete cleanPartial.backupSecret;
    }
    const next = { ...prev, ...cleanPartial };
    saveConfig(next);
    if (typeof cleanPartial.openAtLogin === 'boolean') {
      applyAutoLaunch(cleanPartial.openAtLogin);
    }
    const modeChanged = cleanPartial.mode && cleanPartial.mode !== prev.mode;
    const urlChanged = cleanPartial.remoteUrl && cleanPartial.remoteUrl !== prev.remoteUrl;
    if (modeChanged || urlChanged) {
      const resolvedUrl = await resolveTargetBaseUrl(next);
      setActiveBaseUrl(resolvedUrl);
      navigateTo(resolvedUrl, next.startRoute || '/admin?tab=overview');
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
        activeBaseUrl: getActiveBaseUrl(),
        activeConnectionKind: getActiveConnectionKind(),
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

  ipcMain.handle('mizan:run-backup-now', async () => triggerLocalAutoBackup(true));

  ipcMain.handle('mizan:choose-backup-dir', async () => {
    const res = await dialog.showOpenDialog(getWizardWindow() || getMainWindow() || undefined, {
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
    const res = await dialog.showSaveDialog(getMainWindow(), {
      title: 'حفظ نسخة احتياطية محلية على الجهاز أو الفلاشة',
      defaultPath: `hafsa-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON Backup', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(res.filePath, jsonContent, 'utf-8');
    return { ok: true, filePath: res.filePath };
  });

  // Crash-Safe Local Offline POS Outbox Queue IPC Handlers (`AGENTS.md` §1)
  ipcMain.handle('mizan:offline-info', async () => getOfflinePosStore().getEngineInfo());
  ipcMain.handle('mizan:offline-list', async () => getOfflinePosStore().listInvoices());
  ipcMain.handle('mizan:offline-enqueue', async (_event, invoice) =>
    getOfflinePosStore().enqueueInvoice(invoice)
  );
  ipcMain.handle('mizan:offline-remove', async (_event, keysOrNumbers) =>
    getOfflinePosStore().removeInvoices(keysOrNumbers)
  );
  ipcMain.handle('mizan:offline-clear', async () => getOfflinePosStore().clearInvoices());
  ipcMain.handle('mizan:offline-list-returns', async () => getOfflinePosStore().listReturns());
  ipcMain.handle('mizan:offline-enqueue-return', async (_event, retRecord) =>
    getOfflinePosStore().enqueueReturn(retRecord)
  );
  ipcMain.handle('mizan:offline-remove-returns', async (_event, keysOrNumbers) =>
    getOfflinePosStore().removeReturns(keysOrNumbers)
  );
  ipcMain.handle('mizan:offline-clear-returns', async () => getOfflinePosStore().clearReturns());
  ipcMain.handle('mizan:offline-save-snapshot', async (_event, snapshot) =>
    getOfflinePosStore().saveSnapshot(snapshot)
  );
  ipcMain.handle('mizan:offline-load-snapshot', async () => getOfflinePosStore().loadSnapshot());
}

module.exports = { registerDesktopIpcHandlers };
