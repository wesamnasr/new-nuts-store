'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CreditCard, Truck, Wallet } from 'lucide-react';
import type { Order, ShippingRate, StorePageContent, StoreSettings } from '@/types/store';
import { getCurrencySymbol } from '@/lib/defaults';
import {
  parseNonNegNum,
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
  saving?: boolean;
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
  saving = false,
  onUpdateStorePayload,
}: StorefrontCheckoutPaymentTabProps) {
  const currency = getCurrencySymbol(settings);
  const [minOnlineOrder, setMinOnlineOrder] = useState<string>(() =>
    String(settings.storefrontMinOnlineOrder ?? 0)
  );
  const [freeShipLocal, setFreeShipLocal] = useState<string>(() =>
    String(settings.freeShippingThreshold ?? 500)
  );
  const [freeShipGov, setFreeShipGov] = useState<string>(() =>
    String(settings.governoratesFreeShippingThreshold ?? 650)
  );
  const [instapayAddress, setInstapayAddress] = useState<string>(
    () => settings.instapayAddress || ''
  );
  const [vodafoneCashNumber, setVodafoneCashNumber] = useState<string>(
    () => settings.vodafoneCashNumber || ''
  );
  const [checkoutSuccessNote, setCheckoutSuccessNote] = useState<string>(
    () => settings.storefrontCheckoutSuccessNote || ''
  );

  const lastSyncedSigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify({
      storefrontMinOnlineOrder: settings.storefrontMinOnlineOrder,
      freeShippingThreshold: settings.freeShippingThreshold,
      governoratesFreeShippingThreshold: settings.governoratesFreeShippingThreshold,
      instapayAddress: settings.instapayAddress,
      vodafoneCashNumber: settings.vodafoneCashNumber,
      storefrontCheckoutSuccessNote: settings.storefrontCheckoutSuccessNote,
    });
    if (sig === lastSyncedSigRef.current) return;
    lastSyncedSigRef.current = sig;
    setMinOnlineOrder(String(settings.storefrontMinOnlineOrder ?? 0));
    setFreeShipLocal(String(settings.freeShippingThreshold ?? 500));
    setFreeShipGov(String(settings.governoratesFreeShippingThreshold ?? 650));
    setInstapayAddress(settings.instapayAddress || '');
    setVodafoneCashNumber(settings.vodafoneCashNumber || '');
    setCheckoutSuccessNote(settings.storefrontCheckoutSuccessNote || '');
  }, [settings]);

  const handleSaveCheckoutPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateStorePayload(
      {
        settings: {
          ...settings,
          storefrontMinOnlineOrder: parseNonNegNum(
            minOnlineOrder,
            settings.storefrontMinOnlineOrder ?? 0,
            { emptyAsZero: true }
          ),
          freeShippingThreshold: parseNonNegNum(
            freeShipLocal,
            settings.freeShippingThreshold ?? 500,
            { emptyAsZero: true }
          ),
          governoratesFreeShippingThreshold: parseNonNegNum(
            freeShipGov,
            settings.governoratesFreeShippingThreshold ?? 650,
            { emptyAsZero: true }
          ),
          instapayAddress: instapayAddress.trim(),
          vodafoneCashNumber: vodafoneCashNumber.trim(),
          storefrontCheckoutSuccessNote: checkoutSuccessNote.trim(),
          pageContent: pageDraft,
        },
      },
      'تم حفظ إعدادات الدفع الأونلاين وحدود الشحن المجاني وصفحة إتمام الطلب بنجاح'
    );
  };

  return (
    <div className="space-y-5">
      {/* Section 1: Online Checkout, Payment Channels & Free Shipping Thresholds */}
      <form
        onSubmit={handleSaveCheckoutPayment}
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
              تحكم في وسائل الدفع الظاهرة للعميل، حسابات إنستا باي وفودافون كاش، وحدود الشحن المجاني للمدينة والمحافظات.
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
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

        {/* Electronic Payment Credentials (Moved from Settings) */}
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

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ إعدادات الدفع والشحن المجاني'}</span>
          </button>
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
                أضف أو عدّل أسعار التوصيل ومدة الشحن وتوجيه المخزن لكل محافظة من مكان واحد.
              </p>
            </div>
          </div>
        </div>

        <AdminShippingTab
          shippingRates={shippingRates}
          orders={orders}
          saving={saving}
          updateStorePayload={async (payload, msg) => {
            const res = await onUpdateStorePayload(payload, msg);
            return res !== false;
          }}
        />
      </div>
    </div>
  );
}
