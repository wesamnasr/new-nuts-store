const { contextBridge, ipcRenderer } = require('electron');

const launchArg = (process.argv || []).find((a) => String(a).startsWith('--hafsa-launch-id='));
const launchSessionId = launchArg ? String(launchArg).slice('--hafsa-launch-id='.length) : '';

contextBridge.exposeInMainWorld('mizanDesktop', {
  isDesktop: true,
  launchSessionId,
  printSilent: (payload) => ipcRenderer.invoke('mizan:print-silent', payload),
  openCashDrawer: (printerName, profileId) =>
    ipcRenderer.invoke('mizan:open-drawer', printerName, profileId),
  printTestReceipt: (printerName) => ipcRenderer.invoke('mizan:print-test-receipt', printerName),
  getPrinters: () => ipcRenderer.invoke('mizan:get-printers'),
  setPrinter: (printerName) => ipcRenderer.invoke('mizan:set-printer', printerName),
  getConfig: () => ipcRenderer.invoke('mizan:get-config'),
  updateConfig: (partial) => ipcRenderer.invoke('mizan:update-config', partial),
  openHardwareWizard: () => ipcRenderer.invoke('mizan:open-hardware-wizard'),
  saveLocalBackup: (jsonContent) => ipcRenderer.invoke('mizan:save-local-backup', jsonContent),
  saveHtmlAsPdf: (payload) => ipcRenderer.invoke('mizan:save-html-pdf', payload),
  saveTextFile: (payload) => ipcRenderer.invoke('mizan:save-text-file', payload),
  saveBinaryFile: (payload) => ipcRenderer.invoke('mizan:save-binary-file', payload),
  getBackupStatus: () => ipcRenderer.invoke('mizan:get-backup-status'),
  runBackupNow: (reason) => ipcRenderer.invoke('mizan:run-backup-now', reason),
  chooseBackupDir: () => ipcRenderer.invoke('mizan:choose-backup-dir'),
  openBackupDir: () => ipcRenderer.invoke('mizan:open-backup-dir'),
  // Online Auto-Updater & Persistent Data Info
  getAppVersion: () => ipcRenderer.invoke('mizan:get-app-version'),
  checkForUpdates: () => ipcRenderer.invoke('mizan:check-updates'),
  installUpdate: (payload) => ipcRenderer.invoke('mizan:install-update', payload),
  onUpdateEvent: (callback) => {
    const handler = (_event, payload) => {
      if (typeof callback === 'function') callback(payload);
    };
    ipcRenderer.on('mizan:update-event', handler);
    return () => ipcRenderer.removeListener('mizan:update-event', handler);
  },
  onConnectionEvent: (callback) => {
    const handler = (_event, payload) => {
      if (typeof callback === 'function') callback(payload);
    };
    ipcRenderer.on('mizan:connection-changed', handler);
    return () => ipcRenderer.removeListener('mizan:connection-changed', handler);
  },
  // Integrated RTL Top-Right Desktop Menu Controls
  navigate: (routePath) => ipcRenderer.invoke('mizan:navigate', routePath),
  reloadWindow: () => ipcRenderer.invoke('mizan:reload-window'),
  toggleFullScreen: () => ipcRenderer.invoke('mizan:toggle-fullscreen'),
  quitApp: () => ipcRenderer.invoke('mizan:quit-app'),
  switchConnectionMode: (mode) => ipcRenderer.invoke('mizan:switch-mode', mode),
  reconnectCloud: () => ipcRenderer.invoke('mizan:reconnect-cloud'),
  // Crash-Safe Local Offline POS WAL / SQLite Store
  offlineQueue: {
    getInfo: () => ipcRenderer.invoke('mizan:offline-info'),
    list: () => ipcRenderer.invoke('mizan:offline-list'),
    enqueue: (invoice) => ipcRenderer.invoke('mizan:offline-enqueue', invoice),
    remove: (keysOrNumbers) => ipcRenderer.invoke('mizan:offline-remove', keysOrNumbers),
    clear: () => ipcRenderer.invoke('mizan:offline-clear'),
    listReturns: () => ipcRenderer.invoke('mizan:offline-list-returns'),
    enqueueReturn: (retRecord) => ipcRenderer.invoke('mizan:offline-enqueue-return', retRecord),
    removeReturns: (keysOrNumbers) => ipcRenderer.invoke('mizan:offline-remove-returns', keysOrNumbers),
    clearReturns: () => ipcRenderer.invoke('mizan:offline-clear-returns'),
    listOps: () => ipcRenderer.invoke('mizan:offline-list-ops'),
    enqueueOp: (opRecord) => ipcRenderer.invoke('mizan:offline-enqueue-op', opRecord),
    removeOps: (keysOrIds) => ipcRenderer.invoke('mizan:offline-remove-ops', keysOrIds),
    clearOps: () => ipcRenderer.invoke('mizan:offline-clear-ops'),
    saveOfflineAuth: (entry) => ipcRenderer.invoke('mizan:offline-save-auth', entry),
    listOfflineAuth: () => ipcRenderer.invoke('mizan:offline-list-auth'),
    getLastOfflineAuth: () => ipcRenderer.invoke('mizan:offline-last-auth'),
    saveSnapshot: (snapshot) => ipcRenderer.invoke('mizan:offline-save-snapshot', snapshot),
    loadSnapshot: () => ipcRenderer.invoke('mizan:offline-load-snapshot'),
  },
  // Local-First Desktop Hub <-> Cloud Background Sync Bridge (v2.0.0)
  sync: {
    getStatus: () => ipcRenderer.invoke('mizan:sync-status'),
    syncNow: (forcePush = false) => ipcRenderer.invoke('mizan:sync-now', forcePush),
    bootstrapFromCloud: (payload) => ipcRenderer.invoke('mizan:sync-bootstrap', payload),
    markOfflineStarted: () => ipcRenderer.invoke('mizan:sync-offline-start'),
    clearQuarantine: (id = '*') => ipcRenderer.invoke('mizan:sync-clear-quarantine', id),
    notifyLocalMutation: () => ipcRenderer.invoke('mizan:sync-nudge'),
    onSyncEvent: (callback) => {
      const handler = (_event, payload) => {
        if (typeof callback === 'function') callback(payload);
      };
      ipcRenderer.on('mizan:sync-event', handler);
      return () => ipcRenderer.removeListener('mizan:sync-event', handler);
    },
  },
});
