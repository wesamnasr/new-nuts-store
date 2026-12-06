/**
 * PostgreSQL Relational Hydration & Atomic Optimistic/Pool Transaction Executor (`src/infra/db/hydration.ts`)
 */

import { neon, type NeonQueryFunctionInTransaction } from '@neondatabase/serverless';
import type { DatabaseSchema } from '@/core/domain/types';
import {
  getSharedNeonPool,
  isMissingRelationError,
  parseJsonPayload,
  withPostgresRetry,
} from './client';
import {
  ensurePostgresSchema,
  markSchemaReadyFlag,
  resetSchemaReadyFlag,
} from './schema';
import {
  buildRelationalSyncStatements,
  type StoreConfigSlice,
} from './sync-statements';

export async function hydrateDatabaseFromRelationalTables(
  pgUrl: string,
  normalizeFn: (raw: DatabaseSchema) => DatabaseSchema,
  seedFallbackFn: () => DatabaseSchema
): Promise<{ db: DatabaseSchema; version: number; migrated?: boolean }> {
  return withPostgresRetry('hydrateDatabaseFromRelationalTables', async () => {
    const sql = neon(pgUrl);

    let configRows: Record<string, any>[];
    try {
      configRows = await sql`SELECT config, version FROM store_config WHERE id = 'main' LIMIT 1`;
    } catch (readErr) {
      if (isMissingRelationError(readErr)) {
        resetSchemaReadyFlag();
        await ensurePostgresSchema();
        configRows = [];
      } else {
        throw readErr;
      }
    }

    // One-time bootstrap of an empty database (or migration from legacy store_state)
    if (!Array.isArray(configRows) || configRows.length === 0 || !configRows[0]?.config) {
      await ensurePostgresSchema();
      let legacyData: DatabaseSchema | null = null;
      let legacyVersion = 1;
      try {
        const legacyRows = await sql`SELECT data, version FROM store_state WHERE id = 'main' LIMIT 1`;
        if (Array.isArray(legacyRows) && legacyRows.length > 0 && legacyRows[0]?.data) {
          legacyData = parseJsonPayload<DatabaseSchema>(legacyRows[0].data);
          legacyVersion = Math.max(1, Number(legacyRows[0].version) || 1);
        }
      } catch {
        legacyData = null;
      }

      const sourceDb = normalizeFn(legacyData || seedFallbackFn());
      await syncAllRelationalTablesHttp(pgUrl, sourceDb, legacyVersion);
      markSchemaReadyFlag();
      return { db: sourceDb, version: legacyVersion, migrated: true };
    }

    markSchemaReadyFlag();
    const configSlice = parseJsonPayload<StoreConfigSlice>(configRows[0].config);
    const version = Math.max(1, Number(configRows[0].version) || 1);

    // Note: Working transaction snapshot keeps recent slices of append-only audit/ledger tables for fast writes,
    // while ALL historical reports MUST use `src/core/queries/` direct SQL aggregations (zero row cap).
    const runHydrateTx = () =>
      sql.transaction((txn) => [
        txn.query(`SELECT payload FROM staff_accounts ORDER BY is_primary DESC, created_at ASC`),
        txn.query(`SELECT payload FROM categories ORDER BY sort_order ASC`),
        txn.query(`SELECT payload FROM products ORDER BY id ASC`),
        txn.query(`SELECT payload FROM orders ORDER BY created_at DESC`),
        txn.query(`SELECT payload FROM pos_shifts ORDER BY opened_at DESC`),
        txn.query(`SELECT payload FROM pos_expenses ORDER BY created_at DESC`),
        txn.query(`SELECT payload FROM supply_invoices ORDER BY created_at DESC`),
        txn.query(`SELECT payload FROM supplier_payments ORDER BY created_at DESC`),
        txn.query(`SELECT payload FROM vip_members ORDER BY joined_at DESC`),
        txn.query(`SELECT payload FROM coupons ORDER BY code ASC`),
        txn.query(`SELECT payload FROM inventory_adjustments ORDER BY created_at DESC`),
        txn.query(`SELECT payload FROM roasting_batches ORDER BY created_at DESC`),
        txn.query(`SELECT payload FROM pos_returns ORDER BY created_at DESC`),
        txn.query(`SELECT payload FROM treasury_transactions ORDER BY created_at DESC`),
        txn.query(`SELECT payload FROM audit_logs ORDER BY created_at DESC LIMIT 1500`),
        txn.query(`SELECT payload FROM stock_movements ORDER BY created_at DESC LIMIT 3000`),
        txn.query(`SELECT payload FROM inventory_batches ORDER BY received_at ASC LIMIT 2000`),
        txn.query(`SELECT payload FROM journal_entries ORDER BY created_at DESC LIMIT 2000`),
        txn.query(`SELECT key, scope, reference_id, reference_number, created_at FROM idempotency_keys ORDER BY created_at DESC LIMIT 2000`),
      ]);

    let tableResults: any[];
    try {
      tableResults = await runHydrateTx();
    } catch (hydErr) {
      if (isMissingRelationError(hydErr)) {
        resetSchemaReadyFlag();
        await ensurePostgresSchema();
        tableResults = await runHydrateTx();
      } else {
        throw hydErr;
      }
    }

    const extractPayloads = <T>(rows: unknown): T[] => {
      if (!Array.isArray(rows)) return [];
      return rows.map((r: any) => parseJsonPayload<T>(r?.payload ?? r));
    };

    const hydratedIdem: NonNullable<DatabaseSchema['idempotencyKeys']> = {};
    if (Array.isArray(tableResults[18])) {
      for (const r of tableResults[18] as any[]) {
        if (r?.key) {
          hydratedIdem[String(r.key)] = {
            scope: String(r.scope || 'pos_sale'),
            referenceId: String(r.reference_id || ''),
            referenceNumber: String(r.reference_number || ''),
            createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
          };
        }
      }
    }

    const assembled: DatabaseSchema = {
      isSeeded: true,
      ...configSlice,
      staffAccounts: extractPayloads(tableResults[0]),
      categories: extractPayloads(tableResults[1]),
      products: extractPayloads(tableResults[2]),
      orders: extractPayloads(tableResults[3]),
      posShifts: extractPayloads(tableResults[4]),
      posExpenses: extractPayloads(tableResults[5]),
      supplyInvoices: extractPayloads(tableResults[6]),
      supplierPayments: extractPayloads(tableResults[7]),
      vipMembers: extractPayloads(tableResults[8]),
      coupons: extractPayloads(tableResults[9]),
      inventoryAdjustments: extractPayloads(tableResults[10]),
      roastingBatches: extractPayloads(tableResults[11]),
      posReturns: extractPayloads(tableResults[12]),
      treasuryTransactions: extractPayloads(tableResults[13]),
      auditLogs: extractPayloads(tableResults[14]),
      stockMovements: extractPayloads(tableResults[15]),
      inventoryBatches: extractPayloads(tableResults[16]),
      journalEntries: extractPayloads(tableResults[17]),
      idempotencyKeys: hydratedIdem,
    };

    return { db: normalizeFn(assembled), version };
  });
}

