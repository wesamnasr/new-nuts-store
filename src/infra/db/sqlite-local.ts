/**
 * Durable Local-First SQLite WAL Storage Engine (`src/infra/db/sqlite-local.ts`)
 * Uses Node v22 / Electron `node:sqlite` WAL (`HAFSA_LOCAL_SQLITE=1`) with O(1) revision caching.
 */

import fs from 'fs';
import path from 'path';
import type { DatabaseSchema } from '@/core/domain/types';

export interface LocalSyncMeta {
  localRevision: number;
  lastPushedRevision: number;
  lastPullAt: string;
  lastPushAt: string;
  bootstrapCompletedAt: string;
  lastSyncError: string;
  lastCloudOnlineAt: string;
  totalOnlineOrdersPulled: number;
  totalPushesCompleted: number;
}

export interface LocalSyncQuarantineItem {
  id: string;
  channel: 'pull' | 'push' | 'bootstrap';
  summary: string;
  errorMessage: string;
  statusCode: number;
  payloadPreview: string;
  createdAt: string;
  attempts: number;
}

interface SqliteStatement {
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
  run: (...params: unknown[]) => { changes?: number };
}

interface SqliteDatabaseLike {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

const DEFAULT_SYNC_META: LocalSyncMeta = {
  localRevision: 0,
  lastPushedRevision: 0,
  lastPullAt: '',
  lastPushAt: '',
  bootstrapCompletedAt: '',
  lastSyncError: '',
  lastCloudOnlineAt: '',
  totalOnlineOrdersPulled: 0,
  totalPushesCompleted: 0,
};

const LOCAL_SQLITE_DDL = `
CREATE TABLE IF NOT EXISTS kv_snapshot (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_quarantine (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  summary TEXT NOT NULL,
  error_message TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 0,
  payload_preview TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 1
);
`;

declare global {
  // eslint-disable-next-line no-var
  var __hafsaLocalSqliteConn: SqliteDatabaseLike | undefined;
  // eslint-disable-next-line no-var
  var __hafsaLocalSqlitePath: string | undefined;
  // eslint-disable-next-line no-var
  var __hafsaLocalSqliteEngine: 'node_sqlite_wal' | 'atomic_wal_json' | undefined;
}

function loadNodeSqliteModule(): { DatabaseSync?: new (filePath: string) => SqliteDatabaseLike } | null {
  type SqliteModule = { DatabaseSync?: new (filePath: string) => SqliteDatabaseLike };
  // 1) Preferred: Node >= 22.3 `process.getBuiltinModule` works inside bundled Next.js server chunks
  try {
    const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown })
      .getBuiltinModule;
    if (typeof getBuiltin === 'function') {
      const mod = getBuiltin('node:sqlite') as SqliteModule | undefined;
      if (mod && typeof mod.DatabaseSync === 'function') return mod;
    }
  } catch {
    // fall through
  }
  // 2) Fallback: non-bundled CommonJS runtime (tests / scripts)
  try {
    const dynamicRequire = Function('return require')() as (mod: string) => unknown;
    const mod = dynamicRequire('node:sqlite') as SqliteModule;
    return mod && typeof mod.DatabaseSync === 'function' ? mod : null;
  } catch {
    return null;
  }
}

export function isLocalSqliteModeEnabled(): boolean {
  if (process.env.VERCEL === '1') return false;
  return process.env.HAFSA_LOCAL_SQLITE === '1';
}

export function resolveLocalSqlitePath(): string {
  const explicit = (process.env.HAFSA_SQLITE_PATH || '').trim();
  if (explicit) return explicit;
  const legacyJson = (process.env.HAFSA_DB_PATH || '').trim();
  if (legacyJson) {
    return path.join(path.dirname(legacyJson), 'hafsa-local.sqlite');
  }
  return path.join(process.cwd(), 'data', 'hafsa-local.sqlite');
}

function atomicWriteJsonFile(targetPath: string, data: unknown): void {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeSync(fd, JSON.stringify(data), undefined, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, targetPath);
}

