/**
 * Supply Invoice Inline New-Product Validation & Materialization (`src/core/commands/supply-new-product.helper.ts`)
 *
 * Guarantees that any brand-new product quick-added inside a supply invoice:
 *  - Stays strictly as a draft specification (`isNewProduct` + `newProductSpec`) while the invoice is `pending`
 *  - Materializes atomically into `db.products` ONLY upon invoice confirmation/approval (or `autoApprove: true`)
 *  - Starts at `stockKg: 0` before `createInventoryBatch` + `applyStockMovement('supply_in')` so stock,
 *    FEFO lots, WAC cost, retail tiers, Scale PLU, barcode, GL journal, and audit log stay 100% consistent.
 */

import type {
  DatabaseSchema,
  Product,
  SupplyInvoiceItem,
  SupplyNewProductSpec,
} from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import {
  generateWeightsFromKiloPrice,
  normalizeBarcodeScanInput,
  productHasBarcode,
} from '@/lib/pricing';
import {
  computeNextAvailableScalePlu,
  formatCanonicalScaleBarcode,
} from '@/lib/scale-plu';
import { applyStockMovement } from '@/lib/inventory-ledger';
import { createInventoryBatch } from '@/lib/batch-fefo';
import { appendAuditLog } from '@/lib/audit-log';
import { CommandActor, CommandError } from './pipeline';

function makeSupplyProductSlug(db: DatabaseSchema, name: string, barcode: string): string {
  const cleanBarcode = barcode.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
  const base = name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\u0600-\u06FFa-z0-9-]/g, '')
    .slice(0, 40);
  const suffix = cleanBarcode || String(Date.now()).slice(-6);
  let candidate = `${base || 'item'}-${suffix}`;
  let counter = 2;
  while ((db.products || []).some((p) => p.slug === candidate)) {
    candidate = `${base || 'item'}-${suffix}-${counter}`;
    counter += 1;
  }
  return candidate;
}

function nextAvailablePluCode(db: DatabaseSchema): number {
  return computeNextAvailableScalePlu(db.products || []);
}

function buildSupplyProductWeights(
  sellingMode: 'weight' | 'unit',
  salePrice: number,
  unitLabel: string
): Product['weights'] {
  if (sellingMode === 'unit') {
    return [
      {
        id: 'unit-1',
        label: unitLabel || 'قطعة',
        weightGrams: 1000,
        grams: 1000,
        price: salePrice,
      },
    ];
  }
  return generateWeightsFromKiloPrice(salePrice);
}

/**
 * Validates and normalizes `newProductSpec` attached to an incoming supply invoice item.
 * Rejects empty names, non-positive retail prices, or duplicate barcodes (against DB or same invoice).
 */
