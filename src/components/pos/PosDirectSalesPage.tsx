'use client';

import React, { useState, useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Coffee,
  Gift,
  Image as ImageIcon,
  ImageOff,
  Package,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import {
  CartItem,
  Category,
  PrepMethodOption,
  Product,
  ProductAddonOption,
  WeightVariant,
} from '@/types/store';
import {
  calculatePosItemByAmountEgp,
  calculatePosItemByGrams,
  getCalculatedPieceCost,
  getCalculatedPiecePrice,
  getPieceWeightGrams,
  getProductBarcode,
  getProductStockUnitLabel,
  getResolvedProductWeights,
  hasDualPieceSale,
  isUnitProduct,
  normalizeBarcodeScanInput,
  productMatchesBarcodeQuery,
} from '@/lib/pricing';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import { StickerPreviewData } from '@/components/SupermarketReceiptModal';
import ScaleProductSearchSelect from '@/features/pos/ScaleProductSearchSelect';

interface PosDirectSalesPageProps {
  products: Product[];
  categories: Category[];
  canSeeProfits: boolean;
  onAddPosItem: (item: CartItem) => void;
  onPrintSticker: (sticker: StickerPreviewData) => void;
  showToast: (title: string, subtitle?: string) => void;
  playCashierBeep: (freq?: number, duration?: number) => void;
  selectedCategoryId?: string;
  onSelectCategoryId?: (catId: string) => void;
  enableWeightScale?: boolean;
  currencySymbol?: string;
  prepMethods?: PrepMethodOption[];
  productAddons?: ProductAddonOption[];
  canAddProduct?: boolean;
  onOpenQuickAddProduct?: () => void;
  allowOutOfStockSale?: boolean;
  salesMode?: 'products' | 'boxes' | 'coffee_blend';
  onSelectSalesMode?: (mode: 'products' | 'boxes' | 'coffee_blend') => void;
  enableCustomBoxes?: boolean;
  enableCoffeeBlender?: boolean;
  boxesLabel?: string;
  coffeeLabel?: string;
  boxesViewSlot?: React.ReactNode;
  coffeeViewSlot?: React.ReactNode;
}

const LOW_STOCK_THRESHOLD_KG = 5;

const UNIFIED_WEIGHT_MODES = [
  { id: '125' as const, grams: 125, label: 'ثمن', short: '125 جم' },
  { id: '250' as const, grams: 250, label: 'ربع', short: '250 جم' },
  { id: '500' as const, grams: 500, label: 'نصف', short: '500 جم' },
  { id: '1000' as const, grams: 1000, label: 'كيلو', short: '1 كجم' },
  { id: 'custom' as const, grams: 0, label: 'ميزان حر', short: 'مبلغ / جم' },
];

type ActiveWeightModeId = (typeof UNIFIED_WEIGHT_MODES)[number]['id'];
type SellingTypeFilter = 'all' | 'weight' | 'unit' | 'low_stock';

const fmtNum = (val: number) =>
  Number.isFinite(val) ? Number(Math.round(val * 100) / 100).toLocaleString('en-US') : '0';

// Disciplined 6-Category Muscle-Memory Color Accents (Square POS / UX Constitution Standard)
function getCategoryAccentColor(categoryId?: string, categoryName?: string): {
  bar: string;
  dot: string;
} {
  const id = (categoryId || '').toLowerCase();
  const name = (categoryName || '').toLowerCase();
  if (id.includes('box') || name.includes('بوكس') || name.includes('هدايا')) {
    return { bar: 'bg-violet-600', dot: 'bg-violet-600' };
  }
  if (id.includes('coffee') || name.includes('بن') || name.includes('قهوة') || name.includes('إسبريسو')) {
    return { bar: 'bg-amber-900', dot: 'bg-amber-900' };
  }
  if (id.includes('honey') || id.includes('date') || id.includes('spice') || name.includes('عسل') || name.includes('تمر') || name.includes('عطارة')) {
    return { bar: 'bg-amber-500', dot: 'bg-amber-500' };
  }
  if (id.includes('offer') || id.includes('promo') || name.includes('عرض') || name.includes('عروض')) {
    return { bar: 'bg-rose-600', dot: 'bg-rose-600' };
  }
  if (id.includes('cup') || id.includes('snack') || id.includes('candy') || name.includes('كاندي') || name.includes('كوبا') || name.includes('تسالي')) {
    return { bar: 'bg-sky-600', dot: 'bg-sky-600' };
  }
  return { bar: 'bg-emerald-600', dot: 'bg-emerald-600' };
}

export default function PosDirectSalesPage({
  products,
  categories,
  onAddPosItem,
  onPrintSticker,
  showToast,
  playCashierBeep,
  selectedCategoryId: externalCategoryId,
  onSelectCategoryId,
  enableWeightScale = true,
  currencySymbol = 'ج.م',
  prepMethods = [],
  productAddons = [],
  canAddProduct = false,
  onOpenQuickAddProduct,
  allowOutOfStockSale = true,
  salesMode = 'products',
  onSelectSalesMode,
  enableCustomBoxes = false,
  enableCoffeeBlender = false,
  boxesLabel = 'البوكسات',
  coffeeLabel = 'توليف البن',
  boxesViewSlot,
  coffeeViewSlot,
}: PosDirectSalesPageProps) {
  const isProductsMode = salesMode === 'products';
  const showSpecialModules = enableCustomBoxes || enableCoffeeBlender;
  const weightProducts = useMemo(() => products.filter((p) => !isUnitProduct(p)), [products]);
  const unitProductsCount = useMemo(() => products.filter((p) => isUnitProduct(p)).length, [products]);

  const [internalCategoryId, setInternalCategoryId] = useState<string>('all');
  const selectedCategoryId = externalCategoryId ?? internalCategoryId;
  const setSelectedCategoryId = (catId: string) => {
    setInternalCategoryId(catId);
    onSelectCategoryId?.(catId);
  };

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sellingTypeFilter, setSellingTypeFilter] = useState<SellingTypeFilter>('all');
  const [activeWeightMode, setActiveWeightMode] = useState<ActiveWeightModeId>('250');
  const [showThumbnails, setShowThumbnails] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('hafsa_pos_show_thumbnails_v1');
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch {}
    return true;
  });

  const toggleShowThumbnails = () => {
    setShowThumbnails((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('hafsa_pos_show_thumbnails_v1', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const productIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p, idx) => map.set(p.id, idx));
    return map;
  }, [products]);

  const categoryByIdMap = useMemo(() => {
    const map = new Map<string, Category>();
    categories.forEach((c) => map.set(c.id, c));
    return map;
  }, [categories]);

  // Per-product remembered roast (when customized)
  const [cardRoasts, setCardRoasts] = useState<Record<string, string>>({});

  // On-Demand Custom Scale / Roast / Sell-by-Amount / Sell-by-Pieces Modal State
  const [scaleModalProduct, setScaleModalProduct] = useState<Product | null>(null);
  const [scaleMode, setScaleMode] = useState<'by_amount_egp' | 'by_grams' | 'by_pieces'>('by_amount_egp');
  const [scaleGramsInput, setScaleGramsInput] = useState<string>('250');
  const [scaleTargetEgpInput, setScaleTargetEgpInput] = useState<string>('50');
  const [scalePiecesInput, setScalePiecesInput] = useState<string>('1');
  const [scaleRoast, setScaleRoast] = useState<string>('');
  const [scaleWorkerNotes, setScaleWorkerNotes] = useState<string>('');
  const [scaleSelectedAddons, setScaleSelectedAddons] = useState<ProductAddonOption[]>([]);

  const parseNumericDraft = (raw: string): number => {
    const clean = normalizeBarcodeScanInput(raw).replace(/[٫,]/g, '.').trim();
    if (!clean) return NaN;
    return Number(clean);
  };
  const parsedScaleGrams = parseNumericDraft(scaleGramsInput);
  const parsedScaleTargetEgp = parseNumericDraft(scaleTargetEgpInput);
  const parsedScalePieces = parseNumericDraft(scalePiecesInput);
  const isScaleGramsValid = Number.isFinite(parsedScaleGrams) && parsedScaleGrams > 0;
  const isScaleAmountValid = Number.isFinite(parsedScaleTargetEgp) && parsedScaleTargetEgp > 0;
  const isScalePiecesValid = Number.isFinite(parsedScalePieces) && parsedScalePieces >= 1;
  const scaleGrams = isScaleGramsValid ? Math.round(parsedScaleGrams) : 0;
  const scaleTargetEgp = isScaleAmountValid ? Math.round(parsedScaleTargetEgp * 100) / 100 : 0;
  const scalePieces = isScalePiecesValid ? Math.max(1, Math.round(parsedScalePieces)) : 0;
  const isScaleInputValid =
    scaleMode === 'by_pieces'
      ? isScalePiecesValid
      : scaleMode === 'by_amount_egp'
        ? isScaleAmountValid
        : isScaleGramsValid;

  const shortageCount = useMemo(() => {
    return products.filter((p) => {
      if (p.showInPos === false) return false;
      const s = typeof p.stockKg === 'number' ? p.stockKg : 50;
      return !p.inStock || s <= LOW_STOCK_THRESHOLD_KG;
    }).length;
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (p.showInPos === false) return false;

      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) {
        return false;
      }

      if (sellingTypeFilter === 'weight' && isUnitProduct(p)) return false;
      if (sellingTypeFilter === 'unit' && !isUnitProduct(p) && !hasDualPieceSale(p)) return false;
      if (sellingTypeFilter === 'low_stock') {
        const s = typeof p.stockKg === 'number' ? p.stockKg : 50;
        if (!(!p.inStock || s <= LOW_STOCK_THRESHOLD_KG)) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          (p.subCategoryName || '').toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          productMatchesBarcodeQuery(p, searchQuery)
        );
      }
      return true;
    });
  }, [products, selectedCategoryId, searchQuery, sellingTypeFilter]);

  const activeWeightObj = useMemo(
    () => UNIFIED_WEIGHT_MODES.find((w) => w.id === activeWeightMode) || UNIFIED_WEIGHT_MODES[1],
    [activeWeightMode]
  );

  const isScaleProductCoffee = useMemo(() => {
    if (!scaleModalProduct) return false;
    const cat = (scaleModalProduct.categoryId || '').toLowerCase();
    const text = `${scaleModalProduct.name || ''} ${scaleModalProduct.subCategoryName || ''}`.toLowerCase();
    return (
      cat.includes('coffee') ||
      cat.includes('espresso') ||
      cat.includes('bar') ||
      /بن|قهوة|إسبريسو|اسبريسو|لاتيه|كابتشينو|نسكافيه|coffee|espresso/.test(text)
    );
  }, [scaleModalProduct]);

  const contextualPrepMethods = useMemo(() => {
    if (!scaleModalProduct) return [];
    const existingRoasts = new Set(
      (scaleModalProduct.roastOptions || []).map((r) => r.trim().toLowerCase())
    );
    return prepMethods.filter((pm) => {
      if (pm.active === false) return false;
      const nameNorm = (pm.name || '').trim().toLowerCase();
      if (existingRoasts.has(nameNorm)) return false;
      const grp = (pm.groupName || '').trim();
      const isCoffeeOnlyGroup =
        /التحميص|التحويج|الطحن/.test(grp) ||
        /طحن|تحويج|محوج|سادة صافي|تركي|إسبريسو|اسبريسو/.test(pm.name || '');
      const isNutsOnlyGroup = /المكسرات|اللب|التمليح/.test(grp) || /مملح|بدون ملح/.test(pm.name || '');
      if (isScaleProductCoffee) return !isNutsOnlyGroup;
      return !isCoffeeOnlyGroup;
    });
  }, [scaleModalProduct, prepMethods, isScaleProductCoffee]);

  const contextualProductAddons = useMemo(() => {
    if (!scaleModalProduct) return [];
    return productAddons.filter((ad) => {
      if (ad.active === false) return false;
      if (isScaleProductCoffee) return true;
      const isCoffeeOnlyAddon = /حبهان|مستكة|قرنفل|إسبريسو|اسبريسو|شوت|بن|قهوة|لاتيه|كراميل/.test(
        ad.name || ''
      );
      return !isCoffeeOnlyAddon;
    });
  }, [scaleModalProduct, productAddons, isScaleProductCoffee]);

  // Live Digital Scale Calculation (only when modal is open)
  const scaleCalculation = useMemo(() => {
    if (!scaleModalProduct) return null;
    const prodIdx = Math.max(0, products.findIndex((p) => p.id === scaleModalProduct.id));
    if (scaleMode === 'by_pieces' && hasDualPieceSale(scaleModalProduct)) {
      if (!isScalePiecesValid) {
        return {
          weightGrams: 0,
          weightLabel: 'أدخل عدد قطع صحيحاً',
          unitPrice: 0,
          rawCostEgp: 0,
          netProfitEgp: 0,
          marginPercent: 0,
          barcodeLabel: getProductBarcode(scaleModalProduct, prodIdx),
        };
      }
      const onePieceGrams = getPieceWeightGrams(scaleModalProduct);
      const onePiecePrice = getCalculatedPiecePrice(scaleModalProduct);
      const onePieceCost = getCalculatedPieceCost(scaleModalProduct);
      const totalGrams = Math.round(onePieceGrams * scalePieces * 10) / 10;
      const totalPrice = Math.round(onePiecePrice * scalePieces * 100) / 100;
      const totalCost = Math.round(onePieceCost * scalePieces * 100) / 100;
      const netProfitEgp = Math.round((totalPrice - totalCost) * 100) / 100;
      return {
        weightGrams: totalGrams,
        weightLabel: scalePieces === 1 ? 'قطعة واحدة' : `${scalePieces} قطعة`,
        unitPrice: totalPrice,
        rawCostEgp: totalCost,
        netProfitEgp,
        marginPercent: totalPrice > 0 ? Math.round((netProfitEgp / totalPrice) * 1000) / 10 : 0,
        barcodeLabel: getProductBarcode(scaleModalProduct, prodIdx),
      };
    }
    if (scaleMode === 'by_amount_egp') {
      if (!isScaleAmountValid) {
        return {
          weightGrams: 0,
          weightLabel: 'أدخل مبلغاً صحيحاً',
          unitPrice: 0,
          rawCostEgp: 0,
          netProfitEgp: 0,
          marginPercent: 0,
          barcodeLabel: getProductBarcode(scaleModalProduct, prodIdx),
        };
      }
      return calculatePosItemByAmountEgp(scaleModalProduct, scaleTargetEgp, prodIdx);
    }
    if (!isScaleGramsValid) {
      return {
        weightGrams: 0,
        weightLabel: 'أدخل وزناً صحيحاً',
        unitPrice: 0,
        rawCostEgp: 0,
        netProfitEgp: 0,
        marginPercent: 0,
        barcodeLabel: getProductBarcode(scaleModalProduct, prodIdx),
      };
    }
    return calculatePosItemByGrams(scaleModalProduct, scaleGrams, prodIdx);
  }, [
    scaleModalProduct,
    scaleMode,
    scaleGrams,
    scaleTargetEgp,
    scalePieces,
    isScaleGramsValid,
    isScaleAmountValid,
    isScalePiecesValid,
    products,
  ]);

  // 1-Click Add Unit / Pack Variant
  const handleQuickAddUnitVariant = (prod: Product, variant: WeightVariant) => {
    const prodIdx = Math.max(0, products.findIndex((p) => p.id === prod.id));
    const roast = cardRoasts[prod.id] || prod.roastOptions?.[0] || '';
    const units = Math.max(
      1,
      variant.unitsCount || Math.round((variant.weightGrams || 1000) / 1000) || 1
    );
    const unitBaseCost =
      prod.unitCost ??
      prod.costPerKg ??
      Math.round((prod.unitPrice ?? prod.pricePerKg ?? variant.price) * 0.7);
    const rawCostEgp = Math.round(unitBaseCost * units * 100) / 100;

    onAddPosItem({
      cartItemId: `pos-unit-${prod.id}-${variant.id}-${roast}`,
      productId: prod.id,
      productName: prod.name,
      productImage: getSafeImageUrl(prod.image),
      weightId: variant.id,
      weightLabel: variant.label,
      roastOption: roast,
      unitPrice: variant.price,
      quantity: 1,
      rawCostEgp,
      customWeightGrams: units * 1000,
      barcodeLabel: getProductBarcode(prod, prodIdx),
    });
  };

  // 1-Click Add Dual Piece (on a Weight + Piece Product)
  const handleQuickAddDualPiece = (prod: Product, piecesQty: number = 1) => {
    const prodIdx = Math.max(0, products.findIndex((p) => p.id === prod.id));
    const roast = cardRoasts[prod.id] || prod.roastOptions?.[0] || '';
    const piecePrice = getCalculatedPiecePrice(prod);
    const pieceCost = getCalculatedPieceCost(prod);
    const pieceGrams = getPieceWeightGrams(prod);

    onAddPosItem({
      cartItemId: `pos-piece-${prod.id}-${roast}`,
      productId: prod.id,
      productName: prod.name,
      productImage: getSafeImageUrl(prod.image),
      weightId: 'w-piece-1',
      weightLabel: 'قطعة واحدة',
      roastOption: roast,
      unitPrice: piecePrice,
      quantity: Math.max(1, Math.round(piecesQty)),
      rawCostEgp: pieceCost,
      customWeightGrams: pieceGrams,
      barcodeLabel: getProductBarcode(prod, prodIdx),
    });
  };

  // 1-Click Add Weight Product using Unified Top Weight Bar
  const handleQuickAddWeight = (prod: Product, weightGrams: number) => {
    const prodIdx = Math.max(0, products.findIndex((p) => p.id === prod.id));
    const calc = calculatePosItemByGrams(prod, weightGrams, prodIdx);
    const roast = cardRoasts[prod.id] || prod.roastOptions?.[0] || '';

    onAddPosItem({
      cartItemId: `pos-${prod.id}-${weightGrams}-${roast}`,
      productId: prod.id,
      productName: prod.name,
      productImage: getSafeImageUrl(prod.image),
      weightId: `w-${weightGrams}`,
      weightLabel: calc.weightLabel,
      roastOption: roast,
      unitPrice: calc.unitPrice,
      quantity: 1,
      rawCostEgp: calc.rawCostEgp,
      customWeightGrams: calc.weightGrams,
      barcodeLabel: calc.barcodeLabel,
    });
  };

  // Open Scale / Roast / Amount / Pieces Modal for a Product
  const openProductScaleModal = (
    prod: Product,
    defaultMode: 'by_amount_egp' | 'by_grams' | 'by_pieces' = 'by_grams'
  ) => {
    setScaleModalProduct(prod);
    setScaleMode(defaultMode === 'by_pieces' && !hasDualPieceSale(prod) ? 'by_grams' : defaultMode);
    setScaleRoast(cardRoasts[prod.id] || prod.roastOptions?.[0] || '');
    setScaleTargetEgpInput('50');
    setScaleGramsInput(String(activeWeightObj.grams > 0 ? activeWeightObj.grams : 250));
    setScalePiecesInput('1');
    setScaleWorkerNotes('');
    setScaleSelectedAddons([]);
  };

  const handleConfirmScaleModal = () => {
    if (!scaleModalProduct || !scaleCalculation || !isScaleInputValid) return;
    if (scaleRoast) {
      setCardRoasts((prev) => ({ ...prev, [scaleModalProduct.id]: scaleRoast }));
    }
    const addonsExtra = scaleSelectedAddons.reduce((s, a) => s + Number(a.extraPrice || 0), 0);
    const prepExtra = Math.max(
      0,
      Number(prepMethods.find((m) => m.name === scaleRoast)?.extraPrice || 0)
    );
    const addonsLabel = scaleSelectedAddons.map((a) => a.name).join(' + ');
    if (scaleMode === 'by_pieces' && hasDualPieceSale(scaleModalProduct)) {
      const prodIdx = Math.max(0, products.findIndex((p) => p.id === scaleModalProduct.id));
      const onePiecePrice = Number(
        (getCalculatedPiecePrice(scaleModalProduct) + addonsExtra + prepExtra).toFixed(2)
      );
      const onePieceCost = getCalculatedPieceCost(scaleModalProduct);
      const onePieceGrams = getPieceWeightGrams(scaleModalProduct);
      const pieceNotes = [addonsLabel ? `إضافات: ${addonsLabel}` : '', scaleWorkerNotes.trim()]
        .filter(Boolean)
        .join(' • ');
      onAddPosItem({
        cartItemId: `pos-piece-${scaleModalProduct.id}-${onePiecePrice}-${scaleRoast}-${pieceNotes}`,
        productId: scaleModalProduct.id,
        productName: scaleModalProduct.name,
        productImage: getSafeImageUrl(scaleModalProduct.image),
        weightId: 'w-piece-1',
        weightLabel: 'قطعة واحدة',
        roastOption: scaleRoast,
        unitPrice: onePiecePrice,
        quantity: scalePieces,
        rawCostEgp: onePieceCost,
        customWeightGrams: onePieceGrams,
        barcodeLabel: getProductBarcode(scaleModalProduct, prodIdx),
        workerNotes: pieceNotes || undefined,
        selectedAddons:
          scaleSelectedAddons.length > 0
            ? scaleSelectedAddons.map((a) => ({ id: a.id, name: a.name, extraPrice: a.extraPrice }))
            : undefined,
      });
      setScaleModalProduct(null);
      return;
    }
    const combinedNotes = [
      scaleMode === 'by_amount_egp' ? `بيع بالمبلغ (${fmtNum(scaleTargetEgp)} ${currencySymbol})` : '',
      addonsLabel ? `إضافات: ${addonsLabel}` : '',
      scaleWorkerNotes.trim(),
    ]
      .filter(Boolean)
      .join(' • ');
    const finalUnitPrice = Number((scaleCalculation.unitPrice + addonsExtra + prepExtra).toFixed(2));
    onAddPosItem({
      cartItemId: `pos-scale-${scaleModalProduct.id}-${scaleCalculation.weightGrams}-${finalUnitPrice}-${scaleRoast}-${combinedNotes}`,
      productId: scaleModalProduct.id,
      productName: scaleModalProduct.name,
      productImage: getSafeImageUrl(scaleModalProduct.image),
      weightId: `scale-${scaleCalculation.weightGrams}`,
      weightLabel: scaleCalculation.weightLabel,
      roastOption: scaleRoast,
      unitPrice: finalUnitPrice,
      quantity: 1,
      rawCostEgp: scaleCalculation.rawCostEgp,
      customWeightGrams: scaleCalculation.weightGrams,
      sellByAmountMode: scaleMode === 'by_amount_egp',
      barcodeLabel: scaleCalculation.barcodeLabel,
      workerNotes: combinedNotes || undefined,
      selectedAddons:
        scaleSelectedAddons.length > 0
          ? scaleSelectedAddons.map((a) => ({ id: a.id, name: a.name, extraPrice: a.extraPrice }))
          : undefined,
    });
    setScaleModalProduct(null);
  };

  return (
    <div className="space-y-3">
      {/* =================================================================== */}
      {/* STREAMLINED HIGH-CONTRAST POS CATALOG HEADER                        */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl p-3 border-2 border-slate-300 space-y-2.5 shadow-sm">
        {/* 1. TOP ROW: Search + Compact Type Filter Pills + Key Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="pos-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const nextVal = e.target.value;
                setSearchQuery(nextVal);
                if (nextVal.trim() && !isProductsMode) {
                  onSelectSalesMode?.('products');
                  setSelectedCategoryId('all');
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchQuery('');
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              placeholder="ابحث بالاسم أو امسح الباركود (F2)..."
              className="w-full min-h-[40px] bg-slate-50 focus:bg-white border-2 border-slate-300 focus:border-blue-600 rounded-xl pr-9 pl-8 py-1.5 text-xs font-extrabold text-slate-950 placeholder:text-slate-500 outline-none transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Inline Compact Selling Type Pills (Shown in Products Mode) */}
          {isProductsMode && (
            <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5 shrink-0">
              {[
                { id: 'all' as const, label: `الكل` },
                { id: 'weight' as const, label: `وزن` },
                { id: 'unit' as const, label: `قطعة` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSellingTypeFilter(f.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer transition ${
                    sellingTypeFilter === f.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
              {shortageCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSellingTypeFilter((prev) => (prev === 'low_stock' ? 'all' : 'low_stock'))
                  }
                  title={`الأصناف منخفضة أو نافدة المخزون (${shortageCount})`}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer flex items-center gap-1 transition ${
                    sellingTypeFilter === 'low_stock'
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>{shortageCount}</span>
                </button>
              )}
            </div>
          )}

          {canAddProduct && onOpenQuickAddProduct && (
            <button
              type="button"
              onClick={onOpenQuickAddProduct}
              title="إضافة منتج جديد مباشرة من الكاشير"
              className="min-h-[38px] bg-blue-700 hover:bg-blue-800 text-white px-3 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">منتج جديد</span>
            </button>
          )}

          {isProductsMode && enableWeightScale && weightProducts.length > 0 && (
            <button
              type="button"
              onClick={() => openProductScaleModal(weightProducts[0], 'by_amount_egp')}
              title="بيع سريع بمبلغ محدد بالجنيه مع حساب الجرامات تلقائياً"
              className="min-h-[38px] bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 px-3 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition"
            >
              <Scale className="w-4 h-4 text-blue-700" />
              <span>بيع بالمبلغ</span>
            </button>
          )}

          {isProductsMode && (
            <button
              type="button"
              onClick={toggleShowThumbnails}
              title={showThumbnails ? 'تفعيل الوضع السريع بدون صور للأجهزة الضعيفة' : 'إظهار صور المنتجات'}
              className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition ${
                showThumbnails
                  ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  : 'bg-slate-900 text-white border-slate-900'
              }`}
            >
              {showThumbnails ? (
                <>
                  <ImageOff className="w-3.5 h-3.5 text-slate-600" />
                  <span className="hidden xl:inline">وضع خفيف بدون صور</span>
                </>
              ) : (
                <>
                  <ImageIcon className="w-3.5 h-3.5 text-white" />
                  <span className="hidden xl:inline">إظهار الصور</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* 2. CATEGORIES STRIP (+ SPECIAL BOXES & COFFEE BLEND SHORTCUTS RIGHT AFTER "الكل") */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => {
              onSelectSalesMode?.('products');
              setSelectedCategoryId('all');
              setSellingTypeFilter('all');
            }}
            className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer shrink-0 transition border ${
              isProductsMode && selectedCategoryId === 'all' && sellingTypeFilter === 'all'
                ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            الكل ({products.length})
          </button>

          {showSpecialModules && (
            <>
              <span className="w-px h-6 bg-slate-200 mx-0.5 shrink-0" aria-hidden="true" />
              {enableCustomBoxes && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    onSelectSalesMode?.('boxes');
                  }}
                  className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-cairo font-extrabold cursor-pointer shrink-0 transition border flex items-center gap-1.5 ${
                    salesMode === 'boxes'
                      ? 'bg-[#231710] text-[#D4AF37] border-[#231710] shadow-sm'
                      : 'bg-[#FAF6F0] text-[#231710] border-[#D4AF37]/80 hover:bg-[#F3ECE1]'
                  }`}
                >
                  <Gift
                    className={`w-3.5 h-3.5 shrink-0 ${
                      salesMode === 'boxes' ? 'text-[#D4AF37]' : 'text-[#9A6836]'
                    }`}
                  />
                  <span>{boxesLabel}</span>
                </button>
              )}
              {enableCoffeeBlender && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    onSelectSalesMode?.('coffee_blend');
                  }}
                  title="توليف البن (F3)"
                  className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-cairo font-extrabold cursor-pointer shrink-0 transition border flex items-center gap-1.5 ${
                    salesMode === 'coffee_blend'
                      ? 'bg-[#231710] text-[#D4AF37] border-[#231710] shadow-sm'
                      : 'bg-[#FAF6F0] text-[#231710] border-[#D4AF37]/80 hover:bg-[#F3ECE1]'
                  }`}
                >
                  <Coffee
                    className={`w-3.5 h-3.5 shrink-0 ${
                      salesMode === 'coffee_blend' ? 'text-[#D4AF37]' : 'text-[#9A6836]'
                    }`}
                  />
                  <span>{coffeeLabel}</span>
                </button>
              )}
              <span className="w-px h-6 bg-slate-200 mx-0.5 shrink-0" aria-hidden="true" />
            </>
          )}

          {categories.map((cat) => {
            const catAccent = getCategoryAccentColor(cat.id, cat.name);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onSelectSalesMode?.('products');
                  setSelectedCategoryId(cat.id);
                }}
                className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer shrink-0 transition border flex items-center gap-1.5 ${
                  isProductsMode && selectedCategoryId === cat.id
                    ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                    : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-100'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${catAccent.dot}`} />
                <span>{formatCategoryName(cat.name)}</span>
              </button>
            );
          })}
        </div>

        {/* 3. QUICK WEIGHTS STRIP (Shown only in Standard Products Mode) */}
        {isProductsMode && enableWeightScale && sellingTypeFilter !== 'unit' && (
          <div className="bg-slate-100 rounded-xl p-1 border border-slate-200 flex items-center gap-1 overflow-x-auto">
            <span className="text-[11px] font-bold text-slate-600 px-2 shrink-0 hidden sm:inline">
              الوزن السريع:
            </span>
            {UNIFIED_WEIGHT_MODES.map((w) => {
              const active = activeWeightMode === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setActiveWeightMode(w.id)}
                  className={`flex-1 min-w-[66px] py-1.5 px-2 rounded-lg text-center transition cursor-pointer border ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-800 border-slate-200/80 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-extrabold leading-none">{w.label}</div>
                  <div
                    className={`text-[10px] mt-0.5 font-semibold leading-none ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {w.short}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* ACTIVE SELLING AREA: BOXES / COFFEE BLEND / PRODUCT CARDS GRID      */}
      {/* =================================================================== */}
      {salesMode === 'boxes' && boxesViewSlot ? (
        boxesViewSlot
      ) : salesMode === 'coffee_blend' && coffeeViewSlot ? (
        coffeeViewSlot
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <p className="text-sm font-bold text-slate-900">لا توجد أصناف مطابقة للفلتر الحالي</p>
          <p className="text-xs text-slate-500 mt-1">جرّب مسح البحث أو اختيار «الكل».</p>
        </div>
      ) : (
        <div
          className={`grid gap-3 ${
            showThumbnails
              ? 'grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-[repeat(auto-fill,minmax(205px,1fr))]'
              : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-[repeat(auto-fill,minmax(175px,1fr))]'
          }`}
        >
          {filteredProducts.map((prod) => {
            const prodIdx = productIndexMap.get(prod.id) ?? 0;
            const unitMode = isUnitProduct(prod);
            const dualPieceMode = hasDualPieceSale(prod);
            const dualPiecePrice = dualPieceMode ? getCalculatedPiecePrice(prod) : 0;
            const stockUnitLabel = getProductStockUnitLabel(prod);
            const unitVariants = unitMode ? getResolvedProductWeights(prod) : [];
            const activeRoast = cardRoasts[prod.id] || prod.roastOptions?.[0] || '';
            const stockKg = typeof prod.stockKg === 'number' ? Math.max(0, prod.stockKg) : 50;
            const isOutOfStock = !prod.inStock || stockKg <= 0;
            const isBlockedOutOfStock = isOutOfStock && !allowOutOfStockSale;
            const isLowStock = !isOutOfStock && stockKg <= LOW_STOCK_THRESHOLD_KG;

            const activeWeightCalc =
              !unitMode && activeWeightObj.grams > 0
                ? calculatePosItemByGrams(prod, activeWeightObj.grams, prodIdx)
                : null;

            const matchedCat = prod.categoryId ? categoryByIdMap.get(prod.categoryId) : undefined;
            const cardAccent = getCategoryAccentColor(prod.categoryId, matchedCat?.name);

            return (
              <div
                key={prod.id}
                className={`${showThumbnails ? 'pos-product-card' : 'pos-product-card-compact'} group/card rounded-xl border overflow-hidden flex flex-col justify-between transition ${
                  isBlockedOutOfStock
                    ? 'bg-rose-50/40 border-rose-200 opacity-75'
                    : isOutOfStock || isLowStock
                      ? 'bg-white border-amber-300 hover:border-amber-400 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                      : 'bg-white border-slate-200 hover:border-blue-400 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-sm'
                }`}
              >
                {/* BIG STUDIO PRODUCT PHOTO BANNER (Clean Uncluttered Frame) */}
                {showThumbnails ? (
                  <div className="relative w-full h-36 sm:h-40 bg-slate-100 overflow-hidden border-b border-slate-200">
                    <img
                      src={getSafeImageUrl(prod.image)}
                      alt={prod.name}
                      loading="lazy"
                      decoding="async"
                      className={`w-full h-full object-cover transition-transform duration-300 group-hover/card:scale-105 ${
                        isBlockedOutOfStock ? 'grayscale opacity-80' : ''
                      }`}
                    />
                    {/* Clean Corner Mode / Price Badge */}
                    <div className="absolute top-2 right-2 z-10">
                      {unitMode ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-slate-900/90 text-white px-2 py-0.5 rounded-md shadow-xs">
                          <Package className="w-3 h-3" />
                          <span>قطعة</span>
                        </span>
                      ) : dualPieceMode ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-slate-900/90 text-white px-2 py-0.5 rounded-md shadow-xs tabular-nums">
                          <Scale className="w-3 h-3" />
                          <span>{fmtNum(prod.pricePerKg || 400)}/كجم • {fmtNum(dualPiecePrice)}/ق</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-slate-900/90 text-white px-2 py-0.5 rounded-md shadow-xs tabular-nums">
                          <Scale className="w-3 h-3" />
                          <span>{fmtNum(prod.pricePerKg || 400)}/كجم</span>
                        </span>
                      )}
                    </div>
                    {/* Clean Corner Stock Badge */}
                    <div className="absolute top-2 left-2 z-10">
                      {isBlockedOutOfStock ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded-md shadow-xs">
                          <AlertCircle className="w-3 h-3" />
                          <span>نفد</span>
                        </span>
                      ) : isOutOfStock ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-950 border border-amber-300 px-2 py-0.5 rounded-md shadow-xs">
                          <span>رصيد 0 • متاح</span>
                        </span>
                      ) : (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md shadow-xs tabular-nums border ${
                            isLowStock
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : 'bg-white/95 text-slate-800 border-slate-200'
                          }`}
                        >
                          {fmtNum(stockKg)} {stockUnitLabel}
                        </span>
                      )}
                    </div>
                  </div>
                ) : null}

                <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                  {/* Product Name (+ Subtle Category Dot) */}
                  <div className="min-w-0 space-y-1.5">
                    <h3
                      title={prod.name}
                      className="font-cairo font-bold text-[13px] sm:text-sm text-slate-900 leading-snug line-clamp-2 min-h-[2.5em] flex items-start gap-1.5"
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${isOutOfStock ? 'bg-rose-500' : cardAccent.dot}`} />
                      <span className="line-clamp-2">{prod.name}</span>
                    </h3>
                    {!showThumbnails && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {unitMode ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                            <Package className="w-2.5 h-2.5" />
                            <span>قطعة</span>
                          </span>
                        ) : dualPieceMode ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-amber-50 text-amber-950 border border-amber-300 px-1.5 py-0.5 rounded tabular-nums">
                            <Scale className="w-2.5 h-2.5" />
                            <span>{fmtNum(prod.pricePerKg || 400)}/كجم • {fmtNum(dualPiecePrice)}/ق</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded tabular-nums">
                            <Scale className="w-2.5 h-2.5" />
                            <span>{fmtNum(prod.pricePerKg || 400)}/كجم</span>
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums border ${
                            isBlockedOutOfStock
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : isOutOfStock || isLowStock
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isBlockedOutOfStock ? 'نفد المخزون' : isOutOfStock ? 'رصيد 0 • متاح' : `${fmtNum(stockKg)} ${stockUnitLabel}`}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Bottom Touch-Friendly Action Strip */}
                  {unitMode ? (
                    <div className="space-y-1.5">
                      {unitVariants.slice(0, 2).map((uv) => (
                        <button
                          key={uv.id}
                          type="button"
                          disabled={isBlockedOutOfStock}
                          onClick={() => {
                            if (isBlockedOutOfStock) {
                              playCashierBeep(300, 0.2);
                              showToast('نفد المخزون', `صنف "${prod.name}" غير متوفر حالياً`);
                              return;
                            }
                            handleQuickAddUnitVariant(prod, uv);
                          }}
                          className={`w-full min-h-[40px] rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-right transition group ${
                            isBlockedOutOfStock
                              ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                              : 'bg-slate-50 hover:bg-blue-700 text-slate-900 hover:text-white border border-slate-200 hover:border-blue-700 cursor-pointer'
                          }`}
                        >
                          <span className="text-xs font-bold truncate flex items-center gap-1 min-w-0">
                            <Plus className="w-3.5 h-3.5 shrink-0 text-blue-700 group-hover:text-white" />
                            <span className="truncate">{uv.label}</span>
                          </span>
                          <span
                            className={`text-xs font-extrabold tabular-nums shrink-0 whitespace-nowrap px-2 py-0.5 rounded-md ${
                              isBlockedOutOfStock
                                ? 'text-slate-400'
                                : 'bg-slate-900 text-white group-hover:bg-white group-hover:text-blue-700'
                            }`}
                          >
                            {fmtNum(uv.price)} {currencySymbol}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {!(dualPieceMode && sellingTypeFilter === 'unit') && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBlockedOutOfStock}
                            onClick={() => {
                              if (isBlockedOutOfStock) {
                                playCashierBeep(300, 0.2);
                                showToast('نفد المخزون', `صنف "${prod.name}" غير متوفر حالياً`);
                                return;
                              }
                              if (activeWeightMode === 'custom' || !activeWeightCalc) {
                                openProductScaleModal(prod, 'by_amount_egp');
                              } else {
                                handleQuickAddWeight(prod, activeWeightObj.grams);
                              }
                            }}
                            className={`flex-1 min-w-0 pos-touch-btn min-h-[44px] rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-1.5 transition group ${
                              isBlockedOutOfStock
                                ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                : 'bg-slate-50 hover:bg-blue-700 text-slate-900 hover:text-white border border-slate-200 hover:border-blue-700 cursor-pointer'
                            }`}
                          >
                            <span className="text-xs font-bold flex items-center gap-1 truncate min-w-0">
                              <Plus className="w-3.5 h-3.5 shrink-0 text-blue-700 group-hover:text-white" />
                              <span className="truncate">
                                {activeWeightMode === 'custom' ? 'وزن / مبلغ' : activeWeightObj.label}
                              </span>
                            </span>
                            {activeWeightCalc && (
                              <span
                                className={`text-xs font-extrabold tabular-nums shrink-0 whitespace-nowrap px-2 py-0.5 rounded-md ${
                                  isBlockedOutOfStock
                                    ? 'text-slate-400'
                                    : 'bg-slate-900 text-white group-hover:bg-white group-hover:text-blue-700'
                                }`}
                              >
                                {fmtNum(activeWeightCalc.unitPrice)} {currencySymbol}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBlockedOutOfStock}
                            onClick={() => openProductScaleModal(prod, 'by_grams')}
                            title={
                              activeRoast
                                ? `تعديل التحميص (${activeRoast}) أو إدخال وزن / مبلغ حر`
                                : 'تعديل التحميص أو وزن / مبلغ حر'
                            }
                            className={`pos-touch-btn min-h-[44px] w-11 rounded-xl border flex items-center justify-center shrink-0 transition ${
                              isBlockedOutOfStock
                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                : 'bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 border-slate-300 cursor-pointer'
                            }`}
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {dualPieceMode && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBlockedOutOfStock}
                            onClick={() => {
                              if (isBlockedOutOfStock) {
                                playCashierBeep(300, 0.2);
                                showToast('نفد المخزون', `صنف "${prod.name}" غير متوفر حالياً`);
                                return;
                              }
                              handleQuickAddDualPiece(prod, 1);
                            }}
                            className={`flex-1 min-w-0 min-h-[38px] rounded-lg px-2.5 py-1 flex items-center justify-between gap-1.5 transition group ${
                              isBlockedOutOfStock
                                ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                : 'bg-amber-50 hover:bg-[#D4AF37] text-[#231710] border border-amber-300 hover:border-[#D4AF37] cursor-pointer'
                            }`}
                          >
                            <span className="text-xs font-extrabold flex items-center gap-1 truncate min-w-0">
                              <Package className="w-3.5 h-3.5 shrink-0 text-amber-900 group-hover:text-[#231710]" />
                              <span className="truncate">+ قطعة</span>
                            </span>
                            <span
                              className={`text-xs font-black tabular-nums shrink-0 whitespace-nowrap px-2 py-0.5 rounded-md ${
                                isBlockedOutOfStock
                                  ? 'text-slate-400'
                                  : 'bg-[#231710] text-white'
                              }`}
                            >
                              {fmtNum(dualPiecePrice)} {currencySymbol}
                            </span>
                          </button>
                          {sellingTypeFilter === 'unit' && (
                            <button
                              type="button"
                              disabled={isBlockedOutOfStock}
                              onClick={() => openProductScaleModal(prod, 'by_pieces')}
                              title="تحديد عدد القطع أو البيع بالوزن"
                              className={`min-h-[38px] w-10 rounded-lg border flex items-center justify-center shrink-0 transition ${
                                isBlockedOutOfStock
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300 cursor-pointer'
                              }`}
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =================================================================== */}
      {/* ON-DEMAND SCALE / ROAST / SELL-BY-AMOUNT MODAL                      */}
      {/* =================================================================== */}
      {scaleModalProduct && scaleCalculation && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 border border-[#E8E0D5] shadow-xl space-y-2.5 max-h-[94vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={getSafeImageUrl(scaleModalProduct.image)}
                  alt=""
                  className="w-12 h-12 rounded-xl object-cover border border-[#E8E0D5] shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="font-cairo font-bold text-sm text-[#231710] truncate">
                    {scaleModalProduct.name}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5 text-xs tabular-nums">
                    <span className="font-bold text-[#9A6836]">
                      الكيلو: {fmtNum(scaleModalProduct.pricePerKg || 400)} {currencySymbol}
                    </span>
                    <span className="text-[#E8E0D5]">•</span>
                    <span className="text-[#6B5B4E]">
                      المتاح: {fmtNum(scaleModalProduct.stockKg ?? 50)} كجم
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScaleModalProduct(null)}
                className="w-9 h-9 rounded-xl bg-[#FAF6F0] hover:bg-red-50 text-[#231710] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Searchable Weight Product Switcher */}
            <div className="relative z-30">
              <ScaleProductSearchSelect
                products={weightProducts}
                selectedProduct={scaleModalProduct}
                currencySymbol={currencySymbol}
                onSelect={(found) => {
                  setScaleModalProduct(found);
                  setScaleRoast(cardRoasts[found.id] || found.roastOptions?.[0] || '');
                  setScaleSelectedAddons([]);
                }}
              />
            </div>

            {/* Product Roast Options (if available) */}
            {scaleModalProduct.roastOptions && scaleModalProduct.roastOptions.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-[#6B5B4E] block">
                  درجة التحميص / التمليح:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {scaleModalProduct.roastOptions.map((roastOpt) => (
                    <button
                      key={roastOpt}
                      type="button"
                      onClick={() => setScaleRoast(roastOpt)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        scaleRoast === roastOpt
                          ? 'bg-[#231710] text-white border-[#231710]'
                          : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#EFE6D8]'
                      }`}
                    >
                      {roastOpt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Mode Switcher: By EGP Amount vs By Weight Grams vs By Pieces */}
            <div
              className={`grid ${
                hasDualPieceSale(scaleModalProduct) ? 'grid-cols-3' : 'grid-cols-2'
              } gap-2 bg-[#FAF6F0] p-1 rounded-xl border border-[#E8E0D5]`}
            >
              <button
                type="button"
                onClick={() => setScaleMode('by_amount_egp')}
                className={`min-h-[38px] py-1.5 rounded-lg font-cairo font-bold text-xs cursor-pointer transition ${
                  scaleMode === 'by_amount_egp' ? 'bg-[#231710] text-white' : 'text-[#231710]'
                }`}
              >
                بيع بمبلغ (بـ ... {currencySymbol})
              </button>
              <button
                type="button"
                onClick={() => setScaleMode('by_grams')}
                className={`min-h-[38px] py-1.5 rounded-lg font-cairo font-bold text-xs cursor-pointer transition ${
                  scaleMode === 'by_grams' ? 'bg-[#231710] text-white' : 'text-[#231710]'
                }`}
              >
                وزن بالجرام (جم)
              </button>
              {hasDualPieceSale(scaleModalProduct) && (
                <button
                  type="button"
                  onClick={() => setScaleMode('by_pieces')}
                  className={`min-h-[38px] py-1.5 rounded-lg font-cairo font-bold text-xs cursor-pointer transition ${
                    scaleMode === 'by_pieces' ? 'bg-[#D4AF37] text-[#231710]' : 'text-[#231710]'
                  }`}
                >
                  بالقطعة ({fmtNum(getCalculatedPiecePrice(scaleModalProduct))} {currencySymbol})
                </button>
              )}
            </div>

            {/* Input & Quick Buttons */}
            {scaleMode === 'by_pieces' && hasDualPieceSale(scaleModalProduct) ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={scalePiecesInput}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[^0-9٠-٩]/g, '');
                      setScalePiecesInput(cleaned);
                    }}
                    placeholder="أدخل عدد القطع..."
                    className={`w-full bg-[#FAF6F0] border rounded-xl px-4 py-2.5 text-lg font-bold text-center text-[#231710] tabular-nums outline-none ${
                      !isScalePiecesValid
                        ? 'border-rose-400 focus:border-rose-600 bg-rose-50/50'
                        : 'border-[#E8E0D5] focus:border-[#231710]'
                    }`}
                  />
                  <span className="font-cairo font-bold text-sm text-[#231710] shrink-0">قطعة</span>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {[1, 2, 3, 5, 10, 15].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setScalePiecesInput(String(cnt))}
                      className={`min-h-[40px] py-1.5 rounded-lg text-xs font-extrabold tabular-nums cursor-pointer border transition ${
                        scalePieces === cnt
                          ? 'bg-[#231710] text-white border-[#231710]'
                          : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                      }`}
                    >
                      {cnt} ق
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#6B5B4E] bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2.5 py-1.5 tabular-nums">
                  الكيلو يحتوي على <strong>{scaleModalProduct.piecesPerKg} قطعة</strong> • سعر القطعة:{' '}
                  <strong>
                    {fmtNum(getCalculatedPiecePrice(scaleModalProduct))} {currencySymbol}
                  </strong>{' '}
                  • وزن القطعة: <strong>{fmtNum(getPieceWeightGrams(scaleModalProduct))} جم</strong>
                </p>
              </div>
            ) : scaleMode === 'by_amount_egp' ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={scaleTargetEgpInput}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[^0-9٠-٩.,٫]/g, '');
                      setScaleTargetEgpInput(cleaned);
                    }}
                    placeholder="أدخل المبلغ..."
                    className={`w-full bg-[#FAF6F0] border rounded-xl px-4 py-2.5 text-lg font-bold text-center text-[#231710] tabular-nums outline-none ${
                      !isScaleAmountValid
                        ? 'border-rose-400 focus:border-rose-600 bg-rose-50/50'
                        : 'border-[#E8E0D5] focus:border-[#231710]'
                    }`}
                  />
                  <span className="font-cairo font-bold text-sm text-[#231710] shrink-0">
                    {currencySymbol}
                  </span>
                </div>
                {!isScaleAmountValid ? (
                  <div className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>يرجى إدخال مبلغ صحيح أكبر من صفر للإضافة للفاتورة</span>
                  </div>
                ) : scaleTargetEgp < 5 ? (
                  <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      تنبيه: المبلغ المدخل ({fmtNum(scaleTargetEgp)} {currencySymbol}) أقل من 5{' '}
                      {currencySymbol} — يمكنك المتابعة إذا كان مقصوداً
                    </span>
                  </div>
                ) : null}
                <div className="grid grid-cols-5 gap-2">
                  {[20, 25, 30, 50, 100].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setScaleTargetEgpInput(String(amt))}
                      className={`min-h-[48px] py-2 rounded-xl text-sm font-cairo font-extrabold tabular-nums cursor-pointer border transition ${
                        scaleTargetEgp === amt
                          ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                          : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {amt} {currencySymbol}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#6B5B4E] bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2.5 py-1.5">
                  سعر الكيلو المركزي مقفل للرقابة ({fmtNum(scaleModalProduct.pricePerKg || 400)} {currencySymbol}/كجم) وتُسجل العملية بوسم <strong>«بيع بالمبلغ»</strong> في سجل التدقيق.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={scaleGramsInput}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[^0-9٠-٩]/g, '');
                      setScaleGramsInput(cleaned);
                    }}
                    placeholder="أدخل الوزن بالجرام..."
                    className={`w-full bg-[#FAF6F0] border rounded-xl px-4 py-2.5 text-lg font-bold text-center text-[#231710] tabular-nums outline-none ${
                      !isScaleGramsValid
                        ? 'border-rose-400 focus:border-rose-600 bg-rose-50/50'
                        : 'border-[#E8E0D5] focus:border-[#231710]'
                    }`}
                  />
                  <span className="font-cairo font-bold text-sm text-[#231710] shrink-0">جرام</span>
                </div>
                {!isScaleGramsValid ? (
                  <div className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>يرجى إدخال وزن صحيح بالجرام أكبر من صفر للإضافة للفاتورة</span>
                  </div>
                ) : scaleGrams < 10 ? (
                  <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      تنبيه: الوزن المدخل ({fmtNum(scaleGrams)} جم) أقل من 10 جم — يمكنك المتابعة إذا كان مقصوداً
                    </span>
                  </div>
                ) : null}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {[100, 125, 200, 250, 500, 1000].map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setScaleGramsInput(String(g))}
                      className={`min-h-[36px] py-1.5 rounded-lg text-xs font-bold tabular-nums cursor-pointer border transition ${
                        scaleGrams === g
                          ? 'bg-[#231710] text-white border-[#231710]'
                          : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                      }`}
                    >
                      {g} جم
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Dynamic Prep Methods & Paid Add-ons (Contextually filtered by product type) */}
            {(contextualPrepMethods.length > 0 || contextualProductAddons.length > 0) && (
              <div className="space-y-2 pt-1">
                {contextualPrepMethods.length > 0 && (
                  <div>
                    <span className="text-[11px] font-bold text-[#6B5B4E] block mb-1">
                      {isScaleProductCoffee ? 'طريقة التجهيز / التحويج:' : 'خيارات التجهيز:'}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {contextualPrepMethods.map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setScaleRoast(pm.name)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            scaleRoast === pm.name
                              ? 'bg-[#231710] text-white border-[#231710]'
                              : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                          }`}
                        >
                          {pm.name}
                          {Number(pm.extraPrice || 0) > 0
                            ? ` (+${fmtNum(Number(pm.extraPrice))} ${currencySymbol})`
                            : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {contextualProductAddons.length > 0 && (
                  <div>
                    <span className="text-[11px] font-bold text-[#6B5B4E] block mb-1">
                      إضافات مدفوعة:
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {contextualProductAddons.map((ad) => {
                        const active = scaleSelectedAddons.some((x) => x.id === ad.id);
                        return (
                          <button
                            key={ad.id}
                            type="button"
                            onClick={() =>
                              setScaleSelectedAddons((prev) =>
                                active ? prev.filter((x) => x.id !== ad.id) : [...prev, ad]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              active
                                ? 'bg-[#9A6836] text-white border-[#9A6836]'
                                : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                            }`}
                          >
                            {ad.name} (+{fmtNum(ad.extraPrice)} {currencySymbol})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Worker Notes */}
            <input
              type="text"
              value={scaleWorkerNotes}
              onChange={(e) => setScaleWorkerNotes(e.target.value)}
              placeholder="ملاحظة للعامل (مثال: تقسيم على كيسين / بدون ملح)..."
              className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs outline-none"
            />

            {/* Digital Result Display — Huge Grams Readout for Worker on Scale */}
            <div className="bg-[#231710] text-[#FAF6F0] border border-[#3A271C] rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs text-[#D4AF37] font-bold block">
                  الوزن المطلوب وزنه على الميزان
                </span>
                <span className="font-cairo font-black text-3xl text-white tabular-nums">
                  {isScaleInputValid ? fmtNum(scaleCalculation.weightGrams) : 0} جم
                </span>
              </div>
              <div className="text-left">
                <span className="text-xs text-[#FAF6F0]/75 block">السعر النهائي</span>
                <span className="font-cairo font-black text-2xl text-[#D4AF37] tabular-nums">
                  {isScaleInputValid
                    ? fmtNum(
                        scaleCalculation.unitPrice +
                          scaleSelectedAddons.reduce((s, a) => s + Number(a.extraPrice || 0), 0) +
                          Math.max(
                            0,
                            Number(prepMethods.find((m) => m.name === scaleRoast)?.extraPrice || 0)
                          )
                      )
                    : 0}{' '}
                  {currencySymbol}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!isScaleInputValid}
                onClick={handleConfirmScaleModal}
                className="flex-1 bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 disabled:cursor-not-allowed text-white font-cairo font-bold text-xs py-3 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Plus className="w-4 h-4" />
                <span>
                  إضافة للفاتورة (
                  {isScaleInputValid
                    ? fmtNum(
                        scaleCalculation.unitPrice +
                          scaleSelectedAddons.reduce((s, a) => s + Number(a.extraPrice || 0), 0) +
                          Math.max(
                            0,
                            Number(prepMethods.find((m) => m.name === scaleRoast)?.extraPrice || 0)
                          )
                      )
                    : 0}{' '}
                  {currencySymbol})
                </span>
              </button>
              <button
                type="button"
                disabled={!isScaleInputValid}
                onClick={() => {
                  if (!isScaleInputValid) return;
                  const prepExtra = Math.max(
                    0,
                    Number(prepMethods.find((m) => m.name === scaleRoast)?.extraPrice || 0)
                  );
                  const addonsExtra = scaleSelectedAddons.reduce(
                    (s, a) => s + Number(a.extraPrice || 0),
                    0
                  );
                  onPrintSticker({
                    title: scaleModalProduct.name,
                    weightLabel: scaleCalculation.weightLabel,
                    roastOrSpec: scaleRoast,
                    price: Number((scaleCalculation.unitPrice + addonsExtra + prepExtra).toFixed(2)),
                    barcode:
                      scaleCalculation.barcodeLabel || getProductBarcode(scaleModalProduct, 0),
                    date: new Date().toLocaleDateString('ar-EG'),
                  });
                }}
                className="bg-[#FAF6F0] hover:bg-[#F3ECE1] disabled:opacity-40 disabled:cursor-not-allowed text-[#231710] border border-[#E8E0D5] px-3.5 py-3 rounded-xl font-cairo font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Tag className="w-4 h-4 text-[#9A6836]" />
                <span>استيكر</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
