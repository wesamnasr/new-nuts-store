'use client';

import React, { useMemo, useState } from 'react';
import { PackagePlus, Plus, Search, Trash2 } from 'lucide-react';
import type { FlashPromotionItem, Product } from '@/types/store';
import {
  getProductCostForWeight,
  getProductPriceForWeight,
  getResolvedProductWeights,
  isUnitProduct,
} from '@/lib/pricing';

interface OffersBundleItemsPickerProps {
  products: Product[];
  items: FlashPromotionItem[];
  currency: string;
  canMutate: boolean;
  onAddItem: (item: FlashPromotionItem, productImage?: string) => void;
  onRemoveItem: (index: number) => void;
}

export default function OffersBundleItemsPicker({
  products,
  items,
  currency,
  canMutate,
  onAddItem,
  onRemoveItem,
}: OffersBundleItemsPickerProps) {
  const [pickerSearch, setPickerSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedWeightId, setSelectedWeightId] = useState('');
  const [pickerQty, setPickerQty] = useState(1);

  const filteredProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 40);
    return products
      .filter((p) => p.name.toLowerCase().includes(q) || (p.subtitle || '').toLowerCase().includes(q))
      .slice(0, 40);
  }, [products, pickerSearch]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const selectedProductWeights = useMemo(
    () => (selectedProduct ? getResolvedProductWeights(selectedProduct) : []),
    [selectedProduct]
  );

  const handleSelectProduct = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (!prod) {
      setSelectedWeightId('');
      return;
    }
    const ws = getResolvedProductWeights(prod);
    const preferred = ws.find((w) => (w.weightGrams || w.grams) === 250) || ws[0];
    setSelectedWeightId(preferred?.id || '');
  };

  const handleAdd = () => {
    if (!selectedProduct) return;
    const weights = getResolvedProductWeights(selectedProduct);
    const chosenW = weights.find((w) => w.id === selectedWeightId) || weights[0];
    if (!chosenW) return;
    const isUnit = isUnitProduct(selectedProduct);
    const weightGrams = isUnit
      ? (chosenW.unitsCount || 1) * 1000
      : chosenW.weightGrams || chosenW.grams || 250;
    const qty = Math.max(1, Math.floor(Number(pickerQty) || 1));
    const unitCost = getProductCostForWeight(selectedProduct, weightGrams);
    const unitRetailPrice = chosenW.price || getProductPriceForWeight(selectedProduct, weightGrams);

    onAddItem(
      {
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        weightGrams,
        weightLabel: chosenW.label,
        quantity: qty,
        unitCost: Math.round(unitCost * 100) / 100,
        unitRetailPrice: Math.round(unitRetailPrice * 100) / 100,
      },
      selectedProduct.image
    );
    setPickerQty(1);
  };

  return (
    <div className="bg-white rounded-xl border border-[#E8E0D5] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-[#231710] flex items-center gap-1.5">
          <PackagePlus className="w-4 h-4 text-[#9A6836]" />
          <span>مكونات الباقة من المخزون ({items.length} صنف)</span>
        </span>
        {items.length > 0 && (
          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
            خصم تلقائي من المخزون مفعّل
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-4 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={pickerSearch}
            onChange={(e) => setPickerSearch(e.target.value)}
            placeholder="ابحث عن صنف لإضافته..."
            className="w-full min-h-[36px] bg-slate-50 border border-slate-300 rounded-lg pr-8 pl-2.5 py-1 text-xs font-medium"
          />
        </div>
        <select
          value={selectedProductId}
          onChange={(e) => handleSelectProduct(e.target.value)}
          className="sm:col-span-3 min-h-[36px] bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold"
        >
          <option value="">— اختر الصنف —</option>
          {filteredProducts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          value={selectedWeightId}
          onChange={(e) => setSelectedWeightId(e.target.value)}
          disabled={!selectedProduct}
          className="sm:col-span-2 min-h-[36px] bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold disabled:opacity-50"
        >
          <option value="">الوزن/العبوة</option>
          {selectedProductWeights.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label} ({w.price} {currency})
            </option>
          ))}
        </select>
        <input
          type="number"
          min={1}
          value={pickerQty}
          onChange={(e) => setPickerQty(Math.max(1, Number(e.target.value) || 1))}
          className="sm:col-span-1 min-h-[36px] bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-center"
          title="الكمية"
        />
        <button
          type="button"
          disabled={!selectedProduct || !canMutate}
          onClick={handleAdd}
          className="sm:col-span-2 min-h-[36px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 text-white rounded-lg px-2.5 py-1 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>إضافة للباقة</span>
        </button>
      </div>

      {items.length > 0 && (
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {items.map((it, idx) => (
            <div
              key={`${it.productId}-${idx}`}
              className="px-3 py-2 bg-slate-50/70 flex items-center justify-between gap-2 text-xs tabular-nums"
            >
              <div className="min-w-0">
                <span className="font-extrabold text-[#231710]">
                  {it.quantity}× {it.productName}
                </span>{' '}
                <span className="text-[#6B5644]">({it.weightLabel})</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-[11px] text-slate-600">
                  تكلفة: <strong>{Math.round(it.unitCost * it.quantity)}</strong>
                </span>
                <span className="text-[11px] text-emerald-700 font-bold">
                  بيع: {Math.round(it.unitRetailPrice * it.quantity)} {currency}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveItem(idx)}
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
