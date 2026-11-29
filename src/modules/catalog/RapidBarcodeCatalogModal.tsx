'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { Category, Product, ProductSellingMode } from '@/types/store';
import { isUnitProduct, normalizeBarcodeScanInput } from '@/lib/pricing';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import {
  generateCatalogProductsCsv,
  parseCatalogProductsCsv,
  upsertRapidScannedProduct,
} from '@/modules/catalog/catalog-csv';

interface RapidBarcodeCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories: Category[];
  saving?: boolean;
  onSaveCatalog: (nextProducts: Product[], toastMsg: string) => Promise<void>;
}

function isRealPrintedBarcode(barcode?: string): boolean {
  const clean = normalizeBarcodeScanInput(barcode || '').trim();
  if (!clean) return false;
  // Auto-generated placeholder codes from initial seed look like 200001..209999 or 290001..299999
  if (/^(20|29)\d{4}$/.test(clean)) return false;
  return clean.length >= 4;
}

export default function RapidBarcodeCatalogModal({
  isOpen,
  onClose,
  products,
  categories,
  saving = false,
  onSaveCatalog,
}: RapidBarcodeCatalogModalProps) {
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const bindScanInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);

  const [activeMode, setActiveMode] = useState<'bind_existing' | 'new_and_csv'>('bind_existing');
  const [stagedProducts, setStagedProducts] = useState<Product[]>(products);
  const [sessionCount, setSessionCount] = useState(0);
  const [feedback, setFeedback] = useState<string>('');
  const [feedbackTone, setFeedbackTone] = useState<'ok' | 'warn'>('ok');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Mode 1: Fast Real Barcode Binding for Existing Products
  const [bindFilter, setBindFilter] = useState<'uncoded' | 'all' | 'coded'>('uncoded');
  const [bindSearch, setBindSearch] = useState('');
  const [selectedBindProductId, setSelectedBindProductId] = useState<string>('');
  const [bindScanValue, setBindScanValue] = useState('');
  const [bindPluValue, setBindPluValue] = useState('');

  // Mode 2: Rapid New Product / CSV
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [sellingMode, setSellingMode] = useState<ProductSellingMode>('unit');
  const [unitLabel, setUnitLabel] = useState('قطعة');
  const [costPrice, setCostPrice] = useState('');
  const [retailPrice, setRetailPrice] = useState('');
  const [stockQty, setStockQty] = useState('24');
  const [stockOperation, setStockOperation] = useState<'set' | 'increment'>('set');
  const [matchedExisting, setMatchedExisting] = useState<Product | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStagedProducts(products);
      setCategoryId((prev) => prev || categories[0]?.id || '');
      setHasUnsavedChanges(false);
      setSessionCount(0);
      setFeedback('');
      setFeedbackTone('ok');
      setBindSearch('');
      setBindScanValue('');
      const firstUncoded =
        products.find((p) => !isRealPrintedBarcode(p.barcode)) || products[0];
      if (firstUncoded) {
        setSelectedBindProductId(firstUncoded.id);
        setBindPluValue(firstUncoded.pluCode ? String(firstUncoded.pluCode) : '');
      }
      setActiveMode('bind_existing');
      setTimeout(() => bindScanInputRef.current?.focus(), 80);
    }
  }, [isOpen, products, categories]);

  const codedCount = useMemo(
    () => stagedProducts.filter((p) => isRealPrintedBarcode(p.barcode)).length,
    [stagedProducts]
  );

  const filteredBindProducts = useMemo(() => {
    const q = bindSearch.trim().toLowerCase();
    const qNorm = normalizeBarcodeScanInput(bindSearch).trim().toLowerCase();
    return stagedProducts.filter((p) => {
      const coded = isRealPrintedBarcode(p.barcode);
      if (bindFilter === 'uncoded' && coded) return false;
      if (bindFilter === 'coded' && !coded) return false;
      if (q) {
        const bc = normalizeBarcodeScanInput(p.barcode || '').toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          bc.includes(qNorm || q) ||
          p.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [stagedProducts, bindFilter, bindSearch]);

  const activeBindProduct = useMemo(() => {
    return (
      stagedProducts.find((p) => p.id === selectedBindProductId) ||
      filteredBindProducts[0] ||
      stagedProducts[0] ||
      null
    );
  }, [stagedProducts, selectedBindProductId, filteredBindProducts]);

  useEffect(() => {
    if (isOpen && activeMode === 'bind_existing' && activeBindProduct) {
      setBindPluValue(activeBindProduct.pluCode ? String(activeBindProduct.pluCode) : '');
    }
  }, [isOpen, activeMode, activeBindProduct?.id]);

  if (!isOpen) return null;

  const handleSelectBindProduct = (prod: Product) => {
    setSelectedBindProductId(prod.id);
    setBindScanValue('');
    setBindPluValue(prod.pluCode ? String(prod.pluCode) : '');
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleApplyBindBarcode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBindProduct) return;
    const cleanCode = normalizeBarcodeScanInput(bindScanValue).trim();
    const cleanPluNum = bindPluValue.trim() ? parseInt(normalizeBarcodeScanInput(bindPluValue), 10) : undefined;

    if (!cleanCode && (!cleanPluNum || !Number.isFinite(cleanPluNum))) {
      setFeedbackTone('warn');
      setFeedback('امسح الباركود المطبوع على العبوة أو أدخل رقم PLU الميزان أولاً');
      bindScanInputRef.current?.focus();
      return;
    }

    // Warn if this exact real barcode is already assigned to a different product
    if (cleanCode) {
      const duplicate = stagedProducts.find(
        (p) =>
          p.id !== activeBindProduct.id &&
          normalizeBarcodeScanInput(p.barcode || '').trim() === cleanCode
      );
      if (duplicate) {
        setFeedbackTone('warn');
        setFeedback(
          `تنبيه: الباركود (${cleanCode}) مربوط بالفعل بصنف «${duplicate.name}» — تأكد من العبوة أو امسح باركوداً آخر`
        );
        setBindScanValue('');
        bindScanInputRef.current?.focus();
        return;
      }
    }

    const nextProducts = stagedProducts.map((p) =>
      p.id === activeBindProduct.id
        ? {
            ...p,
            ...(cleanCode ? { barcode: cleanCode } : {}),
            ...(cleanPluNum && Number.isFinite(cleanPluNum) && cleanPluNum > 0
              ? { pluCode: cleanPluNum }
              : {}),
          }
        : p
    );

    setStagedProducts(nextProducts);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(
      `تم ربط «${activeBindProduct.name}» بالباركود (${cleanCode || activeBindProduct.barcode || ''})${
        cleanPluNum ? ` • PLU #${cleanPluNum}` : ''
      } — تم الانتقال تلقائياً للصنف التالي`
    );
    setBindScanValue('');

    // Auto-advance to the next uncoded product (or next visible product)
    const curIdxInList = filteredBindProducts.findIndex((p) => p.id === activeBindProduct.id);
    const nextCandidate =
      nextProducts.find(
        (p) => p.id !== activeBindProduct.id && !isRealPrintedBarcode(p.barcode)
      ) ||
      filteredBindProducts[curIdxInList + 1] ||
      filteredBindProducts[0];

    if (nextCandidate) {
      setSelectedBindProductId(nextCandidate.id);
      setBindPluValue(nextCandidate.pluCode ? String(nextCandidate.pluCode) : '');
    }
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleLookupBarcode = (rawCode: string) => {
    const clean = normalizeBarcodeScanInput(rawCode);
    setBarcode(clean);
    if (!clean) {
      setMatchedExisting(null);
      return;
    }

    const found = stagedProducts.find(
      (p) => p.barcode && normalizeBarcodeScanInput(p.barcode) === clean
    );
    if (found) {
      const unitMode = isUnitProduct(found);
      setMatchedExisting(found);
      setName(found.name);
      setCategoryId(found.categoryId);
      setSellingMode(unitMode ? 'unit' : 'weight');
      setUnitLabel(found.unitLabel || 'قطعة');
      setRetailPrice(
        String(
          unitMode
            ? found.unitPrice ?? found.weights?.[0]?.price ?? found.pricePerKg ?? ''
            : found.pricePerKg ?? ''
        )
      );
      setCostPrice(
        String(unitMode ? found.unitCost ?? found.costPerKg ?? '' : found.costPerKg ?? '')
      );
      setStockQty(stockOperation === 'increment' ? '12' : String(found.stockKg ?? 0));
      setFeedbackTone('ok');
      setFeedback(`تم العثور على الصنف المسجل «${found.name}» — يمكنك تحديث السعر أو تزويد الرصيد فوراً`);
      setTimeout(() => priceInputRef.current?.select(), 30);
    } else {
      setMatchedExisting(null);
      setName('');
      if (/^(20|21|22)\d{4}$/.test(clean)) {
        setSellingMode('weight');
      } else {
        setSellingMode('unit');
      }
      setFeedbackTone('ok');
      setFeedback('باركود جديد — اكتب اسم الصنف وسعر البيع ثم اضغط Enter للإضافة السريعة');
      setTimeout(() => nameInputRef.current?.focus(), 30);
    }
  };

  const handleStageItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeBarcodeScanInput(barcode);
    const priceNum = Number(normalizeBarcodeScanInput(retailPrice));
    const costNum = Number(normalizeBarcodeScanInput(costPrice || '0'));
    const stockNum = Number(normalizeBarcodeScanInput(stockQty || '0'));

    if (!name.trim() && !cleanCode) {
      setFeedbackTone('warn');
      setFeedback('يرجى مسح الباركود أو كتابة اسم الصنف أولاً');
      barcodeInputRef.current?.focus();
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setFeedbackTone('warn');
      setFeedback('يرجى إدخال سعر بيع صحيح أكبر من صفر');
      priceInputRef.current?.focus();
      return;
    }

    const res = upsertRapidScannedProduct(
      {
        barcode: cleanCode,
        name: name.trim() || `صنف ${cleanCode}`,
        categoryId,
        sellingMode,
        retailPrice: priceNum,
        costPrice: Number.isFinite(costNum) && costNum >= 0 ? costNum : Math.round(priceNum * 0.78 * 100) / 100,
        stockQty: Number.isFinite(stockNum) && stockNum >= 0 ? stockNum : 0,
        unitLabel,
        stockOperation: matchedExisting ? stockOperation : 'set',
      },
      stagedProducts,
      categories
    );

    setStagedProducts(res.nextProducts);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(
      res.isUpdate
        ? `تم تحديث «${res.product.name}» بنجاح — امسح الصنف التالي مباشرة`
        : `تمت إضافة «${res.product.name}» (${res.product.barcode || 'بدون باركود'}) — امسح الصنف التالي`
    );

    setBarcode('');
    setName('');
    setRetailPrice('');
    setCostPrice('');
    setMatchedExisting(null);
    setTimeout(() => barcodeInputRef.current?.focus(), 20);
  };

  const handleExportTemplateCsv = () => {
    const csv = generateCatalogProductsCsv(stagedProducts, categories);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().split('T')[0];
    const link = document.createElement('a');
    link.href = url;
    link.download = `mizan-catalog-products-${dateStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      const parsed = parseCatalogProductsCsv(text, stagedProducts, categories);
      setStagedProducts(parsed.mergedProducts);
      setSessionCount((c) => c + parsed.createdCount + parsed.updatedCount);
      setHasUnsavedChanges(parsed.createdCount + parsed.updatedCount > 0);
      setFeedbackTone('ok');
      setFeedback(
        `تم استيراد الشيت: ${parsed.createdCount} صنف جديد • ${parsed.updatedCount} صنف محدّث${
          parsed.skippedCount > 0 ? ` • تم تخطي ${parsed.skippedCount} سطر فارغ` : ''
        } — اضغط «حفظ ونشر الباركودات فوراً» بالأسفل`
      );
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleCommitAll = async () => {
    await onSaveCatalog(
      stagedProducts,
      `تم حفظ ونشر باركودات الكتالوج ومزامنة الكاشير فوراً (${stagedProducts.length} صنف)`
    );
    setHasUnsavedChanges(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto font-cairo">
      <div className="bg-white rounded-3xl border border-[#E8E0D5] w-[95vw] lg:w-[80vw] max-w-[1360px] max-h-[90vh] shadow-2xl overflow-hidden flex flex-col my-auto">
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
                اختر الصنف وامسح الباركود المطبوع على العبوة — يتم الربط والانتقال للصنف التالي ومزامنة الكاشير تلقائياً
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="bg-white/10 border border-white/15 px-3 py-1 rounded-full text-xs font-bold tabular-nums">
              مكوّد فعلياً: <strong className="text-[#D4AF37]">{codedCount}</strong> / {stagedProducts.length}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 sm:px-6 pt-3 pb-2 bg-[#FAF6F0] border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveMode('bind_existing');
                setTimeout(() => bindScanInputRef.current?.focus(), 40);
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeMode === 'bind_existing'
                  ? 'bg-[#231710] text-white shadow-subtle'
                  : 'bg-white text-[#231710] border border-[#E8E0D5] hover:bg-[#EFE6D8]'
              }`}
            >
              1. تكويد المنتجات الموجودة بالباركود الحقيقي ({stagedProducts.length - codedCount} متبقي)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('new_and_csv');
                setTimeout(() => barcodeInputRef.current?.focus(), 40);
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeMode === 'new_and_csv'
                  ? 'bg-[#231710] text-white shadow-subtle'
                  : 'bg-white text-[#231710] border border-[#E8E0D5] hover:bg-[#EFE6D8]'
              }`}
            >
              2. إضافة صنف جديد أو استيراد Excel / CSV
            </button>
          </div>

          {feedback && (
            <div
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                feedbackTone === 'warn'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <span>{feedback}</span>
              {sessionCount > 0 && (
                <span className="bg-emerald-700 text-white px-2 py-0.5 rounded-full text-[10px] shrink-0">
                  +{sessionCount}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Scrollable Workspace */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {activeMode === 'bind_existing' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* RIGHT: Active Selected Product Scanner Station */}
              <div className="lg:col-span-5 bg-[#FAF6F0] border-2 border-[#DEC9AF] rounded-2xl p-4 space-y-4 lg:sticky lg:top-0">
                {activeBindProduct ? (
                  <>
                    <div className="flex items-center gap-3.5">
                      <img
                        src={getSafeImageUrl(activeBindProduct.image)}
                        alt={activeBindProduct.name}
                        className="w-24 h-24 rounded-2xl object-cover border border-[#E8E0D5] bg-white shrink-0 shadow-subtle"
                      />
                      <div className="min-w-0 space-y-1">
                        <span className="inline-block text-[10px] font-bold bg-white border border-[#E8E0D5] text-[#9A6836] px-2 py-0.5 rounded-full">
                          {isUnitProduct(activeBindProduct) ? 'منتج بالقطعة / العبوة' : 'منتج بالوزن / الميزان'}
                        </span>
                        <h4 className="font-extrabold text-sm sm:text-base text-[#231710] leading-snug">
                          {activeBindProduct.name}
                        </h4>
                        <div className="text-xs font-bold text-[#6B5644] tabular-nums">
                          الكود الحالي:{' '}
                          <span dir="ltr" className="font-mono text-[#231710]">
                            {activeBindProduct.barcode || 'لا يوجد'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handleApplyBindBarcode} className="space-y-3">
                      <div>
                        <label className="block text-xs font-extrabold text-[#231710] mb-1.5">
                          وجّه قارئ الباركود نحو العبوة وامسح الآن (أو اكتب الكود واضغط Enter):
                        </label>
                        <input
                          ref={bindScanInputRef}
                          type="text"
                          dir="ltr"
                          value={bindScanValue}
                          onChange={(e) => setBindScanValue(normalizeBarcodeScanInput(e.target.value))}
                          placeholder="622300..."
                          className="w-full min-h-[48px] bg-white border-2 border-[#9A6836] focus:border-[#231710] rounded-xl px-4 py-2.5 text-base font-mono font-extrabold text-[#231710] outline-none shadow-subtle"
                        />
                      </div>

                      {!isUnitProduct(activeBindProduct) && (
                        <div>
                          <label className="block text-xs font-bold text-[#6B5644] mb-1">
                            رقم PLU على الميزان الإلكتروني (اختياري لأصناف الوزن):
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="99999"
                            dir="ltr"
                            value={bindPluValue}
                            onChange={(e) => setBindPluValue(e.target.value)}
                            placeholder="مثال: 15 أو 102"
                            className="w-full min-h-[40px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-sm font-mono font-bold text-[#231710] outline-none"
                          />
                        </div>
                      )}

                      <button
                        type="submit"
                        className="w-full min-h-[44px] bg-[#9A6836] hover:bg-[#7F5429] text-white text-xs sm:text-sm font-bold px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition shadow-subtle"
                      >
                        <Check className="w-4 h-4" />
                        <span>ربط الباركود والانتقال تلقائياً للصنف التالي (Enter)</span>
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="p-6 text-center text-xs font-bold text-[#6B5644]">
                    لا توجد أصناف في القائمة
                  </div>
                )}
              </div>

              {/* LEFT: Full Visual Existing Products List (Filter Uncoded vs Coded) */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-4 h-4 text-[#6B5B4E] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={bindSearch}
                      onChange={(e) => setBindSearch(e.target.value)}
                      placeholder="ابحث باسم الصنف أو الباركود..."
                      className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl pr-9 pl-3 py-1.5 text-xs font-bold outline-none"
                    />
                  </div>
                  <div className="flex items-center bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-0.5 gap-0.5">
                    {[
                      {
                        id: 'uncoded' as const,
                        label: `مؤقت / بدون (${stagedProducts.length - codedCount})`,
                      },
                      { id: 'all' as const, label: `الكل (${stagedProducts.length})` },
                      { id: 'coded' as const, label: `مكوّد (${codedCount})` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setBindFilter(f.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                          bindFilter === f.id
                            ? 'bg-[#231710] text-white'
                            : 'text-[#6B5644] hover:text-[#231710]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[54vh] overflow-y-auto pl-1">
                  {filteredBindProducts.map((prod) => {
                    const isSelected = activeBindProduct?.id === prod.id;
                    const coded = isRealPrintedBarcode(prod.barcode);
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => handleSelectBindProduct(prod)}
                        className={`w-full text-right p-2.5 rounded-xl border flex items-center gap-3 transition cursor-pointer ${
                          isSelected
                            ? 'bg-[#231710] text-white border-[#231710] shadow-md'
                            : coded
                              ? 'bg-emerald-50/40 hover:bg-emerald-50 text-[#231710] border-emerald-200'
                              : 'bg-white hover:bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                        }`}
                      >
                        <img
                          src={getSafeImageUrl(prod.image)}
                          alt={prod.name}
                          className="w-14 h-14 rounded-xl object-cover shrink-0 border border-black/10 bg-[#FAF6F0]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-bold text-xs leading-snug line-clamp-2">
                            {prod.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              dir="ltr"
                              className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                                isSelected
                                  ? 'bg-white/15 text-[#F6E2A5]'
                                  : coded
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {prod.barcode || 'بدون كود'}
                            </span>
                            {coded ? (
                              <span
                                className={`text-[10px] font-bold ${
                                  isSelected ? 'text-emerald-300' : 'text-emerald-700'
                                }`}
                              >
                                فعلي ✓
                              </span>
                            ) : (
                              <span
                                className={`text-[10px] font-bold ${
                                  isSelected ? 'text-amber-300' : 'text-amber-700'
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
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Bulk CSV Bar */}
              <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#231710]">
                  <FileSpreadsheet className="w-4 h-4 text-[#9A6836] shrink-0" />
                  <span>استيراد أو تصدير جميع أصناف المحل دفعة واحدة (Excel CSV)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportTemplateCsv}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#F3ECE1] border border-[#E8E0D5] text-xs font-bold text-[#231710] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#9A6836]" />
                    <span>تصدير الكتالوج (CSV)</span>
                  </button>
                  <label className="px-3 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>استيراد ملف CSV</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleImportCsvFile}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Rapid Scanner Form */}
              <form onSubmit={handleStageItem} className="space-y-3 bg-white border border-[#E8E0D5] rounded-2xl p-4">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-bold text-[#231710] mb-1">
                      1. امسح الباركود هنا (Datalogic / USB Scanner)
                    </label>
                    <input
                      ref={barcodeInputRef}
                      type="text"
                      dir="ltr"
                      value={barcode}
                      onChange={(e) => setBarcode(normalizeBarcodeScanInput(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleLookupBarcode(barcode);
                        }
                      }}
                      placeholder="622300..."
                      className="w-full bg-[#FAF6F0] border-2 border-[#9A6836] focus:border-[#231710] focus:bg-white rounded-xl px-3 py-2 text-sm font-mono font-bold text-[#231710] outline-none"
                    />
                  </div>

                  <div className="sm:col-span-7">
                    <label className="block text-xs font-bold text-[#231710] mb-1">
                      2. اسم الصنف التجاري
                    </label>
                    <input
                      ref={nameInputRef}
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="مثال: نسكافيه جولد 100 جم / كيس مكرونة الملكة 400 جم..."
                      className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3 py-2 text-sm font-bold text-[#231710] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#231710] mb-1">
                      سعر البيع للجمهور
                    </label>
                    <input
                      ref={priceInputRef}
                      type="number"
                      step="0.25"
                      min="0.5"
                      value={retailPrice}
                      onChange={(e) => setRetailPrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3 py-2 text-sm font-mono font-bold text-[#231710] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#231710] mb-1">
                      سعر التكلفة (الجملة)
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      value={costPrice}
                      onChange={(e) => setCostPrice(e.target.value)}
                      placeholder="تلقائي 78%"
                      className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3 py-2 text-sm font-mono font-bold text-[#231710] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#231710] mb-1">
                      {matchedExisting && stockOperation === 'increment' ? 'الكمية المضافة' : 'الرصيد الافتتاحي'}
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      value={stockQty}
                      onChange={(e) => setStockQty(e.target.value)}
                      className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3 py-2 text-sm font-mono font-bold text-[#231710] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#231710] mb-1">
                      طريقة البيع
                    </label>
                    <select
                      value={sellingMode}
                      onChange={(e) => setSellingMode(e.target.value as ProductSellingMode)}
                      className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs font-bold text-[#231710] outline-none"
                    >
                      <option value="unit">بالقطعة / العبوة (ماركت)</option>
                      <option value="weight">بالوزن / الكيلو</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-[#231710] mb-1">
                      القسم
                    </label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs font-bold text-[#231710] outline-none"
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
                      <label className="block text-xs font-bold text-[#231710] mb-1">
                        اسم الوحدة على البون
                      </label>
                      <input
                        type="text"
                        value={unitLabel}
                        onChange={(e) => setUnitLabel(e.target.value)}
                        placeholder="قطعة / علبة / كيس / زجاجة"
                        className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710] outline-none"
                      />
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#6B5644] bg-[#FAF6F0] px-3 py-2 rounded-xl border border-[#E8E0D5]">
                      يتم توليد أوزان (ثمن / ربع / نصف / كيلو) تلقائياً
                    </div>
                  )}

                  <button
                    type="submit"
                    className="min-h-[40px] w-full bg-[#9A6836] hover:bg-[#7F5429] text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{matchedExisting ? 'تحديث الصنف ومسح التالي (Enter)' : 'إضافة الصنف ومسح التالي (Enter)'}</span>
                  </button>
                </div>

                {matchedExisting && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E8E0D5] text-xs">
                    <span className="font-bold text-[#6B5644]">معاملة الرصيد للصنف المسجل مسبقاً:</span>
                    <label className="flex items-center gap-1.5 cursor-pointer font-bold text-[#231710]">
                      <input
                        type="radio"
                        checked={stockOperation === 'set'}
                        onChange={() => setStockOperation('set')}
                      />
                      <span>تعيين الرصيد الفعلي مباشرة</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer font-bold text-[#231710]">
                      <input
                        type="radio"
                        checked={stockOperation === 'increment'}
                        onChange={() => setStockOperation('increment')}
                      />
                      <span>إضافة الكمية فوق الرصيد الحالي ({matchedExisting.stockKg ?? 0})</span>
                    </label>
                  </div>
                )}
              </form>
            </div>
          )}
        </div>

        {/* Footer Commit Bar */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#FAF6F0] border-t border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-bold text-[#6B5644]">
            إجمالي الأصناف: <span className="text-[#231710] font-mono">{stagedProducts.length}</span> • مكوّد بباركود فعلي:{' '}
            <span className="text-emerald-700 font-mono">{codedCount}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-[#E8E0D5] text-xs font-bold text-[#231710] cursor-pointer"
            >
              إغلاق
            </button>
            <button
              type="button"
              disabled={saving || !hasUnsavedChanges}
              onClick={handleCommitAll}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shadow-subtle"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {saving
                  ? 'جاري الحفظ والمزامنة...'
                  : hasUnsavedChanges
                    ? `حفظ ونشر الباركودات فوراً (${sessionCount} تعديل)`
                    : 'حفظ ونشر الباركودات فوراً'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
