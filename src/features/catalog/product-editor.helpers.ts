import type { Category, Product, WeightVariant } from '@/types/store';
import { sanitizeProductBarcodes } from '@/lib/pricing';

export type ProductEditorTabId = 'basic' | 'storefront' | 'advanced';

export function sanitizeDecimalText(raw: string): string {
  const normalized = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,]/g, '.')
    .replace(/[^0-9.]/g, '');
  const firstDot = normalized.indexOf('.');
  if (firstDot === -1) return normalized;
  return normalized.slice(0, firstDot + 1) + normalized.slice(firstDot + 1).replace(/\./g, '');
}

export function getResolvedSalePrice(product: Product): number {
  if (product.sellingMode === 'unit') {
    if (product.unitPrice === 0) return 0;
    return product.unitPrice ?? product.weights[0]?.price ?? product.pricePerKg ?? 0;
  }
  if (product.pricePerKg === 0) return 0;
  const w1000 = product.weights.find((w) => (w.weightGrams || w.grams) === 1000);
  if (w1000 && w1000.price > 0) return w1000.price;
  if (typeof product.pricePerKg === 'number' && product.pricePerKg > 0) return product.pricePerKg;
  const firstW = product.weights.find((w) => (w.weightGrams || w.grams || 0) > 0 && w.price > 0);
  if (firstW) {
    const grams = firstW.weightGrams || firstW.grams || 250;
    return Math.round(((firstW.price * 1000) / grams) * 100) / 100;
  }
  return 0;
}

export function getResolvedCostPrice(product: Product): number {
  if (product.sellingMode === 'unit') {
    return product.unitCost ?? product.costPerKg ?? 0;
  }
  return product.costPerKg ?? 0;
}

export function switchProductSellingMode(
  product: Product,
  targetMode: 'weight' | 'unit'
): Product {
  const isUnit = product.sellingMode === 'unit';
  if ((targetMode === 'unit') === isUnit) return product;

  if (targetMode === 'weight') {
    const hasGramWeights = product.weights.some(
      (w) => !w.unitsCount && w.weightGrams > 0 && w.weightGrams !== 1000
    );
    const baseKilo = product.pricePerKg && product.pricePerKg > 0 ? product.pricePerKg : 680;
    return {
      ...product,
      sellingMode: 'weight',
      weights: hasGramWeights
        ? product.weights
        : [
            { id: 'w-250', label: '250 جم (ربع كيلو)', weightGrams: 250, price: Math.round(baseKilo * 0.25) },
            { id: 'w-500', label: '500 جم (نصف كيلو)', weightGrams: 500, price: Math.round(baseKilo * 0.5) },
            { id: 'w-1000', label: '1 كجم (كيلو كامل)', weightGrams: 1000, price: baseKilo },
          ],
    };
  }

  const defUnitLabel = product.unitLabel || 'عبوة';
  const defUnitPrice = product.unitPrice || product.weights[0]?.price || 150;
  const defUnitCost = product.unitCost || product.costPerKg || Math.round(defUnitPrice * 0.68);
  const hasUnitWeights = product.weights.some(
    (w) => typeof w.unitsCount === 'number' && w.unitsCount > 0
  );

  return {
    ...product,
    sellingMode: 'unit',
    unitLabel: defUnitLabel,
    unitPrice: defUnitPrice,
    unitCost: defUnitCost,
    roastOptions: [],
    weights: hasUnitWeights
      ? product.weights
      : [
          {
            id: 'u-1',
            label: `${defUnitLabel} واحدة`,
            unitsCount: 1,
            weightGrams: 1000,
            grams: 1000,
            price: defUnitPrice,
          },
        ],
  };
}

export function applyProductSalePrice(
  product: Product,
  parsedPrice: number,
  isCreatingProduct: boolean
): Product {
  if (product.sellingMode === 'unit') {
    const updatedWeights = [...product.weights];
    if (updatedWeights.length === 1) {
      updatedWeights[0] = { ...updatedWeights[0], price: parsedPrice };
    }
    return {
      ...product,
      unitPrice: parsedPrice,
      pricePerKg: parsedPrice,
      weights: updatedWeights,
    };
  }

  const syncedWeights = product.weights.map((w) => {
    const g = w.weightGrams || w.grams || 0;
    if (g > 0 && parsedPrice > 0) {
      const nextWeightPrice =
        g === 1000
          ? Math.round(parsedPrice * 100) / 100
          : Math.round((parsedPrice * g) / 1000);
      return {
        ...w,
        price: nextWeightPrice,
        ...(isCreatingProduct || (w.originalPrice && w.originalPrice <= nextWeightPrice)
          ? { originalPrice: undefined }
          : {}),
      };
    }
    return w;
  });

  return {
    ...product,
    pricePerKg: parsedPrice,
    weights: syncedWeights,
  };
}

