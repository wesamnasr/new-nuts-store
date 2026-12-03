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
  requestedRegisterId: string | null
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

  const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
  const rawShifts = db.posShifts || [];
  const posExpenses = db.posExpenses || [];
  const posRegisters = getConfiguredRegisters(db.settings?.posRegisters);

  const matchedOpen = resolveActiveShift(
    rawShifts,
    requestedRegisterId,
    null,
    auth.username || auth.staffId
  );
  const rawActiveShift =
    matchedOpen ||
    (requestedRegisterId
      ? null
      : rawShifts.find((s) => s.status === 'open') || rawShifts[0] || null);
  const rawOpenShifts = rawShifts.filter((s) => s.status === 'open');

  const allOrders = db.orders || [];
  const rawRecentPosOrders = allOrders
    .filter((o) => o.orderSource === 'pos' || o.orderNumber?.startsWith('POS-'))
    .slice(0, 200);
  const rawOnlineQueueOrders = allOrders
    .filter((o) => o.orderSource !== 'pos' && !o.orderNumber?.startsWith('POS-'))
    .slice(0, 200);

  const safeAddons = (db.productAddons || [])
    .filter((a) => a.active !== false)
    .map((a) => {
      if (canSeeProfits) return a;
      const copy = { ...a };
      delete copy.extraCost;
      return copy;
    });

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
      posReturns: (db.posReturns || []).slice(0, 100),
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
      blindCloseActive: !canSeeProfits && isBlindCloseEnabled,
      posWorkMode: db.settings?.posWorkMode === 'shift' ? 'shift' : 'daily',
      allowOutOfStockSale: db.settings?.allowOutOfStockSale === true,
      suggestedOpeningFloat: lastClosedShift?.floatCarriedForward ?? 0,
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
