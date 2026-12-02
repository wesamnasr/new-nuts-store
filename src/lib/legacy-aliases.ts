/**
 * Canonical Field Alias Normalizer (Single Source of Truth Hygiene)
 *
 * Unifies historical duplicate field aliases on `VipMember`, `PosShift`, and `Order`
 * during DB normalization and backup restores so every screen reads identical canonical values
 * without breaking legacy backups.
 */

import type { DatabaseSchema, Order, PosShift, VipMember } from '@/types/store';

function r2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function normalizeVipMemberAliases(member: VipMember): void {
  const canonicalWallet = r2(
    member.pointsBalance ?? member.walletBalance ?? member.walletBalanceEgp ?? 0
  );
  member.pointsBalance = canonicalWallet;
  member.walletBalance = canonicalWallet;
  member.walletBalanceEgp = canonicalWallet;

  const canonicalCredit = r2(member.creditBalanceDue ?? member.creditBalance ?? 0);
  member.creditBalanceDue = canonicalCredit;
  member.creditBalance = canonicalCredit;

  const canonicalName = (member.customerName || member.name || '').trim();
  if (canonicalName) {
    member.customerName = canonicalName;
    member.name = canonicalName;
  }
}

export function normalizePosShiftAliases(shift: PosShift): void {
  const opening = r2(shift.openingCash ?? shift.startingCash ?? 0);
  shift.openingCash = opening;
  shift.startingCash = opening;

  const cashSales = r2(shift.cashSalesTotal ?? shift.cashSales ?? 0);
  shift.cashSalesTotal = cashSales;
  shift.cashSales = cashSales;

  const cardSales = r2(shift.cardSalesTotal ?? shift.cardSales ?? 0);
  shift.cardSalesTotal = cardSales;
  shift.cardSales = cardSales;

  const expenses = r2(shift.expensesTotal ?? shift.expenses ?? 0);
  shift.expensesTotal = expenses;
  shift.expenses = expenses;

  const expected = r2(shift.expectedCashInDrawer ?? shift.expectedCash ?? opening);
  shift.expectedCashInDrawer = expected;
  shift.expectedCash = expected;

  if (shift.actualClosingCash !== undefined || shift.actualCash !== undefined) {
    const actual = r2(shift.actualClosingCash ?? shift.actualCash ?? 0);
    shift.actualClosingCash = actual;
    shift.actualCash = actual;
  }

  if (shift.variance !== undefined || shift.cashDifference !== undefined) {
    const diff = r2(shift.variance ?? shift.cashDifference ?? 0);
    shift.variance = diff;
    shift.cashDifference = diff;
  }
}

export function normalizeOrderAliases(order: Order): void {
  const vipRedeemed = r2(order.vipWalletRedeemed ?? order.vipRedeemedAmount ?? 0);
  if (vipRedeemed > 0) {
    order.vipWalletRedeemed = vipRedeemed;
    order.vipRedeemedAmount = vipRedeemed;
  }
  if (order.deliverySlot || order.deliveryBatchSlot) {
    const slot = order.deliverySlot || order.deliveryBatchSlot;
    order.deliverySlot = slot;
    order.deliveryBatchSlot = slot;
  }
}

export function normalizeCanonicalAliasesAcrossDb(db: DatabaseSchema): void {
  if (Array.isArray(db.vipMembers)) {
    for (const m of db.vipMembers) normalizeVipMemberAliases(m);
  }
  if (Array.isArray(db.posShifts)) {
    for (const s of db.posShifts) normalizePosShiftAliases(s);
  }
  if (Array.isArray(db.orders)) {
    for (const o of db.orders) normalizeOrderAliases(o);
  }
}
