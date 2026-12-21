'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Coffee,
  Gift,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import {
  getCityName,
  getCurrencySymbol,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getSafeImageUrl,
} from '@/lib/defaults';
import { getFreeShippingThresholdForMethod } from '@/lib/egypt-shipping';
import {
  buildCartWhatsAppUrl,
  getLowestGovernorateShippingFee,
} from '@/lib/cart-whatsapp';
import { calculateVipCashback } from '@/lib/pricing';

export default function CartPage() {
  const {
    cart,
    cartSubtotal,
    discountAmount,
    appliedCoupon,
    applyCouponCode,
    removeCoupon,
    updateQuantity,
    removeFromCart,
    clearCart,
    storeData,
    trackPixelEvent,
  } = useStore();

  const [couponInput, setCouponInput] = useState('');
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const pageContent = getResolvedPageContent(settings);
  const currency = getCurrencySymbol(settings);
  const cityName = getCityName(settings);
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const freeShippingThreshold = settings?.freeShippingThreshold || 300;
  const vipMinThreshold = settings?.vipMinOrderForCashback || 150;
  const govFreeThreshold = getFreeShippingThresholdForMethod('governorate_shipping', settings);
  const bandarShippingFee = settings?.bandarShippingCost ?? 20;
  const villagesShippingFee = settings?.villagesShippingCost ?? 25;
  const minOrderVillages = settings?.minOrderVillages || 200;
  const netSubtotal = Math.max(0, cartSubtotal - discountAmount);
  const remainingForFree = Math.max(0, freeShippingThreshold - cartSubtotal);
  const progressPercent = Math.min(
    100,
    Math.round((cartSubtotal / freeShippingThreshold) * 100)
  );
  const earnedCashback = featureFlags.enableVipWallet
    ? calculateVipCashback(netSubtotal, vipMinThreshold, settings?.vipCashbackPercent ?? 5)
    : 0;

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    const res = applyCouponCode(couponInput);
    setCouponFeedback({
      type: res.success ? 'success' : 'error',
      text: res.message,
    });
    if (res.success) setCouponInput('');
  };

  const lowestGovShippingFee = getLowestGovernorateShippingFee(storeData?.shippingRates);

  const buildWhatsAppOrderLink = () =>
    buildCartWhatsAppUrl({
      cart,
      whatsappNumber: settings?.whatsappNumber,
      storeName,
      currency,
      netSubtotal,
      appliedCouponCode: appliedCoupon?.code,
      discountAmount,
    });

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-28 lg:pb-16">
      <div className="bg-[#FFFDF9] border-b border-[#E6DDD0] py-3.5 sm:py-7 px-3 sm:px-4">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <h1 className="font-cairo text-lg sm:text-2xl font-black text-[#231710]">
            سلة المشتريات ({cart.length})
          </h1>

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

      <div className="max-w-5xl mx-auto px-4 pt-6 space-y-5">
        {cart.length > 0 && (
          <div className="bg-[#FFFDF9] rounded-card border border-[#E6DDD0] p-4 shadow-subtle space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm tabular-nums">
              <div className="flex items-center gap-2 font-cairo font-extrabold text-[#231710]">
                {remainingForFree === 0 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0" />
                    <span className="text-[#2F5D46]">
                      مبروك! التوصيل المحلي المجاني مفعّل على سلتك
                    </span>
                  </>
                ) : (
                  <>
                    <Truck className="w-4 h-4 text-[#9A6836] shrink-0" />
                    <span>
                      أضف بقيمة{' '}
                      <strong className="text-[#9A6836]">
                        {remainingForFree} {currency}
                      </strong>{' '}
                      للحصول على توصيل محلي مجاني
                    </span>
                  </>
                )}
              </div>

              {featureFlags.enableVipWallet && (
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9A6836] bg-[#FAF6F0] border border-[#E6DDD0] px-2.5 py-1 rounded-full">
                  <Wallet className="w-3.5 h-3.5" />
                  <span>
                    {earnedCashback > 0
                      ? `كاش باك متوقع: +${earnedCashback} ${currency}`
                      : `كاش باك ${settings?.vipCashbackPercent ?? 5}% فوق ${vipMinThreshold} ${currency}`}
                  </span>
                </div>
              )}
            </div>
            <div className="w-full h-2 rounded-full bg-[#F3ECE1] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-[#2F5D46] to-[#D4AF37] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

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

                        {/* Partitioned Box Slots Breakdown */}
                        {item.isPartitionedBox && item.partitionedSlots && item.partitionedSlots.length > 0 && (
                          <div className="mt-2 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg p-2 text-[11px] text-[#5C493C] flex items-start gap-1.5">
                            <Gift className="w-3.5 h-3.5 text-[#9A6836] shrink-0 mt-0.5" />
                            <span>
                              أقسام البوكس:{' '}
                              <strong className="text-[#231710]">
                                {item.partitionedSlots.map((s) => s.productName).join(' • ')}
                              </strong>
                            </span>
                          </div>
                        )}

                        {/* Coffee Blend Barista Breakdown */}
                        {item.isCoffeeBlend && item.coffeeBlendSpec && (
                          <div className="mt-2 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg p-2 text-[11px] text-[#5C493C] flex items-start gap-1.5">
                            <Coffee className="w-3.5 h-3.5 text-[#9A6836] shrink-0 mt-0.5" />
                            <span>{item.coffeeBlendSpec.baristaLabel}</span>
                          </div>
                        )}

                        {/* Custom Mix Breakdown */}
                        {item.isCustomMix && item.customBreakdown && item.customBreakdown.length > 0 && (
                          <div className="mt-2 bg-[#FAF6F0] border border-[#E6DDD0] rounded-lg p-2 text-[11px] text-[#5C493C]">
                            المكونات:{' '}
                            {item.customBreakdown
                              .map((b) => `${b.productName} (${b.weightGrams} جم)`)
                              .join(' • ')}
                          </div>
                        )}

                        {/* Gift / Worker Notes */}
                        {item.workerNotes && (
                          <div className="mt-1.5 text-[11px] text-[#9A6836] font-bold">
                            ملاحظة: {item.workerNotes}
                          </div>
                        )}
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

              {/* Coupon Input (Full Parity with CartDrawer) */}
              <div className="space-y-2">
                {appliedCoupon ? (
                  <div className="flex items-center justify-between gap-2 bg-[#EEF5F0] border border-[#D4E8DA] text-[#2F5D46] rounded-control px-3 py-2 text-xs font-bold">
                    <span className="flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5" />
                      <span>كود الخصم مفعّل: {appliedCoupon.code}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        removeCoupon();
                        setCouponFeedback(null);
                      }}
                      className="p-1 hover:bg-[#D4E8DA] rounded cursor-pointer"
                      aria-label="إزالة كود الخصم"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyCoupon} className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="هل لديك كود خصم؟"
                      aria-label="كود الخصم"
                      className="flex-1 min-h-[44px] bg-[#FAF6F0] border border-[#E6DDD0] focus:border-[#231710] rounded-control px-3 py-2 text-xs font-bold text-[#231710] outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 py-2 rounded-control bg-[#F3ECE1] hover:bg-[#E6DDD0] border border-[#E6DDD0] text-[#231710] font-cairo font-extrabold text-xs cursor-pointer transition shrink-0"
                    >
                      تطبيق
                    </button>
                  </form>
                )}
                {couponFeedback && (
                  <p
                    className={`text-xs font-bold ${
                      couponFeedback.type === 'success' ? 'text-[#2F5D46]' : 'text-[#A8382B]'
                    }`}
                  >
                    {couponFeedback.text}
                  </p>
                )}
              </div>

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
                      <strong className="text-[#231710]">باقي محافظات مصر:</strong> يبدأ من{' '}
                      {lowestGovShippingFee} {currency} (مجاني فوق {govFreeThreshold} {currency})
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-[#2F5D46] font-bold pt-1.5 border-t border-[#EFE7DB]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {pageContent.enableCod !== false
                      ? 'الدفع عند الاستلام متاح • طلب بدون تسجيل حساب'
                      : 'طلب سريع بدون تسجيل حساب'}
                  </span>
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
                <a
                  href={buildWhatsAppOrderLink()}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() =>
                    trackPixelEvent('Contact', {
                      source: 'cart_page_whatsapp',
                      value: netSubtotal,
                      currency: 'EGP',
                      num_items: cart.reduce((s, i) => s + i.quantity, 0),
                    })
                  }
                  className="w-full min-h-[46px] bg-[#2F5D46] hover:bg-[#274E3A] text-white font-cairo font-extrabold text-xs sm:text-sm rounded-control flex items-center justify-center gap-2 transition"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>إرسال السلة مباشرة عبر واتساب</span>
                </a>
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
