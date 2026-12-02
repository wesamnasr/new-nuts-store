/**
 * Certified Chart of Accounts (شجرة الحسابات القياسية لنشاط المحامص والتجزئة)
 * Pure client- & server-safe module.
 */

import type { JournalAccountType, TreasuryAccountId } from '@/types/store';

export interface AccountDefinition {
  code: string;
  nameAr: string;
  type: JournalAccountType;
  normalBalance: 'debit' | 'credit';
  description?: string;
}

export const COA_CODES = {
  // Assets (1xxx)
  POS_CASH_DRAWER: '1110',
  MAIN_SAFE: '1120',
  INSTAPAY_BANK: '1130',
  VODAFONE_WALLET: '1140',
  CARD_BANK: '1150',
  RIDER_COD_CUSTODY: '1160',
  ACCOUNTS_RECEIVABLE: '1210',
  INVENTORY: '1310',

  // Liabilities (2xxx)
  ACCOUNTS_PAYABLE: '2110',
  VIP_WALLET_LIABILITY: '2120',
  VAT_OUTPUT_PAYABLE: '2130',

  // Equity (3xxx)
  OWNER_EQUITY: '3100',

  // Revenue (4xxx)
  POS_SALES_REVENUE: '4110',
  ONLINE_SALES_REVENUE: '4120',
  SHIPPING_REVENUE: '4130',
  SALES_RETURNS: '4210',
  SALES_DISCOUNTS: '4220',

  // COGS & Expenses (5xxx)
  COGS: '5110',
  OPERATING_EXPENSES: '5210',
  INVENTORY_SHRINKAGE: '5220',
  CASH_OVER_SHORT: '5230',
  VIP_LOYALTY_EXPENSE: '5240',
} as const;

export const CHART_OF_ACCOUNTS: AccountDefinition[] = [
  { code: '1110', nameAr: 'درج الكاشير النقدي (تحت التقفيل)', type: 'asset', normalBalance: 'debit' },
  { code: '1120', nameAr: 'الخزينة النقدية الرئيسية', type: 'asset', normalBalance: 'debit' },
  { code: '1130', nameAr: 'حساب إنستاباي والبنك', type: 'asset', normalBalance: 'debit' },
  { code: '1140', nameAr: 'محفظة فودافون كاش', type: 'asset', normalBalance: 'debit' },
  { code: '1150', nameAr: 'حساب ماكينة الفيزا (POS Card)', type: 'asset', normalBalance: 'debit' },
  { code: '1160', nameAr: 'عهدة مناديب التوصيل (COD)', type: 'asset', normalBalance: 'debit' },
  { code: '1210', nameAr: 'ذمم العملاء (البيع الآجل)', type: 'asset', normalBalance: 'debit' },
  { code: '1310', nameAr: 'مخزون البضاعة (خام ومحمص وتغليف)', type: 'asset', normalBalance: 'debit' },
  { code: '2110', nameAr: 'ذمم الموردين (مستحقات التوريد)', type: 'liability', normalBalance: 'credit' },
  { code: '2120', nameAr: 'التزام محافظ ولاء العملاء (كاش باك VIP)', type: 'liability', normalBalance: 'credit' },
  { code: '2130', nameAr: 'ضريبة القيمة المضافة المخرجات', type: 'liability', normalBalance: 'credit' },
  { code: '3100', nameAr: 'رأس المال والأرباح المحتجزة', type: 'equity', normalBalance: 'credit' },
  { code: '4110', nameAr: 'إيراد مبيعات الكاشير المباشر', type: 'revenue', normalBalance: 'credit' },
  { code: '4120', nameAr: 'إيراد مبيعات المتجر الإلكتروني', type: 'revenue', normalBalance: 'credit' },
  { code: '4130', nameAr: 'إيرادات التوصيل والشحن', type: 'revenue', normalBalance: 'credit' },
  { code: '4210', nameAr: 'مردودات ومسموحات المبيعات', type: 'revenue', normalBalance: 'debit' },
  { code: '4220', nameAr: 'خصومات المبيعات والكوبونات', type: 'revenue', normalBalance: 'debit' },
  { code: '5110', nameAr: 'تكلفة البضاعة المباعة (COGS)', type: 'cogs', normalBalance: 'debit' },
  { code: '5210', nameAr: 'مصروفات تشغيلية ونثرية', type: 'expense', normalBalance: 'debit' },
  { code: '5220', nameAr: 'عجز وهالك الجرد والتحميص والتالف', type: 'expense', normalBalance: 'debit' },
  { code: '5230', nameAr: 'فروق عجز / فائض درج الكاشير', type: 'expense', normalBalance: 'debit' },
  { code: '5240', nameAr: 'مصروف نقاط وكاش باك الولاء', type: 'expense', normalBalance: 'debit' },
];

export const COA_BY_CODE: Record<string, AccountDefinition> = Object.fromEntries(
  CHART_OF_ACCOUNTS.map((a) => [a.code, a])
);

export function getAccountNameAr(code: string): string {
  return COA_BY_CODE[code]?.nameAr || `حساب #${code}`;
}

export function treasuryAccountToCoaCode(accountId: TreasuryAccountId): string {
  switch (accountId) {
    case 'instapay_bank':
      return COA_CODES.INSTAPAY_BANK;
    case 'vodafone_wallet':
      return COA_CODES.VODAFONE_WALLET;
    case 'card_bank':
      return COA_CODES.CARD_BANK;
    case 'main_safe':
    default:
      return COA_CODES.MAIN_SAFE;
  }
}
