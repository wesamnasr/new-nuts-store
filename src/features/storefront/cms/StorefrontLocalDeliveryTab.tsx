'use client';

import React from 'react';
import { Clock, MapPin, RotateCcw, Save, Truck } from 'lucide-react';
import type { StoreSettings } from '@/types/store';
import { getCurrencySymbol } from '@/lib/defaults';
import {
  preventEnterFormSubmit,
  sanitizeDecimalInput,
} from '@/lib/form-guards';

interface StorefrontLocalDeliveryTabProps {
  settings: StoreSettings;
  enableVillageBatchesDraft: boolean;
  setEnableVillageBatchesDraft: (val: boolean) => void;
  cityNameDraft: string;
  setCityNameDraft: (val: string) => void;
  bandarShippingCostDraft: string;
  setBandarShippingCostDraft: (val: string) => void;
  villagesShippingCostDraft: string;
  setVillagesShippingCostDraft: (val: string) => void;
  minOrderVillagesDraft: string;
  setMinOrderVillagesDraft: (val: string) => void;
  bandarZonesText: string;
  setBandarZonesText: (val: string) => void;
  villageZonesText: string;
  setVillageZonesText: (val: string) => void;
  deliveryBatchesText: string;
  setDeliveryBatchesText: (val: string) => void;
  isDirty?: boolean;
  onReset?: () => void;
  saving?: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export default function StorefrontLocalDeliveryTab({
  settings,
  enableVillageBatchesDraft,
  setEnableVillageBatchesDraft,
  cityNameDraft,
  setCityNameDraft,
  bandarShippingCostDraft,
  setBandarShippingCostDraft,
  villagesShippingCostDraft,
  setVillagesShippingCostDraft,
  minOrderVillagesDraft,
  setMinOrderVillagesDraft,
  bandarZonesText,
  setBandarZonesText,
  villageZonesText,
  setVillageZonesText,
  deliveryBatchesText,
  setDeliveryBatchesText,
  isDirty = false,
  onReset,
  saving = false,
  onSubmit,
}: StorefrontLocalDeliveryTabProps) {
  const currency = getCurrencySymbol(settings);

  return (
    <form
      onSubmit={onSubmit}
      onKeyDown={preventEnterFormSubmit}
      className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-cairo font-extrabold text-sm text-slate-900">
              التوصيل المحلي • المدينة والأحياء • الضواحي والقرى ومواعيد الدورات
            </h3>
            <p className="text-[11px] text-slate-500">
              اضبط رسوم التوصيل السريع داخل المدينة والحد الأدنى للقرى واختبر النتيجة مباشرة في المعاينة الحية قبل النشر.
            </p>
          </div>
        </div>
      </div>

      {/* Scheduled Village Batches Master Switch */}
      <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
        <div>
          <div className="text-xs font-extrabold text-emerald-950">
            تفعيل نظام دورات التوصيل المجدولة للمناطق والضواحي والقرى
          </div>
          <div className="text-[11px] text-emerald-800 mt-0.5">
            عند التفعيل يظهر للعميل في المتجر خيار تقسيم التوصيل بين التوصيل السريع داخل المدينة ودورات القرى المجدولة
          </div>
        </div>
        <input
          type="checkbox"
          checked={enableVillageBatchesDraft}
          onChange={(e) => setEnableVillageBatchesDraft(e.target.checked)}
          className="w-5 h-5 accent-emerald-700 shrink-0"
        />
      </label>

      {/* City & Costs Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 tabular-nums">
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">
            اسم المدينة الرئيسية
          </label>
          <input
            type="text"
            value={cityNameDraft}
            onChange={(e) => setCityNameDraft(e.target.value)}
            placeholder="مثال: بني مزار"
            className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">
            رسوم التوصيل السريع (داخل المدينة) ({currency})
          </label>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={bandarShippingCostDraft}
            onChange={(e) =>
              setBandarShippingCostDraft(sanitizeDecimalInput(e.target.value))
            }
            className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold text-center outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">
            رسوم توصيل القرى والضواحي ({currency})
          </label>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={villagesShippingCostDraft}
            onChange={(e) =>
              setVillagesShippingCostDraft(sanitizeDecimalInput(e.target.value))
            }
            className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold text-center outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">
            الحد الأدنى لطلبات الضواحي والقرى ({currency})
          </label>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={minOrderVillagesDraft}
            onChange={(e) =>
              setMinOrderVillagesDraft(sanitizeDecimalInput(e.target.value))
            }
            className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold text-center outline-none"
          />
        </div>
      </div>

      {/* Zones & Batches Textareas */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
        <div>
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-900 mb-1">
            <Truck className="w-3.5 h-3.5 text-blue-700" />
            <span>أحياء ومناطق المدينة (سطر لكل حي)</span>
          </label>
          <textarea
            rows={7}
            value={bandarZonesText}
            onChange={(e) => setBandarZonesText(e.target.value)}
            placeholder="وسط المدينة&#10;شارع بورسعيد&#10;حي غرب..."
            className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 rounded-xl p-3 text-xs leading-relaxed outline-none"
          />
        </div>
        <div>
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-900 mb-1">
            <MapPin className="w-3.5 h-3.5 text-emerald-700" />
            <span>القرى والضواحي المخدومة (سطر لكل قرية)</span>
          </label>
          <textarea
            rows={7}
            value={villageZonesText}
            onChange={(e) => setVillageZonesText(e.target.value)}
            placeholder="قرية صندفا&#10;قرية القيس&#10;قرية أبوجرج..."
            className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 rounded-xl p-3 text-xs leading-relaxed outline-none"
          />
        </div>
        <div>
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-900 mb-1">
            <Clock className="w-3.5 h-3.5 text-amber-700" />
            <span>مواعيد دورات التوصيل (سطر لكل دورة)</span>
          </label>
          <textarea
            rows={7}
            value={deliveryBatchesText}
            onChange={(e) => setDeliveryBatchesText(e.target.value)}
            placeholder="الدورة الصباحية (١ ظهراً)&#10;الدورة المسائية (٦ مساءً)"
            className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 rounded-xl p-3 text-xs leading-relaxed outline-none"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-slate-100">
        {isDirty ? (
          <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
            تعديلات التوصيل معروضة في المعاينة الحية قبل النشر
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">
            تظهر هذه الأحياء والقرى ومواعيد الدورات مباشرة للعميل في صفحة إتمام الطلب بالمتجر الإلكتروني.
          </span>
        )}
        <div className="flex items-center gap-2">
          {isDirty && onReset && (
            <button
              type="button"
              disabled={saving}
              onClick={onReset}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تراجع</span>
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري النشر...' : 'حفظ ونشر إعدادات التوصيل على اللايف'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