export async function syncAllRelationalTablesHttp(
  pgUrl: string,
  db: DatabaseSchema,
  nextVersion = 1,
  expectedVersion?: number,
  previousDb?: DatabaseSchema
): Promise<void> {
  await withPostgresRetry('syncAllRelationalTablesHttp', async () => {
    const sql = neon(pgUrl);
    const stmts = buildRelationalSyncStatements(db, nextVersion, expectedVersion, previousDb);
    try {
      await sql.transaction((txn: NeonQueryFunctionInTransaction<false, false>) =>
        stmts.map((s) => txn.query(s.text, s.values))
      );
      markSchemaReadyFlag();
    } catch (err) {
      if (isMissingRelationError(err)) {
        resetSchemaReadyFlag();
        await ensurePostgresSchema();
        const fullStmts = buildRelationalSyncStatements(db, nextVersion, expectedVersion);
        await sql.transaction((txn: NeonQueryFunctionInTransaction<false, false>) =>
          fullStmts.map((s) => txn.query(s.text, s.values))
        );
        return;
      }
      throw err;
    }
  });
}

export async function executeAtomicPostgresTransaction<T>(
  pgUrl: string,
  normalizeFn: (raw: DatabaseSchema) => DatabaseSchema,
  seedFallbackFn: () => DatabaseSchema,
  mutator: (db: DatabaseSchema) => Promise<T> | T,
  isErrorResponseFn: (res: T) => boolean
): Promise<{ result: T; committedDb?: DatabaseSchema }> {
  const canUseWebSocketPool =
    process.env.HAFSA_ENABLE_WS_POOL === '1' &&
    typeof globalThis.WebSocket === 'function' &&
    process.env.HAFSA_FORCE_HTTP_TX !== '1';

  if (canUseWebSocketPool) {
    const pool = getSharedNeonPool(pgUrl);
    let client;
    try {
      client = await pool.connect();
    } catch (wsConnectErr) {
      client = undefined;
      console.warn('Neon WebSocket Pool unavailable, using HTTP SQL transaction:', wsConnectErr);
    }

    if (client) {
      try {
        await client.query('BEGIN');
        const lockRes = await client.query(
          `SELECT config, version FROM store_config WHERE id = 'main' FOR UPDATE`
        );

        let currentVersion = 0;
        let workingDb: DatabaseSchema;
        let baselineDb: DatabaseSchema | undefined;

        if (lockRes.rows.length > 0 && lockRes.rows[0]?.config) {
          const configSlice = parseJsonPayload<StoreConfigSlice>(lockRes.rows[0].config);
          currentVersion = Number(lockRes.rows[0].version) || 1;
          const [
            staffR, catR, prodR, ordR, shiftR, expR, supR, spR,
            vipR, coupR, adjR, rstR, retR, trsR, audR,
            smR, batchR, jeR, idemR,
          ] = await Promise.all([
            client.query(`SELECT payload FROM staff_accounts ORDER BY is_primary DESC, created_at ASC`),
            client.query(`SELECT payload FROM categories ORDER BY sort_order ASC`),
            client.query(`SELECT payload FROM products ORDER BY id ASC`),
            client.query(`SELECT payload FROM orders ORDER BY created_at DESC`),
            client.query(`SELECT payload FROM pos_shifts ORDER BY opened_at DESC`),
            client.query(`SELECT payload FROM pos_expenses ORDER BY created_at DESC`),
            client.query(`SELECT payload FROM supply_invoices ORDER BY created_at DESC`),
            client.query(`SELECT payload FROM supplier_payments ORDER BY created_at DESC`),
            client.query(`SELECT payload FROM vip_members ORDER BY joined_at DESC`),
            client.query(`SELECT payload FROM coupons ORDER BY code ASC`),
            client.query(`SELECT payload FROM inventory_adjustments ORDER BY created_at DESC`),
            client.query(`SELECT payload FROM roasting_batches ORDER BY created_at DESC`),
            client.query(`SELECT payload FROM pos_returns ORDER BY created_at DESC`),
            client.query(`SELECT payload FROM treasury_transactions ORDER BY created_at DESC`),
            client.query(`SELECT payload FROM audit_logs ORDER BY created_at DESC LIMIT 1500`),
            client.query(`SELECT payload FROM stock_movements ORDER BY created_at DESC LIMIT 3000`),
            client.query(`SELECT payload FROM inventory_batches ORDER BY received_at ASC LIMIT 2000`),
            client.query(`SELECT payload FROM journal_entries ORDER BY created_at DESC LIMIT 2000`),
            client.query(`SELECT key, scope, reference_id, reference_number, created_at FROM idempotency_keys ORDER BY created_at DESC LIMIT 2000`),
          ]);
          const mapRows = <R>(r: { rows: any[] }): R[] =>
            (r.rows || []).map((x) => parseJsonPayload<R>(x.payload));
          const wsIdem: NonNullable<DatabaseSchema['idempotencyKeys']> = {};
          for (const r of idemR.rows || []) {
            if (r?.key) {
              wsIdem[String(r.key)] = {
                scope: String(r.scope || 'pos_sale'),
                referenceId: String(r.reference_id || ''),
                referenceNumber: String(r.reference_number || ''),
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
              };
            }
          }
          workingDb = normalizeFn({
            ...configSlice,
            staffAccounts: mapRows(staffR),
            categories: mapRows(catR),
            products: mapRows(prodR),
            orders: mapRows(ordR),
            posShifts: mapRows(shiftR),
            posExpenses: mapRows(expR),
            supplyInvoices: mapRows(supR),
            supplierPayments: mapRows(spR),
            vipMembers: mapRows(vipR),
            coupons: mapRows(coupR),
            inventoryAdjustments: mapRows(adjR),
            roastingBatches: mapRows(rstR),
            posReturns: mapRows(retR),
            treasuryTransactions: mapRows(trsR),
            auditLogs: mapRows(audR),
            stockMovements: mapRows(smR),
            inventoryBatches: mapRows(batchR),
            journalEntries: mapRows(jeR),
            idempotencyKeys: wsIdem,
          });
          baselineDb = structuredClone(workingDb);
          markSchemaReadyFlag();
        } else {
          await client.query('ROLLBACK');
          const hydrated = await hydrateDatabaseFromRelationalTables(pgUrl, normalizeFn, seedFallbackFn);
          await client.query('BEGIN');
          await client.query(`SELECT version FROM store_config WHERE id = 'main' FOR UPDATE`);
          workingDb = hydrated.db;
          baselineDb = structuredClone(workingDb);
          currentVersion = hydrated.version;
        }

        const result = await mutator(workingDb);
        if (isErrorResponseFn(result)) {
          await client.query('ROLLBACK');
          return { result };
        }

        const normalizedNext = normalizeFn(workingDb);
        const stmts = buildRelationalSyncStatements(
          normalizedNext,
          currentVersion + 1,
          undefined,
          baselineDb
        );
        for (const stmt of stmts) {
          await client.query(stmt.text, stmt.values);
        }

        await client.query('COMMIT');
        return { result, committedDb: normalizedNext };
      } catch (txErr) {
        try {
          await client.query('ROLLBACK');
        } catch {}
        if (isMissingRelationError(txErr)) {
          resetSchemaReadyFlag();
          await ensurePostgresSchema();
        } else {
          throw txErr;
        }
      } finally {
        client.release();
      }
    }
  }

  // Serverless Default: HTTP Atomic Transaction with optimistic `store_config.version` guard
  const sql = neon(pgUrl);
  const MAX_OPTIMISTIC_ATTEMPTS = 6;
  for (let attempt = 1; attempt <= MAX_OPTIMISTIC_ATTEMPTS; attempt++) {
    const hydrated = await hydrateDatabaseFromRelationalTables(pgUrl, normalizeFn, seedFallbackFn);
    const currentVersion = hydrated.version;
    const workingDb = hydrated.db;
    const baselineDb = structuredClone(workingDb);

    const result = await mutator(workingDb);
    if (isErrorResponseFn(result)) {
      return { result };
    }

    const normalizedNext = normalizeFn(workingDb);
    const stmts = buildRelationalSyncStatements(
      normalizedNext,
      currentVersion + 1,
      currentVersion > 0 ? currentVersion : undefined,
      baselineDb
    );

    try {
      await sql.transaction(
        (txn) => stmts.map((s) => txn.query(s.text, s.values)),
        { fullResults: true }
      );
      return { result, committedDb: normalizedNext };
    } catch (commitErr: any) {
      const errMsg = String(commitErr?.message || commitErr || '');
      if (errMsg.includes('HAFSA_VERSION_CONFLICT_')) {
        if (attempt < MAX_OPTIMISTIC_ATTEMPTS) {
          const jitterMs = 25 + Math.floor(Math.random() * 65) * attempt;
          await new Promise((resolve) => setTimeout(resolve, jitterMs));
          continue;
        }
        throw new Error('النظام مزدحم حالياً بالطلبات المتزامنة، يرجى إعادة المحاولة خلال لحظة');
      }
      if (isMissingRelationError(commitErr) && attempt < MAX_OPTIMISTIC_ATTEMPTS) {
        resetSchemaReadyFlag();
        await ensurePostgresSchema();
        continue;
      }
      throw commitErr;
    }
  }

  throw new Error('Failed to commit optimistic Postgres transaction after retries');
}
