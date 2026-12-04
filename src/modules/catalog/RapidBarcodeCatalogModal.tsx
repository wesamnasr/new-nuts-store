'use client';

import React from 'react';
import { AlertTriangle, Barcode, CheckCircle2, X } from 'lucide-react';
import type { RapidBarcodeCatalogModalProps } from '@/features/catalog/rapid-barcode/rapid-barcode.helpers';
import { useRapidBarcodeState } from '@/features/catalog/rapid-barcode/useRapidBarcodeState';
import BindExistingBarcodeTab from '@/features/catalog/rapid-barcode/BindExistingBarcodeTab';
import NewProductAndCsvTab from '@/features/catalog/rapid-barcode/NewProductAndCsvTab';

export default function RapidBarcodeCatalogModal({
  isOpen,
  onClose,
  products,
  categories,
  saving = false,
  initialMode = 'bind_existing',
  onSaveCatalog,
}: RapidBarcodeCatalogModalProps) {
  const s = useRapidBarcodeState({
    isOpen,
    onClose,
    products,
    categories,
    initialMode,
    onSaveCatalog,
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تكويد باركودات المحل الحقيقية بالماسح السريع واستيراد Excel"
      onClick={(e) => {
        if (e.target === e.currentTarget) s.handleRequestClose();
      }}
      className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto font-cairo"
    >
      <div className="bg-[var(--theme-surface)] text-[var(--theme-text)] rounded-3xl border border-[var(--theme-border)] w-[95vw] lg:w-[82vw] max-w-[1360px] max-h-[90vh] shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* Header */}
        <div className="bg-[#231710] text-white px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 text-[#D4AF37] flex items-center justify-center shrink-0">
              <Barcode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold">
                تكويد باركودات المحل الحقيقية بالماسح السريع & استيراد Excel
              </h3>
              <p className="text-[11px] text-white/75 mt-0.5">
                اختر الصنف وامسح الباركود المطبوع على العبوة، ثم اضغط «حفظ ونشر الباركودات» بالأسفل
                لتأكيد الحفظ ومزامنة الكاشير
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="bg-white/10 border border-white/15 px-3 py-1 rounded-full text-xs font-bold tabular-nums">
              مكوّد فعلياً: <strong className="text-[#D4AF37]">{s.codedCount}</strong> /{' '}
              {s.stagedProducts.length}
            </span>
            <button
              type="button"
              onClick={s.handleRequestClose}
              aria-label="إغلاق نافذة التكويد السريع"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unsaved Changes Exit Confirmation Banner */}
        {s.confirmCloseOpen && s.hasUnsavedChanges && (
          <div className="px-5 sm:px-6 py-3 bg-amber-500/15 border-b border-amber-500/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--theme-text)]">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                لديك ({s.sessionCount}) تعديل غير محفوظ بعد — إذا أغلقت الآن ستضيع الباركودات
                والأصناف التي سجلتها!
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={s.handleCommitAll}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
              >
                حفظ ونشر الآن
              </button>
              <button
                type="button"
                onClick={() => s.setConfirmCloseOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-[var(--theme-surface)] border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] cursor-pointer"
              >
                العودة للمتابعة
              </button>
              <button
                type="button"
                onClick={s.handleDiscardAndClose}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                تجاهل التعديلات والإغلاق
              </button>
            </div>
          </div>
        )}

        {/* Mode Tabs */}
        <div className="px-5 sm:px-6 pt-3 pb-2 bg-[var(--theme-bg)] border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                s.setActiveMode('bind_existing');
                setTimeout(() => s.bindScanInputRef.current?.focus(), 40);
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                s.activeMode === 'bind_existing'
                  ? 'bg-[#231710] text-white shadow-subtle'
                  : 'bg-[var(--theme-surface)] text-[var(--theme-text)] border border-[var(--theme-border)] hover:opacity-90'
              }`}
            >
              1. تكويد المنتجات الموجودة بالباركود الحقيقي (
              {Math.max(0, s.stagedProducts.length - s.codedCount)} متبقي)
            </button>
            <button
              type="button"
              onClick={() => {
                s.setActiveMode('new_and_csv');
                setTimeout(() => s.barcodeInputRef.current?.focus(), 40);
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                s.activeMode === 'new_and_csv'
                  ? 'bg-[#231710] text-white shadow-subtle'
                  : 'bg-[var(--theme-surface)] text-[var(--theme-text)] border border-[var(--theme-border)] hover:opacity-90'
              }`}
            >
              2. إضافة صنف جديد أو استيراد Excel / CSV
              {s.sessionTab2Log.length > 0 && (
                <span className="mr-1.5 bg-emerald-600 text-white px-1.5 py-0.5 rounded-full text-[10px]">
                  {s.sessionTab2Log.length}
                </span>
              )}
            </button>
          </div>

          {s.feedback && (
            <div
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                s.feedbackTone === 'warn'
                  ? 'bg-amber-50 border-amber-400 text-amber-950'
                  : 'bg-emerald-50 border-emerald-400 text-emerald-950'
              }`}
            >
              <span>{s.feedback}</span>
              {s.sessionCount > 0 && (
                <span className="bg-emerald-700 text-white px-2 py-0.5 rounded-full text-[10px] shrink-0">
                  +{s.sessionCount}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Scrollable Workspace */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[var(--theme-surface)]">
          {s.activeMode === 'bind_existing' ? (
            <BindExistingBarcodeTab
              stagedProducts={s.stagedProducts}
              codedCount={s.codedCount}
              sessionBoundIds={s.sessionBoundIds}
              activeBindProduct={s.activeBindProduct}
              filteredBindProducts={s.filteredBindProducts}
              bindFilter={s.bindFilter}
              setBindFilter={s.setBindFilter}
              bindSearch={s.bindSearch}
              setBindSearch={s.setBindSearch}
              setPinnedBindProductId={s.setPinnedBindProductId}
              bindScanValue={s.bindScanValue}
              setBindScanValue={s.setBindScanValue}
              bindPluValue={s.bindPluValue}
              setBindPluValue={s.setBindPluValue}
              bindMode={s.bindMode}
              setBindMode={s.setBindMode}
              bindScanInputRef={s.bindScanInputRef}
              onSelectBindProduct={s.handleSelectBindProduct}
              onClearActiveBarcode={s.handleClearActiveBarcode}
              onClearActivePlu={s.handleClearActivePlu}
              onRemoveActiveAdditionalBarcode={s.handleRemoveActiveAdditionalBarcode}
              onApplyBindBarcode={s.handleApplyBindBarcode}
            />
          ) : (
            <NewProductAndCsvTab
              categories={categories}
              barcodeInputRef={s.barcodeInputRef}
              nameInputRef={s.nameInputRef}
              priceInputRef={s.priceInputRef}
              lastLookedUpBarcodeRef={s.lastLookedUpBarcodeRef}
              userPickedSellingModeRef={s.userPickedSellingModeRef}
              barcode={s.barcode}
              setBarcode={s.setBarcode}
              name={s.name}
              setName={s.setName}
              categoryId={s.categoryId}
              setCategoryId={s.setCategoryId}
              sellingMode={s.sellingMode}
              setSellingMode={s.setSellingMode}
              unitLabel={s.unitLabel}
              setUnitLabel={s.setUnitLabel}
              costPrice={s.costPrice}
              setCostPrice={s.setCostPrice}
              retailPrice={s.retailPrice}
              setRetailPrice={s.setRetailPrice}
              stockQty={s.stockQty}
              setStockQty={s.setStockQty}
              stockOperation={s.stockOperation}
              setStockOperation={s.setStockOperation}
              matchedExisting={s.matchedExisting}
              setMatchedExisting={s.setMatchedExisting}
              autoCostPreview={s.autoCostPreview}
              sessionTab2Log={s.sessionTab2Log}
              onExportTemplateCsv={s.handleExportTemplateCsv}
              onDownloadImportTemplate={s.handleDownloadImportTemplate}
              onImportCsvFile={s.handleImportCsvFile}
              onLookupBarcode={s.handleLookupBarcode}
              onStageItem={s.handleStageItem}
              onUndoTab2Entry={s.handleUndoTab2Entry}
            />
          )}
        </div>

        {/* Footer Commit Bar */}
        <div className="px-5 sm:px-6 py-3.5 bg-[var(--theme-bg)] border-t border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-bold text-[var(--theme-text-muted)]">
            إجمالي الأصناف:{' '}
            <span className="text-[var(--theme-text)] font-mono">{s.stagedProducts.length}</span> •
            مكوّد بباركود فعلي:{' '}
            <span className="text-emerald-800 font-mono">{s.codedCount}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={s.handleRequestClose}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--theme-surface)] border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] cursor-pointer"
            >
              إغلاق
            </button>
            <button
              type="button"
              disabled={saving || !s.hasUnsavedChanges}
              onClick={s.handleCommitAll}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shadow-subtle"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {saving
                  ? 'جاري الحفظ والمزامنة...'
                  : s.hasUnsavedChanges
                    ? `حفظ ونشر الباركودات فوراً (${s.sessionCount} تعديل)`
                    : 'حفظ ونشر الباركودات فوراً'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
