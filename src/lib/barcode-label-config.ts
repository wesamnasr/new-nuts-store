import type {
  BarcodeLabelConfig,
  BarcodeLabelPresetSize,
  BarcodeLabelTheme,
  Category,
  Product,
  StoreSettings,
} from '@/core/domain/types';
import { formatCategoryName } from '@/lib/defaults';
import {
  getProductStockUnitLabel,
  isUnitProduct,
  normalizeBarcodeScanInput,
} from '@/lib/pricing';

export interface BarcodeLabelSizePresetMeta {
  id: BarcodeLabelPresetSize;
  label: string;
  description: string;
  widthMm: number;
  heightMm: number;
}

export const BARCODE_LABEL_SIZE_PRESETS: ReadonlyArray<BarcodeLabelSizePresetMeta> = [
  {
    id: '38x25',
    label: '38 × 25 مم',
    description: 'صغير قياسي للمكسرات والعبوات الصغيرة',
    widthMm: 38,
    heightMm: 25,
  },
  {
    id: '40x30',
    label: '40 × 30 مم',
    description: 'متوسط قياسي للملصقات الحرارية',
    widthMm: 40,
    heightMm: 30,
  },
  {
    id: '50x25',
    label: '50 × 25 مم',
    description: 'عريض منخفض للبرطمانات والعلب',
    widthMm: 50,
    heightMm: 25,
  },
  {
    id: '50x30',
    label: '50 × 30 مم',
    description: 'المقاس القياسي الأكثر استخداماً (الافتراضي)',
    widthMm: 50,
    heightMm: 30,
  },
  {
    id: '58x40',
    label: '58 × 40 مم',
    description: 'كبير لملصقات البن والميزان والتفاصيل الكاملة',
    widthMm: 58,
    heightMm: 40,
  },
  {
    id: 'custom',
    label: 'مقاس مخصص',
    description: 'تحديد العرض والارتفاع بالملليمتر يدوياً',
    widthMm: 50,
    heightMm: 30,
  },
];

export interface BarcodeLabelThemeMeta {
  id: BarcodeLabelTheme;
  label: string;
  description: string;
}

export const BARCODE_LABEL_THEMES: ReadonlyArray<BarcodeLabelThemeMeta> = [
  {
    id: 'hafsa_royal',
    label: 'حفصة الملكي',
    description: 'هوية محمصة حفصة الفاخرة مع ترويسة داكنة ولمسة ذهبية',
  },
  {
    id: 'classic_thermal',
    label: 'حراري كلاسيكي',
    description: 'أبيض وأسود عالي التباين مناسب لطابعات الباركود الحرارية',
  },
  {
    id: 'modern_minimal',
    label: 'عصري نظيف',
    description: 'تصميم هادئ بمساحات واضحة وسعر بارز',
  },
  {
    id: 'gold_border',
    label: 'إطار ذهبي فاخر',
    description: 'إطار ذهبي أنيق للهدايا وعبوات الضيافة',
  },
];

