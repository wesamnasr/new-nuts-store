'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  FileDown,
  Printer,
  Settings,
  X,
} from 'lucide-react';
import type {
  BarcodeLabelOutputMode,
  Category,
  Product,
  StoreSettings,
} from '@/core/domain/types';
import {
  buildBarcodeLabelItemFromProduct,
  computeDefaultDates,
  getResolvedBarcodeLabelConfig,
  resolveDefaultProductBarcode,
  type BarcodeLabelPrintItem,
} from '@/lib/barcode-label-config';
import { downloadBarcodeLabelsPdf, printBarcodeLabels } from '@/lib/barcode-label-pdf';
import { getAllProductBarcodes } from '@/lib/pricing';
import BarcodeLabelPreviewCard from './BarcodeLabelPreviewCard';
import ProductBarcodePrintFormFields from './ProductBarcodePrintFormFields';

interface ProductBarcodePrintModalProps {
  open: boolean;
  products: Product[];
  categories: Category[];
  settings?: StoreSettings;
  currencySymbol: string;
  canEditSettings: boolean;
  onClose: () => void;
  onOpenBarcodeSettings?: () => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function ProductBarcodePrintModal({
  open,
  products,
  categories,
  settings,
  currencySymbol,
  canEditSettings,
  onClose,
  onOpenBarcodeSettings,
  showToast,
}: ProductBarcodePrintModalProps) {
  const config = useMemo(() => getResolvedBarcodeLabelConfig(settings), [settings]);
  const isBulk = products.length > 1;
  const firstProd = products[0] || null;

  const [outputMode, setOutputMode] = useState<BarcodeLabelOutputMode>(config.defaultOutputMode);
  const [selectedWeightId, setSelectedWeightId] = useState<string>('');
  const [barcodeValueDraft, setBarcodeValueDraft] = useState<string>('');
  const [priceDraft, setPriceDraft] = useState<string>('');
  const [weightLabelDraft, setWeightLabelDraft] = useState<string>('');
  const [copiesDraft, setCopiesDraft] = useState<number>(config.defaultCopies);
  const [productionDateDraft, setProductionDateDraft] = useState<string>('');
  const [expiryDateDraft, setExpiryDateDraft] = useState<string>('');
  const [bulkCopiesMap, setBulkCopiesMap] = useState<Record<string, number>>({});
  const [bulkUniformCopies, setBulkUniformCopies] = useState<number>(config.defaultCopies);
  const [busyAction, setBusyAction] = useState<'print' | 'pdf' | null>(null);

  useEffect(() => {
    if (!open || products.length === 0) return;

    const defaults = computeDefaultDates(config.defaultShelfLifeDays);
    setOutputMode(config.defaultOutputMode);
    setProductionDateDraft(defaults.productionDate);
    setExpiryDateDraft(defaults.expiryDate);

    if (products.length === 1 && products[0]) {
      const p = products[0];
      const weights = Array.isArray(p.weights) ? p.weights : [];
      const defaultWeight = weights.find((w) => w.grams === 1000) || weights[0];
      const item = buildBarcodeLabelItemFromProduct(p, {
        categories,
        currencySymbol,
        selectedWeightId: defaultWeight?.id,
        copies: config.defaultCopies,
        productionDate: defaults.productionDate,
        expiryDate: defaults.expiryDate,
      });
      setSelectedWeightId(defaultWeight?.id || '');
      setBarcodeValueDraft(item.barcodeValue);
      setPriceDraft(String(item.price));
      setWeightLabelDraft(item.unitOrWeightLabel || '');
      setCopiesDraft(config.defaultCopies);
    } else {
      const nextMap: Record<string, number> = {};
      for (const p of products) {
        nextMap[p.id] = config.defaultCopies;
      }
      setBulkCopiesMap(nextMap);
      setBulkUniformCopies(config.defaultCopies);
    }
  }, [open, products, categories, currencySymbol, config]);

  const availableBarcodes = useMemo(
    () => (firstProd ? getAllProductBarcodes(firstProd) : []),
    [firstProd]
  );

  const fallbackMeta = useMemo(
    () => (firstProd ? resolveDefaultProductBarcode(firstProd) : { barcode: '', isFallback: false }),
    [firstProd]
  );

  const labelItems: BarcodeLabelPrintItem[] = useMemo(() => {
    if (products.length === 0) return [];
    if (!isBulk && firstProd) {
      const parsedPrice = Number(priceDraft);
      return [
        buildBarcodeLabelItemFromProduct(firstProd, {
          categories,
          currencySymbol,
          selectedWeightId,
          customBarcode: barcodeValueDraft,
          customPrice: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : undefined,
          customWeightLabel: weightLabelDraft,
          productionDate: productionDateDraft,
          expiryDate: expiryDateDraft,
          copies: copiesDraft,
        }),
      ];
    }

    return products.map((p) =>
      buildBarcodeLabelItemFromProduct(p, {
        categories,
        currencySymbol,
        productionDate: productionDateDraft,
        expiryDate: expiryDateDraft,
        copies: bulkCopiesMap[p.id] ?? config.defaultCopies,
      })
    );
  }, [
    products,
    isBulk,
    firstProd,
    categories,
    currencySymbol,
    selectedWeightId,
    barcodeValueDraft,
    priceDraft,
    weightLabelDraft,
    productionDateDraft,
    expiryDateDraft,
    copiesDraft,
    bulkCopiesMap,
    config.defaultCopies,
  ]);

  if (!open || products.length === 0) return null;

  const totalLabelsCount = labelItems.reduce(
    (sum, item) => sum + Math.max(1, Math.min(200, Math.round(item.copies || 1))),
    0
  );

  const handleWeightChange = (weightId: string) => {
    setSelectedWeightId(weightId);
    if (!firstProd) return;
    const item = buildBarcodeLabelItemFromProduct(firstProd, {
      categories,
      currencySymbol,
      selectedWeightId: weightId,
    });
    setPriceDraft(String(item.price));
    setWeightLabelDraft(item.unitOrWeightLabel || '');
  };

  const handleApplyUniformCopies = (count: number) => {
    const clean = Math.max(1, Math.min(200, Math.round(count || 1)));
    setBulkUniformCopies(clean);
    const next: Record<string, number> = {};
    for (const p of products) {
      next[p.id] = clean;
    }
    setBulkCopiesMap(next);
  };

  const handleExport = async (action: 'print' | 'pdf') => {
    if (busyAction || labelItems.length === 0) return;
    setBusyAction(action);
    try {
      const storeName = settings?.storeName || 'محمصة حفصة';
      if (action === 'pdf') {
        const fileName = isBulk
          ? `hafsa-barcodes-batch-${products.length}`
          : `hafsa-barcode-${firstProd?.slug || labelItems[0].barcodeValue}`;
        const res = await downloadBarcodeLabelsPdf(labelItems, config, {
          outputMode,
          storeName,
          fileName,
        });
        showToast(
          `تم تحميل ملف الباركود PDF بنجاح (${res.labelCount} ملصق في ${res.pageCount} صفحة)`,
          'success'
        );
      } else {
        await printBarcodeLabels(labelItems, config, {
          outputMode,
          storeName,
        });
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'حدث خطأ أثناء تجهيز الباركود',
        'error'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white rounded-2xl border border-[#E8E0D5] shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#231710] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
              <Barcode className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">
                {isBulk
                  ? `طباعة وتصدير باركود (${products.length} منتج محدد)`
                  : `طباعة وتصدير باركود: ${firstProd?.name}`}
              </h2>
              <p className="text-[11px] text-[#E8D5B5]">
                المقاس النشط من الإعدادات: {config.widthMm} × {config.heightMm} مم • إجمالي الملصقات:{' '}
                {totalLabelsCount}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-white/10 text-white cursor-pointer transition"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 max-h-[82vh] overflow-y-auto">
          {/* Right Controls Column */}
          <div className="lg:col-span-7 space-y-4">
            <ProductBarcodePrintFormFields
              isBulk={isBulk}
              firstProd={firstProd}
              currencySymbol={currencySymbol}
              barcodeValueDraft={barcodeValueDraft}
              setBarcodeValueDraft={setBarcodeValueDraft}
              fallbackIsGenerated={fallbackMeta.isFallback}
              availableBarcodes={availableBarcodes}
              selectedWeightId={selectedWeightId}
              onWeightChange={handleWeightChange}
              weightLabelDraft={weightLabelDraft}
              setWeightLabelDraft={setWeightLabelDraft}
              priceDraft={priceDraft}
              setPriceDraft={setPriceDraft}
              copiesDraft={copiesDraft}
              setCopiesDraft={setCopiesDraft}
              bulkUniformCopies={bulkUniformCopies}
              onApplyUniformCopies={handleApplyUniformCopies}
              labelItems={labelItems}
              bulkCopiesMap={bulkCopiesMap}
              onChangeBulkCopies={(productId, count) =>
                setBulkCopiesMap((prev) => ({ ...prev, [productId]: count }))
              }
            />

            {/* Optional Dates if enabled in settings */}
            {(config.showProductionDate || config.showExpiryDate) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl border border-[#E8E0D5] bg-white">
                {config.showProductionDate && (
                  <label className="space-y-1 text-xs font-bold text-[#231710]">
                    <span>تاريخ الإنتاج</span>
                    <input
                      type="date"
                      value={productionDateDraft}
                      onChange={(e) => setProductionDateDraft(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D9CCBC] font-mono text-xs"
                    />
                  </label>
                )}
                {config.showExpiryDate && (
                  <label className="space-y-1 text-xs font-bold text-[#231710]">
                    <span>تاريخ الانتهاء</span>
                    <input
                      type="date"
                      value={expiryDateDraft}
                      onChange={(e) => setExpiryDateDraft(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D9CCBC] font-mono text-xs"
                    />
                  </label>
                )}
              </div>
            )}

            {/* Paper / Printer Mode */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setOutputMode('thermal_roll')}
                className={`p-3 rounded-xl border text-right cursor-pointer transition ${
                  outputMode === 'thermal_roll'
                    ? 'bg-[#231710] border-[#231710] text-white'
                    : 'bg-white border-[#E8E0D5] text-[#231710] hover:bg-[#FAF6F0]'
                }`}
              >
                <div className="text-xs font-extrabold">ملصق حراري فردي (رول)</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    outputMode === 'thermal_roll' ? 'text-[#E8D5B5]' : 'text-[#6B5644]'
                  }`}
                >
                  كل صفحة بمقاس {config.widthMm} × {config.heightMm} مم لطابعة الباركود
                </div>
              </button>
              <button
                type="button"
                onClick={() => setOutputMode('a4_grid')}
                className={`p-3 rounded-xl border text-right cursor-pointer transition ${
                  outputMode === 'a4_grid'
                    ? 'bg-[#231710] border-[#231710] text-white'
                    : 'bg-white border-[#E8E0D5] text-[#231710] hover:bg-[#FAF6F0]'
                }`}
              >
                <div className="text-xs font-extrabold">ورق A4 شبكة ملصقات</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    outputMode === 'a4_grid' ? 'text-[#E8D5B5]' : 'text-[#6B5644]'
                  }`}
                >
                  ترتيب تلقائي ({config.a4Columns} أعمدة) جاهز للطباعة أو PDF
                </div>
              </button>
            </div>
          </div>

          {/* Left Preview & Action Column */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#231710]">
                  معاينة شكل الملصق الحالي
                </span>
                {canEditSettings && onOpenBarcodeSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBarcodeSettings();
                    }}
                    className="text-[11px] font-bold text-[#8B6914] hover:text-[#231710] flex items-center gap-1 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>تعديل التصميم من الإعدادات</span>
                  </button>
                )}
              </div>

              <div className="min-h-[200px] rounded-2xl bg-[radial-gradient(#e5dccf_1px,transparent_1px)] [background-size:14px_14px] bg-[#FAF6F0] border border-[#E8E0D5] p-4 flex items-center justify-center overflow-auto">
                <BarcodeLabelPreviewCard
                  item={labelItems[0]}
                  config={config}
                  storeNameFallback={settings?.storeName || 'محمصة حفصة'}
                  previewScale={1.25}
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#F2ECE3]">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleExport('pdf')}
                className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#c5a028] text-[#231710] text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                <FileDown className="w-4 h-4 text-[#231710]" />
                <span>
                  {busyAction === 'pdf'
                    ? 'جاري إنشاء ملف PDF...'
                    : `تحميل كـ PDF (${totalLabelsCount} ملصق)`}
                </span>
              </button>

              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleExport('print')}
                className="w-full min-h-[44px] rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-4 h-4 text-[#D4AF37]" />
                <span>
                  {busyAction === 'print'
                    ? 'جاري تجهيز الطباعة...'
                    : `طباعة فورية (${totalLabelsCount} ملصق)`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
