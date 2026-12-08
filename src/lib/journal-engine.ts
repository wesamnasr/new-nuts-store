/**
 * Certified Double-Entry Accounting Journal Engine (دفتر اليومية بالقيد المزدوج وميزان المراجعة)
 *
 * Guarantees:
 * - Every posted JournalEntry strictly satisfies SUM(debit) === SUM(credit) (within 0.01 EGP).
 * - Enforces accounting period lock (`settings.accountingLockDate`) before posting.
 * - Append-only immutability: corrections happen via reversing journal entries, never silent deletion.
 * - Produces real-time Trial Balance, Income Statement, Balance Sheet, and per-Account General Ledger.
 */

import type {
  DatabaseSchema,
  InventoryAdjustment,
  JournalEntry,
  JournalLine,
  Order,
  PosExpense,
  PosReturnRecord,
  PosShift,
  SupplyInvoice,
  TreasuryAccountId,
  TreasuryTransaction,
} from '@/types/store';
import {
  CHART_OF_ACCOUNTS,
  COA_BY_CODE,
  COA_CODES,
  getAccountNameAr,
  treasuryAccountToCoaCode,
} from '@/lib/accounting-coa';
import { getAccountingLockError } from '@/lib/accounting-lock';
import { isTimestampInCairoDateRange, toCairoDateSlug } from '@/lib/cairo-time';
import { nextDocumentSequence } from '@/lib/inventory-ledger';
import { getOrderExtraVipOutsideTotal, type FinancialDateRangeFilter } from '@/lib/financials';

function r2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export interface PostJournalInput {
  referenceType: JournalEntry['referenceType'];
  referenceId: string;
  description: string;
  lines: Array<{ accountCode: string; debit?: number; credit?: number; memo?: string }>;
  postedBy: string;
  createdAt?: string;
  reversalOfEntryId?: string;
  skipLockCheck?: boolean;
}

