import type { Category, Product } from '@/types/store';
import {
  findProductBarcodeCollision,
  isUnitProduct,
  normalizeBarcodeScanInput,
  productHasBarcode,
  productMatchesBarcodeQuery,
  sanitizeAdditionalBarcodes,
} from '@/lib/pricing';
import {
  parseCatalogProductsCsv,
  parseCatalogProductsRows,
} from '@/modules/catalog/catalog-csv';
import {
  downloadCatalogExportWorkbook,
  downloadCatalogImportTemplate,
} from '@/modules/catalog/catalog-template';
import { parseSpreadsheetFileBuffer } from '@/lib/excel-reader';

export type RapidBindMode = 'replace' | 'append';

export interface RapidBarcodeCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories: Category[];
  saving?: boolean;
  initialMode?: 'bind_existing' | 'new_and_csv';
  onSaveCatalog: (
    nextProducts: Product[],
    toastMsg: string,
    touchedProducts?: Product[]
  ) => Promise<boolean | void>;
}

export interface SessionTab2LogEntry {
  entryId: string;
  productId: string;
  name: string;
  barcode: string;
  retailPrice: number;
  costPrice: number;
  stockQty: number;
  isUpdate: boolean;
  editCount: number;
  prevSnapshot: Product | null;
}

export function isRealPrintedBarcode(
  barcode?: string,
  productId?: string,
  sessionBoundIds?: Set<string>,
  additionalBarcodes?: string[]
): boolean {
  if (productId && sessionBoundIds?.has(productId)) return true;
  const clean = normalizeBarcodeScanInput(barcode || '').trim();
  if (clean && !/^(20|29)\d{4}$/.test(clean)) return true;
  if (Array.isArray(additionalBarcodes) && additionalBarcodes.some((b) => {
    const c = normalizeBarcodeScanInput(b || '').trim();
    return Boolean(c && !/^(20|29)\d{4}$/.test(c));
  })) {
    return true;
  }
  return false;
}

export function sanitizeDecimalInput(raw: string): string {
  const normalized = normalizeBarcodeScanInput(raw).replace(/[٫,]/g, '.');
  let out = '';
  let dotSeen = false;
  for (const ch of normalized) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '.' && !dotSeen) {
      out += '.';
      dotSeen = true;
    }
  }
  return out;
}

export function sanitizeIntegerInput(raw: string): string {
  return normalizeBarcodeScanInput(raw).replace(/\D/g, '');
}

export function filterProductsForBind(
  list: Product[],
  filter: 'uncoded' | 'all' | 'coded',
  search: string,
  sessionBoundIds: Set<string>
): Product[] {
  const q = search.trim().toLowerCase();
  const qNorm = normalizeBarcodeScanInput(search).trim().toLowerCase();
  return list.filter((p) => {
    const coded = isRealPrintedBarcode(p.barcode, p.id, sessionBoundIds, p.additionalBarcodes);
    if (filter === 'uncoded' && coded) return false;
    if (filter === 'coded' && !coded) return false;
    if (q) {
      return (
        p.name.toLowerCase().includes(q) ||
        productMatchesBarcodeQuery(p, search) ||
        (p.pluCode ? String(p.pluCode).includes(qNorm || q) : false) ||
        p.id.toLowerCase().includes(q)
      );
    }
    return true;
  });
}

export function exportCatalogCsvFile(stagedProducts: Product[], categories: Category[]): void {
  downloadCatalogExportWorkbook(stagedProducts, categories);
}

export function exportCatalogTemplateFile(categories: Category[]): void {
  downloadCatalogImportTemplate(categories);
}

