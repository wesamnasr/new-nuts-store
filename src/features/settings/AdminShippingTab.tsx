'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Filter, Search, Trash2 } from 'lucide-react';
import type { Order, ShippingRate } from '@/types/store';
import {
  getGovernorateShippingRates,
  inferFulfillmentHubFromGovernorate,
} from '@/lib/egypt-shipping';
import { preventEnterFormSubmit } from '@/lib/form-guards';

interface AdminShippingTabProps {
  shippingRates: ShippingRate[];
  orders: Order[];
  saving: boolean;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  onDraftRatesChange?: (rates: ShippingRate[]) => void;
  compactLayout?: boolean;
  resetSignal?: number;
}

export default function AdminShippingTab({
  shippingRates,
  orders,
  saving,
  updateStorePayload,
  onDraftRatesChange,
  compactLayout = false,
  resetSignal = 0,
}: AdminShippingTabProps) {
  const [shippingSearch, setShippingSearch] = useState('');
  const [shippingPriceFilter, setShippingPriceFilter] = useState<'all' | 'low' | 'high'>('all');
  const [shippingSort, setShippingSort] = useState<'default' | 'price_asc' | 'price_desc' | 'name'>('default');
  const [newGovName, setNewGovName] = useState('');
  const [newGovPrice, setNewGovPrice] = useState(60);
  const [newGovDays, setNewGovDays] = useState('1 - 2 يوم عمل');
  const [shippingRatesDraft, setShippingRatesDraft] = useState<ShippingRate[]>(shippingRates);
  const [shippingRatesDirty, setShippingRatesDirty] = useState<boolean>(false);

  useEffect(() => {
    setShippingRatesDraft(shippingRates);
    setShippingRatesDirty(false);
  }, [shippingRates, resetSignal]);

  useEffect(() => {
    onDraftRatesChange?.(shippingRatesDraft);
  }, [shippingRatesDraft, onDraftRatesChange]);

  const filteredShippingRates = useMemo(() => {
    const list = shippingRatesDraft.filter((r) => {
      if (shippingPriceFilter === 'low' && r.price > 60) return false;
      if (shippingPriceFilter === 'high' && r.price <= 60) return false;
      if (shippingSearch.trim()) {
        const q = shippingSearch.trim().toLowerCase();
        return (
          r.governorate.toLowerCase().includes(q) ||
          r.estimatedDays.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (shippingSort === 'price_asc') return a.price - b.price;
      if (shippingSort === 'price_desc') return b.price - a.price;
      if (shippingSort === 'name') return a.governorate.localeCompare(b.governorate, 'ar');
      return 0;
    });
  }, [shippingRatesDraft, shippingPriceFilter, shippingSearch, shippingSort]);

  const handleAddGovernorate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGovName.trim()) return;
    const newRate: ShippingRate = {
      id: `ship-${Date.now()}`,
      governorate: newGovName.trim(),
      price: Number(newGovPrice) || 0,
      estimatedDays: newGovDays.trim() || '1 - 2 يوم عمل',
    };
    await updateStorePayload(
      { shippingRates: [...shippingRates, newRate] },
      `تمت إضافة محافظة "${newRate.governorate}"`
    );
    setNewGovName('');
  };

  const handleBootstrap27Governorates = () => {
    const localNonGov = shippingRates.filter(
      (r) =>
        r.zoneType === 'bandar' ||
        r.zoneType === 'village' ||
        r.zoneType === 'pickup' ||
        r.governorate.includes('بندر بني مزار') ||
        r.governorate.includes('قرى مركز بني مزار') ||
        r.governorate.includes('استلام سريع')
    );
    const all27 = getGovernorateShippingRates(shippingRates);
    void updateStorePayload(
      { shippingRates: [...localNonGov, ...all27] },
      'تم تجهيز جدول الـ 27 محافظة مع التوجيه التلقائي لمخزن أكتوبر ومخزن بني مزار'
    );
  };

  return (
    <div
      className={
        compactLayout
          ? 'grid grid-cols-1 gap-4'
          : 'grid grid-cols-1 lg:grid-cols-3 gap-4'
      }
    >
      {/* Bootstrap 27 Governorates & Add Governorate */}
      <div className="space-y-4">
        <div className="bg-white p-4 rounded-2xl border border-brand-200 space-y-2.5 shadow-subtle">
          <h3 className="text-xs sm:text-sm font-black text-brand-950">تجهيز سريع لمحافظات الجمهورية</h3>
          <p className="text-[11px] text-brand-600">
            ينشئ جدول الـ ٢٧ محافظة مع التوجيه التلقائي لمخزن القاهرة (٦ أكتوبر) ومخزن بني مزار.
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={handleBootstrap27Governorates}
            className="w-full bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 disabled:cursor-not-allowed text-[#FAF6F0] font-bold py-2 px-3 rounded-xl text-[11px] transition cursor-pointer"
          >
            تجهيز جميع محافظات مصر (27 محافظة • مخزنين)
          </button>
        </div>

        <form
          onSubmit={handleAddGovernorate}
          onKeyDown={preventEnterFormSubmit}
          className="bg-white p-4 rounded-2xl border border-brand-200 space-y-3 shadow-subtle"
        >
          <h3 className="text-xs sm:text-sm font-black text-brand-950">
            + إضافة محافظة / منطقة شحن
          </h3>
          <div>
            <label className="block text-[11px] font-bold mb-1">اسم المحافظة أو المنطقة *</label>
            <input
              type="text"
              required
              value={newGovName}
              onChange={(e) => setNewGovName(e.target.value)}
              placeholder="مثال: مدن القناة وسيناء"
              className="w-full bg-brand-50 border border-brand-200 rounded-xl px-2.5 py-1.5 text-xs font-bold"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold mb-1">سعر الشحن (ج.م)</label>
              <input
                type="number"
                required
                value={newGovPrice}
                onChange={(e) => setNewGovPrice(Number(e.target.value))}
                className="w-full bg-brand-50 border border-brand-200 rounded-xl px-2.5 py-1.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">مدة التوصيل</label>
              <input
                type="text"
                value={newGovDays}
                onChange={(e) => setNewGovDays(e.target.value)}
                className="w-full bg-brand-50 border border-brand-200 rounded-xl px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full bg-brand-900 hover:bg-brand-950 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold py-2 rounded-xl text-xs cursor-pointer"
          >
            {saving ? 'جاري الإضافة...' : 'إضافة المنطقة'}
          </button>
        </form>
      </div>

      {/* Shipping Rates Filter Bar & Data Table */}
      <div
        className={`${
          compactLayout ? '' : 'lg:col-span-2 '
        }bg-white p-4 sm:p-5 rounded-2xl border border-brand-200 space-y-3 shadow-subtle h-fit`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-brand-800" />
            <h3 className="text-sm font-black text-brand-950">
              جدول المحافظات وأسعار التوصيل ({filteredShippingRates.length} من{' '}
              {shippingRatesDraft.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                await updateStorePayload(
                  { shippingRates: shippingRatesDraft },
                  'تم حفظ تعديلات المحافظات وأسعار التوصيل بنجاح'
                );
                setShippingRatesDirty(false);
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                shippingRatesDirty
                  ? 'bg-emerald-700 hover:bg-emerald-600 text-white shadow'
                  : 'bg-[#231710] hover:bg-[#3A271C] text-white'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? 'جاري الحفظ...'
                  : shippingRatesDirty
                    ? 'حفظ تعديلات الشحن الآن'
                    : 'حفظ أسعار الشحن'}
              </span>
            </button>

            {(shippingSearch ||
              shippingPriceFilter !== 'all' ||
              shippingSort !== 'default') && (
              <button
                type="button"
                onClick={() => {
                  setShippingSearch('');
                  setShippingPriceFilter('all');
                  setShippingSort('default');
                }}
                className="text-[11px] bg-red-50 text-red-700 font-bold px-2.5 py-1 rounded-lg cursor-pointer"
              >
                إعادة ضبط الفلاتر ✕
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-brand-500 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={shippingSearch}
              onChange={(e) => setShippingSearch(e.target.value)}
              placeholder="ابحث باسم المحافظة أو المدة..."
              className="w-full bg-brand-50 border border-brand-200 rounded-xl pr-8 pl-3 py-1.5 text-xs font-bold"
            />
          </div>

          <select
            value={shippingPriceFilter}
            onChange={(e) =>
              setShippingPriceFilter(e.target.value as 'all' | 'low' | 'high')
            }
            className="bg-brand-50 border border-brand-200 rounded-xl px-2.5 py-1.5 text-xs font-bold"
          >
            <option value="all">جميع شرائح أسعار الشحن</option>
            <option value="low">شحن اقتصادي (60 ج.م فأقل)</option>
            <option value="high">شحن محافظات بعيدة (أكثر من 60 ج.م)</option>
          </select>

          <select
            value={shippingSort}
            onChange={(e) =>
              setShippingSort(
                e.target.value as 'default' | 'price_asc' | 'price_desc' | 'name'
              )
            }
            className="bg-brand-50 border border-brand-200 rounded-xl px-2.5 py-1.5 text-xs font-bold"
          >
            <option value="default">الترتيب: الافتراضي</option>
            <option value="price_asc">السعر: الأقل أولاً</option>
            <option value="price_desc">السعر: الأعلى أولاً</option>
            <option value="name">المحافظة: أبجدياً</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-brand-200">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                <th className="p-2.5 whitespace-nowrap">#</th>
                <th className="p-2.5">المحافظة / منطقة التوصيل</th>
                <th className="p-2.5 whitespace-nowrap">مخزن التجهيز</th>
                <th className="p-2.5">مدة التوصيل المتوقعة</th>
                <th className="p-2.5 whitespace-nowrap">سعر الشحن (ج.م)</th>
                <th className="p-2.5 whitespace-nowrap text-center">الطلبات</th>
                <th className="p-2.5 whitespace-nowrap text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {filteredShippingRates.map((rate: ShippingRate, idx: number) => {
                const realIdx = shippingRatesDraft.findIndex((r) => r.id === rate.id);
                const govOrdersCount = orders.filter(
                  (o) => o.governorate === rate.governorate
                ).length;
                return (
                  <tr key={rate.id} className="hover:bg-brand-50/70 transition">
                    <td className="p-2.5 font-mono font-bold text-brand-700">
                      {idx + 1}
                    </td>
                    <td className="p-2.5 min-w-[180px]">
                      <input
                        type="text"
                        value={rate.governorate}
                        onChange={(e) => {
                          if (realIdx !== -1) {
                            const updated = [...shippingRatesDraft];
                            updated[realIdx] = { ...rate, governorate: e.target.value };
                            setShippingRatesDraft(updated);
                            setShippingRatesDirty(true);
                          }
                        }}
                        className="w-full bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1 text-xs font-extrabold text-brand-950"
                      />
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <select
                        value={
                          rate.fulfillmentHub ||
                          inferFulfillmentHubFromGovernorate(rate.governorate)
                        }
                        onChange={(e) => {
                          if (realIdx !== -1) {
                            const updated = [...shippingRatesDraft];
                            updated[realIdx] = {
                              ...rate,
                              fulfillmentHub: e.target.value as 'bani_mazar' | 'cairo_october',
                            };
                            setShippingRatesDraft(updated);
                            setShippingRatesDirty(true);
                          }
                        }}
                        className="bg-brand-50 border border-brand-200 rounded-lg px-2 py-1 text-[11px] font-bold text-brand-900"
                      >
                        <option value="cairo_october">مخزن القاهرة (٦ أكتوبر)</option>
                        <option value="bani_mazar">مخزن بني مزار (المنيا)</option>
                      </select>
                    </td>
                    <td className="p-2.5 min-w-[140px]">
                      <input
                        type="text"
                        value={rate.estimatedDays}
                        onChange={(e) => {
                          if (realIdx !== -1) {
                            const updated = [...shippingRatesDraft];
                            updated[realIdx] = { ...rate, estimatedDays: e.target.value };
                            setShippingRatesDraft(updated);
                            setShippingRatesDirty(true);
                          }
                        }}
                        className="w-full bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1 text-[11px] text-brand-700"
                      />
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          value={rate.price}
                          onChange={(e) => {
                            if (realIdx !== -1) {
                              const updated = [...shippingRatesDraft];
                              updated[realIdx] = {
                                ...rate,
                                price: Number(e.target.value) || 0,
                              };
                              setShippingRatesDraft(updated);
                              setShippingRatesDirty(true);
                            }
                          }}
                          className="w-20 bg-brand-50 border border-brand-300 rounded-lg px-2 py-1 text-xs font-black text-pistachio-700 text-center"
                        />
                        <span className="text-[11px] font-bold">ج.م</span>
                      </div>
                    </td>
                    <td className="p-2.5 whitespace-nowrap text-center">
                      <span className="text-[11px] bg-brand-100 text-brand-900 px-2 py-0.5 rounded-full font-bold">
                        {govOrdersCount} طلب
                      </span>
                    </td>
                    <td className="p-2.5 whitespace-nowrap text-center">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          const updated = shippingRatesDraft.filter((r) => r.id !== rate.id);
                          setShippingRatesDraft(updated);
                          setShippingRatesDirty(true);
                        }}
                        className="p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-50 rounded-lg inline-flex cursor-pointer"
                        title="حذف المنطقة (اضغط حفظ لتأكيد التعديل)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