export const DEFAULT_BARCODE_LABEL_CONFIG: Required<BarcodeLabelConfig> = {
  sizePreset: '50x30',
  widthMm: 50,
  heightMm: 30,
  theme: 'hafsa_royal',
  defaultOutputMode: 'thermal_roll',
  defaultCopies: 1,
  a4Columns: 3,
  a4GapMm: 4,
  showStoreName: true,
  customStoreName: 'محمصة حفصة',
  showStoreTagline: false,
  storeTagline: 'بن محمص طازج ومكسرات فاخرة',
  showProductName: true,
  showCategory: false,
  showPrice: true,
  showUnitOrWeight: true,
  showBarcodeNumber: true,
  showPluBadge: true,
  showProductionDate: false,
  showExpiryDate: false,
  defaultShelfLifeDays: 180,
  showBorder: true,
  borderStyle: 'solid',
  barcodeHeightMm: 10,
  fontScale: 1,
  showFooterNote: false,
  footerNote: 'طازج يومياً - يحفظ في مكان جاف وبارد',
  showQrCode: false,
};

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function getResolvedBarcodeLabelConfig(
  settings?: Partial<StoreSettings> | null
): Required<BarcodeLabelConfig> {
  const raw = settings?.barcodeLabelConfig || {};
  const validPreset = BARCODE_LABEL_SIZE_PRESETS.find((p) => p.id === raw.sizePreset);
  const sizePreset: BarcodeLabelPresetSize = validPreset
    ? validPreset.id
    : DEFAULT_BARCODE_LABEL_CONFIG.sizePreset;

  const presetDims =
    sizePreset !== 'custom' && validPreset
      ? { widthMm: validPreset.widthMm, heightMm: validPreset.heightMm }
      : {
          widthMm: clampNumber(raw.widthMm, DEFAULT_BARCODE_LABEL_CONFIG.widthMm, 25, 100),
          heightMm: clampNumber(raw.heightMm, DEFAULT_BARCODE_LABEL_CONFIG.heightMm, 15, 80),
        };

  const validTheme = BARCODE_LABEL_THEMES.some((t) => t.id === raw.theme)
    ? (raw.theme as BarcodeLabelTheme)
    : DEFAULT_BARCODE_LABEL_CONFIG.theme;

  const borderStyle =
    raw.borderStyle === 'dashed' || raw.borderStyle === 'double' || raw.borderStyle === 'solid'
      ? raw.borderStyle
      : DEFAULT_BARCODE_LABEL_CONFIG.borderStyle;

  const defaultOutputMode =
    raw.defaultOutputMode === 'a4_grid' || raw.defaultOutputMode === 'thermal_roll'
      ? raw.defaultOutputMode
      : DEFAULT_BARCODE_LABEL_CONFIG.defaultOutputMode;

  const fallbackStoreName =
    (typeof settings?.storeName === 'string' && settings.storeName.trim()) ||
    DEFAULT_BARCODE_LABEL_CONFIG.customStoreName;

  return {
    sizePreset,
    widthMm: presetDims.widthMm,
    heightMm: presetDims.heightMm,
    theme: validTheme,
    defaultOutputMode,
    defaultCopies: Math.round(
      clampNumber(raw.defaultCopies, DEFAULT_BARCODE_LABEL_CONFIG.defaultCopies, 1, 200)
    ),
    a4Columns: Math.round(
      clampNumber(raw.a4Columns, DEFAULT_BARCODE_LABEL_CONFIG.a4Columns, 2, 5)
    ),
    a4GapMm: Math.round(
      clampNumber(raw.a4GapMm, DEFAULT_BARCODE_LABEL_CONFIG.a4GapMm, 1, 10) * 10
    ) / 10,
    showStoreName: raw.showStoreName ?? DEFAULT_BARCODE_LABEL_CONFIG.showStoreName,
    customStoreName:
      typeof raw.customStoreName === 'string'
        ? raw.customStoreName
        : fallbackStoreName,
    showStoreTagline: raw.showStoreTagline ?? DEFAULT_BARCODE_LABEL_CONFIG.showStoreTagline,
    storeTagline:
      typeof raw.storeTagline === 'string'
        ? raw.storeTagline
        : DEFAULT_BARCODE_LABEL_CONFIG.storeTagline,
    showProductName: raw.showProductName ?? DEFAULT_BARCODE_LABEL_CONFIG.showProductName,
    showCategory: raw.showCategory ?? DEFAULT_BARCODE_LABEL_CONFIG.showCategory,
    showPrice: raw.showPrice ?? DEFAULT_BARCODE_LABEL_CONFIG.showPrice,
    showUnitOrWeight: raw.showUnitOrWeight ?? DEFAULT_BARCODE_LABEL_CONFIG.showUnitOrWeight,
    showBarcodeNumber: raw.showBarcodeNumber ?? DEFAULT_BARCODE_LABEL_CONFIG.showBarcodeNumber,
    showPluBadge: raw.showPluBadge ?? DEFAULT_BARCODE_LABEL_CONFIG.showPluBadge,
    showProductionDate:
      raw.showProductionDate ?? DEFAULT_BARCODE_LABEL_CONFIG.showProductionDate,
    showExpiryDate: raw.showExpiryDate ?? DEFAULT_BARCODE_LABEL_CONFIG.showExpiryDate,
    defaultShelfLifeDays: Math.round(
      clampNumber(
        raw.defaultShelfLifeDays,
        DEFAULT_BARCODE_LABEL_CONFIG.defaultShelfLifeDays,
        1,
        1095
      )
    ),
    showBorder: raw.showBorder ?? DEFAULT_BARCODE_LABEL_CONFIG.showBorder,
    borderStyle,
    barcodeHeightMm: clampNumber(
      raw.barcodeHeightMm,
      DEFAULT_BARCODE_LABEL_CONFIG.barcodeHeightMm,
      5,
      25
    ),
    fontScale:
      Math.round(clampNumber(raw.fontScale, DEFAULT_BARCODE_LABEL_CONFIG.fontScale, 0.75, 1.35) * 100) /
      100,
    showFooterNote: raw.showFooterNote ?? DEFAULT_BARCODE_LABEL_CONFIG.showFooterNote,
    footerNote:
      typeof raw.footerNote === 'string'
        ? raw.footerNote
        : DEFAULT_BARCODE_LABEL_CONFIG.footerNote,
    showQrCode: raw.showQrCode ?? DEFAULT_BARCODE_LABEL_CONFIG.showQrCode,
  };
}

