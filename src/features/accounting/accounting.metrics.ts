import type { Order, PosExpense, PosShift, Product, SupplyInvoice } from '@/types/store';
import { roundCurrency } from '@/lib/financials';
import { EXPENSE_CATEGORY_LABELS } from './accounting.constants';

export interface DailyIncomeCardItem {
  dateKey: string;
  dateLabel: string;
  totalRevenue: number;
  onlineRevenue: number;
  posRevenue: number;
  cashRevenue: number;
  digitalRevenue: number;
  cogs: number;
  expenses: number;
  supplyApproved: number;
  ordersCount: number;
  onlineCount: number;
  posCount: number;
  grossProfit: number;
  netProfit: number;
}

export interface TodaySnapshot {
  revenue: number;
  posRevenue: number;
  onlineRevenue: number;
  expenses: number;
  netProfit: number;
  ordersCount: number;
  drawerCash: number;
  hasOpenShift: boolean;
}

export interface RiderCodCustodyAudit {
  unsettledOrdersCount: number;
  unsettledAmount: number;
  settledOrdersCount: number;
  settledAmount: number;
  drawerSettledShiftsTotal: number;
}

export interface PaymentBreakdown {
  cod: number;
  card: number;
  instapay: number;
  vodafone_cash: number;
  vip_wallet: number;
  credit: number;
  codCount: number;
  cardCount: number;
  instapayCount: number;
  vodafoneCount: number;
  vipCount: number;
  creditCount: number;
}

export interface ExpenseCategoryCard {
  category: string;
  label: string;
  total: number;
  count: number;
}

