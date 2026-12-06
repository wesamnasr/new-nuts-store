/**
 * Pure Financial Calculation Engine for MizanPOS Omnichannel Blueprint
 *
 * Provides authoritative accounting reconciliation and audit reporting for:
 * - Online Store vs In-Store POS Channel Segregation
 * - Cost of Goods Sold (COGS), Gross Profit & Gross Margin %
 * - Operational Petty Cash Expenses & Net Operating Profit %
 * - POS Shift Drawer Cash Reconciliation (Expected vs Actual, Shortage/Surplus)
 * - Vendor Supply Invoices Ledger & Outstanding Liabilities
 * - VIP Cashback & Wallet Liabilities
 * - Period Filtering ('all', 'today', 'this_week', 'this_month', 'custom')
 * - RFC 4180 / UTF-8 BOM CSV Exports with CWE-1236 Formula Injection Neutralization
 *
 * ZERO Node-only imports (no node:fs, node:crypto, node:path) - 100% browser & client safe.
 */

import {
  CartItem,
  InventoryAdjustment,
  Order,
  Product,
  PosShift,
  PosExpense,
  PosReturnRecord,
  SupplyInvoice,
  TreasuryTransaction,
  VipMember,
} from '@/types/store';
import { escapeCsvField } from '@/lib/csv';
import { downloadCsvAsExcelXlsx } from '@/lib/excel-export';
import { calculateTreasuryBalances } from '@/lib/treasury';
import { isTimestampInCairoDateRange } from '@/lib/cairo-time';

export type DateRangePreset = 'all' | 'today' | 'this_week' | 'this_month' | 'custom';

export interface FinancialDateRangeFilter {
  preset?: DateRangePreset;
  startDate?: string; // YYYY-MM-DD or ISO string
  endDate?: string;   // YYYY-MM-DD or ISO string
}

export interface ChannelFinancialMetrics {
  channel: 'online' | 'pos' | 'combined';
  orderCount: number;
  /** Realized net revenue excluding VAT liability (netProductSales + shippingRevenue) */
  grossRevenue: number;
  /** Total customer cash/electronic collected net of returns (includes VAT & shipping) */
  grossCollected?: number;
  /** Product sales revenue strictly excluding VAT & shipping */
  netProductSales?: number;
  /** Net VAT liability collected on realized orders (excluded from revenue & profit) */
  taxCollected?: number;
  subtotal: number;
  discountTotal: number;
  shippingRevenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPercent: number;
  avgTicket: number;
}

export interface ShiftReconciliationAudit {
  shiftId: string;
  shiftNumber: string;
  cashierName: string;
  status: 'open' | 'closed';
  openedAt: string;
  closedAt?: string;
  openingCash: number;
  cashSalesTotal: number;
  cashReturnsTotal?: number;
  riderCodSettledTotal?: number;
  electronicSalesTotal: number;
  expensesTotal: number;
  expectedCashInDrawer: number;
  actualClosingCash?: number;
  variance: number; // actualClosingCash - expectedCashInDrawer
  varianceType: 'balanced' | 'surplus' | 'shortage';
  ordersCount: number;
  totalRevenue: number;
  totalRawCost: number;
  totalNetProfit: number;
}

export interface SupplyInvoicesFinancials {
  approvedTotal: number;
  approvedCount: number;
  pendingTotal: number;
  pendingCount: number;
  rejectedTotal: number;
  rejectedCount: number;
  paidTotal?: number;
  returnedTotal?: number;
  netApprovedTotal?: number;
  remainingPayableTotal?: number;
}

export interface OnlinePipelineSummary {
  count: number;
  totalAmount: number;
}

export interface FinancialSummaryReport {
  dateFilter: FinancialDateRangeFilter;
  generatedAt: string;
  /** Realized net revenue excluding VAT liability (netProductSales + shippingRevenue) */
  totalRevenue: number;
  /** Realized product sales excluding VAT and shipping */
  netProductSales?: number;
  /** Total customer amount collected net of returns (includes VAT & shipping) */
  grossCollectedTotal?: number;
  totalCogs: number;
  grossProfit: number;
  grossMarginPercent: number;
  operatingExpenses: number;
  /** POS petty cash expenses component inside operatingExpenses */
  posExpensesTotal?: number;
  /** Treasury general expenses component inside operatingExpenses */
  treasuryExpensesTotal?: number;
  /** Net cost impact of non-roasting inventory adjustments (negative = shortage/deduction, positive = surplus/addition) */
  inventoryAdjustmentsNetImpact?: number;
  /** Count of non-roasting inventory adjustments in selected range */
  inventoryAdjustmentsCount?: number;
  netOperatingProfit: number;
  netMarginPercent: number;
  posReturnsTotal: number;
  taxCollectedTotal: number;
  supplierPayablesTotal: number;
  customerReceivablesTotal: number;
  treasuryLiquidity: number;
  onlineMetrics: ChannelFinancialMetrics;
  posMetrics: ChannelFinancialMetrics;
  /** Online orders in flight (pending / confirmed / roasting_packing / shipped) — NOT yet counted in realized revenue */
  pendingOnlinePipeline?: OnlinePipelineSummary;
  /** Online orders with status === 'delivery_failed' — strictly excluded from realized revenue */
  failedOnlineOrders?: OnlinePipelineSummary;
  /** Count of order line items where catalog/snapshot cost was missing (flagged for accountant review) */
  missingCostItemsCount?: number;
  costAnomalyProducts?: string[];
  shiftAudits: ShiftReconciliationAudit[];
  totalDrawerVariance: number;
  totalDrawerShortage: number;
  totalDrawerSurplus: number;
  supplyFinancials: SupplyInvoicesFinancials;
  vipLiabilities: {
    totalPointsBalance: number;
    membersCount: number;
  };
}

/**
 * Standard monetary rounding helper (2 decimal places)
 */
export function roundCurrency(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

/**
 * Standard percentage rounding helper (1 decimal place)
 */
export function roundPercentage(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 10) / 10;
}

/**
 * Computes any VIP wallet redemption amount not already included inside `order.total`
 * (when `paymentMethod === 'split'`, `vip_wallet` leg is already inside `order.total`).
 */
