/**
 * Desktop Persistent Config, Seed-Safe Data Bootstrap & Network Probe (`desktop/runtime-config.js`)
 * Local-First Desktop Hub Architecture (`v2.0.0`):
 * - Desktop ALWAYS runs its own local Next.js server backed by durable `hafsa-local.sqlite` (WAL).
 * - Legacy `mode: 'remote'` or `mode: 'local'` configs auto-migrate seamlessly to `mode: 'local_hub'`.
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
  const persistentSqlitePath = path.join(persistentDataDir, 'hafsa-local.sqlite');
  const configPath = path.join(app.getPath('userData'), 'desktop-config.json');

  function readConfig() {
    const defaults = {
      mode: 'local_hub',
      remoteUrl: DEFAULT_CLOUD_URL,
      startRoute: '/pos',
      printerName: '',
      printEngine: 'auto',
      drawerProfile: 'strong_100ms',
      localDbOnly: true,
      openAtLogin: true,
      minimizeToTray: true,
      autoBackupEnabled: true,
      backupDir: '',
      backupSecret: '',
      lastAutoBackupAt: '',
      lastAutoBackupStatus: '',
      updateManifestUrl: '',
      autoCheckUpdates: false,
      standaloneLocalOnly: true,
      lastAppVersion: '',
    };
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
        const merged = { ...defaults, ...parsed };
        // Local-First Desktop Hub (`AGENTS.md` §1 v2.0): auto-migrate legacy modes to 'local_hub'
        if (merged.mode !== 'local_hub') {
          merged.migratedFromLegacyMode = merged.mode;
          merged.mode = 'local_hub';
          merged.localDbOnly = true;
          merged.migratedToLocalHubAt = merged.migratedToLocalHubAt || new Date().toISOString();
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

  function backupPreUpgradeFile(srcPath, prefix, ext, currentVer, prevVer) {
    if (!fs.existsSync(srcPath) || !prevVer || prevVer === currentVer) return;
    try {
      const preUpgradePath = path.join(
        persistentDataDir,
        `${prefix}.pre-upgrade-v${prevVer}-${Date.now()}.${ext}`
      );
      fs.copyFileSync(srcPath, preUpgradePath);
      const oldCopies = fs
        .readdirSync(persistentDataDir)
        .filter((f) => f.startsWith(`${prefix}.pre-upgrade-`) && f.endsWith(`.${ext}`))
        .sort()
        .reverse();
      for (const extra of oldCopies.slice(5)) {
        try {
          fs.unlinkSync(path.join(persistentDataDir, extra));
        } catch {}
      }
    } catch {}
  }

  function ensurePersistentLocalDb() {
    try {
      fs.mkdirSync(persistentDataDir, { recursive: true });
      const cfg = readConfig();
      const currentVer = app.getVersion();

      backupPreUpgradeFile(persistentSqlitePath, 'hafsa-local', 'sqlite', currentVer, cfg.lastAppVersion);
      backupPreUpgradeFile(persistentDbPath, 'store-db', 'json', currentVer, cfg.lastAppVersion);

      if (!fs.existsSync(persistentDbPath) && !fs.existsSync(persistentSqlitePath) && fs.existsSync(bundledSeedDbPath)) {
        fs.copyFileSync(bundledSeedDbPath, persistentDbPath);
      }

      if (cfg.lastAppVersion !== currentVer) {
        saveConfig({ ...cfg, lastAppVersion: currentVer });
      }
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
    PERSISTENT_SQLITE_PATH: persistentSqlitePath,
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
    if (await checkUrlReachable(url, 800)) return true;
    await new Promise((r) => setTimeout(r, 120));
  }
  return false;
}

module.exports = {
  DEFAULT_CLOUD_URL,
  createDesktopRuntimeHelpers,
  checkUrlReachable,
  waitForServer,
};
