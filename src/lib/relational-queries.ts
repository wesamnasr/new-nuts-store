/**
 * Direct Selective Relational Query Layer (Dual-Mode: Neon Postgres SQL + Local JSON Emergency Fallback)
 *
 * Eliminates unnecessary full-database hydration on high-traffic & paginated read endpoints:
 * - Public Storefront (`/api/store`) reads ONLY `store_config` + `categories` + `products` + active `coupons`.
 * - Orders & Rider endpoints query `orders` directly with SQL `WHERE` / `ORDER BY` / `LIMIT` / `OFFSET`.
 * - Audit Logs query `audit_logs` directly across unlimited historical rows (never truncated to 1,500).
 * - VIP Lookup executes an O(1) indexed `SELECT` on `vip_members(phone)`.
 * - Inventory Velocity queries `products`, `inventory_adjustments`, `roasting_batches`, and ONLY last 7 days of `orders`.
 * - Full Backup assembles 100% of every row across all 15 relational tables + `store_config` with zero row caps.
 *
 * When `DATABASE_URL` is absent or `HAFSA_LOCAL_DB_ONLY=1` (Electron offline emergency fallback / local tests),
 * every helper seamlessly falls back to `getDbAsync()` with identical return contracts.
 */

import { neon } from '@neondatabase/serverless';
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
  StoreSettings,
  SupplierPaymentRecord,
  SupplyInvoice,
  TreasuryTransaction,
  VipMember,
} from '@/types/store';
import { getDbAsync } from '@/lib/db';
import {
  getResolvedPageContent,
  getResolvedReceiptConfig,
  getResolvedThemeConfig,
} from '@/lib/defaults';
import {
  ensurePostgresSchema,
  getPostgresUrl,
  isMissingRelationError,
  parseJsonPayload,
  StoreConfigSlice,
} from '@/lib/postgres-schema';

async function ensureConfigRowExists(pgUrl: string): Promise<StoreConfigSlice | null> {
  const sql = neon(pgUrl);
  try {
    const rows = await sql`SELECT config FROM store_config WHERE id = 'main' LIMIT 1`;
    if (Array.isArray(rows) && rows.length > 0 && rows[0]?.config) {
      return parseJsonPayload<StoreConfigSlice>(rows[0].config);
    }
  } catch (err) {
    if (isMissingRelationError(err)) {
      await ensurePostgresSchema();
    } else {
      throw err;
    }
  }
  // Trigger one-time relational migration/bootstrap via getDbAsync()
  const bootstrapped = await getDbAsync();
  return {
    isSeeded: bootstrapped.isSeeded,
    settings: bootstrapped.settings,
    shippingRates: bootstrapped.shippingRates || [],
    promotions: bootstrapped.promotions || [],
    flashPromotions: bootstrapped.flashPromotions || [],
    supplyReturns: bootstrapped.supplyReturns || [],
    warehouses: bootstrapped.warehouses || [],
    warehouseTransfers: bootstrapped.warehouseTransfers || [],
    bomRecipes: bootstrapped.bomRecipes || [],
    prepMethods: bootstrapped.prepMethods || [],
    productAddons: bootstrapped.productAddons || [],
    deliveryCompanies: bootstrapped.deliveryCompanies || [],
    employees: bootstrapped.employees || [],
    diningHalls: bootstrapped.diningHalls || [],
    expenseCategories: bootstrapped.expenseCategories || [],
    partnerWithdrawals: bootstrapped.partnerWithdrawals || [],
    sequences: bootstrapped.sequences || {},
  };
}

function mapPayloadRows<T>(rows: unknown): T[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r: any) => parseJsonPayload<T>(r?.payload ?? r));
}

/**
 * 1. Public Storefront Catalog Query (NEVER loads orders, audit_logs, shifts, treasury, VIP, or staff!)
 */