export function getOrderExtraVipOutsideTotal(order: Order): number {
  if (!order) return 0;
  const vipRedeemed = roundCurrency(
    Math.max(0, Number(order.vipWalletRedeemed ?? order.vipRedeemedAmount) || 0)
  );
  if (vipRedeemed <= 0) return 0;
  const splitVip =
    order.paymentMethod === 'split' && Array.isArray(order.paymentSplits)
      ? roundCurrency(
          order.paymentSplits
            .filter((sp) => sp.method === 'vip_wallet')
            .reduce((sum, sp) => sum + Math.max(0, Number(sp.amount) || 0), 0)
        )
      : 0;
  return roundCurrency(Math.max(0, vipRedeemed - splitVip));
}

/**
 * Authoritative gross order settlement total (cash/electronic/credit due + any VIP wallet redeemed outside `order.total`).
 */
export function getOrderGrossSettlementTotal(order: Order): number {
  if (!order) return 0;
  return roundCurrency(Math.max(0, Number(order.total) || 0) + getOrderExtraVipOutsideTotal(order));
}

/**
 * Determines whether an order originated from the online customer storefront.
 */
export function isOnlineOrder(order: Order): boolean {
  if (!order) return false;
  return order.orderSource !== 'pos' && !order.orderNumber?.startsWith('POS-');
}

/**
 * Determines whether an order originated from the in-store cashier POS.
 */
export function isPosOrder(order: Order): boolean {
  if (!order) return false;
  return order.orderSource === 'pos' || order.orderNumber?.startsWith('POS-');
}

/**
 * Determines whether an order qualifies as REALIZED revenue/profit under certified accounting rules:
 * - Cancelled and delivery_failed orders are strictly excluded.
 * - In-store POS orders are realized upon checkout.
 * - Online storefront orders are realized ONLY once status === 'delivered'.
 */
export function isRealizedRevenueOrder(order: Order): boolean {
  if (!order) return false;
  if (order.status === 'cancelled' || order.status === 'delivery_failed') return false;
  if (order.posOrderType === 'phone_delivery' || order.posOrderType === 'whatsapp_online') {
    return order.status === 'delivered';
  }
  if (isPosOrder(order)) return true;
  return order.status === 'delivered';
}

export function isPendingOnlineOrder(order: Order): boolean {
  if (!order || !isOnlineOrder(order)) return false;
  return (
    order.status === 'pending' ||
    order.status === 'confirmed' ||
    order.status === 'roasting_packing' ||
    order.status === 'shipped'
  );
}

export function isFailedOnlineOrder(order: Order): boolean {
  if (!order || !isOnlineOrder(order)) return false;
  return order.status === 'delivery_failed';
}

/**
 * Extracts the timestamp ISO string from an entity.
 */
function extractTimestamp(item: unknown): string | null {
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  if (typeof obj.createdAt === 'string') return obj.createdAt;
  if (typeof obj.openedAt === 'string') return obj.openedAt;
  if (typeof obj.date === 'string') return obj.date;
  if (typeof obj.startTime === 'string') return obj.startTime;
  return null;
}

/**
 * Filters items by financial date range using Africa/Cairo calendar boundaries (UTC+2/UTC+3 DST-aware).
 */
export function filterItemsByDateRange<T>(
  items: T[],
  filter?: FinancialDateRangeFilter
): T[] {
  if (!Array.isArray(items)) return [];
  if (!filter || !filter.preset || filter.preset === 'all') {
    return items;
  }

  const now = new Date();
  return items.filter((item) => {
    const rawTs = extractTimestamp(item);
    return isTimestampInCairoDateRange(rawTs, filter, now);
  });
}

/**
 * Calculates Cost of Goods Sold (COGS) for an individual order.
 * Evaluates precomputed rawCostTotal or parses constituent item costs.
 */
export function calculateOrderCogs(order: Order, products?: Product[]): number {
  if (!order) return 0;

  // 1. If precomputed rawCostTotal is available and valid, use it directly
  if (typeof order.rawCostTotal === 'number' && order.rawCostTotal >= 0) {
    return roundCurrency(order.rawCostTotal);
  }

  // 2. Otherwise compute from cart items
  if (!Array.isArray(order.items) || order.items.length === 0) {
    return 0;
  }

  let totalCost = 0;
  const productsMap = new Map<string, Product>();
  if (Array.isArray(products)) {
    for (const p of products) {
      if (p.id) productsMap.set(p.id, p);
    }
  }

  for (const item of order.items) {
    const qty = item.quantity || 1;

    // A. Item has explicit rawCostEgp
    if (typeof item.rawCostEgp === 'number' && item.rawCostEgp > 0) {
      totalCost += item.rawCostEgp * qty;
      continue;
    }

    // B. Custom mix box breakdown
    if (item.isCustomMix && Array.isArray(item.customBreakdown)) {
      let boxCost = 0;
      for (const slot of item.customBreakdown) {
        const prod = productsMap.get(slot.productId);
        const costPerKg = prod?.costPerKg || 400;
        const grams = slot.weightGrams || 0;
        boxCost += (grams / 1000) * costPerKg;
      }
      totalCost += boxCost * qty;
      continue;
    }

    // C. Partitioned box breakdown
    if (item.isPartitionedBox && Array.isArray(item.partitionedSlots)) {
      let pBoxCost = 0;
      for (const slot of item.partitionedSlots) {
        const prod = productsMap.get(slot.productId);
        const costPerKg = slot.costPerKg || prod?.costPerKg || 300;
        const grams = slot.slotGrams || slot.weightGrams || 100;
        pBoxCost += (grams / 1000) * costPerKg;
      }
      totalCost += pBoxCost * qty;
      continue;
    }

    // D. Product catalog lookup by productId
    const prod = productsMap.get(item.productId);
    if (prod && prod.sellingMode === 'unit') {
      const perUnitCost =
        typeof prod.unitCost === 'number' && prod.unitCost > 0
          ? prod.unitCost
          : typeof prod.costPerKg === 'number' && prod.costPerKg > 0
            ? prod.costPerKg
            : (item.unitPrice || 0) * 0.65;
      totalCost += (perUnitCost + (prod.packagingCost || 0)) * qty;
      continue;
    }
    if (prod && typeof prod.costPerKg === 'number' && prod.costPerKg > 0) {
      let grams = item.customWeightGrams || 0;
      if (!grams && item.weightLabel) {
        const match = item.weightLabel.match(/(\d+)\s*جم/);
        if (match) grams = parseInt(match[1], 10);
      }
      if (!grams && item.weightId) {
        const match = item.weightId.match(/(\d+)/);
        if (match) grams = parseInt(match[1], 10);
      }
      if (!grams) grams = 250; // Fallback average weight (quarter kilo)

      const unitCost = (grams / 1000) * prod.costPerKg + (prod.packagingCost || 0);
      totalCost += unitCost * qty;
      continue;
    }

    // E. Conservative fallback: assume 65% wholesale cost of unitPrice
    if (typeof item.unitPrice === 'number' && item.unitPrice > 0) {
      totalCost += item.unitPrice * 0.65 * qty;
    }
  }

  return roundCurrency(totalCost);
}

