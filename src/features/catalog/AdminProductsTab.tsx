'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Barcode, Package, Plus, Scale, ShoppingBag, TrendingUp } from 'lucide-react';
import StatCard from '@/components/ui/StatCard';
import ExportMenu from '@/components/ui/ExportMenu';
import FilterToolbar from '@/components/ui/FilterToolbar';
import type { AdminRole, Category, Product, RoastOption, WeightVariant } from '@/types/store';
import { formatCategoryName } from '@/lib/defaults';
import { normalizeBarcodeScanInput } from '@/lib/pricing';
import { downloadScalePluCsv } from '@/lib/scale-plu';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { ALL_ROAST_OPTIONS } from '@/features/admin/admin.constants';
import AdminProductEditorModal from './AdminProductEditorModal';
import AdminProductsTable from './AdminProductsTable';
import AdminProductDetailDrawer from './AdminProductDetailDrawer';

interface AdminProductsTabProps {
  products: Product[];
  categories: Category[];
  currencySymbol: string;
  isFullAdmin: boolean;
  currentRole: AdminRole;
  saving: boolean;
  productSearch: string;
  onProductSearchChange: (val: string) => void;
  productCategoryFilter: string;
  onProductCategoryFilterChange: (val: string) => void;
  productStockFilter: 'all' | 'in' | 'low' | 'out';
  onProductStockFilterChange: (val: 'all' | 'in' | 'low' | 'out') => void;
  editingProduct: Product | null;
  setEditingProduct: React.Dispatch<React.SetStateAction<Product | null>>;
  isCreatingProduct: boolean;
  setIsCreatingProduct: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenRapidBarcode: () => void;
  onOpenInventoryAdjustment: () => void;
  onToggleProductStock: (prodId: string) => void;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function AdminProductsTab({
  products,
  categories,
  currencySymbol,
  isFullAdmin,
  currentRole,
  saving,
  productSearch,
  onProductSearchChange,
  productCategoryFilter,
  onProductCategoryFilterChange,
  productStockFilter,
  onProductStockFilterChange,
  editingProduct,
  setEditingProduct,
  isCreatingProduct,
  setIsCreatingProduct,
  onOpenRapidBarcode,
  onOpenInventoryAdjustment,
  onToggleProductStock,
  updateStorePayload,
  showToast,
}: AdminProductsTabProps) {
  const [productChannelFilter, setProductChannelFilter] = useState<'all' | 'online' | 'pos' | 'hidden'>('all');
  const [productFeaturedFilter, setProductFeaturedFilter] = useState<'all' | 'featured' | 'regular'>('all');
  const [productRoastFilter, setProductRoastFilter] = useState<string>('all');
  const [productSort, setProductSort] = useState<'default' | 'price_asc' | 'price_desc' | 'rating_desc'>('default');
  const [productsPage, setProductsPage] = useState<number>(1);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [detailProductId, setDetailProductId] = useState<string | null>(null);

  const productsInventoryValuation = useMemo(() => {
    let totalStockKg = 0;
    let totalCostValuation = 0;
    let totalRetailValuation = 0;
    let marginSum = 0;
    let marginCount = 0;
    for (const p of products) {
      const stockKg = typeof p.stockKg === 'number' ? Math.max(0, p.stockKg) : 0;
      const w1000 = p.weights?.find((w) => w.weightGrams === 1000 || w.grams === 1000);
      const retailPerKg =
        typeof p.pricePerKg === 'number' && p.pricePerKg > 0
          ? p.pricePerKg
          : w1000?.price || (p.weights?.[0]?.price ? p.weights[0].price * 4 : 400);
      const costPerKg =
        typeof p.costPerKg === 'number' && p.costPerKg > 0
          ? p.costPerKg
          : Math.round(retailPerKg * 0.68);
      const fullCostPerKg = costPerKg + (typeof p.packagingCost === 'number' ? p.packagingCost : 0);
      totalStockKg += stockKg;
      totalCostValuation += stockKg * fullCostPerKg;
      totalRetailValuation += stockKg * retailPerKg;
      if (retailPerKg > 0) {
        marginSum += ((retailPerKg - fullCostPerKg) / retailPerKg) * 100;
        marginCount += 1;
      }
    }
    return {
      totalStockKg: Math.round(totalStockKg * 100) / 100,
      totalCostValuation: Math.round(totalCostValuation * 100) / 100,
      totalRetailValuation: Math.round(totalRetailValuation * 100) / 100,
      potentialInventoryProfit: Math.round((totalRetailValuation - totalCostValuation) * 100) / 100,
      avgMarginPercent: marginCount > 0 ? Math.round((marginSum / marginCount) * 10) / 10 : 0,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      if (productCategoryFilter !== 'all' && p.categoryId !== productCategoryFilter) return false;
      if (productStockFilter === 'in' && !p.inStock) return false;
      if (productStockFilter === 'out' && p.inStock && (p.stockKg ?? 50) > 0) return false;
      if (productStockFilter === 'low' && (!p.inStock || (p.stockKg ?? 50) <= 0 || (p.stockKg ?? 50) > 5)) return false;
      if (productFeaturedFilter === 'featured' && !p.featured) return false;
      if (productFeaturedFilter === 'regular' && p.featured) return false;
      if (productChannelFilter === 'online' && p.showOnline === false) return false;
      if (productChannelFilter === 'pos' && p.showInPos === false) return false;
      if (productChannelFilter === 'hidden' && p.showOnline !== false && p.showInPos !== false) return false;
      if (productRoastFilter !== 'all' && !p.roastOptions.includes(productRoastFilter as RoastOption)) return false;
      if (productSearch.trim()) {
        const q = productSearch.trim().toLowerCase();
        const qNorm = normalizeBarcodeScanInput(productSearch).trim().toLowerCase();
        const prodBc = normalizeBarcodeScanInput(p.barcode || '').toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.subtitle.toLowerCase().includes(q) ||
          p.origin.toLowerCase().includes(q) ||
          (p.badge || '').toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (qNorm.length > 0 && prodBc.includes(qNorm))
        );
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const minA = a.weights[0]?.price || 0;
      const minB = b.weights[0]?.price || 0;
      if (productSort === 'price_asc') return minA - minB;
      if (productSort === 'price_desc') return minB - minA;
      if (productSort === 'rating_desc') return (b.rating || 5) - (a.rating || 5);
      return 0;
    });
  }, [
    products,
    productCategoryFilter,
    productStockFilter,
    productChannelFilter,
    productFeaturedFilter,
    productRoastFilter,
    productSearch,
    productSort,
  ]);