export function postJournalEntry(
  db: DatabaseSchema,
  input: PostJournalInput
): JournalEntry | null {
  const nowIso = input.createdAt || new Date().toISOString();
  const entryDate = toCairoDateSlug(nowIso) || nowIso.slice(0, 10);

  if (!input.skipLockCheck) {
    const lockErr = getAccountingLockError(entryDate, db.settings, `القيد المحاسبي (${input.referenceId})`);
    if (lockErr) {
      throw new Error(lockErr);
    }
  }

  const normalizedLines: JournalLine[] = [];
  for (const raw of input.lines) {
    const debit = r2(Math.max(0, Number(raw.debit) || 0));
    const credit = r2(Math.max(0, Number(raw.credit) || 0));
    if (debit <= 0 && credit <= 0) continue;
    normalizedLines.push({
      accountCode: raw.accountCode,
      accountName: getAccountNameAr(raw.accountCode),
      debit,
      credit,
      memo: raw.memo,
    });
  }

  if (normalizedLines.length < 2) return null;

  const totalDebit = r2(normalizedLines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = r2(normalizedLines.reduce((s, l) => s + l.credit, 0));

  if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.02) {
    throw new Error(
      `قيد محاسبي غير متوازن (${input.referenceId}): إجمالي المدين (${totalDebit}) ≠ إجمالي الدائن (${totalCredit})`
    );
  }

  // Reconcile 0.01 rounding penny if needed on last line so exact equality holds
  const pennyDiff = r2(totalDebit - totalCredit);
  if (Math.abs(pennyDiff) > 0 && Math.abs(pennyDiff) <= 0.02) {
    const lastCreditLine = [...normalizedLines].reverse().find((l) => l.credit > 0);
    if (lastCreditLine) {
      lastCreditLine.credit = r2(lastCreditLine.credit + pennyDiff);
    }
  }

  const finalDebit = r2(normalizedLines.reduce((s, l) => s + l.debit, 0));
  const finalCredit = r2(normalizedLines.reduce((s, l) => s + l.credit, 0));

  if (!Array.isArray(db.journalEntries)) {
    db.journalEntries = [];
  }

  const entry: JournalEntry = {
    id: `je-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
    entryNumber: nextDocumentSequence(db, 'journal_entry', 'JE'),
    entryDate,
    createdAt: nowIso,
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    description: input.description,
    lines: normalizedLines,
    totalDebit: finalDebit,
    totalCredit: finalCredit,
    postedBy: input.postedBy || 'system',
    reversalOfEntryId: input.reversalOfEntryId,
  };

  db.journalEntries.unshift(entry);
  return entry;
}

/**
 * Automatically posts a balanced double-entry journal for a realized POS sale or Delivered Online order:
 * - Settlement debits (Drawer / Bank / Wallet / Visa / Rider COD / AR / VIP Wallet Redemption)
 * - Revenue credits (Sales Revenue + Shipping Revenue + VAT Output Liability)
 * - COGS debit & Inventory credit (exact frozen COGS)
 * - VIP Loyalty Expense debit & VIP Wallet Liability credit (when cashback awarded)
 */
export function postSaleOrderJournal(
  db: DatabaseSchema,
  order: Order,
  postedBy: string,
  options?: { cashToMainSafe?: boolean }
): JournalEntry | null {
  const isPos = order.orderSource === 'pos' || order.orderNumber?.startsWith('POS-');
  const isWhatsappPosCounter =
    order.posOrderType === 'whatsapp_online' &&
    order.status === 'delivered' &&
    !order.riderId;
  const refType = isPos ? 'pos_sale' : 'online_sale_delivered';

  // Idempotency guard: never post duplicate journal for same order
  if (
    Array.isArray(db.journalEntries) &&
    db.journalEntries.some(
      (e) =>
        (e.referenceType === 'pos_sale' || e.referenceType === 'online_sale_delivered') &&
        e.referenceId === order.orderNumber &&
        !e.reversed
    )
  ) {
    return null;
  }

  const totalPaidByCustomer = r2(Math.max(0, Number(order.total) || 0));
  const extraVipOutsideTotal = getOrderExtraVipOutsideTotal(order);
  const taxAmt = r2(Math.max(0, Number(order.taxAmount) || 0));
  const shippingAmt = r2(Math.max(0, Number(order.shippingCost) || 0));
  const grossSettlement = r2(totalPaidByCustomer + extraVipOutsideTotal);
  const netProductSales = r2(Math.max(0, grossSettlement - taxAmt - shippingAmt));

  const lines: PostJournalInput['lines'] = [];

  // 1. Payment Settlement Debits
  const pushPaymentDebit = (method: string, amount: number) => {
    const clean = r2(Math.max(0, amount));
    if (clean <= 0) return;
    if (method === 'cod' || method === 'cash') {
      const isRiderCod =
        (!isPos && !isWhatsappPosCounter) || order.posOrderType === 'phone_delivery';
      const cashAcc = isRiderCod
        ? COA_CODES.RIDER_COD_CUSTODY
        : options?.cashToMainSafe
          ? COA_CODES.MAIN_SAFE
          : COA_CODES.POS_CASH_DRAWER;
      lines.push({
        accountCode: cashAcc,
        debit: clean,
        memo: `تحصيل نقدي #${order.orderNumber}`,
      });
    } else if (method === 'instapay') {
      lines.push({ accountCode: COA_CODES.INSTAPAY_BANK, debit: clean });
    } else if (method === 'vodafone_cash') {
      lines.push({ accountCode: COA_CODES.VODAFONE_WALLET, debit: clean });
    } else if (method === 'card') {
      lines.push({ accountCode: COA_CODES.CARD_BANK, debit: clean });
    } else if (method === 'credit') {
      lines.push({ accountCode: COA_CODES.ACCOUNTS_RECEIVABLE, debit: clean });
    } else if (method === 'vip_wallet') {
      lines.push({ accountCode: COA_CODES.VIP_WALLET_LIABILITY, debit: clean });
    }
  };

  if (order.paymentMethod === 'split' && Array.isArray(order.paymentSplits) && order.paymentSplits.length > 0) {
    let splitSum = 0;
    for (const sp of order.paymentSplits) {
      const amt = r2(Math.max(0, Number(sp.amount) || 0));
      splitSum = r2(splitSum + amt);
      pushPaymentDebit(sp.method, amt);
    }
    const diff = r2(totalPaidByCustomer - splitSum);
    if (diff > 0.01) {
      pushPaymentDebit('cod', diff);
    }
  } else if (totalPaidByCustomer > 0) {
    pushPaymentDebit(order.paymentMethod || 'cod', totalPaidByCustomer);
  }

  if (extraVipOutsideTotal > 0) {
    lines.push({
      accountCode: COA_CODES.VIP_WALLET_LIABILITY,
      debit: extraVipOutsideTotal,
      memo: `استبدال رصيد VIP على فاتورة #${order.orderNumber}`,
    });
  }

  // 2. Revenue & Tax Liability Credits
  if (netProductSales > 0) {
    lines.push({
      accountCode: isPos ? COA_CODES.POS_SALES_REVENUE : COA_CODES.ONLINE_SALES_REVENUE,
      credit: netProductSales,
    });
  }
  if (shippingAmt > 0) {
    lines.push({ accountCode: COA_CODES.SHIPPING_REVENUE, credit: shippingAmt });
  }
  if (taxAmt > 0) {
    lines.push({ accountCode: COA_CODES.VAT_OUTPUT_PAYABLE, credit: taxAmt });
  }

  // Balance guard in case grossSettlement < tax + shipping due to deep discount
  const revDebits = r2(lines.reduce((s, l) => s + (l.debit || 0), 0));
  const revCredits = r2(lines.reduce((s, l) => s + (l.credit || 0), 0));
  if (revCredits > revDebits) {
    lines.push({
      accountCode: COA_CODES.SALES_DISCOUNTS,
      debit: r2(revCredits - revDebits),
      memo: 'تسوية خصم تجاري',
    });
  } else if (revDebits > revCredits) {
    lines.push({
      accountCode: isPos ? COA_CODES.POS_SALES_REVENUE : COA_CODES.ONLINE_SALES_REVENUE,
      credit: r2(revDebits - revCredits),
    });
  }

  // 3. COGS & Inventory Depletion Entry
  const cogs = r2(Math.max(0, Number(order.rawCostTotal) || 0));
  if (cogs > 0) {
    lines.push({ accountCode: COA_CODES.COGS, debit: cogs });
    lines.push({ accountCode: COA_CODES.INVENTORY, credit: cogs });
  }

  // 4. VIP Cashback Liability Accrual (only when awarded)
  const cashbackAwarded =
    !order.vipCashbackPending && order.vipCashbackAwarded !== false
      ? r2(Math.max(0, Number(order.vipCashbackEarned) || 0))
      : 0;
  if (cashbackAwarded > 0) {
    lines.push({ accountCode: COA_CODES.VIP_LOYALTY_EXPENSE, debit: cashbackAwarded });
    lines.push({ accountCode: COA_CODES.VIP_WALLET_LIABILITY, credit: cashbackAwarded });
  }

  return postJournalEntry(db, {
    referenceType: refType,
    referenceId: order.orderNumber,
    description: `${isPos ? 'قيد مبيعات كاشير' : 'قيد تسليم طلب أونلاين'} #${order.orderNumber} (${order.customerName})`,
    lines,
    postedBy,
    createdAt: isPos ? order.createdAt : order.deliveredAt || new Date().toISOString(),
  });
}

