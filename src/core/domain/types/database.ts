import type {
  CustomExpenseCategory,
  JournalEntry,
  PartnerWithdrawal,
  PosExpense,
  PosShift,
  TreasuryTransaction,
} from './accounting';
import type { StaffAccount } from './auth';
import type { Category, Coupon, Product, ShippingRate } from './catalog';
import type { FlashPromotion, VipMember } from './customers';
import type {
  DeliveryCompany,
  DiningHall,
  EmployeeRecord,
  InventoryAdjustment,
  InventoryBatchRecord,
  PrepMethodOption,
  ProductAddonOption,
  ProductBomRecipe,
  RoastingBatch,
  StockMovementRecord,
  SupplierPaymentRecord,
  SupplierRecord,
  SupplyInvoice,
  SupplyReturnRecord,
  Warehouse,
  WarehouseTransfer,
} from './inventory';
import type { Order, PosReturnRecord } from './orders';
import type { AuditLogEntry, StoreSettings } from './settings';

export interface DatabaseSchema {
  isSeeded?: boolean;
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  shippingRates: ShippingRate[];
  coupons: Coupon[];
  orders: Order[];
  vipMembers?: VipMember[];
  promotions?: FlashPromotion[];
  flashPromotions?: FlashPromotion[];
  posShifts?: PosShift[];
  posExpenses?: PosExpense[];
  posReturns?: PosReturnRecord[];
  supplyInvoices?: SupplyInvoice[];
  supplierPayments?: SupplierPaymentRecord[];
  supplyReturns?: SupplyReturnRecord[];
  treasuryTransactions?: TreasuryTransaction[];
  staffAccounts?: StaffAccount[];
  inventoryAdjustments?: InventoryAdjustment[];
  auditLogs?: AuditLogEntry[];
  // Extended ERP Master Data & Multi-Warehouse / BOM Modules
  warehouses?: Warehouse[];
  warehouseTransfers?: WarehouseTransfer[];
  bomRecipes?: ProductBomRecipe[];
  prepMethods?: PrepMethodOption[];
  productAddons?: ProductAddonOption[];
  deliveryCompanies?: DeliveryCompany[];
  suppliers?: SupplierRecord[];
  employees?: EmployeeRecord[];
  diningHalls?: DiningHall[];
  expenseCategories?: CustomExpenseCategory[];
  partnerWithdrawals?: PartnerWithdrawal[];
  roastingBatches?: RoastingBatch[];
  // Phase 2–4 Certified ERP Ledgers, FEFO Batches, Sequences & Idempotency
  stockMovements?: StockMovementRecord[];
  inventoryBatches?: InventoryBatchRecord[];
  journalEntries?: JournalEntry[];
  sequences?: Record<string, number>;
  idempotencyKeys?: Record<
    string,
    { referenceId: string; referenceNumber: string; scope: string; createdAt: string }
  >;
}

export type StoreDatabase = DatabaseSchema;
