/**
 * Supply Invoices Read-Side Query Builder (`src/core/queries/supply.queries.ts`)
 * Extracted from `GET /api/supply-invoices` so the API route stays a thin controller (< 150 lines).
 */

import type { DatabaseSchema, SupplyInvoice } from '@/types/store';
import { hasRolePermission } from '@/lib/auth';

export function buildSupplyInvoicesQueryPayload(
  db: DatabaseSchema,
  auth: {
    isAuthenticated: boolean;
    role?: string;
    username?: string;
    customRoleId?: string;
  }
): { status: number; payload: Record<string, unknown> } {
  if (auth.role === 'delivery_rider') {
    return {
      status: 403,
      payload: {
        error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بالاطلاع على فواتير التوريد (403 Forbidden)',
      },
    };
  }

  const canViewInvoices =
    auth.role === 'super_admin' ||
    auth.role === 'admin' ||
    hasRolePermission(auth.role as any, 'supply_invoices', db.settings, auth.customRoleId) ||
    hasRolePermission(auth.role as any, 'supply_portal', db.settings, auth.customRoleId) ||
    hasRolePermission(auth.role as any, 'accounting_portal', db.settings, auth.customRoleId);

  if (!canViewInvoices) {
    return {
      status: 403,
      payload: {
        error: 'عزل الأدوار: هذا الدور غير مصرح له بالاطلاع على فواتير التوريد (403 Forbidden)',
      },
    };
  }

  const allInvoices: SupplyInvoice[] = Array.isArray(db.supplyInvoices) ? db.supplyInvoices : [];
  const callerUsername = (auth.username || '').trim().toLowerCase();
  const primarySupplierUser = (db.settings?.supplierUsername || 'supplier_arafat')
    .trim()
    .toLowerCase();
  const isPrimarySupplier =
    auth.role === 'supplier' &&
    (!callerUsername ||
      callerUsername === primarySupplierUser ||
      callerUsername === 'sup' ||
      callerUsername === 'supplier_arafat');

  const invoices =
    auth.role === 'supplier' && !isPrimarySupplier
      ? allInvoices.filter(
          (inv) => (inv.supplierId || '').trim().toLowerCase() === callerUsername
        )
      : allInvoices;

  const scopedPayments =
    auth.role === 'supplier' && !isPrimarySupplier
      ? (db.supplierPayments || []).filter(
          (p) => (p.supplierId || '').trim().toLowerCase() === callerUsername
        )
      : db.supplierPayments || [];

  return {
    status: 200,
    payload: {
      success: true,
      invoices,
      supplyInvoices: invoices,
      supplierPayments: scopedPayments,
    },
  };
}
