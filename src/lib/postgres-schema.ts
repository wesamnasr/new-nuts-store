/**
 * Backward-compatible re-export barrel for `src/infra/db`.
 * Canonical PostgreSQL schema & hydration modules live in `src/infra/db/`.
 */

export {
  RELATIONAL_TABLES,
  CURRENT_SCHEMA_MIGRATION,
  SCHEMA_DDL_STATEMENTS,
  isMissingRelationError,
  getPostgresUrl,
  getDirectPostgresUrl,
  parseJsonPayload,
  ensurePostgresSchema,
  extractStoreConfigSlice,
  buildRelationalSyncStatements,
  hydrateDatabaseFromRelationalTables,
  syncAllRelationalTablesHttp,
  executeAtomicPostgresTransaction,
  inspectPostgresRelationalHealth,
  type StoreConfigSlice,
  type PostgresRelationalHealth,
} from '@/infra/db';