export function parseAndValidateNewProductSpec(
  rawItem: Record<string, any>,
  db: DatabaseSchema,
  seenBarcodes: Set<string>
): SupplyNewProductSpec {
  const rawSpec = (rawItem.newProductSpec || {}) as Record<string, any>;
  const name = String(rawSpec.name || rawItem.productName || '').trim();
  if (!name) {
    throw new CommandError('يجب إدخال اسم المنتج الجديد داخل بند الفاتورة', 400);
  }

  const sellingMode: 'weight' | 'unit' =
    rawSpec.sellingMode === 'unit' || rawItem.sellingMode === 'unit' ? 'unit' : 'weight';
  const unitLabel =
    sellingMode === 'unit'
      ? String(rawSpec.unitLabel || rawItem.unitLabel || 'قطعة').trim() || 'قطعة'
      : undefined;

  const salePriceRaw = Number(rawSpec.salePrice ?? rawSpec.retailPrice ?? rawItem.salePrice);
  if (!Number.isFinite(salePriceRaw) || salePriceRaw <= 0) {
    throw new CommandError(
      `يجب إدخال سعر بيع صالح أكبر من صفر للمنتج الجديد «${name}»`,
      400
    );
  }
  const salePrice = Math.round(salePriceRaw * 100) / 100;

  const cleanBarcode = normalizeBarcodeScanInput(String(rawSpec.barcode || '')).trim();
  if (cleanBarcode) {
    const conflict = (db.products || []).find((p) => productHasBarcode(p, cleanBarcode));
    if (conflict) {
      throw new CommandError(
        `الباركود «${cleanBarcode}» مسجل بالفعل لصنف موجود: «${conflict.name}» — اختر الصنف من القائمة أو غيّر الباركود`,
        409
      );
    }
    const normKey = cleanBarcode.toLowerCase();
    if (seenBarcodes.has(normKey)) {
      throw new CommandError(
        `لا يمكن تكرار نفس الباركود «${cleanBarcode}» لأكثر من منتج جديد داخل نفس الفاتورة`,
        409
      );
    }
    seenBarcodes.add(normKey);
  }

  const rawCatId = typeof rawSpec.categoryId === 'string' ? rawSpec.categoryId.trim() : '';
  const validCat = (db.categories || []).find((c) => c.id === rawCatId);
  const categoryId = validCat?.id || db.categories?.[0]?.id || 'nuts';
  const origin = typeof rawSpec.origin === 'string' ? rawSpec.origin.trim() : '';

  return {
    name,
    categoryId,
    sellingMode,
    ...(unitLabel ? { unitLabel } : {}),
    salePrice,
    ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
    ...(origin ? { origin } : {}),
    showInPos: rawSpec.showInPos !== false,
    showOnline: rawSpec.showOnline !== false,
  };
}

/**
 * Materializes a quick-added supply product into `db.products` inside an atomic transaction.
 * Idempotent: returns the existing product if already created or mapped in the same invoice.
 */
