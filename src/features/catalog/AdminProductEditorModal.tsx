'use client';

import React from 'react';
import { Save, X } from 'lucide-react';
import ImageUploadDropzone from '@/components/admin/ImageUploadDropzone';
import ProductGalleryEditor from '@/modules/catalog/ProductGalleryEditor';
import ProductAdStudioEditor from '@/modules/catalog/ProductAdStudioEditor';
import type { Category, Product } from '@/types/store';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import { preventEnterFormSubmit } from '@/lib/form-guards';
import { LOCAL_PRODUCT_IMAGES } from '@/features/admin/admin.constants';
import AdminProductPricingEditor from './AdminProductPricingEditor';
import ProductBarcodesEditor from './ProductBarcodesEditor';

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
  if (!editingProduct) return null;

  return (
    <div
      id="admin-product-editor"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[95vw] lg:w-[80vw] max-w-[1440px] max-h-[90vh] bg-white rounded-3xl border border-[#E8E0D5] shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Modal Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={getSafeImageUrl(editingProduct.image)}
              alt={editingProduct.name || 'صورة المنتج'}
              className="w-16 h-16 rounded-2xl object-cover border border-[#E8E0D5] bg-white shrink-0 shadow-subtle"
            />
            <div className="min-w-0">
              <h3 className="font-cairo font-extrabold text-base sm:text-lg text-[#231710] truncate">
                {isCreatingProduct
                  ? 'إضافة منتج جديد إلى المتجر'
                  : `تحرير المنتج: ${editingProduct.name}`}
              </h3>
              <p className="text-xs text-[#6B5644] mt-0.5">
                التصنيف، الباركود الفعلي، الصور، الأسعار، المخزون وقنوات البيع
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة تحرير المنتج"
            className="w-10 h-10 rounded-xl bg-white hover:bg-rose-50 text-[#231710] hover:text-rose-700 border border-[#E8E0D5] flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          <form
            id="admin-product-editor-form"
            onSubmit={onSubmit}
            onKeyDown={preventEnterFormSubmit}
            className="space-y-5"
          >
            {/* Highlighted Multi-Barcode & Scale PLU Strip */}
            <ProductBarcodesEditor
              editingProduct={editingProduct}
              allProducts={allProducts}
              onChange={onChange}
            />

            {/* Basic Info Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">اسم المنتج *</label>
                <input
                  type="text"
                  required
                  value={editingProduct.name}
                  onChange={(e) => onChange({ ...editingProduct, name: e.target.value })}
                  placeholder="مثال: فستق أمريكي جامبو محمص"
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">القسم *</label>
                <select
                  value={editingProduct.categoryId}
                  onChange={(e) => onChange({ ...editingProduct, categoryId: e.target.value })}
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatCategoryName(c.name)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">الرابط المختصر</label>
                <input
                  type="text"
                  value={editingProduct.slug}
                  onChange={(e) => onChange({ ...editingProduct, slug: e.target.value })}
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-mono text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>
            </div>

            {/* Origin, Badge, Image, Gallery & Ad Studio */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">بلد المنشأ / درجة الفرز</label>
                <input
                  type="text"
                  value={editingProduct.origin}
                  onChange={(e) => onChange({ ...editingProduct, origin: e.target.value })}
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">الشارة المميزة</label>
                <input
                  type="text"
                  value={editingProduct.badge || ''}
                  onChange={(e) => onChange({ ...editingProduct, badge: e.target.value })}
                  placeholder="الأكثر مبيعاً / تحميص اليوم"
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>

              <div className="sm:col-span-2">
                <ImageUploadDropzone
                  currentImage={editingProduct.image}
                  onImageSelected={(url) => onChange({ ...editingProduct, image: url })}
                  label="صورة المنتج المضغوطة"
                />
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-xs font-bold text-[#6B5A4E] shrink-0">أو رابط يدوي:</span>
                  <input
                    type="text"
                    value={editingProduct.image}
                    onChange={(e) => onChange({ ...editingProduct, image: e.target.value })}
                    placeholder="/images/products/pistachio.jpg أو رابط صورة خارجي"
                    className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1 text-xs font-mono text-[#231710] outline-none focus:border-[#231710]"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {LOCAL_PRODUCT_IMAGES.map((imgOpt) => (
                    <button
                      key={imgOpt.url}
                      type="button"
                      onClick={() => onChange({ ...editingProduct, image: imgOpt.url })}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold transition cursor-pointer ${
                        editingProduct.image === imgOpt.url
                          ? 'bg-[#231710] text-white border-[#231710]'
                          : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F2EAE0]'
                      }`}
                    >
                      <img src={getSafeImageUrl(imgOpt.url)} alt={imgOpt.label} className="w-4 h-4 rounded object-cover" />
                      <span>{imgOpt.label}</span>
                    </button>
                  ))}
                </div>
                <ProductGalleryEditor
                  primaryImage={editingProduct.image}
                  gallery={editingProduct.gallery || []}
                  onChangePrimary={(url) => onChange((prev) => (prev ? { ...prev, image: url } : prev))}
                  onChangeGallery={(nextGallery) => onChange((prev) => (prev ? { ...prev, gallery: nextGallery } : prev))}
                  presetImages={LOCAL_PRODUCT_IMAGES}
                />
                <ProductAdStudioEditor
                  product={editingProduct}
                  onChange={(patch) => onChange((prev) => (prev ? { ...prev, ...patch } : prev))}
                />
              </div>
            </div>

            {/* Subtitle & Description */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">الوصف المختصر</label>
                <input
                  type="text"
                  value={editingProduct.subtitle}
                  onChange={(e) => onChange({ ...editingProduct, subtitle: e.target.value })}
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">الوصف التفصيلي الكامل</label>
                <textarea
                  rows={2}
                  value={editingProduct.description}
                  onChange={(e) => onChange({ ...editingProduct, description: e.target.value })}
                  className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>
            </div>

            {/* Nutrition */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E8E0D5]">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1 text-[#231710]">القيمة والفائدة الغذائية</label>
                <input
                  type="text"
                  value={editingProduct.nutritionalHighlight}
                  onChange={(e) => onChange({ ...editingProduct, nutritionalHighlight: e.target.value })}
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">السعرات (لكل 100 جم)</label>
                <input
                  type="number"
                  step="any"
                  value={editingProduct.caloriesPer100g}
                  onChange={(e) => onChange({ ...editingProduct, caloriesPer100g: Number(e.target.value) })}
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1 text-[#231710]">البروتين (لكل 100 جم)</label>
                <input
                  type="text"
                  value={editingProduct.proteinPer100g}
                  onChange={(e) => onChange({ ...editingProduct, proteinPer100g: e.target.value })}
                  className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>
            </div>

            <AdminProductPricingEditor
              editingProduct={editingProduct}
              currencySymbol={currencySymbol}
              onChange={(next) => onChange(next)}
            />
          </form>
        </div>

        {/* Sticky Modal Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#FAF6F0] border-t border-[#E8E0D5] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl text-xs font-bold text-[#6B5644] hover:bg-white border border-transparent hover:border-[#E8E0D5] cursor-pointer transition"
          >
            إلغاء
          </button>
          <button
            type="submit"
            form="admin-product-editor-form"
            disabled={saving}
            className="min-h-[44px] bg-[#231710] hover:bg-[#3A271C] text-white px-6 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-50 shadow-subtle"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ ونشر التعديلات فوراً'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
