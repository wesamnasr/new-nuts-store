import type { Category, Product } from '@/types/store';
import { formatCategoryName } from '@/lib/defaults';
import { hasDualPieceSale, isUnitProduct } from '@/lib/pricing';
import {
  downloadExcelWorkbook,
  type ExcelCellInput,
  type ExcelSheetSpec,
} from '@/lib/excel-export';
import { resolveDefaultProductBarcode } from '@/lib/barcode-label-config';
import { CATALOG_CSV_HEADERS } from './catalog-csv';

/** Columns storing barcodes, PLU numbers, QR codes or IDs that Excel MUST keep as Text (`@`) */
export const CATALOG_TEXT_COLUMN_INDICES = [0, 10, 11];
export const CATALOG_FULL_EXPORT_TEXT_INDICES = [0, 10, 11, 15, 16, 17];

export const CATALOG_FULL_EXPORT_HEADERS = [
  ...CATALOG_CSV_HEADERS,
  'رمز QR الممسوح',
  'رابط QR المتجر',
  'معرف الصنف',
  'مسار الصورة',
  'الوصف التفصيلي',
  'عدد القطع في الكيلو',
] as const;

export function buildCatalogImportTemplateSheets(categories: Category[]): ExcelSheetSpec[] {
  const firstCat = formatCategoryName(categories[0]?.name || 'محمصة اللب والتسالي');
  const secondCat = formatCategoryName(categories[1]?.name || firstCat);

  const templateRows: ExcelCellInput[][] = [
    [...CATALOG_CSV_HEADERS],
    [
      '6223001234567',
      'مثال - احذف هذا السطر: نسكافيه جولد برطمان 100 جم',
      firstCat,
      'قطعة',
      185,
      142,
      24,
      'برطمان',
      'نعم',
      'نعم',
      '6223001234598',
      '',
      'قهوة سريعة التحضير مستوردة نخب أول',
      'مستورد',
      'جديد',
    ],
    [
      '6224001658044',
      'مثال - احذف هذا السطر: ذرة محمصة بالكاتشب (بالوزن)',
      secondCat,
      'وزن',
      180,
      127,
      15,
      'كجم',
      'نعم',
      'نعم',
      '',
      '45',
      'تحميص يومي طازج بقرمشة مثالية',
      'محمصة حفصة',
      'تحميص اليوم',
    ],
  ];

  const guideRows: ExcelCellInput[][] = [
    ['البند / العمود', 'الشرح والتعليمات', 'إلزامي؟'],
    ['الباركود', 'الباركود الأصلي المطبوع على العبوة (الخلية نصية لمنع تحوله لصيغة علمية)', 'مستحسن جداً'],
    ['اسم الصنف', 'الاسم التجاري للمنتج كما يظهر للعميل والكاشير', 'إلزامي'],
    ['القسم', 'انسخ اسم القسم بالضبط من قائمة الأقسام المتاحة بالأسفل', 'اختياري (يأخذ أول قسم افتراضياً)'],
    ['نوع البيع', 'اكتب «قطعة» للمنتجات بالعبوة/القطعة أو «وزن» للمنتجات بالكيلو والميزان', 'اختياري (افتراضي قطعة)'],
    ['سعر البيع', 'سعر بيع القطعة أو سعر الكيلو للجمهور بالجنيه المصري', 'إلزامي'],
    ['سعر التكلفة', 'سعر الجملة لحساب الأرباح — لو تركته فارغاً يُحسب 78% تلقائياً', 'اختياري'],
    ['الرصيد المتاح', 'الكمية الافتتاحية الموجودة في المحل (بالقطعة أو بالكيلو)', 'مستحسن'],
    ['وحدة البيع', 'مثال: قطعة، عبوة، علبة، كيس، برطمان، كجم', 'اختياري'],
    ['متاح كاشير / أونلاين', 'اكتب «نعم» أو «لا» لتحديد ظهور المنتج في الكاشير والمتجر', 'اختياري (افتراضي نعم)'],
    ['الباركودات الإضافية', 'لو للمنتج أكثر من باركود افصل بينهم بعلامة | (مثال: 6221... | 6222...)', 'اختياري'],
    ['رقم الميزان PLU', 'رقم الصنف على الميزان الإلكتروني (لأصناف الوزن فقط)', 'اختياري'],
    ['ملاحظة هامة', 'سطرا المثال اللذان يبدآن بـ «مثال -» يتم تخطيهما تلقائياً عند الاستيراد حتى لو نسيت حذفهما.', 'معلومة'],
    [],
    ['الأقسام المسجلة حالياً في النظام (انسخ الاسم كما هو)', 'معرف القسم', ''],
    ...(categories || []).map((c) => [formatCategoryName(c.name), c.id, '']),
  ];

  return [
    {
      name: 'تمبلت منتجات جديدة',
      rows: templateRows,
      textColumnIndices: CATALOG_TEXT_COLUMN_INDICES,
    },
    {
      name: 'الأقسام ودليل الملء',
      rows: guideRows,
      textColumnIndices: [1],
    },
  ];
}