function resolveElectronicCoaForOrder(order: Order): string {
  if (order.paymentMethod === 'vodafone_cash') return COA_CODES.VODAFONE_WALLET;
  if (order.paymentMethod === 'card') return COA_CODES.CARD_BANK;
  if (order.paymentMethod === 'instapay') return COA_CODES.INSTAPAY_BANK;
  if (order.paymentMethod === 'split' && Array.isArray(order.paymentSplits)) {
    const elec = order.paymentSplits.find(
      (s) => s.method === 'vodafone_cash' || s.method === 'card' || s.method === 'instapay'
    );
    if (elec?.method === 'vodafone_cash') return COA_CODES.VODAFONE_WALLET;
    if (elec?.method === 'card') return COA_CODES.CARD_BANK;
    if (elec?.method === 'instapay') return COA_CODES.INSTAPAY_BANK;
  }
  return COA_CODES.INSTAPAY_BANK;
}

export function postSaleReturnJournal(
  db: DatabaseSchema,
  order: Order,
  returnRec: PosReturnRecord,
  restockedCogs: number,
  damagedCogs: number,
  postedBy: string,
  options?: { fromMainSafe?: boolean; vipCashbackClawback?: number }
): JournalEntry | null {
  const refundAmt = r2(Math.max(0, Number(returnRec.totalRefundAmount) || 0));
  const taxRefund = r2(Math.max(0, Number(returnRec.taxRefundAmount) || 0));
  const netSalesReturn = r2(Math.max(0, refundAmt - taxRefund));
  const lines: PostJournalInput['lines'] = [];

  if (netSalesReturn > 0) {
    lines.push({ accountCode: COA_CODES.SALES_RETURNS, debit: netSalesReturn });
  }
  if (taxRefund > 0) {
    lines.push({ accountCode: COA_CODES.VAT_OUTPUT_PAYABLE, debit: taxRefund });
  }
  if (refundAmt > 0) {
    const creditAccount =
      returnRec.refundMethod === 'vip_wallet'
        ? COA_CODES.VIP_WALLET_LIABILITY
        : returnRec.refundMethod === 'credit_deduction'
          ? COA_CODES.ACCOUNTS_RECEIVABLE
          : returnRec.refundMethod === 'original_electronic'
            ? resolveElectronicCoaForOrder(order)
            : options?.fromMainSafe
              ? COA_CODES.MAIN_SAFE
              : COA_CODES.POS_CASH_DRAWER;
    lines.push({ accountCode: creditAccount, credit: refundAmt });
  }

  const cleanRestock = r2(Math.max(0, restockedCogs));
  if (cleanRestock > 0) {
    lines.push({ accountCode: COA_CODES.INVENTORY, debit: cleanRestock });
    lines.push({ accountCode: COA_CODES.COGS, credit: cleanRestock });
  }
  const cleanDamaged = r2(Math.max(0, damagedCogs));
  if (cleanDamaged > 0) {
    lines.push({ accountCode: COA_CODES.INVENTORY_SHRINKAGE, debit: cleanDamaged });
    lines.push({ accountCode: COA_CODES.COGS, credit: cleanDamaged });
  }
  const clawback = r2(Math.max(0, Number(options?.vipCashbackClawback) || 0));
  if (clawback > 0) {
    lines.push({ accountCode: COA_CODES.VIP_WALLET_LIABILITY, debit: clawback, memo: 'استرداد كاش باك VIP للمرتجع' });
    lines.push({ accountCode: COA_CODES.VIP_LOYALTY_EXPENSE, credit: clawback });
  }

  return postJournalEntry(db, {
    referenceType: 'sale_return',
    referenceId: returnRec.returnNumber,
    description: `قيد مرتجع مبيعات #${returnRec.returnNumber} على فاتورة #${order.orderNumber}`,
    lines,
    postedBy,
    createdAt: returnRec.createdAt,
  });
}

