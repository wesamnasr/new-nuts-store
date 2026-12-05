import { Product } from '@/types/store';
import { escapeCsvField } from '@/lib/csv';
import { downloadCsvAsExcelXlsx } from '@/lib/excel-export';
import { getProductBarcode, isUnitProduct } from '@/lib/pricing';

/**
 * Standard headers for retail electronic barcode scales
 * (e.g. U-POS, Rongta, Cas, Aclas, Bizerba, DIGI)
 */
export const SCALE_PLU_HEADERS = [
  'PLU',
  'الكود',
  'اسم الصنف',
  'القسم',
  'سعر الكيلو',
  'نوع الصنف',
  'بادئة الباركود',
  'مدة الصلاحية',
  'الزر السريع',
] as const;

/**
 * Resolves a deterministic, stable numeric PLU code for a scale-enabled product
 * (never shifts when other products are added, removed, or reordered).
 */
export function resolveStablePluNumber(product: Product, fallbackIdx = 0): number {
  if (typeof product.pluCode === 'number' && Number.isFinite(product.pluCode) && product.pluCode > 0) {
    return Math.round(product.pluCode);
  }
  const digits = String(product.barcode || '').replace(/\D/g, '');
  if (/^2\d\d{4,5}$/.test(digits)) {
    const parsed = parseInt(digits.slice(2), 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (/^\d{1,5}$/.test(digits)) {
    const parsed = parseInt(digits, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallbackIdx + 1;
}

/**
 * True when a unit product is explicitly configured for scale piece-mode printing (prefix 29, e.g., honey jars).
 */
function isScalePieceUnitProduct(product: Product): boolean {
  if (!isUnitProduct(product) || product.showInPos === false) return false;
  if (typeof product.pluCode !== 'number' || product.pluCode <= 0) return false;
  const digits = String(product.barcode || '').replace(/\D/g, '');
  return /^29\d{4,5}$/.test(digits);
}

/**
 * Generates an Electronic Scale PLU CSV file with UTF-8 BOM (\uFEFF)
 * compatible with U-POS, Cas, Rongta, Aclas, and Arabic Excel scale sync software.
 * Includes weighted POS products (prefix 20) + scale-configured unit items (prefix 29), sorted by PLU.
 */
export function generateScalePluCsv(products: Product[]): string {
  const BOM = '\uFEFF';

  const scaleProducts = (products || []).filter(
    (p) =>
      p.showInPos !== false &&
      (p.sellingMode !== 'unit' || isScalePieceUnitProduct(p))
  );

  const usedPlus = new Set<number>();
  const enriched = scaleProducts
    .map((p, idx) => ({
      product: p,
      origIdx: idx,
      preferredPlu: resolveStablePluNumber(p, idx),
    }))
    .sort((a, b) => a.preferredPlu - b.preferredPlu);

  const rows = enriched.map(({ product: p, origIdx, preferredPlu }) => {
    let pluNumber = preferredPlu;
    while (usedPlus.has(pluNumber)) {
      pluNumber += 1;
    }
    usedPlus.add(pluNumber);

    const unitMode = isUnitProduct(p);
    const barcode = getProductBarcode(p, origIdx);
    const unitOrKiloPrice = unitMode
      ? p.unitPrice || p.pricePerKg || p.weights?.[0]?.price || 0
      : p.pricePerKg || (p.weights && p.weights[0] ? p.weights[0].price : 0);
    const department = p.subCategoryName || p.categoryId || 'عام';
    const itemType = unitMode ? 'قطعة' : 'وزن';
    const barcodePrefix = unitMode ? '29' : '20';
    const shelfLifeDays = unitMode ? 365 : 90;
    const hotKey = pluNumber <= 112 ? pluNumber : '';

    return [
      escapeCsvField(pluNumber),
      escapeCsvField(barcode),
      escapeCsvField(p.name),
      escapeCsvField(department),
      escapeCsvField(unitOrKiloPrice),
      escapeCsvField(itemType),
      escapeCsvField(barcodePrefix),
      escapeCsvField(shelfLifeDays),
      escapeCsvField(hotKey),
    ].join(',');
  });

  return BOM + [SCALE_PLU_HEADERS.map(escapeCsvField).join(','), ...rows].join('\r\n');
}

/**
 * Triggers a browser download of the Scale PLU sheet as a real multi-column Excel (.xlsx) workbook.
 */
export function downloadScalePluCsv(
  products: Product[],
  filename = 'hafsa-roastery-scale-plu.xlsx'
): void {
  const csv = generateScalePluCsv(products);
  downloadCsvAsExcelXlsx(csv, filename, 'أكواد الميزان PLU', [0, 1]);
}
