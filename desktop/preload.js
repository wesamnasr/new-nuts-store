const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mizanDesktop', {
  isDesktop: true,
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
  getBackupStatus: () => ipcRenderer.invoke('mizan:get-backup-status'),
  runBackupNow: () => ipcRenderer.invoke('mizan:run-backup-now'),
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
  // Integrated RTL Top-Right Desktop Menu Controls
  navigate: (routePath) => ipcRenderer.invoke('mizan:navigate', routePath),
  reloadWindow: () => ipcRenderer.invoke('mizan:reload-window'),
  toggleFullScreen: () => ipcRenderer.invoke('mizan:toggle-fullscreen'),
  quitApp: () => ipcRenderer.invoke('mizan:quit-app'),
  switchConnectionMode: (mode) => ipcRenderer.invoke('mizan:switch-mode', mode),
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
    saveSnapshot: (snapshot) => ipcRenderer.invoke('mizan:offline-save-snapshot', snapshot),
    loadSnapshot: () => ipcRenderer.invoke('mizan:offline-load-snapshot'),
  },
});
