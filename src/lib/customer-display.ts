export interface CustomerDisplayItem {
  name: string;
  weightLabel?: string;
  roastOption?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface CustomerDisplaySnapshot {
  status: 'idle' | 'active' | 'completed';
  storeName?: string;
  currency?: string;
  items: CustomerDisplayItem[];
  subtotal: number;
  discount: number;
  vipRedeemed: number;
  shipping: number;
  taxAmount: number;
  netTotal: number;
  vipCashbackEarned: number;
  customerName?: string;
  lastCompletedOrderNumber?: string;
  lastCompletedTotal?: number;
  lastChangeDue?: number;
  updatedAt: number;
}

export const CUSTOMER_DISPLAY_CHANNEL = 'mizan_pos_customer_display';
export const CUSTOMER_DISPLAY_STORAGE_KEY = 'mizan_pos_customer_display_state_v1';