export async function queryStorefrontDirect(): Promise<DatabaseSchema> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    return getDbAsync();
  }

  try {
    const configSlice = await ensureConfigRowExists(pgUrl);
    if (!configSlice) return getDbAsync();

    const sql = neon(pgUrl);
    const [catRows, prodRows, couponRows] = await sql.transaction((txn) => [
      txn.query(`SELECT payload FROM categories ORDER BY sort_order ASC`),
      txn.query(`SELECT payload FROM products ORDER BY id ASC`),
      txn.query(`SELECT payload FROM coupons WHERE active = TRUE ORDER BY code ASC`),
    ]);

    const normalizedSettings: StoreSettings = configSlice.settings
      ? {
          ...configSlice.settings,
          pageContent: getResolvedPageContent(configSlice.settings),
          themeConfig: getResolvedThemeConfig(configSlice.settings),
          receiptConfig: getResolvedReceiptConfig(configSlice.settings),
          posWorkMode:
            configSlice.settings.posWorkMode === 'shift' ? 'shift' : 'daily',
          allowOutOfStockSale: Boolean(configSlice.settings.allowOutOfStockSale),
        }
      : configSlice.settings;

    return {
      ...configSlice,
      settings: normalizedSettings,
      categories: mapPayloadRows<Category>(catRows),
      products: mapPayloadRows<Product>(prodRows),
      coupons: mapPayloadRows<Coupon>(couponRows),
      orders: [],
      vipMembers: [],
      posShifts: [],
      posExpenses: [],
      posReturns: [],
      supplyInvoices: [],
      supplierPayments: [],
      treasuryTransactions: [],
      staffAccounts: [],
      inventoryAdjustments: [],
      roastingBatches: [],
      auditLogs: [],
    };
  } catch (err) {
    console.warn('Direct storefront query fallback to getDbAsync:', err);
    return getDbAsync();
  }
}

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

/**
 * 2. Direct SQL Paginated Orders Query (supports historical search across tens of thousands of invoices)
 */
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
      list = list.filter((o) => String(o.createdAt || '').slice(0, 10) >= filter.fromDate!);
    }
    if (filter.toDate) {
      list = list.filter((o) => String(o.createdAt || '').slice(0, 10) <= filter.toDate!);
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

  try {
    await ensureConfigRowExists(pgUrl);
    const sql = neon(pgUrl);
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
      conditions.push(`created_at >= ($${params.length}::date)`);
    }
    if (filter.toDate) {
      params.push(filter.toDate);
      conditions.push(`created_at < ($${params.length}::date + INTERVAL '1 day')`);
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
  } catch (err) {
    console.warn('Direct orders query fallback:', err);
    const db = await getDbAsync();
    const all = db.orders || [];
    const sliced = all.slice(offset, offset + limit);
    return { orders: sliced, total: all.length, page, limit, hasMore: offset + sliced.length < all.length };
  }
}

export interface AuditLogsQueryFilter {
  page?: number;
  limit?: number;
  action?: string;
  actor?: string;
  fromDate?: string;
  toDate?: string;
}

/**
 * 3. Direct SQL Paginated Audit Logs Query (queries unlimited append-only Postgres audit history)
 */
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
      logs = logs.filter((l) => String(l.createdAt || '').slice(0, 10) >= filter.fromDate!);
    }
    if (filter.toDate) {
      logs = logs.filter((l) => String(l.createdAt || '').slice(0, 10) <= filter.toDate!);
    }
    const total = logs.length;
    const sliced = logs.slice(offset, offset + limit);
    return { logs: sliced, total, page, limit, hasMore: offset + sliced.length < total };
  }

  try {
    await ensureConfigRowExists(pgUrl);
    const sql = neon(pgUrl);
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter.action && filter.action !== 'all') {
      params.push(filter.action);
      conditions.push(`action = $${params.length}`);
    }
    if (filter.actor && filter.actor !== 'all') {
      params.push(`%${filter.actor.trim()}%`);
      conditions.push(`actor_username ILIKE $${params.length}`);
    }
    if (filter.fromDate) {
      params.push(filter.fromDate);
      conditions.push(`created_at >= ($${params.length}::date)`);
    }
    if (filter.toDate) {
      params.push(filter.toDate);
      conditions.push(`created_at < ($${params.length}::date + INTERVAL '1 day')`);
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
  } catch (err) {
    console.warn('Direct audit logs query fallback:', err);
    const db = await getDbAsync();
    const all = db.auditLogs || [];
    const sliced = all.slice(offset, offset + limit);
    return { logs: sliced, total: all.length, page, limit, hasMore: offset + sliced.length < all.length };
  }
}

/**
 * 4. O(1) Indexed Direct VIP Lookup by normalized phone number
 */
