import { neon, Pool, NeonQueryFunctionInTransaction } from '@neondatabase/serverless';
import type { DatabaseSchema } from '@/types/store';

export const RELATIONAL_TABLES = [
  'store_config',
  'staff_accounts',
  'categories',
  'products',
  'orders',
  'order_items',
  'pos_shifts',
  'pos_expenses',
  'supply_invoices',
  'supplier_payments',
  'vip_members',
  'coupons',
  'inventory_adjustments',
  'roasting_batches',
  'pos_returns',
  'treasury_transactions',
  'audit_logs',
  'stock_movements',
  'inventory_batches',
  'journal_entries',
  'journal_lines',
  'idempotency_keys',
] as const;

declare global {
  // eslint-disable-next-line no-var
  var __newNutsRelationalSchemaReady: boolean | undefined;
  // eslint-disable-next-line no-var
  var __newNutsSchemaInitPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __newNutsPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __newNutsPgPoolUrl: string | undefined;
}

export function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === '42P01' || code === '42703') return true;
  const msg = String((err as { message?: unknown }).message || '');
  return msg.includes('does not exist') || msg.includes('relation "');
}

export function getPostgresUrl(): string | undefined {
  if (process.env.HAFSA_LOCAL_DB_ONLY === '1') {
    return undefined;
  }
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.STORAGE_URL ||
    undefined
  );
}

/**
 * Per Neon Postgres architecture guidelines:
 * Use direct/unpooled connection string for schema DDL migrations when available,
 * and pooled (-pooler) connection string for normal serverless query/transaction traffic.
 */
export function getDirectPostgresUrl(): string | undefined {
  if (process.env.HAFSA_LOCAL_DB_ONLY === '1') {
    return undefined;
  }
  return (
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    getPostgresUrl()
  );
}

function getSharedNeonPool(pgUrl: string): Pool {
  if (globalThis.__newNutsPgPool && globalThis.__newNutsPgPoolUrl === pgUrl) {
    return globalThis.__newNutsPgPool;
  }
  if (globalThis.__newNutsPgPool) {
    globalThis.__newNutsPgPool.end().catch(() => {});
  }
  const pool = new Pool({
    connectionString: pgUrl,
    max: 4,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 1500,
  });
  pool.on('error', (err: Error) => {
    console.error('Neon Pool background error:', err?.message || err);
  });
  globalThis.__newNutsPgPool = pool;
  globalThis.__newNutsPgPoolUrl = pgUrl;
  return pool;
}

