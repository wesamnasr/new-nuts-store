/**
 * Orders, Audit Logs & Full Lossless Backup Direct SQL Queries (`src/core/queries/orders.queries.ts`)
 *
 * Queries unlimited historical rows in PostgreSQL with zero in-memory caps and zero silent JSON fallbacks.
 */

import type {
  AuditLogEntry,
  Category,
  Coupon,
  DatabaseSchema,
  InventoryAdjustment,
  InventoryBatchRecord,
  JournalEntry,
  Order,
  PosExpense,
  PosReturnRecord,
  PosShift,
  Product,
  RoastingBatch,
  StaffAccount,
  StockMovementRecord,
  SupplierPaymentRecord,
  SupplyInvoice,
  TreasuryTransaction,
  VipMember,
} from '@/core/domain/types';
import { createSqlClient, getDbAsync, getPostgresUrl, withPostgresRetry } from '@/infra/db';
import { toCairoDateSlug } from '@/lib/cairo-time';
import { ensureConfigRowExists, mapPayloadRows } from './shared';

export interface OrdersQueryFilter {
  page?: number;
  limit?: number;
  source?: string;
  status?: string;
  search?: string;
  phone?: string;
  riderId?: string;
  fromDate?: string;
  toDate?: string;
}

export interface OrdersQueryResult {
  orders: Order[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export async function queryOrdersDirect(filter: OrdersQueryFilter = {}): Promise<OrdersQueryResult> {
  const page = Math.max(1, Math.floor(Number(filter.page) || 1));
  const limit = Math.min(500, Math.max(1, Math.floor(Number(filter.limit) || 200)));
  const offset = (page - 1) * limit;

  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    let list = Array.isArray(db.orders) ? db.orders : [];
    if (filter.source && filter.source !== 'all') {
      list = list.filter((o) => (o.orderSource || 'online') === filter.source);
    }
    if (filter.status && filter.status !== 'all') {
      list = list.filter((o) => o.status === filter.status);
    }
    if (filter.phone) {
      const cleanP = filter.phone.trim();
      list = list.filter((o) => String(o.customerPhone || '').includes(cleanP));
    }
    if (filter.riderId) {
      list = list.filter((o) => o.riderId === filter.riderId);
    }
    if (filter.fromDate) {
      list = list.filter((o) => {
        const slug = toCairoDateSlug(o.createdAt);
        return Boolean(slug && slug >= filter.fromDate!);
      });
    }
    if (filter.toDate) {
      list = list.filter((o) => {
        const slug = toCairoDateSlug(o.createdAt);
        return Boolean(slug && slug <= filter.toDate!);
      });
    }
    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim().toLowerCase();
      list = list.filter(
        (o) =>
          String(o.orderNumber || '').toLowerCase().includes(q) ||
          String(o.customerName || '').toLowerCase().includes(q) ||
          String(o.customerPhone || '').toLowerCase().includes(q)
      );
    }
    const total = list.length;
    const sliced = list.slice(offset, offset + limit);
    return { orders: sliced, total, page, limit, hasMore: offset + sliced.length < total };
  }

  return withPostgresRetry('queryOrdersDirect', async () => {
    await ensureConfigRowExists(pgUrl);
    const sql = createSqlClient(pgUrl);
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter.source && filter.source !== 'all') {
      params.push(filter.source);
      conditions.push(`order_source = $${params.length}`);
    }
    if (filter.status && filter.status !== 'all') {
      params.push(filter.status);
      conditions.push(`status = $${params.length}`);
    }
    if (filter.phone && filter.phone.trim()) {
      params.push(`%${filter.phone.trim()}%`);
      conditions.push(`customer_phone ILIKE $${params.length}`);
    }
    if (filter.riderId) {
      params.push(filter.riderId);
      conditions.push(`rider_id = $${params.length}`);
    }
    if (filter.fromDate) {
      params.push(filter.fromDate);
      conditions.push(`(created_at AT TIME ZONE 'Africa/Cairo')::date >= ($${params.length}::date)`);
    }
    if (filter.toDate) {
      params.push(filter.toDate);
      conditions.push(`(created_at AT TIME ZONE 'Africa/Cairo')::date <= ($${params.length}::date)`);
    }
    if (filter.search && filter.search.trim()) {
      params.push(`%${filter.search.trim()}%`);
      const idx = params.length;
      conditions.push(
        `(order_number ILIKE $${idx} OR customer_name ILIKE $${idx} OR customer_phone ILIKE $${idx})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const [countRows, dataRows] = await sql.transaction((txn) => [
      txn.query(`SELECT COUNT(*)::int AS total FROM orders ${whereClause}`, params),
      txn.query(
        `SELECT payload FROM orders ${whereClause} ORDER BY created_at DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      ),
    ]);

    const total = Number((countRows as any)?.[0]?.total) || 0;
    const orders = mapPayloadRows<Order>(dataRows);
    return { orders, total, page, limit, hasMore: offset + orders.length < total };
  });
}

export interface AuditLogsQueryFilter {
  page?: number;
  limit?: number;
  action?: string;
  actor?: string;
  fromDate?: string;
  toDate?: string;
}

