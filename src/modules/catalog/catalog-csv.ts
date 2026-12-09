import type { Category, Product, ProductSellingMode } from '@/types/store';
import { escapeCsvField } from '@/lib/csv';
import { parseRfc4180CsvToRows } from '@/lib/excel-export';
import {
  generateWeightsFromKiloPrice,
  isUnitProduct,
  normalizeBarcodeScanInput,
  parseBarcodeInputTokens,
  productHasBarcode,
  sanitizeAdditionalBarcodes,
} from '@/lib/pricing';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';

export const CATALOG_CSV_HEADERS = [
  'الباركود',
  'اسم الصنف',
  'القسم',
  'نوع البيع',
  'سعر البيع',
  'سعر التكلفة',
  'الرصيد المتاح',
  'وحدة البيع',
  'متاح كاشير',
  'متاح أونلاين',
  'الباركودات الإضافية',
  'رقم الميزان PLU',
  'الوصف المختصر',
  'بلد المنشأ / الفرز',
  'الشارة المميزة',
] as const;

function makeProductSlug(name: string, barcode: string): string {
  const cleanBarcode = barcode.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
  const base = name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\u0600-\u06FFa-z0-9-]/g, '')
    .slice(0, 40);
  const suffix = cleanBarcode || String(Date.now()).slice(-6);
  return `${base || 'item'}-${suffix}`;
}

function recoverBarcodeCellText(raw: string): string {
  const trimmed = normalizeBarcodeScanInput(raw || '').trim();
  if (!trimmed) return '';
  if (/^\d+(\.\d+)?[eE][+-]?\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num) && num > 0 && Math.abs(num) < 1e16) {
      return Math.round(num).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 0 });
    }
  }
  return trimmed;
}

export interface RapidScanUpsertInput {
  id?: string;
  image?: string;
  barcode: string;
  additionalBarcodes?: string[];
  name: string;
  categoryId: string;
  sellingMode: ProductSellingMode;
  retailPrice: number;
  costPrice?: number;
  stockQty?: number;
  unitLabel?: string;
  pluCode?: number;
  subtitle?: string;
  origin?: string;
  badge?: string;
  description?: string;
  showInPos?: boolean;
  showOnline?: boolean;
  allowPieceSale?: boolean;
  piecesPerKg?: number;
  stockOperation?: 'set' | 'increment';
}