export function postSupplyApprovalJournal(
  db: DatabaseSchema,
  invoice: SupplyInvoice,
  postedBy: string
): JournalEntry | null {
  const amount = r2(Math.max(0, Number(invoice.totalAmount) || 0));
  if (amount <= 0) return null;
  return postJournalEntry(db, {
    referenceType: 'supply_approve',
    referenceId: invoice.invoiceNumber,
    description: `قيد اعتماد فاتورة توريد #${invoice.invoiceNumber} (${invoice.supplierName})`,
    lines: [
      { accountCode: COA_CODES.INVENTORY, debit: amount },
      { accountCode: COA_CODES.ACCOUNTS_PAYABLE, credit: amount },
    ],
    postedBy,
    createdAt: invoice.reviewedAt || invoice.createdAt,
  });
}

export function postSupplierPaymentJournal(
  db: DatabaseSchema,
  invoiceNumber: string,
  supplierName: string,
  amount: number,
  accountId: TreasuryAccountId,
  postedBy: string,
  createdAt?: string
): JournalEntry | null {
  const clean = r2(Math.max(0, amount));
  if (clean <= 0) return null;
  return postJournalEntry(db, {
    referenceType: 'supply_payment',
    referenceId: invoiceNumber,
    description: `قيد سداد مستحقات مورد (${supplierName}) على فاتورة #${invoiceNumber}`,
    lines: [
      { accountCode: COA_CODES.ACCOUNTS_PAYABLE, debit: clean },
      { accountCode: treasuryAccountToCoaCode(accountId), credit: clean },
    ],
    postedBy,
    createdAt,
  });
}

export function postShiftCloseJournal(
  db: DatabaseSchema,
  shift: PosShift,
  netCashToSafe: number,
  variance: number,
  postedBy: string
): JournalEntry | null {
  const toSafe = r2(Math.max(0, netCashToSafe));
  const cleanVar = r2(variance);
  const lines: PostJournalInput['lines'] = [];

  if (toSafe > 0) {
    lines.push({ accountCode: COA_CODES.MAIN_SAFE, debit: toSafe });
    lines.push({ accountCode: COA_CODES.POS_CASH_DRAWER, credit: toSafe });
  }
  if (cleanVar < 0) {
    // Cash shortage: Dr Cash Over/Short expense, Cr POS Drawer
    const shortage = Math.abs(cleanVar);
    lines.push({ accountCode: COA_CODES.CASH_OVER_SHORT, debit: shortage, memo: 'عجز درج وردية' });
    lines.push({ accountCode: COA_CODES.POS_CASH_DRAWER, credit: shortage });
  } else if (cleanVar > 0) {
    // Cash surplus: Dr POS Drawer, Cr Cash Over/Short
    lines.push({ accountCode: COA_CODES.POS_CASH_DRAWER, debit: cleanVar });
    lines.push({ accountCode: COA_CODES.CASH_OVER_SHORT, credit: cleanVar, memo: 'فائض درج وردية' });
  }

  if (lines.length < 2) return null;
  return postJournalEntry(db, {
    referenceType: 'shift_close',
    referenceId: shift.shiftNumber,
    description: `قيد تقفيل وردية #${shift.shiftNumber} وترحيل النقدية للخزينة`,
    lines,
    postedBy,
    createdAt: shift.closedAt || new Date().toISOString(),
  });
}

export function postPosExpenseJournal(
  db: DatabaseSchema,
  expense: PosExpense,
  fromDrawer: boolean,
  postedBy: string,
  treasuryAccountId?: TreasuryAccountId
): JournalEntry | null {
  const amt = r2(Math.max(0, Number(expense.amount) || 0));
  if (amt <= 0) return null;
  const creditAccountCode = fromDrawer
    ? COA_CODES.POS_CASH_DRAWER
    : treasuryAccountToCoaCode(treasuryAccountId || expense.accountId || 'main_safe');
  return postJournalEntry(db, {
    referenceType: 'pos_expense',
    referenceId: expense.id,
    description: `قيد مصروف تشغيلي: ${expense.title}`,
    lines: [
      { accountCode: COA_CODES.OPERATING_EXPENSES, debit: amt, memo: expense.category },
      { accountCode: creditAccountCode, credit: amt },
    ],
    postedBy,
    createdAt: expense.createdAt,
  });
}