export function processBindBarcodeUpdate(params: {
  activeBindProduct: Product;
  rawInputVal: string;
  bindPluValue: string;
  bindMode?: RapidBindMode;
  stagedProducts: Product[];
  filteredBindProducts: Product[];
  sessionBoundIds: Set<string>;
  bindFilter: 'uncoded' | 'all' | 'coded';
  bindSearch: string;
}):
  | { ok: false; warning: string; clearScan?: boolean; focusScan?: boolean }
  | {
      ok: true;
      nextProducts: Product[];
      nextBound: Set<string>;
      nextCandidate: Product | null;
      stayPinned: boolean;
      message: string;
    } {
  const {
    activeBindProduct,
    rawInputVal,
    bindPluValue,
    bindMode = 'replace',
    stagedProducts,
    filteredBindProducts,
    sessionBoundIds,
    bindFilter,
    bindSearch,
  } = params;

  const cleanCode = normalizeBarcodeScanInput(rawInputVal).trim();
  const cleanPluDigits = sanitizeIntegerInput(bindPluValue);
  const cleanPluNum = cleanPluDigits ? parseInt(cleanPluDigits, 10) : undefined;
  const existingPlu = activeBindProduct.pluCode;
  const pluChanged =
    !isUnitProduct(activeBindProduct) &&
    ((cleanPluNum !== undefined &&
      Number.isFinite(cleanPluNum) &&
      cleanPluNum > 0 &&
      cleanPluNum !== existingPlu) ||
      (cleanPluNum === undefined && existingPlu !== undefined));

  if (!cleanCode && !pluChanged) {
    return {
      ok: false,
      warning: 'امسح الباركود المطبوع على العبوة أو عدّل رقم PLU الميزان أولاً',
      focusScan: true,
    };
  }

  if (cleanCode) {
    const duplicate = findProductBarcodeCollision(stagedProducts, activeBindProduct.id, cleanCode);
    if (duplicate) {
      return {
        ok: false,
        warning: `تنبيه: الباركود (${cleanCode}) مربوط بالفعل بصنف «${duplicate.name}» — تأكد من العبوة أو امسح باركوداً آخر`,
        clearScan: true,
        focusScan: true,
      };
    }
    if (bindMode === 'append' && productHasBarcode(activeBindProduct, cleanCode)) {
      return {
        ok: false,
        warning: `الباركود (${cleanCode}) مضاف بالفعل لنفس الصنف «${activeBindProduct.name}» — امسح باركوداً مختلفاً`,
        clearScan: true,
        focusScan: true,
      };
    }
  }

  if (cleanPluNum && Number.isFinite(cleanPluNum) && cleanPluNum > 0 && cleanPluNum !== existingPlu) {
    const dupPlu = stagedProducts.find(
      (p) => p.id !== activeBindProduct.id && p.pluCode === cleanPluNum
    );
    if (dupPlu) {
      return {
        ok: false,
        warning: `تنبيه: رقم الميزان PLU #${cleanPluNum} مستخدم بالفعل لصنف «${dupPlu.name}» — اختر رقماً مختلفاً لمنع تداخل الميزان`,
      };
    }
  }

  const nextBound = new Set(sessionBoundIds);
  if (cleanCode) nextBound.add(activeBindProduct.id);

  const hasExistingRealPrimary = Boolean(
    normalizeBarcodeScanInput(activeBindProduct.barcode || '').trim() &&
      !/^(20|29)\d{4}$/.test(normalizeBarcodeScanInput(activeBindProduct.barcode || '').trim())
  );
  const appendedAsAdditional = Boolean(cleanCode && bindMode === 'append' && hasExistingRealPrimary);

  const nextProducts = stagedProducts.map((p) => {
    if (p.id !== activeBindProduct.id) return p;
    const nextPrimary = appendedAsAdditional ? p.barcode : cleanCode || p.barcode;
    const nextAdditional = sanitizeAdditionalBarcodes(
      nextPrimary,
      appendedAsAdditional
        ? [...(p.additionalBarcodes || []), cleanCode]
        : p.additionalBarcodes,
      (p.weights || []).map((w) => w.barcode)
    );
    const nextProd: Product = {
      ...p,
      barcode: nextPrimary,
      additionalBarcodes: nextAdditional.length > 0 ? nextAdditional : undefined,
    };
    if (!isUnitProduct(activeBindProduct)) {
      if (cleanPluNum && Number.isFinite(cleanPluNum) && cleanPluNum > 0) {
        nextProd.pluCode = cleanPluNum;
      } else if (cleanPluNum === undefined && existingPlu !== undefined) {
        nextProd.pluCode = undefined;
      }
    }
    return nextProd;
  });

  const updatedActive = nextProducts.find((p) => p.id === activeBindProduct.id) || activeBindProduct;
  const stayPinned = bindMode === 'append';

  let nextCandidate: Product | null = null;
  if (stayPinned) {
    nextCandidate = updatedActive;
  } else {
    const curIdxInList = filteredBindProducts.findIndex((p) => p.id === activeBindProduct.id);
    const nextFiltered = filterProductsForBind(nextProducts, bindFilter, bindSearch, nextBound);
    const stillVisibleIdx = nextFiltered.findIndex((p) => p.id === activeBindProduct.id);
    if (nextFiltered.length > 0) {
      if (stillVisibleIdx !== -1) {
        nextCandidate = nextFiltered[stillVisibleIdx + 1] || nextFiltered[0];
      } else {
        nextCandidate =
          nextFiltered[curIdxInList] || nextFiltered[curIdxInList - 1] || nextFiltered[0];
      }
    }
  }

  const message = appendedAsAdditional
    ? `تمت إضافة باركود إضافي (${cleanCode}) لنفس الصنف «${activeBindProduct.name}» — امسح باركوداً آخر أو اختر صنفاً جديداً`
    : `تم ربط «${activeBindProduct.name}»${cleanCode ? ` بالباركود (${cleanCode})` : ''}${
        pluChanged
          ? cleanPluNum
            ? ` • PLU #${cleanPluNum}`
            : ' • تم مسح رقم PLU'
          : ''
      }${
        stayPinned
          ? ' — يمكنك الآن مسح باركودات إضافية لنفس الصنف'
          : nextCandidate && nextCandidate.id !== activeBindProduct.id
            ? ' — تم الانتقال للصنف التالي'
            : ''
      }`;

  return { ok: true, nextProducts, nextBound, nextCandidate, stayPinned, message };
}

function finalizeParsedCatalogImport(params: {
  parsed: ReturnType<typeof parseCatalogProductsRows>;
  stagedProducts: Product[];
  sessionBoundIds: Set<string>;
  prevLog: SessionTab2LogEntry[];
  formatLabel: string;
}):
  | { ok: false; warning: string }
  | {
      ok: true;
      nextBound: Set<string>;
      mergedProducts: Product[];
      touchedProductIds: string[];
      changedTotal: number;
      nextLog: SessionTab2LogEntry[];
      message: string;
    } {
  const { parsed, stagedProducts, sessionBoundIds, prevLog, formatLabel } = params;
  const prevById = new Map(stagedProducts.map((p) => [p.id, p]));
  const changedTotal = parsed.createdCount + parsed.updatedCount;

  if (changedTotal === 0) {
    return {
      ok: false,
      warning:
        parsed.warning ||
        `لم يتم استيراد أي صنف صالح (تم تخطي ${parsed.skippedCount} سطر) — تعديلاتك السابقة ما زالت محفوظة كما هي`,
    };
  }

  const nextBound = new Set(sessionBoundIds);
  const csvBatchMap = new Map<string, SessionTab2LogEntry>();
  const touchedProductIds: string[] = [];
  parsed.touchedProducts.forEach((t, idx) => {
    touchedProductIds.push(t.product.id);
    if (t.product.barcode) nextBound.add(t.product.id);
    const unitMode = isUnitProduct(t.product);
    const rPrice = unitMode
      ? (t.product.unitPrice ?? t.product.pricePerKg ?? 0)
      : (t.product.pricePerKg ?? 0);
    const cPrice = unitMode
      ? (t.product.unitCost ?? t.product.costPerKg ?? 0)
      : (t.product.costPerKg ?? 0);
    const existingInBatch = csvBatchMap.get(t.product.id);
    csvBatchMap.set(t.product.id, {
      entryId: existingInBatch?.entryId || `csv-${Date.now()}-${idx}`,
      productId: t.product.id,
      name: t.product.name,
      barcode: t.product.barcode || 'بدون باركود',
      retailPrice: rPrice,
      costPrice: cPrice,
      stockQty: t.product.stockKg ?? 0,
      isUpdate: existingInBatch ? existingInBatch.isUpdate : t.isUpdate,
      editCount: (existingInBatch?.editCount || 0) + 1,
      prevSnapshot: existingInBatch
        ? existingInBatch.prevSnapshot
        : t.isUpdate && prevById.has(t.product.id)
          ? structuredClone(prevById.get(t.product.id)!)
          : null,
    });
  });

  const merged = new Map<string, SessionTab2LogEntry>();
  prevLog.forEach((entry) => merged.set(entry.productId, entry));
  csvBatchMap.forEach((incoming, pid) => {
    const older = merged.get(pid);
    merged.set(pid, {
      ...incoming,
      entryId: older?.entryId || incoming.entryId,
      isUpdate: older ? older.isUpdate : incoming.isUpdate,
      editCount: (older?.editCount || 0) + incoming.editCount,
      prevSnapshot: older ? older.prevSnapshot : incoming.prevSnapshot,
    });
  });

  return {
    ok: true,
    nextBound,
    mergedProducts: parsed.mergedProducts,
    touchedProductIds,
    changedTotal,
    nextLog: Array.from(merged.values()).reverse(),
    message: `تم استيراد ملف ${formatLabel}: ${parsed.createdCount} صنف جديد • ${parsed.updatedCount} صنف محدّث${
      parsed.skippedCount > 0 ? ` • تخطي ${parsed.skippedCount} سطر فارغ` : ''
    } — اضغط «حفظ ونشر» بالأسفل للتثبيت في قاعدة البيانات`,
  };
}

export async function processSpreadsheetImportBuffer(params: {
  buf: string | ArrayBuffer | null | undefined;
  stagedProducts: Product[];
  categories: Category[];
  sessionBoundIds: Set<string>;
  prevLog: SessionTab2LogEntry[];
}): Promise<ReturnType<typeof finalizeParsedCatalogImport>> {
  const { buf, stagedProducts, categories, sessionBoundIds, prevLog } = params;
  if (!buf) {
    return { ok: false, warning: 'تعذر قراءة محتوى الملف المختار' };
  }
  try {
    const decoded = await parseSpreadsheetFileBuffer(buf);
    const parsed = parseCatalogProductsRows(decoded.rows, stagedProducts, categories);
    const formatLabel =
      decoded.format === 'xlsx'
        ? 'Excel (.xlsx)'
        : decoded.usedWin1256
          ? 'CSV (ويندوز عربي)'
          : 'CSV';
    return finalizeParsedCatalogImport({
      parsed,
      stagedProducts,
      sessionBoundIds,
      prevLog,
      formatLabel,
    });
  } catch (err: unknown) {
    return {
      ok: false,
      warning: err instanceof Error ? err.message : 'تعذر قراءة ملف Excel / CSV — تأكد من سلامة الملف',
    };
  }
}

export function processCsvImportBuffer(params: {
  buf: string | ArrayBuffer | null | undefined;
  stagedProducts: Product[];
  categories: Category[];
  sessionBoundIds: Set<string>;
  prevLog: SessionTab2LogEntry[];
}): ReturnType<typeof finalizeParsedCatalogImport> {
  const { buf, stagedProducts, categories, sessionBoundIds, prevLog } = params;
  let text = '';
  let usedWin1256 = false;
  if (buf instanceof ArrayBuffer) {
    const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    if (utf8Text.includes('\uFFFD')) {
      try {
        text = new TextDecoder('windows-1256').decode(buf);
        usedWin1256 = true;
      } catch {
        text = utf8Text;
      }
    } else {
      text = utf8Text;
    }
  } else {
    text = String(buf || '');
  }

  const parsed = parseCatalogProductsCsv(text, stagedProducts, categories);
  return finalizeParsedCatalogImport({
    parsed,
    stagedProducts,
    sessionBoundIds,
    prevLog,
    formatLabel: usedWin1256 ? 'CSV (ويندوز عربي)' : 'CSV',
  });
}