export function upsertRapidScannedProduct(
  input: RapidScanUpsertInput,
  existingProducts: Product[],
  categories: Category[]
): {
  nextProducts: Product[];
  product: Product;
  isUpdate: boolean;
} {
  const cleanBarcode = normalizeBarcodeScanInput(input.barcode || '').trim();
  const incomingAdditional = Array.isArray(input.additionalBarcodes)
    ? input.additionalBarcodes
    : [];
  const cleanName = (input.name || '').trim();
  const cleanSubtitle = (input.subtitle || '').trim();
  const cleanOrigin = (input.origin || '').trim();
  const cleanBadge = (input.badge || '').trim();
  const cleanDescription = (input.description || '').trim();

  const safeRetail = Math.max(0.01, Math.round(Number(input.retailPrice) * 100) / 100 || 1);
  const hasExplicitCost =
    typeof input.costPrice === 'number' &&
    Number.isFinite(input.costPrice) &&
    input.costPrice >= 0;
  const hasExplicitStock =
    typeof input.stockQty === 'number' &&
    Number.isFinite(input.stockQty) &&
    input.stockQty >= 0;
  const sellingMode: ProductSellingMode = input.sellingMode === 'weight' ? 'weight' : 'unit';
  const unitLabel = (input.unitLabel || 'قطعة').trim() || 'قطعة';
  const fallbackCategoryId = categories[0]?.id || 'cat-general';
  const resolvedCategoryId =
    categories.some((c) => c.id === input.categoryId) ? input.categoryId : fallbackCategoryId;

  const cleanId = (input.id || '').trim();
  const rawImgTrimmed = (input.image || '').trim();
  const cleanImage =
    rawImgTrimmed.startsWith('/') ||
    rawImgTrimmed.startsWith('http://') ||
    rawImgTrimmed.startsWith('https://') ||
    rawImgTrimmed.startsWith('data:image/')
      ? rawImgTrimmed
      : '';
  const existingIdx = existingProducts.findIndex((p) => {
    if (cleanId && p.id === cleanId) return true;
    if (cleanBarcode && productHasBarcode(p, cleanBarcode)) return true;
    if (incomingAdditional.some((extra) => productHasBarcode(p, extra))) return true;
    if (!cleanBarcode && cleanName && p.name.trim() === cleanName) return true;
    return false;
  });

  const buildWeights = (
    mode: ProductSellingMode,
    price: number,
    uLabel: string,
    include2000g = false,
    originalPrice?: number
  ) => {
    if (mode === 'unit') {
      return [
        {
          id: 'u-1',
          label: uLabel,
          weightGrams: 1000,
          grams: 1000,
          unitsCount: 1,
          price,
        },
      ];
    }
    return generateWeightsFromKiloPrice(price, originalPrice, include2000g);
  };

  if (existingIdx !== -1) {
    const prev = existingProducts[existingIdx];
    const prevCost =
      sellingMode === 'unit'
        ? prev.unitCost ?? prev.costPerKg
        : prev.costPerKg ?? prev.unitCost;
    const safeCost = hasExplicitCost
      ? Math.round(input.costPrice! * 100) / 100
      : typeof prevCost === 'number' && Number.isFinite(prevCost) && prevCost > 0
        ? prevCost
        : Math.round(safeRetail * 0.78 * 100) / 100;

    const prevStock =
      typeof prev.stockKg === 'number' && Number.isFinite(prev.stockKg) ? prev.stockKg : 0;
    const safeStockDelta = hasExplicitStock ? Math.round(input.stockQty! * 1000) / 1000 : 0;
    const nextStock =
      input.stockOperation === 'increment'
        ? Math.round((prevStock + safeStockDelta) * 1000) / 1000
        : hasExplicitStock
          ? safeStockDelta
          : prevStock;

    const had2kg =
      Boolean((prev as Product & { supports2kg?: boolean }).supports2kg) ||
      Boolean(prev.weights?.some((w) => (w.weightGrams || w.grams) === 2000));
    const prevKiloOriginal = prev.weights?.find(
      (w) => (w.weightGrams || w.grams) === 1000
    )?.originalPrice;

    const nextWarehouseStocks =
      prev.warehouseStocks && Object.keys(prev.warehouseStocks).length === 1
        ? { [Object.keys(prev.warehouseStocks)[0]]: nextStock }
        : prev.warehouseStocks;

    const nextPrimaryBarcode = prev.barcode || cleanBarcode || undefined;
    const mergedAdditional = sanitizeAdditionalBarcodes(
      nextPrimaryBarcode,
      [
        ...(prev.additionalBarcodes || []),
        ...(cleanBarcode && prev.barcode && cleanBarcode !== prev.barcode ? [cleanBarcode] : []),
        ...incomingAdditional,
      ],
      (prev.weights || []).map((w) => w.barcode)
    );

    const updated: Product = {
      ...prev,
      name: cleanName || prev.name,
      subtitle: cleanSubtitle || prev.subtitle,
      origin: cleanOrigin || prev.origin,
      ...(cleanBadge ? { badge: cleanBadge } : {}),
      ...(cleanDescription ? { description: cleanDescription } : {}),
      ...(cleanImage ? { image: cleanImage } : {}),
      barcode: nextPrimaryBarcode,
      additionalBarcodes: mergedAdditional.length > 0 ? mergedAdditional : undefined,
      ...(typeof input.pluCode === 'number' && Number.isFinite(input.pluCode) && input.pluCode > 0
        ? { pluCode: Math.round(input.pluCode) }
        : {}),
      categoryId: input.categoryId ? resolvedCategoryId : prev.categoryId,
      sellingMode,
      allowPieceSale:
        sellingMode === 'weight'
          ? input.allowPieceSale ?? prev.allowPieceSale
          : false,
      piecesPerKg:
        sellingMode === 'weight' &&
        (input.allowPieceSale ?? prev.allowPieceSale) &&
        Number(input.piecesPerKg ?? prev.piecesPerKg) > 0
          ? Number(input.piecesPerKg ?? prev.piecesPerKg)
          : undefined,
      unitLabel: sellingMode === 'unit' ? unitLabel : prev.unitLabel,
      unitPrice: sellingMode === 'unit' ? safeRetail : undefined,
      unitCost: sellingMode === 'unit' ? safeCost : undefined,
      pricePerKg: safeRetail,
      costPerKg: safeCost,
      weights: buildWeights(sellingMode, safeRetail, unitLabel, had2kg, prevKiloOriginal),
      stockKg: nextStock,
      warehouseStocks: nextWarehouseStocks,
      inStock: nextStock > 0,
      showInPos: input.showInPos ?? prev.showInPos ?? true,
      showOnline: input.showOnline ?? prev.showOnline ?? true,
    };

    const nextProducts = [...existingProducts];
    nextProducts[existingIdx] = updated;
    return { nextProducts, product: updated, isUpdate: true };
  }

  const safeCost = hasExplicitCost
    ? Math.round(input.costPrice! * 100) / 100
    : Math.round(safeRetail * 0.78 * 100) / 100;
  const safeStockInput = hasExplicitStock ? Math.round(input.stockQty! * 1000) / 1000 : 0;
  const createdAdditional = sanitizeAdditionalBarcodes(cleanBarcode || undefined, incomingAdditional);

  const newId = cleanId || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const created: Product = {
    id: newId,
    slug: makeProductSlug(cleanName || 'صنف-جديد', cleanBarcode),
    name: cleanName || `صنف ${cleanBarcode}`,
    subtitle: cleanSubtitle || (sellingMode === 'unit' ? `يباع بـ ${unitLabel}` : 'يباع بالوزن الطازج'),
    categoryId: resolvedCategoryId,
    description: cleanDescription || cleanName || `صنف مسجل بالباركود ${cleanBarcode}`,
    image: getSafeImageUrl(cleanImage || ''),
    origin: cleanOrigin || 'الفرع الرئيسي',
    ...(cleanBadge ? { badge: cleanBadge } : {}),
    nutritionalHighlight: 'جودة مضمونة',
    caloriesPer100g: 0,
    proteinPer100g: '0g',
    roastOptions: sellingMode === 'unit' ? [] : ['محمص مملح'],
    sellingMode,
    ...(sellingMode === 'weight' && input.allowPieceSale && Number(input.piecesPerKg) > 0
      ? { allowPieceSale: true, piecesPerKg: Number(input.piecesPerKg) }
      : {}),
    unitLabel: sellingMode === 'unit' ? unitLabel : undefined,
    unitPrice: sellingMode === 'unit' ? safeRetail : undefined,
    unitCost: sellingMode === 'unit' ? safeCost : undefined,
    pricePerKg: safeRetail,
    costPerKg: safeCost,
    weights: buildWeights(sellingMode, safeRetail, unitLabel),
    stockKg: safeStockInput,
    inStock: safeStockInput > 0,
    showInPos: input.showInPos ?? true,
    showOnline: input.showOnline ?? true,
    barcode: cleanBarcode || undefined,
    ...(createdAdditional.length > 0 ? { additionalBarcodes: createdAdditional } : {}),
    ...(typeof input.pluCode === 'number' && Number.isFinite(input.pluCode) && input.pluCode > 0
      ? { pluCode: Math.round(input.pluCode) }
      : {}),
    featured: false,
    rating: 5,
    reviewsCount: 0,
  };

  return {
    nextProducts: [created, ...existingProducts],
    product: created,
    isUpdate: false,
  };
}

