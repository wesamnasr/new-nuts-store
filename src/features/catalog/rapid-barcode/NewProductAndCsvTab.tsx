'use client';

import React from 'react';
import { Download, FileSpreadsheet, Plus, RotateCcw, Upload } from 'lucide-react';
import type { Category, Product, ProductSellingMode } from '@/types/store';
import { isBarcodeDirectMatch, normalizeBarcodeScanInput, productHasBarcode } from '@/lib/pricing';
import { formatCategoryName } from '@/lib/defaults';
import { sanitizeDecimalInput, SessionTab2LogEntry } from './rapid-barcode.helpers';

interface NewProductAndCsvTabProps {
  categories: Category[];
  barcodeInputRef: React.RefObject<HTMLInputElement | null>;
  nameInputRef: React.RefObject<HTMLInputElement | null>;
  priceInputRef: React.RefObject<HTMLInputElement | null>;
  lastLookedUpBarcodeRef: React.MutableRefObject<string>;
  userPickedSellingModeRef: React.MutableRefObject<boolean>;
  barcode: string;
  setBarcode: (v: string) => void;
  name: string;
  setName: (v: string) => void;
  categoryId: string;
  setCategoryId: (v: string) => void;
  sellingMode: ProductSellingMode;
  setSellingMode: (v: ProductSellingMode) => void;
  unitLabel: string;
  setUnitLabel: (v: string) => void;
  costPrice: string;
  setCostPrice: (v: string) => void;
  retailPrice: string;
  setRetailPrice: (v: string) => void;
  stockQty: string;
  setStockQty: (v: string) => void;
  stockOperation: 'set' | 'increment';
  setStockOperation: (v: 'set' | 'increment') => void;
  matchedExisting: Product | null;
  setMatchedExisting: (p: Product | null) => void;
  autoCostPreview: number | null;
  sessionTab2Log: SessionTab2LogEntry[];
  onExportTemplateCsv: () => void;
  onDownloadImportTemplate: () => void;
  onImportCsvFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onLookupBarcode: (rawCode: string, options?: { focusNext?: boolean }) => void;
  onStageItem: (e: React.FormEvent) => void;
  onUndoTab2Entry: (entry: SessionTab2LogEntry) => void;
}