export interface BarcodeLabelPrintItem {
  productId: string;
  productName: string;
  categoryName?: string;
  barcodeValue: string;
  price: number;
  currencySymbol: string;
  unitOrWeightLabel?: string;
  pluCode?: number;
  productionDate?: string;
  expiryDate?: string;
  copies: number;
  qrValue?: string;
}

export function resolveDefaultProductBarcode(product: Product): {
  barcode: string;
  isFallback: boolean;
} {
  const primary = normalizeBarcodeScanInput(product.barcode || '').trim();
  if (primary) {
    return { barcode: primary, isFallback: false };
  }
  if (Array.isArray(product.additionalBarcodes)) {
    for (const extra of product.additionalBarcodes) {
      const cleaned = normalizeBarcodeScanInput(extra || '').trim();
      if (cleaned) {
        return { barcode: cleaned, isFallback: false };
      }
    }
  }
  if (typeof product.pluCode === 'number' && Number.isFinite(product.pluCode) && product.pluCode > 0) {
    const basePrefix = isUnitProduct(product) ? 290000 : 200000;
    const code = String(basePrefix + Math.trunc(product.pluCode));
    return { barcode: code, isFallback: true };
  }
  const cleanId = product.id.replace(/[^A-Za-z0-9]/g, '').slice(-6).toUpperCase() || '000001';
  return { barcode: `HF${cleanId}`, isFallback: true };
}

export function formatBarcodeDateDisplay(isoDate?: string): string {
  if (!isoDate) return '';
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return trimmed;
}

export function computeDefaultDates(shelfLifeDays = 180): {
  productionDate: string;
  expiryDate: string;
} {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const prod = `${yyyy}-${mm}-${dd}`;

  const exp = new Date(now.getTime());
  exp.setDate(exp.getDate() + Math.max(1, Math.round(shelfLifeDays)));
  const expStr = `${exp.getFullYear()}-${String(exp.getMonth() + 1).padStart(2, '0')}-${String(
    exp.getDate()
  ).padStart(2, '0')}`;

  return { productionDate: prod, expiryDate: expStr };
}

export function buildBarcodeLabelItemFromProduct(
  product: Product,
  opts: {
    categories?: Category[];
    currencySymbol?: string;
    selectedWeightId?: string;
    customBarcode?: string;
    customPrice?: number;
    customWeightLabel?: string;
    productionDate?: string;
    expiryDate?: string;
    copies?: number;
  } = {}
): BarcodeLabelPrintItem {
  const unitMode = isUnitProduct(product);
  const stockUnit = getProductStockUnitLabel(product);
  const weights = Array.isArray(product.weights) ? product.weights : [];
  const chosenWeight =
    (opts.selectedWeightId && weights.find((w) => w.id === opts.selectedWeightId)) ||
    weights.find((w) => w.grams === 1000) ||
    weights[0];

  const basePrice = unitMode
    ? product.unitPrice ?? chosenWeight?.price ?? product.pricePerKg ?? 0
    : chosenWeight?.price ?? product.pricePerKg ?? 0;

  const defaultWeightLabel = unitMode
    ? stockUnit || 'قطعة'
    : chosenWeight?.label || (product.pricePerKg ? '1 كيلو' : '');

  const resolvedBc = opts.customBarcode?.trim()
    ? normalizeBarcodeScanInput(opts.customBarcode).trim()
    : resolveDefaultProductBarcode(product).barcode;

  const rawCategory = opts.categories?.find((c) => c.id === product.categoryId)?.name || '';

  return {
    productId: product.id,
    productName: product.name,
    categoryName: rawCategory ? formatCategoryName(rawCategory) : undefined,
    barcodeValue: resolvedBc || 'HF000001',
    price:
      typeof opts.customPrice === 'number' && Number.isFinite(opts.customPrice) && opts.customPrice >= 0
        ? opts.customPrice
        : Math.max(0, Math.round(basePrice * 100) / 100),
    currencySymbol: opts.currencySymbol || 'ج.م',
    unitOrWeightLabel:
      opts.customWeightLabel !== undefined ? opts.customWeightLabel : defaultWeightLabel,
    pluCode: typeof product.pluCode === 'number' ? product.pluCode : undefined,
    productionDate: opts.productionDate,
    expiryDate: opts.expiryDate,
    copies: Math.max(1, Math.min(200, Math.round(opts.copies ?? 1))),
    qrValue: resolvedBc || product.slug || product.id,
  };
}
