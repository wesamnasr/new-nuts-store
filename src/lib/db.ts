/**
 * Backward-compatible re-export barrel for `src/infra/db`.
 * Canonical database persistence & schema modules live in `src/infra/db/`.
 */

export {
  getPostgresUrl,
  getDirectPostgresUrl,
  PostgresUnavailableError,
  ensurePostgresSchema,
  inspectPostgresRelationalHealth,
  RELATIONAL_TABLES,
  initialDatabase,
  normalizeDatabase,
  getDb,
  saveDb,
  getDbAsync,
  saveDbAsync,
  withDbTransaction,
} from '@/infra/db';
