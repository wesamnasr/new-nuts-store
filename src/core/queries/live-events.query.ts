import type { DatabaseSchema } from '@/types/store';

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