/**
 * Deterministically matches a return line item to the right line on the original order,
 * distinguishing duplicate product lines with different weights/pack sizes.
 */
export function matchOrderItemForReturn(
  orderItems: CartItem[],
  ri: { cartItemId?: string; productId: string; weightGrams?: number; unitLabel?: string },
  resolveItemGrams?: (oi: CartItem) => number | undefined
): CartItem | undefined {
  if (!Array.isArray(orderItems) || orderItems.length === 0) return undefined;
  if (ri.cartItemId) {
    return orderItems.find((oi) => oi.cartItemId === ri.cartItemId);
  }
  const candidates = orderItems.filter((oi) => oi.productId === ri.productId);
  if (candidates.length <= 1) return candidates[0];

  if (typeof ri.weightGrams === 'number' && ri.weightGrams > 0) {
    const byGrams = candidates.find((oi) => {
      const g = oi.customWeightGrams || resolveItemGrams?.(oi) || 0;
      return g > 0 && Math.abs(g - ri.weightGrams!) < 0.5;
    });
    if (byGrams) return byGrams;
  }
  if (ri.unitLabel) {
    const byLabel = candidates.find((oi) => oi.weightLabel === ri.unitLabel);
    if (byLabel) return byLabel;
  }
  return candidates[0];
}

/**
 * Computes COGS of items physically restocked via returns so returned-to-stock inventory
 * is credited back out of Cost of Goods Sold (damaged returns stay in COGS/shrinkage).
 */
export function calculateRestockedReturnsCogs(order: Order, products?: Product[]): number {
  if (!order || !Array.isArray(order.returnRecords) || order.returnRecords.length === 0) {
    return 0;
  }
  const productsMap = new Map<string, Product>();
  if (Array.isArray(products)) {
    for (const p of products) {
      if (p.id) productsMap.set(p.id, p);
    }
  }
  const resolveGrams = (oi: CartItem): number | undefined => {
    const prod = productsMap.get(oi.productId);
    const w = prod?.weights?.find((wt) => wt.id === oi.weightId || wt.label === oi.weightLabel);
    return oi.customWeightGrams || w?.weightGrams || w?.grams;
  };
  let restockedCogs = 0;
  for (const rec of order.returnRecords) {
    for (const ri of rec.items || []) {
      if (ri.condition !== 'restock') continue;
      const qty = Math.max(0, Number(ri.returnQty) || 0);
      if (qty <= 0) continue;
      const origItem = matchOrderItemForReturn(order.items || [], ri, resolveGrams);
      if (origItem && typeof origItem.rawCostEgp === 'number' && origItem.rawCostEgp > 0) {
        restockedCogs += origItem.rawCostEgp * qty;
        continue;
      }
      const prod = productsMap.get(ri.productId);
      if (prod && prod.sellingMode === 'unit') {
        const unitCost = prod.unitCost ?? prod.costPerKg ?? (ri.refundAmount / qty) * 0.65;
        restockedCogs += unitCost * qty;
      } else if (prod && typeof prod.costPerKg === 'number' && prod.costPerKg > 0) {
        const grams = ri.weightGrams || origItem?.customWeightGrams || 250;
        restockedCogs += (grams / 1000) * prod.costPerKg * qty;
      } else if (ri.refundAmount > 0) {
        restockedCogs += ri.refundAmount * 0.65;
      }
    }
  }
  return roundCurrency(restockedCogs);
}

/**
 * Inspects an order's line items to flag any missing wholesale/unit cost entries
 * so accountants are notified explicitly instead of relying silently on heuristic estimates.
 */
export function detectOrderCostAnomalies(order: Order, products?: Product[]): string[] {
  if (!order || !Array.isArray(order.items)) return [];
  if (typeof order.rawCostTotal === 'number' && order.rawCostTotal > 0) return [];
  const productsMap = new Map<string, Product>();
  for (const p of products || []) {
    if (p.id) productsMap.set(p.id, p);
  }
  const missing: string[] = [];
  for (const item of order.items) {
    if (typeof item.rawCostEgp === 'number' && item.rawCostEgp > 0) continue;
    if (item.isCustomMix || item.isPartitionedBox) continue;
    const prod = productsMap.get(item.productId);
    const hasCatalogCost =
      prod &&
      ((prod.sellingMode === 'unit' &&
        ((typeof prod.unitCost === 'number' && prod.unitCost > 0) ||
          (typeof prod.costPerKg === 'number' && prod.costPerKg > 0))) ||
        (prod.sellingMode !== 'unit' && typeof prod.costPerKg === 'number' && prod.costPerKg > 0));
    if (!hasCatalogCost) {
      missing.push(item.productName || item.productId || 'صنف غير معرف');
    }
  }
  return missing;
}

/**
 * Computes net VAT liability collected on an order (original tax minus any refunded tax on returns).
 */
