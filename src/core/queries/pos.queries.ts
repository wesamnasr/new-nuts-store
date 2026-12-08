/**
 * POS Terminal Read-Side Query Builder (`src/core/queries/pos.queries.ts`)
 * Extracted from `GET /api/pos` so the API route stays a thin controller (< 150 lines).
 */

import type { DatabaseSchema } from '@/types/store';
import { hasRolePermission } from '@/lib/auth';
import { computeOfflineManagerPinVerifier } from '@/lib/manager-pin';
import {
  getConfiguredRegisters,
  resolveActiveShift,
  sanitizeOrderForCashier,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';

export function buildPosDashboardPayload(
  db: DatabaseSchema,
  auth: {
    isAuthenticated: boolean;
    role?: string;
    username?: string;
    staffId?: string;
    customRoleId?: string;
  },
  requestedRegisterId: string | null,
  lookupOrderQuery?: string | null
): { status: number; payload: Record<string, unknown> } {
  if (auth.role === 'delivery_rider') {
    return {
      status: 403,
      payload: {
        error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بالدخول إلى نظام الكاشير (403 Forbidden)',
      },
    };
  }

  if (
    auth.role === 'supplier' &&
    !hasRolePermission('supplier', 'cashier_portal', db.settings, auth.customRoleId) &&
    !hasRolePermission('supplier', 'accounting_portal', db.settings, auth.customRoleId) &&
    !hasRolePermission('supplier', 'operations', db.settings, auth.customRoleId)
  ) {
    return {
      status: 403,
      payload: {
        error: 'عزل الأدوار: المورد غير مصرح له بالدخول إلى نظام الكاشير (403 Forbidden)',
      },
    };
  }

  const canSeeProfits =
    auth.isAuthenticated &&
    (auth.role === 'super_admin' || auth.role === 'admin' || auth.role === 'accountant');

  const allOrders = db.orders || [];
  const cleanLookup = String(lookupOrderQuery || '').trim().toLowerCase();
  if (cleanLookup.length >= 2) {
    const cleanLookupDigits = cleanLookup.replace(/\D/g, '');
    const matched = allOrders
      .filter((o) => {
        const num = (o.orderNumber || '').toLowerCase();
        const id = (o.id || '').toLowerCase();
        const phone = (o.customerPhone || '').toLowerCase();
        const phoneDigits = phone.replace(/\D/g, '');
        const name = (o.customerName || '').toLowerCase();
        return (
          num.includes(cleanLookup) ||
          id === cleanLookup ||
          phone.includes(cleanLookup) ||
          (cleanLookupDigits.length >= 4 && phoneDigits.includes(cleanLookupDigits)) ||
          name.includes(cleanLookup)
        );
      })
      .slice(0, 30);
    return {
      status: 200,
      payload: {
        lookupOrders: canSeeProfits ? matched : matched.map(sanitizeOrderForCashier),
      },
    };
  }

  const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
  const rawShifts = db.posShifts || [];
  const posExpenses = db.posExpenses || [];
  const posRegisters = getConfiguredRegisters(db.settings?.posRegisters);

  const userIdentity = auth.username || auth.staffId || null;
  const rawActiveShift =
    resolveActiveShift(rawShifts, requestedRegisterId, null, userIdentity) || null;
  const rawOpenShifts = rawShifts.filter((s) => s.status === 'open');

  const activeShiftId = rawActiveShift?.id;
  const posOnlyOrders = allOrders.filter(
    (o) => o.orderSource === 'pos' || o.orderNumber?.startsWith('POS-')
  );
  const activeShiftOrders = activeShiftId
    ? posOnlyOrders.filter((o) => o.shiftId === activeShiftId)
    : [];
  const activeShiftOrderIds = new Set(activeShiftOrders.map((o) => o.id));
  const rawRecentPosOrders = [
    ...activeShiftOrders,
    ...posOnlyOrders.filter((o) => !activeShiftOrderIds.has(o.id)).slice(0, 200),
  ];
  const rawOnlineQueueOrders = allOrders
    .filter((o) => o.orderSource !== 'pos' && !o.orderNumber?.startsWith('POS-'))
    .slice(0, 200);

  const allReturns = db.posReturns || [];
  const activeShiftReturns = activeShiftId
    ? allReturns.filter((r) => r.shiftId === activeShiftId)
    : [];
  const activeShiftReturnIds = new Set(activeShiftReturns.map((r) => r.id));
  const mergedPosReturns = [
    ...activeShiftReturns,
    ...allReturns.filter((r) => !activeShiftReturnIds.has(r.id)).slice(0, 100),
  ];

  const safeAddons = (db.productAddons || [])
    .filter((a) => a.active !== false)
    .map((a) => {
      if (canSeeProfits) return a;
      const copy = { ...a };
      delete copy.extraCost;
      return copy;
    });

  const hasOpenShiftOnReg = rawOpenShifts.some(
    (s) => (s.registerId || 'reg-1') === (requestedRegisterId || 'reg-1')
  );
  const lastClosedShift = rawShifts.find(
    (s) =>
      s.status === 'closed' &&
      (!requestedRegisterId || (s.registerId || 'reg-1') === requestedRegisterId)
  );

  return {
    status: 200,
    payload: {
      activeShift: canSeeProfits
        ? rawActiveShift
        : sanitizeShiftForCashier(rawActiveShift, isBlindCloseEnabled),
      openShifts: canSeeProfits
        ? rawOpenShifts
        : rawOpenShifts.map((s) => sanitizeShiftForCashier(s, isBlindCloseEnabled)!),
      posRegisters,
      posShifts: canSeeProfits
        ? rawShifts
        : rawShifts.map((s) => sanitizeShiftForCashier(s, isBlindCloseEnabled)!),
      posExpenses,
      posReturns: mergedPosReturns,
      coupons: (db.coupons || []).filter((c) => c.active),
      recentPosOrders: canSeeProfits
        ? rawRecentPosOrders
        : rawRecentPosOrders.map(sanitizeOrderForCashier),
      onlineQueueOrders: canSeeProfits
        ? rawOnlineQueueOrders
        : rawOnlineQueueOrders.map(sanitizeOrderForCashier),
      vipMembers: canSeeProfits ? db.vipMembers || [] : [],
      availableRiders: (db.staffAccounts || [])
        .filter((s) => s.role === 'delivery_rider' && s.active !== false)
        .map((s) => ({ id: s.id, displayName: s.displayName || 'مندوب التوصيل' })),
      blindCloseActive: false,
      posWorkMode: 'shift' as const,
      allowOutOfStockSale: db.settings?.allowOutOfStockSale !== false,
      suggestedOpeningFloat: hasOpenShiftOnReg ? 0 : lastClosedShift?.floatCarriedForward ?? 0,
      maxCashierExpenseWithoutPin: db.settings?.maxCashierExpenseWithoutPin ?? 100,
      requireElectronicPaymentRef: db.settings?.requireElectronicPaymentRef !== false,
      creditConfig: {
        enableCreditSales: Boolean(db.settings?.enableCreditSales),
        creditSalesRequireApproval: db.settings?.creditSalesRequireApproval !== false,
      },
      taxConfig: {
        enableTax: Boolean(db.settings?.enableTax),
        taxRatePercent: db.settings?.taxRatePercent ?? 14,
        taxPricingMode: db.settings?.taxPricingMode || 'inclusive',
        taxRegistrationNumber: db.settings?.taxRegistrationNumber || '',
      },
      prepMethods: (db.prepMethods || []).filter((m) => m.active !== false),
      productAddons: safeAddons,
      diningHalls: (db.diningHalls || []).filter((h) => h.active !== false),
      deliveryCompanies: (db.deliveryCompanies || []).filter((c) => c.active !== false),
      expenseCategories: (db.expenseCategories || []).filter((e) => e.active !== false),
      offlinePinVerifier: computeOfflineManagerPinVerifier(db),
      warehouses: (db.warehouses || []).filter((w) => w.active !== false),
    },
  };
}