export interface InventoryValuation {
  totalStockKg: number;
  totalWholesaleValue: number;
  totalRetailValue: number;
  expectedInventoryProfit: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface ProductMarginItem extends Product {
  retailKg: number;
  wholesaleCost: number;
  totalUnitCost: number;
  netPerKg: number;
  marginPct: number;
}

export function computeDailyIncomeCards(
  filteredOrders: Order[],
  filteredExpenses: PosExpense[],
  filteredSupplyInvoices: SupplyInvoice[]
): DailyIncomeCardItem[] {
  const dayMap = new Map<string, Omit<DailyIncomeCardItem, 'grossProfit' | 'netProfit'>>();

  const ensureDay = (isoStr: string) => {
    const d = new Date(isoStr);
    const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const dateKey = safeDate.toISOString().slice(0, 10);
    if (!dayMap.has(dateKey)) {
      dayMap.set(dateKey, {
        dateKey,
        dateLabel: safeDate.toLocaleDateString('ar-EG', {
          weekday: 'long',
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }),
        totalRevenue: 0,
        onlineRevenue: 0,
        posRevenue: 0,
        cashRevenue: 0,
        digitalRevenue: 0,
        cogs: 0,
        expenses: 0,
        supplyApproved: 0,
        ordersCount: 0,
        onlineCount: 0,
        posCount: 0,
      });
    }
    return dayMap.get(dateKey)!;
  };

  for (const ord of filteredOrders) {
    if (ord.status === 'cancelled') continue;
    const grossAmt = Math.max(0, Number(ord.total) || 0);
    const netAmt = Math.max(0, grossAmt - (Number(ord.returnedAmountTotal) || 0));
    if (netAmt <= 0.01) continue;
    const bucket = ensureDay(ord.createdAt);
    const isPos = ord.orderSource === 'pos' || ord.orderNumber?.startsWith('POS-');
    const retainedRatio = grossAmt > 0 ? Math.min(1, netAmt / grossAmt) : 0;
    const fullCost = Number(ord.rawCostTotal) || Math.round(grossAmt * 0.68);
    const cost = Math.round(fullCost * retainedRatio * 100) / 100;
    bucket.totalRevenue += netAmt;
    bucket.cogs += cost;
    bucket.ordersCount += 1;
    if (isPos) {
      bucket.posRevenue += netAmt;
      bucket.posCount += 1;
    } else {
      bucket.onlineRevenue += netAmt;
      bucket.onlineCount += 1;
    }
    if (
      ord.paymentMethod === 'instapay' ||
      ord.paymentMethod === 'vodafone_cash' ||
      ord.paymentMethod === 'card'
    ) {
      bucket.digitalRevenue += netAmt;
    } else if (ord.paymentMethod === 'split' && Array.isArray(ord.paymentSplits)) {
      const gross = Number(ord.total) || 1;
      const ratio = netAmt / gross;
      for (const sp of ord.paymentSplits) {
        const spNet = (Number(sp.amount) || 0) * ratio;
        if (sp.method === 'cod') bucket.cashRevenue += spNet;
        else if (
          sp.method === 'card' ||
          sp.method === 'instapay' ||
          sp.method === 'vodafone_cash'
        ) {
          bucket.digitalRevenue += spNet;
        }
      }
    } else if (ord.paymentMethod === 'cod') {
      bucket.cashRevenue += netAmt;
    }
  }

  for (const exp of filteredExpenses) {
    const bucket = ensureDay(exp.createdAt);
    bucket.expenses += Number(exp.amount) || 0;
  }

  for (const inv of filteredSupplyInvoices) {
    if (inv.status === 'approved') {
      const bucket = ensureDay(inv.createdAt);
      bucket.supplyApproved += Number(inv.totalAmount) || 0;
    }
  }

  return Array.from(dayMap.values())
    .map((d) => {
      const grossProfit = d.totalRevenue - d.cogs;
      const netProfit = grossProfit - d.expenses;
      return { ...d, grossProfit, netProfit };
    })
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}

export function computeTodaySnapshot(
  dailyIncomeCards: DailyIncomeCardItem[],
  posShifts: PosShift[]
): TodaySnapshot {
  const todayKey = new Date().toISOString().slice(0, 10);
  const todayCard = dailyIncomeCards.find((d) => d.dateKey === todayKey);
  const openShift = posShifts.find((s) => s.status === 'open') || null;
  return {
    revenue: todayCard?.totalRevenue || 0,
    posRevenue: todayCard?.posRevenue || 0,
    onlineRevenue: todayCard?.onlineRevenue || 0,
    expenses: todayCard?.expenses || 0,
    netProfit: todayCard?.netProfit || 0,
    ordersCount: todayCard?.ordersCount || 0,
    drawerCash: openShift?.expectedCashInDrawer || 0,
    hasOpenShift: Boolean(openShift),
  };
}

export function computeRiderCodCustodyAudit(
  filteredOrders: Order[],
  posShifts: PosShift[]
): RiderCodCustodyAudit {
  let unsettledOrdersCount = 0;
  let unsettledAmount = 0;
  let settledOrdersCount = 0;
  let settledAmount = 0;

  for (const o of filteredOrders) {
    if (o.orderSource === 'pos') continue;
    if (o.paymentMethod !== 'cod') continue;
    if (o.status !== 'delivered') continue;
    const amt = Math.max(0, Math.round(Number(o.cashCollected ?? o.total ?? 0)));
    if (o.riderCodSettled) {
      settledOrdersCount += 1;
      settledAmount += amt;
    } else {
      unsettledOrdersCount += 1;
      unsettledAmount += amt;
    }
  }

  const drawerSettledShiftsTotal = posShifts.reduce(
    (sum, s) => sum + Math.max(0, Math.round(Number(s.riderCodSettledTotal || 0))),
    0
  );

  return {
    unsettledOrdersCount,
    unsettledAmount,
    settledOrdersCount,
    settledAmount,
    drawerSettledShiftsTotal,
  };
}

export function computePaymentBreakdown(filteredOrders: Order[]): PaymentBreakdown {
  let cod = 0;
  let card = 0;
  let instapay = 0;
  let vodafone_cash = 0;
  let vip_wallet = 0;
  let credit = 0;
  let codCount = 0;
  let cardCount = 0;
  let instapayCount = 0;
  let vodafoneCount = 0;
  let vipCount = 0;
  let creditCount = 0;

  for (const o of filteredOrders) {
    if (o.status === 'cancelled') continue;
    const grossAmt = o.total || 0;
    const netAmt = Math.max(0, grossAmt - (o.returnedAmountTotal || 0));
    if (o.paymentMethod === 'split' && Array.isArray(o.paymentSplits) && o.paymentSplits.length > 0) {
      const ratio = grossAmt > 0 ? netAmt / grossAmt : 1;
      for (const sp of o.paymentSplits) {
        const spAmt = roundCurrency((Number(sp.amount) || 0) * ratio);
        if (sp.method === 'cod') {
          cod += spAmt;
          codCount += 1;
        } else if (sp.method === 'card') {
          card += spAmt;
          cardCount += 1;
        } else if (sp.method === 'instapay') {
          instapay += spAmt;
          instapayCount += 1;
        } else if (sp.method === 'vodafone_cash') {
          vodafone_cash += spAmt;
          vodafoneCount += 1;
        } else if (sp.method === 'vip_wallet') {
          vip_wallet += spAmt;
          vipCount += 1;
        } else if (sp.method === 'credit') {
          credit += spAmt;
          creditCount += 1;
        }
      }
    } else if (o.paymentMethod === 'card') {
      card += netAmt;
      cardCount += 1;
    } else if (o.paymentMethod === 'instapay') {
      instapay += netAmt;
      instapayCount += 1;
    } else if (o.paymentMethod === 'vodafone_cash') {
      vodafone_cash += netAmt;
      vodafoneCount += 1;
    } else if (o.paymentMethod === 'vip_wallet') {
      vip_wallet += netAmt;
      vipCount += 1;
    } else if (o.paymentMethod === 'credit') {
      credit += netAmt;
      creditCount += 1;
    } else {
      cod += netAmt;
      codCount += 1;
    }
  }

  return {
    cod: roundCurrency(cod),
    card: roundCurrency(card),
    instapay: roundCurrency(instapay),
    vodafone_cash: roundCurrency(vodafone_cash),
    vip_wallet: roundCurrency(vip_wallet),
    credit: roundCurrency(credit),
    codCount,
    cardCount,
    instapayCount,
    vodafoneCount,
    vipCount,
    creditCount,
  };
}

export function computeExpenseCategoryCards(filteredExpenses: PosExpense[]): ExpenseCategoryCard[] {
  const map: Record<string, ExpenseCategoryCard> = {};
  for (const exp of filteredExpenses) {
    const cat = exp.category || 'other';
    if (!map[cat]) {
      map[cat] = {
        category: cat,
        label: EXPENSE_CATEGORY_LABELS[cat] || cat,
        total: 0,
        count: 0,
      };
    }
    map[cat].total += Number(exp.amount) || 0;
    map[cat].count += 1;
  }
  return Object.values(map).sort((a, b) => b.total - a.total);
}

export function computeInventoryValuation(products: Product[]): InventoryValuation {
  let totalStockKg = 0;
  let totalWholesaleValue = 0;
  let totalRetailValue = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const p of products) {
    const stock = typeof p.stockKg === 'number' ? Math.max(0, p.stockKg) : 0;
    const wCost =
      typeof p.costPerKg === 'number' && p.costPerKg > 0
        ? p.costPerKg
        : roundCurrency((p.pricePerKg || 0) * 0.72);
    const rPrice =
      typeof p.pricePerKg === 'number' && p.pricePerKg > 0
        ? p.pricePerKg
        : p.weights?.[0]?.price
          ? roundCurrency((p.weights[0].price / (p.weights[0].weightGrams || 250)) * 1000)
          : 0;

    totalStockKg += stock;
    totalWholesaleValue += stock * wCost;
    totalRetailValue += stock * rPrice;

    if (!p.inStock || stock <= 0) {
      outOfStockCount++;
    } else if (stock <= 5) {
      lowStockCount++;
    }
  }

