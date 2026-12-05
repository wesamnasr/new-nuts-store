/**
 * Pure Live Offline State Projection for Admin, Accounting, Procurement & Treasury
 * (`src/lib/admin-offline-projection.ts`)
 *
 * Ensures EVERY expense, supply invoice, treasury voucher/transfer/reversal, credit update,
 * order status change, and store edit queued offline appears IMMEDIATELY across all screens
 * (Expenses Ledger, Accounting Reports, Supply Invoices, Treasury, Overview) with an
 * `offlinePendingSync: true` indicator, and disappears seamlessly once online sync completes.
 *
 * Zero mutation of input arrays/objects; 100% deterministic and unit-testable.
 */

import type {
  DatabaseSchema,
  Order,
  OrderStatus,
  PosExpense,
  Product,
  SupplyInvoice,
  SupplyInvoiceItem,
  TreasuryAccountId,
  TreasuryTransaction,
  VipMember,
} from '@/types/store';
import type { AdminOfflineMutation } from './admin-offline-outbox';
import { applyOptimisticStorePayloadPatch } from './admin-offline-outbox';
import type { PosOfflineOpRecord } from './pos-offline-ops';
import { TREASURY_ACCOUNT_META, type TreasuryAccountBalance } from './treasury';
import { computeSupplyInvoiceTotals } from '@/core/domain/supply-pricing';
import { getSafeImageUrl } from '@/lib/defaults';
import { generateWeightsFromKiloPrice } from '@/lib/pricing';

