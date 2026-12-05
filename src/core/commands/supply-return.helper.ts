/**
 * Partial & Full Purchase Return Helper (`src/core/commands/supply-return.helper.ts`)
 *
 * Atomically executes a supplier purchase return (partial or full) inside `executeSupply`:
 *  1. Validates invoice approval status, open accounting period, and cumulative returnable qty per item.
 *  2. Deducts exact returned quantity & monetary value from inventory (`applyStockMovement('supply_return_out')`),
 *     re-aligning product WAC and depleting the exact supply invoice FEFO lot first so sub-ledger inventory
 *     valuation matches GL Inventory (1140) to the exact piaster.
 *  3. Reduces supplier payable (`remainingAmount`), and if prior payments exceed net invoice value,
 *     records an inbound treasury refund to the chosen account (`refundAccountId` or `main_safe`).
 *  4. Posts balanced Double-Entry GL (`postSupplyReturnJournal`) + immutable audit log.
 */

import type {
  DatabaseSchema,
  SupplyInvoice,
  SupplyInvoiceItem,
  SupplyReturnRecord,
  TreasuryAccountId,
} from '@/types/store';
import { applyStockMovement, nextDocumentSequence } from '@/lib/inventory-ledger';
import { recordTreasuryTransaction, TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { postSupplyReturnJournal } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import { CommandActor, CommandError, assertAccountingPeriodOpen } from './pipeline';
import { computeSupplyInvoiceTotals } from '@/core/domain/supply-pricing';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round3(n: number): number {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

export function getEffectiveReceivedQty(item: SupplyInvoiceItem): number {
  const isUnit = item.sellingMode === 'unit';
  const raw =
    item.actualScaleQty ??
    (isUnit ? item.unitsCount ?? item.quantityUnits ?? item.quantityKg : item.quantityKg);
  const num = Number(raw) || 0;
  return isUnit ? Math.max(0, Math.round(num)) : Math.max(0, round3(num));
}

export function syncSupplyPayableFields(inv: SupplyInvoice): void {
  const total = Math.max(0, round2(inv.totalAmount));
  const paid = Math.max(0, round2(inv.paidAmount || 0));
  const returned = Math.max(0, round2(inv.returnedAmount || 0));
  const netPayable = Math.max(0, round2(total - returned));
  const remaining = Math.max(0, round2(netPayable - paid));
  inv.paidAmount = paid;
  inv.returnedAmount = returned;
  inv.remainingAmount = remaining;
  inv.paymentStatus = remaining <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
}

export function runSupplyReturnInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  invoice: SupplyInvoice,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const nowIso = new Date().toISOString();
  assertAccountingPeriodOpen(nowIso, db.settings, 'مرتجع مشتريات للمورد');
  if (invoice.status !== 'approved') {
    throw new CommandError('لا يمكن عمل مرتجع مشتريات إلا لفاتورة توريد معتمدة', 400);
  }

  const rawReturnItems = Array.isArray(body.items) ? body.items : [];
  if (rawReturnItems.length === 0) {
    throw new CommandError('يرجى تحديد صنف واحد على الأقل لإرجاعه للمورد', 400);
  }

  const reviewerLabel = actor.displayName || actor.username || 'super_admin';
  syncSupplyPayableFields(invoice);

  const returnSubtotal =
    typeof invoice.subtotalAmount === 'number'
      ? invoice.subtotalAmount
      : (invoice.items || []).reduce((sum, it) => sum + (Number(it.totalCost) || 0), 0);
  const returnPricing = computeSupplyInvoiceTotals({
    subtotalAmount: returnSubtotal,
    discountType: invoice.discountType,
    discountValue: invoice.discountValue ?? invoice.discountAmount,
    taxRatePercent: invoice.taxRatePercent,
  });

  // Aggregate total invoiced qty & weighted unit cost per productId (handles invoices with duplicate product lines safely)
  const invoicedByProd = new Map<
    string,
    {
      sample: SupplyInvoiceItem;
      totalQty: number;
      totalCostSum: number;
      isUnit: boolean;
    }
  >();
  for (const invItem of invoice.items || []) {
    const qty = getEffectiveReceivedQty(invItem);
    const rawUnitCost = Math.max(0, Number(invItem.unitCost ?? invItem.costPerKg) || 0);
    const unitCost = invItem.isGift ? 0 : round2(rawUnitCost * returnPricing.landedCostFactor);
    const prev = invoicedByProd.get(invItem.productId);
    if (prev) {
      prev.totalQty = round3(prev.totalQty + qty);
      prev.totalCostSum = round2(prev.totalCostSum + qty * unitCost);
    } else {
      invoicedByProd.set(invItem.productId, {
        sample: invItem,
        totalQty: qty,
        totalCostSum: round2(qty * unitCost),
        isUnit: invItem.sellingMode === 'unit',
      });
    }
  }

  // Merge duplicate requested productIds in the same return payload cleanly
  const requestedByProd = new Map<string, number>();
  for (const reqItem of rawReturnItems) {
    const pid = String(reqItem?.productId || '').trim();
    if (!pid) continue;
    const rawQty = Number(reqItem.returnQty ?? reqItem.quantity ?? reqItem.quantityKg);
    if (!Number.isFinite(rawQty) || rawQty <= 0) continue;
    requestedByProd.set(pid, round3((requestedByProd.get(pid) || 0) + rawQty));
  }

  const existingReturns = invoice.supplyReturns || invoice.returns || [];
  const returnLines: SupplyReturnRecord['items'] = [];
  let totalReturnAmount = 0;

  for (const [productId, rawReqQty] of requestedByProd.entries()) {
    const entry = invoicedByProd.get(productId);
    if (!entry) continue;
    const invItem = entry.sample;
    const product = db.products.find((p) => p.id === productId);
    const isUnit = entry.isUnit || product?.sellingMode === 'unit';
    const returnQty = isUnit ? Math.round(rawReqQty) : round3(rawReqQty);
    if (returnQty <= 0) continue;

    const prevReturnedQty = round3(
      existingReturns.reduce((sum: number, sr: SupplyReturnRecord) => {
        const lineSum = (sr.items || [])
          .filter((x) => x.productId === productId)
          .reduce((s, x) => s + (Number(x.returnQty ?? x.quantity) || 0), 0);
        return sum + lineSum;
      }, 0)
    );

    const maxReturnable = Math.max(0, round3(entry.totalQty - prevReturnedQty));
    if (returnQty > maxReturnable + 0.001) {
      throw new CommandError(
        `الكمية المرتجعة من "${invItem.productName}" (${returnQty}) تتجاوز الكمية المتاحة للإرجاع من الفاتورة (${maxReturnable})`,
        400
      );
    }

    const currentStock = typeof product?.stockKg === 'number' ? round3(product.stockKg) : 0;
    if (product && currentStock + 0.001 < returnQty) {
      throw new CommandError(
        `رصيد المخزن الحالي من "${invItem.productName}" (${currentStock}) لا يكفي لإخراج مرتجع المورد (${returnQty})`,
        400
      );
    }

    const unitCost =
      entry.totalQty > 0
        ? round2(entry.totalCostSum / entry.totalQty)
        : round2(invItem.unitCost ?? invItem.costPerKg ?? 0);
    const lineTotalCost = round2(returnQty * unitCost);
    totalReturnAmount = round2(totalReturnAmount + lineTotalCost);

    if (product) {
      applyStockMovement(db, {
        product,
        warehouseId: 'wh-pos',
        movementType: 'supply_return_out',
        qtyDelta: -Math.abs(returnQty),
        outboundUnitCost: unitCost > 0 ? unitCost : undefined,
        preferredBatchSourceRef: invoice.invoiceNumber,
        referenceType: 'supply_invoice',
        referenceId: invoice.invoiceNumber,
        actorUsername: actor.username || reviewerLabel,
        notes: `مرتجع مشتريات للمورد "${invoice.supplierName}" على فاتورة #${invoice.invoiceNumber}${
          lineTotalCost > 0 ? ` (خصم ${lineTotalCost} ج.م من قيمة المخزون)` : ' [مرتجع هدية مجانية]'
        }`,
        createdAt: nowIso,
      });
    }

    returnLines.push({
      productId: invItem.productId,
      productName: invItem.productName,
      sellingMode: isUnit ? 'unit' : 'weight',
      unitLabel: isUnit ? invItem.unitLabel || product?.unitLabel || 'قطعة' : 'كجم',
      quantity: returnQty,
      returnQty,
      unitCost,
      totalCost: lineTotalCost,
    });
  }

  if (returnLines.length === 0) {
    throw new CommandError('يرجى تحديد كميات مرتجعة صالحة أكبر من صفر', 400);
  }

  const rawAccount = (body.refundAccountId || body.accountId) as TreasuryAccountId | undefined;
  const refundAccountId: TreasuryAccountId =
    rawAccount && TREASURY_ACCOUNT_META[rawAccount] ? rawAccount : 'main_safe';

  invoice.returnedAmount = round2((invoice.returnedAmount || 0) + totalReturnAmount);

  let cashRefundFromSupplier = 0;
  const netAfterReturn = Math.max(0, round2(invoice.totalAmount - invoice.returnedAmount));
  if ((invoice.paidAmount || 0) > netAfterReturn) {
    cashRefundFromSupplier = round2((invoice.paidAmount || 0) - netAfterReturn);
    invoice.paidAmount = netAfterReturn;
  }

  const returnNumber = nextDocumentSequence(db, 'supply_return', 'SRET');
  const returnRec: SupplyReturnRecord = {
    id: `sup-ret-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    returnNumber,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    supplierId: invoice.supplierId,
    supplierName: invoice.supplierName,
    items: returnLines,
    totalReturnAmount,
    ...(cashRefundFromSupplier > 0 ? { cashRefundAmount: cashRefundFromSupplier, refundAccountId } : {}),
    reason: typeof body.reason === 'string' ? body.reason.trim() || undefined : undefined,
    recordedBy: reviewerLabel,
    recordedByUsername: actor.username || undefined,
    createdAt: nowIso,
  };

  if (!Array.isArray(invoice.supplyReturns)) invoice.supplyReturns = [];
  invoice.supplyReturns.unshift(returnRec);
  invoice.returns = invoice.supplyReturns;
  if (!Array.isArray(db.supplyReturns)) db.supplyReturns = [];
  db.supplyReturns.unshift(returnRec);

  if (cashRefundFromSupplier > 0) {
    recordTreasuryTransaction(db, {
      accountId: refundAccountId,
      direction: 'in',
      category: 'supplier_payment',
      amount: cashRefundFromSupplier,
      referenceId: returnRec.returnNumber,
      title: `استرداد من المورد "${invoice.supplierName}" مقابل مرتجع مشتريات #${returnRec.returnNumber}`,
      notes: returnRec.reason,
      recordedBy: reviewerLabel,
    });
  }

  syncSupplyPayableFields(invoice);

  postSupplyReturnJournal(
    db,
    invoice.invoiceNumber,
    invoice.supplierName,
    totalReturnAmount,
    cashRefundFromSupplier,
    refundAccountId,
    reviewerLabel
  );

  const payableReduced = round2(Math.max(0, totalReturnAmount - cashRefundFromSupplier));
  const refundSummary =
    cashRefundFromSupplier > 0
      ? ` واسترداد ${cashRefundFromSupplier} ج.م إلى ${TREASURY_ACCOUNT_META[refundAccountId].label}`
      : '';

  appendAuditLog(db, {
    actorUsername: reviewerLabel,
    actorDisplayName: actor.displayName,
    actorRole: actor.role || 'super_admin',
    action: 'supply_return',
    targetType: 'supply_invoice',
    targetId: invoice.invoiceNumber,
    summary: `مرتجع مشتريات جزئي #${returnNumber} للمورد "${invoice.supplierName}" على فاتورة #${invoice.invoiceNumber} — خصم ${totalReturnAmount} ج.م من قيمة المخزون${payableReduced > 0 ? ` وتخفيض الذمم بـ ${payableReduced} ج.م` : ''}${refundSummary}`,
    ipAddress: actor.clientIp,
  });

  return {
    status: 200,
    payload: {
      success: true,
      invoice,
      supplyReturn: returnRec,
      inventoryValueDeducted: totalReturnAmount,
      payableReduced,
      cashRefundFromSupplier,
      message: `تم تسجيل مرتجع المشتريات #${returnNumber} وإنقاص ${totalReturnAmount} ج.م من قيمة المخزون${payableReduced > 0 ? ` وخصم ${payableReduced} ج.م من حساب المورد` : ''}${refundSummary}`,
    },
  };
}
