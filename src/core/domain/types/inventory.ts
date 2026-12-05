import type { TreasuryAccountId } from './accounting';
import type { AdminRole } from './auth';
import type { ProductSellingMode } from './catalog';

export interface SupplierPaymentRecord {
  id: string;
  invoiceId?: string;
  invoiceNumber?: string;
  supplierId: string;
  supplierName: string;
  amount: number;
  paymentMethod?: 'cash' | 'instapay' | 'vodafone_cash' | 'bank_transfer' | string;
  accountId: TreasuryAccountId;
  reference?: string;
  notes?: string;
  recordedBy: string;
  recordedByUsername?: string;
  createdAt: string;
}

export interface SupplyReturnItem {
  productId: string;
  productName: string;
  sellingMode?: ProductSellingMode;
  unitLabel?: string;
  quantity: number;     // Kg for weight products, Units for unit products
  returnQty?: number;   // Alias for quantity
  unitCost: number;
  totalCost: number;
}

export interface SupplyReturnRecord {
  id: string;
  returnNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  items: SupplyReturnItem[];
  totalReturnAmount: number;
  cashRefundAmount?: number;
  refundAccountId?: TreasuryAccountId;
  reason?: string;
  recordedBy: string;
  recordedByUsername?: string;
  createdAt: string;
}

export interface SupplyNewProductSpec {
  name: string;
  categoryId?: string;
  sellingMode: ProductSellingMode;
  unitLabel?: string;
  salePrice: number;
  barcode?: string;
  origin?: string;
  showInPos?: boolean;
  showOnline?: boolean;
}

export interface SupplyInvoiceItem {
  productId: string;
  productName: string;
  sellingMode?: ProductSellingMode;
  unitLabel?: string;
  quantityUnits?: number;
  unitsCount?: number;
  unitCost?: number;
  quantityKg: number;
  actualScaleQty?: number;       // Actual weight/qty measured on roastery scale upon receipt
  weightVarianceKg?: number;     // actualScaleQty - invoicedQty (positive = surplus, negative = shortage)
  costPerKg: number;
  previousUnitCost?: number;     // Prior purchase cost for >5% price hike alert
  priceChangePercent?: number;   // % change vs previous purchase cost
  totalCost: number;
  isGift?: boolean;              // Free bonus/gift item (cost = 0, excluded from price-hike alerts)
  giftReferenceUnitCost?: number;// Optional reference unit cost for display/audit only
  isNewProduct?: boolean;        // True when product was quick-added inside the supply invoice
  createdProductId?: string;     // Bound real Product.id once materialized upon invoice confirmation
  newProductSpec?: SupplyNewProductSpec;
}

export interface SupplyInvoice {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  items: SupplyInvoiceItem[];
  subtotalAmount?: number;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  discountAmount?: number;
  taxRatePercent?: number;
  taxAmount?: number;
  totalAmount: number;
  paidAmount?: number;
  returnedAmount?: number;
  remainingAmount?: number;
  paymentStatus?: 'unpaid' | 'partial' | 'paid';
  dueDate?: string;
  payments?: SupplierPaymentRecord[];
  returns?: SupplyReturnRecord[];
  supplyReturns?: SupplyReturnRecord[];
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  createdByUsername?: string;
  createdByDisplayName?: string;
  notes?: string;
  adminNotes?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewedByUsername?: string;
  offlinePendingSync?: boolean;
}

export interface RoastingBatch {
  id: string;
  batchNumber: string; // e.g. "RST-1001"
  rawProductId: string;
  rawProductName: string;
  rawInputKg: number;
  rawUnitCostPerKg: number;
  roastedProductId: string;
  roastedProductName: string;
  roastedOutputKg: number;
  shrinkageKg: number;
  shrinkagePercent: number;
  extraRoastingCostEgp?: number;
  effectiveRoastedCostPerKg: number;
  roastLevel?: string;
  notes?: string;
  performedBy: string;
  createdAt: string;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  address?: string;
  isMainStore?: boolean;
  isPosBranch?: boolean;
  active: boolean;
}

