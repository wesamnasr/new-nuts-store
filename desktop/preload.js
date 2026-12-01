const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mizanDesktop', {
  isDesktop: true,
  printSilent: (payload) => ipcRenderer.invoke('mizan:print-silent', payload),
  openCashDrawer: (printerName) => ipcRenderer.invoke('mizan:open-drawer', printerName),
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
});