export function calculateNetOrderTax(order: Order): number {
  if (!order) return 0;
  const grossTax = Math.max(0, Number(order.taxAmount) || 0);
  if (grossTax <= 0) return 0;
  let refundedTax = 0;
  if (Array.isArray(order.returnRecords) && order.returnRecords.length > 0) {
    for (const r of order.returnRecords) {
      refundedTax += Math.max(0, Number(r.taxRefundAmount) || 0);
    }
  } else if ((order.returnedAmountTotal || 0) > 0 && (order.total || 0) > 0) {
    refundedTax = grossTax * Math.min(1, (order.returnedAmountTotal || 0) / order.total);
  }
  return roundCurrency(Math.max(0, grossTax - refundedTax));
}

/**
 * Calculates channel-specific financial metrics (online or pos).
 * Enforces:
 * - Delivered-only recognition for online orders (strictly excluding pending/shipped/failed/cancelled).
 * - Strict exclusion of VAT liability from revenue and profit.
 * - Separation of shipping revenue from product gross margin.
 */
export function calculateChannelMetrics(
  orders: Order[],
  channel: 'online' | 'pos' | 'combined',
  products?: Product[]
): ChannelFinancialMetrics {
  const eligible = (orders || []).filter((order) => {
    if (!isRealizedRevenueOrder(order)) return false;
    if (channel === 'online') return isOnlineOrder(order);
    if (channel === 'pos') return isPosOrder(order);
    return true; // 'combined'
  });

  const orderCount = eligible.length;
  let grossCollected = 0;
  let taxCollected = 0;
  let grossRevenue = 0;
  let netProductSales = 0;
  let subtotal = 0;
  let discountTotal = 0;
  let shippingRevenue = 0;
  let cogs = 0;

  for (const o of eligible) {
    const grossSettlement = getOrderGrossSettlementTotal(o);
    const netOrderCollected = Math.max(0, grossSettlement - (o.returnedAmountTotal || 0));
    const netOrderTax = calculateNetOrderTax(o);
    const orderShipping = Math.min(netOrderCollected, Math.max(0, o.shippingCost || 0));
    const orderNetRevenueExclTax = Math.max(0, netOrderCollected - netOrderTax);
    const orderNetProductSales = Math.max(0, orderNetRevenueExclTax - orderShipping);

    grossCollected += netOrderCollected;
    taxCollected += netOrderTax;
    grossRevenue += orderNetRevenueExclTax;
    netProductSales += orderNetProductSales;
    subtotal += o.subtotal || 0;
    discountTotal += o.discountAmount || 0;
    shippingRevenue += orderShipping;
    const rawCogs = calculateOrderCogs(o, products);
    const restockedReturnCogs = calculateRestockedReturnsCogs(o, products);
    cogs += Math.max(0, rawCogs - restockedReturnCogs);
  }

  grossCollected = roundCurrency(grossCollected);
  taxCollected = roundCurrency(taxCollected);
  grossRevenue = roundCurrency(grossRevenue);
  netProductSales = roundCurrency(netProductSales);
  subtotal = roundCurrency(subtotal);
  discountTotal = roundCurrency(discountTotal);
  shippingRevenue = roundCurrency(shippingRevenue);
  cogs = roundCurrency(cogs);

  // True commercial product gross profit (excludes VAT liability & pass-through shipping)
  const grossProfit = roundCurrency(netProductSales - cogs);
  const grossMarginPercent = netProductSales > 0
    ? roundPercentage((grossProfit / netProductSales) * 100)
    : 0;
  const avgTicket = orderCount > 0
    ? roundCurrency(grossRevenue / orderCount)
    : 0;

  return {
    channel,
    orderCount,
    grossRevenue,
    grossCollected,
    netProductSales,
    taxCollected,
    subtotal,
    discountTotal,
    shippingRevenue,
    cogs,
    grossProfit,
    grossMarginPercent,
    avgTicket,
  };
}

/**
 * Calculates POS shift drawer cash reconciliation audit metrics.
 */
export function calculateShiftAudit(shift: PosShift): ShiftReconciliationAudit {
  const openingCash = roundCurrency(shift.openingCash ?? shift.startingCash ?? 0);
  const cashSalesTotal = roundCurrency(shift.cashSalesTotal ?? shift.cashSales ?? 0);
  const cashReturnsTotal = roundCurrency(shift.cashReturnsTotal ?? 0);
  const debtCollectionsCashTotal = roundCurrency(shift.debtCollectionsCashTotal ?? 0);
  const riderCodSettledTotal = roundCurrency(shift.riderCodSettledTotal ?? 0);
  const electronicSalesTotal = roundCurrency(
    (shift.cardSalesTotal ?? shift.cardSales ?? 0) +
    (shift.vodafoneCashTotal || 0) +
    (shift.instapayTotal || 0)
  );
  const expensesTotal = roundCurrency(shift.expensesTotal ?? shift.expenses ?? 0);

  const cashTopupTotal = roundCurrency(shift.cashTopupTotal ?? 0);
  const cashDropTotal = roundCurrency(shift.cashDropTotal ?? 0);
  const expectedCashInDrawer = roundCurrency(
    shift.expectedCashInDrawer ??
    shift.expectedCash ??
    (openingCash + cashSalesTotal + debtCollectionsCashTotal + riderCodSettledTotal + cashTopupTotal - cashDropTotal - cashReturnsTotal - expensesTotal)
  );

  const actualClosingCash =
    shift.actualClosingCash !== undefined
      ? roundCurrency(shift.actualClosingCash)
      : shift.actualCash !== undefined
      ? roundCurrency(shift.actualCash)
      : undefined;

  let variance = 0;
  if (actualClosingCash !== undefined) {
    variance = roundCurrency(actualClosingCash - expectedCashInDrawer);
  } else if (shift.variance !== undefined) {
    variance = roundCurrency(shift.variance);
  } else if (shift.cashDifference !== undefined) {
    variance = roundCurrency(shift.cashDifference);
  }

  let varianceType: 'balanced' | 'surplus' | 'shortage' = 'balanced';
  if (variance > 0) {
    varianceType = 'surplus';
  } else if (variance < 0) {
    varianceType = 'shortage';
  }

  return {
    shiftId: shift.id,
    shiftNumber: shift.shiftNumber || shift.id,
    cashierName: shift.cashierName || 'كاشير الفرع',
    status: shift.status || 'closed',
    openedAt: shift.openedAt || shift.startTime || '',
    closedAt: shift.closedAt || shift.endTime,
    openingCash,
    cashSalesTotal,
    cashReturnsTotal,
    riderCodSettledTotal,
    electronicSalesTotal,
    expensesTotal,
    expectedCashInDrawer,
    actualClosingCash,
    variance,
    varianceType,
    ordersCount: shift.ordersCount || 0,
    totalRevenue: roundCurrency(shift.totalRevenue || (cashSalesTotal + electronicSalesTotal)),
    totalRawCost: roundCurrency(shift.totalRawCost || 0),
    totalNetProfit: roundCurrency(shift.totalNetProfit || 0),
  };
}

