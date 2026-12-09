'use client';

import React, { useEffect, useState } from 'react';
import { Calculator, RotateCcw } from 'lucide-react';
import type { Product } from '@/types/store';
import {
  getCalculatedPieceCost,
  getCalculatedPiecePrice,
  getPieceWeightGrams,
} from '@/lib/pricing';
import { sanitizeDecimalText } from './product-editor.helpers';

interface DualPieceSaleSectionProps {
  editingProduct: Product;
  currencySymbol: string;
  onChange: React.Dispatch<React.SetStateAction<Product | null>>;
}

const QUICK_PIECES_PER_KG = [35, 45, 50, 60, 70, 80, 100];

export default function DualPieceSaleSection({
  editingProduct,
  currencySymbol,
  onChange,
}: DualPieceSaleSectionProps) {
  const piecesPerKg = Number(editingProduct.piecesPerKg) || 0;
  const overrideVal = Number(editingProduct.piecePriceOverride) || 0;

  const [piecesDraft, setPiecesDraft] = useState(() =>
    piecesPerKg > 0 ? String(piecesPerKg) : ''
  );
  const [overrideDraft, setOverrideDraft] = useState(() =>
    overrideVal > 0 ? String(overrideVal) : ''
  );

  useEffect(() => {
    setPiecesDraft(piecesPerKg > 0 ? String(piecesPerKg) : '');
    setOverrideDraft(overrideVal > 0 ? String(overrideVal) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingProduct.id, editingProduct.allowPieceSale]);

  const previewProduct: Product = {
    ...editingProduct,
    allowPieceSale: true,
    piecesPerKg: piecesPerKg > 0 ? piecesPerKg : 1,
  };
  const autoOnlyPrice =
    piecesPerKg > 0
      ? getCalculatedPiecePrice({ ...previewProduct, piecePriceOverride: undefined })
      : 0;
  const effectivePiecePrice = piecesPerKg > 0 ? getCalculatedPiecePrice(previewProduct) : 0;
  const pieceGrams =
    piecesPerKg > 0 ? Math.round(getPieceWeightGrams(previewProduct) * 10) / 10 : 0;
  const pieceCost = piecesPerKg > 0 ? getCalculatedPieceCost(previewProduct) : 0;
  const availablePieces =
    piecesPerKg > 0 ? Math.max(0, Math.floor((editingProduct.stockKg ?? 0) * piecesPerKg)) : 0;

  const handlePiecesChange = (raw: string) => {
    const clean = sanitizeDecimalText(raw);
    setPiecesDraft(clean);
    const parsed = clean === '' ? 0 : Number(clean);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onChange({
      ...editingProduct,
      allowPieceSale: true,
      piecesPerKg: parsed > 0 ? Math.round(parsed * 100) / 100 : 0,
    });
  };

  const handleOverrideChange = (raw: string) => {
    const clean = sanitizeDecimalText(raw);
    setOverrideDraft(clean);
    const parsed = clean === '' ? 0 : Number(clean);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onChange({
      ...editingProduct,
      piecePriceOverride: parsed > 0 ? Math.round(parsed * 100) / 100 : undefined,
    });
  };

  const applyHalfPoundRound = () => {
    if (!(autoOnlyPrice > 0)) return;
    const rounded = Math.max(0.5, Math.round(autoOnlyPrice * 2) / 2);
    setOverrideDraft(String(rounded));
    onChange({ ...editingProduct, piecePriceOverride: rounded });
  };

  const resetToAutoPrice = () => {
    setOverrideDraft('');
    onChange({ ...editingProduct, piecePriceOverride: undefined });
  };

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#231710]">
          <Calculator className="w-4 h-4 text-amber-800 shrink-0" />
          <span>إعداد البيع المزدوج (بالوزن + بالقطعة من نفس رصيد الكيلو)</span>
        </div>
        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-950">
          سعر القطعة = سعر الكيلو ÷ عدد القطع
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-extrabold mb-1 text-slate-900">
            عدد القطع في الكيلو الواحد <span className="text-rose-600">*</span>
          </label>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={piecesDraft}
            onChange={(e) => handlePiecesChange(e.target.value)}
            placeholder="مثال: 60 أو 75"
            className="w-full min-h-[40px] bg-white border border-amber-400 rounded-xl px-3 py-1.5 text-sm font-mono font-extrabold text-slate-900 outline-none focus:border-[#231710]"
          />
          <div className="flex flex-wrap items-center gap-1 mt-1.5">
            {QUICK_PIECES_PER_KG.map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => handlePiecesChange(String(cnt))}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums border cursor-pointer transition ${
                  piecesPerKg === cnt
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-white text-slate-800 border-amber-200 hover:bg-amber-100'
                }`}
              >
                {cnt} قطعة
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold text-slate-800">
              تقريب سعر القطعة يدوياً (اختياري)
            </label>
            {overrideVal > 0 ? (
              <button
                type="button"
                onClick={resetToAutoPrice}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>تلقائي ({autoOnlyPrice} {currencySymbol})</span>
              </button>
            ) : autoOnlyPrice > 0 && Math.abs(autoOnlyPrice * 2 - Math.round(autoOnlyPrice * 2)) > 0.01 ? (
              <button
                type="button"
                onClick={applyHalfPoundRound}
                className="text-[10px] font-bold text-amber-900 bg-amber-200/70 hover:bg-amber-200 px-1.5 py-0.5 rounded cursor-pointer"
              >
                تقريب لأقرب 0.5 {currencySymbol}
              </button>
            ) : null}
          </div>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={overrideDraft}
            onChange={(e) => handleOverrideChange(e.target.value)}
            placeholder={
              autoOnlyPrice > 0
                ? `تلقائي: ${autoOnlyPrice} ${currencySymbol}`
                : 'يُحسب تلقائياً من سعر الكيلو'
            }
            className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-sm font-mono font-bold text-emerald-800 outline-none focus:border-blue-600"
          />
          <p className="text-[10px] text-slate-600 mt-1">
            اتركه فارغاً ليتحدث سعر القطعة تلقائياً كلما تغير سعر الكيلو.
          </p>
        </div>
      </div>

      {piecesPerKg > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5 tabular-nums">
          <div className="bg-white rounded-xl border border-amber-200 px-2.5 py-2">
            <span className="block text-[10px] font-bold text-slate-500">سعر القطعة للعميل</span>
            <span className="text-sm font-black text-emerald-800">
              {effectivePiecePrice} {currencySymbol}
            </span>
          </div>
          <div className="bg-white rounded-xl border border-amber-200 px-2.5 py-2">
            <span className="block text-[10px] font-bold text-slate-500">وزن القطعة يخصم</span>
            <span className="text-sm font-extrabold text-slate-900">{pieceGrams} جم</span>
          </div>
          <div className="bg-white rounded-xl border border-amber-200 px-2.5 py-2">
            <span className="block text-[10px] font-bold text-slate-500">تكلفة القطعة</span>
            <span className="text-sm font-bold text-slate-800">
              {pieceCost} {currencySymbol}
            </span>
          </div>
          <div className="bg-white rounded-xl border border-amber-200 px-2.5 py-2">
            <span className="block text-[10px] font-bold text-slate-500">المتاح بالقطعة</span>
            <span className="text-sm font-extrabold text-[#231710]">{availablePieces} قطعة</span>
          </div>
        </div>
      )}
    </div>
  );
}