  return {
    totalStockKg: roundCurrency(totalStockKg),
    totalWholesaleValue: roundCurrency(totalWholesaleValue),
    totalRetailValue: roundCurrency(totalRetailValue),
    expectedInventoryProfit: roundCurrency(totalRetailValue - totalWholesaleValue),
    lowStockCount,
    outOfStockCount,
  };
}

export function computeProductMarginAnalytics(
  products: Product[],
  marginStockFilter: 'all' | 'low' | 'out',
  marginTierFilter: 'all' | 'high' | 'low',
  searchQuery: string
): ProductMarginItem[] {
  const q = searchQuery.trim().toLowerCase();
  return products
    .map((p) => {
      const retail =
        typeof p.pricePerKg === 'number' && p.pricePerKg > 0
          ? p.pricePerKg
          : p.weights?.[0]?.price
            ? roundCurrency((p.weights[0].price / (p.weights[0].weightGrams || 250)) * 1000)
            : 0;
      const cost =
        typeof p.costPerKg === 'number' && p.costPerKg > 0
          ? p.costPerKg
          : roundCurrency(retail * 0.72);
      const pkg = p.packagingCost || 0;
      const totalUnitCost = roundCurrency(cost + pkg);
      const netPerKg = roundCurrency(retail - totalUnitCost);
      const marginPct = retail > 0 ? roundCurrency((netPerKg / retail) * 100) : 0;
      return {
        ...p,
        retailKg: retail,
        wholesaleCost: cost,
        totalUnitCost,
        netPerKg,
        marginPct,
      };
    })
    .filter((p) => {
      const stock = p.stockKg ?? 0;
      if (marginStockFilter === 'low' && (stock <= 0 || stock > 5 || !p.inStock)) return false;
      if (marginStockFilter === 'out' && p.inStock && stock > 0) return false;
      if (marginTierFilter === 'high' && p.marginPct < 20) return false;
      if (marginTierFilter === 'low' && p.marginPct >= 15) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          (p.origin || '').toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q)
        );
      }
      return true;
    });
}
