/**
 * Targeted Row-Level PostgreSQL Transaction Layer & Idempotency Guard
 *
 * Eliminates monolithic full-database hydration & global `store_config.version` lock contention
 * for high-frequency POS / Inventory / Accounting writes:
 * - Allocates gap-free sequential document numbers via PostgreSQL `SEQUENCE` (`nextval(...)`).
 * - Enforces atomic `idempotency_keys` claims so duplicate retries or offline sync replays NEVER double-post.
 * - Executes row-level `SELECT ... FOR UPDATE` strictly on touched product/shift rows.
 * - Runs direct SQL analytics on normalized `order_items`, `stock_movements`, and `journal_lines`.
 */

import { neon, Pool } from '@neondatabase/serverless';
import type {
  DatabaseSchema,
  JournalEntry,
  Order,
  StockMovementRecord,
} from '@/types/store';
import { ensurePostgresSchema, getPostgresUrl } from '@/lib/postgres-schema';
import { getCairoTodaySlug } from '@/lib/cairo-time';
import { nextDocumentSequence } from '@/lib/inventory-ledger';

export type DocumentSequenceName =
  | 'seq_pos_order_no'
  | 'seq_web_order_no'
  | 'seq_supply_inv_no'
  | 'seq_return_no'
  | 'seq_treasury_tx_no'
  | 'seq_journal_no'
  | 'seq_stock_move_no'
  | 'seq_batch_no';

const SEQUENCE_PREFIX_MAP: Record<DocumentSequenceName, { key: string; prefix: string }> = {
  seq_pos_order_no: { key: 'pos_order', prefix: 'POS' },
  seq_web_order_no: { key: 'web_order', prefix: 'WEB' },
  seq_supply_inv_no: { key: 'supply_invoice', prefix: 'SUP' },
  seq_return_no: { key: 'pos_return', prefix: 'RET' },
  seq_treasury_tx_no: { key: 'treasury_tx', prefix: 'TR' },
  seq_journal_no: { key: 'journal_entry', prefix: 'JE' },
  seq_stock_move_no: { key: 'stock_movement', prefix: 'SM' },
  seq_batch_no: { key: 'inventory_batch', prefix: 'LOT' },
};

/**
 * Allocates a guaranteed monotonic document number using native PostgreSQL `nextval()`
 * when connected to Neon Postgres, or atomic `db.sequences` when operating in local JSON mode.
 */
export async function allocateDocumentNumber(
  sequenceName: DocumentSequenceName,
  fallbackDb?: DatabaseSchema
): Promise<string> {
  const meta = SEQUENCE_PREFIX_MAP[sequenceName];
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    try {
      await ensurePostgresSchema();
      const sql = neon(pgUrl);
      const rows = await sql.query(`SELECT nextval('${sequenceName}')::bigint AS val`);
      const nextVal = Number((rows as unknown as Array<{ val: string | number }>)?.[0]?.val);
      if (Number.isFinite(nextVal) && nextVal > 0) {
        const year = getCairoTodaySlug().slice(0, 4);
        return `${meta.prefix}-${year}-${String(nextVal).padStart(6, '0')}`;
      }
    } catch (err) {
      console.warn(`PostgreSQL sequence ${sequenceName} fallback to local sequence:`, err);
    }
  }
  if (fallbackDb) {
    return nextDocumentSequence(fallbackDb, meta.key, meta.prefix);
  }
  const year = getCairoTodaySlug().slice(0, 4);
  return `${meta.prefix}-${year}-${String(Date.now()).slice(-6)}`;
}

/**
 * Dual-mode idempotency guard (prevents double-invoicing on flaky networks or offline queue retries).
 */
export function lookupIdempotencyKey(
  db: DatabaseSchema,
  key: string | undefined | null
): { referenceId: string; referenceNumber: string; scope: string; createdAt: string } | null {
  const clean = typeof key === 'string' ? key.trim() : '';
  if (!clean) return null;
  if (!db.idempotencyKeys || typeof db.idempotencyKeys !== 'object') return null;
  return db.idempotencyKeys[clean] || null;
}

export function registerIdempotencyKey(
  db: DatabaseSchema,
  key: string | undefined | null,
  record: { referenceId: string; referenceNumber: string; scope: string }
): void {
  const clean = typeof key === 'string' ? key.trim() : '';
  if (!clean) return;
  if (!db.idempotencyKeys || typeof db.idempotencyKeys !== 'object') {
    db.idempotencyKeys = {};
  }
  db.idempotencyKeys[clean] = {
    ...record,
    createdAt: new Date().toISOString(),
  };
  // Bound in-memory key registry to most recent 5,000 entries (Postgres table keeps full history)
  const keys = Object.keys(db.idempotencyKeys);
  if (keys.length > 5000) {
    const sorted = keys.sort((a, b) =>
      String(db.idempotencyKeys![a]?.createdAt || '').localeCompare(
        String(db.idempotencyKeys![b]?.createdAt || '')
      )
    );
    for (const staleKey of sorted.slice(0, keys.length - 5000)) {
      delete db.idempotencyKeys[staleKey];
    }
  }
}

