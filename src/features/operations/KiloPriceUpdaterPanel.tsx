'use client';

import React, { useMemo, useState } from 'react';
import {
  generateWeightsFromKiloPrice,
  isUnitProduct,
  productMatchesBarcodeQuery,
} from '@/lib/pricing';
import { matchesArabicQuery } from '@/lib/arabic-search';
import { Product } from '@/types/store';
import {
  KiloEditDraft,
  resolveKiloRowState,
  updateKiloDraftsMap,
} from './kilo-price-updater.helpers';

export interface KiloPriceUpdaterPanelProps {
  products: Product[];
  currency: string;
  canMutate: boolean;
  onUpdateStorePayload: (
    partial: Record<string, unknown>,
    successToast: string
  ) => Promise<void | boolean>;
}

export default function KiloPriceUpdaterPanel({
  products,
  currency,
  canMutate,
  onUpdateStorePayload,
}: KiloPriceUpdaterPanelProps) {
  const [kiloEdits, setKiloEdits] = useState<Record<string, KiloEditDraft>>({});
  const [searchKilo, setSearchKilo] = useState('');
  const [savingProductId, setSavingProductId] = useState<string | null>(null);

  const weightProducts = useMemo(
    () => products.filter((p) => !isUnitProduct(p)),
    [products]
  );

  const filteredKiloProducts = useMemo(() => {
    if (!searchKilo.trim()) return weightProducts;
    return weightProducts.filter(
      (p) =>
        matchesArabicQuery(p.name, searchKilo) ||
        matchesArabicQuery(p.subCategory || '', searchKilo) ||
        productMatchesBarcodeQuery(p, searchKilo)
    );
  }, [weightProducts, searchKilo]);

  const handleKiloFieldChange = (
    prod: Product,
    field: 'pricePerKg' | 'costPerKg',
    rawValue: string
  ) => {
    setKiloEdits((prev) => updateKiloDraftsMap(prev, prod, field, rawValue));
  };

  const handleApplySingleKiloUpdate = async (prod: Product) => {
    if (!canMutate || savingProductId !== null) return;

    const rowState = resolveKiloRowState(prod, kiloEdits[prod.id]);
    if (
      !rowState.canUpdate ||
      rowState.parsedPrice === null ||
      rowState.parsedCost === null
    ) {
      return;
    }

    const newPricePerKg = rowState.parsedPrice;
    const newCostPerKg = rowState.parsedCost;
    const newWeights = generateWeightsFromKiloPrice(
      newPricePerKg,
      Math.round(newPricePerKg * 1.12)
    );

    const updatedProducts = products.map((p) =>
      p.id === prod.id
        ? {
            ...p,
            pricePerKg: newPricePerKg,
            costPerKg: newCostPerKg,
            weights: newWeights,
          }
        : p
    );

    setSavingProductId(prod.id);
    try {
      const savedOk = await onUpdateStorePayload(
        { products: updatedProducts },
        `تم تحديث سعر كيلو "${prod.name}" وتوليد الـ 4 أوزان تلقائياً`
      );
      if (savedOk !== false) {
        setKiloEdits((prev) => {
          const next = { ...prev };
          delete next[prod.id];
          return next;
        });
      }
    } finally {
      setSavingProductId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAF6F0] p-3 rounded-xl border border-[#E8E0D5]">
        <div>
          <p className="text-xs text-[#231710] font-bold">
            تحديث سريع لسعر وتكلفة الكيلو (عرض {filteredKiloProducts.length} من {weightProducts.length} صنف بالوزن)
          </p>
          <p className="text-[11px] text-[#6B5644]">
            أصناف القطعة والعلب مستثناة تلقائياً لحماية وحداتها من التحويل لأوزان جرامية — يتفعل زر التحديث فور تعديل سعر أو تكلفة أي صنف
          </p>
        </div>
        <input
          type="search"
          value={searchKilo}
          onChange={(e) => setSearchKilo(e.target.value)}
          placeholder="ابحث عن صنف بالوزن لتعديل سعر الكيلو..."
          className="sm:w-64 min-h-[40px] bg-white border border-[#E8E0D5] rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-[#231710]"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E8E0D5]">
        <table className="w-full text-right text-xs border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="bg-[#FAF6F0] text-[#231710] border-b border-[#E8E0D5] font-bold">
              <th className="p-3">الصنف</th>
              <th className="p-3">تكلفة الكيلو</th>
              <th className="p-3">سعر بيع الكيلو (1000ج)</th>
              <th className="p-3">الأوزان الأربعة المتولدة تلقائياً</th>
              <th className="p-3">إجراء فوري</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2ECE2]">
            {filteredKiloProducts.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-xs font-bold text-[#6B5644]">
                  لا توجد أصناف بالوزن مطابقة لبحثك
                </td>
              </tr>
            )}
            {filteredKiloProducts.map((prod) => {
              const rowState = resolveKiloRowState(prod, kiloEdits[prod.id]);
              const previewWeights = generateWeightsFromKiloPrice(rowState.previewPrice);
              const isSavingThisRow = savingProductId === prod.id;
              const isButtonDisabled = !rowState.canUpdate || savingProductId !== null;

              return (
                <tr
                  key={prod.id}
                  className={
                    rowState.isDirty
                      ? 'bg-amber-50/40 hover:bg-amber-50/60 transition-colors'
                      : 'hover:bg-[#FAF6F0]/60 transition-colors'
                  }
                >
                  <td className="p-3 font-bold text-[#231710]">{prod.name}</td>
                  <td className="p-3">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={!canMutate || isSavingThisRow}
                      value={rowState.costInput}
                      onChange={(e) =>
                        handleKiloFieldChange(prod, 'costPerKg', e.target.value)
                      }
                      className="w-24 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums disabled:opacity-60"
                    />{' '}
                    {currency}
                  </td>
                  <td className="p-3">
                    <input
                      type="number"
                      min="1"
                      step="any"
                      disabled={!canMutate || isSavingThisRow}
                      value={rowState.priceInput}
                      onChange={(e) =>
                        handleKiloFieldChange(prod, 'pricePerKg', e.target.value)
                      }
                      className={`w-24 bg-white border rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums disabled:opacity-60 ${
                        rowState.isDirty && !rowState.isPriceValid
                          ? 'border-red-400'
                          : 'border-[#9A6836]'
                      }`}
                    />{' '}
                    {currency}
                  </td>
                  <td className="p-3 text-[11px] text-[#6B5644] tabular-nums">
                    ثمن: <strong>{previewWeights[0].price}ج</strong> • ربع:{' '}
                    <strong>{previewWeights[1].price}ج</strong> • نصف:{' '}
                    <strong>{previewWeights[2].price}ج</strong> • كيلو:{' '}
                    <strong>{previewWeights[3].price}ج</strong>
                  </td>
                  <td className="p-3">
                    {canMutate ? (
                      <button
                        type="button"
                        disabled={isButtonDisabled}
                        onClick={() => handleApplySingleKiloUpdate(prod)}
                        title={
                          rowState.canUpdate
                            ? 'حفظ السعر الجديد وتحديث الأوزان الأربعة'
                            : 'الأوزان محدثة تلقائياً — عدّل السعر أو التكلفة لتفعيل الزر'
                        }
                        className="min-h-[40px] bg-[#231710] hover:bg-[#3A271C] text-white px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition disabled:bg-[#E8E0D5] disabled:text-[#8A7563] disabled:hover:bg-[#E8E0D5] disabled:cursor-not-allowed"
                      >
                        {isSavingThisRow ? 'جاري التحديث...' : 'تحديث الـ 4 أوزان'}
                      </button>
                    ) : (
                      <span className="text-[11px] font-bold text-[#6B5644] bg-[#FAF6F0] px-2.5 py-1 rounded-lg border border-[#E8E0D5]">
                        عرض محاسبي
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
