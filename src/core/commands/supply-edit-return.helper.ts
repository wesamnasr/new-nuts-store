/**
 * Supply Invoice Edit, Supplier Payment & Purchase Return Helpers (`src/core/commands/supply-edit-return.helper.ts`)
 * Extracted so every module in `src/core/commands/` remains strictly <= 500 lines.
 */

import type {
  DatabaseSchema,
  SupplierPaymentRecord,
  SupplyInvoice,
  SupplyInvoiceItem,
  SupplyReturnRecord,
  TreasuryAccountId,
} from '@/types/store';
import { applyStockMovement } from '@/lib/inventory-ledger';
import { recordTreasuryTransaction, TREASURY_ACCOUNT_META } from '@/lib/treasury';
import {
  postSupplierPaymentJournal, postSupplyApprovalJournal, postSupplyReturnJournal,
  reverseJournalEntriesForReference,
} from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import { CommandActor, CommandError, assertAccountingPeriodOpen } from './pipeline';
import {
  materializeApprovedEditNewProductsInTx, parseAndValidateNewProductSpec,
} from './supply-new-product.helper';

export function syncInvoicePayableFields(inv: SupplyInvoice): void {
  const total = Math.max(0, Math.round((Number(inv.totalAmount) || 0) * 100) / 100);
  const paid = Math.max(0, Math.round((Number(inv.paidAmount) || 0) * 100) / 100);
  const returned = Math.max(0, Math.round((Number(inv.returnedAmount) || 0) * 100) / 100);
  const netPayable = Math.max(0, Math.round((total - returned) * 100) / 100);
  const remaining = Math.max(0, Math.round((netPayable - paid) * 100) / 100);
  inv.paidAmount = paid;
  inv.returnedAmount = returned;
  inv.remainingAmount = remaining;
  inv.paymentStatus = remaining <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
}