export function postInventoryAdjustmentJournal(
  db: DatabaseSchema,
  adjustment: InventoryAdjustment,
  postedBy: string
): JournalEntry | null {
  const impact = r2(Number(adjustment.totalCostImpact) || 0);
  if (Math.abs(impact) < 0.01) return null;
  const absAmt = Math.abs(impact);
  const lines: PostJournalInput['lines'] =
    impact < 0
      ? [
          { accountCode: COA_CODES.INVENTORY_SHRINKAGE, debit: absAmt, memo: adjustment.reasonLabel },
          { accountCode: COA_CODES.INVENTORY, credit: absAmt },
        ]
      : [
          { accountCode: COA_CODES.INVENTORY, debit: absAmt, memo: adjustment.reasonLabel },
          { accountCode: COA_CODES.INVENTORY_SHRINKAGE, credit: absAmt },
        ];
  return postJournalEntry(db, {
    referenceType: 'inventory_adjustment',
    referenceId: adjustment.adjustmentNumber,
    description: `قيد تسوية جرد #${adjustment.adjustmentNumber}: ${adjustment.productName}`,
    lines,
    postedBy,
    createdAt: adjustment.createdAt,
  });
}

/**
 * Reverses all non-reversed journal entries matching (referenceTypes, referenceId)
 * by posting exact mirrored Dr <-> Cr entries while keeping original rows immutable.
 */
export function reverseJournalEntriesForReference(
  db: DatabaseSchema,
  referenceTypes: JournalEntry['referenceType'][],
  referenceId: string,
  reason: string,
  postedBy: string,
  options?: { skipLockCheck?: boolean }
): JournalEntry[] {
  if (!referenceId || !Array.isArray(db.journalEntries)) return [];
  const typeSet = new Set(referenceTypes);
  const targets = db.journalEntries.filter(
    (e) => typeSet.has(e.referenceType) && e.referenceId === referenceId && !e.reversed
  );
  const reversals: JournalEntry[] = [];
  for (const orig of targets) {
    const rev = postJournalEntry(db, {
      referenceType: 'reversal',
      referenceId: orig.referenceId,
      description: `قيد عكسي للقيد ${orig.entryNumber} (${reason})`,
      lines: orig.lines.map((l) => ({
        accountCode: l.accountCode,
        debit: l.credit,
        credit: l.debit,
        memo: l.memo ? `عكس: ${l.memo}` : `عكس ${orig.entryNumber}`,
      })),
      postedBy,
      reversalOfEntryId: orig.id,
      skipLockCheck: options?.skipLockCheck,
    });
    if (rev) {
      orig.reversed = true;
      reversals.push(rev);
    }
  }
  return reversals;
}

export function postShiftOpenFloatJournal(
  db: DatabaseSchema,
  shiftNumber: string,
  amountFromSafe: number,
  postedBy: string
): JournalEntry | null {
  const clean = r2(Math.max(0, amountFromSafe));
  if (clean <= 0) return null;
  return postJournalEntry(db, {
    referenceType: 'shift_open',
    referenceId: shiftNumber,
    description: `قيد عهدة افتتاحية لدرج الوردية #${shiftNumber} من الخزينة الرئيسية`,
    lines: [
      { accountCode: COA_CODES.POS_CASH_DRAWER, debit: clean },
      { accountCode: COA_CODES.MAIN_SAFE, credit: clean },
    ],
    postedBy,
  });
}

export function postShiftOpenFloatReturnOrShortageJournal(
  db: DatabaseSchema,
  shiftNumber: string,
  shortfallAmount: number,
  reasonMode: 'returned_to_safe' | 'opening_shortage',
  postedBy: string,
  memo?: string
): JournalEntry | null {
  const clean = r2(Math.max(0, shortfallAmount));
  if (clean <= 0) return null;
  const debitCode =
    reasonMode === 'opening_shortage' ? COA_CODES.CASH_OVER_SHORT : COA_CODES.MAIN_SAFE;
  return postJournalEntry(db, {
    referenceType: 'shift_open',
    referenceId: shiftNumber,
    description:
      reasonMode === 'opening_shortage'
        ? `تسوية عجز فكّة مرحّلة عند فتح الوردية #${shiftNumber}${memo ? ` (${memo})` : ''}`
        : `رد فائض فكّة مرحّلة للخزينة عند فتح الوردية #${shiftNumber}`,
    lines: [
      { accountCode: debitCode, debit: clean, memo },
      { accountCode: COA_CODES.POS_CASH_DRAWER, credit: clean },
    ],
    postedBy,
  });
}

