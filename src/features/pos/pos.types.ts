import type { PosRegisterConfig } from '@/types/store';

export const ADMIN_SESSION_STORAGE_KEY = 'nuts_admin_session';
export const HELD_INVOICES_STORAGE_KEY = 'nuts_pos_held_invoices';
export const POS_ACTIVE_CART_STORAGE_KEY = 'mizan_pos_active_cart_v1';
export const POS_CART_WIDTH_STORAGE_KEY = 'nuts_pos_cart_width';
export const POS_SPLIT_PCT_STORAGE_KEY = 'mizan_pos_catalog_split_pct';
export const POS_REGISTER_STORAGE_KEY = 'mizan_pos_register_id';
export const POS_AUTO_PRINT_STORAGE_KEY = 'mizan_pos_auto_print';

export const DEFAULT_POS_REGISTERS: PosRegisterConfig[] = [
  { id: 'reg-1', name: 'ماكينة كاشير 1 (الرئيسية)', active: true },
  { id: 'reg-2', name: 'ماكينة كاشير 2 (الفرعية)', active: true },
];

export type PosPageId =
  | 'direct_sales'
  | 'boxes'
  | 'coffee_blend'
  | 'invoices_table'
  | 'shift_expenses'
  | 'online_orders';

export type PosInvoiceSourceFilter =
  | 'all_pos'
  | 'counter_takeaway'
  | 'glass_bar_dine_in'
  | 'phone_delivery'
  | 'online'
  | 'all';

export type PosOnlineDeliveryFilter =
  | 'all'
  | 'bandar_fast'
  | 'villages_scheduled'
  | 'governorate_shipping'
  | 'store_pickup';

export type PosPrintMode =
  | 'receipt'
  | 'sticker'
  | 'zreport'
  | 'return'
  | 'prep_ticket'
  | 'expense';

export interface PosScanNotice {
  ok: boolean;
  title: string;
  subtitle: string;
}

export interface PosPinChallenge {
  title: string;
  subtitle: string;
  actionLabel: string;
  onVerify: (pin: string) => Promise<{ ok: boolean; error?: string }>;
}

export interface PosCreditConfig {
  enableCreditSales: boolean;
  creditSalesRequireApproval: boolean;
}

export interface PosTaxConfig {
  enableTax: boolean;
  taxRatePercent: number;
  taxPricingMode: 'inclusive' | 'exclusive';
  taxRegistrationNumber?: string;
}
