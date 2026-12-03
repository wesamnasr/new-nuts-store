'use client';

import React from 'react';
import { Check, CheckCircle2, Eraser, Plus, Search, X } from 'lucide-react';
import type { Product } from '@/types/store';
import { getProductExtraBarcodesCount, isUnitProduct, normalizeBarcodeScanInput } from '@/lib/pricing';
import { getSafeImageUrl } from '@/lib/defaults';
import {
  isRealPrintedBarcode,
  RapidBindMode,
  sanitizeIntegerInput,
} from './rapid-barcode.helpers';

interface BindExistingBarcodeTabProps {
  stagedProducts: Product[];
  codedCount: number;
  sessionBoundIds: Set<string>;
  activeBindProduct: Product | null;
  filteredBindProducts: Product[];
  bindFilter: 'uncoded' | 'all' | 'coded';
  setBindFilter: (f: 'uncoded' | 'all' | 'coded') => void;
  bindSearch: string;
  setBindSearch: (v: string) => void;
  setPinnedBindProductId: (id: string) => void;
  bindScanValue: string;
  setBindScanValue: (v: string) => void;
  bindPluValue: string;
  setBindPluValue: (v: string) => void;
  bindMode: RapidBindMode;
  setBindMode: (mode: RapidBindMode) => void;
  bindScanInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectBindProduct: (prod: Product) => void;
  onClearActiveBarcode: () => void;
  onClearActivePlu: () => void;
  onRemoveActiveAdditionalBarcode: (code: string) => void;
  onApplyBindBarcode: (e: React.FormEvent) => void;
}