export interface WarehouseTransfer {
  id: string;
  transferNumber: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  toWarehouseId: string;
  toWarehouseName: string;
  productId: string;
  productName: string;
  quantityKg: number; // Kg for weight items, units for unit items
  unitLabel?: string;
  notes?: string;
  transferredBy: string;
  createdAt: string;
}

export interface ProductBomIngredient {
  rawProductId: string;
  rawProductName: string;
  deductGramsOrUnits: number; // Grams for weight raw item, count for unit raw item
  isUnitRaw?: boolean;
}

export interface ProductBomRecipe {
  id: string;
  parentProductId: string;
  parentProductName: string;
  ingredients: ProductBomIngredient[];
  updatedAt: string;
}

export interface PrepMethodOption {
  id: string;
  name: string;
  groupName: string; // درجة التحميص | التحويج | درجة الطحن | التمليح
  extraPrice: number;
  active: boolean;
}

export interface ProductAddonOption {
  id: string;
  name: string;
  extraPrice: number;
  extraCost?: number;
  active: boolean;
}

export interface DeliveryCompany {
  id: string;
  name: string;
  phone?: string;
  commissionPercent: number;
  notes?: string;
  active: boolean;
}

export interface SupplierRecord {
  id: string;
  code: string;
  name: string;
  phone?: string;
  contactPerson?: string;
  specialty?: string;
  address?: string;
  paymentTerms?: string;
  notes?: string;
  active: boolean;
  createdAt?: string;
}

export interface EmployeeRecord {
  id: string;
  code: string;
  name: string;
  phone?: string;
  jobTitle: string;
  monthlySalary: number;
  hireDate?: string;
  notes?: string;
  active: boolean;
}

export interface DiningTable {
  id: string;
  name: string;
  capacity: number;
  active: boolean;
}

export interface DiningHall {
  id: string;
  name: string;
  tables: DiningTable[];
  active: boolean;
}

export type StockMovementType =
  | 'opening_balance'
  | 'supply_in'
  | 'supply_return_out'
  | 'pos_sale_out'
  | 'online_sale_out'
  | 'sale_return_in'
  | 'order_cancel_in'
  | 'roasting_raw_out'
  | 'roasting_output_in'
  | 'bom_consumption_out'
  | 'warehouse_transfer_out'
  | 'warehouse_transfer_in'
  | 'stock_adjustment';

export interface StockMovementRecord {
  id: string;
  movementNumber: string; // e.g. "SM-2026-000001"
  productId: string;
  productName: string;
  warehouseId: string;
  movementType: StockMovementType;
  /** Signed delta: positive for inbound, negative for outbound (Kg for weight, Units for unit mode) */
  qtyDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  unitCostWac: number;
  totalCostValue: number;
  referenceType: 'order' | 'pos_return' | 'supply_invoice' | 'supply_return' | 'roasting_batch' | 'adjustment' | 'transfer' | 'system';
  referenceId: string;
  batchId?: string;
  notes?: string;
  actorUsername: string;
  createdAt: string;
}

export interface InventoryBatchRecord {
  id: string;
  batchCode: string; // e.g. "LOT-2026-000001"
  productId: string;
  productName: string;
  warehouseId: string;
  sourceType: 'supply' | 'roasting' | 'opening' | 'return';
  sourceReferenceId: string;
  receivedAt: string;
  roastedAt?: string;
  expiryDate?: string; // YYYY-MM-DD
  initialQty: number;
  remainingQty: number;
  unitCost: number;
  status: 'active' | 'depleted' | 'expired';
  notes?: string;
  createdAt: string;
}

export type InventoryAdjustmentReason =
  | 'physical_count_discrepancy'
  | 'roasting_shrinkage'
  | 'damaged_spoilage'
  | 'sample_hospitality'
  | 'correction';

export interface InventoryAdjustment {
  id: string;
  adjustmentNumber: string;
  productId: string;
  productName: string;
  previousStockKg: number;
  newStockKg: number;
  differenceKg: number;
  unitCostPerKg: number;
  totalCostImpact: number;
  reason: InventoryAdjustmentReason;
  reasonLabel: string;
  notes?: string;
  adjustedBy: string;
  adjustedByRole: AdminRole;
  createdAt: string;
}