/**
 * Summarizes supply invoices financial liabilities.
 */
export function calculateSupplyInvoicesFinancials(
  invoices: SupplyInvoice[]
): SupplyInvoicesFinancials {
  let approvedTotal = 0;
  let approvedCount = 0;
  let pendingTotal = 0;
  let pendingCount = 0;
  let rejectedTotal = 0;
  let rejectedCount = 0;
  let paidTotal = 0;
  let returnedTotal = 0;
  let remainingPayableTotal = 0;

  for (const inv of invoices || []) {
    const amount = inv.totalAmount || 0;
    if (inv.status === 'approved') {
      approvedTotal += amount;
      approvedCount += 1;
      const paid = inv.paidAmount || 0;
      const returned = inv.returnedAmount || 0;
      const remaining =
        typeof inv.remainingAmount === 'number'
          ? inv.remainingAmount
          : Math.max(0, amount - paid - returned);
      paidTotal += paid;
      returnedTotal += returned;
      remainingPayableTotal += remaining;
    } else if (inv.status === 'pending') {
      pendingTotal += amount;
      pendingCount += 1;
    } else if (inv.status === 'rejected') {
      rejectedTotal += amount;
      rejectedCount += 1;
    }
  }

  return {
    approvedTotal: roundCurrency(approvedTotal),
    approvedCount,
    pendingTotal: roundCurrency(pendingTotal),
    pendingCount,
    rejectedTotal: roundCurrency(rejectedTotal),
    rejectedCount,
    paidTotal: roundCurrency(paidTotal),
    returnedTotal: roundCurrency(returnedTotal),
    netApprovedTotal: roundCurrency(Math.max(0, approvedTotal - returnedTotal)),
    remainingPayableTotal: roundCurrency(remainingPayableTotal),
  };
}

/**
 * Master calculation aggregating all financial reports across the business.
 */
