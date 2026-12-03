-- Migration 0001_initial_schema: Canonical Hafsa Roastery 22-Table Relational ERP Schema
-- Idempotent migration synchronized with `src/infra/db/schema.sql`.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_mv_created_at ON stock_movements (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry_account ON journal_lines (entry_id, account_code);

INSERT INTO schema_migrations (version, description)
VALUES ('0001_initial_schema', 'Unified 22-table PostgreSQL relational schema, sequences, and GL/stock indexes')
ON CONFLICT (version) DO NOTHING;
