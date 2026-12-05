'use client';

import React from 'react';
import { CheckCircle2, CreditCard, RotateCcw, Truck, Wallet } from 'lucide-react';
import type { Order, ShippingRate, StorePageContent, StoreSettings } from '@/types/store';
import { getCurrencySymbol } from '@/lib/defaults';
import {
  preventEnterFormSubmit,
  sanitizeDecimalInput,
} from '@/lib/form-guards';
import AdminShippingTab from '@/features/settings/AdminShippingTab';

interface StorefrontCheckoutPaymentTabProps {
  settings: StoreSettings;
  shippingRates: ShippingRate[];
  orders: Order[];
  pageDraft: StorePageContent;
  setPageDraft: React.Dispatch<React.SetStateAction<StorePageContent>>;
  minOnlineOrder: string;
  setMinOnlineOrder: (v: string) => void;
  freeShipLocal: string;
  setFreeShipLocal: (v: string) => void;
  freeShipGov: string;
  setFreeShipGov: (v: string) => void;
  instapayAddress: string;
  setInstapayAddress: (v: string) => void;
  vodafoneCashNumber: string;
  setVodafoneCashNumber: (v: string) => void;
  checkoutSuccessNote: string;
  setCheckoutSuccessNote: (v: string) => void;
  onDraftShippingRatesChange?: (rates: ShippingRate[]) => void;
  shippingResetSignal?: number;
  isDirty?: boolean;
  onReset?: () => void;
  saving?: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onUpdateStorePayload: (
    partial: Record<string, unknown>,
    successMessage: string
  ) => Promise<void | boolean>;
}

