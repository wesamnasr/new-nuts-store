'use client';

import React from 'react';
import {
  AlertTriangle,
  Clock,
  Globe2,
  Store,
  Truck,
  Warehouse,
} from 'lucide-react';
import type {
  CartItem,
  Category,
  DeliveryMethodType,
  Product,
  WeightVariant,
  ShippingRate,
  StoreSettings,
} from '@/types/store';
import { sortProductsForStorefront } from '@/lib/storefront-order';
import { getFulfillmentHubLabel } from '@/lib/egypt-shipping';
import { getLowestGovernorateShippingFee } from '@/lib/cart-whatsapp';
import type { FulfillmentHub } from '@/types/store';
import CheckoutMobileCartBar from './CheckoutMobileCartBar';

interface CheckoutDeliveryStepProps {
  cart: CartItem[];
  cartSubtotal: number;
  currency: string;
  cityName: string;
  storeAddress: string;
  settings?: StoreSettings;
  products: Product[];
  categories?: Category[];
  enableVipWallet: boolean;
  enableVillageBatches: boolean;
  freeShippingThreshold: number;
  governoratesFreeThreshold: number;
  minOrderVillages: number;
  isVillageBelowMinimum: boolean;
  bandarZones: string[];
  villageZones: string[];
  deliveryBatches: string[];
  governorateRates: ShippingRate[];
  selectedGovRate?: ShippingRate;
  resolvedHub: FulfillmentHub;
  errorMsg: string | null;
  customerName: string;
  setCustomerName: (v: string) => void;
  customerPhone: string;
  setCustomerPhone: (v: string) => void;
  deliveryMethod: DeliveryMethodType;
  setDeliveryMethod: (m: DeliveryMethodType) => void;
  selectedGovernorate: string;
  setSelectedGovernorate: (v: string) => void;
  bandarZone: string;
  setBandarZone: (v: string) => void;
  villageName: string;
  setVillageName: (v: string) => void;
  deliveryBatchSlot: string;
  setDeliveryBatchSlot: (v: string) => void;
  address: string;
  setAddress: (v: string) => void;
  notes: string;
  setNotes: (v: string) => void;
  clearCart: () => void;
  updateQuantity: (cartItemId: string, qty: number) => void;
  removeFromCart: (cartItemId: string) => void;
  addToCart: (product: Product, weight: WeightVariant, roastOption: string, quantity?: number) => void;
}

