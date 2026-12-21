'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Barcode, Download, FileSpreadsheet, ListOrdered, Package, Plus, Scale, ShoppingBag, TrendingUp, Upload } from 'lucide-react';
import StatCard from '@/components/ui/StatCard';
import ExportMenu from '@/components/ui/ExportMenu';
import FilterToolbar from '@/components/ui/FilterToolbar';
import type { AdminRole, Category, Product, RoastOption, StoreSettings } from '@/types/store';
import { formatCategoryName } from '@/lib/defaults';
import { productMatchesBarcodeQuery } from '@/lib/pricing';
import {
  computeNextAvailableScalePlu,
  downloadScaleUploadXlsx,
  formatCanonicalScaleBarcode,
} from '@/lib/scale-plu';
import { renumberScaleProductsByCategory } from '@/lib/scale-renumber';
import { downloadCatalogExportWorkbook, downloadCatalogImportTemplate } from '@/modules/catalog/catalog-template';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { ALL_ROAST_OPTIONS } from '@/features/admin/admin.constants';
import { computeInventoryValuation } from '@/features/accounting/accounting.metrics';
import AdminProductEditorModal from './AdminProductEditorModal';
import AdminProductsTable from './AdminProductsTable';
import AdminProductDetailDrawer from './AdminProductDetailDrawer';
import CatalogPendingSyncBanner from './CatalogPendingSyncBanner';
import ProductBarcodePrintModal from './ProductBarcodePrintModal';
import { createBlankProductDraft, finalizeProductFromEditor } from './product-editor.helpers';

