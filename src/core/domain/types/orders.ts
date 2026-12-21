import type {
  BoxSlotSelection,
  CustomCoffeeBlendSpec,
  CustomMixItem,
  FulfillmentHub,
  PartitionedBoxSize,
  RoastOption,
} from './catalog';

export interface CartItem {
  cartItemId: string; // product.id + weight.id + roastOption (or custom box / coffee id)
  productId: string;
  productName: string;
  productImage: string;
  weightId: string;
  weightLabel: string;
  roastOption: RoastOption | string;
  unitPrice: number;
  quantity: number;
  rawCostEgp?: number;        // Raw cost from Arafat's sheet for POS profit calculation
  unitCostSnapshot?: number;  // Frozen WAC per unit/kg captured at exact sale timestamp (never retroactively mutated)
  customWeightGrams?: number; // Exact scale weight in grams (e.g. 185g or 320g)
  sellByAmountMode?: boolean; // True when sold via POS "بيع بالمبلغ" quick calculator (audited)
  barcodeLabel?: string;      // EAN-13 / Scale barcode string
  workerNotes?: string; // ملاحظات خاصة للعامل (بدون ملح، تقسيم الربع على كيسين ثمن، إلخ)
  selectedAddons?: Array<{ id: string; name: string; extraPrice: number }>; // Paid modifiers / add-ons
  isCustomMix?: boolean;
  boxCapacityGrams?: number; // 500 | 1000 | 2000
  customBreakdown?: CustomMixItem[];
  isPartitionedBox?: boolean;
  partitionedBoxSize?: PartitionedBoxSize;
  partitionedBoxTierId?: PartitionedBoxSize;
  partitionedSlots?: BoxSlotSelection[];
  boxPresetId?: PartitionedBoxSize;
  boxSlotsCount?: 4 | 6;
  boxSlots?: BoxSlotSelection[];
  isCoffeeBlend?: boolean;
  isFlashPromo?: boolean;
  flashPromoId?: string;
  coffeeBlendSpec?: CustomCoffeeBlendSpec;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'roasting_packing'
  | 'shipped'
  | 'delivered'
  | 'delivery_failed'
  | 'cancelled';

export type PaymentMethod =
  | 'cod'
  | 'instapay'
  | 'vodafone_cash'
  | 'vip_wallet'
  | 'card'
  | 'credit'
  | 'split';

export interface PosPaymentSplit {
  method: 'cod' | 'card' | 'instapay' | 'vodafone_cash' | 'vip_wallet' | 'credit';
  amount: number;
  reference?: string;
}

export interface PosReturnItem {
  cartItemId?: string;
  productId: string;
  productName: string;
  returnQty: number;
  weightGrams?: number;
  unitLabel?: string;
  refundAmount: number;
  condition: 'restock' | 'damaged';
}

export interface PosReturnRecord {
  id: string;
  returnNumber: string; // e.g. "RET-1001"
  orderId: string;
  orderNumber: string;
  shiftId?: string;
  registerId?: string;
  refundMethod: 'cash' | 'vip_wallet' | 'original_electronic' | 'credit_deduction';
  totalRefundAmount: number;
  taxRefundAmount?: number;
  items: PosReturnItem[];
  reason?: string;
  processedBy: string;
  processedByUsername?: string;
  createdAt: string;
  clientIdempotencyKey?: string;
  offlinePendingSync?: boolean;
}

export type DeliveryMethodType =
  | 'bandar_fast'
  | 'villages_scheduled'
  | 'governorate_shipping'
  | 'store_pickup';

export type PosOrderType =
  | 'counter_takeaway'
  | 'glass_bar_dine_in'
  | 'phone_delivery'
  | 'whatsapp_online';

export interface OrderAdAttribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  fbclid?: string;
  gclid?: string;
  ttclid?: string;
  landingPath?: string;
  referrerHost?: string;
  capturedAt?: string;
}

