/**
 * Electron IPC Handler Registration (`desktop/ipc-handlers.js`)
 * Extracted from `desktop/main.js` to keep all desktop modules clean and <= 500 lines.
 */

const fs = require('fs');
const path = require('path');
const { BrowserWindow, ipcMain, dialog, shell, session } = require('electron');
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
  } = ctx;

  ipcMain.handle('mizan:print-silent', async (_event, payload) => {
    const cfg = readConfig();
    const targetPrinter = payload?.printerName || cfg.printerName || '';
    const drawerProfile = cfg.drawerProfile || 'strong_100ms';
    const allowKick = shouldAllowCashDrawerKick(payload);
    const printRes = await printThermalHtml({
      html: payload.html,
      printerName: targetPrinter,
      paperWidthMm: payload.paperWidthMm || 80,
      publicRootDir: PUBLIC_ROOT,
      printEngine: payload?.printEngine || cfg.printEngine || 'auto',
      kickDrawer: allowKick,
      drawerProfile,
    });
    let drawerKicked = Boolean(printRes.drawerKicked);
    let drawerError = null;
    // Defense-in-depth Cash-Only Hardware Policy Guard (UX_CONSTITUTION.md §3):
    // If RAW print did not already embed the kick pulse (e.g. GDI driver mode), send standalone pulse now.
    if (allowKick && !drawerKicked) {
      const kickRes = await openCashDrawer(targetPrinter, drawerProfile);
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

  ipcMain.handle('mizan:switch-mode', async (_event, _mode) =>
    switchConnectionMode('remote')
  );

  ipcMain.handle('mizan:reconnect-cloud', async () => reconnectToCloud());

  ipcMain.handle('mizan:get-config', async () => {
    const cfg = readConfig();
    const { backupSecret, ...safeCfg } = cfg;
    const backupDir = resolveBackupDir(cfg);
    const outboxInfo = getOfflinePosStore().getEngineInfo();
    const syncState = getDesktopSyncEngine ? getDesktopSyncEngine().getState() : null;
    return {
      ...safeCfg,
      mode: 'local_hub',
      appVersion: app.getVersion(),
      persistentDbPath: PERSISTENT_DB_PATH,
      backupDir,
      backupSecretConfigured: Boolean(backupSecret && backupSecret.trim().length >= 24),
      backupStatus: getBackupStatus(backupDir),
      activeBaseUrl: getActiveBaseUrl(),
      activeConnectionKind: getActiveConnectionKind(),
      pendingOutboxCount: (outboxInfo.totalPendingCount || 0) + (syncState?.pendingRevisions || 0),
      syncState,
      lastUpdateInfo: getLastUpdateInfo(),
    };
  });

  ipcMain.handle('mizan:update-config', async (_event, partial) => {
    const prev = readConfig();
    const cleanPartial = partial && typeof partial === 'object' ? { ...partial } : {};
    cleanPartial.mode = 'local_hub';
    if (cleanPartial.backupSecret !== undefined && String(cleanPartial.backupSecret).trim() === '') {
      delete cleanPartial.backupSecret;
    }
    const next = { ...prev, ...cleanPartial };
    saveConfig(next);
    if (typeof cleanPartial.openAtLogin === 'boolean') {
      applyAutoLaunch(cleanPartial.openAtLogin);
    }
    if ((cleanPartial.remoteUrl && cleanPartial.remoteUrl !== prev.remoteUrl) || cleanPartial.backupSecret) {
      await getDesktopSyncEngine?.().refreshLocalStatus().catch(() => {});
    }
    const { backupSecret: _hidden, ...safeNext } = next;
    return {
      ok: true,
      config: {
        ...safeNext,
        mode: 'local_hub',
        appVersion: app.getVersion(),
        persistentDbPath: PERSISTENT_DB_PATH,
        backupDir: resolveBackupDir(next),
        backupSecretConfigured: Boolean(next.backupSecret && next.backupSecret.trim().length >= 24),
        backupStatus: getBackupStatus(resolveBackupDir(next)),
        activeBaseUrl: getActiveBaseUrl(),
        activeConnectionKind: getActiveConnectionKind(),
        pendingOutboxCount: getOfflinePosStore().getEngineInfo().totalPendingCount || 0,
        syncState: getDesktopSyncEngine ? getDesktopSyncEngine().getState() : null,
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

  ipcMain.handle('mizan:run-backup-now', async (_event, reason) =>
    triggerLocalAutoBackup(true, typeof reason === 'string' && reason ? reason : 'manual')
  );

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

  ipcMain.handle('mizan:save-html-pdf', async (_event, payload) => {
    const html = String(payload?.html || '');
    if (!html.trim()) return { ok: false, error: 'محتوى PDF فارغ' };
    const defaultName = String(payload?.defaultFilename || `document-${new Date().toISOString().slice(0, 10)}.pdf`);
    const res = await dialog.showSaveDialog(getMainWindow() || undefined, {
      title: String(payload?.title || 'حفظ ملف PDF على الجهاز'),
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };

    let pdfWin = null;
    try {
      pdfWin = new BrowserWindow({
        show: false,
        width: 900,
        height: 1200,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      await pdfWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      const pdfBuffer = await pdfWin.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
      });
      fs.writeFileSync(res.filePath, pdfBuffer);
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err?.message || 'تعذر توليد ملف PDF' };
    } finally {
      if (pdfWin && !pdfWin.isDestroyed()) {
        pdfWin.destroy();
      }
    }
  });

  ipcMain.handle('mizan:save-text-file', async (_event, payload) => {
    const content = String(payload?.content ?? '');
    const defaultName = String(payload?.defaultFilename || `export-${new Date().toISOString().slice(0, 10)}.csv`);
    const extensions = Array.isArray(payload?.extensions) && payload.extensions.length > 0
      ? payload.extensions
      : ['csv'];
    const filterName = String(payload?.filterName || 'Excel CSV File');
    const res = await dialog.showSaveDialog(getMainWindow() || undefined, {
      title: String(payload?.title || 'حفظ الملف على الجهاز'),
      defaultPath: path.join(app.getPath('documents'), defaultName),
      filters: [{ name: filterName, extensions }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    const finalText = payload?.withUtf8Bom ? `\uFEFF${content}` : content;
    fs.writeFileSync(res.filePath, finalText, 'utf-8');
    return { ok: true, filePath: res.filePath };
  });

  ipcMain.handle('mizan:save-binary-file', async (_event, payload) => {
    const base64 = String(payload?.base64 || '');
    if (!base64) return { ok: false, error: 'محتوى الملف فارغ' };
    const defaultName = String(payload?.defaultFilename || `export-${new Date().toISOString().slice(0, 10)}.xlsx`);
    const extensions =
      Array.isArray(payload?.extensions) && payload.extensions.length > 0
        ? payload.extensions
        : ['xlsx'];
    const filterName = String(payload?.filterName || 'Excel Workbook (.xlsx)');
    let baseDir = app.getPath('desktop');
    if (payload?.preferScaleDrive && fs.existsSync('E:\\الميزان')) {
      baseDir = 'E:\\الميزان';
    }
    const res = await dialog.showSaveDialog(getMainWindow() || undefined, {
      title: String(payload?.title || 'حفظ الملف على الجهاز'),
      defaultPath: path.join(baseDir, defaultName),
      filters: [{ name: filterName, extensions }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(res.filePath, Buffer.from(base64, 'base64'));
    return { ok: true, filePath: res.filePath };
  });

  if (session?.defaultSession && !session.defaultSession.__hafsaDownloadHooked) {
    session.defaultSession.__hafsaDownloadHooked = true;
    session.defaultSession.on('will-download', (_event, item) => {
      try {
        const fname = item.getFilename() || 'export.xlsx';
        let baseDir = app.getPath('desktop');
        if (fname.includes('الميزان') && fs.existsSync('E:\\الميزان')) {
          baseDir = 'E:\\الميزان';
        }
        item.setSaveDialogOptions({
          title: 'حفظ الملف على الجهاز',
          defaultPath: path.join(baseDir, fname),
        });
      } catch {}
    });
  }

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
  ipcMain.handle('mizan:offline-list-ops', async () => getOfflinePosStore().listOps());
  ipcMain.handle('mizan:offline-enqueue-op', async (_event, opRecord) =>
    getOfflinePosStore().enqueueOp(opRecord)
  );
  ipcMain.handle('mizan:offline-remove-ops', async (_event, keysOrIds) =>
    getOfflinePosStore().removeOps(keysOrIds)
  );
  ipcMain.handle('mizan:offline-clear-ops', async () => getOfflinePosStore().clearOps());
  ipcMain.handle('mizan:offline-save-auth', async (_event, entry) =>
    getOfflinePosStore().saveOfflineAuthEntry(entry)
  );
  ipcMain.handle('mizan:offline-list-auth', async () =>
    getOfflinePosStore().listOfflineAuthEntries()
  );

  // Local-First Desktop Hub <-> Cloud Sync Engine IPC Handlers (`v2.0.0`)
  ipcMain.handle('mizan:sync-status', async () => {
    const engine = getDesktopSyncEngine?.();
    if (!engine) return { ok: false, error: 'Sync engine unavailable' };
    const state = await engine.refreshLocalStatus();
    return { ok: true, state };
  });
  ipcMain.handle('mizan:sync-now', async (_event, forcePush) => {
    const engine = getDesktopSyncEngine?.();
    if (!engine) return { ok: false, error: 'Sync engine unavailable' };
    return engine.runSyncCycle({ forcePush: Boolean(forcePush), reason: 'manual' });
  });
  ipcMain.handle('mizan:sync-bootstrap', async (_event, payload) => {
    const engine = getDesktopSyncEngine?.();
    if (!engine) return { ok: false, error: 'Sync engine unavailable' };
    return engine.runCloudBootstrap(payload || {});
  });
  ipcMain.handle('mizan:sync-offline-start', async () => {
    const engine = getDesktopSyncEngine?.();
    if (!engine) return { ok: false };
    return engine.markOfflineStarted();
  });
  ipcMain.handle('mizan:sync-clear-quarantine', async (_event, id) => {
    const engine = getDesktopSyncEngine?.();
    if (!engine) return { ok: false };
    return engine.clearQuarantine(id || '*');
  });
  ipcMain.handle('mizan:sync-nudge', async () => {
    getDesktopSyncEngine?.().nudgeLocalMutation(2500);
    return { ok: true };
  });
  ipcMain.handle('mizan:offline-last-auth', async () =>
    getOfflinePosStore().getLastOfflineAuthEntry()
  );
  ipcMain.handle('mizan:offline-save-snapshot', async (_event, snapshot) =>
    getOfflinePosStore().saveSnapshot(snapshot)
  );
  ipcMain.handle('mizan:offline-load-snapshot', async () => getOfflinePosStore().loadSnapshot());
}

module.exports = { registerDesktopIpcHandlers };
