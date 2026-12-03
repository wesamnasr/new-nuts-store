/**
 * Differential SQL Statement Builder — Procurement, VIP, Ledger & Audit Tables (`src/infra/db/sync-ledger-statements.ts`)
 */

import type { DatabaseSchema } from '@/core/domain/types';
import { diffTableRows, pushDeleteGuard, type SqlStatementSpec } from './sync-statements';

export function appendLedgerSyncStatements(
  stmts: SqlStatementSpec[],
  db: DatabaseSchema,
  previousDb?: DatabaseSchema
): void {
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
  pushDeleteGuard(stmts, 'inventory_adjustments', 'id', adjustmentDiff);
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
               COALESCE(elem->>'invoiceId', elem->>'supplyInvoiceId', ''),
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

  // 17. stock_movements (append-only immutable ledger; purge only on explicit full reset)
  const smList = Array.isArray(db.stockMovements) ? db.stockMovements : [];
  const prevSm = previousDb ? (Array.isArray(previousDb.stockMovements) ? previousDb.stockMovements : []) : undefined;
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

  // 18. inventory_batches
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

  // 19. journal_entries & 20. journal_lines
  const jeList = Array.isArray(db.journalEntries) ? db.journalEntries : [];
  const prevJe = previousDb ? (Array.isArray(previousDb.journalEntries) ? previousDb.journalEntries : []) : undefined;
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
}