export function runSupplyEditInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  invoice: SupplyInvoice,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  assertAccountingPeriodOpen(
    invoice.createdAt,
    db.settings,
    `فاتورة التوريد #${invoice.invoiceNumber}`,
    403
  );
  const rawItems = Array.isArray(body.items) ? body.items : null;
  if (!rawItems || rawItems.length === 0) {
    throw new CommandError('يجب أن تحتوي الفاتورة على صنف واحد على الأقل عند التعديل', 400);
  }

  const reviewerLabel = actor.displayName || actor.username || 'super_admin';
  const oldTotal = Number(invoice.totalAmount) || 0;
  const oldItems = structuredClone(invoice.items || []);
  const nextItems: SupplyInvoiceItem[] = [];
  const seenBarcodes = new Set<string>();

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    const matchedProduct = db.products.find((p) => p.id === raw.productId);
    const isNewProd = !matchedProduct && Boolean(raw.isNewProduct || raw.newProductSpec);
    const newSpec = isNewProd ? parseAndValidateNewProductSpec(raw, db, seenBarcodes) : undefined;
    const isUnitMode = newSpec?.sellingMode === 'unit' || raw.sellingMode === 'unit' || matchedProduct?.sellingMode === 'unit';
    const qty = Number(isUnitMode ? raw.unitsCount ?? raw.quantityUnits ?? raw.quantityKg : raw.quantityKg ?? raw.unitsCount);
    const cost = Number(isUnitMode ? raw.unitCost ?? raw.costPerKg : raw.costPerKg ?? raw.unitCost);
    const prodName = String(newSpec?.name || raw.productName || matchedProduct?.name || '').trim();
    const prodId = String(raw.productId || (isNewProd ? `new-sup-${Date.now()}-${i}` : `custom-${Date.now()}`)).trim();

    if (!prodName || isNaN(qty) || qty <= 0 || isNaN(cost) || cost < 0) {
      throw new CommandError('بيانات أحد بنود الفاتورة غير صالحة (تأكد من الاسم والكمية والتكلفة)', 400);
    }

    const cleanQty = isUnitMode ? Math.max(1, Math.round(qty)) : Math.round(qty * 1000) / 1000;
    const cleanCost = Math.round(cost * 100) / 100;
    const lineTotal = Math.round(cleanQty * cleanCost * 100) / 100;

    nextItems.push({
      productId: prodId,
      productName: prodName,
      sellingMode: isUnitMode ? 'unit' : 'weight',
      unitLabel: isUnitMode ? newSpec?.unitLabel || raw.unitLabel || matchedProduct?.unitLabel || 'قطعة' : undefined,
      quantityUnits: isUnitMode ? cleanQty : undefined,
      unitsCount: isUnitMode ? cleanQty : undefined,
      unitCost: isUnitMode ? cleanCost : undefined,
      quantityKg: cleanQty,
      actualScaleQty: isUnitMode ? undefined : cleanQty,
      weightVarianceKg: isUnitMode ? undefined : 0,
      costPerKg: cleanCost,
      totalCost: lineTotal,
      ...(isNewProd && newSpec ? { isNewProduct: true, newProductSpec: newSpec } : {}),
    });
  }

  if (invoice.status === 'approved') {
    materializeApprovedEditNewProductsInTx(db, nextItems, {
      nowIso: new Date().toISOString(), actor, invoiceNumber: invoice.invoiceNumber, supplierName: invoice.supplierName,
    });
    const oldQtyByProd: Record<string, number> = {};
    for (const it of oldItems) {
      const p = db.products.find((x) => x.id === it.productId);
      if (!p) continue;
      const isU = p.sellingMode === 'unit' || it.sellingMode === 'unit';
      const q =
        Number(it.actualScaleQty ?? (isU ? it.unitsCount ?? it.quantityKg : it.quantityKg)) || 0;
      oldQtyByProd[p.id] = (oldQtyByProd[p.id] || 0) + q;
    }

    const newQtyByProd: Record<string, number> = {};
    const newCostByProd: Record<string, number> = {};
    for (const it of nextItems) {
      const p = db.products.find((x) => x.id === it.productId);
      if (!p) continue;
      const isU = p.sellingMode === 'unit' || it.sellingMode === 'unit';
      const q =
        Number(it.actualScaleQty ?? (isU ? it.unitsCount ?? it.quantityKg : it.quantityKg)) || 0;
      const c = Number(isU ? it.unitCost ?? it.costPerKg : it.costPerKg) || 0;
      newQtyByProd[p.id] = (newQtyByProd[p.id] || 0) + q;
      if (c > 0) newCostByProd[p.id] = c;
    }

    const allProdIds = new Set([...Object.keys(oldQtyByProd), ...Object.keys(newQtyByProd)]);
    for (const pid of allProdIds) {
      const prod = db.products.find((x) => x.id === pid);
      if (!prod) continue;
      const isU = prod.sellingMode === 'unit';
      const oldQty = oldQtyByProd[pid] || 0;
      const newQty = newQtyByProd[pid] || 0;
      const delta = newQty - oldQty;
      const curr = typeof prod.stockKg === 'number' ? prod.stockKg : 0;
      const currentWac = isU ? prod.unitCost ?? prod.costPerKg ?? 0 : prod.costPerKg ?? 0;

      if (Math.abs(delta) > 0.0001) {
        const cleanDelta = isU ? Math.round(delta) : Math.round(delta * 1000) / 1000;
        applyStockMovement(db, {
          product: prod,
          warehouseId: 'wh-pos',
          movementType: 'stock_adjustment',
          qtyDelta: cleanDelta,
          referenceType: 'supply_invoice',
          referenceId: invoice.invoiceNumber,
          actorUsername: actor.username || reviewerLabel,
          notes: `تسوية تعديل فاتورة مشتريات #${invoice.invoiceNumber}`,
        });
      }
      if (newCostByProd[pid] && newCostByProd[pid] > 0) {
        const newUnitCost = newCostByProd[pid];
        prod.lastPurchaseCostPerKg = newUnitCost;
        const preExistingStock = Math.max(0, curr - oldQty);
        const combinedStock = preExistingStock + newQty;
        const recomputedWac =
          preExistingStock > 0 && currentWac > 0 && combinedStock > 0
            ? Math.round(
                ((preExistingStock * currentWac + newQty * newUnitCost) / combinedStock) * 100
              ) / 100
            : Math.round(newUnitCost * 100) / 100;
        prod.costPerKg = recomputedWac;
        if (isU) prod.unitCost = recomputedWac;
      }
    }
  }

  const previousInvoiceNumber = invoice.invoiceNumber;
  if (typeof body.invoiceNumber === 'string' && body.invoiceNumber.trim()) {
    invoice.invoiceNumber = body.invoiceNumber.trim();
  }
  if (typeof body.supplierId === 'string' && body.supplierId.trim()) {
    const matched = (db.suppliers || []).find((s) => s.id === body.supplierId.trim());
    invoice.supplierId = matched ? matched.id : body.supplierId.trim();
    if (matched) {
      invoice.supplierName = matched.name;
    }
  }
  if (typeof body.supplierName === 'string' && body.supplierName.trim()) {
    const cleanSupName = body.supplierName.trim();
    invoice.supplierName = cleanSupName;
    if (!body.supplierId) {
      const matchedByName = (db.suppliers || []).find(
        (s) => s.name.trim().toLowerCase() === cleanSupName.toLowerCase()
      );
      if (matchedByName) invoice.supplierId = matchedByName.id;
    }
  }
  if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
    const nextIso = new Date(body.createdAt).toISOString();
    assertAccountingPeriodOpen(nextIso, db.settings, 'تاريخ فاتورة التوريد الجديد', 403);
    invoice.createdAt = nextIso;
  }
  if (body.dueDate !== undefined) {
    invoice.dueDate =
      typeof body.dueDate === 'string' && body.dueDate.trim() ? body.dueDate.trim() : undefined;
  }
  if (typeof body.notes === 'string') {
    invoice.notes = body.notes.trim() || undefined;
  }
  if (typeof body.adminNotes === 'string') {
    invoice.adminNotes = body.adminNotes.trim() || undefined;
  }

  invoice.items = nextItems;
  invoice.totalAmount =
    Math.round(nextItems.reduce((sum, it) => sum + (Number(it.totalCost) || 0), 0) * 100) / 100;
  syncInvoicePayableFields(invoice);

  if (invoice.status === 'approved') {
    reverseJournalEntriesForReference(
      db,
      ['supply_approve'],
      previousInvoiceNumber,
      `تعديل فاتورة مشتريات #${invoice.invoiceNumber}`,
      reviewerLabel,
      { skipLockCheck: true }
    );
    postSupplyApprovalJournal(db, invoice, reviewerLabel);
  }

  appendAuditLog(db, {
    actorUsername: reviewerLabel,
    actorRole: actor.role || 'super_admin',
    action: 'supply_invoice_edit',
    targetType: 'supply_invoice',
    targetId: invoice.invoiceNumber,
    summary: `تعديل فاتورة المشتريات #${invoice.invoiceNumber} (${invoice.supplierName}): الإجمالي ${oldTotal} ← ${invoice.totalAmount} ج.م (${nextItems.length} بند)`,
    beforeValue: { totalAmount: oldTotal, itemsCount: oldItems.length },
    afterValue: { totalAmount: invoice.totalAmount, itemsCount: nextItems.length },
  });

  return {
    status: 200,
    payload: {
      success: true,
      invoice,
      message: `تم حفظ تعديلات فاتورة المشتريات #${invoice.invoiceNumber} وتحديث المخزون والحسابات بنجاح`,
    },
  };
}

