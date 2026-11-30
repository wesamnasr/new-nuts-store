'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import {
  getCityName,
  getCurrencySymbol,
  getResolvedFeatureFlags,
  getSafeImageUrl,
} from '@/lib/defaults';
import { getFreeShippingThresholdForMethod } from '@/lib/egypt-shipping';

export default function CartPage() {
  const {
    cart,
    cartSubtotal,
    discountAmount,
    updateQuantity,
    removeFromCart,
    clearCart,
    storeData,
  } = useStore();

  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const currency = getCurrencySymbol(settings);
  const cityName = getCityName(settings);
  const freeShippingThreshold = settings?.freeShippingThreshold || 300;
  const govFreeThreshold = getFreeShippingThresholdForMethod('governorate_shipping', settings);
  const bandarShippingFee = settings?.bandarShippingCost ?? 20;
  const villagesShippingFee = settings?.villagesShippingCost ?? 25;
  const minOrderVillages = settings?.minOrderVillages || 200;
  const netSubtotal = Math.max(0, cartSubtotal - discountAmount);

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-36 lg:pb-16">
      <div className="bg-[#FFFDF9] border-b border-[#E6DDD0] py-5 sm:py-7 px-4">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-cairo font-bold text-[#9A6836]">
              مراجعة السلة قبل إتمام الطلب
            </span>
            <h1 className="font-cairo text-xl sm:text-2xl font-black text-[#231710] mt-0.5">
              سلة المشتريات ({cart.length})
            </h1>
          </div>

          {cart.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-[#FDF2F0] hover:bg-[#FADFD9] text-[#A8382B] border border-[#F2D6D0] font-cairo font-bold text-xs sm:text-sm cursor-pointer transition"
            >
              <Trash2 className="w-4 h-4" />
              <span>تفريغ السلة</span>
            </button>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 pt-6">
        {cart.length === 0 ? (
          <div className="bg-[#FFFDF9] rounded-card border border-[#E6DDD0] p-10 text-center space-y-4 shadow-subtle">
            <div className="w-14 h-14 rounded-card bg-[#FAF6F0] border border-[#E6DDD0] mx-auto flex items-center justify-center text-[#9A6836]">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <h2 className="font-cairo text-lg font-extrabold text-[#231710]">
              السلة فاضية دلوقتي
            </h2>
            <p className="text-sm text-[#5C493C] max-w-md mx-auto">
              تقدر تتصفح المكسرات المحمّصة والبن والتسالي والعسل الطبيعي وتضيف اللي تحبه بضغطة واحدة.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <Link
                href="/shop"
                className="min-h-[48px] inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-sm px-6 py-2.5 rounded-control shadow-subtle transition"
              >
                <span>تصفح المتجر</span>
                <ArrowLeft className="w-4 h-4" />
              </Link>
              {featureFlags.enableCustomBoxes && (
                <Link
                  href="/build-box"
                  className="min-h-[48px] inline-flex items-center bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] font-cairo font-bold text-sm px-5 py-2.5 rounded-control transition"
                >
                  صمّم بوكس السهرة
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              {cart.map((item) => (
                <div
                  key={item.cartItemId}
                  className="bg-[#FFFDF9] p-4 rounded-card border border-[#E6DDD0] shadow-subtle flex gap-3.5 items-start"
                >
                  <img
                    src={getSafeImageUrl(item.productImage)}
                    alt={item.productName}
                    width={72}
                    height={72}
                    loading="lazy"
                    decoding="async"
                    className="w-[72px] h-[72px] rounded-control object-cover bg-[#F3ECE1] border border-[#E6DDD0] shrink-0"
                  />

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-cairo text-sm sm:text-base font-extrabold text-[#231710] leading-snug">
                          {item.productName}
                        </h3>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          <span className="text-xs bg-[#F3ECE1] text-[#5C493C] font-bold px-2.5 py-0.5 rounded-lg border border-[#E6DDD0]">
                            {item.weightLabel}
                          </span>
                          {item.roastOption && (
                            <span className="text-xs bg-[#F3ECE1] text-[#5C493C] font-bold px-2.5 py-0.5 rounded-lg border border-[#E6DDD0]">
                              {item.roastOption}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeFromCart(item.cartItemId)}
                        aria-label={`حذف ${item.productName}`}
                        title="حذف الصنف"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-control text-[#7A6859] hover:text-[#A8382B] hover:bg-[#FDF2F0] transition cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center border border-[#E6DDD0] rounded-control bg-[#FAF6F0]">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                          aria-label="تقليل الكمية"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#231710] hover:bg-white rounded-r-control cursor-pointer"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="px-3.5 text-sm font-extrabold text-[#231710] tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                          aria-label="زيادة الكمية"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#231710] hover:bg-white rounded-l-control cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="font-cairo text-base sm:text-lg font-black text-[#231710] tabular-nums">
                        {item.unitPrice * item.quantity} {currency}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 bg-[#FFFDF9] rounded-card border border-[#E6DDD0] p-5 space-y-4 shadow-card">
              <h2 className="font-cairo text-base font-black text-[#231710] border-b border-[#EFE7DB] pb-3">
                ملخص السلة والشحن
              </h2>

              <div className="space-y-2 text-sm tabular-nums">
                <div className="flex justify-between text-[#5C493C]">
                  <span>المجموع الفرعي</span>
                  <span className="font-bold text-[#231710]">
                    {cartSubtotal} {currency}
                  </span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-[#2F5D46] font-bold">
                    <span>الخصم</span>
                    <span>
                      - {discountAmount} {currency}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-cairo font-black text-base text-[#231710] pt-2 border-t border-[#EFE7DB]">
                  <span>الإجمالي قبل التوصيل</span>
                  <span>
                    {netSubtotal} {currency}
                  </span>
                </div>
              </div>

              <div className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-control p-3 space-y-1.5 text-xs text-[#5C493C] tabular-nums">
                <div className="flex items-start gap-2">
                  <Truck className="w-4 h-4 text-[#9A6836] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div>
                      <strong className="text-[#231710]">بندر {cityName}:</strong>{' '}
                      {cartSubtotal >= freeShippingThreshold
                        ? 'مجاني'
                        : `${bandarShippingFee} ${currency}`}{' '}
                      (خلال ٣٠–٤٥ دقيقة)
                    </div>
                    {featureFlags.enableVillageBatches && (
                      <div>
                        <strong className="text-[#231710]">قرى المركز (دورتين يومياً):</strong>{' '}
                        {cartSubtotal >= freeShippingThreshold
                          ? 'مجاني'
                          : `${villagesShippingFee} ${currency}`}{' '}
                        • حد أدنى {minOrderVillages} {currency}
                      </div>
                    )}
                    <div>
                      <strong className="text-[#231710]">باقي محافظات مصر:</strong> يبدأ من ٤٥ {currency} (مجاني فوق {govFreeThreshold} {currency})
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-[#2F5D46] font-bold pt-1.5 border-t border-[#EFE7DB]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>الدفع عند الاستلام متاح • طلب كضيف بدون حساب</span>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <Link
                  href="/checkout"
                  className="w-full min-h-[52px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-sm sm:text-base rounded-control flex items-center justify-center gap-2 shadow-subtle transition"
                >
                  <span>إتمام الطلب الآن</span>
                  <ArrowLeft className="w-4 h-4" />
                </Link>
                <Link
                  href="/shop"
                  className="w-full min-h-[46px] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] font-cairo font-bold text-xs sm:text-sm rounded-control flex items-center justify-center transition"
                >
                  إضافة أصناف تانية من المتجر
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
