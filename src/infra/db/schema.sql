-- ============================================================================
-- Hafsa Roastery ERP — Canonical PostgreSQL Relational Schema (`schema.sql`)
-- Single Source of Truth across Local Development & Cloud Production (Neon)
-- ============================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_config (
  id TEXT PRIMARY KEY,
  config JSONB NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  migrated_from_blob BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_state (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_accounts (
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
);
CREATE INDEX IF NOT EXISTS idx_staff_role_active ON staff_accounts (role, active);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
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
);
CREATE INDEX IF NOT EXISTS idx_products_cat_stock ON products (category_id, in_stock);
CREATE INDEX IF NOT EXISTS idx_products_stock_kg ON products (stock_kg);

CREATE TABLE IF NOT EXISTS orders (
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
);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_source_created ON orders (order_source, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_order_number ON orders (order_number);
CREATE INDEX IF NOT EXISTS idx_orders_rider_status ON orders (rider_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders (customer_phone);

CREATE TABLE IF NOT EXISTS order_items (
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
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_created ON order_items (product_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pos_shifts (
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
);
CREATE INDEX IF NOT EXISTS idx_shifts_status_opened ON pos_shifts (status, opened_at DESC);

CREATE TABLE IF NOT EXISTS pos_expenses (
  id TEXT PRIMARY KEY,
  shift_id TEXT,
  title TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  category TEXT NOT NULL,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS supply_invoices (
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
);
CREATE INDEX IF NOT EXISTS idx_supply_status_created ON supply_invoices (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_supply_supplier ON supply_invoices (supplier_id);

CREATE TABLE IF NOT EXISTS supplier_payments (
  id TEXT PRIMARY KEY,
  payment_number TEXT NOT NULL,
  supply_invoice_id TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  account_id TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_inv ON supplier_payments (supply_invoice_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vip_members (
  phone TEXT PRIMARY KEY,
  customer_name TEXT,
  points_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_spent NUMERIC(12, 2) NOT NULL DEFAULT 0,
  orders_count INT NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'gold',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  discount_type TEXT NOT NULL,
  value NUMERIC(12, 2) NOT NULL,
  min_order_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  used_count INT NOT NULL DEFAULT 0,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_adjustments (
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
);
CREATE INDEX IF NOT EXISTS idx_adj_product_created ON inventory_adjustments (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_adj_reason ON inventory_adjustments (reason);

CREATE TABLE IF NOT EXISTS roasting_batches (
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
);
CREATE INDEX IF NOT EXISTS idx_roasting_created_at ON roasting_batches (created_at DESC);

CREATE TABLE IF NOT EXISTS pos_returns (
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
);
CREATE INDEX IF NOT EXISTS idx_pos_returns_order ON pos_returns (order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS treasury_transactions (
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
);
CREATE INDEX IF NOT EXISTS idx_treasury_account_created ON treasury_transactions (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  actor_username TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_action_created ON audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor_created ON audit_logs (actor_username, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS stock_movements (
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
);
CREATE INDEX IF NOT EXISTS idx_stock_mv_product_created ON stock_movements (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_mv_created_at ON stock_movements (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_mv_ref ON stock_movements (reference_type, reference_id);

CREATE TABLE IF NOT EXISTS inventory_batches (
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
);
CREATE INDEX IF NOT EXISTS idx_batches_prod_status ON inventory_batches (product_id, status, expiry_date ASC, received_at ASC);

CREATE TABLE IF NOT EXISTS journal_entries (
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
);
CREATE INDEX IF NOT EXISTS idx_journal_date_created ON journal_entries (entry_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_journal_ref ON journal_entries (reference_type, reference_id);

CREATE TABLE IF NOT EXISTS journal_lines (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL,
  debit NUMERIC(12, 2) NOT NULL DEFAULT 0,
  credit NUMERIC(12, 2) NOT NULL DEFAULT 0,
  memo TEXT
);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines (account_code);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry_account ON journal_lines (entry_id, account_code);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  reference_number TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE SEQUENCE IF NOT EXISTS seq_pos_order_no START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_web_order_no START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_supply_inv_no START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_return_no START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_treasury_tx_no START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_journal_no START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_stock_move_no START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_batch_no START WITH 1 INCREMENT BY 1;