export function runSupplierPaymentInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  invoice: SupplyInvoice,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  assertAccountingPeriodOpen(new Date().toISOString(), db.settings, 'سداد دفعة مورد');
  if (invoice.status !== 'approved') {
    throw new CommandError('لا يمكن سداد دفعة لفاتورة غير معتمدة بعد', 400);
  }

  syncInvoicePayableFields(invoice);
  const rawAmount = Math.round((Number(body.amount) || 0) * 100) / 100;
  if (rawAmount <= 0) {
    throw new CommandError('قيمة الدفعة يجب أن تكون أكبر من صفر', 400);
  }
  if ((invoice.remainingAmount || 0) <= 0) {
    throw new CommandError('هذه الفاتورة مسددة بالكامل بالفعل', 400);
  }

  const reviewerLabel = actor.displayName || actor.username || 'super_admin';
  const payAmount = Math.min(invoice.remainingAmount || rawAmount, rawAmount);
  const accountId: TreasuryAccountId = TREASURY_ACCOUNT_META[body.accountId as TreasuryAccountId]
    ? (body.accountId as TreasuryAccountId)
    : 'main_safe';

  const methodMap: Record<TreasuryAccountId, SupplierPaymentRecord['paymentMethod']> = {
    main_safe: 'cash',
    instapay_bank: 'instapay',
    vodafone_wallet: 'vodafone_cash',
    card_bank: 'bank_transfer',
  };

  const paymentRec: SupplierPaymentRecord = {
    id: `sup-pay-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    supplierId: invoice.supplierId,
    supplierName: invoice.supplierName,
    amount: payAmount,
    paymentMethod: body.paymentMethod || methodMap[accountId] || 'cash',
    accountId,
    reference: typeof body.reference === 'string' ? body.reference.trim() : undefined,
    notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
    recordedBy: reviewerLabel,
    recordedByUsername: actor.username || undefined,
    createdAt: new Date().toISOString(),
  };

  invoice.paidAmount = Math.round(((invoice.paidAmount || 0) + payAmount) * 100) / 100;
  if (!Array.isArray(invoice.payments)) invoice.payments = [];
  invoice.payments.unshift(paymentRec);
  syncInvoicePayableFields(invoice);
  if (!Array.isArray(db.supplierPayments)) db.supplierPayments = [];
  db.supplierPayments.unshift(paymentRec);

  recordTreasuryTransaction(db, {
    accountId,
    direction: 'out',
    category: 'supplier_payment',
    amount: payAmount,
    referenceId: invoice.invoiceNumber,
    title: `سداد دفعة للمورد "${invoice.supplierName}" عن فاتورة #${invoice.invoiceNumber}`,
    notes: paymentRec.notes,
    recordedBy: reviewerLabel,
  });

  postSupplierPaymentJournal(
    db,
    invoice.invoiceNumber,
    invoice.supplierName,
    payAmount,
    accountId,
    reviewerLabel
  );

  appendAuditLog(db, {
    actorUsername: reviewerLabel,
    actorRole: actor.role || 'super_admin',
    action: 'supply_payment',
    targetType: 'supply_invoice',
    targetId: invoice.invoiceNumber,
    summary: `صرف دفعة للمورد "${invoice.supplierName}" بقيمة ${payAmount} ج.م من "${TREASURY_ACCOUNT_META[accountId].label}" (المتبقي بالفاتورة: ${invoice.remainingAmount} ج.م)`,
  });

  return {
    status: 200,
    payload: {
      success: true,
      invoice,
      payment: paymentRec,
      message: `تم تسجيل دفعة بمبلغ ${payAmount} ج.م للمورد بنجاح`,
    },
  };
}

