/**
 * Differential SQL Statement Builder — Core Operational Tables (`src/infra/db/sync-statements.ts`)
 *
 * Syncs `store_config`, `staff_accounts`, `categories`, `products`, `orders` + normalized `order_items`,
 * `pos_shifts`, `pos_expenses`, `supply_invoices`, `vip_members`, and `coupons`,
 * then delegates ledger/audit tables to `appendLedgerSyncStatements`.
 */

import type { DatabaseSchema } from '@/core/domain/types';
import { appendLedgerSyncStatements } from './sync-ledger-statements';

export interface SqlStatementSpec {
  text: string;
  values: unknown[];
}

export interface TableDiffResult<T> {
  mode: 'full' | 'diff';
  allKeys: string[];
  removedKeys: string[];
  upsertRows: T[];
}

export function diffTableRows<T>(
  nextList: T[],
  prevList: T[] | undefined,
  getKey: (item: T) => string
): TableDiffResult<T> {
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

export function pushDeleteGuard<T>(
  stmts: SqlStatementSpec[],
  tableName: string,
  pkColumn: string,
  diff: TableDiffResult<T>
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
  suppliers?: DatabaseSchema['suppliers'];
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
    suppliers: db.suppliers || [],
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

  // 1. Optimistic version guard in store_config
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

  // 5. orders & normalized order_items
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

    const upsertedOrderIds = orderDiff.upsertRows.map((o) => o.id);
    stmts.push({
      text: `DELETE FROM order_items WHERE order_id = ANY($1::text[])`,
      values: [upsertedOrderIds],
    });
    const flatOrderItems = orderDiff.upsertRows.flatMap((ord) =>
      (ord.items || []).map((it, idx) => {
        const qty = Math.max(1, Number(it.quantity) || 1);
        const unitPrice = Number(it.unitPrice) || 0;
        const unitCost = Number(it.unitCostSnapshot ?? it.rawCostEgp) || 0;
        return {
          id: `${ord.id}-li-${idx + 1}`,
          orderId: ord.id,
          orderNumber: ord.orderNumber || ord.id,
          productId: it.productId || '',
          productName: it.productName || '',
          weightGrams: Number(it.customWeightGrams) || 0,
          quantity: qty,
          unitPrice,
          unitCostSnapshot: unitCost,
          lineTotal: Math.round(unitPrice * qty * 100) / 100,
          createdAt: ord.createdAt,
        };
      })
    );
    if (flatOrderItems.length > 0) {
      stmts.push({
        text: `INSERT INTO order_items (
                 id, order_id, order_number, product_id, product_name,
                 weight_grams, quantity, unit_price, unit_cost_snapshot, line_total, created_at
               )
               SELECT
                 elem->>'id',
                 elem->>'orderId',
                 elem->>'orderNumber',
                 elem->>'productId',
                 elem->>'productName',
                 COALESCE(NULLIF(elem->>'weightGrams', '')::numeric, 0),
                 COALESCE(NULLIF(elem->>'quantity', '')::numeric, 1),
                 COALESCE(NULLIF(elem->>'unitPrice', '')::numeric, 0),
                 COALESCE(NULLIF(elem->>'unitCostSnapshot', '')::numeric, 0),
                 COALESCE(NULLIF(elem->>'lineTotal', '')::numeric, 0),
                 COALESCE(NULLIF(elem->>'createdAt', '')::timestamptz, NOW())
               FROM jsonb_array_elements($1::jsonb) AS elem
               ON CONFLICT (id) DO NOTHING`,
        values: [JSON.stringify(flatOrderItems)],
      });
    }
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

  appendLedgerSyncStatements(stmts, db, previousDb);
  return stmts;
}
