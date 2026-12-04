/**
 * Supply Invoice Creation Helper (`src/core/commands/supply-create.helper.ts`)
 * Extracted from `execute-supply.ts` so every command module stays strictly <= 500 lines.
 */

import type { DatabaseSchema, SupplyInvoice, SupplyInvoiceItem } from '@/types/store';
import { hasRolePermission } from '@/lib/auth';
import { applyStockMovement, nextDocumentSequence } from '@/lib/inventory-ledger';
import { createInventoryBatch } from '@/lib/batch-fefo';
import { postSupplyApprovalJournal } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
} from './pipeline';

export function runCreateSupplyInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
) {
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new CommandError('يجب أن تحتوي فاتورة التوريد على صنف واحد على الأقل', 400);
  }

  const canCreate =
    actor.role === 'super_admin' ||
    actor.role === 'admin' ||
    hasRolePermission(actor.role as any, 'supply_portal', db.settings, actor.customRoleId);
  if (!canCreate) {
    if (actor.role === 'accountant') {
      throw new CommandError(
        'عزل الأدوار: المحاسب يتمتع بصلاحية تدقيق وقراءة فقط وممنوع من إنشاء فواتير توريد (403 Forbidden)',
        403
      );
    }
    if (actor.role === 'cashier') {
      throw new CommandError(
        'عزل الأدوار: الكاشير غير مصرح له بإنشاء فواتير توريد (403 Forbidden)',
        403
      );
    }
    throw new CommandError(
      'عزل الأدوار: غير مصرح لهذا الدور بإنشاء فواتير توريد (403 Forbidden)',
      403
    );
  }

  const canAutoApprove =
    body.autoApprove === true && (actor.role === 'super_admin' || actor.role === 'admin');
  const nowIso = new Date().toISOString();
  if (canAutoApprove) {
    assertAccountingPeriodOpen(nowIso, db.settings, 'إنشاء واعتماد فاتورة توريد فورية');
  }

  const validatedItems: SupplyInvoiceItem[] = [];
  for (const item of rawItems) {
    const matchedProduct = db.products.find((p) => p.id === item.productId);
    const isUnitMode = item.sellingMode === 'unit' || matchedProduct?.sellingMode === 'unit';
    const qty = Number(
      isUnitMode ? item.unitsCount ?? item.quantityKg : item.quantityKg ?? item.unitsCount
    );
    const cost = Number(
      isUnitMode
        ? item.unitCost ?? item.costPerKg ?? item.costPricePerKg
        : item.costPerKg ?? item.unitCost ?? item.costPricePerKg
    );
    if (!item.productId || isNaN(qty) || qty <= 0 || isNaN(cost) || cost <= 0) {
      throw new CommandError(
        'بيانات الأصناف غير صالحة: يجب تحديد المنتج والكمية وتكلفة الوحدة/الكيلو بشكل صحيح',
        400
      );
    }

    const productName = item.productName || matchedProduct?.name || 'صنف توريد';
    const cleanQty = isUnitMode ? Math.round(qty) : Math.round(qty * 1000) / 1000;
    const rawScaleQty =
      item.actualScaleQty !== undefined &&
      item.actualScaleQty !== null &&
      item.actualScaleQty !== ''
        ? Number(item.actualScaleQty)
        : NaN;
    const cleanScaleQty =
      Number.isFinite(rawScaleQty) && rawScaleQty >= 0
        ? isUnitMode
          ? Math.round(rawScaleQty)
          : Math.round(rawScaleQty * 1000) / 1000
        : undefined;
    const weightVarianceKg =
      cleanScaleQty !== undefined ? Math.round((cleanScaleQty - cleanQty) * 1000) / 1000 : undefined;
    const cleanCost = Math.round(cost * 100) / 100;
    const prevCost =
      matchedProduct?.lastPurchaseCostPerKg ??
      (isUnitMode
        ? matchedProduct?.unitCost ?? matchedProduct?.costPerKg
        : matchedProduct?.costPerKg) ??
      0;
    const priceChangePercent =
      prevCost > 0 ? Math.round(((cleanCost - prevCost) / prevCost) * 1000) / 10 : undefined;
    const effectiveBillingQty = cleanScaleQty !== undefined ? cleanScaleQty : cleanQty;
    const totalCost = Math.round(effectiveBillingQty * cleanCost * 100) / 100;

    validatedItems.push({
      productId: item.productId,
      productName,
      sellingMode: isUnitMode ? 'unit' : 'weight',
      unitLabel: isUnitMode ? item.unitLabel || matchedProduct?.unitLabel || 'قطعة' : 'كجم',
      quantityKg: cleanQty,
      actualScaleQty: cleanScaleQty,
      weightVarianceKg,
      unitsCount: isUnitMode ? cleanQty : undefined,
      costPerKg: cleanCost,
      previousUnitCost: prevCost > 0 ? prevCost : undefined,
      priceChangePercent,
      unitCost: isUnitMode ? cleanCost : undefined,
      totalCost,
    });
  }

  const totalAmount =
    Math.round(validatedItems.reduce((sum, item) => sum + item.totalCost, 0) * 100) / 100;
  const invoiceId = 'sup-inv-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
  const invoiceNumber =
    body.invoiceNumber && typeof body.invoiceNumber === 'string' && body.invoiceNumber.trim()
      ? body.invoiceNumber.trim()
      : nextDocumentSequence(db, 'supply_invoice', 'SUP');

  if (!Array.isArray(db.suppliers)) db.suppliers = [];
  const rawSupplierId = typeof body.supplierId === 'string' ? body.supplierId.trim() : '';
  const rawSupplierName = typeof body.supplierName === 'string' ? body.supplierName.trim() : '';

  let matchedSupplier =
    (rawSupplierId && db.suppliers.find((s) => s.id === rawSupplierId)) ||
    (rawSupplierName &&
      db.suppliers.find((s) => s.name.trim().toLowerCase() === rawSupplierName.toLowerCase())) ||
    undefined;

  const fallbackActorName = actor.role === 'supplier' ? (actor.displayName || '').trim() : '';
  const resolvedName = matchedSupplier?.name || rawSupplierName || fallbackActorName;
  if (!resolvedName) {
    throw new CommandError('يرجى اختيار مورد من جدول الموردين أو إدخال اسم المورد', 400);
  }

  if (!matchedSupplier) {
    const nextCodeNum = db.suppliers.length + 1;
    matchedSupplier = {
      id: rawSupplierId || `sup-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      code: `SUP-${String(nextCodeNum).padStart(3, '0')}`,
      name: resolvedName,
      phone: typeof body.supplierPhone === 'string' ? body.supplierPhone.trim() || undefined : undefined,
      active: true,
      createdAt: nowIso,
    };
    db.suppliers.push(matchedSupplier);
  }

  const supplierId = matchedSupplier.id;
  const supplierName = matchedSupplier.name;

  const newInvoice: SupplyInvoice = {
    id: invoiceId,
    invoiceNumber,
    supplierId,
    supplierName,
    items: validatedItems,
    totalAmount,
    paidAmount: 0,
    returnedAmount: 0,
    remainingAmount: totalAmount,
    paymentStatus: 'unpaid',
    dueDate: typeof body.dueDate === 'string' && body.dueDate ? body.dueDate : undefined,
    status: canAutoApprove ? 'approved' : 'pending',
    createdAt: nowIso,
    createdByUsername: actor.username || 'staff',
    createdByDisplayName: actor.displayName || actor.username || 'مسؤول التوريدات',
    reviewedAt: canAutoApprove ? nowIso : undefined,
    reviewedBy: canAutoApprove
      ? actor.displayName || actor.username || 'مسؤول التوريدات'
      : undefined,
    reviewedByUsername: canAutoApprove ? actor.username || undefined : undefined,
    notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
  };

  if (canAutoApprove) {
    const targetWh = body.warehouseId || 'wh-pos';
    for (const item of validatedItems) {
      const product = db.products.find((p) => p.id === item.productId);
      if (!product) continue;
      const isUnitProd = product.sellingMode === 'unit' || item.sellingMode === 'unit';
      const incomingQty = Math.max(
        0,
        Number(
          item.actualScaleQty ??
            (isUnitProd ? item.unitsCount ?? item.quantityKg : item.quantityKg)
        ) || 0
      );
      const incomingCost = Math.max(
        0,
        Number(isUnitProd ? item.unitCost ?? item.costPerKg : item.costPerKg) || 0
      );
      const createdBatch = createInventoryBatch(db, {
        product,
        warehouseId: targetWh,
        sourceType: 'supply',
        sourceReferenceId: invoiceNumber,
        qty: incomingQty,
        unitCost: incomingCost,
        receivedAt: nowIso,
        notes: `توريد مباشر فاتورة #${invoiceNumber} (${supplierName})`,
      });
      applyStockMovement(db, {
        product,
        warehouseId: targetWh,
        movementType: 'supply_in',
        qtyDelta: incomingQty,
        inboundUnitCost: incomingCost > 0 ? incomingCost : undefined,
        referenceType: 'supply_invoice',
        referenceId: invoiceNumber,
        batchId: createdBatch?.id,
        actorUsername: actor.username || 'admin',
        notes: `توريد مباشر فاتورة #${invoiceNumber} (${supplierName})`,
        createdAt: nowIso,
      });
    }
    postSupplyApprovalJournal(db, newInvoice, actor.displayName || actor.username || 'admin');
  }

  if (!Array.isArray(db.supplyInvoices)) db.supplyInvoices = [];
  db.supplyInvoices.unshift(newInvoice);

  const priceHikeAlerts = validatedItems
    .filter((it) => typeof it.priceChangePercent === 'number' && it.priceChangePercent > 5)
    .map((it) => ({
      productName: it.productName,
      previousUnitCost: it.previousUnitCost,
      newUnitCost: it.costPerKg,
      priceChangePercent: it.priceChangePercent,
    }));

  appendAuditLog(db, {
    actorUsername: actor.username || 'staff',
    actorDisplayName: actor.displayName,
    actorRole: actor.role || 'supplier',
    action: canAutoApprove ? 'supply_invoice_approve' : 'supply_invoice_edit',
    targetType: 'supply_invoice',
    targetId: newInvoice.invoiceNumber,
    summary: `${canAutoApprove ? 'تسجيل واعتماد فوري لفاتورة' : 'إنشاء فاتورة'} التوريد #${newInvoice.invoiceNumber} للمورد "${supplierName}" بقيمة ${totalAmount} ج.م`,
    ipAddress: actor.clientIp,
  });

  return { newInvoice, priceHikeAlerts, canAutoApprove, settingsSnapshot: db.settings };
}
