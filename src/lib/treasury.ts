import {
  DatabaseSchema,
  Order,
  TreasuryAccountId,
  TreasuryTransaction,
} from '@/types/store';
import { nextDocumentSequence } from '@/lib/inventory-ledger';

export const TREASURY_ACCOUNT_META: Record<
  TreasuryAccountId,
  { id: TreasuryAccountId; label: string; subtitle: string }
> = {
  main_safe: {
    id: 'main_safe',
    label: 'الخزينة النقدية الرئيسية',
    subtitle: 'استلام تقفيل درج الورديات النقدي والمصروفات وتوريدات الكاش',
  },
  instapay_bank: {
    id: 'instapay_bank',
    label: 'حساب إنستاباي / البنك',
    subtitle: 'تحويلات InstaPay الفورية من الكاشير والمتجر الإلكتروني',
  },
  vodafone_wallet: {
    id: 'vodafone_wallet',
    label: 'محفظة فودافون كاش',
    subtitle: 'أرصدة ومدفوعات محفظة الكاش الإلكترونية',
  },
  card_bank: {
    id: 'card_bank',
    label: 'حساب ماكينة الفيزا (POS Card)',
    subtitle: 'مقبوضات بطاقات الدفع البنكية على ماكينة الفرع',
  },
};

export interface TreasuryAccountBalance {
  accountId: TreasuryAccountId;
  label: string;
  subtitle: string;
  totalIn: number;
  totalOut: number;
  balance: number;
}

export function calculateTreasuryBalances(
  transactions: TreasuryTransaction[] | undefined
): {
  accounts: Record<TreasuryAccountId, TreasuryAccountBalance>;
  totalLiquidity: number;
} {
  const accounts = {} as Record<TreasuryAccountId, TreasuryAccountBalance>;
  for (const key of Object.keys(TREASURY_ACCOUNT_META) as TreasuryAccountId[]) {
    const meta = TREASURY_ACCOUNT_META[key];
    accounts[key] = {
      accountId: key,
      label: meta.label,
      subtitle: meta.subtitle,
      totalIn: 0,
      totalOut: 0,
      balance: 0,
    };
  }

  for (const tx of transactions || []) {
    const bucket = accounts[tx.accountId];
    if (!bucket) continue;
    const amt = Math.max(0, Math.round((Number(tx.amount) || 0) * 100) / 100);
    if (tx.direction === 'in') {
      bucket.totalIn = Math.round((bucket.totalIn + amt) * 100) / 100;
    } else {
      bucket.totalOut = Math.round((bucket.totalOut + amt) * 100) / 100;
    }
    bucket.balance = Math.round((bucket.totalIn - bucket.totalOut) * 100) / 100;
  }

  const totalLiquidity =
    Math.round(
      Object.values(accounts).reduce((sum, a) => sum + a.balance, 0) * 100
    ) / 100;

  return { accounts, totalLiquidity };
}

