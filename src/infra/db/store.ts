/**
 * Unified Database Store Orchestrator (`src/infra/db/store.ts`)
 *
 * Permanent Governance Rules (`AGENTS.md` §1):
 * - When `DATABASE_URL` is configured, PostgreSQL is the SOLE operational database:
 *   NEVER silently fall back to `data/store-db.json` when Postgres reads or writes fail!
 * - In cloud production (`VERCEL === '1'` at runtime), missing `DATABASE_URL` throws `PostgresUnavailableError`.
 * - `data/store-db.json` is strictly used as initial seed (or explicit local dev without `DATABASE_URL`).
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createSqlClient } from './pg-driver';
import type { DatabaseSchema } from '@/core/domain/types';
import {
  getPostgresUrl,
  isMissingRelationError,
  isStrictCloudProductionRuntime,
  PostgresUnavailableError,
  withPostgresRetry,
} from './client';
import {
  executeAtomicPostgresTransaction,
  hydrateDatabaseFromRelationalTables,
  syncAllRelationalTablesHttp,
} from './hydration';
import { ensurePostgresSchema, resetSchemaReadyFlag } from './schema';
import { initialDatabase, normalizeDatabase } from './seed';
import {
  isLocalSqliteModeEnabled,
  peekLocalSqliteRevision,
  readLocalSqliteSnapshot,
  writeLocalSqliteSnapshot,
} from './sqlite-local';

const DB_PATH =
  process.env.HAFSA_DB_PATH?.trim() || path.join(process.cwd(), 'data', 'store-db.json');
const TMP_DB_PATH = path.join(os.tmpdir(), 'new-nuts-store-db.json');
const PG_READ_CACHE_TTL_MS = 1500;

declare global {
  // eslint-disable-next-line no-var
  var __newNutsMemoryDb: DatabaseSchema | undefined;
  // eslint-disable-next-line no-var
  var __newNutsLastPersistedDb: DatabaseSchema | undefined;
  // eslint-disable-next-line no-var
  var __newNutsPgCacheTs: number | undefined;
  // eslint-disable-next-line no-var
  var __newNutsPgInFlightRead: Promise<DatabaseSchema> | undefined;
  // eslint-disable-next-line no-var
  var __newNutsHydrationVerified: boolean | undefined;
  // eslint-disable-next-line no-var
  var __newNutsLocalFileMtimeNs: bigint | undefined;
  // eslint-disable-next-line no-var
  var __newNutsLocalFileSize: bigint | undefined;
  // eslint-disable-next-line no-var
  var __newNutsLocalCleanSnapshot: DatabaseSchema | undefined;
  // eslint-disable-next-line no-var
  var __newNutsLocalSqliteRev: number | undefined;
  // eslint-disable-next-line no-var
  var __newNutsWriteMutex: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __newNutsStorefrontCache: DatabaseSchema | undefined;
  // eslint-disable-next-line no-var
  var __newNutsStorefrontCacheTs: number | undefined;
}

function clearStorefrontReadCache(): void {
  globalThis.__newNutsStorefrontCache = undefined;
  globalThis.__newNutsStorefrontCacheTs = 0;
}

function readLocalFileWithMtimeCache(filePath: string): DatabaseSchema {
  const st = fs.statSync(filePath, { bigint: true });
  if (
    globalThis.__newNutsLocalCleanSnapshot &&
    globalThis.__newNutsLocalFileMtimeNs === st.mtimeNs &&
    globalThis.__newNutsLocalFileSize === st.size
  ) {
    const cloned = structuredClone(globalThis.__newNutsLocalCleanSnapshot);
    globalThis.__newNutsMemoryDb = cloned;
    return cloned;
  }

  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = normalizeDatabase(JSON.parse(raw) as DatabaseSchema);
  globalThis.__newNutsLocalCleanSnapshot = structuredClone(parsed);
  globalThis.__newNutsLocalFileMtimeNs = st.mtimeNs;
  globalThis.__newNutsLocalFileSize = st.size;
  globalThis.__newNutsMemoryDb = parsed;
  return parsed;
}

function ensureLocalSeedOrDevDbFile(): DatabaseSchema {
  if (getPostgresUrl() && globalThis.__newNutsMemoryDb) {
    return globalThis.__newNutsMemoryDb;
  }

  // Local-First Desktop Hub SQLite WAL Engine (`HAFSA_LOCAL_SQLITE=1`)
  if (isLocalSqliteModeEnabled()) {
    if (
      globalThis.__newNutsLocalCleanSnapshot &&
      typeof globalThis.__newNutsLocalSqliteRev === 'number'
    ) {
      const diskRev = peekLocalSqliteRevision();
      if (diskRev !== null && diskRev === globalThis.__newNutsLocalSqliteRev) {
        const cachedClone = structuredClone(globalThis.__newNutsLocalCleanSnapshot);
        globalThis.__newNutsMemoryDb = cachedClone;
        return cachedClone;
      }
    }
    const snap = readLocalSqliteSnapshot(
      normalizeDatabase,
      DB_PATH,
      () => normalizeDatabase(structuredClone(initialDatabase))
    );
    globalThis.__newNutsLocalCleanSnapshot = structuredClone(snap.db);
    globalThis.__newNutsLocalSqliteRev = snap.revision;
    globalThis.__newNutsMemoryDb = snap.db;
    return snap.db;
  }

  try {
    if (process.env.VERCEL && fs.existsSync(TMP_DB_PATH)) {
      return readLocalFileWithMtimeCache(TMP_DB_PATH);
    }

    if (fs.existsSync(DB_PATH)) {
      return readLocalFileWithMtimeCache(DB_PATH);
    }

    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const seeded = normalizeDatabase(structuredClone(initialDatabase));
    fs.writeFileSync(DB_PATH, JSON.stringify(seeded, null, 2), 'utf-8');
    try {
      const st = fs.statSync(DB_PATH, { bigint: true });
      globalThis.__newNutsLocalCleanSnapshot = structuredClone(seeded);
      globalThis.__newNutsLocalFileMtimeNs = st.mtimeNs;
      globalThis.__newNutsLocalFileSize = st.size;
    } catch {}
    globalThis.__newNutsMemoryDb = seeded;
    return seeded;
  } catch (err) {
    if (globalThis.__newNutsMemoryDb) {
      return globalThis.__newNutsMemoryDb;
    }
    console.error('Local seed read fallback to memory:', err);
    return normalizeDatabase(structuredClone(initialDatabase));
  }
}

export function getDb(): DatabaseSchema {
  return ensureLocalSeedOrDevDbFile();
}

export function saveDb(
  data: DatabaseSchema,
  options?: { bumpRevision?: boolean; setRevision?: number; alreadyNormalized?: boolean }
): void {
  const normalized = options?.alreadyNormalized ? data : normalizeDatabase(data);
  globalThis.__newNutsMemoryDb = normalized;
  globalThis.__newNutsPgCacheTs = 0;
  clearStorefrontReadCache();

  // Never mutate local seed JSON when connected to Cloud Postgres on Vercel
  if (process.env.VERCEL === '1' && getPostgresUrl()) {
    return;
  }

  // Local-First Desktop Hub SQLite WAL Engine (`HAFSA_LOCAL_SQLITE=1`)
  if (isLocalSqliteModeEnabled()) {
    const { revision } = writeLocalSqliteSnapshot(normalized, options);
    globalThis.__newNutsLocalCleanSnapshot = structuredClone(normalized);
    globalThis.__newNutsLocalSqliteRev = revision;
    return;
  }

  const serialized = JSON.stringify(normalized, null, 2);
  try {
    if (!process.env.VERCEL) {
      const dir = path.dirname(DB_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(DB_PATH, serialized, 'utf-8');
      try {
        const st = fs.statSync(DB_PATH, { bigint: true });
        globalThis.__newNutsLocalCleanSnapshot = structuredClone(normalized);
        globalThis.__newNutsLocalFileMtimeNs = st.mtimeNs;
        globalThis.__newNutsLocalFileSize = st.size;
      } catch {}
      return;
    }
  } catch {
    // Fall through to /tmp write on read-only filesystem
  }

  try {
    fs.writeFileSync(TMP_DB_PATH, serialized, 'utf-8');
  } catch (err) {
    console.error('Failed to write temporary database file:', err);
  }
}

function isErrorHttpResponse(val: unknown): boolean {
  if (typeof Response !== 'undefined' && val instanceof Response && val.status >= 400) {
    return true;
  }
  if (
    val &&
    typeof val === 'object' &&
    typeof (val as { status?: unknown }).status === 'number' &&
    (val as { status: number }).status >= 400
  ) {
    return true;
  }
  return false;
}

async function fetchPostgresStateOnce(pgUrl: string): Promise<DatabaseSchema> {
  const hydrated = await hydrateDatabaseFromRelationalTables(
    pgUrl,
    normalizeDatabase,
    () => ensureLocalSeedOrDevDbFile()
  );
  globalThis.__newNutsHydrationVerified = true;
  const normalized = hydrated.db;
  const cleanSnapshot = structuredClone(normalized);
  globalThis.__newNutsMemoryDb = cleanSnapshot;
  globalThis.__newNutsLastPersistedDb = structuredClone(normalized);
  globalThis.__newNutsPgCacheTs = Date.now();
  return normalized;
}

export async function getDbAsync(): Promise<DatabaseSchema> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    if (isStrictCloudProductionRuntime()) {
      throw new PostgresUnavailableError(
        'متغير DATABASE_URL غير مضبوط في بيئة الإنتاج — يُمنع التشغيل على ملف البذرة المحلي في الإنتاج'
      );
    }
    return getDb();
  }

  if (
    globalThis.__newNutsMemoryDb &&
    globalThis.__newNutsPgCacheTs &&
    Date.now() - globalThis.__newNutsPgCacheTs < PG_READ_CACHE_TTL_MS
  ) {
    return structuredClone(globalThis.__newNutsMemoryDb);
  }

  if (globalThis.__newNutsPgInFlightRead) {
    const shared = await globalThis.__newNutsPgInFlightRead;
    return structuredClone(shared);
  }

  // STRICT PRODUCTION RULE: NEVER fall back to stale local JSON when Postgres is configured!
  const inFlight = fetchPostgresStateOnce(pgUrl);
  globalThis.__newNutsPgInFlightRead = inFlight;

  try {
    const db = await inFlight;
    return structuredClone(db);
  } finally {
    globalThis.__newNutsPgInFlightRead = undefined;
  }
}

async function persistDbUnlocked(data: DatabaseSchema): Promise<void> {
  const prevPersisted = globalThis.__newNutsLastPersistedDb;
  const normalized = normalizeDatabase(data);
  const pgUrl = getPostgresUrl();

  if (!pgUrl) {
    if (isStrictCloudProductionRuntime()) {
      throw new PostgresUnavailableError(
        'متغير DATABASE_URL غير مضبوط في بيئة الإنتاج — يُمنع الحفظ على ملف محلي في الإنتاج'
      );
    }
    saveDb(normalized, { alreadyNormalized: true });
    if (!isLocalSqliteModeEnabled()) {
      globalThis.__newNutsLastPersistedDb = structuredClone(normalized);
    }
    return;
  }

  await withPostgresRetry('persistDbUnlocked', async () => {
    const sql = createSqlClient(pgUrl);
    let rows: Record<string, any>[];
    try {
      rows = await sql`SELECT version FROM store_config WHERE id = 'main' LIMIT 1`;
    } catch (readErr) {
      if (isMissingRelationError(readErr)) {
        resetSchemaReadyFlag();
        await ensurePostgresSchema();
        rows = [];
      } else {
        throw readErr;
      }
    }
    const nextVersion = (Number(rows?.[0]?.version) || 0) + 1;
    await syncAllRelationalTablesHttp(
      pgUrl,
      normalized,
      nextVersion,
      undefined,
      rows.length > 0 ? prevPersisted : undefined
    );
    if (!process.env.VERCEL) {
      saveDb(normalized);
    }
    const clean = structuredClone(normalized);
    globalThis.__newNutsMemoryDb = clean;
    globalThis.__newNutsLastPersistedDb = structuredClone(normalized);
    globalThis.__newNutsPgCacheTs = Date.now();
    clearStorefrontReadCache();
  });
}

export async function saveDbAsync(data: DatabaseSchema): Promise<void> {
  const previousLock = globalThis.__newNutsWriteMutex || Promise.resolve();
  const nextWrite = previousLock.catch(() => {}).then(async () => {
    await persistDbUnlocked(data);
  });
  globalThis.__newNutsWriteMutex = nextWrite;
  await nextWrite;
}

export async function withDbTransaction<T>(
  mutator: (db: DatabaseSchema) => Promise<T> | T
): Promise<T> {
  const previousLock = globalThis.__newNutsWriteMutex || Promise.resolve();
  let result!: T;

  const txPromise = previousLock.catch(() => {}).then(async () => {
    const pgUrl = getPostgresUrl();
    globalThis.__newNutsPgCacheTs = 0;
    clearStorefrontReadCache();

    if (!pgUrl && isStrictCloudProductionRuntime()) {
      throw new PostgresUnavailableError(
        'متغير DATABASE_URL غير مضبوط في بيئة الإنتاج — تم إيقاف المعاملة لحماية البيانات'
      );
    }

    if (pgUrl) {
      try {
        const outcome = await executeAtomicPostgresTransaction<T>(
          pgUrl,
          normalizeDatabase,
          () => ensureLocalSeedOrDevDbFile(),
          mutator,
          isErrorHttpResponse
        );
        result = outcome.result;
        if (outcome.committedDb) {
          if (!process.env.VERCEL) {
            saveDb(outcome.committedDb);
          }
          globalThis.__newNutsMemoryDb = structuredClone(outcome.committedDb);
          globalThis.__newNutsLastPersistedDb = structuredClone(outcome.committedDb);
          globalThis.__newNutsPgCacheTs = Date.now();
        } else {
          globalThis.__newNutsMemoryDb = undefined;
          globalThis.__newNutsPgCacheTs = 0;
        }
        return;
      } catch (err) {
        globalThis.__newNutsMemoryDb = undefined;
        globalThis.__newNutsPgCacheTs = 0;
        throw err;
      }
    }

    // Explicit Local Dev / Desktop Offline Fallback Mode (when DATABASE_URL is absent)
    const db = await getDbAsync();
    try {
      result = await mutator(db);
      if (!isErrorHttpResponse(result)) {
        await persistDbUnlocked(db);
      } else {
        globalThis.__newNutsMemoryDb = undefined;
        globalThis.__newNutsLocalCleanSnapshot = undefined;
      }
    } catch (err) {
      globalThis.__newNutsMemoryDb = undefined;
      globalThis.__newNutsLocalCleanSnapshot = undefined;
      throw err;
    }
  });

  globalThis.__newNutsWriteMutex = txPromise;
  await txPromise;
  return result;
}
