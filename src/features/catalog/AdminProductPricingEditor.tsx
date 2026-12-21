'use client';

import React from 'react';
import { Check, Plus } from 'lucide-react';
import type { Product, WeightVariant } from '@/types/store';
import { ALL_ROAST_OPTIONS } from '@/features/admin/admin.constants';

interface AdminProductPricingEditorProps {
  editingProduct: Product;
  currencySymbol: string;
  onChange: (next: Product) => void;
}

export default function AdminProductPricingEditor({
  editingProduct,
  currencySymbol,
  onChange,
}: AdminProductPricingEditorProps) {
  const isUnit = editingProduct.sellingMode === 'unit';

  return (
    <div className="space-y-4">
      {/* Dynamic Weights / Unit Packs Editor */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-extrabold text-slate-900">
            {isUnit
              ? `العبوات والباقات المتاحة (${editingProduct.weights.length})`
              : `الأوزان والأسعار المخصصة (${editingProduct.weights.length})`}
          </label>
          <button
            type="button"
            onClick={() => {
              const newWeight: WeightVariant = isUnit
                ? {
                    id: `u-${Date.now()}`,
                    label: `باقة 2 ${editingProduct.unitLabel || 'عبوة'}`,
                    unitsCount: 2,
                    weightGrams: 2000,
                    grams: 2000,
                    price: (editingProduct.unitPrice || 150) * 2,
                  }
                : { id: `w-${Date.now()}`, label: 'وزن جديد', weightGrams: 250, price: 150 };
              onChange({ ...editingProduct, weights: [...editingProduct.weights, newWeight] });
            }}
            className="min-h-[34px] text-[11px] bg-amber-100 hover:bg-amber-200 text-amber-950 font-extrabold px-3 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isUnit ? 'إضافة عبوة / عرض باقة' : 'إضافة وزن جديد'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {editingProduct.weights.map((w, idx) => (
            <div
              key={w.id}
              className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-slate-700">
                  {isUnit ? `عبوة #${idx + 1}` : `وزن #${idx + 1}`}
                </span>
                {editingProduct.weights.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...editingProduct,
                        weights: editingProduct.weights.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-rose-600 hover:text-rose-800 text-[11px] font-bold cursor-pointer"
                  >
                    حذف
                  </button>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-0.5 text-slate-800">
                  {isUnit ? 'مسمى العبوة' : 'مسمى الوزن'}
                </label>
                <input
                  type="text"
                  value={w.label}
                  onChange={(e) => {
                    const updated = [...editingProduct.weights];
                    updated[idx] = { ...w, label: e.target.value };
                    onChange({ ...editingProduct, weights: updated });
                  }}
                  className="w-full min-h-[36px] bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[11px] font-bold mb-0.5 text-slate-800">
                    {isUnit ? 'عدد الوحدات' : 'بالجرام'}
                  </label>
                  {isUnit ? (
                    <input
                      type="number"
                      min={1}
                      value={w.unitsCount ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const updated = [...editingProduct.weights];
                        if (raw === '') {
                          updated[idx] = { ...w, unitsCount: undefined };
                        } else {
                          const parsed = Number(raw);
                          const units = Number.isFinite(parsed) ? parsed : 0;
                          updated[idx] = {
                            ...w,
                            unitsCount: units,
                            weightGrams: Math.max(1, units) * 1000,
                            grams: Math.max(1, units) * 1000,
                          };
                        }
                        onChange({ ...editingProduct, weights: updated });
                      }}
                      className={`w-full min-h-[36px] bg-white border rounded-lg px-2 py-1 text-xs font-bold ${
                        !w.unitsCount || w.unitsCount < 1
                          ? 'border-rose-400 bg-rose-50/40'
                          : 'border-slate-300'
                      }`}
                    />
                  ) : (
                    <input
                      type="number"
                      step="any"
                      value={w.weightGrams}
                      onChange={(e) => {
                        const updated = [...editingProduct.weights];
                        updated[idx] = { ...w, weightGrams: Number(e.target.value) };
                        onChange({ ...editingProduct, weights: updated });
                      }}
                      className="w-full min-h-[36px] bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-900"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-0.5 text-slate-800">
                    السعر ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={w.price}
                    onChange={(e) => {
                      const updated = [...editingProduct.weights];
                      updated[idx] = { ...w, price: Number(e.target.value) };
                      onChange({ ...editingProduct, weights: updated });
                    }}
                    className="w-full min-h-[36px] bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-extrabold text-emerald-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  باركود خاص بهذه العبوة/الوزن (اختياري)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={w.barcode || ''}
                  onChange={(e) => {
                    const updated = [...editingProduct.weights];
                    updated[idx] = { ...w, barcode: e.target.value.trim() || undefined };
                    onChange({ ...editingProduct, weights: updated });
                  }}
                  placeholder="مثال: باركود كيس 500 جم أو كرتونة 6 قطع..."
                  className="w-full min-h-[34px] bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-slate-900"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Roast / Custom Options */}
      <div className="pt-3 border-t border-slate-200 space-y-2">
        <label className="block text-xs font-extrabold text-slate-900">
          {isUnit
            ? 'خيارات إضافية اختيارية للصنف (اتركها فارغة إن لم توجد)'
            : 'خيارات التحميص المتاحة لهذا الصنف'}
        </label>
        <div className="flex flex-wrap gap-2">
          {ALL_ROAST_OPTIONS.map((roast) => {
            const currentRoasts = Array.isArray(editingProduct.roastOptions)
              ? editingProduct.roastOptions
              : [];
            const checked = currentRoasts.includes(roast);
            return (
              <button
                key={roast}
                type="button"
                onClick={() => {
                  const next = checked
                    ? currentRoasts.filter((r) => r !== roast)
                    : [...currentRoasts, roast];
                  onChange({ ...editingProduct, roastOptions: next });
                }}
                className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${
                  checked
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {checked && <Check className="w-3 h-3" />}
                <span>{roast}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
