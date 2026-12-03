import type { Category, Product, ProductSellingMode } from '@/types/store';
import { isBarcodeDirectMatch, isUnitProduct, normalizeBarcodeScanInput } from '@/lib/pricing';
import { upsertRapidScannedProduct } from '@/modules/catalog/catalog-csv';
import { sanitizeDecimalInput, SessionTab2LogEntry } from './rapid-barcode.helpers';

export function buildStagedRapidItemResult(params: {
  rawBarcode: string;
  name: string;
  categoryId: string;
  sellingMode: ProductSellingMode;
  retailPrice: string;
  costPrice: string;
  stockQty: string;
  unitLabel: string;
  stockOperation: 'set' | 'increment';
  matchedExisting: Product | null;
  stagedProducts: Product[];
  categories: Category[];
  sessionBoundIds: Set<string>;
  prevLog: SessionTab2LogEntry[];
}):
  | { ok: false; warning: string; focusTarget?: 'barcode' | 'price' }
  | {
      ok: true;
      nextBound: Set<string>;
      nextProducts: Product[];
      nextLog: SessionTab2LogEntry[];
      message: string;
    } {
  const {
    rawBarcode,
    name,
    categoryId,
    sellingMode,
    retailPrice,
    costPrice,
    stockQty,
    unitLabel,
    stockOperation,
    matchedExisting,
    stagedProducts,
    categories,
    sessionBoundIds,
    prevLog,
  } = params;

  const cleanCode = normalizeBarcodeScanInput(rawBarcode).trim();
  const cleanPriceStr = sanitizeDecimalInput(retailPrice);
  const cleanCostStr = sanitizeDecimalInput(costPrice);
  const cleanStockStr = sanitizeDecimalInput(stockQty);

  const priceNum = cleanPriceStr ? Number(cleanPriceStr) : NaN;
  const costNum = cleanCostStr !== '' ? Number(cleanCostStr) : undefined;
  const stockNum = cleanStockStr !== '' ? Number(cleanStockStr) : undefined;

  if (!name.trim() && !cleanCode) {
    return {
      ok: false,
      warning: 'يرجى مسح الباركود أو كتابة اسم الصنف أولاً',
      focusTarget: 'barcode',
    };
  }
  if (!Number.isFinite(priceNum) || priceNum <= 0) {
    return {
      ok: false,
      warning: 'يرجى إدخال سعر بيع صحيح أكبر من صفر',
      focusTarget: 'price',
    };
  }
  if (costNum !== undefined && (!Number.isFinite(costNum) || costNum < 0)) {
    return {
      ok: false,
      warning: 'يرجى إدخال سعر تكلفة صحيح أو تركه فارغاً للحساب التلقائي (78%)',
    };
  }
  if (matchedExisting && stockOperation === 'increment' && (stockNum === undefined || stockNum <= 0)) {
    return {
      ok: false,
      warning: 'يرجى إدخال الكمية المضافة فوق الرصيد الحالي (أكبر من صفر)',
    };
  }

  const existingBefore = cleanCode
    ? stagedProducts.find((p) => p.barcode && isBarcodeDirectMatch(p.barcode, cleanCode)) || null
    : stagedProducts.find((p) => p.name.trim() === name.trim()) || null;

  const effectiveCost =
    costNum !== undefined
      ? costNum
      : existingBefore
        ? undefined
        : Math.round(priceNum * 0.78 * 100) / 100;

  const res = upsertRapidScannedProduct(
    {
      barcode: cleanCode,
      name: name.trim() || `صنف ${cleanCode}`,
      categoryId,
      sellingMode,
      retailPrice: priceNum,
      costPrice: effectiveCost,
      stockQty:
        stockNum !== undefined && Number.isFinite(stockNum) && stockNum >= 0
          ? stockNum
          : existingBefore
            ? undefined
            : 0,
      unitLabel,
      stockOperation: existingBefore ? stockOperation : 'set',
    },
    stagedProducts,
    categories
  );

  const nextBound = new Set(sessionBoundIds);
  if (res.product.barcode) nextBound.add(res.product.id);

  const savedCost = isUnitProduct(res.product)
    ? (res.product.unitCost ?? res.product.costPerKg ?? 0)
    : (res.product.costPerKg ?? 0);

  const prevEntry = prevLog.find((item) => item.productId === res.product.id);
  const rest = prevLog.filter((item) => item.productId !== res.product.id);
  const nextLog: SessionTab2LogEntry[] = [
    {
      entryId: prevEntry?.entryId || `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: res.product.id,
      name: res.product.name,
      barcode: res.product.barcode || 'بدون باركود',
      retailPrice: priceNum,
      costPrice: savedCost,
      stockQty: res.product.stockKg ?? 0,
      isUpdate: prevEntry ? prevEntry.isUpdate : res.isUpdate,
      editCount: (prevEntry?.editCount || 0) + 1,
      prevSnapshot: prevEntry
        ? prevEntry.prevSnapshot
        : existingBefore
          ? structuredClone(existingBefore)
          : null,
    },
    ...rest,
  ];

  const message = res.isUpdate
    ? `تم تحديث «${res.product.name}» (تكلفة ${savedCost} ج.م • رصيد ${res.product.stockKg ?? 0}) — امسح الصنف التالي`
    : `تمت إضافة «${res.product.name}» (${res.product.barcode || 'بدون باركود'} • تكلفة ${savedCost} ج.م) — امسح الصنف التالي`;

  return { ok: true, nextBound, nextProducts: res.nextProducts, nextLog, message };
}