function getOrOpenSqlite(dbPath: string): SqliteDatabaseLike | null {
  if (globalThis.__hafsaLocalSqliteConn && globalThis.__hafsaLocalSqlitePath === dbPath) {
    return globalThis.__hafsaLocalSqliteConn;
  }
  if (globalThis.__hafsaLocalSqliteConn) {
    try {
      globalThis.__hafsaLocalSqliteConn.close();
    } catch {}
    globalThis.__hafsaLocalSqliteConn = undefined;
  }

  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const mod = loadNodeSqliteModule();
  if (mod?.DatabaseSync) {
    try {
      const conn = new mod.DatabaseSync(dbPath);
      conn.exec(
        'PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000; PRAGMA cache_size = -16000; PRAGMA temp_store = MEMORY;'
      );
      conn.exec(LOCAL_SQLITE_DDL);
      globalThis.__hafsaLocalSqliteConn = conn;
      globalThis.__hafsaLocalSqlitePath = dbPath;
      globalThis.__hafsaLocalSqliteEngine = 'node_sqlite_wal';
      return conn;
    } catch (err) {
      console.warn('[Hafsa LocalSQLite] Failed opening node:sqlite, using atomic WAL JSON:', err);
    }
  }

  globalThis.__hafsaLocalSqlitePath = dbPath;
  globalThis.__hafsaLocalSqliteEngine = 'atomic_wal_json';
  return null;
}

export function closeLocalSqliteConnection(): void {
  if (globalThis.__hafsaLocalSqliteConn) {
    try {
      globalThis.__hafsaLocalSqliteConn.close();
    } catch {}
  }
  globalThis.__hafsaLocalSqliteConn = undefined;
  globalThis.__hafsaLocalSqlitePath = undefined;
}

export function getLocalSqliteEngineInfo(): {
  engine: 'node_sqlite_wal' | 'atomic_wal_json';
  sqlitePath: string;
} {
  const sqlitePath = resolveLocalSqlitePath();
  getOrOpenSqlite(sqlitePath);
  return {
    engine: globalThis.__hafsaLocalSqliteEngine || 'atomic_wal_json',
    sqlitePath,
  };
}

export function getActiveLocalSqliteConnection(): SqliteDatabaseLike | null {
  return getOrOpenSqlite(resolveLocalSqlitePath());
}

export function peekLocalSqliteRevision(): number | null {
  const sqlitePath = resolveLocalSqlitePath();
  const conn = getOrOpenSqlite(sqlitePath);
  if (conn) {
    const row = conn.prepare("SELECT revision FROM kv_snapshot WHERE id = 'main'").get();
    return row && row.revision !== undefined ? Number(row.revision) || 0 : null;
  }
  const metaPath = getFallbackMetaPath(sqlitePath);
  if (fs.existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as { localRevision?: number };
      return typeof parsed?.localRevision === 'number' ? parsed.localRevision : null;
    } catch {}
  }
  return null;
}

function getFallbackMetaPath(sqlitePath: string): string {
  return `${sqlitePath}.meta.json`;
}

function getFallbackSnapshotPath(sqlitePath: string): string {
  return `${sqlitePath}.snapshot.json`;
}

function getFallbackQuarantinePath(sqlitePath: string): string {
  return `${sqlitePath}.quarantine.json`;
}

