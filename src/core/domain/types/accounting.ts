export type TreasuryAccountId =
  | 'main_safe'
  | 'instapay_bank'
  | 'vodafone_wallet'
  | 'card_bank';

export interface TreasuryTransaction {
  id: string;
  txNumber: string;
  accountId: TreasuryAccountId;
  direction: 'in' | 'out';
  category:
    | 'shift_close'
    | 'cash_drop'
    | 'cash_topup'
    | 'electronic_settlement'
    | 'supplier_payment'
    | 'customer_debt_collection'
    | 'general_expense'
    | 'pos_expense_safe'
    | 'sale_return_refund'
    | 'rider_cod_settlement'
    | 'owner_deposit'
    | 'owner_withdrawal'
    | 'transfer';
  amount: number;
  referenceId?: string;
  title: string;
  notes?: string;
  recordedBy: string;
  reversed?: boolean;
  reversedAt?: string;
  reversedBy?: string;
  reversalTxId?: string;
  reversalOfTxId?: string;
  createdAt: string;
  offlinePendingSync?: boolean;
}

export interface PosExpense {
  id: string;
  shiftId?: string;
  registerId?: string;
  accountId?: TreasuryAccountId;
  sourceScope?: 'pos_shift' | 'accounting';
  title: string;
  amount: number;
  category: 'raw_materials' | 'packaging' | 'utilities' | 'delivery_rider' | 'other' | string;
  createdBy?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  offlinePendingSync?: boolean;
}

export interface PosPackagingCounterEntry {
  key: 'turkish_cup' | 'espresso_cold_cup' | 'snacks_cup' | 'gift_box' | string;
  label: string;
  opening: number;
  sold: number;
  expected: number;
  actual?: number;
  diff?: number;
  unitValueEgp: number;
}

export interface PosShift {
  id: string;
  shiftNumber: string; // e.g. "SHIFT-101"
  registerId?: string; // e.g. "reg-1"
  registerName?: string; // e.g. "ماكينة كاشير 1"
  cashierId?: string;
  cashierName: string;
  shiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل';
  status: 'open' | 'closed';
  startingCash?: number;
  openingCash: number;
  cashSales?: number;
  cashSalesTotal: number;
  cashReturnsTotal?: number;
  cashDropTotal?: number;      // Mid-shift cash drops transferred safely to main_safe
  cashTopupTotal?: number;     // Mid-shift change/float top-ups added to drawer
  floatCarriedForward?: number; // Closing float left in drawer for next shift (not transferred to safe)
  cashMovements?: Array<{
    id: string;
    type: 'cash_drop' | 'cash_topup';
    amount: number;
    reason?: string;
    recordedBy?: string;
    approvedBy: string;
    createdAt: string;
  }>;
  creditSalesTotal?: number;
  debtCollectionsCashTotal?: number;
  riderCodSettledTotal?: number;
  cardSales?: number;
  cardSalesTotal?: number;
  vodafoneCashTotal: number;
  instapayTotal: number;
  vipRedeemedTotal: number;
  vipCashbackIssuedTotal: number;
  expenses?: number;
  expensesTotal: number;
  expectedCash?: number;
  expectedCashInDrawer: number;
  actualCash?: number;
  actualClosingCash?: number;
  variance?: number;
  cashDifference?: number;
  ordersCount: number;
  totalRevenue: number;
  totalRawCost: number;
  totalNetProfit: number;
  cupsOpeningCount?: number;
  cupsSoldCount?: number;
  cupsExpectedRemaining?: number;
  cupsActualRemaining?: number;
  cupsDifference?: number;
  packagingCounts?: Record<string, PosPackagingCounterEntry>;
  packagingVarianceValueEgp?: number;
  treasuryTransferred?: boolean;
  startTime?: string;
  openedAt: string;
  endTime?: string;
  closedAt?: string;
  notes?: string;
}

export interface CustomExpenseCategory {
  id: string;
  key: string;
  label: string;
  monthlyBudget?: number;
  active: boolean;
}

export interface PartnerWithdrawal {
  id: string;
  withdrawalNumber: string; // e.g. "PW-1001"
  partnerId: string;        // partner-1 .. partner-4
  partnerName: string;
  productId: string;
  productName: string;
  quantityKgOrUnits: number;
  unitLabel: string;
  unitCostEgp: number;
  totalCostEgp: number;     // Deducted from partner's 25% profit share at wholesale cost
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

export type JournalAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'cogs' | 'expense';

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  memo?: string;
}

export interface JournalEntry {
  id: string;
  entryNumber: string; // e.g. "JE-2026-000001"
  entryDate: string;   // Africa/Cairo YYYY-MM-DD
  createdAt: string;
  referenceType:
    | 'pos_sale'
    | 'online_sale_delivered'
    | 'sale_return'
    | 'order_cancel'
    | 'supply_approve'
    | 'supply_payment'
    | 'supply_return'
    | 'shift_open'
    | 'shift_close'
    | 'cash_movement'
    | 'rider_cod_settlement'
    | 'payment_reclass'
    | 'pos_expense'
    | 'treasury_tx'
    | 'inventory_adjustment'
    | 'roasting_batch'
    | 'credit_collection'
    | 'vip_adjustment'
    | 'reversal'
    | 'manual';
  referenceId: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  postedBy: string;
  reversed?: boolean;
  reversalOfEntryId?: string;
}
