/**
 * Modular POS Shift & Cashier Sanitization Service
 * Extracted from src/app/api/pos/route.ts for clean maintainability & unit testing.
 */

import type { Order, PosRegisterConfig, PosShift, Product } from '@/types/store';
import type { LowStockAlertItem } from '@/lib/telegram';

export const DEFAULT_REGISTERS: PosRegisterConfig[] = [
  { id: 'reg-1', name: 'ماكينة كاشير 1 (الرئيسية)', active: true },
  { id: 'reg-2', name: 'ماكينة كاشير 2 (الفرعية)', active: true },
];

export function getConfiguredRegisters(registers?: PosRegisterConfig[]): PosRegisterConfig[] {
  if (Array.isArray(registers) && registers.length > 0) {
    return registers.filter((r) => r.active !== false);
  }
  return DEFAULT_REGISTERS;
}

export function resolveActiveShift(
  shifts: PosShift[],
  requestedRegisterId?: string | null,
  requestedShiftId?: string | null,
  cashierIdentity?: string | null
): PosShift | undefined {
  const openList = (shifts || []).filter((s) => s.status === 'open');
  if (openList.length === 0) return undefined;

  if (requestedShiftId && requestedShiftId.trim()) {
    const cleanId = requestedShiftId.trim();
    const byId = openList.find((s) => s.id === cleanId || s.shiftNumber === cleanId);
    if (byId) return byId;
  }

  const cleanIdentity = String(cashierIdentity || '').trim().toLowerCase();
  if (cleanIdentity) {
    return openList.find(
      (s) => String(s.cashierId || '').trim().toLowerCase() === cleanIdentity
    );
  }

  if (requestedRegisterId && requestedRegisterId.trim()) {
    const cleanReg = requestedRegisterId.trim();
    return openList.find((s) => (s.registerId || 'reg-1') === cleanReg);
  }

  return openList[0];
}

export function sanitizeOrderForCashier(order: Order): Order {
  const copy = { ...order };
  delete copy.rawCostTotal;
  delete copy.netProfitEgp;
  if (Array.isArray(copy.items)) {
    copy.items = copy.items.map((item) => {
      const itemCopy = { ...item };
      delete itemCopy.rawCostEgp;
      delete itemCopy.unitCostSnapshot;
      return itemCopy;
    });
  }
  return copy;
}

export function computeExpectedDrawerCash(shift: PosShift): number {
  const starting = Number(shift.startingCash ?? shift.openingCash ?? 0);
  const cash = Number(shift.cashSales ?? shift.cashSalesTotal ?? 0);
  const settledCod = Number(shift.riderCodSettledTotal ?? 0);
  const debtCash = Number(shift.debtCollectionsCashTotal ?? 0);
  const topups = Number(shift.cashTopupTotal ?? 0);
  const drops = Number(shift.cashDropTotal ?? 0);
  const cashReturns = Number(shift.cashReturnsTotal ?? 0);
  const exp = Number(shift.expenses ?? shift.expensesTotal ?? 0);
  return Math.max(
    0,
    Math.round((starting + cash + settledCod + debtCash + topups - drops - cashReturns - exp) * 100) / 100
  );
}

export function recordPosLowStockCrossing(
  product: Product,
  prevStockKg: number,
  crossedAlerts: LowStockAlertItem[]
): void {
  const nextStockKg = typeof product.stockKg === 'number' ? product.stockKg : 50;
  if ((prevStockKg > 5 && nextStockKg <= 5) || (prevStockKg > 0 && nextStockKg <= 0)) {
    const existing = crossedAlerts.find((a) => a.productId === product.id);
    if (existing) {
      existing.remainingStockKg = nextStockKg;
    } else {
      crossedAlerts.push({
        productId: product.id,
        productName: product.name,
        previousStockKg: prevStockKg,
        remainingStockKg: nextStockKg,
      });
    }
  }
}

export function sanitizeShiftForCashier(
  shift: PosShift | null,
  _blindCloseEnabled = false
): PosShift | null {
  if (!shift) return null;
  const copy = { ...shift };
  delete (copy as any).totalRawCost;
  delete (copy as any).totalNetProfit;
  return copy;
}
