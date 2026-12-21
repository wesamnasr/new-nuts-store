const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const MAX_RETENTION_FILES = 30;
const BACKUP_FILE_PREFIX = 'hafsa-backup-';
const VAULT_FILE_PREFIX = 'hafsa-vault-';
const LATEST_VAULT_FILENAME = 'hafsa-vault-LATEST.sqlite';

// Resolves default Windows backup folder (prefers D:\HafsaRoasteryBackups to keep backups off C:)
function getDefaultBackupDir(documentsDir) {
  if (process.platform === 'win32') {
    try {
      if (fs.existsSync('D:\\')) return path.join('D:\\', 'HafsaRoasteryBackups');
    } catch {}
  }
  return path.join(documentsDir || process.cwd(), 'HafsaRoasteryBackups');
}

function listBackupFiles(backupDir) {
  try {
    if (!fs.existsSync(backupDir)) return [];
    return fs
      .readdirSync(backupDir)
      .filter((name) => name.startsWith(BACKUP_FILE_PREFIX) && name.endsWith('.json'))
      .map((name) => {
        const fullPath = path.join(backupDir, name);
        const stat = fs.statSync(fullPath);
        return {
          name,
          fullPath,
          mtimeMs: stat.mtimeMs,
          sizeBytes: stat.size,
        };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

/**
 * Rolling retention: keeps the newest `maxKeep` (default 30) backup snapshots and deletes older files.
 */
function pruneOldBackups(backupDir, maxKeep = MAX_RETENTION_FILES) {
  const files = listBackupFiles(backupDir);
  let prunedCount = 0;
  if (files.length <= maxKeep) {
    return { totalFiles: files.length, prunedCount: 0 };
  }
  const toDelete = files.slice(maxKeep);
  for (const f of toDelete) {
    try {
      fs.unlinkSync(f.fullPath);
      prunedCount += 1;
    } catch {}
  }
  return { totalFiles: files.length - prunedCount, prunedCount };
}

function listVaultFiles(backupDir) {
  try {
    if (!fs.existsSync(backupDir)) return [];
    return fs
      .readdirSync(backupDir)
      .filter(
        (name) =>
          name.startsWith(VAULT_FILE_PREFIX) &&
          name.endsWith('.sqlite') &&
          name !== LATEST_VAULT_FILENAME
      )
      .map((name) => {
        const fullPath = path.join(backupDir, name);
        const stat = fs.statSync(fullPath);
        return {
          name,
          fullPath,
          mtimeMs: stat.mtimeMs,
          sizeBytes: stat.size,
        };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

function pruneOldVaultBackups(backupDir, maxKeep = MAX_RETENTION_FILES) {
  const files = listVaultFiles(backupDir);
  if (files.length <= maxKeep) return { totalFiles: files.length, prunedCount: 0 };
  let prunedCount = 0;
  for (const f of files.slice(maxKeep)) {
    try {
      fs.unlinkSync(f.fullPath);
      prunedCount += 1;
    } catch {}
  }
  return { totalFiles: files.length - prunedCount, prunedCount };
}

function runDirectSqliteVaultBackupSync({
  backupDir,
  localDbPath,
  reason = 'shutdown',
  maxKeep = MAX_RETENTION_FILES,
}) {
  if (!localDbPath || !fs.existsSync(localDbPath)) {
    return { ok: false, error: 'ملف قاعدة البيانات المحلي غير موجود' };
  }
  try {
    fs.mkdirSync(backupDir, { recursive: true });
    if (reason === 'boot') {
      const existing = listVaultFiles(backupDir);
      if (existing[0] && Date.now() - existing[0].mtimeMs < 2 * 60 * 1000) {
        return {
          ok: true,
          skippedRecent: true,
          vaultPath: existing[0].fullPath,
          vaultTotalFiles: existing.length,
        };
      }
    }
    const now = new Date();
    const stamp = `${now.toISOString().slice(0, 10)}_${now
      .toISOString()
      .slice(11, 19)
      .replace(/:/g, '-')}`;
    const safeReason = String(reason || 'auto').replace(/[^a-z_]/gi, '') || 'auto';
    const targetVault = path.join(backupDir, `${VAULT_FILE_PREFIX}${stamp}_${safeReason}.sqlite`);
    const tmpVault = `${targetVault}.${process.pid}.tmp`;
    const latestVault = path.join(backupDir, LATEST_VAULT_FILENAME);
    const latestTmp = `${latestVault}.${process.pid}.tmp`;

    if (String(localDbPath).toLowerCase().endsWith('.sqlite')) {
      const sqlite =
        typeof process.getBuiltinModule === 'function'
          ? process.getBuiltinModule('node:sqlite')
          : require('node:sqlite');
      const db = new sqlite.DatabaseSync(localDbPath);
      try {
        if (fs.existsSync(tmpVault)) fs.unlinkSync(tmpVault);
        const esc = tmpVault.replace(/'/g, "''");
        db.exec(`VACUUM INTO '${esc}'`);
      } finally {
        try {
          db.close();
        } catch {}
      }
      fs.renameSync(tmpVault, targetVault);
      fs.copyFileSync(targetVault, latestTmp);
      fs.renameSync(latestTmp, latestVault);
    } else {
      fs.copyFileSync(localDbPath, `${targetVault}.json`);
    }

    const retention = pruneOldVaultBackups(backupDir, maxKeep);
    return {
      ok: true,
      vaultPath: targetVault,
      latestPath: latestVault,
      vaultTotalFiles: retention.totalFiles,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'فشل حفظ نسخة قاعدة البيانات الكاملة' };
  }
}

function getBackupStatus(backupDir) {
  const jsonFiles = listBackupFiles(backupDir);
  const vaultFiles = listVaultFiles(backupDir);
  const combined = [...vaultFiles, ...jsonFiles].sort((a, b) => b.mtimeMs - a.mtimeMs);
  const latest = combined[0] || null;
  const effectiveCount = Math.max(vaultFiles.length, jsonFiles.length);
  return {
    backupDir,
    totalFiles: effectiveCount,
    vaultTotalFiles: vaultFiles.length,
    jsonTotalFiles: jsonFiles.length,
    maxFiles: MAX_RETENTION_FILES,
    latestFile: latest ? latest.name : null,
    latestDate: latest ? new Date(latest.mtimeMs).toISOString() : null,
    latestSizeKb: latest ? Math.max(1, Math.round(latest.sizeBytes / 1024)) : 0,
  };
}

function fetchCloudBackupJson(baseUrl, backupSecret, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
    const cleanSecret = String(backupSecret || '').trim();
    if (!cleanBase) {
      return resolve({ ok: false, error: 'رابط السيرفر السحابي غير مضبوط' });
    }
    if (cleanSecret.length < 24) {
      return resolve({
        ok: false,
        error: 'لم يتم ضبط رمز النسخ الاحتياطي التلقائي — قم بتوليده من لوحة المدير (الإعدادات ← النسخ الاحتياطي) ولصقه هنا',
      });
    }

    const targetUrl = `${cleanBase}/api/admin/backup`;
    const client = targetUrl.startsWith('https://') ? https : http;
    let settled = false;
    const done = (resObj) => {
      if (settled) return;
      settled = true;
      resolve(resObj);
    };

    try {
      const req = client.get(
        targetUrl,
        {
          headers: {
            'x-desktop-backup-secret': cleanSecret,
            Accept: 'application/json',
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const bodyStr = Buffer.concat(chunks).toString('utf-8');
            if (res.statusCode !== 200) {
              let errMsg = `رفض السيرفر طلب النسخ الاحتياطي (كود ${res.statusCode})`;
              try {
                const parsed = JSON.parse(bodyStr);
                if (parsed?.error) errMsg = parsed.error;
              } catch {}
              return done({ ok: false, error: errMsg });
            }
            try {
              const parsed = JSON.parse(bodyStr);
              const payloadData = parsed?.data || parsed;
              if (!payloadData || !Array.isArray(payloadData.products)) {
                return done({ ok: false, error: 'استجابة النسخة الاحتياطية غير مكتملة' });
              }
              return done({ ok: true, jsonText: bodyStr });
            } catch {
              return done({ ok: false, error: 'تعذر قراءة ملف النسخة الاحتياطية (JSON غير صالح)' });
            }
          });
        }
      );
      req.on('error', (err) => {
        done({ ok: false, error: `تعذر الاتصال بالسيرفر للنسخ الاحتياطي: ${err.message}` });
      });
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        done({ ok: false, error: 'انتهت مهلة سحب النسخة الاحتياطية من السيرفر' });
      });
    } catch (err) {
      done({ ok: false, error: err?.message || 'خطأ غير متوقع أثناء سحب النسخة الاحتياطية' });
    }
  });
}

function readRawLocalDbPayload(localDbPath) {
  if (String(localDbPath).toLowerCase().endsWith('.sqlite')) {
    const sqlite =
      typeof process.getBuiltinModule === 'function'
        ? process.getBuiltinModule('node:sqlite')
        : require('node:sqlite');
    const db = new sqlite.DatabaseSync(localDbPath, { readOnly: true });
    try {
      const row = db.prepare('SELECT payload_json FROM kv_snapshot LIMIT 1').get();
      if (!row || !row.payload_json) throw new Error('قاعدة البيانات المحلية فارغة');
      return JSON.parse(String(row.payload_json));
    } finally {
      try { db.close(); } catch {}
    }
  }
  return JSON.parse(fs.readFileSync(localDbPath, 'utf-8'));
}

function buildRedactedLocalSnapshot(localDbPath) {
  if (!localDbPath || !fs.existsSync(localDbPath)) {
    return { ok: false, error: 'ملف قاعدة البيانات المحلي غير موجود' };
  }
  try {
    const raw = readRawLocalDbPayload(localDbPath);
    const safeSettings = { ...(raw.settings || {}) };
    delete safeSettings.adminPassword;
    delete safeSettings.supplierPassword;
    delete safeSettings.cashierPassword;
    delete safeSettings.accountantPassword;
    delete safeSettings.riderPassword;
    delete safeSettings.customerPassword;
    delete safeSettings.managerPin;
    delete safeSettings.telegramBotToken;
    delete safeSettings.desktopBackupSecret;
    delete safeSettings.metaCapiAccessToken;

    const redacted = {
      ...raw,
      settings: safeSettings,
      staffAccounts: Array.isArray(raw.staffAccounts)
        ? raw.staffAccounts.map(({ passwordHash: _ph, ...rest }) => rest)
        : [],
      vipMembers: Array.isArray(raw.vipMembers)
        ? raw.vipMembers.map(({ pinHash: _p, ...rest }) => rest)
        : [],
    };
    const wrapped = {
      backupVersion: 3,
      storageEngine: 'local_emergency_json',
      redactedSecrets: true,
      exportedAt: new Date().toISOString(),
      data: redacted,
    };
    return { ok: true, jsonText: JSON.stringify(wrapped, null, 2) };
  } catch (err) {
    return { ok: false, error: err?.message || 'تعذر قراءة ملف البيانات المحلي' };
  }
}

function fetchLocalHubFullAndRedactedBackup(
  localBaseUrl,
  localIpcSecret,
  backupDir,
  reason = 'auto',
  timeoutMs = 15000
) {
  return new Promise((resolve) => {
    const cleanBase = String(localBaseUrl || '').trim().replace(/\/+$/, '');
    if (!cleanBase || !localIpcSecret) {
      return resolve({ ok: false, error: 'الخادم المحلي غير متاح للنسخ الاحتياطي' });
    }
    const qs = new URLSearchParams({
      action: 'full_vault_backup',
      reason: String(reason || 'auto'),
      ...(backupDir ? { dir: String(backupDir) } : {}),
    });
    const targetUrl = `${cleanBase}/api/desktop-sync/local?${qs.toString()}`;
    const client = targetUrl.startsWith('https://') ? https : http;
    let settled = false;
    const done = (resObj) => {
      if (settled) return;
      settled = true;
      resolve(resObj);
    };
    try {
      const req = client.get(
        targetUrl,
        { headers: { 'x-local-ipc-secret': localIpcSecret, Accept: 'application/json' } },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const bodyStr = Buffer.concat(chunks).toString('utf-8');
            if (res.statusCode !== 200) {
              return done({ ok: false, error: `تعذر سحب النسخة المحلية (كود ${res.statusCode})` });
            }
            try {
              const parsed = JSON.parse(bodyStr);
              const redactedObj = parsed?.redactedBackup || parsed;
              return done({
                ok: true,
                vault: parsed?.vault || null,
                jsonText: JSON.stringify(redactedObj, null, 2),
              });
            } catch {
              return done({ ok: true, vault: null, jsonText: bodyStr });
            }
          });
        }
      );
      req.on('error', (err) => done({ ok: false, error: err?.message || 'Local backup error' }));
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        done({ ok: false, error: 'انتهت مهلة النسخ الاحتياطي المحلي' });
      });
    } catch (err) {
      done({ ok: false, error: err?.message || 'Local backup failed' });
    }
  });
}

