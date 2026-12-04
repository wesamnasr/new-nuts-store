'use client';

import React, { useState } from 'react';
import { ChevronDown, Image as ImageIcon, Sparkles } from 'lucide-react';
import ImageUploadDropzone from '@/components/admin/ImageUploadDropzone';
import ProductGalleryEditor from '@/modules/catalog/ProductGalleryEditor';
import type { Product } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import { LOCAL_PRODUCT_IMAGES } from '@/features/admin/admin.constants';

interface AdminProductStorefrontTabProps {
  editingProduct: Product;
  onChange: React.Dispatch<React.SetStateAction<Product | null>>;
}

export default function AdminProductStorefrontTab({
  editingProduct,
  onChange,
}: AdminProductStorefrontTabProps) {
  const [showPresets, setShowPresets] = useState(false);
  const [showNutrition, setShowNutrition] = useState(false);

  return (
    <div className="space-y-4">
      {/* 1. Primary Image & Presets */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <ImageUploadDropzone
          currentImage={editingProduct.image}
          onImageSelected={(url) => onChange({ ...editingProduct, image: url })}
          label="صورة المنتج الرئيسية"
        />

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <span className="text-xs font-bold text-slate-600 shrink-0">أو رابط صورة:</span>
          <input
            type="text"
            dir="ltr"
            value={editingProduct.image}
            onChange={(e) => onChange({ ...editingProduct, image: e.target.value })}
            placeholder="/images/products/pistachio.jpg أو رابط صورة خارجي"
            className="w-full min-h-[38px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-900 outline-none focus:border-blue-600"
          />
          <button
            type="button"
            onClick={() => setShowPresets((v) => !v)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-900 flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>صور جاهزة</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${showPresets ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {showPresets && (
          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200">
            {LOCAL_PRODUCT_IMAGES.map((imgOpt) => (
              <button
                key={imgOpt.url}
                type="button"
                onClick={() => onChange({ ...editingProduct, image: imgOpt.url })}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold transition cursor-pointer ${
                  editingProduct.image === imgOpt.url
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <img
                  src={getSafeImageUrl(imgOpt.url)}
                  alt={imgOpt.label}
                  className="w-4 h-4 rounded object-cover"
                />
                <span>{imgOpt.label}</span>
              </button>
            ))}
          </div>
        )}

        <ProductGalleryEditor
          primaryImage={editingProduct.image}
          gallery={editingProduct.gallery || []}
          onChangePrimary={(url) => onChange((prev) => (prev ? { ...prev, image: url } : prev))}
          onChangeGallery={(nextGallery) =>
            onChange((prev) => (prev ? { ...prev, gallery: nextGallery } : prev))
          }
          presetImages={LOCAL_PRODUCT_IMAGES}
        />
      </div>

      {/* 2. Product Description & Origin */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-slate-900">
            الوصف والتفاصيل والمنشأ
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold mb-1 text-slate-800">الوصف المختصر</label>
            <input
              type="text"
              value={editingProduct.subtitle}
              onChange={(e) => onChange({ ...editingProduct, subtitle: e.target.value })}
              placeholder="مثال: مكسرات طازجة محمصة يومياً"
              className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1 text-slate-800">المنشأ / الفرز</label>
            <input
              type="text"
              value={editingProduct.origin}
              onChange={(e) => onChange({ ...editingProduct, origin: e.target.value })}
              placeholder="نخب أول"
              className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1 text-slate-800">الوصف التفصيلي الكامل</label>
          <textarea
            rows={2}
            value={editingProduct.description}
            onChange={(e) => onChange({ ...editingProduct, description: e.target.value })}
            className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {/* 3. Optional Collapsible Nutrition Section */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowNutrition((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-right cursor-pointer hover:bg-slate-100/70 transition"
        >
          <span className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
            <Sparkles className="w-4 h-4 text-emerald-700" />
            <span>القيمة الغذائية والسعرات (اختياري)</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 transition-transform ${showNutrition ? 'rotate-180' : ''}`}
          />
        </button>

        {showNutrition && (
          <div className="px-4 pb-4 pt-1 grid grid-cols-1 sm:grid-cols-4 gap-3 border-t border-slate-200 bg-white">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold mb-1 text-slate-800">
                القيمة والفائدة الغذائية
              </label>
              <input
                type="text"
                value={editingProduct.nutritionalHighlight}
                onChange={(e) =>
                  onChange({ ...editingProduct, nutritionalHighlight: e.target.value })
                }
                className="w-full min-h-[38px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1 text-slate-800">
                السعرات (لكل 100 جم)
              </label>
              <input
                type="number"
                step="any"
                value={editingProduct.caloriesPer100g}
                onChange={(e) =>
                  onChange({ ...editingProduct, caloriesPer100g: Number(e.target.value) })
                }
                className="w-full min-h-[38px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1 text-slate-800">
                البروتين (لكل 100 جم)
              </label>
              <input
                type="text"
                value={editingProduct.proteinPer100g}
                onChange={(e) => onChange({ ...editingProduct, proteinPer100g: e.target.value })}
                className="w-full min-h-[38px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-blue-600"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