export function postCashMovementJournal(
  db: DatabaseSchema,
  type: 'cash_drop' | 'cash_topup',
  shiftNumber: string,
  amount: number,
  reason: string,
  postedBy: string
): JournalEntry | null {
  const clean = r2(Math.max(0, amount));
  if (clean <= 0) return null;
  const isDrop = type === 'cash_drop';
  return postJournalEntry(db, {
    referenceType: 'cash_movement',
    referenceId: `${shiftNumber}-${Date.now().toString().slice(-4)}`,
    description: isDrop
      ? `قيد توريد نقدي منتصف الوردية #${shiftNumber} للخزينة (${reason})`
      : `قيد تغذية درج الوردية #${shiftNumber} من الخزينة (${reason})`,
    lines: isDrop
      ? [
          { accountCode: COA_CODES.MAIN_SAFE, debit: clean },
          { accountCode: COA_CODES.POS_CASH_DRAWER, credit: clean },
        ]
      : [
          { accountCode: COA_CODES.POS_CASH_DRAWER, debit: clean },
          { accountCode: COA_CODES.MAIN_SAFE, credit: clean },
        ],
    postedBy,
  });
}

export function postRiderCodSettlementJournal(
  db: DatabaseSchema,
  referenceId: string,
  totalAmount: number,
  toDrawer: boolean,
  postedBy: string,
  options?: { expectedCodTotal?: number; riderSummary?: string }
): JournalEntry | null {
  const clean = r2(Math.max(0, totalAmount));
  const expected = r2(Math.max(0, options?.expectedCodTotal ?? clean));
  const creditCustody = expected > 0 ? expected : clean;
  if (clean <= 0 && creditCustody <= 0) return null;

  const diff = r2(clean - creditCustody);
  const lines: PostJournalInput['lines'] = [];
  if (clean > 0) {
    lines.push({ accountCode: toDrawer ? COA_CODES.POS_CASH_DRAWER : COA_CODES.MAIN_SAFE, debit: clean });
  }
  if (diff < -0.005) {
    lines.push({
      accountCode: COA_CODES.CASH_OVER_SHORT,
      debit: Math.abs(diff),
      memo: `عجز تحصيل مندوب (${options?.riderSummary || referenceId})`,
    });
  }
  lines.push({ accountCode: COA_CODES.RIDER_COD_CUSTODY, credit: creditCustody });
  if (diff > 0.005) {
    lines.push({
      accountCode: COA_CODES.CASH_OVER_SHORT,
      credit: diff,
      memo: `فائض تحصيل مندوب (${options?.riderSummary || referenceId})`,
    });
  }

  return postJournalEntry(db, {
    referenceType: 'rider_cod_settlement',
    referenceId,
    description: `قيد توريد وتحصيل عهدة مناديب التوصيل (${referenceId})${options?.riderSummary ? ` — ${options.riderSummary}` : ''}`,
    lines,
    postedBy,
  });
}

export function postCreditCollectionJournal(
  db: DatabaseSchema,
  customerPhone: string,
  amount: number,
  target: 'drawer' | TreasuryAccountId,
  referenceId: string,
  postedBy: string
): JournalEntry | null {
  const clean = r2(Math.max(0, amount));
  if (clean <= 0) return null;
  const debitAccount =
    target === 'drawer' ? COA_CODES.POS_CASH_DRAWER : treasuryAccountToCoaCode(target);
  return postJournalEntry(db, {
    referenceType: 'credit_collection',
    referenceId,
    description: `قيد تحصيل دفعة ذمم عملاء آجل (${customerPhone})`,
    lines: [
      { accountCode: debitAccount, debit: clean },
      { accountCode: COA_CODES.ACCOUNTS_RECEIVABLE, credit: clean },
    ],
    postedBy,
  });
}

export function postPaymentReclassJournal(
  db: DatabaseSchema,
  orderNumber: string,
  oldMethod: string,
  newMethod: string,
  amount: number,
  useDrawerForCash: boolean,
  postedBy: string
): JournalEntry | null {
  const clean = r2(Math.max(0, amount));
  if (clean <= 0 || oldMethod === newMethod) return null;
  const mapMethodToCoa = (m: string): string => {
    if (m === 'instapay') return COA_CODES.INSTAPAY_BANK;
    if (m === 'vodafone_cash') return COA_CODES.VODAFONE_WALLET;
    if (m === 'card') return COA_CODES.CARD_BANK;
    if (m === 'credit') return COA_CODES.ACCOUNTS_RECEIVABLE;
    if (m === 'vip_wallet') return COA_CODES.VIP_WALLET_LIABILITY;
    return useDrawerForCash ? COA_CODES.POS_CASH_DRAWER : COA_CODES.MAIN_SAFE;
  };
  const oldCode = mapMethodToCoa(oldMethod);
  const newCode = mapMethodToCoa(newMethod);
  if (oldCode === newCode) return null;
  return postJournalEntry(db, {
    referenceType: 'payment_reclass',
    referenceId: orderNumber,
    description: `قيد تصحيح وسيلة الدفع للفاتورة #${orderNumber} (${oldMethod} ← ${newMethod})`,
    lines: [
      { accountCode: newCode, debit: clean },
      { accountCode: oldCode, credit: clean },
    ],
    postedBy,
  });
}

