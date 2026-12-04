'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Pencil, Plus, Search, Sparkles, X } from 'lucide-react';
import type { Category, Product, SupplyNewProductSpec } from '@/types/store';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import { matchesArabicQuery } from '@/lib/arabic-search';
import {
  getProductStockUnitLabel,
  isUnitProduct,
  productMatchesBarcodeQuery,
} from '@/lib/pricing';

export interface SupplyProductSearchSelectProps {
  products: Product[];
  categories?: Category[];
  selectedProductId: string;
  draftNewProduct?: SupplyNewProductSpec | null;
  placeholder?: string;
  currency?: string;
  onSelectProduct: (product: Product) => void;
  onRequestQuickAdd?: (initialName: string) => void;
  onEditDraftNewProduct?: () => void;
}

const fmtNum = (val: number) =>
  Number((Number(val) || 0).toFixed(2)).toLocaleString('en-US');

export default function SupplyProductSearchSelect({
  products,
  categories = [],
  selectedProductId,
  draftNewProduct = null,
  placeholder = 'ابحث أو اختر صنفاً...',
  currency = 'ج.م',
  onSelectProduct,
  onRequestQuickAdd,
  onEditDraftNewProduct,
}: SupplyProductSearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, formatCategoryName(c.name || c.id));
    }
    return map;
  }, [categories]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const filtered = useMemo(() => {
    const rawQ = query.trim();
    if (!rawQ) return products;
    return products.filter((p) => {
      const catLabel = categoryNameMap.get(p.categoryId) || p.categoryId || '';
      if (
        matchesArabicQuery(
          rawQ,
          p.name,
          p.subCategoryName,
          catLabel,
          p.origin,
          p.pluCode ? String(p.pluCode) : ''
        )
      ) {
        return true;
      }
      return productMatchesBarcodeQuery(p, rawQ);
    });
  }, [products, query, categoryNameMap]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => searchInputRef.current?.focus(), 20);
    const onDocPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocPointerDown);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDocPointerDown);
    };
  }, [open]);

  const pickProduct = (prod: Product) => {
    onSelectProduct(prod);
    setOpen(false);
    setQuery('');
  };

  const triggerQuickAdd = (initialName: string) => {
    setOpen(false);
    setQuery('');
    onRequestQuickAdd?.(initialName.trim());
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label="اختيار أو البحث عن صنف للتوريد"
          className={`flex-1 min-w-0 min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition border ${
            draftNewProduct
              ? 'bg-emerald-50 hover:bg-emerald-100/80 border-emerald-400 text-emerald-950'
              : 'bg-white hover:bg-[#FAF6F0] border-[#E8E0D5] focus:border-[#231710] text-[#231710]'
          }`}
        >
          <span className="truncate text-right flex items-center gap-1.5 min-w-0">
            {draftNewProduct ? (
              <>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-black shrink-0">
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>جديد</span>
                </span>
                <span className="truncate">{draftNewProduct.name}</span>
                <span className="text-[10px] font-bold text-emerald-800 shrink-0 tabular-nums">
                  (بيع {fmtNum(draftNewProduct.salePrice)} {currency})
                </span>
              </>
            ) : selectedProduct ? (
              <>
                <span className="truncate">{selectedProduct.name}</span>
                <span className="text-[10px] font-bold text-[#9A6836] shrink-0">
                  ({getProductStockUnitLabel(selectedProduct)})
                </span>
              </>
            ) : (
              <span className="text-[#8A735E] font-medium truncate">{placeholder}</span>
            )}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-[#6B5B4E] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>

        {draftNewProduct && onEditDraftNewProduct && (
          <button
            type="button"
            onClick={onEditDraftNewProduct}
            title="تعديل تفاصيل المنتج الجديد"
            className="min-h-[38px] px-2 rounded-lg bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 text-emerald-900 cursor-pointer shrink-0 transition"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 min-w-[260px] bg-white border-2 border-[#DEC9AF] rounded-2xl shadow-2xl ring-1 ring-black/10 overflow-hidden">
          {/* Search Input Header */}
          <div className="p-2 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#6B5B4E] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpen(false);
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filtered.length > 0) {
                      pickProduct(filtered[0]);
                    } else if (onRequestQuickAdd) {
                      triggerQuickAdd(query);
                    }
                  }
                }}
                placeholder="ابحث بالاسم، الباركود، PLU، أو القسم..."
                className="w-full min-h-[36px] bg-white border border-[#DEC9AF] focus:border-[#231710] rounded-xl pr-8 pl-7 py-1.5 text-xs font-bold text-[#231710] outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="مسح البحث"
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-[#6B5B4E] hover:text-[#231710] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <span className="text-[10px] font-bold text-[#6B5B4E] px-1.5 tabular-nums shrink-0">
              {filtered.length}/{products.length}
            </span>
          </div>

          {/* Filtered Results List */}
          <div className="max-h-60 overflow-y-auto divide-y divide-[#F3ECE1]">
            {filtered.length === 0 ? (
              <div className="p-4 text-center space-y-2.5">
                <div className="text-xs font-bold text-[#6B5B4E]">
                  لا توجد أصناف مطابقة لـ «{query}»
                </div>
                {onRequestQuickAdd && (
                  <button
                    type="button"
                    onClick={() => triggerQuickAdd(query)}
                    className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#231710] font-cairo font-black text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      إضافة «{query.trim() || 'صنف جديد'}» كمنتج جديد داخل الفاتورة
                    </span>
                  </button>
                )}
              </div>
            ) : (
              filtered.map((p) => {
                const isSelected = !draftNewProduct && p.id === selectedProductId;
                const unit = isUnitProduct(p);
                const unitLbl = getProductStockUnitLabel(p);
                const lastCost =
                  p.lastPurchaseCostPerKg ??
                  (unit ? p.unitCost ?? p.costPerKg : p.costPerKg) ??
                  0;
                const catName = categoryNameMap.get(p.categoryId);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pickProduct(p)}
                    className={`w-full px-3 py-2 text-right flex items-center justify-between gap-2 transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#231710] text-white'
                        : 'hover:bg-[#FAF6F0] text-[#231710]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={getSafeImageUrl(p.image)}
                        alt=""
                        className="w-7 h-7 rounded-lg object-cover shrink-0 border border-black/10"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{p.name}</div>
                        <div
                          className={`text-[10px] truncate tabular-nums ${
                            isSelected ? 'text-white/75' : 'text-[#6B5B4E]'
                          }`}
                        >
                          المتاح: {fmtNum(p.stockKg ?? 0)} {unitLbl}
                          {catName ? ` • ${catName}` : ''}
                          {p.pluCode ? ` • PLU #${p.pluCode}` : ''}
                          {p.barcode ? ` • ${p.barcode}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-left shrink-0 tabular-nums">
                      <div
                        className={`text-[11px] font-extrabold ${
                          isSelected ? 'text-[#D4AF37]' : 'text-[#9A6836]'
                        }`}
                      >
                        {lastCost > 0 ? `${fmtNum(lastCost)} ${currency}` : '—'}
                      </div>
                      <div
                        className={`text-[9px] font-bold ${
                          isSelected ? 'text-white/65' : 'text-[#8A735E]'
                        }`}
                      >
                        تكلفة/{unitLbl}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Sticky Quick-Add Footer */}
          {onRequestQuickAdd && filtered.length > 0 && (
            <div className="p-2 bg-[#FAF6F0] border-t border-[#E8E0D5]">
              <button
                type="button"
                onClick={() => triggerQuickAdd(query)}
                className="w-full min-h-[36px] px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#231710] font-cairo font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {query.trim()
                    ? `إضافة «${query.trim()}» كمنتج جديد سريع`
                    : 'إضافة منتج جديد سريع داخل الفاتورة'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
