'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  PackagePlus,
  Scale,
  Sparkles,
  X,
} from 'lucide-react';
import type { Category, Product, SupplyNewProductSpec } from '@/types/store';
import { formatCategoryName } from '@/lib/defaults';
import { normalizeBarcodeScanInput, productHasBarcode } from '@/lib/pricing';

export interface QuickNewSupplyProductResult {
  spec: SupplyNewProductSpec;
  quantity: number;
  actualScaleQty: string;
  unitCost: number;
}

export interface QuickNewSupplyProductModalProps {
  open: boolean;
  initialName?: string;
  initialValue?: Partial<QuickNewSupplyProductResult> | null;
  products: Product[];
  categories: Category[];
  existingDraftBarcodes?: string[];
  currency?: string;
  willAutoApprove?: boolean;
  onClose: () => void;
  onConfirm: (result: QuickNewSupplyProductResult) => void;
}

const UNIT_PRESETS = ['قطعة', 'عبوة', 'علبة', 'برطمان', 'كيس'] as const;

export default function QuickNewSupplyProductModal({
  open,
  initialName = '',
  initialValue = null,
  products,
  categories,
  existingDraftBarcodes = [],
  currency = 'ج.م',
  willAutoApprove = true,
  onClose,
  onConfirm,
}: QuickNewSupplyProductModalProps) {
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sellingMode, setSellingMode] = useState<'weight' | 'unit'>('weight');
  const [unitLabel, setUnitLabel] = useState('قطعة');
  const [unitCost, setUnitCost] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [quantity, setQuantity] = useState('5');
  const [actualScaleQty, setActualScaleQty] = useState('');
  const [barcode, setBarcode] = useState('');
  const [showInPos, setShowInPos] = useState(true);
  const [showOnline, setShowOnline] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const spec = initialValue?.spec;
    const nextMode: 'weight' | 'unit' = spec?.sellingMode === 'unit' ? 'unit' : 'weight';
    setName(spec?.name || initialName || '');
    setCategoryId(spec?.categoryId || categories[0]?.id || 'nuts');
    setSellingMode(nextMode);
    setUnitLabel(spec?.unitLabel || 'قطعة');
    setUnitCost(
      typeof initialValue?.unitCost === 'number' && initialValue.unitCost > 0
        ? String(initialValue.unitCost)
        : ''
    );
    setSalePrice(
      typeof spec?.salePrice === 'number' && spec.salePrice > 0 ? String(spec.salePrice) : ''
    );
    setQuantity(
      typeof initialValue?.quantity === 'number' && initialValue.quantity > 0
        ? String(initialValue.quantity)
        : nextMode === 'unit'
          ? '10'
          : '5'
    );
    setActualScaleQty(initialValue?.actualScaleQty || '');
    setBarcode(spec?.barcode || '');
    setShowInPos(spec?.showInPos !== false);
    setShowOnline(spec?.showOnline !== false);
    setFormError(null);
    const t = window.setTimeout(() => nameInputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open, initialName, initialValue, categories]);

  const parsedCost = Number(unitCost) || 0;
  const parsedSale = Number(salePrice) || 0;
  const parsedQty = Number(quantity) || 0;

  const marginStats = useMemo(() => {
    if (parsedCost <= 0 || parsedSale <= 0) return null;
    const marginPct = Math.round(((parsedSale - parsedCost) / parsedSale) * 1000) / 10;
    const suggestedSafePrice = Math.ceil(parsedCost / (1 - 0.18));
    return {
      marginPct,
      suggestedSafePrice,
      isLoss: parsedSale <= parsedCost,
      isBelowFloor: parsedSale > parsedCost && marginPct < 18,
    };
  }, [parsedCost, parsedSale]);

  const barcodeConflict = useMemo(() => {
    const clean = normalizeBarcodeScanInput(barcode).trim();
    if (!clean) return null;
    const existingProd = products.find((p) => productHasBarcode(p, clean));
    if (existingProd) {
      return `الباركود مسجل بالفعل للصنف «${existingProd.name}»`;
    }
    const lower = clean.toLowerCase();
    if (existingDraftBarcodes.some((b) => b.trim().toLowerCase() === lower)) {
      return 'هذا الباركود مستخدم بالفعل في منتج جديد آخر بنفس الفاتورة';
    }
    return null;
  }, [barcode, products, existingDraftBarcodes]);

  if (!open) return null;

  const activeUnitLbl = sellingMode === 'unit' ? unitLabel.trim() || 'قطعة' : 'كجم';
  const isEditing = Boolean(initialValue?.spec?.name);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('يرجى كتابة اسم المنتج الجديد');
      return;
    }
    if (!Number.isFinite(parsedCost) || parsedCost <= 0) {
      setFormError('يرجى إدخال سعر شراء (تكلفة) أكبر من صفر');
      return;
    }
    if (!Number.isFinite(parsedSale) || parsedSale <= 0) {
      setFormError('يرجى إدخال سعر بيع للجمهور أكبر من صفر');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setFormError('يرجى إدخال الكمية الواردة بالفاتورة بشكل صحيح');
      return;
    }
    if (barcodeConflict) {
      setFormError(barcodeConflict);
      return;
    }

    const cleanBarcode = normalizeBarcodeScanInput(barcode).trim();
    const spec: SupplyNewProductSpec = {
      name: cleanName,
      categoryId: categoryId || categories[0]?.id || 'nuts',
      sellingMode,
      ...(sellingMode === 'unit' ? { unitLabel: activeUnitLbl } : {}),
      salePrice: Math.round(parsedSale * 100) / 100,
      ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
      showInPos,
      showOnline,
    };

    onConfirm({
      spec,
      quantity:
        sellingMode === 'unit'
          ? Math.max(1, Math.round(parsedQty))
          : Math.round(parsedQty * 1000) / 1000,
      actualScaleQty: sellingMode === 'weight' ? actualScaleQty.trim() : '',
      unitCost: Math.round(parsedCost * 100) / 100,
    });
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3"
    >
      <div className="bg-white w-full max-w-lg max-h-[92vh] rounded-3xl border border-[#E8E0D5] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#231710] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/50 flex items-center justify-center shrink-0">
              <PackagePlus className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <div>
              <h3 className="font-cairo font-black text-sm sm:text-base text-[#D4AF37]">
                {isEditing ? 'تعديل بيانات الصنف الجديد' : 'إضافة منتج جديد سريع داخل الفاتورة'}
              </h3>
              <p className="text-[11px] text-white/75">
                أدخل البيانات الأساسية فقط — وينعكس بالكامل عند تأكيد الفاتورة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-xl text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Product Name & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7">
              <label className="block text-xs font-bold text-[#231710] mb-1">
                اسم المنتج الجديد *
              </label>
              <input
                ref={nameInputRef}
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: فستق إيراني مملح فاخر..."
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold text-[#231710] outline-none"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block text-xs font-bold text-[#231710] mb-1">القسم</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold text-[#231710] outline-none"
              >
                {categories.length === 0 ? (
                  <option value="nuts">قسم عام</option>
                ) : (
                  categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {formatCategoryName(cat.name || cat.id)}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Selling Mode Toggle */}
          <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-3 space-y-2.5">
            <span className="block text-xs font-bold text-[#231710]">طريقة البيع والتخزين:</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSellingMode('weight')}
                className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition border ${
                  sellingMode === 'weight'
                    ? 'bg-[#231710] text-white border-[#231710] shadow-sm'
                    : 'bg-white text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                }`}
              >
                <Scale className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>بالوزن (كجم / جرام)</span>
              </button>
              <button
                type="button"
                onClick={() => setSellingMode('unit')}
                className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition border ${
                  sellingMode === 'unit'
                    ? 'bg-[#231710] text-white border-[#231710] shadow-sm'
                    : 'bg-white text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>بالقطعة / العبوة</span>
              </button>
            </div>

            {sellingMode === 'unit' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={unitLabel}
                  onChange={(e) => setUnitLabel(e.target.value)}
                  placeholder="مسمى الوحدة (قطعة، علبة...)"
                  className="min-h-[34px] flex-1 min-w-[120px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] outline-none"
                />
                {UNIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setUnitLabel(preset)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${
                      unitLabel === preset
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-white text-[#6B5B4E] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Cost & Retail Price + Live Margin Guard */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                سعر الشراء / التكلفة ({currency}/{activeUnitLbl}) *
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                placeholder="مثال: 420"
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                سعر البيع للجمهور ({currency}/{activeUnitLbl}) *
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                placeholder="مثال: 560"
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
              />
            </div>
          </div>

          {marginStats && (
            <div
              className={`rounded-xl px-3 py-2 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2 border ${
                marginStats.isLoss
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : marginStats.isBelowFloor
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <span>
                {marginStats.isLoss
                  ? 'تنبيه: سعر البيع أقل من أو يساوي سعر التكلفة!'
                  : `هامش الربح المتوقع: ${marginStats.marginPct}%${
                      marginStats.isBelowFloor ? ' (أقل من الحد الآمن 18%)' : ' ✓'
                    }`}
              </span>
              {(marginStats.isLoss || marginStats.isBelowFloor) && (
                <button
                  type="button"
                  onClick={() => setSalePrice(String(marginStats.suggestedSafePrice))}
                  className="px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#231710] font-black text-[11px] cursor-pointer"
                >
                  تطبيق السعر الآمن ({marginStats.suggestedSafePrice} {currency})
                </button>
              )}
            </div>
          )}

          {/* Invoice Quantity & Optional Actual Scale Weight */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                الكمية بالفاتورة ({activeUnitLbl}) *
              </label>
              <input
                type="number"
                step={sellingMode === 'unit' ? '1' : 'any'}
                min={sellingMode === 'unit' ? '1' : '0.001'}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
              />
            </div>

            {sellingMode === 'weight' ? (
              <div>
                <label className="block text-xs font-bold text-[#9A6836] mb-1">
                  الوزن الفعلي بالميزان (اختياري)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={actualScaleQty}
                  onChange={(e) => setActualScaleQty(e.target.value)}
                  placeholder={quantity || 'نفس كمية الفاتورة'}
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#C88A4B]/70 rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-[#231710] mb-1">
                  إجمالي البند المتوقع
                </label>
                <div className="min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-black text-emerald-800 flex items-center tabular-nums">
                  {((parsedQty || 0) * (parsedCost || 0)).toFixed(2)} {currency}
                </div>
              </div>
            )}
          </div>

          {/* Optional Barcode with Scanner Enter Guard */}
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1 flex items-center gap-1.5">
              <Barcode className="w-3.5 h-3.5 text-[#9A6836]" />
              <span>الباركود (اختياري — اقرأه بالاسكانر أو اتركه فارغاً)</span>
            </label>
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
              placeholder="امسح الباركود الأصلي أو اتركه فارغاً لمنتجات الوزن..."
              className={`w-full min-h-[40px] bg-[#FAF6F0] border rounded-xl px-3 py-2 text-xs font-mono font-bold outline-none ${
                barcodeConflict ? 'border-rose-500 text-rose-900' : 'border-[#E8E0D5] text-[#231710]'
              }`}
            />
            {barcodeConflict && (
              <p className="text-[11px] font-bold text-rose-700 mt-1">{barcodeConflict}</p>
            )}
          </div>

          {/* Visibility Switches */}
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={showInPos}
                onChange={(e) => setShowInPos(e.target.checked)}
                className="accent-[#166534] w-4 h-4"
              />
              <span>إظهار في الكاشير (POS)</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={showOnline}
                onChange={(e) => setShowOnline(e.target.checked)}
                className="accent-[#166534] w-4 h-4"
              />
              <span>إظهار في المتجر الأونلاين</span>
            </label>
          </div>

          {/* Reflection Policy Note */}
          <div className="rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] px-3 py-2.5 text-[11px] font-medium text-[#6B5B4E] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" />
            <span>
              {willAutoApprove
                ? 'سيُدرج الصنف في الفاتورة، وفور حفظ وتأكيد الفاتورة سيُضاف تلقائياً لكتالوج المنتجات والكاشير والرصيد والتكلفة المرجحة (WAC).'
                : 'سيُحفظ الصنف داخل مسودة الفاتورة المعلقة، ولن ينعكس في كتالوج المنتجات أو المخزون إلا عند اعتماد وتأكيد الفاتورة.'}
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E0D5]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE6D8] border border-[#E8E0D5] text-xs font-bold text-[#231710] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={Boolean(barcodeConflict)}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] disabled:opacity-50 text-[#231710] font-cairo font-black text-xs inline-flex items-center gap-1.5 cursor-pointer transition shadow-sm"
            >
              <PackagePlus className="w-4 h-4" />
              <span>{isEditing ? 'حفظ تعديل الصنف' : 'إدراج المنتج داخل الفاتورة'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