export function postSupplyReturnJournal(
  db: DatabaseSchema,
  invoiceNumber: string,
  supplierName: string,
  totalReturnAmount: number,
  cashRefundAmount: number,
  refundAccountId: TreasuryAccountId,
  postedBy: string
): JournalEntry | null {
  const cleanTotal = r2(Math.max(0, totalReturnAmount));
  if (cleanTotal <= 0) return null;
  const cleanRefund = r2(Math.min(cleanTotal, Math.max(0, cashRefundAmount)));
  const apReduction = r2(Math.max(0, cleanTotal - cleanRefund));
  const lines: PostJournalInput['lines'] = [];
  if (apReduction > 0) {
    lines.push({ accountCode: COA_CODES.ACCOUNTS_PAYABLE, debit: apReduction });
  }
  if (cleanRefund > 0) {
    lines.push({ accountCode: treasuryAccountToCoaCode(refundAccountId), debit: cleanRefund });
  }
  lines.push({ accountCode: COA_CODES.INVENTORY, credit: cleanTotal });
  return postJournalEntry(db, {
    referenceType: 'supply_return',
    referenceId: invoiceNumber,
    description: `قيد مرتجع مشتريات للمورد (${supplierName}) على فاتورة #${invoiceNumber}`,
    lines,
    postedBy,
  });
}

export function postTreasuryTransferJournal(
  db: DatabaseSchema,
  fromAccountId: TreasuryAccountId,
  toAccountId: TreasuryAccountId,
  amount: number,
  referenceId: string,
  notes: string | undefined,
  postedBy: string
): JournalEntry | null {
  const clean = r2(Math.max(0, amount));
  if (clean <= 0 || fromAccountId === toAccountId) return null;
  return postJournalEntry(db, {
    referenceType: 'treasury_tx',
    referenceId,
    description: `قيد تحويل مالي داخلي #${referenceId}${notes ? ` (${notes})` : ''}`,
    lines: [
      { accountCode: treasuryAccountToCoaCode(toAccountId), debit: clean },
      { accountCode: treasuryAccountToCoaCode(fromAccountId), credit: clean },
    ],
    postedBy,
  });
}

export function postTreasuryVoucherJournal(
  db: DatabaseSchema,
  tx: TreasuryTransaction,
  postedBy: string
): JournalEntry | null {
  const clean = r2(Math.max(0, Number(tx.amount) || 0));
  if (clean <= 0) return null;
  const cashCode = treasuryAccountToCoaCode(tx.accountId);
  let counterCode: string = COA_CODES.OWNER_EQUITY;
  switch (tx.category) {
    case 'owner_deposit':
    case 'owner_withdrawal':
      counterCode = COA_CODES.OWNER_EQUITY;
      break;
    case 'general_expense':
      counterCode = COA_CODES.OPERATING_EXPENSES;
      break;
    case 'supplier_payment':
      counterCode = COA_CODES.ACCOUNTS_PAYABLE;
      break;
    case 'customer_debt_collection':
      counterCode = COA_CODES.ACCOUNTS_RECEIVABLE;
      break;
    default:
      counterCode = tx.direction === 'out' ? COA_CODES.OPERATING_EXPENSES : COA_CODES.OWNER_EQUITY;
      break;
  }
  return postJournalEntry(db, {
    referenceType: 'treasury_tx',
    referenceId: tx.txNumber,
    description: `قيد سند خزينة #${tx.txNumber}: ${tx.title}`,
    lines:
      tx.direction === 'in'
        ? [
            { accountCode: cashCode, debit: clean },
            { accountCode: counterCode, credit: clean },
          ]
        : [
            { accountCode: counterCode, debit: clean },
            { accountCode: cashCode, credit: clean },
          ],
    postedBy,
    createdAt: tx.createdAt,
  });
}

export function postVipManualAdjustmentJournal(
  db: DatabaseSchema,
  phone: string,
  amount: number,
  direction: 'issue' | 'redeem',
  description: string,
  postedBy: string
): JournalEntry | null {
  const clean = r2(Math.max(0, amount));
  if (clean <= 0) return null;
  return postJournalEntry(db, {
    referenceType: 'vip_adjustment',
    referenceId: `VIP-${phone}`,
    description,
    lines:
      direction === 'issue'
        ? [
            { accountCode: COA_CODES.VIP_LOYALTY_EXPENSE, debit: clean },
            { accountCode: COA_CODES.VIP_WALLET_LIABILITY, credit: clean },
          ]
        : [
            { accountCode: COA_CODES.VIP_WALLET_LIABILITY, debit: clean },
            { accountCode: COA_CODES.VIP_LOYALTY_EXPENSE, credit: clean },
          ],
    postedBy,
  });
}

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  accountType: string;
  normalBalance: 'debit' | 'credit';
  totalDebit: number;
  totalCredit: number;
  netDebitBalance: number;
  netCreditBalance: number;
}

export interface TrialBalanceReport {
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalCredit: number;
  totalClosingDebit: number;
  totalClosingCredit: number;
  isBalanced: boolean;
  entriesCount: number;
}

