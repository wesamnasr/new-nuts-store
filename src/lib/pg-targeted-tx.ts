/**
 * Backward-compatible re-export barrel for `src/infra/db/transaction`.
 * Canonical targeted PostgreSQL transactions live in `src/infra/db/transaction.ts`.
 */

export {
  allocateDocumentNumber,
  lookupIdempotencyKey,
  registerIdempotencyKey,
  commitTargetedOrderLedgerSql,
  type DocumentSequenceName,
} from '@/infra/db/transaction';
