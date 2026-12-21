/**
 * Backward-compatible re-export barrel for `src/core/queries`.
 * Canonical direct PostgreSQL queries & full-history report aggregations live in `src/core/queries/`.
 */

export {
  queryStorefrontDirect,
  queryStoreSettingsDirect,
  invalidateStorefrontQueryCache,
  queryVipMemberDirect,
  queryOrdersDirect,
  queryAuditLogsDirect,
  queryFullBackupSnapshotDirect,
  queryAccountingReportDirect,
  queryTreasuryDirect,
  queryStockCardDirect,
  queryInventoryAndVelocityDirect,
  buildStatementsFromAccountTotals,
  type OrdersQueryFilter,
  type OrdersQueryResult,
  type AuditLogsQueryFilter,
  type AccountingReportResult,
  type StockCardQueryResult,
} from '@/core/queries';