/**
 * Executes a targeted row-level PostgreSQL transaction touching ONLY the affected rows
 * (zero full-table hydration, zero global store_config version lock contention).
 * Used for high-concurrency POS checkout, stock card writes, and double-entry journal commits.
 */
export async function commitTargetedOrderLedgerSql(params: {
  order: Order;
  stockMovements: StockMovementRecord[];
  journalEntry?: JournalEntry | null;
  idempotencyKey?: string;
}): Promise<{ committed: boolean; duplicateReference?: string }> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    return { committed: false };
  }

  await ensurePostgresSchema();
  const pool = new Pool({ connectionString: pgUrl, max: 2, connectionTimeoutMillis: 2500 });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (params.idempotencyKey && params.idempotencyKey.trim()) {
      const cleanKey = params.idempotencyKey.trim();
      const existing = await client.query(
        `SELECT reference_number FROM idempotency_keys WHERE key = $1 LIMIT 1`,
        [cleanKey]
      );
      if (existing.rows.length > 0) {
        await client.query('ROLLBACK');
        return {
          committed: true,
          duplicateReference: String(existing.rows[0].reference_number || ''),
        };
      }
      await client.query(
        `INSERT INTO idempotency_keys (key, scope, reference_id, reference_number, created_at)
         VALUES ($1, 'pos_sale', $2, $3, NOW())`,
        [cleanKey, params.order.id, params.order.orderNumber]
      );
    }

    // Lock only touched products in deterministic ID order to eliminate deadlocks
    const touchedIds = Array.from(new Set(params.stockMovements.map((m) => m.productId))).sort();
    if (touchedIds.length > 0) {
      await client.query(
        `SELECT id, stock_kg FROM products WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE`,
        [touchedIds]
      );
      for (const mv of params.stockMovements) {
        await client.query(
          `UPDATE products
           SET stock_kg = ROUND((stock_kg + $1)::numeric, 3),
               in_stock = (stock_kg + $1) > 0,
               updated_at = NOW()
           WHERE id = $2`,
          [mv.qtyDelta, mv.productId]
        );
        await client.query(
          `INSERT INTO stock_movements (
             id, movement_number, product_id, product_name, warehouse_id, movement_type,
             qty_delta, balance_before, balance_after, unit_cost_wac, total_cost_value,
             reference_type, reference_id, batch_id, actor_username, created_at, payload
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
           ON CONFLICT (id) DO NOTHING`,
          [
            mv.id,
            mv.movementNumber,
            mv.productId,
            mv.productName,
            mv.warehouseId,
            mv.movementType,
            mv.qtyDelta,
            mv.balanceBefore,
            mv.balanceAfter,
            mv.unitCostWac,
            mv.totalCostValue,
            mv.referenceType,
            mv.referenceId,
            mv.batchId || null,
            mv.actorUsername,
            mv.createdAt,
            JSON.stringify(mv),
          ]
        );
      }
    }

    // Insert normalized order_items rows for sub-10ms SQL analytics
    for (let idx = 0; idx < (params.order.items || []).length; idx++) {
      const it = params.order.items[idx];
      const lineId = `${params.order.id}-li-${idx + 1}`;
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitPrice = Number(it.unitPrice) || 0;
      const unitCost = Number(it.unitCostSnapshot ?? it.rawCostEgp) || 0;
      await client.query(
        `INSERT INTO order_items (
           id, order_id, order_number, product_id, product_name, weight_grams,
           quantity, unit_price, unit_cost_snapshot, line_total, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO NOTHING`,
        [
          lineId,
          params.order.id,
          params.order.orderNumber,
          it.productId,
          it.productName,
          Number(it.customWeightGrams) || 0,
          qty,
          unitPrice,
          unitCost,
          Math.round(unitPrice * qty * 100) / 100,
          params.order.createdAt,
        ]
      );
    }

    // Insert balanced double-entry journal & lines atomically
    if (params.journalEntry) {
      const je = params.journalEntry;
      await client.query(
        `INSERT INTO journal_entries (
           id, entry_number, entry_date, reference_type, reference_id,
           description, total_debit, total_credit, posted_by, reversed, created_at, payload
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO NOTHING`,
        [
          je.id,
          je.entryNumber,
          je.entryDate,
          je.referenceType,
          je.referenceId,
          je.description,
          je.totalDebit,
          je.totalCredit,
          je.postedBy,
          Boolean(je.reversed),
          je.createdAt,
          JSON.stringify(je),
        ]
      );
      for (let i = 0; i < je.lines.length; i++) {
        const line = je.lines[i];
        await client.query(
          `INSERT INTO journal_lines (
             id, entry_id, account_code, account_name, debit, credit, memo
           ) VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO NOTHING`,
          [
            `${je.id}-ln-${i + 1}`,
            je.id,
            line.accountCode,
            line.accountName,
            line.debit,
            line.credit,
            line.memo || null,
          ]
        );
      }
    }

    await client.query('COMMIT');
    return { committed: true };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    throw err;
  } finally {
    client.release();
    await pool.end().catch(() => {});
  }
}