export default function NewProductAndCsvTab({
  categories,
  barcodeInputRef,
  nameInputRef,
  priceInputRef,
  lastLookedUpBarcodeRef,
  userPickedSellingModeRef,
  barcode,
  setBarcode,
  name,
  setName,
  categoryId,
  setCategoryId,
  sellingMode,
  setSellingMode,
  unitLabel,
  setUnitLabel,
  costPrice,
  setCostPrice,
  retailPrice,
  setRetailPrice,
  stockQty,
  setStockQty,
  stockOperation,
  setStockOperation,
  matchedExisting,
  setMatchedExisting,
  autoCostPreview,
  sessionTab2Log,
  onExportTemplateCsv,
  onDownloadImportTemplate,
  onImportCsvFile,
  onLookupBarcode,
  onStageItem,
  onUndoTab2Entry,
}: NewProductAndCsvTabProps) {
  return (
    <div className="space-y-4">
      {/* Bulk Excel / CSV Bar (Step 1: Template -> Step 2: Fill -> Step 3: Import) */}
      <div className="bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[var(--theme-text)]">
          <FileSpreadsheet className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
          <span>
            استيراد وتصدير Excel متعدد الأعمدة (.xlsx / .csv) — نزّل التمبلت، املأ المنتجات بالباركود الأصلي والكمية، ثم ارفعه للحفظ والمزامنة
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onDownloadImportTemplate}
            className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>1. تحميل تمبلت منتجات جديدة (Excel)</span>
          </button>
          <button
            type="button"
            onClick={onExportTemplateCsv}
            className="px-3 py-1.5 rounded-xl bg-[var(--theme-surface)] hover:opacity-90 border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
            <span>تصدير الكتالوج الحالي (Excel)</span>
          </button>
          <label className="px-3 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>2. استيراد ملف Excel / CSV</span>
            <input
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={onImportCsvFile}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Rapid Scanner Form */}
      <form
        onSubmit={onStageItem}
        className="space-y-3 bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-2xl p-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5">
            <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
              1. امسح الباركود هنا (Datalogic / USB Scanner)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                ref={barcodeInputRef}
                type="text"
                dir="ltr"
                value={barcode}
                onChange={(e) => {
                  const nextVal = normalizeBarcodeScanInput(e.target.value);
                  setBarcode(nextVal);
                  if (
                    lastLookedUpBarcodeRef.current &&
                    !isBarcodeDirectMatch(lastLookedUpBarcodeRef.current, nextVal.trim())
                  ) {
                    lastLookedUpBarcodeRef.current = '';
                  }
                  if (
                    matchedExisting &&
                    (!nextVal.trim() || !productHasBarcode(matchedExisting, nextVal.trim()))
                  ) {
                    setMatchedExisting(null);
                    setStockOperation('set');
                  }
                }}
                onBlur={(e) => {
                  const v = normalizeBarcodeScanInput(e.currentTarget.value).trim();
                  if (!v) return;
                  if (
                    lastLookedUpBarcodeRef.current &&
                    isBarcodeDirectMatch(lastLookedUpBarcodeRef.current, v)
                  ) {
                    return;
                  }
                  if (!matchedExisting || !productHasBarcode(matchedExisting, v)) {
                    onLookupBarcode(v, { focusNext: false });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    onLookupBarcode(e.currentTarget.value, { focusNext: true });
                  }
                }}
                placeholder="622300..."
                className="flex-1 bg-[var(--theme-input)] border-2 border-[#9A6836] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onLookupBarcode(barcodeInputRef.current?.value ?? barcode, { focusNext: true })
                }
                className="px-3 py-2 rounded-xl bg-[var(--theme-surface)] border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] hover:opacity-90 cursor-pointer shrink-0"
                title="فحص الباركود في الكتالوج"
              >
                فحص
              </button>
            </div>
          </div>

          <div className="sm:col-span-7">
            <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
              2. اسم الصنف التجاري
            </label>
            <input
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: نسكافيه جولد 100 جم / كيس مكرونة الملكة 400 جم..."
              className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--theme-text)] outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
              سعر البيع للجمهور
            </label>
            <input
              ref={priceInputRef}
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={retailPrice}
              onChange={(e) => setRetailPrice(sanitizeDecimalInput(e.target.value))}
              placeholder="0.00"
              className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
              سعر التكلفة (الجملة)
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={costPrice}
              onChange={(e) => setCostPrice(sanitizeDecimalInput(e.target.value))}
              placeholder={autoCostPreview ? `تلقائي 78% (${autoCostPreview})` : 'تلقائي 78%'}
              className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
            />
            {!costPrice.trim() && autoCostPreview !== null && !matchedExisting && (
              <div className="text-[10px] font-bold text-emerald-800 mt-0.5">
                سيُحسب تلقائياً: {autoCostPreview} ج.م
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
              {matchedExisting && stockOperation === 'increment'
                ? 'الكمية المضافة'
                : 'الرصيد الافتتاحي'}
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={stockQty}
              onChange={(e) => setStockQty(sanitizeDecimalInput(e.target.value))}
              placeholder={
                matchedExisting && stockOperation === 'increment' ? 'أدخل الكمية المضافة...' : '0'
              }
              className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
              طريقة البيع
            </label>
            <select
              value={sellingMode}
              onChange={(e) => {
                userPickedSellingModeRef.current = true;
                setSellingMode(e.target.value as ProductSellingMode);
              }}
              className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-xl px-2.5 py-2 text-xs font-bold text-[var(--theme-text)] outline-none"
            >
              <option value="unit">بالقطعة / العبوة (ماركت)</option>
              <option value="weight">بالوزن / الكيلو</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">القسم</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-xl px-2.5 py-2 text-xs font-bold text-[var(--theme-text)] outline-none"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {formatCategoryName(c.name)}
                </option>
              ))}
            </select>
          </div>

          {sellingMode === 'unit' ? (
            <div>
              <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                اسم الوحدة على البون
              </label>
              <input
                type="text"
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="قطعة / علبة / كيس / زجاجة"
                className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs font-bold text-[var(--theme-text)] outline-none"
              />
            </div>
          ) : (
            <div className="text-[11px] text-[var(--theme-text-muted)] bg-[var(--theme-surface)] px-3 py-2 rounded-xl border border-[var(--theme-border)]">
              يتم توليد أوزان (ثمن / ربع / نصف / كيلو) تلقائياً
            </div>
          )}

          <button
            type="submit"
            className="min-h-[40px] w-full bg-[#9A6836] hover:bg-[#7F5429] text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <Plus className="w-4 h-4" />
            <span>
              {matchedExisting
                ? 'تحديث الصنف ومسح التالي (Enter)'
                : 'إضافة الصنف ومسح التالي (Enter)'}
            </span>
          </button>
        </div>

        {matchedExisting && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--theme-border)] text-xs">
            <span className="font-bold text-[var(--theme-text-muted)]">
              معاملة الرصيد للصنف المسجل مسبقاً:
            </span>
            <label className="flex items-center gap-1.5 cursor-pointer font-bold text-[var(--theme-text)]">
              <input
                type="radio"
                checked={stockOperation === 'set'}
                onChange={() => {
                  setStockOperation('set');
                  setStockQty(String(matchedExisting.stockKg ?? 0));
                }}
              />
              <span>تعيين الرصيد الفعلي مباشرة</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer font-bold text-[var(--theme-text)]">
              <input
                type="radio"
                checked={stockOperation === 'increment'}
                onChange={() => {
                  setStockOperation('increment');
                  setStockQty('');
                }}
              />
              <span>إضافة الكمية فوق الرصيد الحالي ({matchedExisting.stockKg ?? 0})</span>
            </label>
          </div>
        )}
      </form>

      {/* Session Staged Additions / Updates Preview Table with Per-Row Undo */}
      {sessionTab2Log.length > 0 && (
        <div className="bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--theme-border)] flex items-center justify-between">
            <span className="text-xs font-extrabold text-[var(--theme-text)]">
              سجل الأصناف المضافة والمحدّثة في هذه الجلسة ({sessionTab2Log.length}) — قيد الحفظ
            </span>
            <span className="text-[11px] font-bold text-[var(--theme-text-muted)]">
              راجع الأسعار والتكلفة قبل الضغط على «حفظ ونشر»
            </span>
          </div>
          <div className="max-h-[200px] overflow-y-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[var(--theme-surface)] text-[var(--theme-text-muted)] border-b border-[var(--theme-border)] sticky top-0">
                <tr>
                  <th className="px-3 py-2 font-bold">الصنف</th>
                  <th className="px-3 py-2 font-bold">الباركود</th>
                  <th className="px-3 py-2 font-bold">سعر البيع</th>
                  <th className="px-3 py-2 font-bold">التكلفة</th>
                  <th className="px-3 py-2 font-bold">الرصيد</th>
                  <th className="px-3 py-2 font-bold">الحالة</th>
                  <th className="px-3 py-2 font-bold">تراجع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-border)]">
                {sessionTab2Log.map((entry) => (
                  <tr key={entry.entryId} className="hover:bg-[var(--theme-surface)]/70">
                    <td className="px-3 py-2 font-bold text-[var(--theme-text)]">{entry.name}</td>
                    <td
                      className="px-3 py-2 font-mono text-[11px] text-[var(--theme-text-muted)]"
                      dir="ltr"
                    >
                      {entry.barcode}
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-[var(--theme-text)]">
                      {entry.retailPrice} ج.م
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-emerald-800">
                      {entry.costPrice} ج.م
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-[var(--theme-text)]">
                      {entry.stockQty}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          entry.isUpdate
                            ? 'bg-blue-100 text-blue-900'
                            : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {entry.isUpdate ? 'تحديث' : 'جديد'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onUndoTab2Entry(entry)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 text-[10px] font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>تراجع</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