export function readLocalSqliteSnapshot(
  normalizeFn: (db: DatabaseSchema) => DatabaseSchema,
  legacyJsonPath: string,
  createSeedFn: () => DatabaseSchema
): { db: DatabaseSchema; revision: number } {
  const sqlitePath = resolveLocalSqlitePath();
  const conn = getOrOpenSqlite(sqlitePath);

  if (conn) {
    const row = conn
      .prepare("SELECT revision, payload_json FROM kv_snapshot WHERE id = 'main'")
      .get();
    if (row && typeof row.payload_json === 'string' && row.payload_json.length > 2) {
      const parsed = normalizeFn(JSON.parse(row.payload_json) as DatabaseSchema);
      return { db: parsed, revision: Number(row.revision) || 0 };
    }

    // One-time safe migration from legacy store-db.json if it exists, otherwise seed
    let initial: DatabaseSchema;
    if (legacyJsonPath && fs.existsSync(legacyJsonPath)) {
      try {
        const raw = fs.readFileSync(legacyJsonPath, 'utf-8');
        initial = normalizeFn(JSON.parse(raw) as DatabaseSchema);
      } catch {
        initial = createSeedFn();
      }
    } else {
      initial = createSeedFn();
    }

    writeLocalSqliteSnapshot(initial, { bumpRevision: false });
    return { db: initial, revision: 0 };
  }

  // Fallback atomic WAL JSON file
  const snapPath = getFallbackSnapshotPath(sqlitePath);
  if (fs.existsSync(snapPath)) {
    const raw = JSON.parse(fs.readFileSync(snapPath, 'utf-8')) as {
      revision?: number;
      payload?: DatabaseSchema;
    };
    if (raw?.payload) {
      return { db: normalizeFn(raw.payload), revision: Number(raw.revision) || 0 };
    }
  }
  const initial =
    legacyJsonPath && fs.existsSync(legacyJsonPath)
      ? normalizeFn(JSON.parse(fs.readFileSync(legacyJsonPath, 'utf-8')) as DatabaseSchema)
      : createSeedFn();
  writeLocalSqliteSnapshot(initial, { bumpRevision: false });
  return { db: initial, revision: 0 };
}

export function writeLocalSqliteSnapshot(
  data: DatabaseSchema,
  options?: { bumpRevision?: boolean; setRevision?: number }
): { revision: number } {
  const sqlitePath = resolveLocalSqlitePath();
  const conn = getOrOpenSqlite(sqlitePath);
  const nowIso = new Date().toISOString();
  const bump = options?.bumpRevision !== false;

  if (conn) {
    conn.exec('BEGIN IMMEDIATE');
    try {
      const existing = conn
        .prepare("SELECT revision FROM kv_snapshot WHERE id = 'main'")
        .get();
      const currentRev = Number(existing?.revision) || 0;
      const nextRev =
        typeof options?.setRevision === 'number'
          ? options.setRevision
          : bump
            ? currentRev + 1
            : currentRev;

      conn
        .prepare(
          `INSERT INTO kv_snapshot (id, revision, payload_json, updated_at)
           VALUES ('main', ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             revision = excluded.revision,
             payload_json = excluded.payload_json,
             updated_at = excluded.updated_at`
        )
        .run(nextRev, JSON.stringify(data), nowIso);

      conn
        .prepare(
          `INSERT INTO sync_meta (key, value) VALUES ('localRevision', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`
        )
        .run(String(nextRev));

      conn.exec('COMMIT');
      return { revision: nextRev };
    } catch (err) {
      try {
        conn.exec('ROLLBACK');
      } catch {}
      throw err;
    }
  }

  // Fallback atomic WAL JSON
  const meta = readLocalSyncMeta();
  const nextRev =
    typeof options?.setRevision === 'number'
      ? options.setRevision
      : bump
        ? meta.localRevision + 1
        : meta.localRevision;
  atomicWriteJsonFile(getFallbackSnapshotPath(sqlitePath), {
    revision: nextRev,
    updatedAt: nowIso,
    payload: data,
  });
  updateLocalSyncMeta({ localRevision: nextRev });
  return { revision: nextRev };
}

export function readLocalSyncMeta(): LocalSyncMeta {
  const sqlitePath = resolveLocalSqlitePath();
  const conn = getOrOpenSqlite(sqlitePath);

  if (conn) {
    const rows = conn.prepare('SELECT key, value FROM sync_meta').all();
    const map: Record<string, string> = {};
    for (const r of rows) {
      if (typeof r.key === 'string') map[r.key] = String(r.value ?? '');
    }
    const revRow = conn
      .prepare("SELECT revision FROM kv_snapshot WHERE id = 'main'")
      .get();
    return {
      localRevision: Math.max(Number(map.localRevision) || 0, Number(revRow?.revision) || 0),
      lastPushedRevision: Number(map.lastPushedRevision) || 0,
      lastPullAt: map.lastPullAt || '',
      lastPushAt: map.lastPushAt || '',
      bootstrapCompletedAt: map.bootstrapCompletedAt || '',
      lastSyncError: map.lastSyncError || '',
      lastCloudOnlineAt: map.lastCloudOnlineAt || '',
      totalOnlineOrdersPulled: Number(map.totalOnlineOrdersPulled) || 0,
      totalPushesCompleted: Number(map.totalPushesCompleted) || 0,
    };
  }

  const metaPath = getFallbackMetaPath(sqlitePath);
  if (fs.existsSync(metaPath)) {
    try {
      return { ...DEFAULT_SYNC_META, ...JSON.parse(fs.readFileSync(metaPath, 'utf-8')) };
    } catch {}
  }
  return { ...DEFAULT_SYNC_META };
}