export function runSupplyReturnInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  invoice: SupplyInvoice,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  assertAccountingPeriodOpen(new Date().toISOString(), db.settings, 'مرتجع مشتريات للمورد');
  if (invoice.status !== 'approved') {
    throw new CommandError('لا يمكن عمل مرتجع مشتريات إلا لفاتورة توريد معتمدة', 400);
  }

  const rawReturnItems = Array.isArray(body.items) ? body.items : [];
  if (rawReturnItems.length === 0) {
    throw new CommandError('يرجى تحديد صنف واحد على الأقل لإرجاعه للمورد', 400);
  }

  const reviewerLabel = actor.displayName || actor.username || 'super_admin';
  syncInvoicePayableFields(invoice);
  const returnLines: SupplyReturnRecord['items'] = [];
  let totalReturnAmount = 0;

  for (const reqItem of rawReturnItems) {
    const invItem = invoice.items.find((it) => it.productId === reqItem.productId);
    if (!invItem) continue;
    const returnQty = Number(reqItem.returnQty ?? reqItem.quantity ?? reqItem.quantityKg);
    if (isNaN(returnQty) || returnQty <= 0) continue;

    const existingReturns = invoice.supplyReturns || invoice.returns || [];
    const prevReturnedQty = existingReturns.reduce((sum: number, sr: SupplyReturnRecord) => {
      const m = sr.items.find((x) => x.productId === invItem.productId);
      return sum + (m ? (m.returnQty ?? m.quantity ?? 0) : 0);
    }, 0);

    const effectiveReceivedQty =
      Number(
        invItem.actualScaleQty ??
          (invItem.sellingMode === 'unit'
            ? invItem.unitsCount ?? invItem.quantityUnits ?? invItem.quantityKg
            : invItem.quantityKg)
      ) || 0;
    const maxReturnable = Math.max(0, effectiveReceivedQty - prevReturnedQty);
    if (returnQty > maxReturnable + 0.001) {
      throw new CommandError(
        `الكمية المرتجعة من "${invItem.productName}" (${returnQty}) تتجاوز الكمية الموردة المتاحة للإرجاع (${maxReturnable})`,
        400
      );
    }

    const product = db.products.find((p) => p.id === invItem.productId);
    const currentStock = typeof product?.stockKg === 'number' ? product.stockKg : 0;
    if (product && currentStock < returnQty) {
      throw new CommandError(
        `رصيد المخزن الحالي من "${invItem.productName}" (${currentStock}) لا يكفي لإخراج مرتجع المورد (${returnQty})`,
        400
      );
    }

    if (product) {
      applyStockMovement(db, {
        product,
        warehouseId: 'wh-pos',
        movementType: 'supply_return_out',
        qtyDelta: -Math.abs(returnQty),
        referenceType: 'supply_invoice',
        referenceId: invoice.invoiceNumber,
        actorUsername: actor.username || reviewerLabel,
        notes: `مرتجع مشتريات للمورد "${invoice.supplierName}" على فاتورة #${invoice.invoiceNumber}`,
      });
    }

    const unitCost = invItem.unitCost ?? invItem.costPerKg;
    const lineTotalCost = Math.round(returnQty * unitCost * 100) / 100;
    totalReturnAmount = Math.round((totalReturnAmount + lineTotalCost) * 100) / 100;

    returnLines.push({
      productId: invItem.productId,
      productName: invItem.productName,
      sellingMode: invItem.sellingMode || (product?.sellingMode === 'unit' ? 'unit' : 'weight'),
      unitLabel: invItem.unitLabel,
      quantity: returnQty,
      returnQty,
      unitCost,
      totalCost: lineTotalCost,
    });
  }

  if (returnLines.length === 0 || totalReturnAmount <= 0) {
    throw new CommandError('يرجى تحديد كميات مرتجعة صالحة أكبر من صفر', 400);
  }

  const returnRec: SupplyReturnRecord = {
    id: `sup-ret-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    returnNumber: `SRET-${1001 + ((invoice.supplyReturns || invoice.returns)?.length || 0)}`,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    supplierId: invoice.supplierId,
    supplierName: invoice.supplierName,
    items: returnLines,
    totalReturnAmount,
    reason: typeof body.reason === 'string' ? body.reason.trim() : undefined,
    recordedBy: reviewerLabel,
    recordedByUsername: actor.username || undefined,
    createdAt: new Date().toISOString(),
  };

  if (!Array.isArray(invoice.supplyReturns)) invoice.supplyReturns = [];
  invoice.supplyReturns.unshift(returnRec);
  invoice.returns = invoice.supplyReturns;
  if (!Array.isArray(db.supplyReturns)) db.supplyReturns = [];
  db.supplyReturns.unshift(returnRec);

  invoice.returnedAmount =
    Math.round(((invoice.returnedAmount || 0) + totalReturnAmount) * 100) / 100;

  let cashRefundFromSupplier = 0;
  const netAfterReturn = Math.max(0, invoice.totalAmount - invoice.returnedAmount);
  if ((invoice.paidAmount || 0) > netAfterReturn) {
    cashRefundFromSupplier = Math.round(((invoice.paidAmount || 0) - netAfterReturn) * 100) / 100;
    invoice.paidAmount = netAfterReturn;
    recordTreasuryTransaction(db, {
      accountId: 'main_safe',
      direction: 'in',
      category: 'supplier_payment',
      amount: cashRefundFromSupplier,
      referenceId: returnRec.returnNumber,
      title: `استرداد نقدي من المورد "${invoice.supplierName}" مقابل مرتجع مشتريات #${returnRec.returnNumber}`,
      recordedBy: reviewerLabel,
    });
  }

  syncInvoicePayableFields(invoice);

  postSupplyReturnJournal(
    db,
    invoice.invoiceNumber,
    invoice.supplierName,
    totalReturnAmount,
    cashRefundFromSupplier,
    'main_safe',
    reviewerLabel
  );

  appendAuditLog(db, {
    actorUsername: reviewerLabel,
    actorRole: actor.role || 'super_admin',
    action: 'supply_return',
    targetType: 'supply_invoice',
    targetId: invoice.invoiceNumber,
    summary: `مرتجع مشتريات للمورد "${invoice.supplierName}" بقيمة ${totalReturnAmount} ج.م على فاتورة #${invoice.invoiceNumber} وخصم الكميات من المخزون`,
  });

  return {
    status: 200,
    payload: {
      success: true,
      invoice,
      supplyReturn: returnRec,
      message: `تم تسجيل مرتجع المورد بقيمة ${totalReturnAmount} ج.م وخصمه من المخزون وكشف حساب المورد`,
    },
  };
}