/**
 * Writes an atomic daily backup snapshot to `backupDir` and enforces 30-day rolling retention.
 * NEVER sends any backup file to Telegram — strictly local PC storage only.
 */
async function runLocalBackupNow({
  backupDir,
  backupSecret,
  activeBaseUrl,
  activeConnectionKind,
  localDbPath,
  localIpcSecret,
  force = false,
  reason = 'auto',
  maxKeep = MAX_RETENTION_FILES,
}) {
  try {
    fs.mkdirSync(backupDir, { recursive: true });
  } catch (err) {
    return {
      ok: false,
      error: `تعذر إنشاء مجلد النسخ الاحتياطي (${backupDir}): ${err.message}`,
    };
  }

  const todaySlug = new Date().toISOString().slice(0, 10);
  const dailyFilePath = path.join(backupDir, `${BACKUP_FILE_PREFIX}${todaySlug}.json`);
  const alwaysCreateVault =
    reason === 'boot' || reason === 'shift_close' || reason === 'shutdown' || reason === 'manual';

  if (!force && !alwaysCreateVault && fs.existsSync(dailyFilePath)) {
    const status = getBackupStatus(backupDir);
    return {
      ok: true,
      skippedAlreadyDoneToday: true,
      filePath: dailyFilePath,
      ...status,
    };
  }

  let fetchRes;
  if (activeConnectionKind === 'local_hub' && localIpcSecret) {
    fetchRes = await fetchLocalHubFullAndRedactedBackup(
      activeBaseUrl,
      localIpcSecret,
      backupDir,
      reason
    );
  } else if (activeConnectionKind === 'remote') {
    fetchRes = await fetchCloudBackupJson(activeBaseUrl, backupSecret);
  } else {
    runDirectSqliteVaultBackupSync({ backupDir, localDbPath, reason, maxKeep });
    fetchRes = buildRedactedLocalSnapshot(localDbPath);
  }

  // Fallback direct SQLite vault backup if local HTTP server did not write vault yet
  if (activeConnectionKind === 'local_hub' && (!fetchRes.ok || !fetchRes.vault?.ok)) {
    const directVault = runDirectSqliteVaultBackupSync({ backupDir, localDbPath, reason, maxKeep });
    if (!fetchRes.ok) {
      fetchRes = buildRedactedLocalSnapshot(localDbPath);
      fetchRes.vault = directVault;
    }
  }

  if (!fetchRes.ok || !fetchRes.jsonText) {
    return { ok: false, error: fetchRes.error || 'فشل إنشاء النسخة الاحتياطية' };
  }

  const shouldWriteJson = force || !fs.existsSync(dailyFilePath) || reason === 'shift_close';
  let targetFile = fetchRes.vault?.vaultPath || dailyFilePath;
  if (shouldWriteJson) {
    const jsonTarget =
      force && reason === 'manual' && fs.existsSync(dailyFilePath)
        ? path.join(
            backupDir,
            `${BACKUP_FILE_PREFIX}${todaySlug}_${new Date()
              .toISOString()
              .slice(11, 19)
              .replace(/:/g, '-')}.json`
          )
        : dailyFilePath;
    const tmpFile = `${jsonTarget}.tmp`;
    try {
      fs.writeFileSync(tmpFile, fetchRes.jsonText, 'utf-8');
      fs.renameSync(tmpFile, jsonTarget);
      if (!fetchRes.vault?.vaultPath) targetFile = jsonTarget;
    } catch (err) {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {}
      if (!fetchRes.vault?.ok) {
        return { ok: false, error: `تعذر حفظ ملف النسخة الاحتياطية على الهارد: ${err.message}` };
      }
    }
  }

  const retention = pruneOldBackups(backupDir, maxKeep);
  pruneOldVaultBackups(backupDir, maxKeep);
  const status = getBackupStatus(backupDir);
  return {
    ok: true,
    filePath: targetFile,
    vaultPath: fetchRes.vault?.vaultPath || null,
    savedAt: new Date().toISOString(),
    prunedCount: retention.prunedCount,
    ...status,
  };
}

module.exports = {
  MAX_RETENTION_FILES,
  getDefaultBackupDir,
  listBackupFiles,
  listVaultFiles,
  pruneOldBackups,
  getBackupStatus,
  fetchCloudBackupJson,
  runDirectSqliteVaultBackupSync,
  runLocalBackupNow,
};
