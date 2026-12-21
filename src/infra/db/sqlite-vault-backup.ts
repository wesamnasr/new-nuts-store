/**
 * Full Local SQLite Vault Snapshot Engine (`src/infra/db/sqlite-vault-backup.ts`)
 *
 * Uses SQLite `VACUUM INTO` on the active WAL database to write crash-safe, complete
 * `.sqlite` vault backups (including staff accounts, scrypt password hashes, manager PIN,
 * products, invoices, shifts, supply invoices, and GL entries) on boot, shift close, and shutdown.
 */

import fs from 'fs';
import path from 'path';
import {
  getActiveLocalSqliteConnection,
  isLocalSqliteModeEnabled,
  resolveLocalSqlitePath,
} from './sqlite-local';

export type VaultBackupReason = 'boot' | 'shift_close' | 'shutdown' | 'manual' | 'auto';

const VAULT_FILE_PREFIX = 'hafsa-vault-';
const LATEST_VAULT_FILENAME = 'hafsa-vault-LATEST.sqlite';
const MAX_VAULT_RETENTION_FILES = 30;

export function resolveLocalVaultBackupDir(explicitDir?: string): string {
  if (explicitDir && explicitDir.trim()) return explicitDir.trim();
  if (process.env.HAFSA_BACKUP_DIR?.trim()) return process.env.HAFSA_BACKUP_DIR.trim();
  if (process.platform === 'win32') {
    try {
      if (fs.existsSync('D:\\')) {
        return path.join('D:\\', 'HafsaRoasteryBackups');
      }
    } catch {}
  }
  return path.join(process.cwd(), 'HafsaRoasteryBackups');
}

function listTimestampedVaultFiles(backupDir: string): Array<{
  name: string;
  fullPath: string;
  mtimeMs: number;
  sizeBytes: number;
}> {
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
        return { name, fullPath, mtimeMs: stat.mtimeMs, sizeBytes: stat.size };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

function pruneOldVaultFiles(backupDir: string, maxKeep = MAX_VAULT_RETENTION_FILES): number {
  const files = listTimestampedVaultFiles(backupDir);
  if (files.length <= maxKeep) return files.length;
  let pruned = 0;
  for (const extra of files.slice(maxKeep)) {
    try {
      fs.unlinkSync(extra.fullPath);
      pruned++;
    } catch {}
  }
  return files.length - pruned;
}

export function createLocalSqliteVaultBackup(
  reason: VaultBackupReason = 'auto',
  explicitBackupDir?: string
): {
  ok: boolean;
  skippedRecent?: boolean;
  vaultPath?: string;
  latestPath?: string;
  vaultTotalFiles?: number;
  error?: string;
} {
  if (!isLocalSqliteModeEnabled()) {
    return { ok: false, error: 'Local SQLite mode is not active' };
  }

  const backupDir = resolveLocalVaultBackupDir(explicitBackupDir);
  try {
    fs.mkdirSync(backupDir, { recursive: true });
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed creating backup directory',
    };
  }

  // Avoid duplicate boot snapshots if restarted within 2 minutes
  if (reason === 'boot') {
    const existing = listTimestampedVaultFiles(backupDir);
    if (existing[0] && Date.now() - existing[0].mtimeMs < 2 * 60 * 1000) {
      return {
        ok: true,
        skippedRecent: true,
        vaultPath: existing[0].fullPath,
        latestPath: path.join(backupDir, LATEST_VAULT_FILENAME),
        vaultTotalFiles: existing.length,
      };
    }
  }

  const now = new Date();
  const stamp = `${now.toISOString().slice(0, 10)}_${now
    .toISOString()
    .slice(11, 19)
    .replace(/:/g, '-')}`;
  const safeReason = reason.replace(/[^a-z_]/gi, '') || 'auto';
  const targetVaultPath = path.join(backupDir, `${VAULT_FILE_PREFIX}${stamp}_${safeReason}.sqlite`);
  const tmpVaultPath = `${targetVaultPath}.${process.pid}.tmp`;
  const latestVaultPath = path.join(backupDir, LATEST_VAULT_FILENAME);
  const latestTmpPath = `${latestVaultPath}.${process.pid}.tmp`;

  try {
    const conn = getActiveLocalSqliteConnection();
    if (conn) {
      if (fs.existsSync(tmpVaultPath)) fs.unlinkSync(tmpVaultPath);
      const escaped = tmpVaultPath.replace(/'/g, "''");
      conn.exec(`VACUUM INTO '${escaped}'`);
      fs.renameSync(tmpVaultPath, targetVaultPath);
      fs.copyFileSync(targetVaultPath, latestTmpPath);
      fs.renameSync(latestTmpPath, latestVaultPath);
    } else {
      const snapJson = `${resolveLocalSqlitePath()}.snapshot.json`;
      if (!fs.existsSync(snapJson)) {
        return { ok: false, error: 'Local snapshot file not found' };
      }
      fs.copyFileSync(snapJson, `${targetVaultPath}.json`);
    }

    const remaining = pruneOldVaultFiles(backupDir, MAX_VAULT_RETENTION_FILES);
    return {
      ok: true,
      vaultPath: targetVaultPath,
      latestPath: latestVaultPath,
      vaultTotalFiles: remaining,
    };
  } catch (err: unknown) {
    try {
      if (fs.existsSync(tmpVaultPath)) fs.unlinkSync(tmpVaultPath);
      if (fs.existsSync(latestTmpPath)) fs.unlinkSync(latestTmpPath);
    } catch {}
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'SQLite VACUUM INTO failed',
    };
  }
}
