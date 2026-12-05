'use client';

import React from 'react';
import { Layers } from 'lucide-react';
import type { Product } from '@/core/domain/types';
import type { BarcodeLabelPrintItem } from '@/lib/barcode-label-config';

interface ProductBarcodePrintFormFieldsProps {
  isBulk: boolean;
  firstProd: Product | null;
  currencySymbol: string;
  barcodeValueDraft: string;
  setBarcodeValueDraft: (v: string) => void;
  fallbackIsGenerated: boolean;
  availableBarcodes: string[];
  selectedWeightId: string;
  onWeightChange: (weightId: string) => void;
  weightLabelDraft: string;
  setWeightLabelDraft: (v: string) => void;
  priceDraft: string;
  setPriceDraft: (v: string) => void;
  copiesDraft: number;
  setCopiesDraft: (n: number) => void;
  bulkUniformCopies: number;
  onApplyUniformCopies: (n: number) => void;
  labelItems: BarcodeLabelPrintItem[];
  bulkCopiesMap: Record<string, number>;
  onChangeBulkCopies: (productId: string, count: number) => void;
}

export default function ProductBarcodePrintFormFields({
  isBulk,
  firstProd,
  currencySymbol,
  barcodeValueDraft,
  setBarcodeValueDraft,
  fallbackIsGenerated,
  availableBarcodes,
  selectedWeightId,
  onWeightChange,
  weightLabelDraft,
  setWeightLabelDraft,
  priceDraft,
  setPriceDraft,
  copiesDraft,
  setCopiesDraft,
  bulkUniformCopies,
  onApplyUniformCopies,
  labelItems,
  bulkCopiesMap,
  onChangeBulkCopies,
}: ProductBarcodePrintFormFieldsProps) {
  if (!isBulk && firstProd) {
    return (
      <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs font-bold text-[#231710] sm:col-span-2">
            <span>رقم الباركود المطبوع</span>
            <input
              type="text"
              dir="ltr"
              value={barcodeValueDraft}
              onChange={(e) => setBarcodeValueDraft(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9CCBC] bg-white font-mono text-sm font-bold text-[#231710]"
            />
            {fallbackIsGenerated && (
              <p className="text-[11px] font-medium text-amber-800">
                ملاحظة: تم توليد كود تلقائي لعدم وجود باركود محفوظ في البطاقة — يمكنك تعديله أعلاه.
              </p>
            )}
            {availableBarcodes.length > 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {availableBarcodes.map((bc) => (
                  <button
                    key={bc}
                    type="button"
                    onClick={() => setBarcodeValueDraft(bc)}
                    className={`px-2 py-1 rounded-lg font-mono text-[11px] font-bold border cursor-pointer ${
                      barcodeValueDraft === bc
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                    }`}
                  >
                    {bc}
                  </button>
                ))}
              </div>
            )}
          </label>

          {Array.isArray(firstProd.weights) && firstProd.weights.length > 0 && (
            <label className="space-y-1 text-xs font-bold text-[#231710] sm:col-span-2">
              <span>الوزن / العبوة</span>
              <select
                value={selectedWeightId}
                onChange={(e) => onWeightChange(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9CCBC] bg-white text-xs font-bold"
              >
                {firstProd.weights.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label} — {w.price} {currencySymbol}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="space-y-1 text-xs font-bold text-[#231710]">
            <span>نص الوزن / الوحدة على الملصق</span>
            <input
              type="text"
              value={weightLabelDraft}
              onChange={(e) => setWeightLabelDraft(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9CCBC] bg-white text-xs font-bold"
            />
          </label>

          <label className="space-y-1 text-xs font-bold text-[#231710]">
            <span>السعر المطبوع ({currencySymbol})</span>
            <input
              type="number"
              min={0}
              step="0.5"
              value={priceDraft}
              onChange={(e) => setPriceDraft(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-[#D9CCBC] bg-white font-mono text-sm font-bold"
            />
          </label>
        </div>

        <div className="bg-[#FAF6F0] rounded-xl border border-[#E8E0D5] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#231710]">عدد الملصقات المطلوبة</span>
            <input
              type="number"
              min={1}
              max={200}
              value={copiesDraft}
              onChange={(e) =>
                setCopiesDraft(Math.max(1, Math.min(200, Number(e.target.value) || 1)))
              }
              className="w-24 min-h-[36px] px-2.5 rounded-lg border border-[#D9CCBC] bg-white text-center font-mono text-sm font-bold"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[1, 4, 8, 12, 24, 50].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCopiesDraft(n)}
                className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer transition ${
                  copiesDraft === n
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-white text-[#231710] border-[#D9CCBC] hover:border-[#D4AF37]'
                }`}
              >
                {n} ملصق
              </button>
            ))}
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="space-y-3">
      <div className="bg-[#FAF6F0] rounded-xl border border-[#E8E0D5] p-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[#231710]">
          <Layers className="w-4 h-4 text-[#D4AF37]" />
          <span>تعيين عدد موحد لكل المنتجات المحددة:</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={200}
            value={bulkUniformCopies}
            onChange={(e) => onApplyUniformCopies(Number(e.target.value))}
            className="w-20 min-h-[36px] px-2 rounded-lg border border-[#D9CCBC] bg-white text-center font-mono text-xs font-bold"
          />
          {[1, 5, 10].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => onApplyUniformCopies(n)}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#D9CCBC] text-[11px] font-bold cursor-pointer hover:border-[#D4AF37]"
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="border border-[#E8E0D5] rounded-xl divide-y divide-[#F2ECE3] max-h-60 overflow-y-auto">
        {labelItems.map((item) => (
          <div
            key={item.productId}
            className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0 flex-1">
              <div className="font-bold text-[#231710] truncate">{item.productName}</div>
              <div className="text-[11px] text-[#6B5644] flex items-center gap-2">
                <span dir="ltr" className="font-mono font-bold">
                  {item.barcodeValue}
                </span>
                <span>•</span>
                <span>
                  {item.price} {item.currencySymbol}
                </span>
              </div>
            </div>
            <label className="flex items-center gap-1.5 shrink-0 font-bold text-[11px]">
              <span>العدد:</span>
              <input
                type="number"
                min={1}
                max={200}
                value={bulkCopiesMap[item.productId] ?? 1}
                onChange={(e) =>
                  onChangeBulkCopies(
                    item.productId,
                    Math.max(1, Math.min(200, Number(e.target.value) || 1))
                  )
                }
                className="w-16 min-h-[32px] px-1.5 rounded-lg border border-[#D9CCBC] text-center font-mono font-bold"
              />
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}
