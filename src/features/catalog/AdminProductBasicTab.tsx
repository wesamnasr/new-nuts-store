'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Image as ImageIcon,
  Loader2,
  Package,
  Scale,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import type { Category, Product } from '@/types/store';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import { compressAndUploadAdminImage } from '@/lib/admin-image-upload';
import {
  findProductBarcodeCollision,
  normalizeBarcodeScanInput,
  sanitizeAdditionalBarcodes,
} from '@/lib/product-barcodes';
import {
  applyProductSalePrice,
  getResolvedCostPrice,
  getResolvedSalePrice,
  sanitizeDecimalText,
  switchProductSellingMode,
  type ProductEditorTabId,
} from './product-editor.helpers';
import DualPieceSaleSection from './DualPieceSaleSection';

interface AdminProductBasicTabProps {
  editingProduct: Product;
  allProducts?: Product[];
  isCreatingProduct: boolean;
  categories: Category[];
  currencySymbol: string;
  nameInputRef: React.RefObject<HTMLInputElement | null>;
  validationError: string | null;
  onClearValidationError: () => void;
  onChange: React.Dispatch<React.SetStateAction<Product | null>>;
  onJumpToTab: (tab: ProductEditorTabId) => void;
}

export default function AdminProductBasicTab({
  editingProduct,
  allProducts = [],
  isCreatingProduct,
  categories,
  currencySymbol,
  nameInputRef,
  validationError,
  onClearValidationError,
  onChange,
  onJumpToTab,
}: AdminProductBasicTabProps) {
  const isUnit = editingProduct.sellingMode === 'unit';
  const isDualPiece = !isUnit && Boolean(editingProduct.allowPieceSale);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const salePriceValue = getResolvedSalePrice(editingProduct);
  const costPriceValue = getResolvedCostPrice(editingProduct);
  const stockValue = editingProduct.stockKg ?? 0;

  const [priceDraft, setPriceDraft] = useState(() => (salePriceValue > 0 ? String(salePriceValue) : ''));
  const [costDraft, setCostDraft] = useState(() => (costPriceValue > 0 ? String(costPriceValue) : ''));
  const [stockDraft, setStockDraft] = useState(() => String(stockValue));

  useEffect(() => {
    setPriceDraft(salePriceValue > 0 ? String(salePriceValue) : '');
    setCostDraft(costPriceValue > 0 ? String(costPriceValue) : '');
    setStockDraft(String(stockValue));
    // Re-sync drafts only when switching product or selling mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingProduct.id, editingProduct.sellingMode]);

  const primaryClean = normalizeBarcodeScanInput(editingProduct.barcode || '').trim();
  const isRealPrimary = Boolean(primaryClean && !/^(20|29)\d{4}$/.test(primaryClean));
  const variantCodes = (editingProduct.weights || [])
    .map((w) => normalizeBarcodeScanInput(w.barcode || '').trim())
    .filter(Boolean);
  const extraBarcodesCount = sanitizeAdditionalBarcodes(
    primaryClean,
    editingProduct.additionalBarcodes,
    variantCodes
  ).length;
  const primaryCollision = primaryClean
    ? findProductBarcodeCollision(allProducts, editingProduct.id, primaryClean)
    : null;

  const marginPercent =
    salePriceValue > 0 && costPriceValue > 0
      ? Math.round(((salePriceValue - costPriceValue) / salePriceValue) * 100)
      : null;

  const handleSalePriceChange = (raw: string) => {
    const clean = sanitizeDecimalText(raw);
    setPriceDraft(clean);
    if (validationError) onClearValidationError();
    const parsed = clean === '' ? 0 : Number(clean);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onChange(applyProductSalePrice(editingProduct, parsed, isCreatingProduct));
  };

  const handleCostPriceChange = (raw: string) => {
    const clean = sanitizeDecimalText(raw);
    setCostDraft(clean);
    const parsed = clean === '' ? 0 : Number(clean);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onChange(
      isUnit
        ? { ...editingProduct, unitCost: parsed, costPerKg: parsed }
        : { ...editingProduct, costPerKg: parsed }
    );
  };

  const handleStockChange = (raw: string) => {
    const clean = sanitizeDecimalText(raw);
    setStockDraft(clean);
    const parsed = clean === '' ? 0 : Number(clean);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onChange({ ...editingProduct, stockKg: parsed });
  };

  const handleQuickImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setImageError('يرجى اختيار ملف صورة صالح');
      return;
    }
    setImageError(null);
    setUploadingImage(true);
    try {
      const url = await compressAndUploadAdminImage(file);
      if (url) onChange((prev) => (prev ? { ...prev, image: url } : prev));
    } catch (err: unknown) {
      setImageError(err instanceof Error ? err.message : 'تعذر رفع الصورة');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {validationError && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-300 px-3.5 py-2.5 text-xs font-bold text-rose-900">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* 1. Product Name & Category */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-7">
          <label className="block text-xs font-extrabold mb-1.5 text-slate-900">
            اسم المنتج <span className="text-rose-600">*</span>
          </label>
          <input
            ref={nameInputRef}
            type="text"
            value={editingProduct.name}
            onChange={(e) => {
              onChange({ ...editingProduct, name: e.target.value });
              if (validationError) onClearValidationError();
            }}
            placeholder="مثال: فستق أمريكي محمص أو بن تركي سادة"
            className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold text-slate-900 outline-none focus:border-blue-600"
          />
        </div>

        <div className="sm:col-span-5">
          <label className="block text-xs font-extrabold mb-1.5 text-slate-900">
            القسم <span className="text-rose-600">*</span>
          </label>
          <select
            value={editingProduct.categoryId}
            onChange={(e) => onChange({ ...editingProduct, categoryId: e.target.value })}
            className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-blue-600"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {formatCategoryName(c.name)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 2. Selling Mode, Price, Cost & Stock */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold text-slate-900">طريقة البيع والتسعير</span>
            {marginPercent !== null && (
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                  marginPercent >= 18
                    ? 'bg-emerald-100 text-emerald-900'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                هامش الربح: {marginPercent}%
              </span>
            )}
          </div>

          <div className="inline-flex flex-wrap bg-white p-1 rounded-xl border border-slate-200 gap-1">
            <button
              type="button"
              onClick={() => onChange(switchProductSellingMode(editingProduct, 'weight'))}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                !isUnit && !isDualPiece
                  ? 'bg-[#231710] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>بالوزن (كجم)</span>
            </button>
            <button
              type="button"
              onClick={() => onChange(switchProductSellingMode(editingProduct, 'dual'))}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isDualPiece
                  ? 'bg-[#D4AF37] text-[#231710]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>وزن + بالقطعة</span>
            </button>
            <button
              type="button"
              onClick={() => onChange(switchProductSellingMode(editingProduct, 'unit'))}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isUnit ? 'bg-[#231710] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>بالقطعة / العبوة فقط</span>
            </button>
          </div>
        </div>

        <div className={`grid grid-cols-1 ${isUnit ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-3`}>
          <div>
            <label className="block text-xs font-bold mb-1 text-slate-800">
              {isUnit ? `سعر البيع (${currencySymbol})` : `سعر الكيلو (${currencySymbol})`}
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={priceDraft}
              onChange={(e) => handleSalePriceChange(e.target.value)}
              placeholder="0"
              className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono font-extrabold text-emerald-800 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1 text-slate-800">
              {isUnit ? `التكلفة (${currencySymbol})` : `تكلفة الكيلو (${currencySymbol})`}
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={costDraft}
              onChange={(e) => handleCostPriceChange(e.target.value)}
              placeholder="اختياري"
              className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono font-bold text-slate-900 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1 text-slate-800">
              {isUnit ? `الرصيد (${editingProduct.unitLabel || 'قطعة'})` : 'الرصيد المتوفر (كجم)'}
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={stockDraft}
              onChange={(e) => handleStockChange(e.target.value)}
              placeholder="0"
              className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono font-bold text-slate-900 outline-none focus:border-blue-600"
            />
          </div>

          {isUnit && (
            <div>
              <label className="block text-xs font-bold mb-1 text-slate-800">اسم الوحدة</label>
              <input
                type="text"
                value={editingProduct.unitLabel || ''}
                onChange={(e) => onChange({ ...editingProduct, unitLabel: e.target.value })}
                placeholder="عبوة / قطعة / كيس"
                className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-blue-600"
              />
            </div>
          )}
        </div>

        {isDualPiece && (
          <DualPieceSaleSection
            editingProduct={editingProduct}
            currencySymbol={currencySymbol}
            onChange={onChange}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
          <span>
            {isUnit
              ? `العبوات المسجلة حالياً: ${editingProduct.weights.length}`
              : 'أوزان الربع والنصف والكيلو بتتحدث تلقائياً عند تعديل سعر الكيلو.'}
          </span>
          <button
            type="button"
            onClick={() => onJumpToTab('advanced')}
            className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>
              {isUnit ? 'إضافة باقات أو عروض عبوات' : 'تخصيص الأوزان وخيارات التحميص'}
            </span>
          </button>
        </div>
      </div>

      {/* 3. Primary Barcode + Quick Image Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
              <Barcode className="w-4 h-4 text-blue-700" />
              <span>الباركود الأساسي</span>
            </label>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                isRealPrimary
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {isRealPrimary ? 'باركود فعلي' : 'اختياري'}
            </span>
          </div>

          <input
            type="text"
            dir="ltr"
            value={editingProduct.barcode || ''}
            onChange={(e) => {
              const nextPrimary = normalizeBarcodeScanInput(e.target.value) || undefined;
              const nextAdditional = sanitizeAdditionalBarcodes(
                nextPrimary,
                editingProduct.additionalBarcodes,
                variantCodes
              );
              onChange({
                ...editingProduct,
                barcode: nextPrimary,
                additionalBarcodes: nextAdditional.length > 0 ? nextAdditional : undefined,
              });
            }}
            placeholder="امسح الباركود بالماسح مباشرة..."
            className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-sm font-mono font-bold text-slate-900 outline-none focus:border-blue-600"
          />

          {primaryCollision && (
            <p className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>مسجّل بالفعل لصنف «{primaryCollision.name}»</span>
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-slate-500">
              {extraBarcodesCount > 0 || editingProduct.pluCode
                ? `${extraBarcodesCount > 0 ? `+${extraBarcodesCount} باركود إضافي` : ''}${extraBarcodesCount > 0 && editingProduct.pluCode ? ' • ' : ''}${editingProduct.pluCode ? `PLU #${editingProduct.pluCode}` : ''}`
                : 'تقدر تضيف باركودات متعددة أو رقم ميزان'}
            </span>
            <button
              type="button"
              onClick={() => onJumpToTab('advanced')}
              className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer shrink-0"
            >
              إدارة الباركودات
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
              <ImageIcon className="w-4 h-4 text-blue-700" />
              <span>صورة المنتج</span>
            </span>
            <button
              type="button"
              onClick={() => onJumpToTab('storefront')}
              className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
            >
              المعرض والصور الجاهزة
            </button>
          </div>

          <div className="flex items-center gap-3">
            <img
              src={getSafeImageUrl(editingProduct.image)}
              alt={editingProduct.name || 'صورة المنتج'}
              className="w-12 h-12 rounded-xl object-cover border border-slate-200 bg-slate-50 shrink-0"
            />
            <div className="flex-1 min-w-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleQuickImageUpload(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-900 flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
              >
                {uploadingImage ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري ضغط ورفع الصورة...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>اختيار أو تغيير الصورة</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {imageError ? (
            <p className="text-[11px] font-bold text-rose-700">{imageError}</p>
          ) : (
            <p className="text-[11px] text-slate-500">
              يتم ضغط الصورة تلقائياً لتكون سريعة على المتجر والكاشير.
            </p>
          )}
        </div>
      </div>

      {/* 4. Availability & POS Visibility Switches */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 cursor-pointer hover:bg-slate-50 transition">
          <span className="text-xs font-extrabold text-slate-900">متوفر للبيع</span>
          <input
            type="checkbox"
            checked={editingProduct.inStock}
            onChange={(e) => onChange({ ...editingProduct, inStock: e.target.checked })}
            className="w-4 h-4 rounded accent-emerald-700 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 cursor-pointer hover:bg-slate-50 transition">
          <span className="text-xs font-bold text-slate-900">يظهر في الكاشير (POS)</span>
          <input
            type="checkbox"
            checked={editingProduct.showInPos !== false}
            onChange={(e) => onChange({ ...editingProduct, showInPos: e.target.checked })}
            className="w-4 h-4 rounded accent-blue-700 cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
}
