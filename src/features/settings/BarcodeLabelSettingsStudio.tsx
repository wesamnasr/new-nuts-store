'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  Palette,
  Printer,
  RotateCcw,
  Ruler,
} from 'lucide-react';
import type {
  BarcodeLabelBorderStyle,
  BarcodeLabelConfig,
  BarcodeLabelOutputMode,
  Category,
  Product,
  StoreSettings,
} from '@/core/domain/types';
import {
  BARCODE_LABEL_SIZE_PRESETS,
  BARCODE_LABEL_THEMES,
  buildBarcodeLabelItemFromProduct,
  computeDefaultDates,
  DEFAULT_BARCODE_LABEL_CONFIG,
  getResolvedBarcodeLabelConfig,
} from '@/lib/barcode-label-config';
import { downloadBarcodeLabelsPdf, printBarcodeLabels } from '@/lib/barcode-label-pdf';
import BarcodeLabelPreviewCard from '@/features/catalog/BarcodeLabelPreviewCard';
import BarcodeLabelContentControls from './BarcodeLabelContentControls';

interface BarcodeLabelSettingsStudioProps {
  settings: StoreSettings;
  products: Product[];
  categories: Category[];
  saving: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onSaveBarcodeLabelConfig: (config: Required<BarcodeLabelConfig>) => Promise<void>;
}

const FALLBACK_SAMPLE_PRODUCT: Product = {
  id: 'sample-coffee-1',
  name: 'بن تركي محوج مخصوص - محمصة حفصة',
  subtitle: 'بن محمص طازج يومياً',
  slug: 'sample-coffee',
  categoryId: 'cat-coffee-espresso',
  description: '',
  image: '',
  origin: 'البرازيل',
  nutritionalHighlight: 'غني بمضادات الأكسدة الطبيعية',
  caloriesPer100g: 2,
  proteinPer100g: '0.1 جم',
  pricePerKg: 720,
  barcode: '200001',
  pluCode: 1,
  weights: [{ id: 'w-250', label: '250 جم', grams: 250, weightGrams: 250, price: 180 }],
  roastOptions: ['وسط'],
  inStock: true,
  featured: false,
  rating: 5,
  reviewsCount: 0,
  stockKg: 25,
};