export default function BindExistingBarcodeTab({
  stagedProducts,
  codedCount,
  sessionBoundIds,
  activeBindProduct,
  filteredBindProducts,
  bindFilter,
  setBindFilter,
  bindSearch,
  setBindSearch,
  setPinnedBindProductId,
  bindScanValue,
  setBindScanValue,
  bindPluValue,
  setBindPluValue,
  bindMode,
  setBindMode,
  bindScanInputRef,
  onSelectBindProduct,
  onClearActiveBarcode,
  onClearActivePlu,
  onRemoveActiveAdditionalBarcode,
  onApplyBindBarcode,
}: BindExistingBarcodeTabProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* RIGHT: Active Selected Product Scanner Station */}
      <div className="lg:col-span-5 bg-[var(--theme-bg)] border-2 border-[var(--theme-border)] rounded-2xl p-4 space-y-4 lg:sticky lg:top-0">
        {activeBindProduct ? (
          <>
            <div className="flex items-center gap-3.5">
              <img
                src={getSafeImageUrl(activeBindProduct.image)}
                alt={activeBindProduct.name}
                className="w-24 h-24 rounded-2xl object-cover border border-[var(--theme-border)] bg-[var(--theme-surface)] shrink-0 shadow-subtle"
              />
              <div className="min-w-0 space-y-1 flex-1">
                <span className="inline-block text-[10px] font-bold bg-[var(--theme-surface)] border border-[var(--theme-border)] text-[var(--theme-accent)] px-2 py-0.5 rounded-full">
                  {isUnitProduct(activeBindProduct) ? 'منتج بالقطعة / العبوة' : 'منتج بالوزن / الميزان'}
                </span>
                <h4 className="font-extrabold text-sm sm:text-base text-[var(--theme-text)] leading-snug">
                  {activeBindProduct.name}
                </h4>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--theme-text-muted)] tabular-nums">
                  <span>
                    الكود الحالي:{' '}
                    <span dir="ltr" className="font-mono text-[var(--theme-text)]">
                      {activeBindProduct.barcode || 'لا يوجد'}
                    </span>
                  </span>
                  {activeBindProduct.barcode && (
                    <button
                      type="button"
                      onClick={onClearActiveBarcode}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 text-[10px] font-bold cursor-pointer"
                      title="مسح الباركود المسجل على هذا الصنف"
                    >
                      <Eraser className="w-3 h-3" />
                      <span>مسح الكود</span>
                    </button>
                  )}
                </div>
                {Array.isArray(activeBindProduct.additionalBarcodes) &&
                  activeBindProduct.additionalBarcodes.length > 0 && (
                    <div className="pt-1.5 flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold text-[var(--theme-text-muted)]">
                        إضافي ({activeBindProduct.additionalBarcodes.length}):
                      </span>
                      {activeBindProduct.additionalBarcodes.map((extraCode) => (
                        <span
                          key={extraCode}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--theme-surface)] border border-[var(--theme-border)] text-[10px] font-mono font-bold text-[var(--theme-text)]"
                        >
                          <span dir="ltr">{extraCode}</span>
                          <button
                            type="button"
                            onClick={() => onRemoveActiveAdditionalBarcode(extraCode)}
                            aria-label={`حذف الباركود الإضافي ${extraCode}`}
                            className="text-rose-600 hover:text-rose-700 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-[var(--theme-surface)] p-1 rounded-xl border border-[var(--theme-border)]">
              <button
                type="button"
                onClick={() => {
                  setBindMode('replace');
                  setTimeout(() => bindScanInputRef.current?.focus(), 20);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  bindMode === 'replace'
                    ? 'bg-[#231710] text-white'
                    : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]'
                }`}
              >
                باركود أساسي (وانتقال للتالي)
              </button>
              <button
                type="button"
                onClick={() => {
                  setBindMode('append');
                  setTimeout(() => bindScanInputRef.current?.focus(), 20);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                  bindMode === 'append'
                    ? 'bg-[#D4AF37] text-[#231710]'
                    : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]'
                }`}
              >
                <Plus className="w-3 h-3" />
                <span>إضافة باركودات متعددة للصنف</span>
              </button>
            </div>

            <form onSubmit={onApplyBindBarcode} className="space-y-3">
              <div>
                <label className="block text-xs font-extrabold text-[var(--theme-text)] mb-1.5">
                  وجّه قارئ الباركود نحو العبوة وامسح الآن (أو اكتب الكود واضغط Enter):
                </label>
                <input
                  ref={bindScanInputRef}
                  type="text"
                  dir="ltr"
                  value={bindScanValue}
                  onChange={(e) => setBindScanValue(normalizeBarcodeScanInput(e.target.value))}
                  placeholder="622300..."
                  className="w-full min-h-[48px] bg-[var(--theme-input)] border-2 border-[#9A6836] focus:border-[var(--theme-accent)] rounded-xl px-4 py-2.5 text-base font-mono font-extrabold text-[var(--theme-text)] outline-none shadow-subtle"
                />
              </div>

              {!isUnitProduct(activeBindProduct) && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-[var(--theme-text-muted)]">
                      رقم PLU على الميزان الإلكتروني (اختياري لأصناف الوزن):
                    </label>
                    {activeBindProduct.pluCode && (
                      <button
                        type="button"
                        onClick={onClearActivePlu}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        <Eraser className="w-3 h-3" />
                        <span>مسح PLU</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={bindPluValue}
                    onChange={(e) => setBindPluValue(sanitizeIntegerInput(e.target.value).slice(0, 5))}
                    placeholder="مثال: 15 أو 102"
                    className="w-full min-h-[40px] bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-1.5 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                className={`w-full min-h-[44px] text-xs sm:text-sm font-bold px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition shadow-subtle ${
                  bindMode === 'append'
                    ? 'bg-[#D4AF37] hover:bg-[#C39D28] text-[#231710]'
                    : 'bg-[#9A6836] hover:bg-[#7F5429] text-white'
                }`}
              >
                {bindMode === 'append' ? <Plus className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                <span>
                  {bindMode === 'append'
                    ? 'إضافة باركود إضافي لنفس الصنف (Enter)'
                    : 'ربط الباركود والانتقال تلقائياً للصنف التالي (Enter)'}
                </span>
              </button>
            </form>
          </>
        ) : (
          <div className="p-6 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <div className="text-xs font-extrabold text-[var(--theme-text)]">
              {bindFilter === 'uncoded' && !bindSearch
                ? 'ممتاز! تم تكويد جميع الأصناف في المتجر بباركود فعلي'
                : 'لا توجد أصناف محددة في هذا الفلتر حالياً'}
            </div>
            {bindFilter === 'uncoded' && !bindSearch && (
              <button
                type="button"
                onClick={() => setBindFilter('all')}
                className="px-3 py-1.5 rounded-lg bg-[#231710] text-white text-xs font-bold cursor-pointer"
              >
                عرض جميع الأصناف
              </button>
            )}
          </div>
        )}
      </div>

      {/* LEFT: Full Visual Existing Products List */}
      <div className="lg:col-span-7 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-[var(--theme-text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={bindSearch}
              onChange={(e) => {
                setPinnedBindProductId('');
                setBindSearch(e.target.value);
              }}
              placeholder="ابحث باسم الصنف أو الباركود أو رقم PLU..."
              className="w-full min-h-[38px] bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl pr-9 pl-3 py-1.5 text-xs font-bold text-[var(--theme-text)] outline-none"
            />
          </div>
          <div className="flex items-center bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-xl p-0.5 gap-0.5">
            {[
              {
                id: 'uncoded' as const,
                label: `مؤقت / بدون (${Math.max(0, stagedProducts.length - codedCount)})`,
              },
              { id: 'all' as const, label: `الكل (${stagedProducts.length})` },
              { id: 'coded' as const, label: `مكوّد (${codedCount})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setPinnedBindProductId('');
                  setBindFilter(f.id);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                  bindFilter === f.id
                    ? 'bg-[#231710] text-white'
                    : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredBindProducts.length === 0 ? (
          <div className="bg-[var(--theme-bg)] border border-dashed border-[var(--theme-border)] rounded-2xl p-8 text-center space-y-2.5">
            <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
            <div className="text-sm font-extrabold text-[var(--theme-text)]">
              {bindFilter === 'uncoded' && !bindSearch
                ? 'تم تكويد جميع أصناف المتجر بباركود فعلي بنجاح!'
                : bindSearch
                  ? `لا توجد أصناف مطابقة لعبارة البحث «${bindSearch}»`
                  : 'لا توجد أصناف مكوّدة بعد في هذه القائمة'}
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {bindSearch && (
                <button
                  type="button"
                  onClick={() => setBindSearch('')}
                  className="px-3 py-1.5 rounded-lg bg-[var(--theme-surface)] border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] cursor-pointer"
                >
                  مسح البحث
                </button>
              )}
              {bindFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setBindFilter('all')}
                  className="px-3 py-1.5 rounded-lg bg-[#231710] text-white text-xs font-bold cursor-pointer"
                >
                  عرض الكل ({stagedProducts.length})
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[54vh] overflow-y-auto pl-1">
            {filteredBindProducts.map((prod) => {
              const isSelected = activeBindProduct?.id === prod.id;
              const coded = isRealPrintedBarcode(
                prod.barcode,
                prod.id,
                sessionBoundIds,
                prod.additionalBarcodes
              );
              const extraCodesCount = getProductExtraBarcodesCount(prod);
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => onSelectBindProduct(prod)}
                  className={`w-full text-right p-2.5 rounded-xl border flex items-center gap-3 transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#231710] text-white border-[#231710] shadow-md'
                      : coded
                        ? 'bg-emerald-500/10 hover:bg-emerald-500/15 text-[var(--theme-text)] border-emerald-500/35'
                        : 'bg-[var(--theme-surface)] hover:bg-[var(--theme-bg)] text-[var(--theme-text)] border-[var(--theme-border)]'
                  }`}
                >
                  <img
                    src={getSafeImageUrl(prod.image)}
                    alt={prod.name}
                    className="w-14 h-14 rounded-xl object-cover shrink-0 border border-black/10 bg-[var(--theme-bg)]"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-bold text-xs leading-snug line-clamp-2">{prod.name}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        dir="ltr"
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                          isSelected
                            ? 'bg-white/15 text-[#F6E2A5]'
                            : coded
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {prod.barcode || 'بدون كود'}
                      </span>
                      {extraCodesCount > 0 && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                            isSelected
                              ? 'bg-[#D4AF37] text-[#231710]'
                              : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          +{extraCodesCount} إضافي
                        </span>
                      )}
                      {prod.pluCode && (
                        <span
                          dir="ltr"
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                            isSelected
                              ? 'bg-white/10 text-white/90'
                              : 'bg-[var(--theme-bg)] text-[var(--theme-text-muted)] border border-[var(--theme-border)]'
                          }`}
                        >
                          PLU #{prod.pluCode}
                        </span>
                      )}
                      {coded ? (
                        <span
                          className={`text-[10px] font-bold ${
                            isSelected ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          فعلي ✓
                        </span>
                      ) : (
                        <span
                          className={`text-[10px] font-bold ${
                            isSelected ? 'text-amber-300' : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          مؤقت
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
