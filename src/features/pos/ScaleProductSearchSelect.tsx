'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import type { Product } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import { productMatchesBarcodeQuery } from '@/lib/pricing';

interface ScaleProductSearchSelectProps {
  products: Product[];
  selectedProduct: Product;
  currencySymbol: string;
  onSelect: (product: Product) => void;
}

const fmtNum = (val: number) => Number(val.toFixed(2)).toLocaleString('en-US');

export default function ScaleProductSearchSelect({
  products,
  selectedProduct,
  currencySymbol,
  onSelect,
}: ScaleProductSearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.subCategoryName || '').toLowerCase().includes(q) ||
        (p.pluCode ? String(p.pluCode).includes(q) : false) ||
        productMatchesBarcodeQuery(p, query)
    );
  }, [products, query]);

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
    onSelect(prod);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="اختيار أو البحث عن صنف بالوزن"
        className="w-full min-h-[42px] bg-[#FAF6F0] hover:bg-[#F3ECE1] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold text-[#231710] flex items-center justify-between gap-2 cursor-pointer transition"
      >
        <span className="truncate text-right">
          {selectedProduct.name}{' '}
          <span className="text-[#9A6836] font-extrabold tabular-nums">
            ({fmtNum(selectedProduct.pricePerKg || 400)} {currencySymbol}/كجم)
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#6B5B4E] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border-2 border-[#DEC9AF] rounded-2xl shadow-2xl ring-1 ring-black/10 overflow-hidden">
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
                  } else if (e.key === 'Enter' && filtered.length > 0) {
                    e.preventDefault();
                    pickProduct(filtered[0]);
                  }
                }}
                placeholder="ابحث بالاسم أو الباركود أو كود الميزان..."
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

          <div className="max-h-56 overflow-y-auto divide-y divide-[#F3ECE1]">
            {filtered.length === 0 ? (
              <div className="p-4 text-center text-xs font-bold text-[#6B5B4E]">
                لا توجد أصناف مطابقة لـ «{query}»
              </div>
            ) : (
              filtered.map((p) => {
                const isSelected = p.id === selectedProduct.id;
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
                          className={`text-[10px] tabular-nums ${
                            isSelected ? 'text-white/75' : 'text-[#6B5B4E]'
                          }`}
                        >
                          المتاح: {fmtNum(p.stockKg ?? 50)} كجم
                          {p.pluCode ? ` • كود ميزان #${p.pluCode}` : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-extrabold tabular-nums shrink-0 ${
                        isSelected ? 'text-[#D4AF37]' : 'text-[#9A6836]'
                      }`}
                    >
                      {fmtNum(p.pricePerKg || 400)} {currencySymbol}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