export function updateLocalSyncMeta(patch: Partial<LocalSyncMeta>): LocalSyncMeta {
  const sqlitePath = resolveLocalSqlitePath();
  const conn = getOrOpenSqlite(sqlitePath);

  if (conn) {
    const upsert = conn.prepare(
      `INSERT INTO sync_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    );
    conn.exec('BEGIN IMMEDIATE');
    try {
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) continue;
        upsert.run(k, String(v));
      }
      conn.exec('COMMIT');
    } catch (err) {
      try {
        conn.exec('ROLLBACK');
      } catch {}
      throw err;
    }
    return readLocalSyncMeta();
  }

  const next = { ...readLocalSyncMeta(), ...patch };
  atomicWriteJsonFile(getFallbackMetaPath(sqlitePath), next);
  return next;
}

export function listSyncQuarantine(): LocalSyncQuarantineItem[] {
  const sqlitePath = resolveLocalSqlitePath();
  const conn = getOrOpenSqlite(sqlitePath);
  if (conn) {
    const rows = conn
      .prepare(
        `SELECT id, channel, summary, error_message, status_code, payload_preview, created_at, attempts
         FROM sync_quarantine ORDER BY created_at DESC LIMIT 50`
      )
      .all();
    return rows.map((r) => ({
      id: String(r.id),
      channel: (r.channel === 'pull' || r.channel === 'bootstrap' ? r.channel : 'push') as
        | 'pull'
        | 'push'
        | 'bootstrap',
      summary: String(r.summary || ''),
      errorMessage: String(r.error_message || ''),
      statusCode: Number(r.status_code) || 0,
      payloadPreview: String(r.payload_preview || ''),
      createdAt: String(r.created_at || ''),
      attempts: Number(r.attempts) || 1,
    }));
  }
  const qPath = getFallbackQuarantinePath(sqlitePath);
  if (fs.existsSync(qPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(qPath, 'utf-8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {}
  }
  return [];
}

export function recordSyncQuarantine(item: Omit<LocalSyncQuarantineItem, 'attempts'> & { attempts?: number }): void {
  const sqlitePath = resolveLocalSqlitePath();
  const conn = getOrOpenSqlite(sqlitePath);
  if (conn) {
    conn
      .prepare(
        `INSERT INTO sync_quarantine (id, channel, summary, error_message, status_code, payload_preview, created_at, attempts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           error_message = excluded.error_message,
           status_code = excluded.status_code,
           attempts = sync_quarantine.attempts + 1,
           created_at = excluded.created_at`
      )
      .run(
        item.id,
        item.channel,
        item.summary.slice(0, 200),
        item.errorMessage.slice(0, 400),
        item.statusCode || 0,
        item.payloadPreview.slice(0, 600),
        item.createdAt || new Date().toISOString(),
        item.attempts || 1
      );
    return;
  }
  const existing = listSyncQuarantine().filter((q) => q.id !== item.id);
  existing.unshift({ ...item, attempts: item.attempts || 1 });
  atomicWriteJsonFile(getFallbackQuarantinePath(sqlitePath), existing.slice(0, 50));
}

export function removeSyncQuarantineItem(id: string): void {
  const sqlitePath = resolveLocalSqlitePath();
  const conn = getOrOpenSqlite(sqlitePath);
  if (conn) {
    if (id === '*') {
      conn.prepare('DELETE FROM sync_quarantine').run();
    } else {
      conn.prepare('DELETE FROM sync_quarantine WHERE id = ?').run(id);
    }
    return;
  }
  const remaining = id === '*' ? [] : listSyncQuarantine().filter((q) => q.id !== id);
  atomicWriteJsonFile(getFallbackQuarantinePath(sqlitePath), remaining);
}