export function recordTreasuryTransaction(
  db: DatabaseSchema,
  params: {
    accountId: TreasuryAccountId;
    direction: 'in' | 'out';
    category: TreasuryTransaction['category'];
    amount: number;
    referenceId?: string;
    title: string;
    notes?: string;
    recordedBy: string;
  }
): TreasuryTransaction | null {
  const cleanAmount = Math.round((Number(params.amount) || 0) * 100) / 100;
  if (cleanAmount <= 0) return null;

  if (!Array.isArray(db.treasuryTransactions)) {
    db.treasuryTransactions = [];
  }

  const tx: TreasuryTransaction = {
    id: `trs-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
    txNumber: nextDocumentSequence(db, 'treasury_tx', 'TR'),
    accountId: params.accountId,
    direction: params.direction,
    category: params.category,
    amount: cleanAmount,
    referenceId: params.referenceId,
    title: params.title,
    notes: params.notes,
    recordedBy: params.recordedBy,
    createdAt: new Date().toISOString(),
  };

  db.treasuryTransactions.unshift(tx);
  return tx;
}

export function paymentMethodToTreasuryAccount(method?: string): TreasuryAccountId | null {
  if (method === 'instapay') return 'instapay_bank';
  if (method === 'vodafone_cash') return 'vodafone_wallet';
  if (method === 'card') return 'card_bank';
  return null;
}

/**
 * Idempotently posts an order's electronic payment leg(s) (InstaPay / Vodafone Cash / Visa Card)
 * into Treasury immediately upon sale/delivery so Treasury matches GL 1130/1140/1150 in real time.
 */
export function recordOrderElectronicTreasury(
  db: DatabaseSchema,
  order: Order,
  recordedBy: string
): TreasuryTransaction[] {
  const created: TreasuryTransaction[] = [];
  if (!order || !order.orderNumber) return created;
  if (!Array.isArray(db.treasuryTransactions)) db.treasuryTransactions = [];

  const legs: Array<{ accountId: TreasuryAccountId; amount: number; label: string }> = [];
  if (order.paymentMethod === 'split' && Array.isArray(order.paymentSplits)) {
    for (const sp of order.paymentSplits) {
      const acc = paymentMethodToTreasuryAccount(sp.method);
      const amt = Math.round((Number(sp.amount) || 0) * 100) / 100;
      if (acc && amt > 0) {
        legs.push({ accountId: acc, amount: amt, label: TREASURY_ACCOUNT_META[acc].label });
      }
    }
  } else {
    const acc = paymentMethodToTreasuryAccount(order.paymentMethod);
    const amt = Math.round((Number(order.total) || 0) * 100) / 100;
    if (acc && amt > 0) {
      legs.push({ accountId: acc, amount: amt, label: TREASURY_ACCOUNT_META[acc].label });
    }
  }

  for (const leg of legs) {
    const alreadyRecorded = db.treasuryTransactions.some(
      (t) =>
        t.referenceId === order.orderNumber &&
        t.accountId === leg.accountId &&
        t.direction === 'in' &&
        t.category === 'electronic_settlement' &&
        !t.reversed
    );
    if (alreadyRecorded) continue;
    const tx = recordTreasuryTransaction(db, {
      accountId: leg.accountId,
      direction: 'in',
      category: 'electronic_settlement',
      amount: leg.amount,
      referenceId: order.orderNumber,
      title: `تحصيل إلكتروني (${leg.label}) للفاتورة #${order.orderNumber}`,
      recordedBy,
    });
    if (tx) created.push(tx);
  }
  return created;
}

/**
 * Reverses any direct Treasury receipts recorded against a cancelled/deleted/edited order.
 */
export function reverseOrderDirectTreasury(
  db: DatabaseSchema,
  orderNumber: string,
  reason: string,
  recordedBy: string
): TreasuryTransaction[] {
  const reversals: TreasuryTransaction[] = [];
  if (!orderNumber || !Array.isArray(db.treasuryTransactions)) return reversals;

  const originals = db.treasuryTransactions.filter(
    (t) =>
      t.referenceId === orderNumber &&
      t.direction === 'in' &&
      !t.reversed &&
      !t.reversalOfTxId
  );

  for (const orig of originals) {
    const rev = recordTreasuryTransaction(db, {
      accountId: orig.accountId,
      direction: 'out',
      category: orig.category,
      amount: orig.amount,
      referenceId: orderNumber,
      title: `عكس تحصيل #${orderNumber} (${reason})`,
      notes: `قيد عكسي تلقائي للحركة #${orig.txNumber}`,
      recordedBy,
    });
    if (rev) {
      rev.reversalOfTxId = orig.id;
      orig.reversed = true;
      orig.reversedAt = new Date().toISOString();
      orig.reversedBy = recordedBy;
      orig.reversalTxId = rev.id;
      reversals.push(rev);
    }
  }
  return reversals;
}