/**
 * Exports all catalog products to an RFC-4180 UTF-8 BOM CSV string (used by tests & CSV fallback).
 */
export function generateCatalogProductsCsv(
  products: Product[],
  categories: Category[]
): string {
  const catMap = new Map(categories.map((c) => [c.id, formatCategoryName(c.name)]));
  const headerLine = CATALOG_CSV_HEADERS.map(escapeCsvField).join(',');
  const rows = (products || []).map((p) => {
    const unitMode = isUnitProduct(p);
    const retail = unitMode
      ? p.unitPrice ?? p.weights?.[0]?.price ?? p.pricePerKg ?? 0
      : p.pricePerKg ?? p.weights?.find((w) => (w.weightGrams || w.grams) === 1000)?.price ?? 0;
    const cost = unitMode ? p.unitCost ?? p.costPerKg ?? 0 : p.costPerKg ?? 0;
    const stock = typeof p.stockKg === 'number' ? p.stockKg : p.inStock ? 50 : 0;

    return [
      p.barcode || '',
      p.name,
      catMap.get(p.categoryId) || p.categoryId,
      unitMode ? 'قطعة' : 'وزن',
      retail,
      cost,
      stock,
      unitMode ? p.unitLabel || 'قطعة' : 'كجم',
      p.showInPos === false ? 'لا' : 'نعم',
      p.showOnline === false ? 'لا' : 'نعم',
      Array.isArray(p.additionalBarcodes) ? p.additionalBarcodes.join(' | ') : '',
      p.pluCode ? String(p.pluCode) : '',
      p.subtitle || '',
      p.origin || '',
      p.badge || '',
    ]
      .map(escapeCsvField)
      .join(',');
  });

  return '\uFEFF' + [headerLine, ...rows].join('\r\n');
}