export function buildCatalogExportSheets(
  products: Product[],
  categories: Category[]
): ExcelSheetSpec[] {
  const catMap = new Map(categories.map((c) => [c.id, formatCategoryName(c.name)]));
  const rows: ExcelCellInput[][] = [
    [...CATALOG_FULL_EXPORT_HEADERS],
    ...(products || []).map((p) => {
      const unitMode = isUnitProduct(p);
      const retail = unitMode
        ? p.unitPrice ?? p.weights?.[0]?.price ?? p.pricePerKg ?? 0
        : p.pricePerKg ?? p.weights?.find((w) => (w.weightGrams || w.grams) === 1000)?.price ?? 0;
      const cost = unitMode ? p.unitCost ?? p.costPerKg ?? 0 : p.costPerKg ?? 0;
      const stock = typeof p.stockKg === 'number' ? p.stockKg : p.inStock ? 50 : 0;
      const resolvedBc = resolveDefaultProductBarcode(p).barcode;
      const qrScanPayload = resolvedBc || p.slug || p.id;
      const qrStoreUrl = p.slug ? `https://hafsahnuts.com/product/${p.slug}` : '';

      return [
        resolvedBc,
        p.name,
        catMap.get(p.categoryId) || p.categoryId,
        unitMode ? 'قطعة' : hasDualPieceSale(p) ? 'وزن + قطعة' : 'وزن',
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
        qrScanPayload,
        qrStoreUrl,
        p.id,
        p.image || '',
        p.description || '',
        hasDualPieceSale(p) && p.piecesPerKg ? p.piecesPerKg : '',
      ];
    }),
  ];

  const categoriesSheetRows: ExcelCellInput[][] = [
    ['اسم القسم', 'معرف القسم'],
    ...(categories || []).map((c) => [formatCategoryName(c.name), c.id]),
  ];

  return [
    {
      name: 'كتالوج المنتجات',
      rows,
      textColumnIndices: CATALOG_FULL_EXPORT_TEXT_INDICES,
    },
    {
      name: 'الأقسام المتاحة',
      rows: categoriesSheetRows,
      textColumnIndices: [1],
    },
  ];
}

export function downloadCatalogImportTemplate(categories: Category[]): void {
  downloadExcelWorkbook(
    buildCatalogImportTemplateSheets(categories),
    'hafsa-new-products-template.xlsx'
  );
}

export function downloadCatalogExportWorkbook(products: Product[], categories: Category[]): void {
  const dateStr = new Date().toISOString().split('T')[0];
  downloadExcelWorkbook(
    buildCatalogExportSheets(products, categories),
    `hafsa-catalog-products-${dateStr}.xlsx`
  );
}
