'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Package, Save, SlidersHorizontal, X } from 'lucide-react';
import type { Category, Product } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import { getCalculatedPiecePrice, hasDualPieceSale } from '@/lib/pricing';
import { preventEnterFormSubmit } from '@/lib/form-guards';
import AdminProductBasicTab from './AdminProductBasicTab';
import { getResolvedSalePrice, type ProductEditorTabId } from './product-editor.helpers';
import AdminProductStorefrontTab from './AdminProductStorefrontTab';
import AdminProductAdvancedTab from './AdminProductAdvancedTab';

interface AdminProductEditorModalProps {
  editingProduct: Product | null;
  allProducts?: Product[];
  isCreatingProduct: boolean;
  categories: Category[];
  currencySymbol: string;
  saving: boolean;
  onChange: React.Dispatch<React.SetStateAction<Product | null>>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function AdminProductEditorModal({
  editingProduct,
  allProducts,
  isCreatingProduct,
  categories,
  currencySymbol,
  saving,
  onChange,
  onClose,
  onSubmit,
}: AdminProductEditorModalProps) {
  const [activeTab, setActiveTab] = useState<ProductEditorTabId>('basic');
  const [validationError, setValidationError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const productId = editingProduct?.id ?? null;

  useEffect(() => {
    if (!productId) return;
    setActiveTab('basic');
    setValidationError(null);
    if (isCreatingProduct) {
      setTimeout(() => nameInputRef.current?.focus(), 60);
    }
  }, [productId, isCreatingProduct]);

  useEffect(() => {
    if (!productId) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [productId, onClose]);

  if (!editingProduct) return null;

  const isUnit = editingProduct.sellingMode === 'unit';
  const summaryPrice = getResolvedSalePrice(editingProduct);
  const summaryUnit = isUnit ? editingProduct.unitLabel || 'قطعة' : 'كجم';
  const galleryCount = (editingProduct.gallery || []).filter(Boolean).length;
  const extraBarcodesCount = (editingProduct.additionalBarcodes || []).filter(Boolean).length;

  const handleFormSubmit = (e: React.FormEvent) => {
    if (!editingProduct.name.trim()) {
      e.preventDefault();
      setActiveTab('basic');
      setValidationError('يرجى كتابة اسم المنتج أولاً قبل الحفظ.');
      setTimeout(() => nameInputRef.current?.focus(), 40);
      return;
    }
    if (summaryPrice <= 0) {
      e.preventDefault();
      setActiveTab('basic');
      setValidationError('يرجى إدخال سعر بيع صحيح أكبر من صفر.');
      return;
    }
    if (
      editingProduct.sellingMode !== 'unit' &&
      editingProduct.allowPieceSale &&
      !(Number(editingProduct.piecesPerKg) > 0)
    ) {
      e.preventDefault();
      setActiveTab('basic');
      setValidationError('يرجى تحديد عدد القطع في الكيلو الواحد (أكبر من صفر) لتفعيل البيع بالقطعة.');
      return;
    }
    setValidationError(null);
    onSubmit(e);
  };

  const tabs: Array<{
    id: ProductEditorTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
  }> = [
    { id: 'basic', label: 'الأساسيات', icon: Package },
    {
      id: 'storefront',
      label: 'الصور والتفاصيل',
      icon: ImageIcon,
      badge: galleryCount > 0 ? `${galleryCount + 1} صور` : undefined,
    },
    {
      id: 'advanced',
      label: 'خيارات متقدمة',
      icon: SlidersHorizontal,
      badge:
        extraBarcodesCount > 0
          ? `+${extraBarcodesCount} باركود`
          : editingProduct.weights.length > 1
            ? `${editingProduct.weights.length} ${isUnit ? 'عبوات' : 'أوزان'}`
            : undefined,
    },
  ];

  return (
    <div
      id="admin-product-editor"
      role="dialog"
      aria-modal="true"
      aria-label={isCreatingProduct ? 'إضافة منتج جديد' : `تعديل المنتج: ${editingProduct.name}`}
      className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[95vw] sm:w-[92vw] max-w-[780px] max-h-[88vh] bg-white rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Clean Compact Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={getSafeImageUrl(editingProduct.image)}
              alt={editingProduct.name || 'صورة المنتج'}
              className="w-11 h-11 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
            />
            <div className="min-w-0">
              <h3 className="font-cairo font-extrabold text-sm sm:text-base text-slate-900 truncate">
                {isCreatingProduct
                  ? 'إضافة منتج جديد'
                  : `تعديل المنتج: ${editingProduct.name}`}
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5">
                أدخل البيانات الأساسية فقط — باقي التبويبات اختيارية وقت الحاجة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة تحرير المنتج"
            className="w-9 h-9 rounded-xl bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Clean Tabs */}
        <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-[#231710] text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-white">
          <form
            id="admin-product-editor-form"
            onSubmit={handleFormSubmit}
            onKeyDown={preventEnterFormSubmit}
          >
            {activeTab === 'basic' && (
              <AdminProductBasicTab
                editingProduct={editingProduct}
                allProducts={allProducts}
                isCreatingProduct={isCreatingProduct}
                categories={categories}
                currencySymbol={currencySymbol}
                nameInputRef={nameInputRef}
                validationError={validationError}
                onClearValidationError={() => setValidationError(null)}
                onChange={onChange}
                onJumpToTab={setActiveTab}
              />
            )}

            {activeTab === 'storefront' && (
              <AdminProductStorefrontTab editingProduct={editingProduct} onChange={onChange} />
            )}

            {activeTab === 'advanced' && (
              <AdminProductAdvancedTab
                editingProduct={editingProduct}
                allProducts={allProducts}
                currencySymbol={currencySymbol}
                onChange={onChange}
              />
            )}
          </form>
        </div>

        {/* Sticky Modal Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="text-[11px] font-bold text-slate-600 tabular-nums">
            السعر:{' '}
            <span className="text-emerald-800 font-extrabold">
              {summaryPrice} {currencySymbol}
            </span>{' '}
            {hasDualPieceSale(editingProduct) && (
              <>
                • القطعة:{' '}
                <span className="text-amber-900 font-extrabold">
                  {getCalculatedPiecePrice(editingProduct)} {currencySymbol}
                </span>{' '}
              </>
            )}
            • الرصيد:{' '}
            <span className="text-slate-900 font-extrabold">
              {editingProduct.stockKg ?? 0} {summaryUnit}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-white border border-transparent hover:border-slate-300 cursor-pointer transition"
            >
              إلغاء
            </button>
            <button
              type="submit"
              form="admin-product-editor-form"
              disabled={saving}
              className="min-h-[40px] bg-[#231710] hover:bg-[#3A271C] text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50 shadow-sm"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? 'جاري الحفظ...'
                  : isCreatingProduct
                    ? 'حفظ وإضافة المنتج'
                    : 'حفظ التعديلات'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