export async function queryAuditLogsDirect(filter: AuditLogsQueryFilter = {}): Promise<{
  logs: AuditLogEntry[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}> {
  const page = Math.max(1, Math.floor(Number(filter.page) || 1));
  const limit = Math.min(500, Math.max(1, Math.floor(Number(filter.limit) || 150)));
  const offset = (page - 1) * limit;

  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    let logs = Array.isArray(db.auditLogs) ? db.auditLogs : [];
    if (filter.action && filter.action !== 'all') {
      logs = logs.filter((l) => l.action === filter.action);
    }
    if (filter.actor && filter.actor !== 'all') {
      const a = filter.actor.toLowerCase();
      logs = logs.filter(
        (l) =>
          String(l.actorUsername || '').toLowerCase().includes(a) ||
          String(l.actorDisplayName || '').toLowerCase().includes(a)
      );
    }
    if (filter.fromDate) {
      logs = logs.filter((l) => {
        const slug = toCairoDateSlug(l.createdAt);
        return Boolean(slug && slug >= filter.fromDate!);
      });
    }
    if (filter.toDate) {
      logs = logs.filter((l) => {
        const slug = toCairoDateSlug(l.createdAt);
        return Boolean(slug && slug <= filter.toDate!);
      });
    }
    const total = logs.length;
    const sliced = logs.slice(offset, offset + limit);
    return { logs: sliced, total, page, limit, hasMore: offset + sliced.length < total };
  }

  return withPostgresRetry('queryAuditLogsDirect', async () => {
    await ensureConfigRowExists(pgUrl);
    const sql = createSqlClient(pgUrl);
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter.action && filter.action !== 'all') {
      params.push(filter.action);
      conditions.push(`action = $${params.length}`);
    }
    if (filter.actor && filter.actor !== 'all') {
      params.push(`%${filter.actor.trim()}%`);
      const idx = params.length;
      conditions.push(
        `(actor_username ILIKE $${idx} OR COALESCE(payload->>'actorDisplayName', '') ILIKE $${idx})`
      );
    }
    if (filter.fromDate) {
      params.push(filter.fromDate);
      conditions.push(`(created_at AT TIME ZONE 'Africa/Cairo')::date >= ($${params.length}::date)`);
    }
    if (filter.toDate) {
      params.push(filter.toDate);
      conditions.push(`(created_at AT TIME ZONE 'Africa/Cairo')::date <= ($${params.length}::date)`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const [countRows, dataRows] = await sql.transaction((txn) => [
      txn.query(`SELECT COUNT(*)::int AS total FROM audit_logs ${whereClause}`, params),
      txn.query(
        `SELECT payload FROM audit_logs ${whereClause} ORDER BY created_at DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset]
      ),
    ]);

    const total = Number((countRows as any)?.[0]?.total) || 0;
    const logs = mapPayloadRows<AuditLogEntry>(dataRows);
    return { logs, total, page, limit, hasMore: offset + logs.length < total };
  });
}

/**
 * Full Lossless Relational Snapshot for Backups (ZERO row caps across all 22 tables).
 */
export async function queryFullBackupSnapshotDirect(): Promise<DatabaseSchema> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    return getDbAsync();
  }

  return withPostgresRetry('queryFullBackupSnapshotDirect', async () => {
    const configSlice = await ensureConfigRowExists(pgUrl);
    const sql = createSqlClient(pgUrl);
    const rows = await sql.transaction((txn) => [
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
      txn.query(`SELECT payload FROM audit_logs ORDER BY created_at DESC`),
      txn.query(`SELECT payload FROM stock_movements ORDER BY created_at DESC`),
      txn.query(`SELECT payload FROM inventory_batches ORDER BY received_at ASC`),
      txn.query(`SELECT payload FROM journal_entries ORDER BY created_at DESC`),
      txn.query(
        `SELECT key, scope, reference_id, reference_number, created_at FROM idempotency_keys ORDER BY created_at DESC`
      ),
    ]);

    const backupIdem: NonNullable<DatabaseSchema['idempotencyKeys']> = {};
    if (Array.isArray(rows[18])) {
      for (const r of rows[18] as any[]) {
        if (r?.key) {
          backupIdem[String(r.key)] = {
            scope: String(r.scope || 'pos_sale'),
            referenceId: String(r.reference_id || ''),
            referenceNumber: String(r.reference_number || ''),
            createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
          };
        }
      }
    }

    return {
      ...configSlice,
      staffAccounts: mapPayloadRows<StaffAccount>(rows[0]),
      categories: mapPayloadRows<Category>(rows[1]),
      products: mapPayloadRows<Product>(rows[2]),
      orders: mapPayloadRows<Order>(rows[3]),
      posShifts: mapPayloadRows<PosShift>(rows[4]),
      posExpenses: mapPayloadRows<PosExpense>(rows[5]),
      supplyInvoices: mapPayloadRows<SupplyInvoice>(rows[6]),
      supplierPayments: mapPayloadRows<SupplierPaymentRecord>(rows[7]),
      vipMembers: mapPayloadRows<VipMember>(rows[8]),
      coupons: mapPayloadRows<Coupon>(rows[9]),
      inventoryAdjustments: mapPayloadRows<InventoryAdjustment>(rows[10]),
      roastingBatches: mapPayloadRows<RoastingBatch>(rows[11]),
      posReturns: mapPayloadRows<PosReturnRecord>(rows[12]),
      treasuryTransactions: mapPayloadRows<TreasuryTransaction>(rows[13]),
      auditLogs: mapPayloadRows<AuditLogEntry>(rows[14]),
      stockMovements: mapPayloadRows<StockMovementRecord>(rows[15]),
      inventoryBatches: mapPayloadRows<InventoryBatchRecord>(rows[16]),
      journalEntries: mapPayloadRows<JournalEntry>(rows[17]),
      idempotencyKeys: backupIdem,
    };
  });
}