export default function CheckoutDeliveryStep({
  cart,
  cartSubtotal,
  currency,
  cityName,
  storeAddress,
  settings,
  products,
  categories,
  enableVipWallet,
  enableVillageBatches,
  freeShippingThreshold,
  governoratesFreeThreshold,
  minOrderVillages,
  isVillageBelowMinimum,
  bandarZones,
  villageZones,
  deliveryBatches,
  governorateRates,
  selectedGovRate,
  resolvedHub,
  errorMsg,
  customerName,
  setCustomerName,
  customerPhone,
  setCustomerPhone,
  deliveryMethod,
  setDeliveryMethod,
  selectedGovernorate,
  setSelectedGovernorate,
  bandarZone,
  setBandarZone,
  villageName,
  setVillageName,
  deliveryBatchSlot,
  setDeliveryBatchSlot,
  address,
  setAddress,
  notes,
  setNotes,
  clearCart,
  updateQuantity,
  removeFromCart,
  addToCart,
}: CheckoutDeliveryStepProps) {
  return (
    <>
      <CheckoutMobileCartBar
        cart={cart}
        cartSubtotal={cartSubtotal}
        currency={currency}
        clearCart={clearCart}
        updateQuantity={updateQuantity}
        removeFromCart={removeFromCart}
      />

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-[#B83B2B] p-4 rounded-xl text-xs font-bold flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Step 1: Recipient, Delivery Zone & Address */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E8E0D5] space-y-4">
        <h2 className="font-cairo text-base font-bold text-[#231710] flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-[#231710] text-white text-xs flex items-center justify-center font-bold">
            1
          </span>
          <span>بيانات المستلم ومنطقة التوصيل والعنوان</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-[#231710] block mb-1.5">
              الاسم بالكامل *
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="مثال: أحمد محمد حسن"
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none transition"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#231710] block mb-1.5">
              رقم الموبايل{' '}
              {enableVipWallet ? '(واتساب + محفظة VIP)' : '(للتواصل والواتساب)'} *
            </label>
            <input
              type="tel"
              dir="ltr"
              required
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="01012345678"
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-medium text-right tabular-nums focus:outline-none transition"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[#F0EAE0] space-y-3">
          <span className="text-xs font-bold text-[#231710] block">
            مكان التوصيل فين؟ (داخل {cityName} ولا محافظة تانية؟)
          </span>
          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => setDeliveryMethod('bandar_fast')}
              className={`min-h-[44px] p-3.5 rounded-xl border text-right transition cursor-pointer flex items-center justify-between gap-3 ${
                deliveryMethod === 'bandar_fast'
                  ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Truck className="w-4 h-4 shrink-0" />
                <span className="font-cairo text-xs sm:text-sm font-bold">
                  داخل بندر {cityName} — توصيل فوري (٣٠–٤٥ دقيقة)
                </span>
              </div>
              <span className="font-cairo text-xs font-bold shrink-0 tabular-nums">
                {cartSubtotal >= freeShippingThreshold
                  ? 'مجاني'
                  : `${settings?.bandarShippingCost ?? 20} ${currency}`}
              </span>
            </button>

            {enableVillageBatches && (
              <button
                type="button"
                onClick={() => setDeliveryMethod('villages_scheduled')}
                className={`min-h-[44px] p-3.5 rounded-xl border text-right transition cursor-pointer flex items-center justify-between gap-3 ${
                  deliveryMethod === 'villages_scheduled'
                    ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Clock className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-cairo text-xs sm:text-sm font-bold block">
                      قرى مركز {cityName} — دورتين يومياً (حد أدنى {minOrderVillages} {currency})
                    </span>
                    {cartSubtotal < minOrderVillages && (
                      <span
                        className={`text-[11px] font-bold block mt-0.5 tabular-nums ${
                          deliveryMethod === 'villages_scheduled'
                            ? 'text-[#F4D393]'
                            : 'text-[#9A6836]'
                        }`}
                      >
                        باقي {minOrderVillages - cartSubtotal} {currency} للوصول للحد الأدنى للقرى
                      </span>
                    )}
                  </div>
                </div>
                <span className="font-cairo text-xs font-bold shrink-0 tabular-nums">
                  {cartSubtotal >= freeShippingThreshold
                    ? 'مجاني'
                    : `${settings?.villagesShippingCost ?? 25} ${currency}`}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDeliveryMethod('store_pickup')}
              className={`min-h-[44px] p-3.5 rounded-xl border text-right transition cursor-pointer flex items-center justify-between gap-3 ${
                deliveryMethod === 'store_pickup'
                  ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Store className="w-4 h-4 shrink-0" />
                <span className="font-cairo text-xs sm:text-sm font-bold">
                  استلام مباشر من الفرع ({storeAddress})
                </span>
              </div>
              <span className="font-cairo text-xs font-bold shrink-0">مجاناً</span>
            </button>

            <button
              type="button"
              onClick={() => setDeliveryMethod('governorate_shipping')}
              className={`min-h-[44px] p-3.5 rounded-xl border text-right transition cursor-pointer flex items-center justify-between gap-3 ${
                deliveryMethod === 'governorate_shipping'
                  ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Globe2 className="w-4 h-4 shrink-0" />
                <span className="font-cairo text-xs sm:text-sm font-bold">
                  شحن لباقي محافظات مصر (٢٧ محافظة)
                </span>
              </div>
              <span className="font-cairo text-xs font-bold shrink-0 tabular-nums">
                {cartSubtotal >= governoratesFreeThreshold
                  ? 'مجاني'
                  : deliveryMethod === 'governorate_shipping'
                    ? `${selectedGovRate?.price ?? 55} ${currency}`
                    : `يبدأ من ${getLowestGovernorateShippingFee(governorateRates)} ${currency}`}
              </span>
            </button>
          </div>
        </div>

        {deliveryMethod === 'governorate_shipping' && governorateRates.length > 0 && (
          <div className="pt-2 border-t border-[#F0EAE0] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#231710]">اختر المحافظة (27 محافظة):</label>
              <span className="text-[11px] font-bold text-[#3B6E4C] inline-flex items-center gap-1">
                <Warehouse className="w-3.5 h-3.5" />
                <span>{getFulfillmentHubLabel(resolvedHub)}</span>
              </span>
            </div>
            <select
              value={selectedGovernorate}
              onChange={(e) => setSelectedGovernorate(e.target.value)}
              className="w-full min-h-[46px] bg-[#FAF6F0] border border-[#E6DDD0] focus:border-[#C88A4B] rounded-control px-3.5 py-2.5 text-sm font-bold text-[#231710] focus:outline-none"
            >
              {governorateRates.map((rate) => {
                const isFreeShippingUnlocked = cartSubtotal >= governoratesFreeThreshold;
                return (
                  <option key={rate.id} value={rate.governorate}>
                    {isFreeShippingUnlocked
                      ? `${rate.governorate} — شحن مجاني (بدلاً من ${rate.price} ${currency}) • ${rate.estimatedDays}`
                      : `${rate.governorate} — ${rate.price} ${currency} (${rate.estimatedDays})`}
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {deliveryMethod === 'bandar_fast' && bandarZones.length > 0 && (
          <div className="pt-2 border-t border-[#F0EAE0]">
            <label className="text-xs font-bold text-[#231710] block mb-1.5">
              المنطقة داخل {cityName}:
            </label>
            <select
              value={bandarZone}
              onChange={(e) => setBandarZone(e.target.value)}
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2.5 text-xs font-medium"
            >
              {bandarZones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </div>
        )}

        {enableVillageBatches && deliveryMethod === 'villages_scheduled' && (
          <div className="space-y-3 pt-2 border-t border-[#F0EAE0]">
            {isVillageBelowMinimum && (
              <div className="bg-amber-50 border border-[#C88A4B]/60 rounded-xl p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-[#231710]">
                  الحد الأدنى لطلبات القرى هو {minOrderVillages} {currency} — باقي{' '}
                  <strong className="text-[#9A6836] tabular-nums">
                    {minOrderVillages - cartSubtotal} {currency}
                  </strong>{' '}
                  فقط لإكمال الطلب! أضف صنفاً سريعاً بضغطة واحدة:
                </div>
                <div className="flex flex-wrap gap-2">
                  {sortProductsForStorefront(
                    products.filter(
                      (p) =>
                        (p.inStock || settings?.allowOutOfStockSale !== false) &&
                        p.showOnline !== false &&
                        p.weights?.length > 0
                    ),
                    categories
                  )
                    .slice(0, 4)
                    .map((quickProd) => {
                      const w = quickProd.weights[0];
                      return (
                        <button
                          key={quickProd.id}
                          type="button"
                          onClick={() =>
                            addToCart(
                              quickProd,
                              w,
                              quickProd.roastOptions?.[0] || 'محمص مملح',
                              1
                            )
                          }
                          className="min-h-[40px] bg-white hover:bg-[#231710] hover:text-white text-[#231710] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <span>+ {quickProd.name}</span>
                          <span className="text-[#9A6836] font-black tabular-nums">
                            ({w.price} {currency})
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#231710] block mb-1.5">
                  اختر المنطقة / القرية:
                </label>
                <select
                  value={villageName}
                  onChange={(e) => setVillageName(e.target.value)}
                  className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2.5 text-xs font-medium"
                >
                  {villageZones.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[#231710] block mb-1.5">
                  موعد دورة التوصيل:
                </label>
                <select
                  value={deliveryBatchSlot}
                  onChange={(e) => setDeliveryBatchSlot(e.target.value)}
                  className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2.5 text-xs font-medium"
                >
                  {deliveryBatches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-[#231710] block mb-1.5">
              {deliveryMethod === 'store_pickup'
                ? 'موعد الاستلام المفضل (اختياري):'
                : 'العنوان بالتفصيل وأقرب علامة مميزة *'}
            </label>
            <input
              type="text"
              required={deliveryMethod !== 'store_pickup'}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={
                deliveryMethod === 'store_pickup'
                  ? 'مثال: الساعة 9 مساءً'
                  : 'الشارع، رقم العمارة، الدور، وأقرب علامة مميزة...'
              }
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none transition"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#231710] block mb-1.5">
              ملاحظات إضافية (اختياري):
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: الاتصال قبل الوصول..."
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs focus:outline-none transition"
            />
          </div>
        </div>
      </div>
    </>
  );
}
