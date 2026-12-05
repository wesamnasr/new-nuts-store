/**
 * Supply Invoice Creation Helper (`src/core/commands/supply-create.helper.ts`)
 * Extracted from `execute-supply.ts` so every command module stays strictly <= 500 lines.
 */

import type { DatabaseSchema, Product, SupplyInvoice, SupplyInvoiceItem } from '@/types/store';
import { hasRolePermission } from '@/lib/auth';
import { nextDocumentSequence } from '@/lib/inventory-ledger';
import { postSupplyApprovalJournal } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import { computeSupplyInvoiceTotals } from '@/core/domain/supply-pricing';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
} from './pipeline';
import {
  applySupplyInboundItemInTx,
  parseAndValidateNewProductSpec,
} from './supply-new-product.helper';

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
  const seenNewBarcodes = new Set<string>();
  for (let idx = 0; idx < rawItems.length; idx++) {
    const item = rawItems[idx];
    const matchedProduct = db.products.find((p) => p.id === item.productId);
    const isNewProduct = !matchedProduct && Boolean(item.isNewProduct || item.newProductSpec);
    const newProductSpec = isNewProduct
      ? parseAndValidateNewProductSpec(item, db, seenNewBarcodes)
      : undefined;
    const isUnitMode =
      newProductSpec?.sellingMode === 'unit' ||
      item.sellingMode === 'unit' ||
      matchedProduct?.sellingMode === 'unit';
    const isGift = Boolean(item.isGift);
    const qty = Number(
      isUnitMode ? item.unitsCount ?? item.quantityKg : item.quantityKg ?? item.unitsCount
    );
    const rawCost = Number(
      isUnitMode
        ? item.unitCost ?? item.costPerKg ?? item.costPricePerKg
        : item.costPerKg ?? item.unitCost ?? item.costPricePerKg
    );
    const cost = isGift ? 0 : rawCost;
    const resolvedProductId =
      String(item.productId || '').trim() ||
      (isNewProduct ? `new-sup-${Date.now()}-${idx}` : '');
    if (!resolvedProductId || isNaN(qty) || qty <= 0 || (!isGift && (isNaN(cost) || cost <= 0))) {
      throw new CommandError(
        'بيانات الأصناف غير صالحة: يجب تحديد المنتج والكمية وتكلفة الوحدة/الكيلو بشكل صحيح',
        400
      );
    }

    const productName = newProductSpec?.name || item.productName || matchedProduct?.name || 'صنف توريد';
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
    const cleanCost = isGift ? 0 : Math.round(cost * 100) / 100;
    const prevCost =
      matchedProduct?.lastPurchaseCostPerKg ??
      (isUnitMode
        ? matchedProduct?.unitCost ?? matchedProduct?.costPerKg
        : matchedProduct?.costPerKg) ??
      0;
    const priceChangePercent =
      !isGift && prevCost > 0
        ? Math.round(((cleanCost - prevCost) / prevCost) * 1000) / 10
        : undefined;
    const rawGiftRefCost = Number(item.giftReferenceUnitCost);
    const giftRefCost =
      isGift && Number.isFinite(rawGiftRefCost) && rawGiftRefCost > 0
        ? Math.round(rawGiftRefCost * 100) / 100
        : isGift && prevCost > 0
          ? prevCost
          : undefined;
    const effectiveBillingQty = cleanScaleQty !== undefined ? cleanScaleQty : cleanQty;
    const totalCost = isGift ? 0 : Math.round(effectiveBillingQty * cleanCost * 100) / 100;

    validatedItems.push({
      productId: resolvedProductId,
      productName,
      sellingMode: isUnitMode ? 'unit' : 'weight',
      unitLabel: isUnitMode
        ? newProductSpec?.unitLabel || item.unitLabel || matchedProduct?.unitLabel || 'قطعة'
        : 'كجم',
      quantityKg: cleanQty,
      actualScaleQty: cleanScaleQty,
      weightVarianceKg,
      unitsCount: isUnitMode ? cleanQty : undefined,
      costPerKg: cleanCost,
      previousUnitCost: prevCost > 0 ? prevCost : undefined,
      priceChangePercent,
      unitCost: isUnitMode ? cleanCost : undefined,
      totalCost,
      ...(isGift ? { isGift: true, ...(giftRefCost ? { giftReferenceUnitCost: giftRefCost } : {}) } : {}),
      ...(isNewProduct && newProductSpec ? { isNewProduct: true, newProductSpec } : {}),
    });
  }

  const subtotalAmount =
    Math.round(validatedItems.reduce((sum, item) => sum + item.totalCost, 0) * 100) / 100;
  const pricing = computeSupplyInvoiceTotals({
    subtotalAmount,
    discountType: body.discountType,
    discountValue: body.discountValue ?? body.discountAmount,
    taxRatePercent: body.taxRatePercent,
  });
  const totalAmount = pricing.totalAmount;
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
    subtotalAmount: pricing.subtotalAmount,
    discountType: pricing.discountType,
    discountValue: pricing.discountValue,
    discountAmount: pricing.discountAmount,
    taxRatePercent: pricing.taxRatePercent,
    taxAmount: pricing.taxAmount,
    totalAmount,
    paidAmount: 0,
    returnedAmount: 0,
    remainingAmount: totalAmount,
    paymentStatus: totalAmount <= 0.01 ? 'paid' : 'unpaid',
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

  const createdProducts: Array<{ id: string; name: string }> = [];
  if (canAutoApprove) {
    const targetWh = body.warehouseId || 'wh-pos';
    const materializedByTempId = new Map<string, Product>();
    for (const item of validatedItems) {
      const { createdProduct } = applySupplyInboundItemInTx(db, item, {
        nowIso,
        actor,
        invoiceNumber,
        supplierName,
        targetWh,
        notesPrefix: 'توريد مباشر فاتورة',
        materializedByTempId,
        landedCostFactor: pricing.landedCostFactor,
      });
      if (createdProduct) {
        createdProducts.push({ id: createdProduct.id, name: createdProduct.name });
      }
    }
    postSupplyApprovalJournal(db, newInvoice, actor.displayName || actor.username || 'admin');
  }

  if (!Array.isArray(db.supplyInvoices)) db.supplyInvoices = [];
  db.supplyInvoices.unshift(newInvoice);

  const priceHikeAlerts = validatedItems
    .filter((it) => !it.isGift && typeof it.priceChangePercent === 'number' && it.priceChangePercent > 5)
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

  return {
    newInvoice,
    priceHikeAlerts,
    createdProducts,
    canAutoApprove,
    settingsSnapshot: db.settings,
  };
}