export function materializeSupplyNewProductInTx(
  db: DatabaseSchema,
  item: SupplyInvoiceItem,
  opts: {
    nowIso: string;
    actor: CommandActor;
    invoiceNumber: string;
    targetWh: string;
    materializedByTempId?: Map<string, Product>;
  }
): { product: Product | null; createdNow: boolean } {
  if (!Array.isArray(db.products)) db.products = [];

  const existing = db.products.find(
    (p) => p.id === item.productId || (item.createdProductId && p.id === item.createdProductId)
  );
  if (existing) {
    item.productId = existing.id;
    return { product: existing, createdNow: false };
  }

  const mapped = opts.materializedByTempId?.get(item.productId);
  if (mapped) {
    item.productId = mapped.id;
    item.productName = mapped.name;
    item.createdProductId = mapped.id;
    return { product: mapped, createdNow: false };
  }

  if (!item.isNewProduct || !item.newProductSpec?.name?.trim()) {
    return { product: null, createdNow: false };
  }

  const spec = item.newProductSpec;
  const cleanName = spec.name.trim();
  const cleanBarcode = normalizeBarcodeScanInput(spec.barcode || '').trim();
  if (cleanBarcode) {
    const conflict = db.products.find((p) => productHasBarcode(p, cleanBarcode));
    if (conflict) {
      throw new CommandError(
        `تعذر اعتماد الفاتورة: الباركود «${cleanBarcode}» للمنتج الجديد «${cleanName}» أصبح مستخدماً في الصنف «${conflict.name}»`,
        409
      );
    }
  }

  const sellingMode: 'weight' | 'unit' =
    spec.sellingMode === 'unit' || item.sellingMode === 'unit' ? 'unit' : 'weight';
  const unitLabel =
    sellingMode === 'unit'
      ? (spec.unitLabel || item.unitLabel || 'قطعة').trim() || 'قطعة'
      : 'كجم';
  const incomingCost = Math.max(
    0,
    Math.round(Number(sellingMode === 'unit' ? item.unitCost ?? item.costPerKg : item.costPerKg) * 100) /
      100
  );
  const salePrice = Math.max(
    0.01,
    Math.round(Number(spec.salePrice || (incomingCost > 0 ? Math.ceil(incomingCost * 1.25) : 1)) * 100) /
      100
  );
  const resolvedCategoryId =
    (spec.categoryId && (db.categories || []).find((c) => c.id === spec.categoryId)?.id) ||
    db.categories?.[0]?.id ||
    'nuts';

  const assignedPlu =
    sellingMode === 'weight' || !cleanBarcode ? nextAvailablePluCode(db) : undefined;
  const generatedScaleBarcode = assignedPlu
    ? formatCanonicalScaleBarcode(assignedPlu, sellingMode === 'unit')
    : undefined;
  const canUseGeneratedScaleBarcode = Boolean(
    generatedScaleBarcode && !db.products.some((p) => productHasBarcode(p, generatedScaleBarcode))
  );
  const resolvedBarcode =
    cleanBarcode || (canUseGeneratedScaleBarcode ? generatedScaleBarcode : undefined);
  const resolvedAdditionalBarcodes =
    cleanBarcode &&
    sellingMode === 'weight' &&
    canUseGeneratedScaleBarcode &&
    generatedScaleBarcode !== cleanBarcode
      ? [generatedScaleBarcode!]
      : undefined;

  const tempKey = item.productId;
  const newId = `prod-sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const created: Product = {
    id: newId,
    slug: makeSupplyProductSlug(db, cleanName, resolvedBarcode || ''),
    name: cleanName,
    subtitle: sellingMode === 'unit' ? `يباع بـ ${unitLabel}` : 'يباع بالوزن الطازج',
    categoryId: resolvedCategoryId,
    description: cleanName,
    image: getSafeImageUrl(''),
    origin: spec.origin?.trim() || 'الفرع الرئيسي',
    nutritionalHighlight: 'جودة مضمونة',
    caloriesPer100g: 0,
    proteinPer100g: '0g',
    roastOptions: sellingMode === 'unit' ? [] : ['محمص مملح'],
    sellingMode,
    unitLabel: sellingMode === 'unit' ? unitLabel : undefined,
    unitPrice: sellingMode === 'unit' ? salePrice : undefined,
    unitCost: sellingMode === 'unit' ? incomingCost : undefined,
    pricePerKg: salePrice,
    costPerKg: incomingCost,
    lastPurchaseCostPerKg: incomingCost > 0 ? incomingCost : undefined,
    weights: buildSupplyProductWeights(sellingMode, salePrice, unitLabel),
    stockKg: 0,
    warehouseStocks: { [opts.targetWh]: 0 },
    inStock: false,
    showInPos: spec.showInPos !== false,
    showOnline: spec.showOnline !== false,
    barcode: resolvedBarcode,
    ...(resolvedAdditionalBarcodes ? { additionalBarcodes: resolvedAdditionalBarcodes } : {}),
    ...(assignedPlu ? { pluCode: assignedPlu } : {}),
    lastRestockedAt: opts.nowIso,
    updatedAt: opts.nowIso,
    featured: false,
    rating: 5,
    reviewsCount: 0,
  };

  db.products.unshift(created);
  opts.materializedByTempId?.set(tempKey, created);
  item.productId = created.id;
  item.productName = created.name;
  item.createdProductId = created.id;

  appendAuditLog(db, {
    actorUsername: opts.actor.displayName || opts.actor.username || 'super_admin',
    actorDisplayName: opts.actor.displayName,
    actorRole: opts.actor.role || 'super_admin',
    action: 'product_update',
    targetType: 'product',
    targetId: created.id,
    summary: `إضافة منتج جديد تلقائياً عبر تأكيد فاتورة التوريد #${opts.invoiceNumber}: «${created.name}» (سعر البيع ${salePrice} ج.م، التكلفة ${incomingCost} ج.م)`,
    ipAddress: opts.actor.clientIp,
  });

  return { product: created, createdNow: true };
}

/**
 * Shared atomic inbound posting for a single supply invoice item:
 * materializes any quick-added product first, then creates FEFO lot + posts `supply_in` stock movement.
 */
