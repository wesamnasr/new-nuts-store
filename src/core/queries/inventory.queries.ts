/**
 * Full-History SQL Stock Card, Ledger Parity & Inventory Velocity Queries (`src/core/queries/inventory.queries.ts`)
 *
 * Eliminates the 3,000-row hydration cap on `stock_movements` (`AGENTS.md` §1):
 * - Computes `SUM(qty_delta) === product.stock_kg` parity directly in PostgreSQL across unlimited movements.
 * - Queries full date-filtered Stock Card summaries, movements, and active FEFO batches directly from SQL.
 */

import { neon } from '@neondatabase/serverless';
import type {
  InventoryAdjustment,
  InventoryBatchRecord,
  Order,
  Product,
  RoastingBatch,
  StockMovementRecord,
  StoreSettings,
} from '@/core/domain/types';
import {
  getDbAsync,
  getPostgresUrl,
  parseJsonPayload,
  withPostgresRetry,
} from '@/infra/db';
import { toCairoDateSlug } from '@/lib/cairo-time';
import { verifyInventoryLedgerParity } from '@/lib/inventory-ledger';
import { ensureConfigRowExists, mapPayloadRows } from './shared';

function r3(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

export interface StockCardQueryResult {
  settings: StoreSettings;
  product: Product | null;
  summary: {
    movementsCount: number;
    totalIn: number;
    totalOut: number;
    netDelta: number;
  };
  movements: StockMovementRecord[];
  activeBatches: InventoryBatchRecord[];
  parity: ReturnType<typeof verifyInventoryLedgerParity>;
}

/**
 * Full-History Stock Card & Inventory Ledger Parity Query (ZERO 3,000-row cap!).
 */
export async function queryStockCardDirect(params: {
  productId?: string;
  fromDate?: string;
  toDate?: string;
  limit?: number;
  includeAllForCsv?: boolean;
}): Promise<StockCardQueryResult> {
  const productId = (params.productId || '').trim();
  const fromDate = (params.fromDate || '').trim();
  const toDate = (params.toDate || '').trim();
  const limit = Math.min(2000, Math.max(1, Math.floor(Number(params.limit) || 500)));

  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    const allMovements = Array.isArray(db.stockMovements) ? db.stockMovements : [];
    const parity = verifyInventoryLedgerParity(db);

    let filtered = productId
      ? allMovements.filter((m) => m.productId === productId)
      : allMovements;

    if (fromDate) {
      filtered = filtered.filter((m) => {
        const slug = toCairoDateSlug(m.createdAt);
        return !slug || slug >= fromDate;
      });
    }
    if (toDate) {
      filtered = filtered.filter((m) => {
        const slug = toCairoDateSlug(m.createdAt);
        return !slug || slug <= toDate;
      });
    }

    const product = productId ? db.products.find((p) => p.id === productId) || null : null;
    const activeBatches = productId
      ? (db.inventoryBatches || []).filter(
          (b) => b.productId === productId && b.status === 'active' && b.remainingQty > 0
        )
      : [];

    const totalIn = r3(
      filtered.filter((m) => m.qtyDelta > 0).reduce((s, m) => s + m.qtyDelta, 0)
    );
    const totalOut = r3(
      filtered.filter((m) => m.qtyDelta < 0).reduce((s, m) => s + Math.abs(m.qtyDelta), 0)
    );

    return {
      settings: db.settings,
      product,
      summary: {
        movementsCount: filtered.length,
        totalIn,
        totalOut,
        netDelta: r3(totalIn - totalOut),
      },
      movements: params.includeAllForCsv ? filtered : filtered.slice(0, limit),
      activeBatches,
      parity,
    };
  }

  return withPostgresRetry('queryStockCardDirect', async () => {
    const configSlice = await ensureConfigRowExists(pgUrl);
    const sql = neon(pgUrl);

    const conditions: string[] = [];
    const queryParams: unknown[] = [];

    if (productId) {
      queryParams.push(productId);
      conditions.push(`product_id = $${queryParams.length}`);
    }
    if (fromDate) {
      queryParams.push(fromDate);
      conditions.push(`(created_at AT TIME ZONE 'Africa/Cairo')::date >= ($${queryParams.length}::date)`);
    }
    if (toDate) {
      queryParams.push(toDate);
      conditions.push(`(created_at AT TIME ZONE 'Africa/Cairo')::date <= ($${queryParams.length}::date)`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const mvLimitClause = params.includeAllForCsv ? '' : `LIMIT $${queryParams.length + 1}`;
    const mvQueryParams = params.includeAllForCsv ? queryParams : [...queryParams, limit];

    const txResults = await sql.transaction((txn) => {
      const queries = [
        // 0. Full-history SQL parity across ALL recorded movements (unlimited rows)
        txn.query(
          `SELECT sm.product_id,
                  p.name AS product_name,
                  ROUND(COALESCE(p.stock_kg, 0)::numeric, 3) AS product_stock_kg,
                  ROUND(COALESCE(SUM(sm.qty_delta), 0)::numeric, 3) AS ledger_sum
           FROM stock_movements sm
           INNER JOIN products p ON p.id = sm.product_id
           GROUP BY sm.product_id, p.name, p.stock_kg`
        ),
        // 1. Exact full-range totals (unlimited rows)
        txn.query(
          `SELECT COUNT(*)::int AS cnt,
                  ROUND(COALESCE(SUM(CASE WHEN qty_delta > 0 THEN qty_delta ELSE 0 END), 0)::numeric, 3) AS total_in,
                  ROUND(COALESCE(SUM(CASE WHEN qty_delta < 0 THEN ABS(qty_delta) ELSE 0 END), 0)::numeric, 3) AS total_out
           FROM stock_movements
           ${whereClause}`,
          queryParams
        ),
        // 2. Movement rows (paginated for JSON, unlimited for CSV)
        txn.query(
          `SELECT payload
           FROM stock_movements
           ${whereClause}
           ORDER BY created_at DESC
           ${mvLimitClause}`,
          mvQueryParams
        ),
      ];

      if (productId) {
        queries.push(
          txn.query(`SELECT payload FROM products WHERE id = $1 LIMIT 1`, [productId]),
          txn.query(
            `SELECT payload FROM inventory_batches
             WHERE product_id = $1 AND status = 'active' AND remaining_qty > 0
             ORDER BY expiry_date ASC NULLS LAST, received_at ASC`,
            [productId]
          )
        );
      }

      return queries;
    });

    const parityRows = Array.isArray(txResults[0]) ? (txResults[0] as any[]) : [];
    const mismatches: ReturnType<typeof verifyInventoryLedgerParity>['mismatches'] = [];
    for (const r of parityRows) {
      const ledgerSum = r3(Number(r.ledger_sum) || 0);
      const productStockKg = r3(Number(r.product_stock_kg) || 0);
      const diff = r3(productStockKg - ledgerSum);
      if (Math.abs(diff) > 0.002) {
        mismatches.push({
          productId: String(r.product_id || ''),
          productName: String(r.product_name || ''),
          ledgerSum,
          productStockKg,
          diff,
        });
      }
    }

    const summaryRow = (txResults[1] as any)?.[0] || {};
    const totalIn = r3(Number(summaryRow.total_in) || 0);
    const totalOut = r3(Number(summaryRow.total_out) || 0);
    const movementsCount = Number(summaryRow.cnt) || 0;
    const movements = mapPayloadRows<StockMovementRecord>(txResults[2]);

    const product =
      productId && Array.isArray(txResults[3]) && txResults[3].length > 0
        ? parseJsonPayload<Product>((txResults[3] as any)[0]?.payload)
        : null;
    const activeBatches =
      productId && Array.isArray(txResults[4])
        ? mapPayloadRows<InventoryBatchRecord>(txResults[4])
        : [];

    return {
      settings: configSlice.settings,
      product,
      summary: {
        movementsCount,
        totalIn,
        totalOut,
        netDelta: r3(totalIn - totalOut),
      },
      movements,
      activeBatches,
      parity: {
        ok: mismatches.length === 0,
        checkedProducts: parityRows.length,
        mismatches,
      },
    };
  });
}

/**
 * Direct Inventory + Roasting + 7-Day Rolling Orders Window (NEVER loads older historical orders).
 */
export async function queryInventoryAndVelocityDirect(): Promise<{
  products: Product[];
  adjustments: InventoryAdjustment[];
  roastingBatches: RoastingBatch[];
  recent7DayOrders: Order[];
  settings: StoreSettings;
}> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    return {
      products: db.products || [],
      adjustments: db.inventoryAdjustments || [],
      roastingBatches: db.roastingBatches || [],
      recent7DayOrders: db.orders || [],
      settings: db.settings,
    };
  }

  return withPostgresRetry('queryInventoryAndVelocityDirect', async () => {
    const configSlice = await ensureConfigRowExists(pgUrl);
    const sql = neon(pgUrl);
    const [prodRows, adjRows, rstRows, ord7dRows] = await sql.transaction((txn) => [
      txn.query(`SELECT payload FROM products ORDER BY id ASC`),
      txn.query(`SELECT payload FROM inventory_adjustments ORDER BY created_at DESC`),
      txn.query(`SELECT payload FROM roasting_batches ORDER BY created_at DESC`),
      txn.query(
        `SELECT payload FROM orders
         WHERE created_at >= NOW() - INTERVAL '8 days'
           AND status NOT IN ('cancelled', 'delivery_failed')
         ORDER BY created_at DESC`
      ),
    ]);

    return {
      products: mapPayloadRows<Product>(prodRows),
      adjustments: mapPayloadRows<InventoryAdjustment>(adjRows),
      roastingBatches: mapPayloadRows<RoastingBatch>(rstRows),
      recent7DayOrders: mapPayloadRows<Order>(ord7dRows),
      settings: configSlice.settings,
    };
  });
}