export function calculateFinancialSummary(params: {
  orders?: Order[];
  products?: Product[];
  posShifts?: PosShift[];
  posExpenses?: PosExpense[];
  posReturns?: PosReturnRecord[];
  supplyInvoices?: SupplyInvoice[];
  treasuryTransactions?: TreasuryTransaction[];
  inventoryAdjustments?: InventoryAdjustment[];
  vipMembers?: VipMember[];
  dateFilter?: FinancialDateRangeFilter;
}): FinancialSummaryReport {
  const {
    orders = [],
    products = [],
    posShifts = [],
    posExpenses = [],
    posReturns = [],
    supplyInvoices = [],
    treasuryTransactions = [],
    inventoryAdjustments = [],
    vipMembers = [],
    dateFilter = { preset: 'all' },
  } = params;

  // Filter entities according to selected period
  const filteredOrders = filterItemsByDateRange(orders, dateFilter);
  const filteredShifts = filterItemsByDateRange(posShifts, dateFilter);
  const filteredExpenses = filterItemsByDateRange(posExpenses, dateFilter);
  const filteredReturns = filterItemsByDateRange(posReturns, dateFilter);
  const filteredSupplyInvoices = filterItemsByDateRange(supplyInvoices, dateFilter);
  const filteredTreasuryTx = filterItemsByDateRange(treasuryTransactions, dateFilter);
  const filteredAdjustments = filterItemsByDateRange(inventoryAdjustments, dateFilter);

  // Channel metrics (delivered-only for online; VAT liability excluded from revenue & profit)
  const onlineMetrics = calculateChannelMetrics(filteredOrders, 'online', products);
  const posMetrics = calculateChannelMetrics(filteredOrders, 'pos', products);

  // Separate Pending Pipeline & Failed Online Orders (strictly excluded from realized revenue)
  const pendingOnlineList = filteredOrders.filter(isPendingOnlineOrder);
  const failedOnlineList = filteredOrders.filter(isFailedOnlineOrder);
  const pendingOnlinePipeline: OnlinePipelineSummary = {
    count: pendingOnlineList.length,
    totalAmount: roundCurrency(pendingOnlineList.reduce((s, o) => s + (o.total || 0), 0)),
  };
  const failedOnlineOrders: OnlinePipelineSummary = {
    count: failedOnlineList.length,
    totalAmount: roundCurrency(failedOnlineList.reduce((s, o) => s + (o.total || 0), 0)),
  };

  // Detect any uncosted items on realized orders for explicit accountant visibility
  const anomalySet = new Set<string>();
  let missingCostItemsCount = 0;
  for (const o of filteredOrders) {
    if (!isRealizedRevenueOrder(o)) continue;
    const missing = detectOrderCostAnomalies(o, products);
    missingCostItemsCount += missing.length;
    for (const name of missing) anomalySet.add(name);
  }

  // Total Realized Revenues (Excl. VAT) & COGS
  const totalRevenue = roundCurrency(onlineMetrics.grossRevenue + posMetrics.grossRevenue);
  const netProductSales = roundCurrency(
    (onlineMetrics.netProductSales ?? 0) + (posMetrics.netProductSales ?? 0)
  );
  const grossCollectedTotal = roundCurrency(
    (onlineMetrics.grossCollected ?? 0) + (posMetrics.grossCollected ?? 0)
  );
  const totalCogs = roundCurrency(onlineMetrics.cogs + posMetrics.cogs);
  const grossProfit = roundCurrency(netProductSales - totalCogs);
  const grossMarginPercent = netProductSales > 0
    ? roundPercentage((grossProfit / netProductSales) * 100)
    : 0;

  // Operational Expenses (POS petty cash + Treasury general expenses + net inventory shrinkage/adjustments)
  let posExpensesTotal = 0;
  for (const exp of filteredExpenses) {
    posExpensesTotal += exp.amount || 0;
  }
  posExpensesTotal = roundCurrency(posExpensesTotal);

  let treasuryExpensesTotal = 0;
  for (const tx of filteredTreasuryTx) {
    if (tx.reversed || tx.reversalOfTxId) continue;
    if (tx.direction === 'out' && tx.category === 'general_expense') {
      treasuryExpensesTotal += tx.amount || 0;
    }
  }
  treasuryExpensesTotal = roundCurrency(treasuryExpensesTotal);

  let inventoryAdjustmentsNetImpact = 0;
  let inventoryAdjustmentsCount = 0;
  for (const adj of filteredAdjustments) {
    // Roasting shrinkage is already capitalized into effectiveRoastedCostPerKg (and realized in COGS);
    // never double-count it as a separate operating expense.
    if (adj.reason === 'roasting_shrinkage') continue;
    if (typeof adj.totalCostImpact === 'number' && Number.isFinite(adj.totalCostImpact)) {
      inventoryAdjustmentsNetImpact += adj.totalCostImpact;
      inventoryAdjustmentsCount += 1;
    }
  }
  inventoryAdjustmentsNetImpact = roundCurrency(inventoryAdjustmentsNetImpact);

  // Negative net adjustment (shortage/spoilage/manual deduction) adds to operating expenses;
  // Positive net adjustment (surplus/manual restock reversal) offsets shrinkage cleanly, matching GL 5250.
  const operatingExpenses = roundCurrency(
    posExpensesTotal + treasuryExpensesTotal - inventoryAdjustmentsNetImpact
  );

  // Net Operating Profit = Total Realized Net Revenue (Product + Shipping, Excl. VAT) - COGS - Operating Expenses
  const netOperatingProfit = roundCurrency(totalRevenue - totalCogs - operatingExpenses);
  const netMarginPercent = totalRevenue > 0
    ? roundPercentage((netOperatingProfit / totalRevenue) * 100)
    : 0;

  // POS Returns & Net VAT Liability Collected (Realized Orders Only)
  let posReturnsTotal = 0;
  for (const ret of filteredReturns) {
    posReturnsTotal += ret.totalRefundAmount || 0;
  }
  if (posReturnsTotal === 0) {
    for (const o of filteredOrders) {
      if (isRealizedRevenueOrder(o)) {
        posReturnsTotal += o.returnedAmountTotal || 0;
      }
    }
  }
  posReturnsTotal = roundCurrency(posReturnsTotal);

  const taxCollectedTotal = roundCurrency(
    (onlineMetrics.taxCollected ?? 0) + (posMetrics.taxCollected ?? 0)
  );

  // Shift Audits & Drawer Variances
  const shiftAudits = filteredShifts.map(calculateShiftAudit);
  let totalDrawerVariance = 0;
  let totalDrawerShortage = 0;
  let totalDrawerSurplus = 0;

  for (const audit of shiftAudits) {
    if (audit.status === 'closed') {
      totalDrawerVariance += audit.variance;
      if (audit.variance < 0) {
        totalDrawerShortage += Math.abs(audit.variance);
      } else if (audit.variance > 0) {
        totalDrawerSurplus += audit.variance;
      }
    }
  }

  totalDrawerVariance = roundCurrency(totalDrawerVariance);
  totalDrawerShortage = roundCurrency(totalDrawerShortage);
  totalDrawerSurplus = roundCurrency(totalDrawerSurplus);

  // Supply Invoices & AP
  const supplyFinancials = calculateSupplyInvoicesFinancials(filteredSupplyInvoices);
  const allApprovedSupplyFinancials = calculateSupplyInvoicesFinancials(supplyInvoices);
  const supplierPayablesTotal = roundCurrency(
    allApprovedSupplyFinancials.remainingPayableTotal || 0
  );

  // VIP Liabilities & Customer AR
  let totalPointsBalance = 0;
  let customerReceivablesTotal = 0;
  for (const m of vipMembers) {
    totalPointsBalance += m.pointsBalance || m.walletBalance || m.walletBalanceEgp || 0;
    customerReceivablesTotal += m.creditBalanceDue ?? m.creditBalance ?? 0;
  }
  customerReceivablesTotal = roundCurrency(customerReceivablesTotal);

  // Treasury Liquidity
  const { totalLiquidity: treasuryLiquidity } = calculateTreasuryBalances(treasuryTransactions);

  return {
    dateFilter,
    generatedAt: new Date().toISOString(),
    totalRevenue,
    netProductSales,
    grossCollectedTotal,
    totalCogs,
    grossProfit,
    grossMarginPercent,
    operatingExpenses,
    posExpensesTotal,
    treasuryExpensesTotal,
    inventoryAdjustmentsNetImpact,
    inventoryAdjustmentsCount,
    netOperatingProfit,
    netMarginPercent,
    posReturnsTotal,
    taxCollectedTotal,
    supplierPayablesTotal,
    customerReceivablesTotal,
    treasuryLiquidity,
    onlineMetrics,
    posMetrics,
    pendingOnlinePipeline,
    failedOnlineOrders,
    missingCostItemsCount,
    costAnomalyProducts: Array.from(anomalySet).slice(0, 20),
    shiftAudits,
    totalDrawerVariance,
    totalDrawerShortage,
    totalDrawerSurplus,
    supplyFinancials,
    vipLiabilities: {
      totalPointsBalance: roundCurrency(totalPointsBalance),
      membersCount: vipMembers.length,
    },
  };
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CSV EXPORT GENERATORS (UTF-8 BOM + RFC 4180 + CWE-1236 Injection Defense)
 * ─────────────────────────────────────────────────────────────────────────────
 */

const CSV_BOM = '\uFEFF';
const CRLF = '\r\n';

/**
 * Generates an executive summary CSV comparing channels, revenues, COGS, and profit.
 */
export function generateFinancialSummaryCsv(report: FinancialSummaryReport): string {
  const lines: string[] = [];

  // Header Section
  lines.push(
    [
      escapeCsvField('محمصة حفصة للبن والمكسرات - تقرير التدقيق المالي الشامل'),
      escapeCsvField(`تاريخ الإنشاء: ${report.generatedAt}`),
      escapeCsvField(`الفترة المحددة: ${report.dateFilter.preset || 'الكل'}`),
    ].join(',')
  );
  lines.push('');

  // 1. Executive P&L Overview
  lines.push(
    [
      escapeCsvField('بند قائمة الدخل والربحية'),
      escapeCsvField('القيمة (ج.م)'),
      escapeCsvField('النسبة المئوية %'),
    ].join(',')
  );
  lines.push([escapeCsvField('إجمالي إيرادات المبيعات'), escapeCsvField(report.totalRevenue), escapeCsvField('100%')].join(','));
  lines.push([escapeCsvField('تكلفة البضاعة المباعة (COGS)'), escapeCsvField(report.totalCogs), escapeCsvField(`${report.totalRevenue > 0 ? roundPercentage((report.totalCogs / report.totalRevenue) * 100) : 0}%`)].join(','));
  lines.push([escapeCsvField('إجمالي الربح التجاري (Gross Profit)'), escapeCsvField(report.grossProfit), escapeCsvField(`${report.grossMarginPercent}%`)].join(','));
  lines.push([escapeCsvField('المصروفات النثرية والتشغيلية'), escapeCsvField(report.operatingExpenses), escapeCsvField(`${report.totalRevenue > 0 ? roundPercentage((report.operatingExpenses / report.totalRevenue) * 100) : 0}%`)].join(','));
  lines.push([escapeCsvField('صافي الربح التشغيلي الفعلي (Net Profit)'), escapeCsvField(report.netOperatingProfit), escapeCsvField(`${report.netMarginPercent}%`)].join(','));
  lines.push([escapeCsvField('صافي فارق درج الكاشير (عجز / فائض)'), escapeCsvField(report.totalDrawerVariance), escapeCsvField('')].join(','));
  lines.push('');

  // 2. Channel Comparison Table
  lines.push(
    [
      escapeCsvField('قناة البيع'),
      escapeCsvField('عدد الطلبات / الفواتير'),
      escapeCsvField('إجمالي الإيرادات (ج.م)'),
      escapeCsvField('المجموع الفرعي (ج.م)'),
      escapeCsvField('إجمالي الخصومات (ج.م)'),
      escapeCsvField('إيراد التوصيل (ج.م)'),
      escapeCsvField('تكلفة البضاعة COGS (ج.م)'),
      escapeCsvField('الربح الإجمالي (ج.م)'),
      escapeCsvField('هامش الربح %'),
      escapeCsvField('متوسط قيمة الفاتورة (ج.م)'),
    ].join(',')
  );

  const channels = [
    { label: 'المتجر الإلكتروني (Online Storefront)', m: report.onlineMetrics },
    { label: 'كاشير المحل المباشر (POS Store Terminal)', m: report.posMetrics },
  ];

  for (const c of channels) {
    lines.push(
      [
        escapeCsvField(c.label),
        escapeCsvField(c.m.orderCount),
        escapeCsvField(c.m.grossRevenue),
        escapeCsvField(c.m.subtotal),
        escapeCsvField(c.m.discountTotal),
        escapeCsvField(c.m.shippingRevenue),
        escapeCsvField(c.m.cogs),
        escapeCsvField(c.m.grossProfit),
        escapeCsvField(`${c.m.grossMarginPercent}%`),
        escapeCsvField(c.m.avgTicket),
      ].join(',')
    );
  }
  lines.push('');

  // 3. Supply Invoices Summary
  lines.push(
    [
      escapeCsvField('حالة فواتير التوريد'),
      escapeCsvField('العدد'),
      escapeCsvField('إجمالي المبالغ (ج.م)'),
    ].join(',')
  );
  lines.push([escapeCsvField('فواتير معتمدة (تمت إضافة المخزون)'), escapeCsvField(report.supplyFinancials.approvedCount), escapeCsvField(report.supplyFinancials.approvedTotal)].join(','));
  lines.push([escapeCsvField('فواتير معلقة (بانتظار موافقة الإدارة)'), escapeCsvField(report.supplyFinancials.pendingCount), escapeCsvField(report.supplyFinancials.pendingTotal)].join(','));
  lines.push([escapeCsvField('فواتير مرفوضة'), escapeCsvField(report.supplyFinancials.rejectedCount), escapeCsvField(report.supplyFinancials.rejectedTotal)].join(','));

  return CSV_BOM + lines.join(CRLF);
}

/**
 * Generates an Excel-ready CSV ledger of POS Shifts and Cash Drawer Reconciliation.
 */
export function generateShiftsAuditCsv(shifts: PosShift[]): string {
  const headers = [
    'رقم الوردية',
    'اسم الكاشير',
    'الحالة',
    'تاريخ الفتح',
    'تاريخ الإغلاق',
    'رصيد البداية (ج.م)',
    'المبيعات النقدية (ج.م)',
    'المبيعات الإلكترونية (ج.م)',
    'المصروفات النثرية (ج.م)',
    'النقدية المتوقعة بالدرج (ج.م)',
    'النقدية الفعلية المحصية (ج.م)',
    'الفارق (ج.م)',
    'نوع الفارق',
    'عدد الفواتير',
    'إجمالي الإيراد (ج.م)',
    'إجمالي التكلفة (ج.م)',
    'صافي الربح (ج.م)',
  ];

  const rows = (shifts || []).map((s) => {
    const audit = calculateShiftAudit(s);
    const varianceLabel =
      audit.varianceType === 'balanced'
        ? 'مطابق'
        : audit.varianceType === 'surplus'
        ? 'فائض (+)'
        : 'عجز (-)';

    return [
      escapeCsvField(audit.shiftNumber),
      escapeCsvField(audit.cashierName),
      escapeCsvField(audit.status === 'open' ? 'مفتوحة' : 'مغلقة'),
      escapeCsvField(audit.openedAt),
      escapeCsvField(audit.closedAt || 'مستمرة'),
      escapeCsvField(audit.openingCash),
      escapeCsvField(audit.cashSalesTotal),
      escapeCsvField(audit.electronicSalesTotal),
      escapeCsvField(audit.expensesTotal),
      escapeCsvField(audit.expectedCashInDrawer),
      escapeCsvField(audit.actualClosingCash !== undefined ? audit.actualClosingCash : ''),
      escapeCsvField(audit.variance),
      escapeCsvField(varianceLabel),
      escapeCsvField(audit.ordersCount),
      escapeCsvField(audit.totalRevenue),
      escapeCsvField(audit.totalRawCost),
      escapeCsvField(audit.totalNetProfit),
    ].join(',');
  });

  return CSV_BOM + [headers.map(escapeCsvField).join(','), ...rows].join(CRLF);
}

/**
 * Generates an Excel-ready CSV ledger of operational petty expenses.
 */
export function generateExpensesLedgerCsv(expenses: PosExpense[]): string {
  const headers = [
    'المعرف',
    'معرف الوردية',
    'بيان المصروف',
    'المبلغ (ج.م)',
    'التصنيف',
    'التاريخ',
    'ملاحظات',
  ];

  const categoryLabels: Record<string, string> = {
    raw_materials: 'خامات ومواد أولية',
    packaging: 'تعبئة وتغليف وأكياس',
    utilities: 'مرافق وكهرباء ونظافة',
    delivery_rider: 'أجرة طيار التوصيل',
    other: 'مصروفات نثرية أخرى',
  };

  const rows = (expenses || []).map((exp) => [
    escapeCsvField(exp.id),
    escapeCsvField(exp.shiftId || ''),
    escapeCsvField(exp.title),
    escapeCsvField(exp.amount),
    escapeCsvField(categoryLabels[exp.category] || exp.category),
    escapeCsvField(exp.createdAt),
    escapeCsvField(exp.notes || ''),
  ].join(','));

  return CSV_BOM + [headers.map(escapeCsvField).join(','), ...rows].join(CRLF);
}

/**
 * Generates an Excel-ready CSV ledger of vendor supply invoices.
 */
export function generateSupplyLedgerCsv(invoices: SupplyInvoice[]): string {
  const headers = [
    'رقم الفاتورة',
    'المورد',
    'الحالة',
    'تاريخ الإنشاء',
    'المستخدم القائم بالتسجيل',
    'تاريخ الاعتماد / المراجعة',
    'المعتمد بواسطة',
    'إجمالي الفاتورة (ج.م)',
    'مرتجع التوريد (ج.م)',
    'القائم بمرتجع التوريد',
    'صافي الفاتورة (ج.م)',
    'المدفوع (ج.م)',
    'المتبقي للمورد (ج.م)',
    'عدد الأصناف',
    'تفاصيل الأصناف الموردة',
    'ملاحظات المورد',
    'ملاحظات الإدارة',
  ];

  const statusLabels: Record<string, string> = {
    pending: 'معلقة (بانتظار الاعتماد)',
    approved: 'معتمدة ومضافة للمخزون',
    rejected: 'مرفوضة',
  };

  const formatUser = (name?: string, username?: string) => {
    const n = (name || '').trim();
    const u = (username || '').trim();
    if (n && u && n.toLowerCase() !== u.toLowerCase()) return `${n} (@${u})`;
    return n || (u ? `@${u}` : '');
  };

  const rows = (invoices || []).map((inv) => {
    const itemsDetail = (inv.items || [])
      .map((it) => `${it.productName} (${it.quantityKg} × ${it.costPerKg} ج.م = ${it.totalCost} ج.م)`)
      .join(' | ');
    const retAmt = Number(inv.returnedAmount) || 0;
    const paidAmt = Number(inv.paidAmount) || 0;
    const netAmt = Math.max(0, roundCurrency((inv.totalAmount || 0) - retAmt));
    const remAmt =
      typeof inv.remainingAmount === 'number'
        ? inv.remainingAmount
        : Math.max(0, roundCurrency(netAmt - paidAmt));
    const creatorLabel = formatUser(inv.createdByDisplayName || inv.reviewedBy, inv.createdByUsername || inv.reviewedByUsername);
    const reviewerLabel = formatUser(inv.reviewedBy, inv.reviewedByUsername);
    const returnActors = (inv.supplyReturns || inv.returns || [])
      .map((sr) => formatUser(sr.recordedBy, sr.recordedByUsername))
      .filter(Boolean)
      .join(' | ');

    return [
      escapeCsvField(inv.invoiceNumber),
      escapeCsvField(inv.supplierName),
      escapeCsvField(statusLabels[inv.status] || inv.status),
      escapeCsvField(inv.createdAt),
      escapeCsvField(creatorLabel),
      escapeCsvField(inv.reviewedAt || ''),
      escapeCsvField(reviewerLabel),
      escapeCsvField(inv.totalAmount),
      escapeCsvField(retAmt),
      escapeCsvField(returnActors),
      escapeCsvField(netAmt),
      escapeCsvField(paidAmt),
      escapeCsvField(remAmt),
      escapeCsvField((inv.items || []).length),
      escapeCsvField(itemsDetail),
      escapeCsvField(inv.notes || ''),
      escapeCsvField(inv.adminNotes || ''),
    ].join(',');
  });

  return CSV_BOM + [headers.map(escapeCsvField).join(','), ...rows].join(CRLF);
}

/**
 * Triggers a client-side browser download as a real multi-column RTL Excel (.xlsx) workbook
 * so Arabic Windows Excel never collapses all data into a single column.
 */
export function triggerCsvDownload(csvContent: string, filename: string): void {
  downloadCsvAsExcelXlsx(csvContent, filename, 'التقرير');
}