export interface CatalogImportParseResult {
  mergedProducts: Product[];
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  skippedSampleCount: number;
  touchedProducts: Array<{ product: Product; isUpdate: boolean }>;
  warning?: string;
}

/**
 * Imports & merges a 2D spreadsheet row matrix (from either `.xlsx` or `.csv`)
 * into the existing product catalog with full basic details & original barcodes.
 */
export function parseCatalogProductsRows(
  rows: string[][],
  existingProducts: Product[],
  categories: Category[]
): CatalogImportParseResult {
  const nonEmptyRows = (rows || []).filter((r) => r.some((cell) => String(cell || '').trim().length > 0));
  if (nonEmptyRows.length === 0) {
    return {
      mergedProducts: existingProducts,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      skippedSampleCount: 0,
      touchedProducts: [],
      warning: 'الملف فارغ تماماً',
    };
  }
  if (nonEmptyRows.length < 2) {
    return {
      mergedProducts: existingProducts,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      skippedSampleCount: 0,
      touchedProducts: [],
      warning: 'الملف يحتوي على سطر عناوين فقط بدون بيانات أصناف',
    };
  }

  const headers = nonEmptyRows[0].map((h) => String(h || '').toLowerCase().trim());
  const findCol = (candidates: string[], fallbackIdx: number) => {
    for (const c of candidates) {
      const exactIdx = headers.findIndex((h) => h === c);
      if (exactIdx !== -1) return exactIdx;
    }
    for (const c of candidates) {
      const partialIdx = headers.findIndex((h) => h.includes(c));
      if (partialIdx !== -1) return partialIdx;
    }
    return fallbackIdx;
  };

  const colBarcode = findCol(['الباركود الأصلي', 'الباركود', 'باركود', 'barcode', 'كود', 'sku'], 0);
  const colName = findCol(['اسم الصنف', 'اسم المنتج', 'الصنف', 'اسم', 'name'], 1);
  const colCategory = findCol(['القسم', 'قسم', 'category', 'تصنيف'], 2);
  const colMode = findCol(['نوع البيع', 'طريقة البيع', 'selling_mode', 'mode', 'نوع'], 3);
  const colPrice = findCol(['سعر البيع', 'سعر بيع', 'retail_price', 'price', 'سعر الجمهور'], 4);
  const colCost = findCol(['سعر التكلفة', 'تكلفة', 'شراء', 'جملة', 'cost'], 5);
  const colStock = findCol(['الكمية / الرصيد', 'الرصيد المتاح', 'الكمية', 'رصيد', 'مخزون', 'كمية', 'stock', 'qty'], 6);
  const colUnit = findCol(['وحدة البيع', 'وحدة', 'unit'], 7);
  const colPos = findCol(['متاح كاشير', 'كاشير', 'pos'], 8);
  const colOnline = findCol(['متاح أونلاين', 'أونلاين', 'اونلاين', 'online'], 9);
  const colAdditionalBarcodes = findCol(
    ['الباركودات الإضافية', 'باركودات إضافية', 'باركود إضافي', 'additional_barcodes', 'additionalbarcodes', 'extra_barcodes'],
    -1
  );
  const colPlu = findCol(['رقم الميزان plu', 'plu', 'رقم الميزان', 'ميزان'], -1);
  const colSubtitle = findCol(['الوصف المختصر', 'وصف مختصر', 'subtitle'], -1);
  const colOrigin = findCol(['بلد المنشأ / الفرز', 'بلد المنشأ', 'المنشأ', 'origin'], -1);
  const colBadge = findCol(['الشارة المميزة', 'الشارة', 'شارة', 'badge'], -1);
  const colQrCode = findCol(['رمز qr', 'qr code', 'qrcode', 'كود qr'], -1);
  const colProductId = findCol(['معرف الصنف', 'product_id', 'productid'], -1);
  const colImage = findCol(['مسار الصورة', 'رابط الصورة', 'image'], -1);
  const colDescription = findCol(['الوصف التفصيلي', 'description'], -1);
  const colPiecesPerKg = findCol(['عدد القطع في الكيلو', 'قطع في الكيلو', 'pieces_per_kg', 'piecesperkg'], -1);

  let workingProducts = [...existingProducts];
  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let skippedSampleCount = 0;
  const touchedProducts: Array<{ product: Product; isUpdate: boolean }> = [];

  for (let r = 1; r < nonEmptyRows.length; r++) {
    const cols = nonEmptyRows[r];
    const rawName = String(cols[colName] || '').trim();
    if (/^مثال\s*[-:]/.test(rawName)) {
      skippedSampleCount++;
      continue;
    }

    const recoveredPrimaryCell = recoverBarcodeCellText(
      String(cols[colBarcode] || (colQrCode >= 0 ? cols[colQrCode] : '') || '')
    );
    const primaryBarcodeTokens = parseBarcodeInputTokens(recoveredPrimaryCell);
    const rawBarcode = primaryBarcodeTokens[0] || '';
    const extraFromPrimaryCol = primaryBarcodeTokens.slice(1);
    const extraFromAdditionalCol =
      colAdditionalBarcodes >= 0
        ? parseBarcodeInputTokens(String(cols[colAdditionalBarcodes] || ''))
        : [];
    const parsedAdditionalBarcodes = sanitizeAdditionalBarcodes(rawBarcode, [
      ...extraFromPrimaryCol,
      ...extraFromAdditionalCol,
    ]);

    const rawPriceStr = normalizeBarcodeScanInput(String(cols[colPrice] || ''))
      .replace(/,/g, '')
      .trim();
    const rawPrice = rawPriceStr ? Number(rawPriceStr) : NaN;

    if ((!rawName && !rawBarcode) || !Number.isFinite(rawPrice) || rawPrice <= 0) {
      skippedCount++;
      continue;
    }

    const rawCat = String(cols[colCategory] || '').trim();
    const normalizedRawCat = formatCategoryName(rawCat);
    const matchedCat = rawCat
      ? categories.find(
          (c) =>
            c.id === rawCat ||
            c.name.trim() === rawCat ||
            formatCategoryName(c.name) === normalizedRawCat ||
            c.name.includes(rawCat) ||
            formatCategoryName(c.name).includes(normalizedRawCat)
        ) || categories[0]
      : categories[0];

    const rawMode = String(cols[colMode] || '').trim().toLowerCase();
    const isDualWeightPiece =
      (rawMode.includes('وزن') || rawMode.includes('كيلو') || rawMode.includes('weight')) &&
      (rawMode.includes('قطعة') || rawMode.includes('قطعه') || rawMode.includes('piece'));
    const isExplicitUnit =
      !isDualWeightPiece &&
      (rawMode.includes('قطعة') ||
        rawMode.includes('قطعه') ||
        rawMode.includes('عبوة') ||
        rawMode.includes('عبوه') ||
        rawMode.includes('ماركت') ||
        rawMode === 'unit' ||
        rawMode === 'piece');
    const isWeight = isDualWeightPiece
      ? true
      : isExplicitUnit
        ? false
        : rawMode.includes('وزن') ||
          rawMode.includes('كيلو') ||
          rawMode === 'weight' ||
          (!rawMode && /^(20|21|22)\d{4}$/.test(rawBarcode));

    const rawCostStr = normalizeBarcodeScanInput(String(cols[colCost] || ''))
      .replace(/,/g, '')
      .trim();
    const parsedCost = rawCostStr !== '' ? Number(rawCostStr) : NaN;
    const resolvedCost =
      rawCostStr !== '' && Number.isFinite(parsedCost) && parsedCost >= 0 ? parsedCost : undefined;

    const rawStockStr = normalizeBarcodeScanInput(String(cols[colStock] || ''))
      .replace(/,/g, '')
      .trim();
    const parsedStock = rawStockStr !== '' ? Number(rawStockStr) : NaN;
    const resolvedStock =
      rawStockStr !== '' && Number.isFinite(parsedStock) && parsedStock >= 0 ? parsedStock : 0;

    const rawPluStr =
      colPlu >= 0 ? normalizeBarcodeScanInput(String(cols[colPlu] || '')).replace(/\D/g, '') : '';
    const parsedPlu = rawPluStr ? parseInt(rawPluStr, 10) : undefined;

    const rawUnit = String(cols[colUnit] || 'قطعة').trim();
    const rawPos = String(cols[colPos] || 'نعم').trim().toLowerCase();
    const rawOnline = String(cols[colOnline] || 'نعم').trim().toLowerCase();
    const rawSubtitle = colSubtitle >= 0 ? String(cols[colSubtitle] || '').trim() : '';
    const rawOrigin = colOrigin >= 0 ? String(cols[colOrigin] || '').trim() : '';
    const rawBadge = colBadge >= 0 ? String(cols[colBadge] || '').trim() : '';
    const rawProductId = colProductId >= 0 ? String(cols[colProductId] || '').trim() : '';
    const rawImage = colImage >= 0 ? String(cols[colImage] || '').trim() : '';
    const rawDescription = colDescription >= 0 ? String(cols[colDescription] || '').trim() : '';
    const rawPiecesStr =
      colPiecesPerKg >= 0
        ? normalizeBarcodeScanInput(String(cols[colPiecesPerKg] || '')).replace(/,/g, '').trim()
        : '';
    const parsedPiecesPerKg = rawPiecesStr ? Number(rawPiecesStr) : NaN;
    const hasPiecesPerKg = Number.isFinite(parsedPiecesPerKg) && parsedPiecesPerKg > 0;

    const res = upsertRapidScannedProduct(
      {
        ...(rawProductId ? { id: rawProductId } : {}),
        ...(rawImage ? { image: rawImage } : {}),
        ...(rawDescription ? { description: rawDescription } : {}),
        barcode: rawBarcode,
        ...(parsedAdditionalBarcodes.length > 0
          ? { additionalBarcodes: parsedAdditionalBarcodes }
          : {}),
        name: rawName,
        categoryId: matchedCat?.id || 'cat-general',
        sellingMode: isWeight ? 'weight' : 'unit',
        ...(isWeight && (isDualWeightPiece || hasPiecesPerKg) && hasPiecesPerKg
          ? { allowPieceSale: true, piecesPerKg: Math.round(parsedPiecesPerKg * 100) / 100 }
          : {}),
        retailPrice: rawPrice,
        costPrice: resolvedCost,
        stockQty: resolvedStock,
        unitLabel: isWeight ? 'كجم' : rawUnit || 'قطعة',
        ...(parsedPlu && Number.isFinite(parsedPlu) && parsedPlu > 0 ? { pluCode: parsedPlu } : {}),
        ...(rawSubtitle ? { subtitle: rawSubtitle } : {}),
        ...(rawOrigin ? { origin: rawOrigin } : {}),
        ...(rawBadge ? { badge: rawBadge } : {}),
        showInPos: !(rawPos === 'لا' || rawPos === 'false' || rawPos === '0' || rawPos === 'no'),
        showOnline: !(rawOnline === 'لا' || rawOnline === 'false' || rawOnline === '0' || rawOnline === 'no'),
        stockOperation: 'set',
      },
      workingProducts,
      categories
    );

    workingProducts = res.nextProducts;
    touchedProducts.push({ product: res.product, isUpdate: res.isUpdate });
    if (res.isUpdate) updatedCount++;
    else createdCount++;
  }

  return {
    mergedProducts: workingProducts,
    createdCount,
    updatedCount,
    skippedCount,
    skippedSampleCount,
    touchedProducts,
    ...(createdCount + updatedCount === 0
      ? {
          warning:
            skippedSampleCount > 0
              ? 'الملف يحتوي على أسطر الأمثلة فقط — أضف منتجاتك الحقيقية في التمبلت ثم أعد رفعه'
              : 'لم يتم العثور على أي سطر صالح للاستيراد — تأكد من أعمدة «اسم الصنف» و«سعر البيع»',
        }
      : {}),
  };
}

/**
 * Backward-compatible CSV text importer delegating directly to `parseCatalogProductsRows`.
 */
export function parseCatalogProductsCsv(
  csvText: string,
  existingProducts: Product[],
  categories: Category[]
): CatalogImportParseResult {
  const rows = parseRfc4180CsvToRows(csvText || '');
  return parseCatalogProductsRows(rows, existingProducts, categories);
}