  useEffect(() => {
    setProductsPage(1);
  }, [
    productSearch,
    productCategoryFilter,
    productStockFilter,
    productChannelFilter,
    productFeaturedFilter,
    productRoastFilter,
    productSort,
  ]);

  const paginatedProducts = useMemo(() => {
    const start = (productsPage - 1) * 25;
    return filteredProducts.slice(start, start + 25);
  }, [filteredProducts, productsPage]);

  const openCreateProductModal = () => {
    const blankProduct: Product = {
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
        { id: 'w-250', label: '250 جم (ربع كيلو)', weightGrams: 250, price: 180, originalPrice: 205 },
        { id: 'w-500', label: '500 جم (نصف كيلو)', weightGrams: 500, price: 350, originalPrice: 395 },
        { id: 'w-1000', label: '1 كجم (كيلو كامل)', weightGrams: 1000, price: 680, originalPrice: 760 },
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
    setIsCreatingProduct(true);
    setEditingProduct(blankProduct);
  };

  const handleSaveProductModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !editingProduct.name.trim()) return;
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
    const cleanedGallery = Array.from(new Set((editingProduct.gallery || []).map((u) => (typeof u === 'string' ? u.trim() : '')).filter((u) => Boolean(u) && u !== cleanPrimaryImg)));
    const cleanedHighlights = (editingProduct.adHighlights || []).map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean).slice(0, 3);
    const cleanedProofImages = Array.from(new Set((editingProduct.proofImages || []).map((u) => (typeof u === 'string' ? u.trim() : '')).filter(Boolean)));
    const normalizedBarcode = normalizeBarcodeScanInput(editingProduct.barcode || '').trim();

    const finalProd: Product = {
      ...editingProduct,
      barcode: normalizedBarcode || undefined,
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
    };

    if (isCreatingProduct) {
      await updateStorePayload({ products: [finalProd, ...products] }, `تمت إضافة "${finalProd.name}" إلى المتجر بنجاح`);
    } else {
      await updateStorePayload({ products: products.map((p) => (p.id === finalProd.id ? finalProd : p)) }, `تم حفظ تعديلات "${finalProd.name}" بنجاح`);
    }
    setEditingProduct(null);
    setIsCreatingProduct(false);
    updateUrlQueryParams({ tab: 'products', productModal: null }, { replace: true });
  };

  const handleDuplicateProduct = async (prod: Product) => {
    const copy: Product = { ...prod, id: `prod-${Date.now()}`, slug: `${prod.slug}-copy-${Date.now().toString().slice(-3)}`, name: `${prod.name} (نسخة)` };
    await updateStorePayload({ products: [copy, ...products] }, `تم نسخ "${prod.name}"`);
  };

  const handleToggleProductFeatured = async (prodId: string) => {
    await updateStorePayload({ products: products.map((p) => (p.id === prodId ? { ...p, featured: !p.featured } : p)) }, 'تم تحديث حالة تمييز المنتج');
  };
  const handleToggleProductShowOnline = async (prodId: string) => {
    await updateStorePayload({ products: products.map((p) => (p.id === prodId ? { ...p, showOnline: p.showOnline === false } : p)) }, 'تم تحديث قناة المتجر الإلكتروني للمنتج');
  };
  const handleToggleProductShowInPos = async (prodId: string) => {
    await updateStorePayload({ products: products.map((p) => (p.id === prodId ? { ...p, showInPos: p.showInPos === false } : p)) }, 'تم تحديث قناة الكاشير (POS) للمنتج');
  };
  const handleBulkUpdateProducts = async (patch: Partial<Pick<Product, 'showOnline' | 'showInPos' | 'inStock'>>, msg: string) => {
    if (selectedProductIds.length === 0) return;
    const idSet = new Set(selectedProductIds);
    await updateStorePayload({ products: products.map((p) => (idSet.has(p.id) ? { ...p, ...patch } : p)) }, msg);
    setSelectedProductIds([]);
  };
  const handleDeleteProduct = async (prodId: string) => {
    await updateStorePayload({ products: products.filter((p) => p.id !== prodId) }, 'تم حذف المنتج من المتجر');
  };

  const resetAllFilters = () => {
    onProductSearchChange('');
    onProductCategoryFilterChange('all');
    onProductStockFilterChange('all');
    setProductChannelFilter('all');
    setProductFeaturedFilter('all');
    setProductRoastFilter('all');
    setProductSort('default');
    updateUrlQueryParams({ cat: null });
  };

  const detailProd = detailProductId ? products.find((p) => p.id === detailProductId) || null : null;

  return (
    <div className="space-y-4">
      <FilterToolbar
        searchValue={productSearch}
        onSearchChange={onProductSearchChange}
        searchPlaceholder="ابحث بالاسم، المنشأ، الشارة، أو الرابط..."
        activeFiltersCount={
          (productCategoryFilter !== 'all' ? 1 : 0) +
          (productStockFilter !== 'all' ? 1 : 0) +
          (productChannelFilter !== 'all' ? 1 : 0) +
          (productFeaturedFilter !== 'all' ? 1 : 0) +
          (productRoastFilter !== 'all' ? 1 : 0) +
          (productSort !== 'default' ? 1 : 0)
        }
        onResetFilters={resetAllFilters}
        primarySlot={
          <>
            <select
              value={productCategoryFilter}
              onChange={(e) => {
                const val = e.target.value;
                onProductCategoryFilterChange(val);
                updateUrlQueryParams({ cat: val === 'all' ? null : val });
              }}
              className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
            >
              <option value="all">جميع الأقسام ({categories.length})</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{formatCategoryName(c.name)}</option>
              ))}
            </select>
            <select
              value={productStockFilter}
              onChange={(e) => onProductStockFilterChange(e.target.value as 'all' | 'in' | 'low' | 'out')}
              className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
            >
              <option value="all">كل حالات التوفر</option>
              <option value="in">متوفر في المخزون</option>
              <option value="low">نواقص حرجة (5 كجم فأقل)</option>
              <option value="out">غير متوفر (نافد)</option>
            </select>
          </>
        }
        actionsSlot={
          <div className="flex flex-wrap items-center gap-2">
            <ExportMenu
              label="تصدير ▾"
              items={[
                {
                  id: 'scale-plu',
                  label: 'تصدير شيت الميزان (PLU CSV)',
                  description: 'تصدير أصناف وأكواد وأسعار الميزان الإلكتروني',
                  icon: <Scale className="w-4 h-4 text-[#9A6836]" />,
                  onClick: () => {
                    downloadScalePluCsv(products);
                    showToast('تم تصدير ملف أصناف وأسعار الميزان الإلكتروني (PLU CSV) بنجاح');
                  },
                },
              ]}
            />
            {isFullAdmin && (
              <>
                <button type="button" onClick={onOpenRapidBarcode} className="min-h-[40px] bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition cursor-pointer" title="تكويد سريع بقارئ الباركود 20 شعاع أو استيراد شيت CSV للماركت">
                  <Barcode className="w-4 h-4 text-blue-700" />
                  <span>تكويد سريع بالباركود / CSV</span>
                </button>
                <button type="button" onClick={onOpenInventoryAdjustment} className="min-h-[40px] bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-[#231710] text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition cursor-pointer">
                  <Scale className="w-4 h-4 text-[#9A6836]" />
                  <span>تسوية الجرد الفعلي للمخزون</span>
                </button>
                <button type="button" onClick={openCreateProductModal} className="min-h-[40px] bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer">
                  <Plus className="w-4 h-4 text-white" />
                  <span>إضافة منتج جديد</span>
                </button>
              </>
            )}
          </div>
        }
        advancedChildren={
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select value={productChannelFilter} onChange={(e) => setProductChannelFilter(e.target.value as 'all' | 'online' | 'pos' | 'hidden')} className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]">
                <option value="all">قنوات البيع: الكل</option>
                <option value="online">متاح بالمتجر الإلكتروني</option>
                <option value="pos">متاح بالكاشير (POS)</option>
                <option value="hidden">مخفي من قناة واحدة على الأقل</option>
              </select>
              <select value={productFeaturedFilter} onChange={(e) => setProductFeaturedFilter(e.target.value as 'all' | 'featured' | 'regular')} className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]">
                <option value="all">التمييز: الكل</option>
                <option value="featured">مميز في الرئيسية</option>
                <option value="regular">غير مميز</option>
              </select>
              <select value={productSort} onChange={(e) => setProductSort(e.target.value as 'default' | 'price_asc' | 'price_desc' | 'rating_desc')} className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]">
                <option value="default">الترتيب: الافتراضي</option>
                <option value="price_asc">السعر: الأقل أولاً</option>
                <option value="price_desc">السعر: الأعلى أولاً</option>
                <option value="rating_desc">التقييم: الأعلى أولاً</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E8E0D5]">
              <span className="text-xs font-bold text-[#6B5A4E] ml-1">فلترة حسب التحميص:</span>
              <button type="button" onClick={() => setProductRoastFilter('all')} className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${productRoastFilter === 'all' ? 'bg-[#231710] text-white' : 'bg-white text-[#231710] border border-[#E8E0D5] hover:bg-[#FAF6F0]'}`}>كل التحميصات</button>
              {ALL_ROAST_OPTIONS.map((roast) => (
                <button key={roast} type="button" onClick={() => setProductRoastFilter(roast)} className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${productRoastFilter === roast ? 'bg-[#231710] text-white' : 'bg-white text-[#231710] border border-[#E8E0D5] hover:bg-[#FAF6F0]'}`}>
                  {roast}
                </button>
              ))}
            </div>
          </div>
        }
      />

      <AdminProductEditorModal
        editingProduct={editingProduct}
        isCreatingProduct={isCreatingProduct}
        categories={categories}
        currencySymbol={currencySymbol}
        saving={saving}
        onChange={setEditingProduct}
        onClose={() => {
          setEditingProduct(null);
          setIsCreatingProduct(false);
          updateUrlQueryParams({ productModal: null });
        }}
        onSubmit={handleSaveProductModal}
      />

      {(isFullAdmin || currentRole === 'accountant') && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard title="إجمالي الوزن الفعلي بالمخزن" value={`${productsInventoryValuation.totalStockKg.toLocaleString('ar-EG')} كجم`} subtitle={`موزعة على ${products.length} صنف`} tone="blue" icon={<Scale className="w-5 h-5" />} />
          <StatCard title="قيمة المخزون بالتكلفة" value={`${productsInventoryValuation.totalCostValuation.toLocaleString('ar-EG')} ج.م`} subtitle="شامل تكلفة الخامات والتغليف" tone="default" icon={<Package className="w-5 h-5" />} />
          <StatCard title="قيمة المخزون بسعر البيع" value={`${productsInventoryValuation.totalRetailValuation.toLocaleString('ar-EG')} ج.م`} subtitle="تقييم البيع التقديري للكيلو" tone="accent" icon={<ShoppingBag className="w-5 h-5" />} />
          <StatCard title="الربح الكامن من المخزون" value={`+${productsInventoryValuation.potentialInventoryProfit.toLocaleString('ar-EG')} ج.م`} subtitle="متوسط هامش الربح للصنف" tone="emerald" icon={<TrendingUp className="w-5 h-5" />} trend={{ label: `${productsInventoryValuation.avgMarginPercent}%`, tone: 'positive' }} />
        </div>
      )}

      <AdminProductsTable
        filteredCount={filteredProducts.length}
        paginatedProducts={paginatedProducts}
        productsPage={productsPage}
        onPageChange={setProductsPage}
        categories={categories}
        currencySymbol={currencySymbol}
        isFullAdmin={isFullAdmin}
        selectedProductIds={selectedProductIds}
        onSelectedIdsChange={setSelectedProductIds}
        onBulkUpdate={handleBulkUpdateProducts}
        onResetFilters={resetAllFilters}
        onOpenDetail={setDetailProductId}
        onEdit={(prod) => {
          setIsCreatingProduct(false);
          setEditingProduct(prod);
          updateUrlQueryParams({ productModal: prod.slug });
        }}
        onDelete={handleDeleteProduct}
        onToggleStock={onToggleProductStock}
      />

      <AdminProductDetailDrawer
        detailProd={detailProd}
        categories={categories}
        currencySymbol={currencySymbol}
        isFullAdmin={isFullAdmin}
        currentRole={currentRole}
        onClose={() => setDetailProductId(null)}
        onEdit={(prod) => {
          setIsCreatingProduct(false);
          setEditingProduct(prod);
          updateUrlQueryParams({ productModal: prod.slug });
        }}
        onDuplicate={handleDuplicateProduct}
        onToggleStock={onToggleProductStock}
        onToggleShowOnline={handleToggleProductShowOnline}
        onToggleShowInPos={handleToggleProductShowInPos}
        onToggleFeatured={handleToggleProductFeatured}
      />
    </div>
  );
}