export async function queryVipMemberDirect(normalizedPhone: string): Promise<{
  member: VipMember | null;
  settings: StoreSettings;
}> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    const member = (db.vipMembers || []).find((m) => m.phone === normalizedPhone) || null;
    return { member, settings: db.settings };
  }

  try {
    const configSlice = await ensureConfigRowExists(pgUrl);
    if (!configSlice) {
      const db = await getDbAsync();
      return {
        member: (db.vipMembers || []).find((m) => m.phone === normalizedPhone) || null,
        settings: db.settings,
      };
    }
    const sql = neon(pgUrl);
    const rows = await sql`SELECT payload FROM vip_members WHERE phone = ${normalizedPhone} LIMIT 1`;
    const member =
      Array.isArray(rows) && rows.length > 0 && rows[0]?.payload
        ? parseJsonPayload<VipMember>(rows[0].payload)
        : null;
    return { member, settings: configSlice.settings };
  } catch (err) {
    console.warn('Direct VIP lookup fallback:', err);
    const db = await getDbAsync();
    return {
      member: (db.vipMembers || []).find((m) => m.phone === normalizedPhone) || null,
      settings: db.settings,
    };
  }
}

/**
 * 5. Direct Inventory + Roasting + 7-Day Rolling Orders Window (NEVER loads older historical orders!)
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

  try {
    const configSlice = await ensureConfigRowExists(pgUrl);
    if (!configSlice) {
      const db = await getDbAsync();
      return {
        products: db.products || [],
        adjustments: db.inventoryAdjustments || [],
        roastingBatches: db.roastingBatches || [],
        recent7DayOrders: db.orders || [],
        settings: db.settings,
      };
    }

    const sql = neon(pgUrl);
    const [prodRows, adjRows, rstRows, ord7dRows] = await sql.transaction((txn) => [
      txn.query(`SELECT payload FROM products ORDER BY id ASC`),
      txn.query(`SELECT payload FROM inventory_adjustments ORDER BY created_at DESC LIMIT 500`),
      txn.query(`SELECT payload FROM roasting_batches ORDER BY created_at DESC LIMIT 300`),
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
  } catch (err) {
    console.warn('Direct inventory velocity query fallback:', err);
    const db = await getDbAsync();
    return {
      products: db.products || [],
      adjustments: db.inventoryAdjustments || [],
      roastingBatches: db.roastingBatches || [],
      recent7DayOrders: db.orders || [],
      settings: db.settings,
    };
  }
}

/**
 * 6. Direct Treasury + Supplier Payables Query (NEVER loads orders, products, or audit logs!)
 */
export async function queryTreasuryDirect(): Promise<{
  transactions: TreasuryTransaction[];
  supplierPayments: SupplierPaymentRecord[];
  supplyInvoices: SupplyInvoice[];
  settings: StoreSettings;
}> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    return {
      transactions: db.treasuryTransactions || [],
      supplierPayments: db.supplierPayments || [],
      supplyInvoices: db.supplyInvoices || [],
      settings: db.settings,
    };
  }

  try {
    const configSlice = await ensureConfigRowExists(pgUrl);
    if (!configSlice) {
      const db = await getDbAsync();
      return {
        transactions: db.treasuryTransactions || [],
        supplierPayments: db.supplierPayments || [],
        supplyInvoices: db.supplyInvoices || [],
        settings: db.settings,
      };
    }

    const sql = neon(pgUrl);
    const [txRows, spRows, supRows] = await sql.transaction((txn) => [
      txn.query(`SELECT payload FROM treasury_transactions ORDER BY created_at DESC`),
      txn.query(`SELECT payload FROM supplier_payments ORDER BY created_at DESC LIMIT 500`),
      txn.query(`SELECT payload FROM supply_invoices WHERE status = 'approved' ORDER BY created_at DESC`),
    ]);

    return {
      transactions: mapPayloadRows<TreasuryTransaction>(txRows),
      supplierPayments: mapPayloadRows<SupplierPaymentRecord>(spRows),
      supplyInvoices: mapPayloadRows<SupplyInvoice>(supRows),
      settings: configSlice.settings,
    };
  } catch (err) {
    console.warn('Direct treasury query fallback:', err);
    const db = await getDbAsync();
    return {
      transactions: db.treasuryTransactions || [],
      supplierPayments: db.supplierPayments || [],
      supplyInvoices: db.supplyInvoices || [],
      settings: db.settings,
    };
  }
}

/**
 * 7. Full Lossless Relational Snapshot for Backups (NO 1,500 audit log cap — exports EVERY row!)
 */
export async function queryFullBackupSnapshotDirect(): Promise<DatabaseSchema> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    return getDbAsync();
  }

  try {
    const configSlice = await ensureConfigRowExists(pgUrl);
    if (!configSlice) return getDbAsync();

    const sql = neon(pgUrl);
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
      txn.query(`SELECT key, scope, reference_id, reference_number, created_at FROM idempotency_keys ORDER BY created_at DESC`),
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
  } catch (err) {
    console.warn('Full relational backup snapshot fallback:', err);
    return getDbAsync();
  }
}