const SCHEMA_DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS store_config (
    id TEXT PRIMARY KEY,
    config JSONB NOT NULL,
    version BIGINT NOT NULL DEFAULT 1,
    migrated_from_blob BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS store_state (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    version BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  `ALTER TABLE store_state ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1`,
  `CREATE TABLE IF NOT EXISTS staff_accounts (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    phone TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    last_login_at TIMESTAMPTZ,
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_staff_role_active ON staff_accounts (role, active)`,
  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    payload JSONB NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    category_id TEXT NOT NULL,
    name TEXT NOT NULL,
    price_per_kg NUMERIC(12, 2),
    cost_per_kg NUMERIC(12, 2),
    stock_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
    in_stock BOOLEAN NOT NULL DEFAULT TRUE,
    show_online BOOLEAN NOT NULL DEFAULT TRUE,
    show_in_pos BOOLEAN NOT NULL DEFAULT TRUE,
    barcode TEXT,
    payload JSONB NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_products_cat_stock ON products (category_id, in_stock)`,
  `CREATE INDEX IF NOT EXISTS idx_products_stock_kg ON products (stock_kg)`,
  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    order_number TEXT NOT NULL,
    order_source TEXT NOT NULL DEFAULT 'online',
    status TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    cashier_id TEXT,
    cashier_name TEXT,
    rider_id TEXT,
    rider_name TEXT,
    shift_id TEXT,
    subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    raw_cost_total NUMERIC(12, 2),
    net_profit_egp NUMERIC(12, 2),
    payment_method TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_source_created ON orders (order_source, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_order_number ON orders (order_number)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_rider_status ON orders (rider_id, status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders (customer_phone)`,
  `CREATE TABLE IF NOT EXISTS pos_shifts (
    id TEXT PRIMARY KEY,
    shift_number TEXT NOT NULL,
    status TEXT NOT NULL,
    cashier_id TEXT,
    cashier_name TEXT NOT NULL,
    opening_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
    cash_sales_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    card_sales NUMERIC(12, 2) NOT NULL DEFAULT 0,
    expenses_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    expected_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
    actual_cash NUMERIC(12, 2),
    variance NUMERIC(12, 2),
    total_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shifts_status_opened ON pos_shifts (status, opened_at DESC)`,
  `CREATE TABLE IF NOT EXISTS pos_expenses (
    id TEXT PRIMARY KEY,
    shift_id TEXT,
    title TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    category TEXT NOT NULL,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS supply_invoices (
    id TEXT PRIMARY KEY,
    invoice_number TEXT NOT NULL,
    supplier_id TEXT NOT NULL,
    supplier_name TEXT NOT NULL,
    status TEXT NOT NULL,
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    reviewed_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_supply_status_created ON supply_invoices (status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_supply_supplier ON supply_invoices (supplier_id)`,
  `CREATE TABLE IF NOT EXISTS vip_members (
    phone TEXT PRIMARY KEY,
    customer_name TEXT,
    points_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_spent NUMERIC(12, 2) NOT NULL DEFAULT 0,
    orders_count INT NOT NULL DEFAULT 0,
    tier TEXT NOT NULL DEFAULT 'gold',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    discount_type TEXT NOT NULL,
    value NUMERIC(12, 2) NOT NULL,
    min_order_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    used_count INT NOT NULL DEFAULT 0,
    payload JSONB NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS inventory_adjustments (
    id TEXT PRIMARY KEY,
    adjustment_number TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    previous_stock_kg NUMERIC(12, 3) NOT NULL,
    new_stock_kg NUMERIC(12, 3) NOT NULL,
    difference_kg NUMERIC(12, 3) NOT NULL,
    unit_cost_per_kg NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_cost_impact NUMERIC(12, 2) NOT NULL DEFAULT 0,
    reason TEXT NOT NULL,
    adjusted_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_adj_product_created ON inventory_adjustments (product_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_adj_reason ON inventory_adjustments (reason)`,
  `CREATE TABLE IF NOT EXISTS pos_returns (
    id TEXT PRIMARY KEY,
    return_number TEXT NOT NULL,
    order_id TEXT NOT NULL,
    order_number TEXT NOT NULL,
    shift_id TEXT,
    register_id TEXT,
    refund_method TEXT NOT NULL,
    total_refund_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    processed_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pos_returns_order ON pos_returns (order_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS treasury_transactions (
    id TEXT PRIMARY KEY,
    tx_number TEXT NOT NULL,
    account_id TEXT NOT NULL,
    direction TEXT NOT NULL,
    category TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    reference_id TEXT,
    recorded_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_treasury_account_created ON treasury_transactions (account_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    actor_username TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    summary TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_action_created ON audit_logs (action, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_actor_created ON audit_logs (actor_username, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS roasting_batches (
    id TEXT PRIMARY KEY,
    batch_number TEXT NOT NULL,
    raw_product_id TEXT NOT NULL,
    roasted_product_id TEXT NOT NULL,
    raw_input_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
    roasted_output_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
    shrinkage_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
    shrinkage_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
    effective_roasted_cost_per_kg NUMERIC(12, 2) NOT NULL DEFAULT 0,
    performed_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_roasting_created_at ON roasting_batches (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS supplier_payments (
    id TEXT PRIMARY KEY,
    payment_number TEXT NOT NULL,
    supply_invoice_id TEXT NOT NULL,
    supplier_id TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    account_id TEXT NOT NULL,
    recorded_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_supplier_payments_inv ON supplier_payments (supply_invoice_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    order_number TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    weight_grams NUMERIC(12, 3) NOT NULL DEFAULT 0,
    quantity NUMERIC(12, 3) NOT NULL DEFAULT 1,
    unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    unit_cost_snapshot NUMERIC(12, 2) NOT NULL DEFAULT 0,
    line_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_order_items_product_created ON order_items (product_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY,
    movement_number TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    warehouse_id TEXT NOT NULL DEFAULT 'wh-pos',
    movement_type TEXT NOT NULL,
    qty_delta NUMERIC(12, 3) NOT NULL,
    balance_before NUMERIC(12, 3) NOT NULL,
    balance_after NUMERIC(12, 3) NOT NULL,
    unit_cost_wac NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_cost_value NUMERIC(12, 2) NOT NULL DEFAULT 0,
    reference_type TEXT NOT NULL,
    reference_id TEXT NOT NULL,
    batch_id TEXT,
    actor_username TEXT NOT NULL DEFAULT 'system',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stock_mv_product_created ON stock_movements (product_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_stock_mv_ref ON stock_movements (reference_type, reference_id)`,
  `CREATE TABLE IF NOT EXISTS inventory_batches (
    id TEXT PRIMARY KEY,
    batch_code TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    warehouse_id TEXT NOT NULL DEFAULT 'wh-pos',
    source_type TEXT NOT NULL,
    source_reference_id TEXT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    roasted_at TIMESTAMPTZ,
    expiry_date DATE,
    initial_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
    remaining_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
    unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_batches_prod_status ON inventory_batches (product_id, status, expiry_date ASC, received_at ASC)`,
  `CREATE TABLE IF NOT EXISTS journal_entries (
    id TEXT PRIMARY KEY,
    entry_number TEXT NOT NULL,
    entry_date DATE NOT NULL,
    reference_type TEXT NOT NULL,
    reference_id TEXT NOT NULL,
    description TEXT NOT NULL,
    total_debit NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_credit NUMERIC(12, 2) NOT NULL DEFAULT 0,
    posted_by TEXT NOT NULL DEFAULT 'system',
    reversed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL,
    CONSTRAINT chk_journal_balanced CHECK (ABS(total_debit - total_credit) <= 0.02)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_journal_date_created ON journal_entries (entry_date DESC, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_journal_ref ON journal_entries (reference_type, reference_id)`,
  `CREATE TABLE IF NOT EXISTS journal_lines (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_code TEXT NOT NULL,
    account_name TEXT NOT NULL,
    debit NUMERIC(12, 2) NOT NULL DEFAULT 0,
    credit NUMERIC(12, 2) NOT NULL DEFAULT 0,
    memo TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines (account_code)`,
  `CREATE TABLE IF NOT EXISTS idempotency_keys (
    key TEXT PRIMARY KEY,
    scope TEXT NOT NULL,
    reference_id TEXT NOT NULL,
    reference_number TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE SEQUENCE IF NOT EXISTS seq_pos_order_no START WITH 1 INCREMENT BY 1`,
  `CREATE SEQUENCE IF NOT EXISTS seq_web_order_no START WITH 1 INCREMENT BY 1`,
  `CREATE SEQUENCE IF NOT EXISTS seq_supply_inv_no START WITH 1 INCREMENT BY 1`,
  `CREATE SEQUENCE IF NOT EXISTS seq_return_no START WITH 1 INCREMENT BY 1`,
  `CREATE SEQUENCE IF NOT EXISTS seq_treasury_tx_no START WITH 1 INCREMENT BY 1`,
  `CREATE SEQUENCE IF NOT EXISTS seq_journal_no START WITH 1 INCREMENT BY 1`,
  `CREATE SEQUENCE IF NOT EXISTS seq_stock_move_no START WITH 1 INCREMENT BY 1`,
  `CREATE SEQUENCE IF NOT EXISTS seq_batch_no START WITH 1 INCREMENT BY 1`,
];

export async function ensurePostgresSchema(overrideUrl?: string): Promise<void> {
  if (globalThis.__newNutsRelationalSchemaReady) return;
  if (globalThis.__newNutsSchemaInitPromise) {
    await globalThis.__newNutsSchemaInitPromise;
    return;
  }
  const ddlUrl = overrideUrl || getDirectPostgresUrl();
  if (!ddlUrl) return;

  const initTask = (async () => {
    const sql = neon(ddlUrl);
    await sql.transaction((txn) => SCHEMA_DDL_STATEMENTS.map((stmt) => txn.query(stmt)));
    globalThis.__newNutsRelationalSchemaReady = true;
  })();

  globalThis.__newNutsSchemaInitPromise = initTask;
  try {
    await initTask;
  } finally {
    globalThis.__newNutsSchemaInitPromise = undefined;
  }
}

interface SqlStatementSpec {
  text: string;
  values: unknown[];
}

function diffTableRows<T>(
  nextList: T[],
  prevList: T[] | undefined,
  getKey: (item: T) => string
): {
  mode: 'full' | 'diff';
  allKeys: string[];
  removedKeys: string[];
  upsertRows: T[];
} {
  if (prevList === undefined) {
    return {
      mode: 'full',
      allKeys: nextList.map(getKey),
      removedKeys: [],
      upsertRows: nextList,
    };
  }

  const prevSerialized = new Map<string, string>();
  for (const item of prevList) {
    const k = getKey(item);
    if (k) prevSerialized.set(k, JSON.stringify(item));
  }

  const nextKeySet = new Set<string>();
  const upsertRows: T[] = [];
  for (const item of nextList) {
    const k = getKey(item);
    if (!k) continue;
    nextKeySet.add(k);
    const prevJson = prevSerialized.get(k);
    if (prevJson === undefined || prevJson !== JSON.stringify(item)) {
      upsertRows.push(item);
    }
  }

  const removedKeys: string[] = [];
  for (const prevKey of prevSerialized.keys()) {
    if (!nextKeySet.has(prevKey)) {
      removedKeys.push(prevKey);
    }
  }

  return {
    mode: 'diff',
    allKeys: [],
    removedKeys,
    upsertRows,
  };
}

function pushDeleteGuard(
  stmts: SqlStatementSpec[],
  tableName: string,
  pkColumn: string,
  diff: { mode: 'full' | 'diff'; allKeys: string[]; removedKeys: string[] }
): void {
  if (diff.mode === 'full') {
    stmts.push({
      text: `DELETE FROM ${tableName} WHERE NOT (${pkColumn} = ANY($1::text[]))`,
      values: [diff.allKeys],
    });
  } else if (diff.removedKeys.length > 0) {
    stmts.push({
      text: `DELETE FROM ${tableName} WHERE ${pkColumn} = ANY($1::text[])`,
      values: [diff.removedKeys],
    });
  }
}

export interface StoreConfigSlice {
  isSeeded?: boolean;
  settings: DatabaseSchema['settings'];
  shippingRates: DatabaseSchema['shippingRates'];
  promotions?: DatabaseSchema['promotions'];
  flashPromotions?: DatabaseSchema['flashPromotions'];
  supplyReturns?: DatabaseSchema['supplyReturns'];
  warehouses?: DatabaseSchema['warehouses'];
  warehouseTransfers?: DatabaseSchema['warehouseTransfers'];
  bomRecipes?: DatabaseSchema['bomRecipes'];
  prepMethods?: DatabaseSchema['prepMethods'];
  productAddons?: DatabaseSchema['productAddons'];
  deliveryCompanies?: DatabaseSchema['deliveryCompanies'];
  employees?: DatabaseSchema['employees'];
  diningHalls?: DatabaseSchema['diningHalls'];
  expenseCategories?: DatabaseSchema['expenseCategories'];
  partnerWithdrawals?: DatabaseSchema['partnerWithdrawals'];
  sequences?: DatabaseSchema['sequences'];
}

export function extractStoreConfigSlice(db: DatabaseSchema): StoreConfigSlice {
  return {
    isSeeded: db.isSeeded,
    settings: db.settings,
    shippingRates: db.shippingRates || [],
    promotions: db.promotions || [],
    flashPromotions: db.flashPromotions || [],
    supplyReturns: db.supplyReturns || [],
    warehouses: db.warehouses || [],
    warehouseTransfers: db.warehouseTransfers || [],
    bomRecipes: db.bomRecipes || [],
    prepMethods: db.prepMethods || [],
    productAddons: db.productAddons || [],
    deliveryCompanies: db.deliveryCompanies || [],
    employees: db.employees || [],
    diningHalls: db.diningHalls || [],
    expenseCategories: db.expenseCategories || [],
    partnerWithdrawals: db.partnerWithdrawals || [],
    sequences: db.sequences || {},
  };
}

export function buildRelationalSyncStatements(
  db: DatabaseSchema,
  nextVersion: number,
  expectedVersion?: number,
  previousDb?: DatabaseSchema
): SqlStatementSpec[] {
  const stmts: SqlStatementSpec[] = [];
  const nextConfigSlice = extractStoreConfigSlice(db);
  const serializedConfig = JSON.stringify(nextConfigSlice);
  const configUnchanged =
    previousDb !== undefined &&
    JSON.stringify(extractStoreConfigSlice(previousDb)) === serializedConfig;

  // 1. Authoritative lightweight config row & ACID optimistic version guard in store_config.
  // ZERO monolithic store_state JSONB blob writes: only ~20KB config metadata (or 8-byte version bump when config unchanged).
  if (typeof expectedVersion === 'number' && expectedVersion > 0) {
    if (configUnchanged) {
      stmts.push({
        text: `WITH updated AS (
                 UPDATE store_config
                 SET version = $1, updated_at = NOW()
                 WHERE id = 'main' AND version = $2
                 RETURNING version
               )
               SELECT COALESCE(
                 (SELECT version::text FROM updated LIMIT 1),
                 'HAFSA_VERSION_CONFLICT_' || $2::text
               )::int AS version_guard`,
        values: [nextVersion, expectedVersion],
      });
    } else {
      stmts.push({
        text: `WITH updated AS (
                 UPDATE store_config
                 SET config = $1::jsonb, version = $2, updated_at = NOW()
                 WHERE id = 'main' AND version = $3
                 RETURNING version
               )
               SELECT COALESCE(
                 (SELECT version::text FROM updated LIMIT 1),
                 'HAFSA_VERSION_CONFLICT_' || $3::text
               )::int AS version_guard`,
        values: [serializedConfig, nextVersion, expectedVersion],
      });
    }
  } else {
    stmts.push({
      text: `INSERT INTO store_config (id, config, version, migrated_from_blob, updated_at)
             VALUES ('main', $1::jsonb, $2, TRUE, NOW())
             ON CONFLICT (id) DO UPDATE
             SET config = EXCLUDED.config,
                 version = EXCLUDED.version,
                 migrated_from_blob = TRUE,
                 updated_at = NOW()`,
      values: [serializedConfig, nextVersion],
    });
  }

  // 2. staff_accounts
  const staffList = Array.isArray(db.staffAccounts) ? db.staffAccounts : [];
  const prevStaff = previousDb ? (Array.isArray(previousDb.staffAccounts) ? previousDb.staffAccounts : []) : undefined;
  const staffDiff = diffTableRows(staffList, prevStaff, (s) => s.id);
  pushDeleteGuard(stmts, 'staff_accounts', 'id', staffDiff);
  if (staffDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO staff_accounts (
               id, username, display_name, role, password_hash, active, is_primary,
               phone, notes, created_at, updated_at, last_login_at, payload
             )
             SELECT
               elem->>'id',
               LOWER(TRIM(elem->>'username')),
               COALESCE(elem->>'displayName', elem->>'username'),
               COALESCE(elem->>'role', 'cashier'),
               elem->>'passwordHash',
               COALESCE((elem->>'active')::boolean, TRUE),
               COALESCE((elem->>'isPrimary')::boolean, FALSE),
               elem->>'phone',
               elem->>'notes',
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               COALESCE(NULLIF(elem->>'updatedAt', '')::timestamptz, NOW()),
               NULLIF(elem->>'lastLoginAt', '')::timestamptz,
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               username = EXCLUDED.username,
               display_name = EXCLUDED.display_name,
               role = EXCLUDED.role,
               password_hash = EXCLUDED.password_hash,
               active = EXCLUDED.active,
               is_primary = EXCLUDED.is_primary,
               phone = EXCLUDED.phone,
               notes = EXCLUDED.notes,
               updated_at = EXCLUDED.updated_at,
               last_login_at = EXCLUDED.last_login_at,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(staffDiff.upsertRows)],
    });
  }

  // 3. categories
  const categoryList = (Array.isArray(db.categories) ? db.categories : []).map((c, idx) => ({
    ...c,
    __sortOrder: idx,
  }));
  const prevCategoryList = previousDb
    ? (Array.isArray(previousDb.categories) ? previousDb.categories : []).map((c, idx) => ({
        ...c,
        __sortOrder: idx,
      }))
    : undefined;
  const catDiff = diffTableRows(categoryList, prevCategoryList, (c) => c.id);
  pushDeleteGuard(stmts, 'categories', 'id', catDiff);
  if (catDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO categories (id, slug, name, sort_order, payload, updated_at)
             SELECT
               elem->>'id',
               COALESCE(elem->>'slug', elem->>'id'),
               COALESCE(elem->>'name', ''),
               COALESCE((elem->>'__sortOrder')::int, 0),
               elem - '__sortOrder',
               NOW()
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               slug = EXCLUDED.slug,
               name = EXCLUDED.name,
               sort_order = EXCLUDED.sort_order,
               payload = EXCLUDED.payload,
               updated_at = NOW()`,
      values: [JSON.stringify(catDiff.upsertRows)],
    });
  }

  // 4. products
  const productList = Array.isArray(db.products) ? db.products : [];
  const prevProducts = previousDb ? (Array.isArray(previousDb.products) ? previousDb.products : []) : undefined;
  const prodDiff = diffTableRows(productList, prevProducts, (p) => p.id);
  pushDeleteGuard(stmts, 'products', 'id', prodDiff);
  if (prodDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO products (
               id, slug, category_id, name, price_per_kg, cost_per_kg, stock_kg,
               in_stock, show_online, show_in_pos, barcode, payload, updated_at
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'slug', elem->>'id'),
               COALESCE(elem->>'categoryId', 'cat-luxury-nuts'),
               COALESCE(elem->>'name', ''),
               NULLIF(elem->>'pricePerKg', '')::numeric,
               NULLIF(elem->>'costPerKg', '')::numeric,
               COALESCE(NULLIF(elem->>'stockKg', '')::numeric, 0),
               COALESCE((elem->>'inStock')::boolean, TRUE),
               COALESCE((elem->>'showOnline')::boolean, TRUE),
               COALESCE((elem->>'showInPos')::boolean, TRUE),
               elem->>'barcode',
               elem,
               NOW()
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               slug = EXCLUDED.slug,
               category_id = EXCLUDED.category_id,
               name = EXCLUDED.name,
               price_per_kg = EXCLUDED.price_per_kg,
               cost_per_kg = EXCLUDED.cost_per_kg,
               stock_kg = EXCLUDED.stock_kg,
               in_stock = EXCLUDED.in_stock,
               show_online = EXCLUDED.show_online,
               show_in_pos = EXCLUDED.show_in_pos,
               barcode = EXCLUDED.barcode,
               payload = EXCLUDED.payload,
               updated_at = NOW()`,
      values: [JSON.stringify(prodDiff.upsertRows)],
    });
  }

  // 5. orders
  const orderList = Array.isArray(db.orders) ? db.orders : [];
  const prevOrders = previousDb ? (Array.isArray(previousDb.orders) ? previousDb.orders : []) : undefined;
  const orderDiff = diffTableRows(orderList, prevOrders, (o) => o.id);
  pushDeleteGuard(stmts, 'orders', 'id', orderDiff);
  if (orderDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO orders (
               id, order_number, order_source, status, customer_name, customer_phone,
               cashier_id, cashier_name, rider_id, rider_name, shift_id,
               subtotal, total, raw_cost_total, net_profit_egp, payment_method, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'orderNumber', elem->>'id'),
               COALESCE(elem->>'orderSource', CASE WHEN (elem->>'orderNumber') LIKE 'POS-%' THEN 'pos' ELSE 'online' END),
               COALESCE(elem->>'status', 'pending'),
               COALESCE(elem->>'customerName', ''),
               COALESCE(elem->>'customerPhone', ''),
               elem->>'cashierId',
               elem->>'cashierName',
               elem->>'riderId',
               elem->>'riderName',
               elem->>'shiftId',
               COALESCE(NULLIF(elem->>'subtotal', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'total', '')::numeric, 0),
               NULLIF(elem->>'rawCostTotal', '')::numeric,
               NULLIF(elem->>'netProfitEgp', '')::numeric,
               COALESCE(elem->>'paymentMethod', 'cod'),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               order_number = EXCLUDED.order_number,
               order_source = EXCLUDED.order_source,
               status = EXCLUDED.status,
               customer_name = EXCLUDED.customer_name,
               customer_phone = EXCLUDED.customer_phone,
               cashier_id = EXCLUDED.cashier_id,
               cashier_name = EXCLUDED.cashier_name,
               rider_id = EXCLUDED.rider_id,
               rider_name = EXCLUDED.rider_name,
               shift_id = EXCLUDED.shift_id,
               subtotal = EXCLUDED.subtotal,
               total = EXCLUDED.total,
               raw_cost_total = EXCLUDED.raw_cost_total,
               net_profit_egp = EXCLUDED.net_profit_egp,
               payment_method = EXCLUDED.payment_method,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(orderDiff.upsertRows)],
    });
  }

  // 6. pos_shifts
  const shiftList = Array.isArray(db.posShifts) ? db.posShifts : [];
  const prevShifts = previousDb ? (Array.isArray(previousDb.posShifts) ? previousDb.posShifts : []) : undefined;
  const shiftDiff = diffTableRows(shiftList, prevShifts, (s) => s.id);
  pushDeleteGuard(stmts, 'pos_shifts', 'id', shiftDiff);
  if (shiftDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO pos_shifts (
               id, shift_number, status, cashier_id, cashier_name,
               opening_cash, cash_sales_total, card_sales, expenses_total,
               expected_cash, actual_cash, variance, total_revenue,
               opened_at, closed_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'shiftNumber', elem->>'id'),
               COALESCE(elem->>'status', 'open'),
               elem->>'cashierId',
               COALESCE(elem->>'cashierName', 'كاشير الفرع'),
               COALESCE(NULLIF(elem->>'openingCash', '')::numeric, NULLIF(elem->>'startingCash', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'cashSalesTotal', '')::numeric, NULLIF(elem->>'cashSales', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'cardSales', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'expensesTotal', '')::numeric, NULLIF(elem->>'expenses', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'expectedCashInDrawer', '')::numeric, NULLIF(elem->>'expectedCash', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'actualClosingCash', '')::numeric, NULLIF(elem->>'actualCash', '')::numeric),
               COALESCE(NULLIF(elem->>'variance', '')::numeric, NULLIF(elem->>'cashDifference', '')::numeric),
               COALESCE(NULLIF(elem->>'totalRevenue', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'openedAt', '')::timestamptz, NULLIF(elem->>'startTime', '')::timestamptz, NOW()),
               COALESCE(NULLIF(elem->>'closedAt', '')::timestamptz, NULLIF(elem->>'endTime', '')::timestamptz),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               status = EXCLUDED.status,
               cashier_id = EXCLUDED.cashier_id,
               cashier_name = EXCLUDED.cashier_name,
               opening_cash = EXCLUDED.opening_cash,
               cash_sales_total = EXCLUDED.cash_sales_total,
               card_sales = EXCLUDED.card_sales,
               expenses_total = EXCLUDED.expenses_total,
               expected_cash = EXCLUDED.expected_cash,
               actual_cash = EXCLUDED.actual_cash,
               variance = EXCLUDED.variance,
               total_revenue = EXCLUDED.total_revenue,
               closed_at = EXCLUDED.closed_at,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(shiftDiff.upsertRows)],
    });
  }

  // 7. pos_expenses
  const expenseList = Array.isArray(db.posExpenses) ? db.posExpenses : [];
  const prevExpenses = previousDb ? (Array.isArray(previousDb.posExpenses) ? previousDb.posExpenses : []) : undefined;
  const expenseDiff = diffTableRows(expenseList, prevExpenses, (e) => e.id);
  pushDeleteGuard(stmts, 'pos_expenses', 'id', expenseDiff);
  if (expenseDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO pos_expenses (
               id, shift_id, title, amount, category, created_by, created_at, payload
             )
             SELECT
               elem->>'id',
               elem->>'shiftId',
               COALESCE(elem->>'title', ''),
               COALESCE(NULLIF(elem->>'amount', '')::numeric, 0),
               COALESCE(elem->>'category', 'other'),
               elem->>'createdBy',
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               shift_id = EXCLUDED.shift_id,
               title = EXCLUDED.title,
               amount = EXCLUDED.amount,
               category = EXCLUDED.category,
               created_by = EXCLUDED.created_by,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(expenseDiff.upsertRows)],
    });
  }

  // 8. supply_invoices
  const supplyList = Array.isArray(db.supplyInvoices) ? db.supplyInvoices : [];
  const prevSupply = previousDb ? (Array.isArray(previousDb.supplyInvoices) ? previousDb.supplyInvoices : []) : undefined;
  const supplyDiff = diffTableRows(supplyList, prevSupply, (inv) => inv.id);
  pushDeleteGuard(stmts, 'supply_invoices', 'id', supplyDiff);
  if (supplyDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO supply_invoices (
               id, invoice_number, supplier_id, supplier_name, status,
               total_amount, reviewed_by, created_at, reviewed_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'invoiceNumber', elem->>'id'),
               COALESCE(elem->>'supplierId', 'sup'),
               COALESCE(elem->>'supplierName', ''),
               COALESCE(elem->>'status', 'pending'),
               COALESCE(NULLIF(elem->>'totalAmount', '')::numeric, 0),
               elem->>'reviewedBy',
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               NULLIF(elem->>'reviewedAt', '')::timestamptz,
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               status = EXCLUDED.status,
               total_amount = EXCLUDED.total_amount,
               reviewed_by = EXCLUDED.reviewed_by,
               reviewed_at = EXCLUDED.reviewed_at,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(supplyDiff.upsertRows)],
    });
  }

  // 9. vip_members (deduplicated by phone)
  const dedupeVip = (list: DatabaseSchema['vipMembers']) => {
    const raw = Array.isArray(list) ? list : [];
    const seen = new Set<string>();
    return raw.filter((m) => {
      if (!m?.phone || seen.has(m.phone)) return false;
      seen.add(m.phone);
      return true;
    });
  };
  const vipList = dedupeVip(db.vipMembers);
  const prevVipList = previousDb ? dedupeVip(previousDb.vipMembers) : undefined;
  const vipDiff = diffTableRows(vipList, prevVipList, (m) => m.phone);
  pushDeleteGuard(stmts, 'vip_members', 'phone', vipDiff);
  if (vipDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO vip_members (
               phone, customer_name, points_balance, total_spent, orders_count, tier, joined_at, payload
             )
             SELECT
               elem->>'phone',
               COALESCE(elem->>'customerName', elem->>'name', ''),
               COALESCE(NULLIF(elem->>'pointsBalance', '')::numeric, NULLIF(elem->>'walletBalance', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'totalSpent', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'ordersCount', '')::int, 0),
               COALESCE(elem->>'tier', 'gold'),
               COALESCE(NULLIF(elem->>'joinedAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (phone) DO UPDATE SET
               customer_name = EXCLUDED.customer_name,
               points_balance = EXCLUDED.points_balance,
               total_spent = EXCLUDED.total_spent,
               orders_count = EXCLUDED.orders_count,
               tier = EXCLUDED.tier,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(vipDiff.upsertRows)],
    });
  }

  // 10. coupons
  const couponList = Array.isArray(db.coupons) ? db.coupons : [];
  const prevCoupons = previousDb ? (Array.isArray(previousDb.coupons) ? previousDb.coupons : []) : undefined;
  const couponDiff = diffTableRows(couponList, prevCoupons, (c) => c.id);
  pushDeleteGuard(stmts, 'coupons', 'id', couponDiff);
  if (couponDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO coupons (
               id, code, discount_type, value, min_order_amount, active, used_count, payload
             )
             SELECT
               elem->>'id',
               UPPER(TRIM(elem->>'code')),
               COALESCE(elem->>'discountType', 'percentage'),
               COALESCE(NULLIF(elem->>'value', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'minOrderAmount', '')::numeric, 0),
               COALESCE((elem->>'active')::boolean, TRUE),
               COALESCE(NULLIF(elem->>'usedCount', '')::int, 0),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               code = EXCLUDED.code,
               discount_type = EXCLUDED.discount_type,
               value = EXCLUDED.value,
               min_order_amount = EXCLUDED.min_order_amount,
               active = EXCLUDED.active,
               used_count = EXCLUDED.used_count,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(couponDiff.upsertRows)],
    });
  }

  // 11. inventory_adjustments
  const adjustmentList = Array.isArray(db.inventoryAdjustments) ? db.inventoryAdjustments : [];
  const prevAdjustments = previousDb
    ? (Array.isArray(previousDb.inventoryAdjustments) ? previousDb.inventoryAdjustments : [])
    : undefined;
  const adjustmentDiff = diffTableRows(adjustmentList, prevAdjustments, (a) => a.id);
  if (adjustmentDiff.mode === 'full') {
    stmts.push({
      text: `DELETE FROM inventory_adjustments WHERE NOT (id = ANY($1::text[]))`,
      values: [adjustmentDiff.allKeys],
    });
  } else if (adjustmentDiff.removedKeys.length > 0) {
    stmts.push({
      text: `DELETE FROM inventory_adjustments WHERE id = ANY($1::text[])`,
      values: [adjustmentDiff.removedKeys],
    });
  }
  if (adjustmentDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO inventory_adjustments (
               id, adjustment_number, product_id, product_name,
               previous_stock_kg, new_stock_kg, difference_kg,
               unit_cost_per_kg, total_cost_impact, reason,
               adjusted_by, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'adjustmentNumber', elem->>'id'),
               COALESCE(elem->>'productId', ''),
               COALESCE(elem->>'productName', ''),
               COALESCE(NULLIF(elem->>'previousStockKg', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'newStockKg', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'differenceKg', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'unitCostPerKg', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'totalCostImpact', '')::numeric, 0),
               COALESCE(elem->>'reason', 'correction'),
               COALESCE(elem->>'adjustedBy', 'الإدارة'),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               adjustment_number = EXCLUDED.adjustment_number,
               product_id = EXCLUDED.product_id,
               product_name = EXCLUDED.product_name,
               previous_stock_kg = EXCLUDED.previous_stock_kg,
               new_stock_kg = EXCLUDED.new_stock_kg,
               difference_kg = EXCLUDED.difference_kg,
               unit_cost_per_kg = EXCLUDED.unit_cost_per_kg,
               total_cost_impact = EXCLUDED.total_cost_impact,
               reason = EXCLUDED.reason,
               adjusted_by = EXCLUDED.adjusted_by,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(adjustmentDiff.upsertRows)],
    });
  }

  // 12. pos_returns
  const returnsList = Array.isArray(db.posReturns) ? db.posReturns : [];
  const prevReturns = previousDb ? (Array.isArray(previousDb.posReturns) ? previousDb.posReturns : []) : undefined;
  const returnsDiff = diffTableRows(returnsList, prevReturns, (r) => r.id);
  pushDeleteGuard(stmts, 'pos_returns', 'id', returnsDiff);
  if (returnsDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO pos_returns (
               id, return_number, order_id, order_number, shift_id, register_id,
               refund_method, total_refund_amount, processed_by, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'returnNumber', elem->>'id'),
               COALESCE(elem->>'orderId', ''),
               COALESCE(elem->>'orderNumber', ''),
               elem->>'shiftId',
               elem->>'registerId',
               COALESCE(elem->>'refundMethod', 'cash'),
               COALESCE(NULLIF(elem->>'totalRefundAmount', '')::numeric, 0),
               COALESCE(elem->>'processedBy', 'كاشير الفرع'),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               refund_method = EXCLUDED.refund_method,
               total_refund_amount = EXCLUDED.total_refund_amount,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(returnsDiff.upsertRows)],
    });
  }

  // 13. treasury_transactions
  const treasuryList = Array.isArray(db.treasuryTransactions) ? db.treasuryTransactions : [];
  const prevTreasury = previousDb
    ? (Array.isArray(previousDb.treasuryTransactions) ? previousDb.treasuryTransactions : [])
    : undefined;
  const treasuryDiff = diffTableRows(treasuryList, prevTreasury, (t) => t.id);
  pushDeleteGuard(stmts, 'treasury_transactions', 'id', treasuryDiff);
  if (treasuryDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO treasury_transactions (
               id, tx_number, account_id, direction, category,
               amount, reference_id, recorded_by, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'txNumber', elem->>'id'),
               COALESCE(elem->>'accountId', 'main_safe'),
               COALESCE(elem->>'direction', 'in'),
               COALESCE(elem->>'category', 'shift_close'),
               COALESCE(NULLIF(elem->>'amount', '')::numeric, 0),
               elem->>'referenceId',
               COALESCE(elem->>'recordedBy', 'الإدارة'),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               amount = EXCLUDED.amount,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(treasuryDiff.upsertRows)],
    });
  }

  // 14. audit_logs (immutable append-only in Postgres — never delete aged-out logs)
  const auditList = Array.isArray(db.auditLogs) ? db.auditLogs : [];
  const prevAudit = previousDb ? (Array.isArray(previousDb.auditLogs) ? previousDb.auditLogs : []) : undefined;
  const auditDiff = diffTableRows(auditList, prevAudit, (l) => l.id);
  if (auditDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO audit_logs (
               id, action, actor_username, actor_role, target_type,
               target_id, summary, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'action', 'settings_update'),
               COALESCE(elem->>'actorUsername', 'system'),
               COALESCE(elem->>'actorRole', 'super_admin'),
               COALESCE(elem->>'targetType', 'system'),
               elem->>'targetId',
               COALESCE(elem->>'summary', ''),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO NOTHING`,
      values: [JSON.stringify(auditDiff.upsertRows)],
    });
  }

  // 15. roasting_batches
  const roastingList = Array.isArray(db.roastingBatches) ? db.roastingBatches : [];
  const prevRoasting = previousDb
    ? (Array.isArray(previousDb.roastingBatches) ? previousDb.roastingBatches : [])
    : undefined;
  const roastingDiff = diffTableRows(roastingList, prevRoasting, (r) => r.id);
  pushDeleteGuard(stmts, 'roasting_batches', 'id', roastingDiff);
  if (roastingDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO roasting_batches (
               id, batch_number, raw_product_id, roasted_product_id,
               raw_input_kg, roasted_output_kg, shrinkage_kg, shrinkage_percent,
               effective_roasted_cost_per_kg, performed_by, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'batchNumber', elem->>'id'),
               COALESCE(elem->>'rawProductId', ''),
               COALESCE(elem->>'roastedProductId', ''),
               COALESCE(NULLIF(elem->>'rawInputKg', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'roastedOutputKg', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'shrinkageKg', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'shrinkagePercent', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'effectiveRoastedCostPerKg', '')::numeric, 0),
               COALESCE(elem->>'performedBy', 'الإدارة'),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(roastingDiff.upsertRows)],
    });
  }

  // 16. supplier_payments
  const spList = Array.isArray(db.supplierPayments) ? db.supplierPayments : [];
  const prevSp = previousDb
    ? (Array.isArray(previousDb.supplierPayments) ? previousDb.supplierPayments : [])
    : undefined;
  const spDiff = diffTableRows(spList, prevSp, (p) => p.id);
  pushDeleteGuard(stmts, 'supplier_payments', 'id', spDiff);
  if (spDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO supplier_payments (
               id, payment_number, supply_invoice_id, supplier_id,
               amount, account_id, recorded_by, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'paymentNumber', elem->>'id'),
               COALESCE(elem->>'supplyInvoiceId', ''),
               COALESCE(elem->>'supplierId', ''),
               COALESCE(NULLIF(elem->>'amount', '')::numeric, 0),
               COALESCE(elem->>'accountId', 'main_safe'),
               COALESCE(elem->>'recordedBy', 'الإدارة'),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               amount = EXCLUDED.amount,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(spDiff.upsertRows)],
    });
  }

  // 17. stock_movements (append-only immutable inventory ledger; purge only on explicit full reset)
  const smList = Array.isArray(db.stockMovements) ? db.stockMovements : [];
  const prevSm = previousDb
    ? (Array.isArray(previousDb.stockMovements) ? previousDb.stockMovements : [])
    : undefined;
  const smDiff = diffTableRows(smList, prevSm, (m) => m.id);
  if (smList.length === 0 && (prevSm?.length || 0) > 0) {
    stmts.push({ text: `DELETE FROM stock_movements`, values: [] });
  }
  if (smDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO stock_movements (
               id, movement_number, product_id, product_name, warehouse_id, movement_type,
               qty_delta, balance_before, balance_after, unit_cost_wac, total_cost_value,
               reference_type, reference_id, batch_id, actor_username, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'movementNumber', elem->>'id'),
               COALESCE(elem->>'productId', ''),
               COALESCE(elem->>'productName', ''),
               COALESCE(elem->>'warehouseId', 'wh-pos'),
               COALESCE(elem->>'movementType', 'stock_adjustment'),
               COALESCE(NULLIF(elem->>'qtyDelta', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'balanceBefore', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'balanceAfter', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'unitCostWac', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'totalCostValue', '')::numeric, 0),
               COALESCE(elem->>'referenceType', 'system'),
               COALESCE(elem->>'referenceId', ''),
               elem->>'batchId',
               COALESCE(elem->>'actorUsername', 'system'),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO NOTHING`,
      values: [JSON.stringify(smDiff.upsertRows)],
    });
  }

  // 18. inventory_batches (FEFO lots & expiry tracking)
  const batchList = Array.isArray(db.inventoryBatches) ? db.inventoryBatches : [];
  const prevBatches = previousDb
    ? (Array.isArray(previousDb.inventoryBatches) ? previousDb.inventoryBatches : [])
    : undefined;
  const batchDiff = diffTableRows(batchList, prevBatches, (b) => b.id);
  pushDeleteGuard(stmts, 'inventory_batches', 'id', batchDiff);
  if (batchDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO inventory_batches (
               id, batch_code, product_id, product_name, warehouse_id, source_type,
               source_reference_id, received_at, roasted_at, expiry_date,
               initial_qty, remaining_qty, unit_cost, status, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'batchCode', elem->>'id'),
               COALESCE(elem->>'productId', ''),
               COALESCE(elem->>'productName', ''),
               COALESCE(elem->>'warehouseId', 'wh-pos'),
               COALESCE(elem->>'sourceType', 'supply'),
               COALESCE(elem->>'sourceReferenceId', ''),
               COALESCE(NULLIF(elem->>'receivedAt', '')::timestamptz, NOW()),
               NULLIF(elem->>'roastedAt', '')::timestamptz,
               NULLIF(elem->>'expiryDate', '')::date,
               COALESCE(NULLIF(elem->>'initialQty', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'remainingQty', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'unitCost', '')::numeric, 0),
               COALESCE(elem->>'status', 'active'),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               remaining_qty = EXCLUDED.remaining_qty,
               status = EXCLUDED.status,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(batchDiff.upsertRows)],
    });
  }

  // 19. journal_entries & 20. journal_lines (double-entry accounting ledger; purge only on explicit full reset)
  const jeList = Array.isArray(db.journalEntries) ? db.journalEntries : [];
  const prevJe = previousDb
    ? (Array.isArray(previousDb.journalEntries) ? previousDb.journalEntries : [])
    : undefined;
  const jeDiff = diffTableRows(jeList, prevJe, (e) => e.id);
  if (jeList.length === 0 && (prevJe?.length || 0) > 0) {
    stmts.push({ text: `DELETE FROM journal_entries`, values: [] });
  }
  if (jeDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO journal_entries (
               id, entry_number, entry_date, reference_type, reference_id,
               description, total_debit, total_credit, posted_by, reversed, created_at, payload
             )
             SELECT
               elem->>'id',
               COALESCE(elem->>'entryNumber', elem->>'id'),
               COALESCE(NULLIF(elem->>'entryDate', '')::date, CURRENT_DATE),
               COALESCE(elem->>'referenceType', 'manual'),
               COALESCE(elem->>'referenceId', ''),
               COALESCE(elem->>'description', ''),
               COALESCE(NULLIF(elem->>'totalDebit', '')::numeric, 0),
               COALESCE(NULLIF(elem->>'totalCredit', '')::numeric, 0),
               COALESCE(elem->>'postedBy', 'system'),
               COALESCE((elem->>'reversed')::boolean, FALSE),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW()),
               elem
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (id) DO UPDATE SET
               reversed = EXCLUDED.reversed,
               payload = EXCLUDED.payload`,
      values: [JSON.stringify(jeDiff.upsertRows)],
    });
    const flatLines = jeDiff.upsertRows.flatMap((entry) =>
      (entry.lines || []).map((ln, idx) => ({
        id: `${entry.id}-ln-${idx + 1}`,
        entryId: entry.id,
        accountCode: ln.accountCode,
        accountName: ln.accountName,
        debit: ln.debit,
        credit: ln.credit,
        memo: ln.memo || null,
      }))
    );
    if (flatLines.length > 0) {
      stmts.push({
        text: `INSERT INTO journal_lines (id, entry_id, account_code, account_name, debit, credit, memo)
               SELECT
                 elem->>'id',
                 elem->>'entryId',
                 elem->>'accountCode',
                 elem->>'accountName',
                 COALESCE(NULLIF(elem->>'debit', '')::numeric, 0),
                 COALESCE(NULLIF(elem->>'credit', '')::numeric, 0),
                 elem->>'memo'
               FROM jsonb_array_elements($1::jsonb) AS elem
               ON CONFLICT (id) DO NOTHING`,
        values: [JSON.stringify(flatLines)],
      });
    }
  }

  // 21. idempotency_keys
  const idemEntries = Object.entries(db.idempotencyKeys || {}).map(([key, val]) => ({
    key,
    scope: val.scope,
    referenceId: val.referenceId,
    referenceNumber: val.referenceNumber,
    createdAt: val.createdAt,
  }));
  const prevIdemEntries = previousDb
    ? Object.entries(previousDb.idempotencyKeys || {}).map(([key, val]) => ({
        key,
        scope: val.scope,
        referenceId: val.referenceId,
        referenceNumber: val.referenceNumber,
        createdAt: val.createdAt,
      }))
    : undefined;
  const idemDiff = diffTableRows(idemEntries, prevIdemEntries, (x) => x.key);
  if (idemEntries.length === 0 && (prevIdemEntries?.length || 0) > 0) {
    stmts.push({ text: `DELETE FROM idempotency_keys`, values: [] });
  }
  if (idemDiff.upsertRows.length > 0) {
    stmts.push({
      text: `INSERT INTO idempotency_keys (key, scope, reference_id, reference_number, created_at)
             SELECT
               elem->>'key',
               COALESCE(elem->>'scope', 'pos_sale'),
               COALESCE(elem->>'referenceId', ''),
               COALESCE(elem->>'referenceNumber', ''),
               COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW())
             FROM jsonb_array_elements($1::jsonb) AS elem
             ON CONFLICT (key) DO NOTHING`,
      values: [JSON.stringify(idemDiff.upsertRows)],
    });
  }

  return stmts;
}

export function parseJsonPayload<T>(raw: unknown): T {
  if (typeof raw === 'string') return JSON.parse(raw) as T;
  return raw as T;
}

/**
 * Direct Relational Hydration from `store_config` + all 15 first-class relational tables.
 * ZERO reads from the legacy monolithic `store_state` blob once migrated.
 * Automatically executes a one-time zero-downtime migration from `store_state` on first boot if needed.
 */
export async function hydrateDatabaseFromRelationalTables(
  pgUrl: string,
  normalizeFn: (raw: DatabaseSchema) => DatabaseSchema,
  seedFallbackFn: () => DatabaseSchema
): Promise<{ db: DatabaseSchema; version: number; migrated?: boolean }> {
  const sql = neon(pgUrl);

  let configRows: Record<string, any>[];
  try {
    configRows = await sql`SELECT config, version FROM store_config WHERE id = 'main' LIMIT 1`;
  } catch (readErr) {
    if (isMissingRelationError(readErr)) {
      globalThis.__newNutsRelationalSchemaReady = false;
      await ensurePostgresSchema();
      configRows = [];
    } else {
      throw readErr;
    }
  }

  // One-time zero-downtime automatic migration from legacy `store_state` blob (or initial seed)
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
    globalThis.__newNutsRelationalSchemaReady = true;
    return { db: sourceDb, version: legacyVersion, migrated: true };
  }

  globalThis.__newNutsRelationalSchemaReady = true;
  const configSlice = parseJsonPayload<StoreConfigSlice>(configRows[0].config);
  const version = Math.max(1, Number(configRows[0].version) || 1);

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
      globalThis.__newNutsRelationalSchemaReady = false;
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
}

export async function syncAllRelationalTablesHttp(
  pgUrl: string,
  db: DatabaseSchema,
  nextVersion = 1,
  expectedVersion?: number,
  previousDb?: DatabaseSchema
): Promise<void> {
  const sql = neon(pgUrl);
  const stmts = buildRelationalSyncStatements(db, nextVersion, expectedVersion, previousDb);
  try {
    await sql.transaction((txn: NeonQueryFunctionInTransaction<false, false>) =>
      stmts.map((s) => txn.query(s.text, s.values))
    );
    globalThis.__newNutsRelationalSchemaReady = true;
  } catch (err) {
    if (isMissingRelationError(err)) {
      globalThis.__newNutsRelationalSchemaReady = false;
      await ensurePostgresSchema();
      const fullStmts = buildRelationalSyncStatements(db, nextVersion, expectedVersion);
      await sql.transaction((txn: NeonQueryFunctionInTransaction<false, false>) =>
        fullStmts.map((s) => txn.query(s.text, s.values))
      );
      return;
    }
    throw err;
  }
}

/**
 * Executes an ACID SQL transaction directly on the 16 Postgres relational tables
 * (`store_config` + 15 domain tables) with ZERO monolithic `store_state` blob reads or writes.
 * Uses differential row-level upserts so only mutated rows are ever written to Postgres.
 */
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
      console.warn('Neon WebSocket Pool unavailable, using HTTP SQL transaction fallback:', wsConnectErr);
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
          globalThis.__newNutsRelationalSchemaReady = true;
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
          globalThis.__newNutsRelationalSchemaReady = false;
          await ensurePostgresSchema();
        } else {
          throw txErr;
        }
      } finally {
        client.release();
      }
    }
  }

  // Fast Serverless Default: Direct Relational HTTP Atomic Transaction with optimistic `store_config.version` guard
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
          continue; // Entire SQL transaction was cleanly rolled back; re-read & retry
        }
        throw new Error('النظام مزدحم حالياً بالطلبات المتزامنة، يرجى إعادة المحاولة خلال لحظة');
      }
      if (isMissingRelationError(commitErr) && attempt < MAX_OPTIMISTIC_ATTEMPTS) {
        globalThis.__newNutsRelationalSchemaReady = false;
        await ensurePostgresSchema();
        continue;
      }
      throw commitErr;
    }
  }

  throw new Error('Failed to commit optimistic Postgres transaction after retries');
}

export interface PostgresRelationalHealth {
  engine: 'neon_postgres' | 'local_json';
  architecture: 'direct_relational' | 'local_json_fallback';
  connected: boolean;
  version?: number;
  tables: readonly string[];
  counts?: Record<string, number>;
}

export async function inspectPostgresRelationalHealth(): Promise<PostgresRelationalHealth> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    return {
      engine: 'local_json',
      architecture: 'local_json_fallback',
      connected: true,
      tables: RELATIONAL_TABLES,
    };
  }

  try {
    await ensurePostgresSchema();
    const sql = neon(pgUrl);
    const rows = await sql`
      SELECT
        (SELECT version FROM store_config WHERE id = 'main' LIMIT 1) AS state_version,
        (SELECT COUNT(*)::int FROM staff_accounts) AS staff_count,
        (SELECT COUNT(*)::int FROM products) AS products_count,
        (SELECT COUNT(*)::int FROM orders) AS orders_count,
        (SELECT COUNT(*)::int FROM pos_shifts) AS shifts_count,
        (SELECT COUNT(*)::int FROM supply_invoices) AS supply_count,
        (SELECT COUNT(*)::int FROM supplier_payments) AS supplier_payments_count,
        (SELECT COUNT(*)::int FROM vip_members) AS vip_count,
        (SELECT COUNT(*)::int FROM pos_returns) AS returns_count,
        (SELECT COUNT(*)::int FROM roasting_batches) AS roasting_count,
        (SELECT COUNT(*)::int FROM treasury_transactions) AS treasury_count,
        (SELECT COUNT(*)::int FROM audit_logs) AS audit_count
    `;
    const r = rows?.[0] || {};
    return {
      engine: 'neon_postgres',
      architecture: 'direct_relational',
      connected: true,
      version: Number(r.state_version) || 1,
      tables: RELATIONAL_TABLES,
      counts: {
        staff_accounts: Number(r.staff_count) || 0,
        products: Number(r.products_count) || 0,
        orders: Number(r.orders_count) || 0,
        pos_shifts: Number(r.shifts_count) || 0,
        supply_invoices: Number(r.supply_count) || 0,
        supplier_payments: Number(r.supplier_payments_count) || 0,
        vip_members: Number(r.vip_count) || 0,
        pos_returns: Number(r.returns_count) || 0,
        roasting_batches: Number(r.roasting_count) || 0,
        treasury_transactions: Number(r.treasury_count) || 0,
        audit_logs: Number(r.audit_count) || 0,
      },
    };
  } catch (err) {
    console.error('Postgres health check error:', err);
    return {
      engine: 'neon_postgres',
      architecture: 'direct_relational',
      connected: false,
      tables: RELATIONAL_TABLES,
    };
  }
}
