'use client';

import React from 'react';
import { Check, Package, Plus, Scale } from 'lucide-react';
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
  return (
    <>
      {/* Dual Selling Mode Selector (Weight vs Unit/Pack) */}
      <div className="pt-2 border-t border-[#E8E0D5] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-bold text-[#231710]">
            نظام بيع وتسعير الصنف:
          </label>
          <div className="inline-flex bg-[#FAF6F0] p-1 rounded-xl border border-[#E8E0D5] gap-1">
            <button
              type="button"
              onClick={() => {
                const hasGramWeights = editingProduct.weights.some(
                  (w) => !w.unitsCount && w.weightGrams > 0 && w.weightGrams !== 1000
                );
                onChange({
                  ...editingProduct,
                  sellingMode: 'weight',
                  weights: hasGramWeights
                    ? editingProduct.weights
                    : [
                        { id: 'w-250', label: '250 جم (ربع كيلو)', weightGrams: 250, price: 180 },
                        { id: 'w-500', label: '500 جم (نصف كيلو)', weightGrams: 500, price: 350 },
                        { id: 'w-1000', label: '1 كجم (كيلو كامل)', weightGrams: 1000, price: 680 },
                      ],
                });
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                editingProduct.sellingMode !== 'unit'
                  ? 'bg-[#231710] text-white'
                  : 'text-[#6E5D4F] hover:text-[#231710]'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>بيع بالوزن (جرام / كجم)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const defUnitLabel = editingProduct.unitLabel || 'عبوة';
                const defUnitPrice =
                  editingProduct.unitPrice || editingProduct.weights[0]?.price || 150;
                const defUnitCost =
                  editingProduct.unitCost ||
                  editingProduct.costPerKg ||
                  Math.round(defUnitPrice * 0.68);
                const hasUnitWeights = editingProduct.weights.some(
                  (w) => typeof w.unitsCount === 'number' && w.unitsCount > 0
                );
                onChange({
                  ...editingProduct,
                  sellingMode: 'unit',
                  unitLabel: defUnitLabel,
                  unitPrice: defUnitPrice,
                  unitCost: defUnitCost,
                  roastOptions: [],
                  weights: hasUnitWeights
                    ? editingProduct.weights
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
                });
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                editingProduct.sellingMode === 'unit'
                  ? 'bg-[#231710] text-white'
                  : 'text-[#6E5D4F] hover:text-[#231710]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>بيع بالقطعة / العبوة</span>
            </button>
          </div>
        </div>

        {editingProduct.sellingMode === 'unit' ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FAF6F0] p-3.5 rounded-xl border border-[#E8E0D5]">
            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#231710]">
                مسمى الوحدة (قطعة / عبوة / علبة / برطمان)
              </label>
              <input
                type="text"
                value={editingProduct.unitLabel || 'عبوة'}
                onChange={(e) => onChange({ ...editingProduct, unitLabel: e.target.value })}
                placeholder="عبوة"
                className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-lg px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#231710]">
                سعر بيع الوحدة الأساسية ({currencySymbol})
              </label>
              <input
                type="number"
                step="any"
                min={0.01}
                value={editingProduct.unitPrice ?? editingProduct.weights[0]?.price ?? 150}
                onChange={(e) => {
                  const nextPrice = Number(e.target.value);
                  const updatedWeights = [...editingProduct.weights];
                  if (updatedWeights.length === 1) {
                    updatedWeights[0] = { ...updatedWeights[0], price: nextPrice };
                  }
                  onChange({
                    ...editingProduct,
                    unitPrice: nextPrice,
                    pricePerKg: nextPrice,
                    weights: updatedWeights,
                  });
                }}
                className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-lg px-3 py-1.5 text-xs font-bold text-pistachio-700"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#231710]">
                تكلفة جملة الوحدة ({currencySymbol})
              </label>
              <input
                type="number"
                step="any"
                min={0}
                value={editingProduct.unitCost ?? editingProduct.costPerKg ?? 100}
                onChange={(e) => {
                  const nextCost = Number(e.target.value);
                  onChange({ ...editingProduct, unitCost: nextCost, costPerKg: nextCost });
                }}
                className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-lg px-3 py-1.5 text-xs font-bold text-[#9A6836]"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#231710]">
                سعر بيع الكيلو المرجعي ({currencySymbol} / كجم)
              </label>
              <input
                type="number"
                step="any"
                min={0.01}
                value={
                  editingProduct.weights.find((w) => (w.weightGrams || w.grams) === 1000)?.price ??
                  editingProduct.pricePerKg ??
                  680
                }
                onChange={(e) => {
                  const nextKilo = Math.max(0, Number(e.target.value) || 0);
                  const syncedWeights = editingProduct.weights.map((w) => {
                    const g = w.weightGrams || w.grams || 0;
                    if (g > 0 && nextKilo > 0) {
                      return {
                        ...w,
                        price:
                          g === 1000
                            ? Math.round(nextKilo * 100) / 100
                            : Math.round((nextKilo * g) / 1000),
                      };
                    }
                    return w;
                  });
                  onChange({ ...editingProduct, pricePerKg: nextKilo, weights: syncedWeights });
                }}
                className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-lg px-3 py-1.5 text-xs font-bold text-pistachio-700"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#231710]">
                تكلفة جملة الكيلو — لحساب الأرباح ({currencySymbol} / كجم)
              </label>
              <input
                type="number"
                step="any"
                min={0}
                value={editingProduct.costPerKg ?? 0}
                onChange={(e) =>
                  onChange({ ...editingProduct, costPerKg: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-lg px-3 py-1.5 text-xs font-bold text-[#9A6836]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Roast / Custom Options */}
      <div className="pt-2 border-t border-[#E8E0D5] space-y-1.5">
        <label className="block text-xs font-bold text-[#231710]">
          {editingProduct.sellingMode === 'unit'
            ? 'خيارات إضافية اختيارية للصنف (اتركها فارغة إن لم توجد):'
            : 'خيارات التحميص المتاحة لهذا الصنف:'}
        </label>
        <div className="flex flex-wrap gap-2">
          {ALL_ROAST_OPTIONS.map((roast) => {
            const checked = editingProduct.roastOptions.includes(roast);
            return (
              <button
                key={roast}
                type="button"
                onClick={() => {
                  const next = checked
                    ? editingProduct.roastOptions.filter((r) => r !== roast)
                    : [...editingProduct.roastOptions, roast];
                  onChange({ ...editingProduct, roastOptions: next });
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${
                  checked
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                }`}
              >
                {checked && <Check className="w-3 h-3" />}
                <span>{roast}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dynamic Weights / Unit Packs Editor */}
      <div className="pt-2 border-t border-brand-100 space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-black text-brand-950">
            {editingProduct.sellingMode === 'unit'
              ? `العبوات / الباقات المتاحة (${editingProduct.weights.length}):`
              : `الأوزان والأسعار المتاحة (${editingProduct.weights.length}):`}
          </label>
          <button
            type="button"
            onClick={() => {
              const isUnit = editingProduct.sellingMode === 'unit';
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
            className="min-h-[38px] text-[11px] bg-amber-100 hover:bg-amber-200 text-brand-950 font-extrabold px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>
              {editingProduct.sellingMode === 'unit'
                ? 'إضافة حجم عبوة / عرض باقة'
                : 'إضافة وزن جديد'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {editingProduct.weights.map((w, idx) => (
            <div key={w.id} className="bg-brand-50 p-3 rounded-xl border border-brand-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-brand-700">
                  {editingProduct.sellingMode === 'unit' ? `عبوة #${idx + 1}` : `وزن #${idx + 1}`}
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
                    className="text-red-500 hover:text-red-700 text-[11px] font-bold cursor-pointer"
                  >
                    حذف
                  </button>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-0.5">
                  {editingProduct.sellingMode === 'unit' ? 'مسمى العبوة' : 'مسمى الوزن'}
                </label>
                <input
                  type="text"
                  value={w.label}
                  onChange={(e) => {
                    const updated = [...editingProduct.weights];
                    updated[idx] = { ...w, label: e.target.value };
                    onChange({ ...editingProduct, weights: updated });
                  }}
                  className="w-full min-h-[38px] bg-white border border-brand-200 rounded-lg px-2 py-1 text-xs font-bold"
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <label className="block text-[11px] font-bold mb-0.5">
                    {editingProduct.sellingMode === 'unit' ? 'عدد الوحدات' : 'بالجرام'}
                  </label>
                  {editingProduct.sellingMode === 'unit' ? (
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
                      className={`w-full min-h-[38px] bg-white border rounded-lg px-2 py-1 text-xs font-bold ${
                        !w.unitsCount || w.unitsCount < 1 ? 'border-rose-400 bg-rose-50/40' : 'border-brand-200'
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
                      className="w-full min-h-[38px] bg-white border border-brand-200 rounded-lg px-2 py-1 text-xs font-bold"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-0.5">السعر ({currencySymbol})</label>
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
                    className="w-full min-h-[38px] bg-white border border-brand-300 rounded-lg px-2 py-1 text-xs font-black text-pistachio-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-0.5">قبل الخصم</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={w.originalPrice || ''}
                    onChange={(e) => {
                      const updated = [...editingProduct.weights];
                      updated[idx] = { ...w, originalPrice: e.target.value ? Number(e.target.value) : undefined };
                      onChange({ ...editingProduct, weights: updated });
                    }}
                    placeholder="اختياري"
                    className="w-full min-h-[38px] bg-white border border-brand-200 rounded-lg px-2 py-1 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-[#6B5644] mb-0.5">
                  باركود خاص بهذه العبوة/الوزن (اختياري — يحدد السعر والوزن تلقائياً بالكاشير)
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
                  className="w-full min-h-[34px] bg-white border border-brand-200 rounded-lg px-2 py-1 text-xs font-mono font-bold text-[#231710]"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Availability, Stock KG/Units, Channels & Featured Flags */}
      <div className="space-y-3 pt-3 border-t border-brand-200">
        <div className="flex flex-wrap items-center gap-4 bg-brand-50 p-3 rounded-xl border border-brand-200">
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-black text-brand-950">
              {editingProduct.sellingMode === 'unit'
                ? `رصيد المخزون الفعلي (${editingProduct.unitLabel || 'قطعة'}):`
                : 'رصيد المخزون الفعلي (كجم):'}
            </label>
            <input
              type="number"
              step={editingProduct.sellingMode === 'unit' ? '1' : 'any'}
              min="0"
              value={editingProduct.stockKg ?? 50}
              onChange={(e) => onChange({ ...editingProduct, stockKg: Number(e.target.value) })}
              className="w-24 min-h-[38px] bg-white border border-brand-300 rounded-lg px-2.5 py-1 text-xs font-black text-brand-900"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[11px] font-black text-brand-950">ربط عهدة التغليف والأكواب:</label>
            <select
              value={editingProduct.packagingCustodyKey || ''}
              onChange={(e) =>
                onChange({
                  ...editingProduct,
                  packagingCustodyKey: (e.target.value || undefined) as Product['packagingCustodyKey'],
                })
              }
              className="min-h-[38px] bg-white border border-brand-300 rounded-lg px-2.5 py-1 text-xs font-bold text-brand-900"
            >
              <option value="">تلقائي (من الوصفة BOM أو الاسم)</option>
              <option value="none">بدون عهدة أكواب/علب</option>
              <option value="turkish_cup">أكواب قهوة تركي وفرنساوي</option>
              <option value="espresso_cold_cup">أكواب إسبريسو وبارد</option>
              <option value="snacks_cup">كوبايات تسالي وكاندي</option>
              <option value="gift_box">علب وبوكسات هدايا</option>
            </select>
          </div>

          <label className="flex items-center gap-1.5 text-xs font-extrabold cursor-pointer">
            <input type="checkbox" checked={editingProduct.inStock} onChange={(e) => onChange({ ...editingProduct, inStock: e.target.checked })} className="rounded text-brand-900" />
            <span>متوفر للبيع</span>
          </label>
          <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
            <input type="checkbox" checked={editingProduct.showOnline !== false} onChange={(e) => onChange({ ...editingProduct, showOnline: e.target.checked })} className="rounded text-[#231710]" />
            <span>متاح بالمتجر الإلكتروني</span>
          </label>
          <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
            <input type="checkbox" checked={editingProduct.showInPos !== false} onChange={(e) => onChange({ ...editingProduct, showInPos: e.target.checked })} className="rounded text-[#231710]" />
            <span>متاح بالكاشير (POS)</span>
          </label>
          <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
            <input type="checkbox" checked={editingProduct.featured} onChange={(e) => onChange({ ...editingProduct, featured: e.target.checked })} className="rounded text-[#231710]" />
            <span>منتج مميز في الرئيسية</span>
          </label>
          <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer text-amber-900">
            <input type="checkbox" checked={Boolean(editingProduct.taxExempt)} onChange={(e) => onChange({ ...editingProduct, taxExempt: e.target.checked })} className="rounded text-amber-700" />
            <span>معفى من ضريبة القيمة المضافة</span>
          </label>
        </div>
      </div>
    </>
  );
}