export default function BarcodeLabelSettingsStudio({
  settings,
  products,
  categories,
  saving,
  onNotify,
  onSaveBarcodeLabelConfig,
}: BarcodeLabelSettingsStudioProps) {
  const [draft, setDraft] = useState<Required<BarcodeLabelConfig>>(() =>
    getResolvedBarcodeLabelConfig(settings)
  );
  const [sampleProductId, setSampleProductId] = useState<string>(() => products[0]?.id || '');
  const [previewScale, setPreviewScale] = useState<number>(1.25);
  const [busyAction, setBusyAction] = useState<'print' | 'pdf' | null>(null);

  useEffect(() => {
    setDraft(getResolvedBarcodeLabelConfig(settings));
  }, [settings]);

  useEffect(() => {
    if (!sampleProductId && products.length > 0) {
      setSampleProductId(products[0].id);
    }
  }, [products, sampleProductId]);

  const sampleProduct = useMemo(
    () => products.find((p) => p.id === sampleProductId) || products[0] || FALLBACK_SAMPLE_PRODUCT,
    [products, sampleProductId]
  );

  const previewItem = useMemo(() => {
    const dates = computeDefaultDates(draft.defaultShelfLifeDays);
    return buildBarcodeLabelItemFromProduct(sampleProduct, {
      categories,
      currencySymbol: settings.currencySymbol || 'ج.م',
      productionDate: dates.productionDate,
      expiryDate: dates.expiryDate,
      copies: 1,
    });
  }, [sampleProduct, categories, settings.currencySymbol, draft.defaultShelfLifeDays]);

  const updateDraft = (patch: Partial<Required<BarcodeLabelConfig>>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectSizePreset = (presetId: BarcodeLabelConfig['sizePreset']) => {
    const found = BARCODE_LABEL_SIZE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    if (found.id === 'custom') {
      updateDraft({ sizePreset: 'custom' });
    } else {
      updateDraft({
        sizePreset: found.id,
        widthMm: found.widthMm,
        heightMm: found.heightMm,
      });
    }
  };

  const handleTestAction = async (mode: 'print' | 'pdf') => {
    if (busyAction) return;
    setBusyAction(mode);
    try {
      const storeName = settings.storeName || 'محمصة حفصة';
      if (mode === 'pdf') {
        await downloadBarcodeLabelsPdf([previewItem], draft, {
          outputMode: draft.defaultOutputMode,
          storeName,
          fileName: `hafsa-barcode-test-${previewItem.barcodeValue}`,
        });
        onNotify('تم تحميل ملف الباركود التجريبي (PDF) بنجاح', 'success');
      } else {
        await printBarcodeLabels([previewItem], draft, {
          outputMode: draft.defaultOutputMode,
          storeName,
        });
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'تعذر تنفيذ المعاينة والطباعة',
        'error'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div dir="rtl" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Right Column: Configuration Controls */}
      <div className="lg:col-span-7 space-y-4">
        {/* Card 1: Dimensions & Output Mode */}
        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 space-y-4">
          <div className="flex items-center gap-2 text-[#231710] border-b border-[#F2ECE3] pb-3">
            <Ruler className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="text-sm font-extrabold">مقاس ملصق الباركود ووضع الطباعة الافتراضي</h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {BARCODE_LABEL_SIZE_PRESETS.map((preset) => {
              const active = draft.sizePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectSizePreset(preset.id)}
                  className={`p-2.5 rounded-xl border text-right transition cursor-pointer ${
                    active
                      ? 'bg-[#231710] border-[#231710] text-white shadow-xs'
                      : 'bg-[#FAF6F0] border-[#E8E0D5] text-[#231710] hover:border-[#D4AF37]'
                  }`}
                >
                  <div className="text-xs font-extrabold">{preset.label}</div>
                  <div
                    className={`text-[10px] mt-0.5 leading-snug ${
                      active ? 'text-[#E8D5B5]' : 'text-[#6B5644]'
                    }`}
                  >
                    {preset.description}
                  </div>
                </button>
              );
            })}
          </div>

          {draft.sizePreset === 'custom' && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5]">
              <label className="space-y-1 text-xs font-bold text-[#231710]">
                <span>العرض (مم)</span>
                <input
                  type="number"
                  min={25}
                  max={100}
                  step={1}
                  value={draft.widthMm}
                  onChange={(e) => updateDraft({ widthMm: Number(e.target.value) || 50 })}
                  className="w-full min-h-[38px] px-3 rounded-lg border border-[#D9CCBC] bg-white font-mono text-xs"
                />
              </label>
              <label className="space-y-1 text-xs font-bold text-[#231710]">
                <span>الارتفاع (مم)</span>
                <input
                  type="number"
                  min={15}
                  max={80}
                  step={1}
                  value={draft.heightMm}
                  onChange={(e) => updateDraft({ heightMm: Number(e.target.value) || 30 })}
                  className="w-full min-h-[38px] px-3 rounded-lg border border-[#D9CCBC] bg-white font-mono text-xs"
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <label className="space-y-1 text-xs font-bold text-[#231710]">
              <span>وضع الإخراج الافتراضي</span>
              <select
                value={draft.defaultOutputMode}
                onChange={(e) =>
                  updateDraft({ defaultOutputMode: e.target.value as BarcodeLabelOutputMode })
                }
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D9CCBC] bg-white text-xs font-bold"
              >
                <option value="thermal_roll">رول باركود حراري (ملصق/صفحة)</option>
                <option value="a4_grid">ورق A4 (شبكة ملصقات متعددة)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-bold text-[#231710]">
              <span>أعمدة شبكة A4</span>
              <select
                value={draft.a4Columns}
                onChange={(e) => updateDraft({ a4Columns: Number(e.target.value) || 3 })}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D9CCBC] bg-white text-xs font-bold"
              >
                <option value={2}>عمودان (كبير)</option>
                <option value={3}>3 أعمدة (قياسي)</option>
                <option value={4}>4 أعمدة (مكثف)</option>
                <option value={5}>5 أعمدة (صغير جداً)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-bold text-[#231710]">
              <span>العدد الافتراضي للنسخ</span>
              <input
                type="number"
                min={1}
                max={200}
                value={draft.defaultCopies}
                onChange={(e) =>
                  updateDraft({ defaultCopies: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full min-h-[38px] px-3 rounded-lg border border-[#D9CCBC] bg-white font-mono text-xs font-bold"
              />
            </label>
          </div>
        </section>

        {/* Card 2: Theme & Typography */}
        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 space-y-4">
          <div className="flex items-center gap-2 text-[#231710] border-b border-[#F2ECE3] pb-3">
            <Palette className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="text-sm font-extrabold">هوية وتصميم ملصق محمصة حفصة</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {BARCODE_LABEL_THEMES.map((theme) => {
              const active = draft.theme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => updateDraft({ theme: theme.id })}
                  className={`p-3 rounded-xl border text-right transition cursor-pointer ${
                    active
                      ? 'bg-[#231710] border-[#231710] text-white shadow-xs'
                      : 'bg-white border-[#E8E0D5] text-[#231710] hover:bg-[#FAF6F0]'
                  }`}
                >
                  <div className="text-xs font-extrabold">{theme.label}</div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      active ? 'text-[#E8D5B5]' : 'text-[#6B5644]'
                    }`}
                  >
                    {theme.description}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#231710]">
                <span>ارتفاع خطوط الباركود</span>
                <span className="font-mono">{draft.barcodeHeightMm} مم</span>
              </div>
              <input
                type="range"
                min={5}
                max={20}
                step={0.5}
                value={draft.barcodeHeightMm}
                onChange={(e) => updateDraft({ barcodeHeightMm: Number(e.target.value) })}
                className="w-full accent-[#231710] cursor-pointer"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#231710]">
                <span>مقياس حجم الخطوط</span>
                <span className="font-mono">{Math.round(draft.fontScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.3}
                step={0.05}
                value={draft.fontScale}
                onChange={(e) => updateDraft({ fontScale: Number(e.target.value) })}
                className="w-full accent-[#231710] cursor-pointer"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#F2ECE3]">
            <label className="flex items-center gap-2 text-xs font-bold text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.showBorder}
                onChange={(e) => updateDraft({ showBorder: e.target.checked })}
                className="w-4 h-4 accent-[#231710]"
              />
              <span>إظهار إطار حول الملصق</span>
            </label>
            {draft.showBorder && (
              <div className="flex items-center gap-2 text-xs font-bold text-[#231710]">
                <span>نمط الإطار:</span>
                <select
                  value={draft.borderStyle}
                  onChange={(e) =>
                    updateDraft({ borderStyle: e.target.value as BarcodeLabelBorderStyle })
                  }
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#D9CCBC] bg-white text-xs font-bold"
                >
                  <option value="solid">خط متصل</option>
                  <option value="dashed">خط متقطع</option>
                  <option value="double">إطار مزدوج</option>
                </select>
              </div>
            )}
          </div>
        </section>

        {/* Card 3: Visible Data & Texts */}
        <BarcodeLabelContentControls draft={draft} onUpdateDraft={updateDraft} />
      </div>

      {/* Left Column: Live Sticky Preview & Actions */}
      <div className="lg:col-span-5 lg:sticky lg:top-4 space-y-4">
        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2 border-b border-[#F2ECE3] pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#231710]">معاينة حية للملصق</h3>
              <p className="text-[11px] text-[#6B5644]">
                المقاس الفعلي: {draft.widthMm} × {draft.heightMm} مم
              </p>
            </div>
            <div className="flex items-center gap-1 bg-[#FAF6F0] p-1 rounded-lg border border-[#E8E0D5]">
              {[1, 1.25, 1.5].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setPreviewScale(z)}
                  className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                    previewScale === z
                      ? 'bg-[#231710] text-white'
                      : 'text-[#6B5644] hover:text-[#231710]'
                  }`}
                >
                  {z}×
                </button>
              ))}
            </div>
          </div>

          {products.length > 0 && (
            <label className="block space-y-1 text-xs font-bold text-[#231710]">
              <span>جرّب المعاينة على منتج فعلي:</span>
              <select
                value={sampleProduct.id}
                onChange={(e) => setSampleProductId(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#D9CCBC] bg-[#FAF6F0] text-xs font-bold"
              >
                {products.slice(0, 95).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="min-h-[210px] rounded-2xl bg-[radial-gradient(#e5dccf_1px,transparent_1px)] [background-size:14px_14px] bg-[#FAF6F0] border border-[#E8E0D5] p-5 flex items-center justify-center overflow-auto">
            <BarcodeLabelPreviewCard
              item={previewItem}
              config={draft}
              storeNameFallback={settings.storeName || 'محمصة حفصة'}
              previewScale={previewScale}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void handleTestAction('print')}
              className="min-h-[40px] rounded-xl border border-[#231710] bg-white hover:bg-[#FAF6F0] text-[#231710] text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              <span>{busyAction === 'print' ? 'جاري التجهيز...' : 'طباعة تجريبية'}</span>
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void handleTestAction('pdf')}
              className="min-h-[40px] rounded-xl border border-[#D9CCBC] bg-[#FAF6F0] hover:bg-[#F1E8DA] text-[#231710] text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-4 h-4" />
              <span>{busyAction === 'pdf' ? 'جاري الإنشاء...' : 'تحميل PDF تجريبي'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F2ECE3]">
            <button
              type="button"
              onClick={() => setDraft({ ...DEFAULT_BARCODE_LABEL_CONFIG })}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>الافتراضي</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void onSaveBarcodeLabelConfig(draft)}
              className="flex-1 min-h-[42px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a028] text-[#231710] text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 text-[#231710]" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ تصميم الباركود'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
