'use client';

import React from 'react';
import type { Product } from '@/types/store';
import AdminProductPricingEditor from './AdminProductPricingEditor';
import ProductBarcodesEditor from './ProductBarcodesEditor';

interface AdminProductAdvancedTabProps {
  editingProduct: Product;
  allProducts?: Product[];
  currencySymbol: string;
  onChange: React.Dispatch<React.SetStateAction<Product | null>>;
}

export default function AdminProductAdvancedTab({
  editingProduct,
  allProducts,
  currencySymbol,
  onChange,
}: AdminProductAdvancedTabProps) {
  return (
    <div className="space-y-4">
      {/* 1. Custom Weights / Packs & Roast Options */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <AdminProductPricingEditor
          editingProduct={editingProduct}
          currencySymbol={currencySymbol}
          onChange={(next) => onChange(next)}
        />
      </div>

      {/* 2. Multi-Barcode, Scale PLU & Tax Item Code */}
      <ProductBarcodesEditor
        editingProduct={editingProduct}
        allProducts={allProducts}
        onChange={onChange}
      />

      {/* 3. Accounting & Custody Settings */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
        <h4 className="text-xs font-extrabold text-slate-900">
          إعدادات محاسبية وعهدة التغليف (اختياري)
        </h4>

        <div>
          <label className="block text-xs font-bold mb-1 text-slate-800">
            ربط عهدة التغليف والأكواب
          </label>
          <select
            value={editingProduct.packagingCustodyKey || ''}
            onChange={(e) =>
              onChange({
                ...editingProduct,
                packagingCustodyKey: (e.target.value || undefined) as Product['packagingCustodyKey'],
              })
            }
            className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-blue-600"
          >
            <option value="">تلقائي (من الوصفة BOM أو الاسم)</option>
            <option value="none">بدون عهدة أكواب/علب</option>
            <option value="turkish_cup">أكواب قهوة تركي وفرنساوي</option>
            <option value="espresso_cold_cup">أكواب إسبريسو وبارد</option>
            <option value="snacks_cup">كوبايات تسالي وكاندي</option>
            <option value="gift_box">علب وبوكسات هدايا</option>
          </select>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer text-amber-900 pt-1">
          <input
            type="checkbox"
            checked={Boolean(editingProduct.taxExempt)}
            onChange={(e) => onChange({ ...editingProduct, taxExempt: e.target.checked })}
            className="w-4 h-4 rounded accent-amber-700 cursor-pointer"
          />
          <span>معفى من ضريبة القيمة المضافة</span>
        </label>
      </div>
    </div>
  );
}
