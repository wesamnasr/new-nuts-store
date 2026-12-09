'use client';

import React, { useState } from 'react';
import { AlertCircle, Barcode, Plus, Trash2 } from 'lucide-react';
import {
  formatCanonicalScaleBarcode,
  isCanonicalScalePrefixBarcode,
} from '@/lib/scale-plu';
import type { Product } from '@/types/store';
import {
  findProductBarcodeCollision,
  isBarcodeDirectMatch,
  normalizeBarcodeScanInput,
  parseBarcodeInputTokens,
  sanitizeAdditionalBarcodes,
} from '@/lib/product-barcodes';

interface ProductBarcodesEditorProps {
  editingProduct: Product;
  allProducts?: Product[];
  onChange: React.Dispatch<React.SetStateAction<Product | null>>;
}

export default function ProductBarcodesEditor({
  editingProduct,
  allProducts = [],
  onChange,
}: ProductBarcodesEditorProps) {
  const [draftCode, setDraftCode] = useState('');
  const [warning, setWarning] = useState('');

  const primaryClean = normalizeBarcodeScanInput(editingProduct.barcode || '').trim();
  const isRealPrimary = Boolean(primaryClean && !/^(20|29)\d{4}$/.test(primaryClean));
  const variantCodes = (editingProduct.weights || [])
    .map((w) => ({ label: w.label, code: normalizeBarcodeScanInput(w.barcode || '').trim() }))
    .filter((x) => Boolean(x.code));
  const additionalList = sanitizeAdditionalBarcodes(
    primaryClean,
    editingProduct.additionalBarcodes,
    variantCodes.map((v) => v.code)
  );

  const primaryCollision = primaryClean
    ? findProductBarcodeCollision(allProducts, editingProduct.id, primaryClean)
    : null;

  const handleAddCodes = (rawInput?: string) => {
    const tokens = parseBarcodeInputTokens(rawInput ?? draftCode);
    if (tokens.length === 0) {
      setWarning('امسح أو اكتب باركوداً صالحاً قبل الإضافة');
      return;
    }

    const nextAdditional = [...additionalList];
    const errors: string[] = [];
    let addedCount = 0;

    for (const token of tokens) {
      if (primaryClean && isBarcodeDirectMatch(primaryClean, token)) {
        errors.push(`الباركود (${token}) مسجل بالفعل كباركود أساسي لنفس الصنف`);
        continue;
      }
      if (variantCodes.some((v) => isBarcodeDirectMatch(v.code, token))) {
        errors.push(`الباركود (${token}) مربوط بالفعل بأحد أوزان/عبوات هذا الصنف`);
        continue;
      }
      if (nextAdditional.some((existing) => isBarcodeDirectMatch(existing, token))) {
        errors.push(`الباركود (${token}) مضاف بالفعل لهذا الصنف`);
        continue;
      }
      const collision = findProductBarcodeCollision(allProducts, editingProduct.id, token);
      if (collision) {
        errors.push(`الباركود (${token}) مربوط بالفعل بصنف «${collision.name}»`);
        continue;
      }
      nextAdditional.push(token);
      addedCount += 1;
    }

    if (addedCount > 0) {
      onChange({
        ...editingProduct,
        additionalBarcodes: nextAdditional,
      });
      setDraftCode('');
    }
    setWarning(errors[0] || '');
  };

  const handleRemoveAdditional = (codeToRemove: string) => {
    const nextAdditional = additionalList.filter(
      (bc) => !isBarcodeDirectMatch(bc, codeToRemove)
    );
    onChange({
      ...editingProduct,
      additionalBarcodes: nextAdditional.length > 0 ? nextAdditional : undefined,
    });
    setWarning('');
  };

  return (
    <div className="bg-[#FAF6F0] border-2 border-[#DEC9AF] rounded-2xl p-3.5 sm:p-4 space-y-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-6">
          <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#231710] mb-1.5">
            <span className="flex items-center gap-1.5">
              <Barcode className="w-4 h-4 text-[#9A6836]" />
              <span>الباركود الأساسي للمنتج (EAN-13 / SKU / PLU)</span>
            </span>
            {isRealPrimary ? (
              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                باركود فعلي
              </span>
            ) : (
              <span className="text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                كود مؤقت / جاهز للمسح
              </span>
            )}
          </label>
          <input
            type="text"
            dir="ltr"
            value={editingProduct.barcode || ''}
            onChange={(e) => {
              const nextPrimary = normalizeBarcodeScanInput(e.target.value) || undefined;
              const nextAdditional = sanitizeAdditionalBarcodes(
                nextPrimary,
                editingProduct.additionalBarcodes,
                variantCodes.map((v) => v.code)
              );
              onChange({
                ...editingProduct,
                barcode: nextPrimary,
                additionalBarcodes: nextAdditional.length > 0 ? nextAdditional : undefined,
              });
              setWarning('');
            }}
            placeholder="امسح الباركود المطبوع على العبوة مباشرة بالماسح (مثال: 6221234567890)..."
            className="w-full min-h-[44px] bg-white border-2 border-[#9A6836]/60 focus:border-[#231710] rounded-xl px-3.5 py-2 text-sm font-mono font-bold text-[#231710] outline-none"
          />
          {primaryCollision && (
            <p className="mt-1 text-[11px] font-bold text-rose-700 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>تنبيه: هذا الباركود مستخدم بالفعل في صنف «{primaryCollision.name}»</span>
            </p>
          )}
        </div>

        <div className="sm:col-span-3">
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            رقم PLU بالميزان (اختياري)
          </label>
          <input
            type="number"
            min="1"
            max="99999"
            dir="ltr"
            value={editingProduct.pluCode ?? ''}
            onChange={(e) => {
              const val = e.target.value.trim();
              const parsed = parseInt(val, 10);
              const nextPlu = val && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
              const shouldSyncPrimaryScaleBarcode =
                Boolean(nextPlu) && isCanonicalScalePrefixBarcode(editingProduct.barcode);
              onChange({
                ...editingProduct,
                pluCode: nextPlu,
                ...(shouldSyncPrimaryScaleBarcode && nextPlu
                  ? {
                      barcode: formatCanonicalScaleBarcode(
                        nextPlu,
                        editingProduct.sellingMode === 'unit'
                      ),
                    }
                  : {}),
              });
            }}
            placeholder="مثال: 15 أو 104"
            className="w-full min-h-[44px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[#231710] outline-none"
          />
        </div>

        <div className="sm:col-span-3">
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            كود ضريبي (EGS / GS1 اختياري)
          </label>
          <input
            type="text"
            dir="ltr"
            value={editingProduct.etaItemCode || ''}
            onChange={(e) =>
              onChange({ ...editingProduct, etaItemCode: e.target.value.trim() || undefined })
            }
            placeholder="EG-100000000-1001"
            className="w-full min-h-[44px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-mono text-[#231710] outline-none"
          />
        </div>
      </div>

      {/* Multi-Barcode Section */}
      <div className="pt-3 border-t border-[#DEC9AF]/80 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#231710]">
            <span>الباركودات الإضافية لنفس المنتج (تشغيلات / موردون / عبوات مختلفة)</span>
            {additionalList.length > 0 && (
              <span className="text-[10px] font-bold bg-[#231710] text-[#F6E2A5] px-2 py-0.5 rounded-full tabular-nums">
                +{additionalList.length} إضافي
              </span>
            )}
          </div>
          <span className="text-[11px] text-[#6B5644]">
            يمكنك مسح أكثر من باركود لنفس الصنف — الكاشير سيتعرف عليها كلها تلقائياً
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            dir="ltr"
            value={draftCode}
            onChange={(e) => {
              setDraftCode(normalizeBarcodeScanInput(e.target.value));
              if (warning) setWarning('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                handleAddCodes(e.currentTarget.value);
              }
            }}
            placeholder="امسح باركود إضافي واضغط Enter أو الصق عدة باركودات مفصولة بفاصلة..."
            className="flex-1 min-h-[40px] bg-white border border-[#DEC9AF] focus:border-[#231710] rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-[#231710] outline-none"
          />
          <button
            type="button"
            onClick={() => handleAddCodes()}
            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#C39D28] text-[#231710] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة باركود</span>
          </button>
        </div>

        {warning && (
          <div className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{warning}</span>
          </div>
        )}

        {(additionalList.length > 0 || variantCodes.length > 0) && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {additionalList.map((code) => (
              <span
                key={code}
                className="inline-flex items-center gap-1.5 bg-white border border-[#DEC9AF] text-[#231710] rounded-lg px-2.5 py-1 text-xs font-mono font-bold shadow-2xs"
              >
                <span dir="ltr">{code}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveAdditional(code)}
                  aria-label={`حذف الباركود الإضافي ${code}`}
                  className="text-rose-600 hover:text-rose-800 cursor-pointer p-0.5"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
            {variantCodes.map((v) => (
              <span
                key={`var-${v.code}`}
                title={`باركود خاص بـ ${v.label}`}
                className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-2.5 py-1 text-[11px] font-bold"
              >
                <span>{v.label}:</span>
                <span dir="ltr" className="font-mono">
                  {v.code}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