interface AdminProductsTabProps {
  products: Product[];
  categories: Category[];
  settings?: StoreSettings;
  currencySymbol: string;
  onOpenBarcodeSettings?: () => void;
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
  onOpenRapidBarcode: (mode?: 'bind_existing' | 'new_and_csv') => void;
  onOpenInventoryAdjustment: () => void;
  onToggleProductStock: (prodId: string) => void;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  saveCatalogImportBatch?: (
    allMergedProducts: Product[],
    touchedProducts: Product[],
    categories: Category[],
    successMsg: string,
    source?: 'excel_import' | 'rapid_barcode' | 'product_edit'
  ) => Promise<boolean>;
  adminToken?: string;
  refreshStore?: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function AdminProductsTab({
  products,
  categories,
  settings,
  currencySymbol,
  onOpenBarcodeSettings,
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
  saveCatalogImportBatch,
  adminToken,
  refreshStore,
  showToast,
}: AdminProductsTabProps) {
  const [productChannelFilter, setProductChannelFilter] = useState<'all' | 'pos' | 'pos_hidden'>('all');
  const [productRoastFilter, setProductRoastFilter] = useState<string>('all');
  const [productSort, setProductSort] = useState<'default' | 'price_asc' | 'price_desc' | 'rating_desc'>('default');
  const [productsPage, setProductsPage] = useState<number>(1);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [detailProductId, setDetailProductId] = useState<string | null>(null);
  const [barcodePrintProducts, setBarcodePrintProducts] = useState<Product[]>([]);

  const productsInventoryValuation = useMemo(() => {
    const val = computeInventoryValuation(products);
    return {
      totalStockKg: val.totalStockKg,
      totalUnitStockCount: val.totalUnitStockCount,
      weightProductsCount: val.weightProductsCount,
      unitProductsCount: val.unitProductsCount,
      totalCostValuation: val.totalWholesaleValue,
      totalRetailValuation: val.totalRetailValue,
      potentialInventoryProfit: val.expectedInventoryProfit,
      avgMarginPercent: val.avgMarginPercent,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      if (productCategoryFilter !== 'all' && p.categoryId !== productCategoryFilter) return false;
      if (productStockFilter === 'in' && !p.inStock) return false;
      if (productStockFilter === 'out' && p.inStock && (p.stockKg ?? 50) > 0) return false;
      if (productStockFilter === 'low' && (!p.inStock || (p.stockKg ?? 50) <= 0 || (p.stockKg ?? 50) > 5)) return false;
      if (productChannelFilter === 'pos' && p.showInPos === false) return false;
      if (productChannelFilter === 'pos_hidden' && p.showInPos !== false) return false;
      if (productRoastFilter !== 'all' && !(p.roastOptions || []).includes(productRoastFilter as RoastOption)) return false;
      if (productSearch.trim()) {
        const q = productSearch.trim().toLowerCase();
        return (
          (p.name || '').toLowerCase().includes(q) ||
          (p.subtitle || '').toLowerCase().includes(q) ||
          (p.origin || '').toLowerCase().includes(q) ||
          (p.badge || '').toLowerCase().includes(q) ||
          (p.slug || '').toLowerCase().includes(q) ||
          productMatchesBarcodeQuery(p, productSearch)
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
    productRoastFilter,
    productSort,
  ]);

  const paginatedProducts = useMemo(() => {
    const start = (productsPage - 1) * 25;
    return filteredProducts.slice(start, start + 25);
  }, [filteredProducts, productsPage]);

  const openCreateProductModal = () => {
    setIsCreatingProduct(true);
    setEditingProduct(createBlankProductDraft(categories, products));
  };

  const handleSaveProductModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !editingProduct.name.trim()) return;
    const finalProd = finalizeProductFromEditor(editingProduct);
    const nextList = isCreatingProduct
      ? [finalProd, ...products]
      : products.map((p) => (p.id === finalProd.id ? finalProd : p));
    const msg = isCreatingProduct
      ? `تمت إضافة "${finalProd.name}" إلى الكتالوج بنجاح`
      : `تم حفظ تعديلات "${finalProd.name}" بنجاح`;

    const saved = saveCatalogImportBatch
      ? await saveCatalogImportBatch(nextList, [finalProd], categories, msg, 'product_edit')
      : await updateStorePayload({ products: nextList }, msg);
    if (!saved) return;

    setEditingProduct(null);
    setIsCreatingProduct(false);
    updateUrlQueryParams({ tab: 'products', productModal: null }, { replace: true });
  };

  const handleDuplicateProduct = async (prod: Product) => {
    const isUnit = prod.sellingMode === 'unit';
    const freshPlu = !isUnit ? computeNextAvailableScalePlu(products) : undefined;
    const copy: Product = {
      ...prod,
      id: `prod-${Date.now()}`,
      slug: `${prod.slug}-copy-${Date.now().toString().slice(-3)}`,
      name: `${prod.name} (نسخة)`,
      pluCode: freshPlu,
      barcode: freshPlu ? formatCanonicalScaleBarcode(freshPlu, false) : undefined,
      additionalBarcodes: undefined,
    };
    await updateStorePayload({ products: [copy, ...products] }, `تم نسخ "${prod.name}"`);
  };

  const handleToggleProductShowInPos = async (prodId: string) => {
    await updateStorePayload({ products: products.map((p) => (p.id === prodId ? { ...p, showInPos: p.showInPos === false } : p)) }, 'تم تحديث قناة الكاشير (POS) للمنتج');
  };
  const handleBulkUpdateProducts = async (patch: Partial<Pick<Product, 'showInPos' | 'inStock'>>, msg: string) => {
    if (selectedProductIds.length === 0) return;
    const idSet = new Set(selectedProductIds);
    await updateStorePayload({ products: products.map((p) => (idSet.has(p.id) ? { ...p, ...patch } : p)) }, msg);
    setSelectedProductIds([]);
  };
  const handleDeleteProduct = async (prodId: string) => {
    await updateStorePayload({ products: products.filter((p) => p.id !== prodId) }, 'تم حذف المنتج من الكتالوج');
  };
  const handleRenumberScale = async () => {
    const { products: renumbered, assignedCount } = renumberScaleProductsByCategory(products);
    if (assignedCount <= 0) return;
    const confirmed = window.confirm(`إعادة ترقيم أصناف الميزان من 1 إلى ${assignedCount} بالترتيب حسب الأقسام؟\n\nملاحظة: بعد الترقيم اضغط «ملف إكسيل الميزان» لرفع الترقيم الجديد على الميزان.`);
    if (!confirmed) return;
    await updateStorePayload({ products: renumbered }, `تم إعادة ترقيم ${assignedCount} صنف على الميزان من 1 إلى ${assignedCount} حسب الأقسام — حمّل ملف إكسيل الميزان لرفعه`);
  };

  const resetAllFilters = () => {
    onProductSearchChange('');
    onProductCategoryFilterChange('all');
    onProductStockFilterChange('all');
    setProductChannelFilter('all');
    setProductRoastFilter('all');
    setProductSort('default');
    updateUrlQueryParams({ cat: null });
  };

  const detailProd = detailProductId ? products.find((p) => p.id === detailProductId) || null : null;

  return (
    <div className="space-y-4">
      {isFullAdmin && refreshStore && (
        <CatalogPendingSyncBanner
          adminToken={adminToken}
          refreshStore={refreshStore}
          showToast={showToast}
        />
      )}

      <FilterToolbar
        searchValue={productSearch}
        onSearchChange={onProductSearchChange}
        searchPlaceholder="ابحث بالاسم، المنشأ، الشارة، أو الباركود..."
        activeFiltersCount={
          (productCategoryFilter !== 'all' ? 1 : 0) +
          (productStockFilter !== 'all' ? 1 : 0) +
          (productChannelFilter !== 'all' ? 1 : 0) +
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
            <button
              type="button"
              onClick={async () => {
                const count = await downloadScaleUploadXlsx(products);
                if (count > 0) showToast(`تم حفظ ملف رفع الميزان جاهزاً (${count} صنف — ٦ أعمدة بدون عناوين)`);
              }}
              className="min-h-[40px] bg-[#D4AF37] hover:bg-[#c49f2e] text-[#231710] text-xs font-extrabold px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              title="تحميل ملف إكسيل الميزان الجاهز للرفع المباشر على برنامج الميزان (٦ أعمدة بدون عناوين)"
            >
              <Scale className="w-4 h-4 text-[#231710]" />
              <span>ملف إكسيل الميزان</span>
            </button>
            {isFullAdmin && (
              <button type="button" disabled={saving} onClick={handleRenumberScale} className="min-h-[40px] bg-white hover:bg-[#FAF6F0] border border-[#D4AF37] text-[#231710] text-xs font-extrabold px-3 py-2 rounded-xl flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50" title="إعادة ترقيم أصناف الميزان بالتسلسل (1، 2، 3...) حسب الأقسام وتوحيد باركود النظام والميزان">
                <ListOrdered className="w-4 h-4 text-[#9A6836]" />
                <span>إعادة ترقيم الميزان</span>
              </button>
            )}
            <ExportMenu
              label="تصدير / تمبلت ▾"
              items={[
                {
                  id: 'scale-plu',
                  label: 'تحميل ملف إكسيل رفع الميزان (٦ أعمدة جاهز للرفع)',
                  description: 'جميع أصناف الوزن (٢٠) وأصناف القطعة المربوطة (٢٩) بنفس باركود الميزان والنظام',
                  icon: <Scale className="w-4 h-4 text-[#9A6836]" />,
                  onClick: () => {
                    void downloadScaleUploadXlsx(products).then((count) => {
                      if (count > 0) {
                        showToast(`تم حفظ ملف إكسيل الميزان جاهزاً (${count} صنف)`);
                      }
                    });
                  },
                },
                {
                  id: 'new-products-template',
                  label: 'تحميل تمبلت منتجات جديدة (Excel)',
                  description: 'ملف Excel جاهز بجميع الأعمدة والأقسام لملء المنتجات الجديدة واستيرادها',
                  icon: <FileSpreadsheet className="w-4 h-4 text-emerald-700" />,
                  onClick: () => {
                    downloadCatalogImportTemplate(categories);
                    showToast('تم تحميل تمبلت استيراد المنتجات الجديدة (Excel .xlsx) بنجاح');
                  },
                },
                {
                  id: 'catalog-export-xlsx',
                  label: 'تصدير الكتالوج الحالي (Excel)',
                  description: 'تصدير جميع أصناف المحل والباركودات والأسعار والكميات بأعمدة منفصلة',
                  icon: <Download className="w-4 h-4 text-blue-700" />,
                  onClick: () => {
                    downloadCatalogExportWorkbook(products, categories);
                    showToast('تم تصدير كتالوج المنتجات بالكامل إلى ملف Excel (.xlsx) بنجاح');
                  },
                },
              ]}
            />
            {isFullAdmin && (
              <>
                <button type="button" onClick={() => onOpenRapidBarcode('new_and_csv')} className="min-h-[40px] bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition cursor-pointer" title="تحميل تمبلت Excel أو استيراد منتجات جديدة بالباركود والكمية">
                  <Upload className="w-4 h-4" />
                  <span>استيراد Excel</span>
                </button>
                <button type="button" onClick={() => onOpenRapidBarcode('bind_existing')} className="min-h-[40px] bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition cursor-pointer" title="تكويد سريع بقارئ الباركود">
                  <Barcode className="w-4 h-4 text-blue-700" />
                  <span>تكويد سريع بالباركود</span>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select value={productChannelFilter} onChange={(e) => setProductChannelFilter(e.target.value as 'all' | 'pos' | 'pos_hidden')} className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]">
                <option value="all">ظهور الكاشير (POS): الكل</option>
                <option value="pos">متاح بالكاشير (POS)</option>
                <option value="pos_hidden">مخفي عن الكاشير (POS)</option>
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
        allProducts={products}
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
          <StatCard
            title="إجمالي رصيد المخزن الفعلي"
            value={`${productsInventoryValuation.totalStockKg.toLocaleString('ar-EG')} كجم`}
            subtitle={`${productsInventoryValuation.weightProductsCount} صنف وزن${productsInventoryValuation.totalUnitStockCount > 0 ? ` • ${productsInventoryValuation.totalUnitStockCount.toLocaleString('ar-EG')} قطعة (${productsInventoryValuation.unitProductsCount} صنف)` : ''}`}
            tone="blue"
            icon={<Scale className="w-5 h-5" />}
          />
          <StatCard title="قيمة المخزون بالتكلفة" value={`${productsInventoryValuation.totalCostValuation.toLocaleString('ar-EG')} ج.م`} subtitle="تكلفة البضاعة الفعلية بالمخزن (بدون التغليف)" tone="default" icon={<Package className="w-5 h-5" />} />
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
        onPrintBarcode={(prod) => setBarcodePrintProducts([prod])}
        onBulkPrintSelectedBarcodes={() => {
          const picked = products.filter((p) => selectedProductIds.includes(p.id));
          if (picked.length > 0) {
            setBarcodePrintProducts(picked);
          }
        }}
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
        onToggleShowInPos={handleToggleProductShowInPos}
        onPrintBarcode={(prod) => setBarcodePrintProducts([prod])}
      />

      <ProductBarcodePrintModal
        open={barcodePrintProducts.length > 0}
        products={barcodePrintProducts}
        categories={categories}
        settings={settings}
        currencySymbol={currencySymbol}
        canEditSettings={isFullAdmin}
        onClose={() => setBarcodePrintProducts([])}
        onOpenBarcodeSettings={onOpenBarcodeSettings}
        showToast={showToast}
      />
    </div>
  );
}
