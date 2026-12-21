/**
 * Unified PostgreSQL Connection & Runtime Safety Policy (`src/infra/db/client.ts`)
 *
 * Permanent Governance Rules (`AGENTS.md` §1):
 * - PostgreSQL (Neon Dev/Prod or matching local Postgres) is the sole operational source of truth.
 * - NEVER silently fall back to `data/store-db.json` when `DATABASE_URL` is configured and a Postgres read/write fails.
 * - Transient serverless cold-start / network blips retry once automatically before raising `PostgresUnavailableError`.
 */

import { Pool } from '@neondatabase/serverless';
import {
  getSharedStandardPgPool,
  isNeonPostgresUrl,
  type UnifiedPgPool,
} from './pg-driver';

declare global {
  // eslint-disable-next-line no-var
  var __newNutsPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __newNutsPgPoolUrl: string | undefined;
}

export class PostgresUnavailableError extends Error {
  public readonly statusCode = 503;
  public readonly causeError?: unknown;

  constructor(message?: string, causeError?: unknown) {
    super(
      message ||
        'تعذر الاتصال بقاعدة البيانات الرئيسية (PostgreSQL) حالياً — تم إيقاف العملية لحماية دقة الأرصدة والمخزون'
    );
    this.name = 'PostgresUnavailableError';
    this.causeError = causeError;
  }
}

export function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === '42P01' || code === '42703') return true;
  const msg = String((err as { message?: unknown }).message || '');
  return msg.includes('does not exist') || msg.includes('relation "');
}

export function isTransientPostgresNetworkError(err: unknown): boolean {
  if (!err) return false;
  const msg = String((err as { message?: unknown })?.message || err).toLowerCase();
  const code = String((err as { code?: unknown })?.code || '');
  return (
    code === '57P01' ||
    code === '57P03' ||
    code === '08000' ||
    code === '08003' ||
    code === '08006' ||
    code === '08001' ||
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === 'ETIMEDOUT' ||
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('connection terminated') ||
    msg.includes('timeout') ||
    msg.includes('socket hang up')
  );
}

/**
 * Resolves the pooled PostgreSQL URL when available (respecting explicit Desktop offline override `HAFSA_LOCAL_DB_ONLY=1`).
 */
export function getPostgresUrl(): string | undefined {
  if (process.env.HAFSA_LOCAL_DB_ONLY === '1') {
    return undefined;
  }
  const url = (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.STORAGE_URL ||
    ''
  ).trim();
  return url || undefined;
}

/**
 * Resolves the direct/unpooled PostgreSQL URL for DDL schema initialization & migrations.
 */
export function getDirectPostgresUrl(): string | undefined {
  if (process.env.HAFSA_LOCAL_DB_ONLY === '1') {
    return undefined;
  }
  const direct = (
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    ''
  ).trim();
  return direct || getPostgresUrl();
}

/**
 * True when running on cloud production runtime (Vercel) outside build-time static generation.
 */
export function isStrictCloudProductionRuntime(): boolean {
  if (process.env.HAFSA_LOCAL_DB_ONLY === '1') return false;
  if (process.env.NEXT_PHASE === 'phase-production-build') return false;
  return process.env.VERCEL === '1';
}

/**
 * Executes a PostgreSQL operation with a single automatic retry on transient cold-start/network errors.
 * NEVER falls back to stale local JSON — throws `PostgresUnavailableError` if Postgres remains unreachable.
 */
export async function withPostgresRetry<T>(
  operationName: string,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (firstErr) {
    if (isTransientPostgresNetworkError(firstErr)) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        return await fn();
      } catch (retryErr) {
        console.error(`[Hafsa DB] ${operationName} failed after retry:`, retryErr);
        throw new PostgresUnavailableError(undefined, retryErr);
      }
    }
    throw firstErr;
  }
}

export function getSharedNeonPool(pgUrl: string): UnifiedPgPool {
  if (!isNeonPostgresUrl(pgUrl)) {
    return getSharedStandardPgPool(pgUrl) as unknown as UnifiedPgPool;
  }
  if (globalThis.__newNutsPgPool && globalThis.__newNutsPgPoolUrl === pgUrl) {
    return globalThis.__newNutsPgPool as unknown as UnifiedPgPool;
  }
  if (globalThis.__newNutsPgPool) {
    globalThis.__newNutsPgPool.end().catch(() => {});
  }
  const pool = new Pool({
    connectionString: pgUrl,
    max: 4,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 2500,
  });
  pool.on('error', (err: Error) => {
    console.error('Neon Pool background error:', err?.message || err);
  });
  globalThis.__newNutsPgPool = pool;
  globalThis.__newNutsPgPoolUrl = pgUrl;
  return pool as unknown as UnifiedPgPool;
}

export const getSharedPgPool = getSharedNeonPool;

export function parseJsonPayload<T>(raw: unknown): T {
  if (typeof raw === 'string') return JSON.parse(raw) as T;
  return raw as T;
}
