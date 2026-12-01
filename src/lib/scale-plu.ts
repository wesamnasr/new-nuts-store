import { Product } from '@/types/store';
import { escapeCsvField } from '@/lib/csv';
import { getProductBarcode } from '@/lib/pricing';

/**
 * Standard headers for retail electronic barcode scales
 * (e.g. Rongta, Cas, Aclas, Bizerba, DIGI)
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
 * Resolves a deterministic, stable numeric PLU code for a weighted product
 * (never shifts when other products are added, removed, or reordered).
 */
export function resolveStablePluNumber(product: Product, fallbackIdx = 0): number {
  if (typeof product.pluCode === 'number' && Number.isFinite(product.pluCode) && product.pluCode > 0) {
    return Math.round(product.pluCode);
  }
  const digits = String(product.barcode || '').replace(/\D/g, '');
  if (/^(20|21|22)\d{4,5}$/.test(digits)) {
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
 * Generates an Electronic Scale PLU CSV file with UTF-8 BOM (\uFEFF)
 * compatible with Cas, Rongta, Aclas, and Arabic Excel scale sync software.
 */
export function generateScalePluCsv(products: Product[]): string {
  const BOM = '\uFEFF';

  // Include products that are sold by weight and enabled in POS
  const weightedProducts = (products || []).filter(
    (p) => p.showInPos !== false && p.sellingMode !== 'unit'
  );

  const usedPlus = new Set<number>();
  const rows = weightedProducts.map((p, idx) => {
    let pluNumber = resolveStablePluNumber(p, idx);
    while (usedPlus.has(pluNumber)) {
      pluNumber += 1;
    }
    usedPlus.add(pluNumber);
    const barcode = getProductBarcode(p, idx);
    const pricePerKg = p.pricePerKg || (p.weights && p.weights[0] ? p.weights[0].price : 0);
    const department = p.subCategoryName || p.categoryId || 'عام';
    const itemType = 'وزن'; // Sold by weight
    const barcodePrefix = '20'; // Standard retail weight barcode prefix
    const shelfLifeDays = 90;
    const hotKey = pluNumber <= 112 ? pluNumber : '';

    return [
      escapeCsvField(pluNumber),
      escapeCsvField(barcode),
      escapeCsvField(p.name),
      escapeCsvField(department),
      escapeCsvField(pricePerKg),
      escapeCsvField(itemType),
      escapeCsvField(barcodePrefix),
      escapeCsvField(shelfLifeDays),
      escapeCsvField(hotKey),
    ].join(',');
  });

  return BOM + [SCALE_PLU_HEADERS.map(escapeCsvField).join(','), ...rows].join('\r\n');
}

/**
 * Triggers a browser download of the Scale PLU CSV.
 */
export function downloadScalePluCsv(
  products: Product[],
  filename = 'hafsa-roastery-scale-plu.csv'
): void {
  if (typeof window === 'undefined') return;
  const csv = generateScalePluCsv(products);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
