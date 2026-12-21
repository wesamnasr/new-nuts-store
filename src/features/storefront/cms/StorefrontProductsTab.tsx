'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  Link2,
  RotateCcw,
  Save,
  Search,
  X,
} from 'lucide-react';
import type { Category, Product } from '@/types/store';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import { productMatchesBarcodeQuery } from '@/lib/pricing';

interface StorefrontProductsTabProps {
  products: Product[];
  categories: Category[];
  showOutOfStock: boolean;
  setShowOutOfStock: (v: boolean) => void;
  defaultSort: 'featured' | 'price_asc' | 'price_desc' | 'newest';
  setDefaultSort: (v: 'featured' | 'price_asc' | 'price_desc' | 'newest') => void;
  modifiedProductIds?: Set<string>;
  modifiedCategoryIds?: Set<string>;
  isDirty?: boolean;
  dirtyCount?: number;
  saving?: boolean;
  onSaveAll: () => void;
  onResetDraft?: () => void;
  onToggleProductOnline: (prodId: string) => void;
  onBulkToggleProductsOnline: (productIds: string[], showOnline: boolean) => void;
  onUpdateProductSlug: (prodId: string, slug: string) => void;
  onToggleCategoryOnline: (cat: Category) => void;
}

export default function StorefrontProductsTab({
  products,
  categories,
  showOutOfStock,
  setShowOutOfStock,
  defaultSort,
  setDefaultSort,
  modifiedProductIds,
  modifiedCategoryIds,
  isDirty = false,
  dirtyCount = 0,
  saving = false,
  onSaveAll,
  onResetDraft,
  onToggleProductOnline,
  onBulkToggleProductsOnline,
  onUpdateProductSlug,
  onToggleCategoryOnline,
}: StorefrontProductsTabProps) {
  const [prodSearch, setProdSearch] = useState('');
  const [prodCatFilter, setProdCatFilter] = useState('all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'online' | 'hidden'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingSlugId, setEditingSlugId] = useState<string | null>(null);
  const [slugDraft, setSlugDraft] = useState('');

  const visibleCatsCount = useMemo(
    () => categories.filter((c) => c.showOnline !== false).length,
    [categories]
  );

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodCatFilter !== 'all' && p.categoryId !== prodCatFilter) return false;
      if (visibilityFilter === 'online' && p.showOnline === false) return false;
      if (visibilityFilter === 'hidden' && p.showOnline !== false) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.subtitle || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q) ||
        productMatchesBarcodeQuery(p, prodSearch)
      );
    });
  }, [products, prodSearch, prodCatFilter, visibilityFilter]);

  const allFilteredSelected =
    filteredProducts.length > 0 && filteredProducts.every((p) => selectedIds.includes(p.id));

  const handleToggleSelectAll = (checked: boolean) => {
    const ids = filteredProducts.map((p) => p.id);
    if (checked) {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    } else {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    }
  };

  const handleBulkOnline = (showOnline: boolean) => {
    if (selectedIds.length === 0) return;
    onBulkToggleProductsOnline(selectedIds, showOnline);
    setSelectedIds([]);
  };

  return (
    <div className="space-y-4">
      {/* Draft Action Banner */}
      {isDirty && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
          <div className="text-xs font-extrabold text-amber-950 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <span>
              لديك {dirtyCount} تعديل غير محفوظ — معروض الآن في المعاينة الحية قبل النشر
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onResetDraft && (
              <button
                type="button"
                disabled={saving}
                onClick={onResetDraft}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>تراجع عن التعديلات</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={onSaveAll}
              className="min-h-[36px] px-4 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'جاري النشر...' : 'حفظ ونشر التعديلات على اللايف'}</span>
            </button>
          </div>
        </div>
      )}

      {/* 1. Storefront Display Rules */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <h3 className="font-cairo font-bold text-sm text-slate-900">
          قواعد عرض المنتجات على المتجر الإلكتروني
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-900">إظهار الأصناف النافدة في المتجر</div>
              <div className="text-[11px] text-slate-500">
                إبقاؤها ظاهرة مع شارة «نفد المخزون» بدلاً من إخفائها
              </div>
            </div>
            <input
              type="checkbox"
              checked={showOutOfStock}
              onChange={(e) => setShowOutOfStock(e.target.checked)}
              className="w-4 h-4 accent-blue-700 shrink-0"
            />
          </label>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <label className="block text-xs font-bold text-slate-900 mb-1">
              الترتيب الافتراضي للمنتجات بالمتجر
            </label>
            <select
              value={defaultSort}
              onChange={(e) =>
                setDefaultSort(
                  e.target.value as 'featured' | 'price_asc' | 'price_desc' | 'newest'
                )
              }
              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"
            >
              <option value="featured">الأكثر مبيعاً والمميزة أولاً</option>
              <option value="price_asc">السعر: من الأقل للأعلى</option>
              <option value="price_desc">السعر: من الأعلى للأقل</option>
              <option value="newest">الأحدث إضافة</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            كل تعديلات القواعد والأقسام والمنتجات تختبر أولاً في المعاينة الحية ثم تُنشر بزر الحفظ.
          </span>
          <button
            type="button"
            disabled={!isDirty || saving}
            onClick={onSaveAll}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'جاري النشر...' : 'حفظ ونشر على اللايف'}</span>
          </button>
        </div>
      </div>

      {/* 2. Categories Online Visibility */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-700" />
            <h3 className="font-cairo font-bold text-sm text-slate-900">
              ظهور الأقسام على المتجر الإلكتروني ({visibleCatsCount} من {categories.length} ظاهر)
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            اضغط لاختبار إظهار أو إخفاء القسم في المعاينة الحية قبل النشر
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => {
            const visible = cat.showOnline !== false;
            const isModified = modifiedCategoryIds?.has(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                disabled={saving}
                onClick={() => onToggleCategoryOnline(cat)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition disabled:opacity-50 ${
                  visible
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200 line-through'
                } ${isModified ? 'ring-2 ring-amber-400' : ''}`}
              >
                {visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{formatCategoryName(cat.name)}</span>
                {isModified && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="تعديل مسودة" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Products Online Visibility, Bulk Actions & URL Slugs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={prodSearch}
              onChange={(e) => setProdSearch(e.target.value)}
              placeholder="ابحث عن منتج أو رابط مختصر لإظهاره أو إخفائه بالمتجر..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl pr-9 pl-3 py-2 text-xs font-medium outline-none focus:border-blue-600"
            />
          </div>
          <select
            value={prodCatFilter}
            onChange={(e) => setProdCatFilter(e.target.value)}
            className="min-h-[38px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold"
          >
            <option value="all">كل الأقسام ({products.length})</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {formatCategoryName(c.name)}
              </option>
            ))}
          </select>
          <select
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value as 'all' | 'online' | 'hidden')}
            className="min-h-[38px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold"
          >
            <option value="all">الحالة: الكل</option>
            <option value="online">ظاهر أونلاين</option>
            <option value="hidden">مخفي أونلاين</option>
          </select>
        </div>

        {/* Bulk Selection Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
          <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={(e) => handleToggleSelectAll(e.target.checked)}
              className="w-4 h-4 accent-blue-700 cursor-pointer"
            />
            <span>
              تحديد الكل ({filteredProducts.length})
              {selectedIds.length > 0 ? ` — المحدد: ${selectedIds.length}` : ''}
            </span>
          </label>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleBulkOnline(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                إظهار المحدد في المعاينة
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleBulkOnline(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                إخفاء المحدد في المعاينة
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-600 text-[11px] font-bold cursor-pointer"
              >
                إلغاء التحديد
              </button>
            </div>
          )}
        </div>

        <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
          {filteredProducts.map((p) => {
            const visible = p.showOnline !== false;
            const isSelected = selectedIds.includes(p.id);
            const isEditingSlug = editingSlugId === p.id;
            const isModified = modifiedProductIds?.has(p.id);
            return (
              <div
                key={p.id}
                className={`py-2.5 px-2 flex flex-wrap items-center justify-between gap-2 text-xs rounded-lg ${
                  isModified
                    ? 'bg-amber-50/70'
                    : isSelected
                      ? 'bg-blue-50/50'
                      : ''
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={(e) =>
                      setSelectedIds((prev) =>
                        e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)
                      )
                    }
                    className="w-4 h-4 accent-blue-700 cursor-pointer shrink-0"
                  />
                  <img
                    src={getSafeImageUrl(p.image)}
                    alt={p.name}
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                      <span className="truncate">{p.name}</span>
                      {isModified && (
                        <span className="text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded-md shrink-0">
                          تعديل مسودة
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums flex flex-wrap items-center gap-2">
                      <span>
                        السعر: {p.pricePerKg || p.weights?.[0]?.price || 0} ج.م • المخزون:{' '}
                        {p.stockKg ?? 0}
                      </span>
                      {isEditingSlug ? (
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            dir="ltr"
                            value={slugDraft}
                            onChange={(e) => setSlugDraft(e.target.value)}
                            className="bg-white border border-blue-400 rounded-md px-2 py-0.5 text-[11px] font-mono text-slate-900 w-40 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (slugDraft.trim()) onUpdateProductSlug(p.id, slugDraft.trim());
                              setEditingSlugId(null);
                            }}
                            className="p-1 rounded bg-emerald-600 text-white cursor-pointer"
                            title="تطبيق الرابط في المسودة"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSlugId(null)}
                            className="p-1 rounded bg-slate-200 text-slate-700 cursor-pointer"
                            title="إلغاء"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSlugId(p.id);
                            setSlugDraft(p.slug);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 hover:text-blue-700 cursor-pointer"
                          title="تعديل الرابط المختصر للمنتج على الموقع"
                        >
                          <Link2 className="w-3 h-3" />
                          <span dir="ltr">/{p.slug}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onToggleProductOnline(p.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer transition disabled:opacity-50 ${
                      visible
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>{visible ? 'ظاهر أونلاين' : 'مخفي أونلاين'}</span>
                  </button>

                  <Link
                    href={`/product/${encodeURIComponent(p.slug || p.id)}`}
                    target="_blank"
                    className="p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200"
                    title="فتح صفحة المنتج"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