export interface Order {
  id: string;
  orderNumber: string; // e.g. "NUT-1042" or "POS-1042"
  orderSource?: 'online' | 'pos';
  posOrderType?: PosOrderType;
  chairNumber?: 1 | 2 | 3 | 4; // For the 4-chair glass bar in front of Agricultural Mosque
  hallName?: string;          // Optional dining hall name when enableHallsAndTables is active
  tableName?: string;         // Optional dining table name when enableHallsAndTables is active
  deliveryCompanyId?: string; // Optional 3rd-party delivery company ID
  deliveryCompanyName?: string;
  warehouseId?: string;       // Fulfilling warehouse ID
  registerId?: string;        // Multi-register POS identifier (e.g. "reg-1", "reg-2")
  registerName?: string;      // Display name of POS register
  offlinePendingSync?: boolean; // True while stored locally in offline outbox pending server sync
  cashierId?: string;
  cashierName?: string;
  createdByUsername?: string;
  createdByDisplayName?: string;
  lastReturnedByUsername?: string;
  lastReturnedByDisplayName?: string;
  cancelledByUsername?: string;
  cancelledByDisplayName?: string;
  riderId?: string;
  riderName?: string;
  shiftId?: string;
  customerName: string;
  customerPhone: string;
  customerAltPhone?: string;
  governorate: string;
  addressArea?: string;       // المنطقة / المركز / الحي
  addressStreet?: string;     // اسم الشارع
  addressDetails?: string;    // رقم العمارة / الدور / الشقة / أقرب علامة مميزة
  address: string;
  notes?: string;
  deliveryMethod?: DeliveryMethodType;
  fulfillmentHub?: FulfillmentHub; // Automatic warehouse routing: bani_mazar vs cairo_october
  metaEventId?: string;            // Deduplication event_id shared between Meta Pixel & Conversions API
  adAttribution?: OrderAdAttribution; // UTM & click-ID campaign attribution captured at landing
  upsellAdded?: boolean;           // True once a post-purchase 1-click upsell item was added
  villageName?: string;
  deliverySlot?: string;      // "دورة الساعة 2:00 ظهراً" | "دورة الساعة 8:00 مساءً"
  deliveryBatchSlot?: string; // Alias for deliverySlot
  pickupTime?: string;        // For Click & Collect in front of Agricultural Mosque
  items: CartItem[];
  subtotal: number;
  shippingCost: number;
  discountAmount: number;
  couponCode?: string;
  vipRedeemedAmount?: number; // Deducted from customer's VIP wallet
  vipWalletRedeemed?: number; // Alias for vipRedeemedAmount
  vipCashbackEarned?: number; // 5% cashback earned on orders >= 150 EGP
  vipCashbackPending?: boolean; // True for COD online orders until delivered
  vipCashbackAwarded?: boolean; // Prevents duplicate VIP cashback award
  manualDiscountReason?: string;
  manualDiscountApprovedBy?: string;
  allowOutOfStockOverride?: boolean;
  reprintCount?: number;
  taxAmount?: number;         // Egyptian VAT amount (e.g. 14%) when tax mode is enabled
  taxRatePercent?: number;    // Applied VAT rate %
  taxInclusive?: boolean;     // Whether prices already included VAT
  etaReceiptUuid?: string;    // Egyptian Tax Authority (ETA E-Receipt) UUID / QR signature
  etaSubmissionStatus?: 'disabled' | 'pending' | 'submitted' | 'valid' | 'invalid';
  etaPreviousUuid?: string;   // Chain-linked previous receipt UUID per ETA e-Receipt v1.2 spec
  etaCanonicalHash?: string;  // SHA-256 canonical serialization digest per ETA v1.2
  etaSubmittedAt?: string;
  etaErrorMessage?: string;
  clientIdempotencyKey?: string; // Client-generated UUID preventing duplicate POS/offline invoice creation
  total: number;
  cashTendered?: number;      // Amount paid in cash at POS drawer
  changeDue?: number;         // Change returned to customer at POS drawer
  rawCostTotal?: number;      // Total raw cost from Arafat's sheet
  netProfitEgp?: number;      // Net profit in EGP on this order/invoice
  paymentMethod: PaymentMethod;
  paymentSplits?: PosPaymentSplit[]; // Multi-tender split payment breakdown
  paymentReference?: string; // phone/handle or screenshot reference for InstaPay / Wallet
  paymentReceiptImage?: string; // Uploaded transfer screenshot (InstaPay / Vodafone Cash)
  creditDueAmount?: number;   // Unpaid B2B / Credit amount recorded on customer account
  creditPaidAmount?: number;  // Amount settled against creditDueAmount
  returnedAmountTotal?: number; // Cumulative amount refunded via POS returns
  returnRecords?: PosReturnRecord[]; // Embedded return history for this invoice
  inventoryReversed?: boolean; // Tracks whether stock & VIP points were restored upon cancellation
  deliveredAt?: string;       // Timestamp when rider confirmed delivery
  riderNotes?: string;        // Rider operational delivery notes
  riderPaymentMethod?: 'cod' | 'instapay' | 'vodafone_cash'; // Actual payment method collected at door
  riderPaymentRef?: string;   // Electronic transfer reference when collected at door
  deliveryFailureReason?: string; // Reason when status === 'delivery_failed'
  cashCollected?: number;     // Cash amount collected by rider on COD
  riderCodSettled?: boolean;  // Whether collected COD cash was handed over to branch drawer
  riderCodSettledAt?: string; // Timestamp when COD cash was settled at branch
  riderCodSettledShiftId?: string; // POS shift ID that received the settled COD cash
  riderCodSettledBy?: string; // Cashier or Admin display name who received the cash
  status: OrderStatus;
  statusUpdatedAt?: string;   // Monotonic timestamp of latest status/rider transition for safe bidirectional sync
  createdAt: string;
}