export default function StorefrontCheckoutPaymentTab({
  settings,
  shippingRates,
  orders,
  pageDraft,
  setPageDraft,
  minOnlineOrder,
  setMinOnlineOrder,
  freeShipLocal,
  setFreeShipLocal,
  freeShipGov,
  setFreeShipGov,
  instapayAddress,
  setInstapayAddress,
  vodafoneCashNumber,
  setVodafoneCashNumber,
  checkoutSuccessNote,
  setCheckoutSuccessNote,
  onDraftShippingRatesChange,
  shippingResetSignal = 0,
  isDirty = false,
  onReset,
  saving = false,
  onSubmit,
  onUpdateStorePayload,
}: StorefrontCheckoutPaymentTabProps) {
  const currency = getCurrencySymbol(settings);

  return (
    <div className="space-y-5">
      {/* Section 1: Online Checkout, Payment Channels & Free Shipping Thresholds */}
      <form
        onSubmit={onSubmit}
        onKeyDown={preventEnterFormSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
            <CreditCard className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-cairo font-extrabold text-sm text-slate-900">
              إعدادات الدفع الأونلاين وحدود الشحن المجاني وصفحة إتمام الطلب
            </h3>
            <p className="text-[11px] text-slate-500">
              تحكم في وسائل الدفع وحسابات التحويل وحدود الشحن المجاني واختبر النتيجة في المعاينة الحية قبل النشر.
            </p>
          </div>
        </div>

        {/* Page Texts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              عنوان صفحة إتمام الطلب
            </label>
            <input
              type="text"
              value={pageDraft.checkoutPageTitle}
              onChange={(e) =>
                setPageDraft({ ...pageDraft, checkoutPageTitle: e.target.value })
              }
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              وصف صفحة إتمام الطلب
            </label>
            <input
              type="text"
              value={pageDraft.checkoutPageDesc}
              onChange={(e) =>
                setPageDraft({ ...pageDraft, checkoutPageDesc: e.target.value })
              }
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {/* Payment Method Toggles */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <h4 className="font-cairo font-bold text-xs text-slate-900">
            وسائل الدفع المفعّلة للعملاء أونلاين
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[
              { key: 'enableCod' as const, label: 'الدفع نقداً عند الاستلام' },
              { key: 'enableInstapay' as const, label: 'التحويل عبر إنستا باي' },
              { key: 'enableVodafoneCash' as const, label: 'محفظة فودافون كاش' },
              { key: 'enableVipWallet' as const, label: 'الدفع من محفظة VIP' },
            ].map((pm) => (
              <label
                key={pm.key}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-800">{pm.label}</span>
                <input
                  type="checkbox"
                  checked={pageDraft[pm.key] !== false}
                  onChange={(e) =>
                    setPageDraft({ ...pageDraft, [pm.key]: e.target.checked })
                  }
                  className="w-4 h-4 accent-blue-700"
                />
              </label>
            ))}
          </div>
        </div>

        {/* Electronic Payment Credentials */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <h4 className="font-cairo font-bold text-xs text-slate-900 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-emerald-700" />
            <span>بيانات التحويل الإلكتروني التي تظهر للعميل عند الدفع</span>
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                عنوان إنستا باي (InstaPay Address)
              </label>
              <input
                type="text"
                dir="ltr"
                value={instapayAddress}
                onChange={(e) => setInstapayAddress(e.target.value)}
                placeholder="hafsa.roastery@instapay"
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                رقم محفظة فودافون كاش
              </label>
              <input
                type="text"
                dir="ltr"
                value={vodafoneCashNumber}
                onChange={(e) => setVodafoneCashNumber(e.target.value)}
                placeholder="01000000000"
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold outline-none focus:border-blue-600"
              />
            </div>
          </div>
        </div>

        {/* Min Order & Free Shipping Thresholds */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2 border-t border-slate-100 tabular-nums">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              الحد الأدنى للطلب الأونلاين ({currency} — 0 بدون حد)
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={minOnlineOrder}
              onChange={(e) => setMinOnlineOrder(sanitizeDecimalInput(e.target.value))}
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-center outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              حد الشحن المجاني داخل المدينة والقرى ({currency})
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={freeShipLocal}
              onChange={(e) => setFreeShipLocal(sanitizeDecimalInput(e.target.value))}
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-center outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              حد الشحن المجاني لشحن المحافظات ({currency})
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={freeShipGov}
              onChange={(e) => setFreeShipGov(sanitizeDecimalInput(e.target.value))}
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-center outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">
            رسالة تأكيد إضافية تظهر للعميل بعد إتمام الطلب
          </label>
          <textarea
            rows={2}
            value={checkoutSuccessNote}
            onChange={(e) => setCheckoutSuccessNote(e.target.value)}
            placeholder="مثال: سنتواصل معك هاتفياً خلال ١٥ دقيقة لتأكيد موعد التوصيل..."
            className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {isDirty ? (
            <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
              تعديلات الدفع والشحن معروضة في المعاينة الحية قبل النشر
            </span>
          ) : (
            <span className="text-[11px] text-slate-500">
              تظهر هذه الإعدادات فوراً في المعاينة المقابلة قبل الحفظ النهائي.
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
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'جاري النشر...' : 'حفظ ونشر إعدادات الدفع والشحن'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Section 2: Merged 27 Governorates Shipping Rates Table */}
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-cairo font-extrabold text-sm text-slate-900">
                أسعار الشحن والمحافظات (٢٧ محافظة ومخازن التجهيز)
              </h3>
              <p className="text-[11px] text-slate-500">
                أضف أو عدّل أسعار التوصيل ومدة الشحن وتوجيه المخزن لكل محافظة مع اختبار فوري في المعاينة الحية.
              </p>
            </div>
          </div>
        </div>

        <AdminShippingTab
          shippingRates={shippingRates}
          orders={orders}
          saving={saving}
          compactLayout
          resetSignal={shippingResetSignal}
          onDraftRatesChange={onDraftShippingRatesChange}
          updateStorePayload={async (payload, msg) => {
            const res = await onUpdateStorePayload(payload, msg);
            return res !== false;
          }}
        />
      </div>
    </div>
  );
}
