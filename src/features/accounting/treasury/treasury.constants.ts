import type {
  SupplierRecord,
  SupplyInvoice,
  TreasuryAccountId,
  TreasuryTransaction,
} from '@/types/store';

export interface TreasuryAndLedgersModuleProps {
  readOnly?: boolean;
  canAdminister?: boolean;
  treasuryOnly?: boolean;
  supplyInvoices?: SupplyInvoice[];
  suppliers?: SupplierRecord[];
  onOpenSupplyTab?: () => void;
  onRefreshStore?: () => void;
}

export interface SupplierStatementRow {
  supplierId: string;
  supplierName: string;
  phone?: string;
  specialty?: string;
  paymentTerms?: string;
  contactPerson?: string;
  invoicesCount: number;
  totalApproved: number;
  totalPaid: number;
  totalReturned: number;
  remainingPayable: number;
}

export const ACCOUNT_ORDER: TreasuryAccountId[] = [
  'main_safe',
  'instapay_bank',
  'vodafone_wallet',
  'card_bank',
];

export const CATEGORY_LABELS: Record<TreasuryTransaction['category'], string> = {
  shift_close: 'تقفيل وردية كاشير',
  cash_drop: 'توريد نقدية للخزينة (سحب فائض)',
  cash_topup: 'تغذية درج الكاشير بفكة',
  electronic_settlement: 'تسوية دفع إلكتروني',
  supplier_payment: 'سداد دفعة لمورد',
  customer_debt_collection: 'تحصيل مديونية عميل',
  general_expense: 'مصروفات عامة / تشغيلية',
  pos_expense_safe: 'مصروف تشغيلي مباشر من الخزينة',
  sale_return_refund: 'رد نقدي لمرتجع مبيعات',
  rider_cod_settlement: 'توريد عهدة مناديب التوصيل',
  owner_deposit: 'إيداع رأس مال / تمويل خزينة',
  owner_withdrawal: 'مسحوبات مالك / إدارة',
  transfer: 'تحويل داخلي بين الحسابات',
};

import { ensureFreshDesktopLaunchSession } from '@/lib/offline-data-cache';

export function getTokenHeader(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  ensureFreshDesktopLaunchSession();
  let token = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
  if (!token) {
    try {
      const raw = localStorage.getItem('nuts_admin_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.token && (parsed?.expiresAt ? parsed.expiresAt > Date.now() : true)) {
          token = parsed.token;
        }
      }
    } catch {
      // Ignore malformed session cache
    }
  }
  return token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {};
}
