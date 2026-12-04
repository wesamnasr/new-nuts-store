/**
 * Desktop Persistent Config, Seed-Safe Data Bootstrap & Network Probe (`desktop/runtime-config.js`)
 * Extracted from `desktop/main.js` to keep all desktop modules clean and <= 500 lines.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { getDefaultBackupDir } = require('./backup-manager');

const DEFAULT_CLOUD_URL = 'https://hafsahnuts.com';

function createDesktopRuntimeHelpers({ app, bundledSeedDbPath }) {
  const persistentDataDir = path.join(app.getPath('userData'), 'data');
  const persistentDbPath = path.join(persistentDataDir, 'store-db.json');
  const configPath = path.join(app.getPath('userData'), 'desktop-config.json');

  function readConfig() {
    const defaults = {
      mode: 'remote',
      remoteUrl: DEFAULT_CLOUD_URL,
      startRoute: '/admin?tab=overview',
      printerName: '',
      printEngine: 'auto',
      drawerProfile: 'strong_100ms',
      localDbOnly: false,
      openAtLogin: false,
      autoBackupEnabled: true,
      backupDir: '',
      backupSecret: '',
      lastAutoBackupAt: '',
      lastAutoBackupStatus: '',
      updateManifestUrl: '',
      autoCheckUpdates: true,
      lastAppVersion: '',
    };
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
        const merged = { ...defaults, ...parsed };
        // Cloud-First Governance (`AGENTS.md` §1): auto-migrate legacy isolated 'local' mode
        // back to 'remote' so Cloud PostgreSQL is always the single operational source of truth.
        if (merged.mode === 'local') {
          merged.mode = 'remote';
          merged.migratedFromLocalModeAt = merged.migratedFromLocalModeAt || new Date().toISOString();
          saveConfig(merged);
        }
        return merged;
      }
    } catch {}
    return defaults;
  }

  function saveConfig(next) {
    try {
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, JSON.stringify(next, null, 2), 'utf-8');
    } catch {}
  }

  function resolveBackupDir(cfg) {
    if (cfg && typeof cfg.backupDir === 'string' && cfg.backupDir.trim()) {
      return cfg.backupDir.trim();
    }
    return getDefaultBackupDir(app.getPath('documents'));
  }

  function ensurePersistentLocalDb() {
    try {
      fs.mkdirSync(persistentDataDir, { recursive: true });
      if (fs.existsSync(persistentDbPath)) {
        const cfg = readConfig();
        const currentVer = app.getVersion();
        if (cfg.lastAppVersion && cfg.lastAppVersion !== currentVer) {
          try {
            const preUpgradePath = path.join(
              persistentDataDir,
              `store-db.pre-upgrade-v${cfg.lastAppVersion}-${Date.now()}.json`
            );
            fs.copyFileSync(persistentDbPath, preUpgradePath);
            const oldCopies = fs
              .readdirSync(persistentDataDir)
              .filter((f) => f.startsWith('store-db.pre-upgrade-') && f.endsWith('.json'))
              .sort()
              .reverse();
            for (const extra of oldCopies.slice(5)) {
              try {
                fs.unlinkSync(path.join(persistentDataDir, extra));
              } catch {}
            }
          } catch {}
        }
        if (cfg.lastAppVersion !== currentVer) {
          saveConfig({ ...cfg, lastAppVersion: currentVer });
        }
        return persistentDbPath;
      }

      if (fs.existsSync(bundledSeedDbPath)) {
        fs.copyFileSync(bundledSeedDbPath, persistentDbPath);
      }
      const cfg = readConfig();
      saveConfig({ ...cfg, lastAppVersion: app.getVersion() });
    } catch (err) {
      console.error('ensurePersistentLocalDb failed:', err);
    }
    return persistentDbPath;
  }

  function applyAutoLaunch(enabled) {
    try {
      if (process.platform === 'win32' || process.platform === 'darwin') {
        app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
      }
    } catch {}
  }

  return {
    PERSISTENT_DATA_DIR: persistentDataDir,
    PERSISTENT_DB_PATH: persistentDbPath,
    readConfig,
    saveConfig,
    resolveBackupDir,
    ensurePersistentLocalDb,
    applyAutoLaunch,
  };
}

function checkUrlReachable(targetUrl, timeoutMs = 4500, method = 'GET') {
  return new Promise((resolve) => {
    try {
      const client = targetUrl.startsWith('https://') ? https : http;
      const req = client.request(targetUrl, { method }, (res) => {
        res.resume();
        resolve(res.statusCode >= 200 && res.statusCode < 500);
      });
      req.on('error', () => resolve(false));
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        resolve(false);
      });
      req.end();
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

module.exports = {
  DEFAULT_CLOUD_URL,
  createDesktopRuntimeHelpers,
  checkUrlReachable,
  waitForServer,
};
