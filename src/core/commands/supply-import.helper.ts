/**
 * Batch Supply / Purchase Invoices Import & Injection Helper
 * (`src/core/commands/supply-import.helper.ts`)
 *
 * Invoked exclusively by `executeSupply({ mode: 'import_supply_batch' })`.
 * Supports:
 *  - `stockMode: 'archive_only'` (injects purchase invoices & supplier directory entries without
 *    double-adding stock when physical shelf stock was already injected separately).
 *  - `stockMode: 'apply_stock'` (applies inbound stock + WAC + approval GL for newly imported approved invoices).
 *  - Strict idempotency by `invoiceNumber` (and `id`), plus optional `replaceExisting` in `archive_only` mode.
 */

import type { DatabaseSchema, Product, SupplierRecord, SupplyInvoice } from '@/types/store';
import { appendAuditLog } from '@/lib/audit-log';
import { postSupplyApprovalJournal } from '@/lib/journal-engine';
import { CommandActor, CommandError, assertAccountingPeriodOpen } from './pipeline';
import { applySupplyInboundItemInTx } from './supply-new-product.helper';
import { syncInvoicePayableFields } from './supply-edit-return.helper';

export function runImportSupplyBatchInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
) {
  if (actor.role !== 'super_admin' && actor.role !== 'admin') {
    throw new CommandError(
      'عزل الأدوار: حقن واستيراد فواتير المشتريات متاح لمدير النظام فقط (403 Forbidden)',
      403
    );
  }

  const rawInvoices: SupplyInvoice[] = Array.isArray(body.invoices) ? body.invoices : [];
  if (rawInvoices.length === 0) {
    throw new CommandError('لا توجد فواتير شراء صالحة للاستيراد في الملف المرفوع', 400);
  }

  const stockMode: 'archive_only' | 'apply_stock' =
    body.stockMode === 'apply_stock' ? 'apply_stock' : 'archive_only';
  const replaceExisting = Boolean(body.replaceExisting) && stockMode === 'archive_only';
  const purgeMissing = Boolean(body.purgeMissing) && replaceExisting;

  if (stockMode === 'apply_stock') {
    assertAccountingPeriodOpen(
      new Date().toISOString(),
      db.settings,
      'استيراد فواتير شراء مع تحديث المخزون'
    );
  }

  if (!Array.isArray(db.supplyInvoices)) db.supplyInvoices = [];
  if (!Array.isArray(db.suppliers)) db.suppliers = [];

  if (purgeMissing) {
    const incomingNums = new Set(
      rawInvoices
        .map((inv) => String(inv?.invoiceNumber || '').trim().toLowerCase())
        .filter(Boolean)
    );
    db.supplyInvoices = db.supplyInvoices.filter((inv) =>
      incomingNums.has(String(inv.invoiceNumber || '').trim().toLowerCase())
    );
  }

  const existingByNum = new Map<string, number>();
  db.supplyInvoices.forEach((inv, idx) => {
    existingByNum.set(String(inv.invoiceNumber || '').trim().toLowerCase(), idx);
  });

  let importedCount = 0;
  let updatedCount = 0;
  let skippedExistingCount = 0;
  const createdProducts: Product[] = [];
  const recorder = actor.displayName || actor.username || 'مدير النظام';

  for (const incoming of rawInvoices) {
    const cleanNum = String(incoming?.invoiceNumber || '').trim();
    if (!cleanNum) continue;
    const normKey = cleanNum.toLowerCase();
    const existingIdx = existingByNum.get(normKey);

    if (existingIdx !== undefined && !replaceExisting) {
      skippedExistingCount += 1;
      continue;
    }

    const cleanSupplierName = String(incoming.supplierName || 'مورد عام').trim() || 'مورد عام';
    const existingSupplier = db.suppliers.find(
      (s) =>
        (incoming.supplierId && s.id === incoming.supplierId) ||
        s.name.trim().toLowerCase() === cleanSupplierName.toLowerCase()
    );
    const resolvedSupplier: SupplierRecord =
      existingSupplier ||
      (() => {
        const createdSup: SupplierRecord = {
          id: incoming.supplierId || `sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          code: `SUP-${String(db.suppliers!.length + 1).padStart(3, '0')}`,
          name: cleanSupplierName,
          active: true,
          createdAt: incoming.createdAt || new Date().toISOString(),
        };
        db.suppliers!.push(createdSup);
        return createdSup;
      })();

    const normalizedInvoice: SupplyInvoice = {
      ...incoming,
      id:
        existingIdx !== undefined
          ? db.supplyInvoices[existingIdx].id
          : incoming.id || `sup-inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      invoiceNumber: cleanNum,
      supplierId: resolvedSupplier.id,
      supplierName: resolvedSupplier.name,
      items: Array.isArray(incoming.items) ? incoming.items : [],
      totalAmount: Math.max(0, Math.round((Number(incoming.totalAmount) || 0) * 100) / 100),
      status: incoming.status || 'approved',
      createdAt:
        incoming.createdAt && !Number.isNaN(Date.parse(incoming.createdAt))
          ? new Date(incoming.createdAt).toISOString()
          : new Date().toISOString(),
      reviewedBy: incoming.reviewedBy || recorder,
      reviewedAt: incoming.reviewedAt || new Date().toISOString(),
    };
    syncInvoicePayableFields(normalizedInvoice);

    if (stockMode === 'apply_stock' && normalizedInvoice.status === 'approved') {
      const targetWh =
        (db.warehouses || []).find((w) => w.isPosBranch && w.active !== false)?.id ||
        db.warehouses?.[0]?.id ||
        'wh-pos';
      const materializedByTempId = new Map<string, Product>();
      for (const item of normalizedInvoice.items) {
        const { createdProduct } = applySupplyInboundItemInTx(db, item, {
          nowIso: normalizedInvoice.createdAt,
          actor,
          invoiceNumber: normalizedInvoice.invoiceNumber,
          supplierName: normalizedInvoice.supplierName,
          targetWh,
          notesPrefix: 'استيراد فاتورة توريد',
          materializedByTempId,
        });
        if (createdProduct) createdProducts.push(createdProduct);
      }
      postSupplyApprovalJournal(db, normalizedInvoice, recorder);
    }

    if (existingIdx !== undefined) {
      db.supplyInvoices[existingIdx] = normalizedInvoice;
      updatedCount += 1;
    } else {
      db.supplyInvoices.push(normalizedInvoice);
      existingByNum.set(normKey, db.supplyInvoices.length - 1);
      importedCount += 1;
    }
  }

  db.supplyInvoices.sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );

  appendAuditLog(db, {
    action: 'supply_invoice_approve',
    actorUsername: actor.username || 'admin',
    actorDisplayName: recorder,
    actorRole: actor.role || 'super_admin',
    targetType: 'supply_invoice',
    targetId: `batch-${importedCount + updatedCount}`,
    summary: `حقن/استيراد فواتير شراء (${importedCount} جديدة، ${updatedCount} محدّثة، ${skippedExistingCount} موجودة مسبقاً) — وضع المخزون: ${
      stockMode === 'apply_stock' ? 'إضافة للمخزون' : 'سجل أرشيفي بدون مضاعفة المخزون'
    }`,
    ipAddress: actor.clientIp,
  });

  return {
    importedCount,
    updatedCount,
    skippedExistingCount,
    stockMode,
    totalSupplyInvoices: db.supplyInvoices.length,
  };
}