export function buildTrialBalance(
  entries: JournalEntry[],
  dateFilter?: FinancialDateRangeFilter
): TrialBalanceReport {
  const filtered = (entries || []).filter((e) =>
    isTimestampInCairoDateRange(e.createdAt || e.entryDate, dateFilter)
  );

  const map = new Map<string, { debit: number; credit: number }>();
  for (const acc of CHART_OF_ACCOUNTS) {
    map.set(acc.code, { debit: 0, credit: 0 });
  }

  for (const entry of filtered) {
    for (const line of entry.lines || []) {
      const curr = map.get(line.accountCode) || { debit: 0, credit: 0 };
      curr.debit = r2(curr.debit + (Number(line.debit) || 0));
      curr.credit = r2(curr.credit + (Number(line.credit) || 0));
      map.set(line.accountCode, curr);
    }
  }

  const rows: TrialBalanceRow[] = [];
  let sumDebit = 0;
  let sumCredit = 0;
  let sumClosingDebit = 0;
  let sumClosingCredit = 0;

  for (const [code, totals] of map.entries()) {
    if (totals.debit === 0 && totals.credit === 0) continue;
    const def = COA_BY_CODE[code];
    const net = r2(totals.debit - totals.credit);
    const netDebitBalance = net > 0 ? net : 0;
    const netCreditBalance = net < 0 ? Math.abs(net) : 0;

    sumDebit = r2(sumDebit + totals.debit);
    sumCredit = r2(sumCredit + totals.credit);
    sumClosingDebit = r2(sumClosingDebit + netDebitBalance);
    sumClosingCredit = r2(sumClosingCredit + netCreditBalance);

    rows.push({
      accountCode: code,
      accountName: def?.nameAr || getAccountNameAr(code),
      accountType: def?.type || 'asset',
      normalBalance: def?.normalBalance || 'debit',
      totalDebit: totals.debit,
      totalCredit: totals.credit,
      netDebitBalance,
      netCreditBalance,
    });
  }

  rows.sort((a, b) => a.accountCode.localeCompare(b.accountCode));

  return {
    rows,
    totalDebit: sumDebit,
    totalCredit: sumCredit,
    totalClosingDebit: sumClosingDebit,
    totalClosingCredit: sumClosingCredit,
    isBalanced:
      Math.abs(sumDebit - sumCredit) <= 0.02 &&
      Math.abs(sumClosingDebit - sumClosingCredit) <= 0.02,
    entriesCount: filtered.length,
  };
}

export interface AccountingStatementsReport {
  incomeStatement: {
    revenues: number;
    contraRevenues: number;
    netRevenue: number;
    cogs: number;
    grossProfit: number;
    operatingExpenses: number;
    netIncome: number;
  };
  balanceSheet: {
    totalAssets: number;
    totalLiabilities: number;
    totalEquity: number;
    currentPeriodNetIncome: number;
    totalLiabilitiesAndEquity: number;
    isBalanced: boolean;
  };
  trialBalance: TrialBalanceReport;
}

export function buildAccountingStatements(
  entries: JournalEntry[],
  dateFilter?: FinancialDateRangeFilter
): AccountingStatementsReport {
  const tb = buildTrialBalance(entries, dateFilter);

  let revenues = 0;
  let contraRevenues = 0;
  let cogs = 0;
  let operatingExpenses = 0;
  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquity = 0;

  for (const row of tb.rows) {
    const netDebit = r2(row.totalDebit - row.totalCredit);
    const netCredit = r2(row.totalCredit - row.totalDebit);

    if (row.accountType === 'asset') {
      totalAssets = r2(totalAssets + netDebit);
    } else if (row.accountType === 'liability') {
      totalLiabilities = r2(totalLiabilities + netCredit);
    } else if (row.accountType === 'equity') {
      totalEquity = r2(totalEquity + netCredit);
    } else if (row.accountType === 'revenue') {
      if (row.normalBalance === 'debit') {
        contraRevenues = r2(contraRevenues + netDebit);
      } else {
        revenues = r2(revenues + netCredit);
      }
    } else if (row.accountType === 'cogs') {
      cogs = r2(cogs + netDebit);
    } else if (row.accountType === 'expense') {
      operatingExpenses = r2(operatingExpenses + netDebit);
    }
  }

  const netRevenue = r2(revenues - contraRevenues);
  const grossProfit = r2(netRevenue - cogs);
  const netIncome = r2(grossProfit - operatingExpenses);
  const totalLiabilitiesAndEquity = r2(totalLiabilities + totalEquity + netIncome);

  return {
    incomeStatement: {
      revenues,
      contraRevenues,
      netRevenue,
      cogs,
      grossProfit,
      operatingExpenses,
      netIncome,
    },
    balanceSheet: {
      totalAssets,
      totalLiabilities,
      totalEquity,
      currentPeriodNetIncome: netIncome,
      totalLiabilitiesAndEquity,
      isBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) <= 0.05,
    },
    trialBalance: tb,
  };
}
