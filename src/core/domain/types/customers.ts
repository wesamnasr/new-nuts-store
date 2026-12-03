import type { PaymentMethod } from './orders';

export interface VipTransaction {
  id: string;
  date: string;
  type: 'earn' | 'redeem' | 'cashier_credit' | 'cashier_debit' | 'earned' | 'redeemed' | 'manual_cashier';
  amount?: number;
  amountEgp?: number;
  orderNumber?: string;
  description: string;
}

export interface CustomerCreditTransaction {
  id: string;
  date: string;
  type: 'credit_sale' | 'debt_payment' | 'return_deduction';
  amount: number;
  paymentMethod?: PaymentMethod;
  orderNumber?: string;
  shiftId?: string;
  recordedBy?: string;
  notes?: string;
}

export interface VipMember {
  id?: string;
  membershipCode?: string; // e.g. "HAFSA-VIP-1001"
  name?: string;
  customerName?: string;
  phone: string;          // 01XXXXXXXXX
  walletBalance?: number; // Cashback balance in EGP
  walletBalanceEgp?: number; // Alias for walletBalance in EGP
  pointsBalance: number;  // Cashback balance in EGP
  totalSpent: number;
  ordersCount: number;
  tier: 'Gold VIP' | 'Royal Platinum' | 'gold' | 'platinum';
  qrCodeValue?: string;
  joinedAt: string;
  transactions: VipTransaction[];
  pinHash?: string;       // scrypt-hashed 4-digit security PIN
  hasPin?: boolean;        // Public indicator if PIN is configured
  allowCredit?: boolean;  // Admin flag allowing customer to purchase on credit (البيع الآجل)
  creditLimit?: number;   // Max permitted unpaid credit debt in EGP
  creditBalanceDue?: number; // Current unpaid credit debt owed by customer
  creditBalance?: number;    // Alias for creditBalanceDue
  creditTransactions?: CustomerCreditTransaction[];
}

export interface FlashPromotionItem {
  productId: string;
  productName: string;
  weightGrams: number;
  weightLabel: string;
  quantity: number;
  unitCost: number;        // Computed from product.costPerKg
  unitRetailPrice: number; // Computed from product.pricePerKg
}

export interface FlashPromotion {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  badgeText?: string;
  items?: FlashPromotionItem[];
  bundleItemsSummary?: string;
  packagingCost?: number;
  totalRawCost?: number;         // Sum of item costs + packagingCost (from Arafat's sheet)
  costPrice?: number;            // Alias for totalRawCost
  originalRetailPrice?: number;
  originalPrice?: number;        // Alias for originalRetailPrice
  promoPrice: number;
  discountedPrice?: number;      // Alias for promoPrice
  netProfitEgp?: number;         // promoPrice - totalRawCost
  profitMarginPercent?: number;  // (netProfitEgp / promoPrice) * 100
  minSafeMarginPercent?: number; // Default 15%
  isProfitSafe?: boolean;
  active: boolean;
  isVipOnly?: boolean;
  endsAt: string;
  image: string;
}

export type Promotion = FlashPromotion;
