'use client';

import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Category, Product } from '@/types/store';
import { formatCategoryName } from '@/lib/defaults';
import { parseBarcodeInputTokens } from '@/lib/pricing';

interface PosQuickAddProductModalProps {
  isOpen: boolean;
  categories: Category[];
  rawProductsSource: Product[];
  currency: string;
  posToken: string;
  onClose: () => void;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (title: string, sub?: string) => void;
}

export default function PosQuickAddProductModal({
  isOpen,
  categories,
  rawProductsSource,
  currency,
  posToken,
  onClose,
  refreshStore,
  showToast,
}: PosQuickAddProductModalProps) {
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sellingMode, setSellingMode] = useState<'weight' | 'unit'>('weight');
  const [unitLabel, setUnitLabel] = useState('قطعة');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [stock, setStock] = useState('50');
  const [barcode, setBarcode] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setCategoryId(categories[0]?.id || '');
    setSellingMode('weight');
    setUnitLabel('قطعة');
    setPrice('');
    setCost('');
    setStock('50');
    setBarcode('');
  }, [isOpen, categories]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const numericPrice = Number(price);
    if (!cleanName || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      showToast('بيانات غير مكتملة', 'يرجى إدخال اسم المنتج وسعر بيع صحيح أكبر من صفر');
      return;
    }
    setSaving(true);
    try {
      const stockNum = Math.max(0, Number(stock) || 0);
      const costNum =
        cost.trim() !== '' && Number.isFinite(Number(cost))
          ? Math.max(0, Number(cost))
          : Math.round(numericPrice * 0.72);
      const parsedBarcodes = parseBarcodeInputTokens(barcode);
      const primaryBarcode = parsedBarcodes[0] || undefined;
      const extraBarcodes = parsedBarcodes.slice(1);
      const newId = `prod-pos-${Date.now()}`;
      const catId = categoryId || categories[0]?.id || 'cat-general';
      const newProduct: Product =
        sellingMode === 'unit'
          ? {
              id: newId,
              slug: newId,
              name: cleanName,
              subtitle: unitLabel.trim() || 'قطعة',
              categoryId: catId,
              description: '',
              image: '/images/products/royal-mix.jpg',
              origin: 'مختار بعناية',
              nutritionalHighlight: '',
              caloriesPer100g: 0,
              proteinPer100g: '0g',
              sellingMode: 'unit',
              unitLabel: unitLabel.trim() || 'قطعة',
              unitPrice: numericPrice,
              unitCost: costNum,
              pricePerKg: numericPrice,
              costPerKg: costNum,
              weights: [
                {
                  id: 'u-1',
                  label: unitLabel.trim() || 'قطعة',
                  weightGrams: 1000,
                  grams: 1000,
                  unitsCount: 1,
                  price: numericPrice,
                },
              ],
              roastOptions: [],
              inStock: stockNum > 0,
              featured: false,
              stockKg: stockNum,
              showInPos: true,
              showOnline: true,
              rating: 5,
              reviewsCount: 0,
              barcode: primaryBarcode,
              ...(extraBarcodes.length > 0 ? { additionalBarcodes: extraBarcodes } : {}),
            }
          : {
              id: newId,
              slug: newId,
              name: cleanName,
              subtitle: 'تحميص يومي طازج',
              categoryId: catId,
              description: '',
              image: '/images/products/royal-mix.jpg',
              origin: 'نخب أول',
              nutritionalHighlight: '',
              caloriesPer100g: 0,
              proteinPer100g: '0g',
              sellingMode: 'weight',
              pricePerKg: numericPrice,
              costPerKg: costNum,
              weights: [
                { id: 'w-125', label: 'ثمن 125 جم', weightGrams: 125, grams: 125, price: Math.round(numericPrice * 0.125) },
                { id: 'w-250', label: 'ربع 250 جم', weightGrams: 250, grams: 250, price: Math.round(numericPrice * 0.25) },
                { id: 'w-500', label: 'نصف 500 جم', weightGrams: 500, grams: 500, price: Math.round(numericPrice * 0.5) },
                { id: 'w-1000', label: 'كيلو 1000 جم', weightGrams: 1000, grams: 1000, price: Math.round(numericPrice) },
              ],
              roastOptions: ['محمص مملح', 'محمص بدون ملح', 'نيء طبيعي'],
              inStock: stockNum > 0,
              featured: false,
              stockKg: stockNum,
              showInPos: true,
              showOnline: true,
              rating: 5,
              reviewsCount: 0,
              barcode: primaryBarcode,
              ...(extraBarcodes.length > 0 ? { additionalBarcodes: extraBarcodes } : {}),
            };

      const res = await fetch('/api/store', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(posToken ? { Authorization: `Bearer ${posToken}` } : {}),
        },
        body: JSON.stringify({
          products: [newProduct, ...rawProductsSource],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('تعذر إضافة المنتج', data?.error || 'تأكد من صلاحيات تعديل المنتجات');
        return;
      }
      await refreshStore({ force: true });
      onClose();
      showToast('تمت إضافة المنتج بنجاح', `أصبح "${cleanName}" جاهزاً للبيع فوراً في الكاشير`);
    } catch {
      showToast('خطأ في الاتصال أثناء حفظ المنتج');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl max-w-md w-full p-5 border border-[#E8E0D5] shadow-xl space-y-3.5"
      >
        <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2.5">
          <div>
            <h3 className="font-cairo font-bold text-sm text-[#231710]">
              إضافة منتج جديد من الكاشير
            </h3>
            <p className="text-[11px] text-[#6B5B4E]">
              يُضاف فوراً للكتالوج ويظهر للبيع في نفس اللحظة
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#FAF6F0] hover:bg-red-50 text-[#231710] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1">اسم المنتج</label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: لوز محمص جامبو أو علبة شوكولاتة"
              className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">نوع البيع</label>
              <div className="grid grid-cols-2 gap-1 bg-[#FAF6F0] p-1 rounded-xl border border-[#E8E0D5]">
                <button
                  type="button"
                  onClick={() => setSellingMode('weight')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                    sellingMode === 'weight' ? 'bg-[#231710] text-white' : 'text-[#6B5A4E]'
                  }`}
                >
                  بالوزن (ميزان)
                </button>
                <button
                  type="button"
                  onClick={() => setSellingMode('unit')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                    sellingMode === 'unit' ? 'bg-[#231710] text-white' : 'text-[#6B5A4E]'
                  }`}
                >
                  بالقطعة (QR)
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">القسم</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {formatCategoryName(cat.name)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                {sellingMode === 'unit' ? `سعر القطعة (${currency})` : `سعر الكيلو (${currency})`}
              </label>
              <input
                type="number"
                required
                min={1}
                step="0.5"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="250"
                className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-2.5 py-2 text-xs font-bold tabular-nums outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">التكلفة (اختياري)</label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="تلقائي"
                className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-2.5 py-2 text-xs tabular-nums outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                {sellingMode === 'unit' ? 'المخزون (قطعة)' : 'المخزون (كجم)'}
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-2.5 py-2 text-xs font-bold tabular-nums outline-none"
              />
            </div>
          </div>

          {sellingMode === 'unit' && (
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                مسمى العبوة (قطعة / علبة / برطمان / كيس)
              </label>
              <input
                type="text"
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="قطعة"
                className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1">
              الباركود أو QR (يدعم أكثر من باركود لنفس المنتج بفاصلة , أو |)
            </label>
            <input
              type="text"
              dir="ltr"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="مثال: 6221111111111 أو 6221111111111, 6222222222222..."
              className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-mono outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E0D5]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE6D8] text-xs font-bold text-[#6B5A4E] cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#3B6E4C] hover:bg-[#2f5a3d] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ وإضافة للكاشير'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