export const OFFLINE_EXPENSE_ID_PREFIX = 'off-exp-';
export const OFFLINE_SUPPLY_ID_PREFIX = 'off-sup-';
export const OFFLINE_TREASURY_ID_PREFIX = 'off-tx-';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round3(n: number): number {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

function isSupplyEndpoint(endpoint: string): boolean {
  return endpoint === '/api/supply-invoices' || endpoint.startsWith('/api/supply-invoices?');
}

function extractSupplyInvoiceIdFromMutation(m: AdminOfflineMutation): string {
  const fromBody = m.body?.invoiceId || m.body?.id;
  if (typeof fromBody === 'string' && fromBody.trim()) return fromBody.trim();
  const qIdx = m.endpoint.indexOf('?');
  if (qIdx >= 0) {
    try {
      const sp = new URLSearchParams(m.endpoint.slice(qIdx + 1));
      return (sp.get('invoiceId') || sp.get('id') || '').trim();
    } catch {}
  }
  return '';
}

function buildProjectedSupplyItems(rawItems: unknown[]): SupplyInvoiceItem[] {
  return rawItems.map((raw, idx) => {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const spec =
      item.newProductSpec && typeof item.newProductSpec === 'object'
        ? (item.newProductSpec as SupplyInvoiceItem['newProductSpec'])
        : undefined;
    const isUnit = item.sellingMode === 'unit' || spec?.sellingMode === 'unit';
    const qty = Number(isUnit ? item.unitsCount ?? item.quantityKg : item.quantityKg ?? item.unitsCount) || 0;
    const cleanQty = isUnit ? Math.round(qty) : round3(qty);
    const rawScale =
      item.actualScaleQty !== undefined && item.actualScaleQty !== null && item.actualScaleQty !== ''
        ? Number(item.actualScaleQty)
        : NaN;
    const cleanScaleQty =
      Number.isFinite(rawScale) && rawScale >= 0 ? (isUnit ? Math.round(rawScale) : round3(rawScale)) : undefined;
    const isGift = Boolean(item.isGift);
    const unitCost = isGift
      ? 0
      : round2(Number(isUnit ? item.unitCost ?? item.costPerKg : item.costPerKg ?? item.unitCost) || 0);
    const billingQty = cleanScaleQty !== undefined ? cleanScaleQty : cleanQty;
    return {
      productId: String(item.productId || `new-sup-${idx}`),
      productName: String(spec?.name || item.productName || 'صنف توريد'),
      sellingMode: isUnit ? 'unit' : 'weight',
      unitLabel: String(item.unitLabel || (isUnit ? spec?.unitLabel || 'قطعة' : 'كجم')),
      unitsCount: isUnit ? cleanQty : undefined,
      quantityKg: cleanQty,
      actualScaleQty: cleanScaleQty,
      weightVarianceKg: cleanScaleQty !== undefined ? round3(cleanScaleQty - cleanQty) : undefined,
      costPerKg: unitCost,
      unitCost: isUnit ? unitCost : undefined,
      totalCost: isGift ? 0 : round2(billingQty * unitCost),
      ...(isGift ? { isGift: true } : {}),
      isNewProduct: Boolean(item.isNewProduct || spec),
      newProductSpec: spec,
    };
  });
}

function projectSupplyInboundToProducts(
  items: SupplyInvoiceItem[],
  productMap: Map<string, Product>,
  landedCostFactor = 1
): void {
  for (const item of items) {
    const delta = item.actualScaleQty !== undefined ? item.actualScaleQty : item.quantityKg;
    if (!(delta > 0)) continue;
    const prod = productMap.get(item.productId);
    const isGift = Boolean(item.isGift);
    const netUnitCost = isGift ? 0 : round2((item.unitCost ?? item.costPerKg ?? 0) * landedCostFactor);

    if (!prod) {
      if (item.isNewProduct && item.newProductSpec?.name?.trim()) {
        const spec = item.newProductSpec;
        const isUnit = spec.sellingMode === 'unit' || item.sellingMode === 'unit';
        const salePrice = Math.max(0.01, round2(spec.salePrice || 1));
        const unitLabel = isUnit ? spec.unitLabel || item.unitLabel || 'قطعة' : 'كجم';
        const stockQty = isUnit ? Math.round(delta) : round3(delta);
        productMap.set(item.productId, {
          id: item.productId,
          slug: `offline-${item.productId}`,
          name: spec.name.trim(),
          subtitle: isUnit ? `يباع بـ ${unitLabel}` : 'يباع بالوزن الطازج',
          categoryId: spec.categoryId || 'nuts',
          description: spec.name.trim(),
          image: getSafeImageUrl(''),
          origin: spec.origin || 'الفرع الرئيسي',
          nutritionalHighlight: 'جودة مضمونة',
          caloriesPer100g: 0,
          proteinPer100g: '0g',
          roastOptions: isUnit ? [] : ['محمص مملح'],
          sellingMode: isUnit ? 'unit' : 'weight',
          unitLabel: isUnit ? unitLabel : undefined,
          unitPrice: isUnit ? salePrice : undefined,
          unitCost: isUnit ? netUnitCost : undefined,
          pricePerKg: salePrice,
          costPerKg: netUnitCost,
          weights: isUnit
            ? [{ id: 'unit-1', label: unitLabel, weightGrams: 1000, grams: 1000, price: salePrice }]
            : generateWeightsFromKiloPrice(salePrice),
          stockKg: stockQty,
          inStock: stockQty > 0,
          showInPos: spec.showInPos !== false,
          showOnline: spec.showOnline !== false,
          barcode: spec.barcode || undefined,
          featured: false,
          rating: 5,
          reviewsCount: 0,
        });
      }
      continue;
    }

    const isUnit = prod.sellingMode === 'unit' || item.sellingMode === 'unit';
    const nextStock = isUnit ? Math.round((prod.stockKg || 0) + delta) : round3((prod.stockKg || 0) + delta);
    productMap.set(prod.id, {
      ...prod,
      stockKg: nextStock,
      inStock: nextStock > 0,
      ...(!isGift && netUnitCost > 0
        ? isUnit
          ? { unitCost: netUnitCost, costPerKg: netUnitCost }
          : { costPerKg: netUnitCost }
        : {}),
    });
  }
}

/**
 * Merges pending offline expenses from both Admin outbox (`/api/pos`) and POS ops outbox
 * (`add_expense`), projecting edits & deletions in FIFO order.
 */
export function mergeExpensesWithOfflineOutbox(
  baseExpenses: PosExpense[],
  adminOutbox: AdminOfflineMutation[],
  posOfflineOps: PosOfflineOpRecord[] = []
): PosExpense[] {
  const map = new Map<string, PosExpense>();
  const seenKeys = new Set<string>();

  for (const exp of baseExpenses || []) {
    if (!exp?.id) continue;
    map.set(exp.id, { ...exp });
    seenKeys.add(exp.id);
  }

  for (const op of posOfflineOps || []) {
    if (op.opType !== 'add_expense') continue;
    const p = op.payload || {};
    const expId = String(p.expenseId || op.id);
    if (map.has(expId) || (op.clientIdempotencyKey && seenKeys.has(op.clientIdempotencyKey))) continue;
    if (op.clientIdempotencyKey) seenKeys.add(op.clientIdempotencyKey);
    map.set(expId, {
      id: expId,
      shiftId: op.clientShiftId || undefined,
      registerId: op.registerId || 'reg-1',
      title: String(p.title || 'مصروف أوفلاين'),
      amount: Math.max(0, round2(p.amount ?? 0)),
      category: String(p.category || 'other'),
      createdBy: op.actorDisplayName || op.actorUsername || 'كاشير الفرع',
      notes: typeof p.notes === 'string' && p.notes.trim() ? p.notes.trim() : '[أوفلاين — بانتظار المزامنة]',
      createdAt: op.createdAt,
      offlinePendingSync: true,
    });
  }

  for (const m of adminOutbox || []) {
    if (m.endpoint !== '/api/pos' || m.method !== 'POST') continue;
    const b = m.body || {};
    const action = String(b.action || '');
    if (action === 'add_expense' || action === 'expense') {
      const id = `${OFFLINE_EXPENSE_ID_PREFIX}${m.clientIdempotencyKey}`;
      if (map.has(id)) continue;
      map.set(id, {
        id,
        shiftId: typeof b.shiftId === 'string' ? b.shiftId : undefined,
        registerId: typeof b.registerId === 'string' ? b.registerId : 'reg-1',
        title: String(b.title || b.description || 'مصروف أوفلاين'),
        amount: Math.max(0, round2(Number(b.amount) || 0)),
        category: String(b.category || 'other'),
        createdBy: 'محفوظ أوفلاين',
        notes: typeof b.notes === 'string' && b.notes.trim() ? b.notes.trim() : undefined,
        createdAt: m.createdAt,
        offlinePendingSync: true,
      });
    } else if (action === 'edit_expense') {
      const targetId = String(b.expenseId || b.id || '');
      const existing = map.get(targetId);
      if (!existing) continue;
      map.set(targetId, {
        ...existing,
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : existing.title,
        amount: b.amount !== undefined ? Math.max(0, round2(Number(b.amount) || 0)) : existing.amount,
        category: typeof b.category === 'string' && b.category.trim() ? b.category.trim() : existing.category,
        notes: typeof b.notes === 'string' ? b.notes.trim() || undefined : existing.notes,
        offlinePendingSync: true,
      });
    } else if (action === 'delete_expense') {
      const targetId = String(b.expenseId || b.id || '');
      if (targetId) map.delete(targetId);
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Merges pending `/api/supply-invoices` mutations (POST, PATCH review/edit/payment/return, DELETE)
 * onto the supply invoice list and optionally projects stock updates onto `products`.
 */
export function mergeSupplyInvoicesWithOfflineOutbox(
  baseInvoices: SupplyInvoice[],
  adminOutbox: AdminOfflineMutation[],
  baseProducts?: Product[]
): { supplyInvoices: SupplyInvoice[]; products: Product[] } {
  const invMap = new Map<string, SupplyInvoice>();
  for (const inv of baseInvoices || []) {
    if (!inv?.id) continue;
    invMap.set(inv.id, { ...inv, items: Array.isArray(inv.items) ? [...inv.items] : [] });
  }

  const productMap = new Map<string, Product>();
  for (const p of baseProducts || []) {
    if (p?.id) productMap.set(p.id, { ...p });
  }

  for (const m of adminOutbox || []) {
    if (!isSupplyEndpoint(m.endpoint)) continue;
    const b = m.body || {};

    if (m.method === 'POST') {
      const id = `${OFFLINE_SUPPLY_ID_PREFIX}${m.clientIdempotencyKey}`;
      if (invMap.has(id)) continue;
      const items = buildProjectedSupplyItems(Array.isArray(b.items) ? b.items : []);
      const subtotalAmount = round2(items.reduce((s, it) => s + (it.isGift ? 0 : Number(it.totalCost) || 0), 0));
      const pricing = computeSupplyInvoiceTotals({
        subtotalAmount,
        discountType: b.discountType === 'percent' ? 'percent' : 'amount',
        discountValue: Number(b.discountValue ?? b.discountAmount ?? 0),
        taxRatePercent: Number(b.taxRatePercent ?? 0),
      });
      const totalAmount = pricing.totalAmount;
      const approved = b.autoApprove === true;
      const suffix = m.clientIdempotencyKey.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || '0001';
      invMap.set(id, {
        id,
        invoiceNumber: `SUP-OFF-${suffix}`,
        supplierId: String(b.supplierId || 'offline-supplier'),
        supplierName: String(b.supplierName || 'مورد محلي'),
        items,
        subtotalAmount,
        discountType: pricing.discountType,
        discountValue: pricing.discountValue,
        discountAmount: pricing.discountAmount,
        taxRatePercent: pricing.taxRatePercent,
        taxAmount: pricing.taxAmount,
        totalAmount,
        paidAmount: 0,
        returnedAmount: 0,
        remainingAmount: totalAmount,
        paymentStatus: 'unpaid',
        status: approved ? 'approved' : 'pending',
        createdAt: m.createdAt,
        createdByDisplayName: 'محفوظ أوفلاين',
        notes: typeof b.notes === 'string' && b.notes.trim() ? b.notes.trim() : undefined,
        ...(approved ? { reviewedAt: m.createdAt, reviewedBy: 'اعتماد فوري (أوفلاين)' } : {}),
        offlinePendingSync: true,
      });
      if (approved && productMap.size > 0) {
        projectSupplyInboundToProducts(items, productMap, pricing.landedCostFactor);
      }
    } else if (m.method === 'PATCH') {
      const targetId = extractSupplyInvoiceIdFromMutation(m);
      const existing = invMap.get(targetId);
      if (!existing) continue;
      const action = typeof b.action === 'string' ? b.action : '';

      if (action === 'edit_invoice') {
        const nextItems = Array.isArray(b.items)
          ? buildProjectedSupplyItems(b.items)
          : existing.items;
        const totalAmount = round2(nextItems.reduce((s, it) => s + (Number(it.totalCost) || 0), 0));
        const paid = Number(existing.paidAmount) || 0;
        const ret = Number(existing.returnedAmount) || 0;
        const rem = Math.max(0, round2(totalAmount - paid - ret));
        invMap.set(targetId, {
          ...existing,
          invoiceNumber:
            typeof b.invoiceNumber === 'string' && b.invoiceNumber.trim()
              ? b.invoiceNumber.trim()
              : existing.invoiceNumber,
          supplierId: typeof b.supplierId === 'string' && b.supplierId ? b.supplierId : existing.supplierId,
          supplierName:
            typeof b.supplierName === 'string' && b.supplierName.trim()
              ? b.supplierName.trim()
              : existing.supplierName,
          dueDate: typeof b.dueDate === 'string' ? b.dueDate || undefined : existing.dueDate,
          notes: typeof b.notes === 'string' ? b.notes : existing.notes,
          items: nextItems,
          totalAmount,
          remainingAmount: rem,
          paymentStatus: rem <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
          offlinePendingSync: true,
        });
      } else if (action === 'record_payment') {
        const payAmt = Math.max(0, round2(Number(b.amount) || 0));
        const paid = round2((existing.paidAmount || 0) + payAmt);
        const ret = Number(existing.returnedAmount) || 0;
        const rem = Math.max(0, round2(existing.totalAmount - paid - ret));
        invMap.set(targetId, {
          ...existing,
          paidAmount: paid,
          remainingAmount: rem,
          paymentStatus: rem <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
          offlinePendingSync: true,
        });
      } else if (action === 'create_supply_return') {
        const rawRetItems = Array.isArray(b.items) ? b.items : [];
        const rawSub = round2(existing.items.reduce((s, it) => s + (it.isGift ? 0 : Number(it.totalCost) || 0), 0));
        const factor = computeSupplyInvoiceTotals({
          subtotalAmount: existing.subtotalAmount ?? rawSub,
          discountType: existing.discountType,
          discountValue: existing.discountValue ?? existing.discountAmount,
          taxRatePercent: existing.taxRatePercent,
        }).landedCostFactor;
        let retTotal = 0;
        for (const ri of rawRetItems as Array<Record<string, unknown>>) {
          const qty = Number(ri.returnQty ?? ri.qty ?? ri.quantityKg ?? 0) || 0;
          if (!(qty > 0)) continue;
          const orig = existing.items.find((it) => it.productId === ri.productId);
          const cost = orig?.isGift
            ? 0
            : round2((Number(ri.unitCost ?? orig?.unitCost ?? orig?.costPerKg ?? 0) || 0) * factor);
          retTotal = round2(retTotal + qty * cost);
          const prod = typeof ri.productId === 'string' ? productMap.get(ri.productId) : undefined;
          if (prod) {
            const isU = prod.sellingMode === 'unit' || orig?.sellingMode === 'unit';
            const nextStock = isU ? Math.max(0, Math.round((prod.stockKg || 0) - qty)) : Math.max(0, round3((prod.stockKg || 0) - qty));
            productMap.set(prod.id, { ...prod, stockKg: nextStock, inStock: nextStock > 0 });
          }
        }
        const paid = Number(existing.paidAmount) || 0;
        const ret = round2((existing.returnedAmount || 0) + retTotal);
        const rem = Math.max(0, round2(existing.totalAmount - paid - ret));
        invMap.set(targetId, {
          ...existing,
          returnedAmount: ret,
          remainingAmount: rem,
          paymentStatus: rem <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
          offlinePendingSync: true,
        });
      } else if (b.status === 'approved' || b.status === 'rejected') {
        const wasApproved = existing.status === 'approved';
        invMap.set(targetId, {
          ...existing,
          status: b.status,
          adminNotes: typeof b.adminNotes === 'string' ? b.adminNotes : existing.adminNotes,
          reviewedAt: m.createdAt,
          offlinePendingSync: true,
        });
        if (b.status === 'approved' && !wasApproved && productMap.size > 0) {
          projectSupplyInboundToProducts(existing.items, productMap);
        }
      }
    } else if (m.method === 'DELETE') {
      const targetId = extractSupplyInvoiceIdFromMutation(m);
      if (targetId) invMap.delete(targetId);
    }
  }

  return {
    supplyInvoices: Array.from(invMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
    products: baseProducts ? Array.from(productMap.values()) : [],
  };
}

/**
 * Merges pending offline treasury vouchers, transfers, edits, reversals, credit collections,
 * safe-funded expenses, and supplier payments onto `treasuryTransactions`.
 */
export function mergeTreasuryTransactionsWithOfflineOutbox(
  baseTransactions: TreasuryTransaction[],
  adminOutbox: AdminOfflineMutation[]
): TreasuryTransaction[] {
  const txList: TreasuryTransaction[] = (baseTransactions || []).map((t) => ({ ...t }));

  for (const m of adminOutbox || []) {
    const b = m.body || {};
    const suffix = m.clientIdempotencyKey.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || '0001';

    if (m.endpoint === '/api/pos' && m.method === 'POST' && b.action === 'add_expense' && !b.shiftId) {
      const id = `${OFFLINE_TREASURY_ID_PREFIX}exp-${m.clientIdempotencyKey}`;
      if (!txList.some((t) => t.id === id)) {
        txList.unshift({
          id,
          txNumber: `TRX-OFF-${suffix}`,
          accountId: 'main_safe',
          direction: 'out',
          category: 'pos_expense_safe',
          amount: Math.max(0, round2(Number(b.amount) || 0)),
          title: `مصروف تشغيلي من الخزينة: ${String(b.title || 'مصروف أوفلاين')}`,
          notes: typeof b.notes === 'string' ? b.notes : undefined,
          recordedBy: 'محفوظ أوفلاين',
          createdAt: m.createdAt,
          offlinePendingSync: true,
        });
      }
    } else if (m.endpoint === '/api/admin/treasury' && m.method === 'POST') {
      const action = String(b.action || '');
      if (action === 'set_accounting_lock_date') continue;
      if (action === 'transfer') {
        const amt = Math.max(0, round2(Number(b.amount) || 0));
        const fromId = (b.fromAccountId as TreasuryAccountId) || 'main_safe';
        const toId = (b.toAccountId as TreasuryAccountId) || 'instapay_bank';
        const outId = `${OFFLINE_TREASURY_ID_PREFIX}out-${m.clientIdempotencyKey}`;
        const inId = `${OFFLINE_TREASURY_ID_PREFIX}in-${m.clientIdempotencyKey}`;
        if (!txList.some((t) => t.id === outId)) {
          txList.unshift({
            id: inId,
            txNumber: `TRX-OFF-${suffix}B`,
            accountId: toId,
            direction: 'in',
            category: 'transfer',
            amount: amt,
            title: `تحويل وارد (${TREASURY_ACCOUNT_META[fromId]?.label || fromId})`,
            notes: typeof b.notes === 'string' ? b.notes : undefined,
            recordedBy: 'محفوظ أوفلاين',
            createdAt: m.createdAt,
            offlinePendingSync: true,
          });
          txList.unshift({
            id: outId,
            txNumber: `TRX-OFF-${suffix}A`,
            accountId: fromId,
            direction: 'out',
            category: 'transfer',
            amount: amt,
            title: `تحويل صادر (${TREASURY_ACCOUNT_META[toId]?.label || toId})`,
            notes: typeof b.notes === 'string' ? b.notes : undefined,
            recordedBy: 'محفوظ أوفلاين',
            createdAt: m.createdAt,
            offlinePendingSync: true,
          });
        }
      } else if (action === 'reverse_transaction') {
        const targetId = String(b.txId || b.id || '');
        const origIdx = txList.findIndex((t) => t.id === targetId || t.txNumber === targetId);
        if (origIdx >= 0 && !txList[origIdx].reversed) {
          const orig = txList[origIdx];
          const revId = `${OFFLINE_TREASURY_ID_PREFIX}rev-${m.clientIdempotencyKey}`;
          txList[origIdx] = { ...orig, reversed: true, reversedAt: m.createdAt, reversalTxId: revId };
          txList.unshift({
            id: revId,
            txNumber: `TRX-OFF-REV-${suffix}`,
            accountId: orig.accountId,
            direction: orig.direction === 'in' ? 'out' : 'in',
            category: orig.category,
            amount: orig.amount,
            referenceId: orig.txNumber,
            reversalOfTxId: orig.id,
            title: `قيد عكسي لتصحيح #${orig.txNumber}: ${orig.title}`,
            notes: typeof b.reason === 'string' ? `سبب العكس: ${b.reason}` : undefined,
            recordedBy: 'محفوظ أوفلاين',
            createdAt: m.createdAt,
            offlinePendingSync: true,
          });
        }
      } else if (!action) {
        const id = `${OFFLINE_TREASURY_ID_PREFIX}${m.clientIdempotencyKey}`;
        if (!txList.some((t) => t.id === id)) {
          txList.unshift({
            id,
            txNumber: `TRX-OFF-${suffix}`,
            accountId: (b.accountId as TreasuryAccountId) || 'main_safe',
            direction: b.direction === 'out' ? 'out' : 'in',
            category: (b.category as TreasuryTransaction['category']) || 'owner_deposit',
            amount: Math.max(0, round2(Number(b.amount) || 0)),
            title: String(b.title || 'سند مالي أوفلاين'),
            notes: typeof b.notes === 'string' ? b.notes : undefined,
            recordedBy: 'محفوظ أوفلاين',
            createdAt: m.createdAt,
            offlinePendingSync: true,
          });
        }
      }
    } else if (m.endpoint === '/api/admin/treasury' && m.method === 'PATCH') {
      const idx = txList.findIndex((t) => t.id === String(b.id || ''));
      if (idx >= 0) {
        txList[idx] = {
          ...txList[idx],
          title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : txList[idx].title,
          amount: b.amount !== undefined ? Math.max(0, round2(Number(b.amount) || 0)) : txList[idx].amount,
          accountId: (b.accountId as TreasuryAccountId) || txList[idx].accountId,
          direction: b.direction === 'out' || b.direction === 'in' ? b.direction : txList[idx].direction,
          notes: typeof b.notes === 'string' ? b.notes : txList[idx].notes,
          offlinePendingSync: true,
        };
      }
    } else if (m.endpoint === '/api/admin/credit' && m.method === 'POST') {
      const id = `${OFFLINE_TREASURY_ID_PREFIX}crd-${m.clientIdempotencyKey}`;
      if (!txList.some((t) => t.id === id)) {
        txList.unshift({
          id,
          txNumber: `TRX-OFF-${suffix}`,
          accountId: (b.accountId as TreasuryAccountId) || 'main_safe',
          direction: 'in',
          category: 'customer_debt_collection',
          amount: Math.max(0, round2(Number(b.amount) || 0)),
          title: `تحصيل آجل من عميل (${String(b.phone || '')})`,
          notes: typeof b.notes === 'string' ? b.notes : undefined,
          recordedBy: 'محفوظ أوفلاين',
          createdAt: m.createdAt,
          offlinePendingSync: true,
        });
      }
    } else if (isSupplyEndpoint(m.endpoint) && m.method === 'PATCH' && b.action === 'record_payment') {
      const id = `${OFFLINE_TREASURY_ID_PREFIX}sup-${m.clientIdempotencyKey}`;
      if (!txList.some((t) => t.id === id)) {
        txList.unshift({
          id,
          txNumber: `TRX-OFF-${suffix}`,
          accountId: (b.accountId as TreasuryAccountId) || 'main_safe',
          direction: 'out',
          category: 'supplier_payment',
          amount: Math.max(0, round2(Number(b.amount) || 0)),
          referenceId: String(b.invoiceId || ''),
          title: `سداد دفعة لمورد (فاتورة ${String(b.invoiceId || '')})`,
          notes: typeof b.notes === 'string' ? b.notes : undefined,
          recordedBy: 'محفوظ أوفلاين',
          createdAt: m.createdAt,
          offlinePendingSync: true,
        });
      }
    }
  }

  return txList.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * Projects queued offline Treasury, Credit, Expense & Supplier-payment mutations onto the
 * `/api/admin/treasury` + `/api/admin/credit` snapshot without altering historical base sums.
 */
export function projectTreasurySnapshotWithOfflineOutbox(
  cached: { trsData: any; crdData: any } | null,
  adminOutbox: AdminOfflineMutation[]
): { trsData: any; crdData: any } | null {
  if (!cached || !adminOutbox || adminOutbox.length === 0) return cached;

  let nextTrs = cached.trsData ? { ...cached.trsData } : null;
  let nextCrd = cached.crdData ? { ...cached.crdData } : null;

  if (nextTrs) {
    const baseTx: TreasuryTransaction[] = Array.isArray(nextTrs.transactions) ? nextTrs.transactions : [];
    const projectedTx = mergeTreasuryTransactionsWithOfflineOutbox(baseTx, adminOutbox);

    const baseById = new Map<string, TreasuryTransaction>();
    for (const t of baseTx) baseById.set(t.id, t);

    const accountsClone: Record<TreasuryAccountId, TreasuryAccountBalance> | null = nextTrs.accounts
      ? (Object.fromEntries(
          Object.entries(nextTrs.accounts).map(([k, v]) => [k, { ...(v as TreasuryAccountBalance) }])
        ) as Record<TreasuryAccountId, TreasuryAccountBalance>)
      : null;

    if (accountsClone) {
      const applyDelta = (accId: TreasuryAccountId, dir: 'in' | 'out', delta: number) => {
        const b = accountsClone[accId];
        if (!b || delta === 0) return;
        if (dir === 'in') b.totalIn = round2(b.totalIn + delta);
        else b.totalOut = round2(b.totalOut + delta);
        b.balance = round2(b.totalIn - b.totalOut);
      };
      for (const t of projectedTx) {
        const orig = baseById.get(t.id);
        if (!orig) {
          applyDelta(t.accountId, t.direction, t.amount);
        } else if (
          orig.amount !== t.amount ||
          orig.accountId !== t.accountId ||
          orig.direction !== t.direction
        ) {
          applyDelta(orig.accountId, orig.direction, -orig.amount);
          applyDelta(t.accountId, t.direction, t.amount);
        }
      }
      nextTrs.accounts = accountsClone;
      nextTrs.totalLiquidity = round2(
        Object.values(accountsClone).reduce((s, a) => s + (Number(a.balance) || 0), 0)
      );
    }

    for (const m of adminOutbox) {
      if (m.endpoint === '/api/admin/treasury' && m.method === 'POST' && m.body?.action === 'set_accounting_lock_date') {
        nextTrs.accountingLockDate = m.body.accountingLockDate || null;
      }
    }
    nextTrs.transactions = projectedTx;
  }

  if (nextCrd) {
    const customers: VipMember[] = Array.isArray(nextCrd.customers)
      ? nextCrd.customers.map((c: VipMember) => ({ ...c }))
      : [];
    let totalRec = Number(nextCrd.totalReceivables) || 0;

    for (const m of adminOutbox) {
      if (m.endpoint !== '/api/admin/credit') continue;
      const b = m.body || {};
      if (m.method === 'PATCH' && b.action === 'toggle_master_credit') {
        nextCrd.enableCreditSales = Boolean(b.enableCreditSales);
        nextCrd.creditSalesRequireApproval = Boolean(b.creditSalesRequireApproval);
      } else if (m.method === 'PATCH' && b.action === 'update_customer_credit') {
        const idx = customers.findIndex((c) => c.phone === b.phone);
        if (idx >= 0) {
          customers[idx] = {
            ...customers[idx],
            customerName: String(b.customerName || customers[idx].customerName || ''),
            creditLimit: Number(b.creditLimit) || 0,
            allowCredit: Boolean(b.allowCredit),
          };
        }
      } else if (m.method === 'POST') {
        const amt = Math.max(0, round2(Number(b.amount) || 0));
        totalRec = Math.max(0, round2(totalRec - amt));
        const idx = customers.findIndex((c) => c.phone === b.phone);
        if (idx >= 0) {
          const currentDebt = Number(customers[idx].creditBalanceDue ?? customers[idx].creditBalance ?? 0);
          const nextDebt = Math.max(0, round2(currentDebt - amt));
          customers[idx] = {
            ...customers[idx],
            creditBalance: nextDebt,
            creditBalanceDue: nextDebt,
          };
        }
      }
    }
    nextCrd.customers = customers;
    nextCrd.totalReceivables = totalRec;
  }

  return { trsData: nextTrs, crdData: nextCrd };
}

/**
 * Full Live Offline Projection onto `DatabaseSchema` (`StoreContext.effectiveStoreData`).
 * Applies queued `PUT /api/store`, `PATCH /api/orders`, `pos_expense`, `supply-invoices`, and `treasury`.
 */
export function projectStoreWithAdminOfflineOutbox(
  baseStore: DatabaseSchema,
  adminOutbox: AdminOfflineMutation[],
  posOfflineOps: PosOfflineOpRecord[] = []
): DatabaseSchema {
  const hasAdmin = Array.isArray(adminOutbox) && adminOutbox.length > 0;
  const hasPosExpenseOps =
    Array.isArray(posOfflineOps) && posOfflineOps.some((op) => op.opType === 'add_expense');
  if (!hasAdmin && !hasPosExpenseOps) return baseStore;

  let next: DatabaseSchema = { ...baseStore };

  for (const m of adminOutbox) {
    if (m.endpoint === '/api/store' && m.method === 'PUT' && m.body) {
      const patched = applyOptimisticStorePayloadPatch(next, m.body);
      if (patched) next = patched;
    } else if (m.endpoint === '/api/orders' && m.method === 'PATCH' && m.body?.orderId) {
      const targetId = String(m.body.orderId);
      const nextStatus = m.body.status as OrderStatus;
      next.orders = (next.orders || []).map((o: Order) =>
        o.id === targetId ? { ...o, status: nextStatus } : o
      );
    }
  }

  next.posExpenses = mergeExpensesWithOfflineOutbox(next.posExpenses || [], adminOutbox, posOfflineOps);

  const baseSupply = Array.isArray(next.supplyInvoices) ? next.supplyInvoices : [];
  const supplyProj = mergeSupplyInvoicesWithOfflineOutbox(baseSupply, adminOutbox, next.products || []);
  next.supplyInvoices = supplyProj.supplyInvoices;
  if (supplyProj.products.length > 0) {
    next.products = supplyProj.products;
  }

  next.treasuryTransactions = mergeTreasuryTransactionsWithOfflineOutbox(
    next.treasuryTransactions || [],
    adminOutbox
  );

  return next;
}
