'use client';

import React, { useMemo, useState } from 'react';
import { Check, Percent, RotateCcw, Save, Search, Star, Tag } from 'lucide-react';
import type { Category, Product, WeightVariant } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import {
  getProductCostForWeight,
  getResolvedProductWeights,
  isUnitProduct,
  productMatchesBarcodeQuery,
} from '@/lib/pricing';

interface OffersProductDiscountsPanelProps {
  products: Product[];
  categories: Category[];
  currency: string;
  canMutate: boolean;
  saving: boolean;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
}

const BADGE_PRESETS = ['عرض خاص', 'تخفيض اليوم', 'الأكثر مبيعاً', 'توفير العيلة', 'محمص اليوم', 'نخب أول'];

export default function OffersProductDiscountsPanel({
  products,
  categories,
  currency,
  canMutate,
  saving,
  updateStorePayload,
}: OffersProductDiscountsPanelProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [viewFilter, setViewFilter] = useState<'all' | 'discounted' | 'featured'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draftProduct, setDraftProduct] = useState<Product | null>(null);
  const [quickMarkupPct, setQuickMarkupPct] = useState<number>(15);

  const hasProductDiscount = (p: Product) =>
    (p.weights || []).some((w) => Boolean(w.originalPrice && w.originalPrice > w.price));

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (viewFilter === 'discounted' && !hasProductDiscount(p)) return false;
      if (viewFilter === 'featured' && !p.featured) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.badge || '').toLowerCase().includes(q) ||
        productMatchesBarcodeQuery(p, search)
      );
    });
  }, [products, search, catFilter, viewFilter]);

  const openProductEditor = (prod: Product) => {
    if (expandedId === prod.id) {
      setExpandedId(null);
      setDraftProduct(null);
      return;
    }
    setExpandedId(prod.id);
    setDraftProduct({
      ...prod,
      weights: getResolvedProductWeights(prod).map((w) => ({ ...w })),
    });
  };

  const handleQuickToggleFeatured = async (prod: Product) => {
    if (!canMutate) return;
    const nextProducts = products.map((p) => (p.id === prod.id ? { ...p, featured: !p.featured } : p));
    await updateStorePayload(
      { products: nextProducts },
      !prod.featured ? `تم تمييز «${prod.name}» بالصفحة الرئيسية` : `تم إلغاء تمييز «${prod.name}»`
    );
  };

  const handleApplyBeforePricePercent = () => {
    if (!draftProduct) return;
    const pct = Math.min(80, Math.max(5, Number(quickMarkupPct) || 15));
    const nextWeights = draftProduct.weights.map((w) => ({
      ...w,
      originalPrice: Math.ceil((w.price / (1 - pct / 100)) / 5) * 5,
    }));
    setDraftProduct({
      ...draftProduct,
      badge: draftProduct.badge || `خصم ${pct}%`,
      weights: nextWeights,
    });
  };

  const handleClearDiscounts = () => {
    if (!draftProduct) return;
    setDraftProduct({
      ...draftProduct,
      weights: draftProduct.weights.map((w) => ({ ...w, originalPrice: undefined })),
    });
  };

  const handleSaveDraft = async () => {
    if (!draftProduct || !canMutate) return;
    const nextProducts = products.map((p) => (p.id === draftProduct.id ? draftProduct : p));
    const ok = await updateStorePayload(
      { products: nextProducts },
      `تم حفظ إعدادات التخفيض والشارة لـ «${draftProduct.name}»`
    );
    if (ok) {
      setExpandedId(null);
      setDraftProduct(null);
    }
  };

  const discountedCount = useMemo(() => products.filter(hasProductDiscount).length, [products]);
  const featuredCount = useMemo(() => products.filter((p) => p.featured).length, [products]);

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="font-cairo text-sm font-extrabold text-[#231710]">
            تخفيضات المنتجات الفردية، الشارات، والتمييز بالصفحة الرئيسية
          </h3>
          <p className="text-[11px] text-[#6B5644] mt-0.5">
            أي منتج له «سعر قبل الخصم» يظهر تلقائياً في قسم «العروض والخصومات» بصفحة الهبوط للمتجر.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
            مخفضة: {discountedCount}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200 tabular-nums">
            مميزة بالرئيسية: {featuredCount}
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div className="md:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم المنتج أو الباركود أو الشارة..."
            className="w-full min-h-[38px] bg-slate-50 border border-slate-300 rounded-xl pr-9 pl-3 py-1.5 text-xs font-medium"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="md:col-span-3 min-h-[38px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold"
        >
          <option value="all">كل الأقسام ({products.length})</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <div className="md:col-span-4 flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
          {([
            { id: 'all', label: 'الكل' },
            { id: 'discounted', label: 'عليها خصم' },
            { id: 'featured', label: 'مميزة' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewFilter(tab.id)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                viewFilter === tab.id ? 'bg-[#231710] text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Products List */}
      <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden max-h-[600px] overflow-y-auto">
        {filteredProducts.map((prod) => {
          const isDiscounted = hasProductDiscount(prod);
          const isOpen = expandedId === prod.id && draftProduct?.id === prod.id;
          return (
            <div key={prod.id} className="bg-white">
              <div className="p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs hover:bg-slate-50/70 transition">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={getSafeImageUrl(prod.image)}
                    alt={prod.name}
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-[#231710] truncate">{prod.name}</span>
                      {prod.badge && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                          {prod.badge}
                        </span>
                      )}
                      {isDiscounted && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          خصم نشط
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      السعر الحالي: {prod.pricePerKg || prod.weights?.[0]?.price || 0} {currency}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {canMutate && (
                    <button
                      type="button"
                      onClick={() => void handleQuickToggleFeatured(prod)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer transition ${
                        prod.featured
                          ? 'bg-amber-50 text-amber-900 border-amber-300'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${prod.featured ? 'fill-amber-500 text-amber-500' : ''}`} />
                      <span>{prod.featured ? 'مميز بالرئيسية' : 'تمييز'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openProductEditor(prod)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer transition ${
                      isOpen
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                    }`}
                  >
                    <Percent className="w-3.5 h-3.5" />
                    <span>{isOpen ? 'إغلاق' : 'تعديل الخصم والشارة'}</span>
                  </button>
                </div>
              </div>

              {isOpen && draftProduct && (
                <div className="p-4 bg-[#FAF6F0] border-t border-[#E8E0D5] space-y-3.5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-[#231710] flex items-center gap-1">
                        <Tag className="w-3.5 h-3.5 text-[#9A6836]" />
                        <span>الشارة التسويقية على كارت المنتج:</span>
                      </label>
                      <input
                        type="text"
                        value={draftProduct.badge || ''}
                        onChange={(e) => setDraftProduct({ ...draftProduct, badge: e.target.value })}
                        placeholder="اتركه فارغاً بدون شارة..."
                        className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold"
                      />
                      <div className="flex flex-wrap gap-1">
                        {BADGE_PRESETS.map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setDraftProduct({ ...draftProduct, badge: b })}
                            className="px-2 py-0.5 rounded-md bg-white hover:bg-amber-50 border border-[#E8E0D5] text-[10px] font-bold text-[#231710] cursor-pointer"
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-[#E8E0D5] p-3 space-y-2">
                      <div className="text-[11px] font-extrabold text-[#231710]">
                        ضبط سريع لأسعار «قبل الخصم» لكل الأوزان
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={5}
                          max={80}
                          value={quickMarkupPct}
                          onChange={(e) => setQuickMarkupPct(Number(e.target.value) || 15)}
                          className="w-20 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-center"
                        />
                        <span className="text-xs font-bold">%</span>
                        <button
                          type="button"
                          onClick={handleApplyBeforePricePercent}
                          className="px-3 py-1.5 rounded-lg bg-[#231710] hover:bg-[#3A271C] text-white text-[11px] font-bold cursor-pointer"
                        >
                          تطبيق نسبة خصم
                        </button>
                        <button
                          type="button"
                          onClick={handleClearDiscounts}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>مسح الخصم</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Per-Weight Price vs Before-Discount Table */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 tabular-nums">
                    {draftProduct.weights.map((w: WeightVariant, idx: number) => {
                      const grams = isUnitProduct(draftProduct)
                        ? (w.unitsCount || 1) * 1000
                        : w.weightGrams || w.grams || 250;
                      const estCost = getProductCostForWeight(draftProduct, grams);
                      const margin = w.price > 0 ? Math.round(((w.price - estCost) / w.price) * 100) : 0;
                      const isSafe = margin >= 18 || estCost <= 0;
                      return (
                        <div key={w.id} className="bg-white rounded-xl border border-[#E8E0D5] p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-extrabold text-[#231710]">{w.label}</span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                isSafe ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              هامش {margin}%
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <div>
                              <label className="text-[10px] text-slate-500 font-bold block">سعر البيع</label>
                              <div className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-extrabold text-emerald-800">
                                {w.price} {currency}
                              </div>
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-600 font-bold block">قبل الخصم</label>
                              <input
                                type="number"
                                min={0}
                                value={w.originalPrice || ''}
                                onChange={(e) => {
                                  const nextW = [...draftProduct.weights];
                                  nextW[idx] = {
                                    ...w,
                                    originalPrice: e.target.value ? Number(e.target.value) : undefined,
                                  };
                                  setDraftProduct({ ...draftProduct, weights: nextW });
                                }}
                                placeholder="بدون"
                                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {canMutate && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedId(null);
                          setDraftProduct(null);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveDraft()}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {saving ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                        <span>حفظ تعديلات المنتج</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