export function createBlankProductDraft(categories: Category[]): Product {
  return {
    id: `prod-${Date.now()}`,
    slug: `nut-${Date.now()}`,
    name: '',
    subtitle: 'مكسرات طازجة نخب أول محمصة يومياً',
    categoryId: categories[0]?.id || 'cat-luxury-nuts',
    description: 'مكسرات طازجة نخب أول محمصة يومياً بعناية فائقة للحفاظ على القرمشة والزيوت الطبيعية.',
    image: '/images/products/royal-mix.jpg',
    gallery: [],
    badge: 'تحميص اليوم',
    origin: 'مستورد نخب أول',
    nutritionalHighlight: 'غني بالبروتين والفيتامينات الطبيعية ومضادات الأكسدة',
    caloriesPer100g: 580,
    proteinPer100g: '18 جم',
    roastOptions: ['محمص مملح', 'محمص بدون ملح', 'نيء طبيعي'],
    weights: [
      { id: 'w-250', label: '250 جم (ربع كيلو)', weightGrams: 250, price: 180 },
      { id: 'w-500', label: '500 جم (نصف كيلو)', weightGrams: 500, price: 350 },
      { id: 'w-1000', label: '1 كجم (كيلو كامل)', weightGrams: 1000, price: 680 },
    ],
    inStock: true,
    featured: true,
    stockKg: 50,
    packagingCost: 5,
    showOnline: true,
    showInPos: true,
    rating: 5.0,
    reviewsCount: 1,
    reviews: [],
  };
}

export function finalizeProductFromEditor(editingProduct: Product): Product {
  const isUnit = editingProduct.sellingMode === 'unit';
  const cleanedWeights = editingProduct.weights.filter((w) => w.label.trim() && w.price > 0);
  const resolvedUnitLabel = (editingProduct.unitLabel || 'قطعة').trim() || 'قطعة';
  const resolvedUnitPrice =
    typeof editingProduct.unitPrice === 'number' && editingProduct.unitPrice > 0
      ? editingProduct.unitPrice
      : cleanedWeights[0]?.price || 120;
  const resolvedUnitCost =
    typeof editingProduct.unitCost === 'number' && editingProduct.unitCost > 0
      ? editingProduct.unitCost
      : typeof editingProduct.costPerKg === 'number' && editingProduct.costPerKg > 0
        ? editingProduct.costPerKg
        : Math.round(resolvedUnitPrice * 0.68);
  const normalizedUnitWeights: WeightVariant[] =
    cleanedWeights.length > 0
      ? cleanedWeights.map((w, idx) => {
          const units = typeof w.unitsCount === 'number' && w.unitsCount > 0 ? w.unitsCount : 1;
          const syncedPrice = cleanedWeights.length === 1 && units === 1 ? resolvedUnitPrice : w.price;
          return { ...w, id: w.id || `u-${idx + 1}`, unitsCount: units, weightGrams: units * 1000, grams: units * 1000, price: syncedPrice };
        })
      : [{ id: 'u-1', label: resolvedUnitLabel, unitsCount: 1, weightGrams: 1000, grams: 1000, price: resolvedUnitPrice }];
  const kiloVariant = cleanedWeights.find((w) => (w.weightGrams || w.grams) === 1000);
  const derivedWeightPricePerKg =
    kiloVariant?.price ||
    (cleanedWeights[0] && (cleanedWeights[0].weightGrams || cleanedWeights[0].grams || 0) > 0
      ? Math.round(((cleanedWeights[0].price * 1000) / (cleanedWeights[0].weightGrams || cleanedWeights[0].grams || 250)) * 100) / 100
      : editingProduct.pricePerKg || 680);
  const derivedWeightCostPerKg =
    typeof editingProduct.costPerKg === 'number' && editingProduct.costPerKg > 0
      ? Math.round(editingProduct.costPerKg * 100) / 100
      : Math.round(derivedWeightPricePerKg * 0.65 * 100) / 100;
  const cleanPrimaryImg = (editingProduct.image || '').trim();
  const cleanedGallery = Array.from(
    new Set((editingProduct.gallery || []).map((u) => (typeof u === 'string' ? u.trim() : '')).filter((u) => Boolean(u) && u !== cleanPrimaryImg))
  );
  const cleanedHighlights = (editingProduct.adHighlights || []).map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean).slice(0, 3);
  const cleanedProofImages = Array.from(
    new Set((editingProduct.proofImages || []).map((u) => (typeof u === 'string' ? u.trim() : '')).filter(Boolean))
  );

  return sanitizeProductBarcodes({
    ...editingProduct,
    image: cleanPrimaryImg || '/images/products/royal-mix.jpg',
    gallery: cleanedGallery,
    videoUrl: editingProduct.videoUrl?.trim() || undefined,
    adHeadline: editingProduct.adHeadline?.trim() || undefined,
    adHighlights: cleanedHighlights.length > 0 ? cleanedHighlights : undefined,
    proofImages: cleanedProofImages.length > 0 ? cleanedProofImages : undefined,
    sellingMode: isUnit ? 'unit' : 'weight',
    ...(isUnit
      ? { unitLabel: resolvedUnitLabel, unitPrice: resolvedUnitPrice, unitCost: resolvedUnitCost, pricePerKg: resolvedUnitPrice, costPerKg: resolvedUnitCost }
      : { pricePerKg: derivedWeightPricePerKg, costPerKg: derivedWeightCostPerKg }),
    slug: editingProduct.slug.trim() || `${editingProduct.name.trim().toLowerCase().replace(/\s+/g, '-')}-${Date.now().toString().slice(-4)}`,
    roastOptions: isUnit ? editingProduct.roastOptions : editingProduct.roastOptions.length > 0 ? editingProduct.roastOptions : ['محمص مملح'],
    weights: isUnit ? normalizedUnitWeights : cleanedWeights.length > 0 ? cleanedWeights : [{ id: 'w-250', label: '250 جم', weightGrams: 250, price: 180 }],
    stockKg: typeof editingProduct.stockKg === 'number' && !isNaN(editingProduct.stockKg) ? editingProduct.stockKg : 50,
    showOnline: editingProduct.showOnline !== false,
    showInPos: editingProduct.showInPos !== false,
  });
}