export function applySupplyInboundItemInTx(
  db: DatabaseSchema,
  item: SupplyInvoiceItem,
  opts: {
    nowIso: string;
    actor: CommandActor;
    invoiceNumber: string;
    supplierName: string;
    targetWh: string;
    notesPrefix: string;
    materializedByTempId: Map<string, Product>;
    landedCostFactor?: number;
  }
): { createdProduct: Product | null } {
  const { product, createdNow } = materializeSupplyNewProductInTx(db, item, opts);
  if (!product) return { createdProduct: null };

  const isUnitProd = product.sellingMode === 'unit' || item.sellingMode === 'unit';
  const isGift = Boolean(item.isGift);
  const incomingQty = Math.max(
    0,
    Number(
      item.actualScaleQty ??
        (isUnitProd ? item.unitsCount ?? item.quantityUnits ?? item.quantityKg : item.quantityKg)
    ) || 0
  );
  const rawUnitCost = Math.max(
    0,
    Number(isUnitProd ? item.unitCost ?? item.costPerKg : item.costPerKg) || 0
  );
  const landedFactor =
    typeof opts.landedCostFactor === 'number' && Number.isFinite(opts.landedCostFactor) && opts.landedCostFactor >= 0
      ? opts.landedCostFactor
      : 1;
  const incomingCost = isGift ? 0 : Math.round(rawUnitCost * landedFactor * 100) / 100;
  const noteText = `${opts.notesPrefix} #${opts.invoiceNumber} (${opts.supplierName})${isGift ? ' [هدية مجانية]' : ''}`;
  const createdBatch = createInventoryBatch(db, {
    product,
    warehouseId: opts.targetWh,
    sourceType: 'supply',
    sourceReferenceId: opts.invoiceNumber,
    qty: incomingQty,
    unitCost: incomingCost,
    receivedAt: opts.nowIso,
    notes: noteText,
  });
  applyStockMovement(db, {
    product,
    warehouseId: opts.targetWh,
    movementType: 'supply_in',
    qtyDelta: incomingQty,
    inboundUnitCost: isGift ? 0 : incomingCost > 0 ? incomingCost : undefined,
    referenceType: 'supply_invoice',
    referenceId: opts.invoiceNumber,
    batchId: createdBatch?.id,
    actorUsername: opts.actor.username || opts.actor.displayName || 'admin',
    notes: noteText,
    createdAt: opts.nowIso,
  });

  return { createdProduct: createdNow ? product : null };
}

/**
 * Preserves or validates new-product metadata on an edited supply item, and materializes
 * any newly-added products immediately when editing an already-approved invoice.
 */
export function materializeApprovedEditNewProductsInTx(
  db: DatabaseSchema,
  nextItems: SupplyInvoiceItem[],
  opts: { nowIso: string; actor: CommandActor; invoiceNumber: string; supplierName: string }
): void {
  const byTempId = new Map<string, Product>();
  for (const item of nextItems) {
    if (!item.isNewProduct || !item.newProductSpec) continue;
    const { product, createdNow } = materializeSupplyNewProductInTx(db, item, {
      nowIso: opts.nowIso,
      actor: opts.actor,
      invoiceNumber: opts.invoiceNumber,
      targetWh: 'wh-pos',
      materializedByTempId: byTempId,
    });
    if (product && createdNow) {
      const isU = product.sellingMode === 'unit' || item.sellingMode === 'unit';
      const qty = Math.max(
        0,
        Number(item.actualScaleQty ?? (isU ? item.unitsCount ?? item.quantityKg : item.quantityKg)) || 0
      );
      const cost = Math.max(0, Number(isU ? item.unitCost ?? item.costPerKg : item.costPerKg) || 0);
      if (qty > 0) {
        createInventoryBatch(db, {
          product,
          warehouseId: 'wh-pos',
          sourceType: 'supply',
          sourceReferenceId: opts.invoiceNumber,
          qty,
          unitCost: cost,
          receivedAt: opts.nowIso,
          notes: `إضافة صنف جديد بتعديل فاتورة #${opts.invoiceNumber} (${opts.supplierName})`,
        });
      }
    }
  }
}
