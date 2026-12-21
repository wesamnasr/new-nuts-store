import type { DatabaseSchema } from '@/types/store';
import { createSqlClient, getDbAsync, getPostgresUrl, withPostgresRetry } from '@/infra/db';

export interface LiveEventsSnapshot {
  signature: string;
  totalOrders: number;
  pendingOnlineCount: number;
  newestPending: {
    id: string;
    orderNumber: string;
    customerName: string;
    total: number;
  } | null;
}

export function computeLiveEventsSnapshot(liveDb: DatabaseSchema): LiveEventsSnapshot {
  const orders = Array.isArray(liveDb.orders) ? liveDb.orders : [];
  const posReturns = Array.isArray(liveDb.posReturns) ? liveDb.posReturns : [];
  const supplyInvoices = Array.isArray(liveDb.supplyInvoices) ? liveDb.supplyInvoices : [];
  const supplyReturns = Array.isArray(liveDb.supplyReturns) ? liveDb.supplyReturns : [];
  const adjustments = Array.isArray(liveDb.inventoryAdjustments)
    ? liveDb.inventoryAdjustments
    : [];
  const stockMovements = Array.isArray(liveDb.stockMovements) ? liveDb.stockMovements : [];
  const treasuryTx = Array.isArray(liveDb.treasuryTransactions) ? liveDb.treasuryTransactions : [];
  const posExpenses = Array.isArray(liveDb.posExpenses) ? liveDb.posExpenses : [];
  const posShifts = Array.isArray(liveDb.posShifts) ? liveDb.posShifts : [];
  const journalEntries = Array.isArray(liveDb.journalEntries) ? liveDb.journalEntries : [];

  const pendingOnline = orders.filter(
    (o) =>
      o.orderSource !== 'pos' &&
      !o.orderNumber?.startsWith('POS-') &&
      (o.status === 'pending' || o.status === 'confirmed' || o.status === 'roasting_packing')
  );
  const newestPending = pendingOnline[0]
    ? {
        id: pendingOnline[0].id,
        orderNumber: pendingOnline[0].orderNumber,
        customerName: pendingOnline[0].customerName,
        total: pendingOnline[0].total,
      }
    : null;

  const ordersReturnedSum = orders.reduce((s, o) => s + (Number(o.returnedAmountTotal) || 0), 0);
  const supplyChecksum = supplyInvoices.reduce(
    (s, i) =>
      s +
      (Number(i.totalAmount) || 0) +
      (Number(i.paidAmount) || 0) +
      (Number(i.returnedAmount) || 0) +
      (i.status === 'approved' ? 1 : i.status === 'rejected' ? 2 : 0),
    0
  );
  const openShiftSig = posShifts
    .slice(0, 3)
    .map((s) => `${s.id}:${s.status}:${s.expectedCashInDrawer || 0}`)
    .join(',');

  const signature = [
    `ord:${orders.length}:${orders[0]?.id || ''}:${orders[0]?.status || ''}:${pendingOnline.length}:${Math.round(ordersReturnedSum * 100)}`,
    `ret:${posReturns.length}:${posReturns[0]?.id || ''}`,
    `sup:${supplyInvoices.length}:${supplyInvoices[0]?.id || ''}:${Math.round(supplyChecksum * 100)}:${supplyReturns.length}`,
    `adj:${adjustments.length}:${adjustments[0]?.id || ''}`,
    `sm:${stockMovements.length}:${stockMovements[0]?.id || ''}`,
    `trs:${treasuryTx.length}:${treasuryTx[0]?.id || ''}`,
    `exp:${posExpenses.length}:${posExpenses[0]?.id || ''}`,
    `sh:${posShifts.length}:${openShiftSig}`,
    `je:${journalEntries.length}:${journalEntries[0]?.id || ''}`,
  ].join('|');

  return {
    signature,
    totalOrders: orders.length,
    pendingOnlineCount: pendingOnline.length,
    newestPending,
  };
}

export interface DirectLiveEventsResult {
  version: number | null;
  unchanged: boolean;
  snapshot: LiveEventsSnapshot | null;
}

/**
 * O(1) Version-Gated Direct SQL Query for SSE (`GET /api/pos/events`).
 * Checks ONLY `store_config.version` (~20 bytes) on each heartbeat tick; queries
 * lightweight `orders` summary ONLY when `version` actually changed instead of
 * hydrating all 22 tables on every SSE poll (cuts Neon SSE egress by >99%).
 */
export async function queryLiveEventsDirect(
  lastKnownVersion?: number | null
): Promise<DirectLiveEventsResult> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const liveDb = await getDbAsync();
    return {
      version: null,
      unchanged: false,
      snapshot: computeLiveEventsSnapshot(liveDb),
    };
  }

  return withPostgresRetry('queryLiveEventsDirect', async () => {
    const sql = createSqlClient(pgUrl);
    const vRows = await sql`SELECT version FROM store_config WHERE id = 'main' LIMIT 1`;
    const version = Number(vRows?.[0]?.version) || 0;

    if (
      typeof lastKnownVersion === 'number' &&
      lastKnownVersion > 0 &&
      version === lastKnownVersion
    ) {
      return { version, unchanged: true, snapshot: null };
    }

    const [totRows, pendCountRows, newestRows] = await sql.transaction((txn) => [
      txn.query(`SELECT COUNT(*)::int AS total FROM orders`),
      txn.query(
        `SELECT COUNT(*)::int AS pending_count FROM orders WHERE order_source != 'pos' AND order_number NOT LIKE 'POS-%' AND status IN ('pending', 'confirmed', 'roasting_packing')`
      ),
      txn.query(
        `SELECT id, order_number, customer_name, total FROM orders WHERE order_source != 'pos' AND order_number NOT LIKE 'POS-%' AND status IN ('pending', 'confirmed', 'roasting_packing') ORDER BY created_at DESC LIMIT 1`
      ),
    ]);

    const totalOrders = Number((totRows as any)?.[0]?.total) || 0;
    const pendingOnlineCount = Number((pendCountRows as any)?.[0]?.pending_count) || 0;
    const top = (newestRows as any)?.[0];
    const newestPending = top
      ? {
          id: String(top.id),
          orderNumber: String(top.order_number || ''),
          customerName: String(top.customer_name || ''),
          total: Number(top.total) || 0,
        }
      : null;

    return {
      version,
      unchanged: false,
      snapshot: {
        signature: `v:${version}|ord:${totalOrders}|pnd:${pendingOnlineCount}|top:${newestPending?.id || ''}`,
        totalOrders,
        pendingOnlineCount,
        newestPending,
      },
    };
  });
}
