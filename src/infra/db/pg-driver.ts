/**
 * Unified Multi-Provider PostgreSQL Driver (`src/infra/db/pg-driver.ts`)
 *
 * Seamlessly supports:
 * - **Supabase PostgreSQL** (Transaction Pooler `:6543`, Session Pooler `:5432`, Direct `:5432`) via `pg`
 * - **Standard / Self-Hosted / VPS PostgreSQL** (Hetzner, Coolify, Docker, Railway, RDS, localhost) via `pg`
 * - **Neon Serverless PostgreSQL** (`*.neon.tech`) via `@neondatabase/serverless`
 *
 * Exposes one unified `createSqlClient(pgUrl)` interface (`sql\`...\``, `sql.query(text, values)`,
 * `sql.transaction(txn => [...])`) and `getSharedStandardPgPool(pgUrl)` so switching providers requires
 * changing ONLY `DATABASE_URL` with zero code edits.
 */

import { neon } from '@neondatabase/serverless';
import { Pool as PgPool, type PoolConfig } from 'pg';

export type PostgresProviderKind = 'neon' | 'supabase' | 'standard_pg';

export interface UnifiedSqlQueryDescriptor {
  text: string;
  values?: unknown[];
}

export interface UnifiedTransactionBuilder {
  (strings: TemplateStringsArray, ...values: unknown[]): UnifiedSqlQueryDescriptor;
  query(text: string, values?: unknown[]): UnifiedSqlQueryDescriptor;
}

export interface UnifiedSqlClient {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<Record<string, any>[]>;
  query(text: string, values?: unknown[]): Promise<Record<string, any>[]>;
  transaction(
    buildQueries: (txn: UnifiedTransactionBuilder) => UnifiedSqlQueryDescriptor[] | any[],
    options?: { fullResults?: boolean }
  ): Promise<Record<string, any>[][]>;
}

export interface UnifiedPgPoolClient {
  query(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: Record<string, any>[]; rowCount?: number | null }>;
  release(err?: Error | boolean): void;
}

export interface UnifiedPgPool {
  connect(): Promise<UnifiedPgPoolClient>;
  query(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: Record<string, any>[]; rowCount?: number | null }>;
  end(): Promise<void>;
}

declare global {
  // eslint-disable-next-line no-var
  var __newNutsStdPgPool: PgPool | undefined;
  // eslint-disable-next-line no-var
  var __newNutsStdPgPoolUrl: string | undefined;
}

function parseUrlHostname(pgUrl: string): string {
  try {
    return new URL(pgUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isLocalPostgresHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h === 'host.docker.internal'
  );
}

/**
 * Auto-detects the PostgreSQL provider from `DATABASE_URL` (overridable via `HAFSA_PG_DRIVER=pg|neon`).
 */
export function detectPostgresProvider(pgUrl: string): PostgresProviderKind {
  const override = (process.env.HAFSA_PG_DRIVER || '').trim().toLowerCase();
  const host = parseUrlHostname(pgUrl);

  if (override === 'neon') return 'neon';
  if (override === 'pg' || override === 'supabase' || override === 'standard') {
    return host.endsWith('.supabase.co') || host.endsWith('.supabase.com')
      ? 'supabase'
      : 'standard_pg';
  }

  if (host === 'neon.tech' || host.endsWith('.neon.tech')) {
    return 'neon';
  }
  if (host.endsWith('.supabase.co') || host.endsWith('.supabase.com')) {
    return 'supabase';
  }
  return 'standard_pg';
}

export function isNeonPostgresUrl(pgUrl: string): boolean {
  return detectPostgresProvider(pgUrl) === 'neon';
}

/**
 * Builds a `pg.PoolConfig` compatible with Supabase PgBouncer Transaction Pooler (`:6543`),
 * Supabase Direct (`:5432`), VPS Postgres, and localhost Postgres without SSL chain errors.
 */
export function buildStandardPgPoolConfig(pgUrl: string): PoolConfig {
  let connectionString = pgUrl;
  let ssl: PoolConfig['ssl'] = false;

  try {
    const parsed = new URL(pgUrl);
    const host = parsed.hostname.toLowerCase();
    const sslmode = (parsed.searchParams.get('sslmode') || '').trim().toLowerCase();
    const isLocal = isLocalPostgresHost(host);

    // Strip query params handled explicitly so pg-connection-string does not override SSL/pooler behavior
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('pgbouncer');
    parsed.searchParams.delete('channel_binding');
    connectionString = parsed.toString();

    if (sslmode === 'disable') {
      ssl = false;
    } else if (
      sslmode === 'verify-full' ||
      sslmode === 'verify-ca' ||
      process.env.PG_SSL_REJECT_UNAUTHORIZED === '1'
    ) {
      ssl = { rejectUnauthorized: true };
    } else if (!isLocal || sslmode === 'require' || sslmode === 'prefer' || sslmode === 'no-verify') {
      ssl = { rejectUnauthorized: false };
    } else {
      ssl = false;
    }
  } catch {
    ssl = { rejectUnauthorized: false };
  }

  return {
    connectionString,
    ssl,
    max: 4,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: true,
  };
}

export function getSharedStandardPgPool(pgUrl: string): PgPool {
  if (globalThis.__newNutsStdPgPool && globalThis.__newNutsStdPgPoolUrl === pgUrl) {
    return globalThis.__newNutsStdPgPool;
  }
  if (globalThis.__newNutsStdPgPool) {
    globalThis.__newNutsStdPgPool.end().catch(() => {});
  }
  const pool = new PgPool(buildStandardPgPoolConfig(pgUrl));
  pool.on('error', (err: Error) => {
    console.error('[Hafsa PG Pool] background client error:', err?.message || err);
  });
  globalThis.__newNutsStdPgPool = pool;
  globalThis.__newNutsStdPgPoolUrl = pgUrl;
  return pool;
}

function buildTaggedSql(
  strings: TemplateStringsArray,
  values: unknown[]
): UnifiedSqlQueryDescriptor {
  let text = strings[0] || '';
  for (let i = 0; i < values.length; i++) {
    text += `$${i + 1}${strings[i + 1] || ''}`;
  }
  return { text, values };
}

function createStandardPgSqlClient(pgUrl: string): UnifiedSqlClient {
  const pool = getSharedStandardPgPool(pgUrl);

  const runTagged = async (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<Record<string, any>[]> => {
    const q = buildTaggedSql(strings, values);
    const res = await pool.query(q.text, q.values);
    return (res.rows as Record<string, any>[]) || [];
  };

  const client = runTagged as unknown as UnifiedSqlClient;

  client.query = async (
    text: string,
    values?: unknown[]
  ): Promise<Record<string, any>[]> => {
    const res = await pool.query(text, values);
    return (res.rows as Record<string, any>[]) || [];
  };

  client.transaction = async (
    buildQueries: (txn: UnifiedTransactionBuilder) => UnifiedSqlQueryDescriptor[] | any[]
  ): Promise<Record<string, any>[][]> => {
    const txnBuilder = ((strings: TemplateStringsArray, ...values: unknown[]) =>
      buildTaggedSql(strings, values)) as UnifiedTransactionBuilder;
    txnBuilder.query = (text: string, values?: unknown[]) => ({ text, values });

    const queued = (buildQueries(txnBuilder) || []) as UnifiedSqlQueryDescriptor[];
    const conn = await pool.connect();
    try {
      await conn.query('BEGIN');
      const results: Record<string, any>[][] = [];
      for (const q of queued) {
        const res = await conn.query(q.text, q.values);
        results.push((res.rows as Record<string, any>[]) || []);
      }
      await conn.query('COMMIT');
      return results;
    } catch (err) {
      try {
        await conn.query('ROLLBACK');
      } catch {
        // Ignore rollback error after failed statement
      }
      throw err;
    } finally {
      conn.release();
    }
  };

  return client;
}

/**
 * Returns a provider-appropriate SQL client:
 * - Neon URLs -> `@neondatabase/serverless` HTTP SQL client
 * - Supabase / VPS / Standard Postgres URLs -> `pg.Pool` client with atomic `BEGIN..COMMIT` transactions
 */
export function createSqlClient(pgUrl: string): UnifiedSqlClient {
  if (isNeonPostgresUrl(pgUrl)) {
    return neon(pgUrl) as unknown as UnifiedSqlClient;
  }
  return createStandardPgSqlClient(pgUrl);
}
