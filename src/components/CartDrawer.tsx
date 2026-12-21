'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  X,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Truck,
  Tag,
  ArrowLeft,
  CheckCircle2,
  MessageCircle,
  Coffee,
  Gift,
  Wallet,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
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
import CartFreeShippingUpsellStrip from '@/components/cart/CartFreeShippingUpsellStrip';

export default function CartDrawer() {
  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    cartSubtotal,
    appliedCoupon,
    applyCouponCode,
    removeCoupon,
    discountAmount,
    storeData,
    trackPixelEvent,
  } = useStore();

  const pathname = usePathname();
  const [couponInput, setCouponInput] = useState('');
  const [showCouponForm, setShowCouponForm] = useState(false);
  const [showShippingDetails, setShowShippingDetails] = useState(false);
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setIsCartOpen(false, true);
    if (typeof document !== 'undefined' && document.body.style.overflow === 'hidden') {
      document.body.style.overflow = '';
    }
  }, [pathname, setIsCartOpen]);

  useEffect(() => {
    if (!isCartOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCartOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isCartOpen, setIsCartOpen]);

  if (!isCartOpen) return null;

  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const pageContent = getResolvedPageContent(settings);
  const currency = getCurrencySymbol(settings);
  const cityName = getCityName(settings);
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const vipMinThreshold = settings?.vipMinOrderForCashback || 150;
  const freeShippingThreshold = settings?.freeShippingThreshold || 300;
  const govFreeThreshold = getFreeShippingThresholdForMethod('governorate_shipping', settings);
  const bandarShippingFee = settings?.bandarShippingCost ?? 20;
  const villagesShippingFee = settings?.villagesShippingCost ?? 25;
  const minOrderVillages = settings?.minOrderVillages || 200;
  const netSubtotal = Math.max(0, cartSubtotal - discountAmount);

  const remainingForVip = Math.max(0, vipMinThreshold - cartSubtotal);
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
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="سلة المشتريات"
      className="fixed inset-0 z-50 overflow-hidden bg-[#1A110B]/45 backdrop-blur-sm flex justify-end"
    >
      <div
        className="fixed inset-0"
        onClick={() => setIsCartOpen(false)}
        aria-hidden="true"
      />

      <div className="storefront-drawer-enter relative z-10 w-full sm:max-w-md bg-[#FAF6F0] h-full shadow-2xl flex flex-col justify-between border-r border-[#E6DDD0]">
        {/* Clean Light Drawer Header */}
        <div className="p-4 bg-[#FFFDF9] border-b border-[#E6DDD0] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-control bg-[#F3ECE1] border border-[#E6DDD0] text-[#231710] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-cairo text-base font-black text-[#231710]">
                سلة المشتريات
              </h2>
              <p className="text-xs text-[#5C493C]">
                {cart.length === 0
                  ? 'السلة فارغة حالياً'
                  : `${cart.length} أصناف في السلة`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="min-h-[40px] px-2.5 rounded-control text-xs font-cairo font-bold text-[#A8382B] hover:bg-[#FDF2F0] border border-transparent hover:border-[#F2D6D0] transition cursor-pointer"
              >
                تفريغ السلة
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsCartOpen(false)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-control text-[#5C493C] hover:bg-[#F3ECE1] border border-transparent hover:border-[#E6DDD0] transition cursor-pointer"
              aria-label="إغلاق السلة"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Calm Shipping & Cashback Progress Strip */}
        {cart.length > 0 && (
          <div className="bg-[#FFFDF9] px-4 py-3 border-b border-[#E6DDD0] space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              {featureFlags.enableVipWallet && remainingForVip > 0 ? (
                <span className="text-[#5C493C] flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-[#9A6836]" />
                  <span>
                    أضف <strong className="text-[#231710] tabular-nums">{remainingForVip} {currency}</strong> للحصول على {settings?.vipCashbackPercent ?? 5}% كاش باك VIP
                  </span>
                </span>
              ) : remainingForFree > 0 ? (
                <span className="text-[#5C493C] flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-[#2F5D46]" />
                  <span>
                    أضف <strong className="text-[#231710] tabular-nums">{remainingForFree} {currency}</strong> للتوصيل المجاني
                  </span>
                </span>
              ) : (
                <span className="text-[#2F5D46] flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    مؤهل للتوصيل المجاني
                    {earnedCashback > 0 ? ` + كاش باك +${earnedCashback} ${currency}` : ''}
                  </span>
                </span>
              )}
              <span className="text-[#5C493C] tabular-nums text-xs font-bold">{progressPercent}%</span>
            </div>
            <div className="w-full h-2 bg-[#F3ECE1] rounded-full overflow-hidden border border-[#E6DDD0]">
              <div
                className="h-full bg-gradient-to-l from-[#D4AF37] to-[#231710] transition-all duration-500 rounded-full"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {cart.length === 0 ? (
            <div className="text-center py-14 space-y-4">
              <div className="w-14 h-14 rounded-card bg-[#FFFDF9] border border-[#E6DDD0] mx-auto flex items-center justify-center text-[#9A6836]">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-cairo text-base font-extrabold text-[#231710]">
                  سلة المشتريات فارغة
                </h3>
                <p className="text-sm text-[#5C493C] max-w-xs mx-auto leading-relaxed">
                  تصفح المنتجات والعروض المتاحة في المتجر وأضفها للسلة بضغطة واحدة.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <Link
                  href="/shop"
                  onClick={() => setIsCartOpen(false)}
                  className="min-h-[46px] inline-flex items-center justify-center bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] px-5 py-2.5 rounded-control font-cairo text-sm font-black transition shadow-subtle"
                >
                  تصفح المتجر
                </Link>
                {featureFlags.enableCustomBoxes && (
                  <Link
                    href="/build-box"
                    onClick={() => setIsCartOpen(false)}
                    className="min-h-[46px] inline-flex items-center justify-center bg-[#FFFDF9] border border-[#E6DDD0] text-[#231710] px-5 py-2.5 rounded-control font-cairo text-sm font-bold hover:bg-[#F3ECE1] transition"
                  >
                    {featureFlags.boxesModuleLabel || 'صمّم بوكسك'}
                  </Link>
                )}
              </div>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.cartItemId}
                className="bg-[#FFFDF9] p-3.5 rounded-card border border-[#E6DDD0] shadow-subtle space-y-2.5"
              >
                <div className="flex gap-3">
                  <div className="w-16 h-16 shrink-0">
                    <img
                      src={getSafeImageUrl(item.productImage)}
                      alt={item.productName}
                      loading="lazy"
                      decoding="async"
                      className="w-16 h-16 rounded-control object-cover bg-[#F3ECE1] border border-[#E6DDD0]"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-cairo text-sm font-extrabold text-[#231710] leading-snug">
                        {item.productName}
                      </h4>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.cartItemId)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#7A6859] hover:text-[#A8382B] hover:bg-[#FDF2F0] transition cursor-pointer shrink-0"
                        title="حذف"
                        aria-label={`حذف ${item.productName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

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

                    {item.workerNotes && (
                      <p className="text-xs text-[#5C493C] mt-1.5 bg-[#FAF6F0] px-2.5 py-1.5 rounded-lg border border-[#E6DDD0]">
                        ملاحظة: {item.workerNotes}
                      </p>
                    )}

                    <div className="flex items-center justify-between mt-3">
                      <div className="flex items-center border border-[#E6DDD0] rounded-control bg-[#FAF6F0]">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#231710] hover:bg-white rounded-r-control transition cursor-pointer"
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-sm font-extrabold text-[#231710] tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#231710] hover:bg-white rounded-l-control transition cursor-pointer"
                          aria-label="زيادة الكمية"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="text-right tabular-nums">
                        <div className="font-cairo text-base font-black text-[#231710]">
                          {item.unitPrice * item.quantity} {currency}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Partitioned Box Slots Breakdown */}
                {item.isPartitionedBox &&
                  item.partitionedSlots &&
                  item.partitionedSlots.length > 0 && (
                    <div className="pt-2.5 border-t border-[#EFE7DB] space-y-1.5">
                      <div className="text-xs font-bold text-[#5C493C] flex items-center gap-1.5">
                        <Gift className="w-3.5 h-3.5 text-[#9A6836]" />
                        <span>أقسام البوكس ({item.partitionedSlots.length}):</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {item.partitionedSlots.map((slot, sIdx) => (
                          <div
                            key={sIdx}
                            className="text-xs bg-[#FAF6F0] px-2.5 py-1.5 rounded-lg border border-[#E6DDD0] truncate text-[#231710]"
                          >
                            <span className="text-[#9A6836] font-bold">#{slot.slotIndex}:</span>{' '}
                            {slot.productName} ({slot.roastOption})
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Custom Coffee Blend Spec Breakdown */}
                {item.isCoffeeBlend && item.coffeeBlendSpec && (
                  <div className="pt-2.5 border-t border-[#EFE7DB] bg-[#FAF6F0] rounded-xl p-2.5 space-y-1 border">
                    <div className="text-xs font-bold text-[#231710] flex items-center gap-1.5">
                      <Coffee className="w-3.5 h-3.5 text-[#9A6836]" />
                      <span>تفاصيل التوليفة:</span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#5C493C]">
                      {item.coffeeBlendSpec.baristaLabel}
                    </p>
                  </div>
                )}

                {/* Custom Percentage Mix Breakdown */}
                {item.isCustomMix && item.customBreakdown && item.customBreakdown.length > 0 && (
                  <div className="pt-2.5 border-t border-[#EFE7DB] space-y-1.5">
                    <div className="text-xs font-bold text-[#5C493C]">
                      مكونات العلبة المشكلة:
                    </div>
                    <div className="space-y-1">
                      {item.customBreakdown.map((portion, pIdx) => (
                        <div
                          key={pIdx}
                          className="flex items-center justify-between text-xs bg-[#FAF6F0] px-2.5 py-1.5 rounded-lg border border-[#E6DDD0]"
                        >
                          <span className="truncate text-[#231710]">
                            {portion.productName} ({portion.roastOption})
                          </span>
                          <span className="font-bold text-[#231710] tabular-nums shrink-0 mr-2">
                            {portion.percentage}% ({portion.weightGrams}جم)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}

          {cart.length > 0 && remainingForFree > 0 && (
            <CartFreeShippingUpsellStrip
              cart={cart}
              products={storeData?.products || []}
              categories={storeData?.categories}
              remainingForFree={remainingForFree}
              currency={currency}
              onAdd={addToCart}
            />
          )}
        </div>

        {/* Drawer Footer: Compact Collapsible Coupon & Shipping + Royal Gold Checkout CTA */}
        {cart.length > 0 && (
          <div className="p-3.5 sm:p-4 bg-[#FFFDF9] border-t border-[#E6DDD0] space-y-2.5 pb-safe-bottom">
            {/* Compact Coupon Trigger / Applied Banner */}
            <div className="space-y-1.5">
              {appliedCoupon ? (
                <div className="bg-[#EEF5F0] border border-[#D4E8DA] rounded-control px-2.5 py-2 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 text-[#2F5D46] font-bold">
                    <Tag className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      كود الخصم: <strong>{appliedCoupon.code}</strong> (-{discountAmount} {currency})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={removeCoupon}
                    className="min-h-[32px] px-2 text-[#A8382B] font-bold hover:underline cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              ) : showCouponForm ? (
                <form onSubmit={handleApplyCoupon} className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="أدخل كود الخصم..."
                    className="flex-1 min-h-[40px] text-xs sm:text-sm border border-[#E6DDD0] bg-[#FAF6F0] rounded-control px-3 py-1.5 focus:outline-none focus:border-[#231710]"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] bg-[#F3ECE1] hover:bg-[#E6DDD0] border border-[#E6DDD0] text-[#231710] font-cairo font-extrabold text-xs px-3.5 py-1.5 rounded-control transition cursor-pointer shrink-0"
                  >
                    تطبيق
                  </button>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowCouponForm(true)}
                    className="inline-flex items-center gap-1.5 font-cairo font-bold text-[#9A6836] hover:text-[#231710] transition cursor-pointer py-0.5"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>لديك كود خصم؟</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowShippingDetails((v) => !v)}
                    aria-expanded={showShippingDetails}
                    className="inline-flex items-center gap-1 font-cairo font-bold text-[#5C493C] hover:text-[#231710] transition cursor-pointer py-0.5"
                  >
                    <Truck className="w-3.5 h-3.5 text-[#9A6836]" />
                    <span>تفاصيل الشحن</span>
                    {showShippingDetails ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
              {couponFeedback && !appliedCoupon && (
                <p
                  className={`text-xs font-semibold ${
                    couponFeedback.type === 'success' ? 'text-[#2F5D46]' : 'text-[#A8382B]'
                  }`}
                >
                  {couponFeedback.text}
                </p>
              )}
            </div>

            {/* Collapsible Shipping & COD Breakdown (expanded on tap so cart items stay spacious) */}
            {showShippingDetails && (
              <div className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-control p-2.5 space-y-1.5 text-[11.5px] text-[#5C493C]">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 tabular-nums leading-snug">
                    <div>
                      <strong className="text-[#231710]">بندر {cityName}:</strong>{' '}
                      {cartSubtotal >= freeShippingThreshold
                        ? 'مجاني'
                        : `${bandarShippingFee} ${currency}`}{' '}
                      (خلال ٣٠–٤٥ دقيقة)
                    </div>
                    {featureFlags.enableVillageBatches && (
                      <div>
                        <strong className="text-[#231710]">قرى المركز:</strong>{' '}
                        {cartSubtotal >= freeShippingThreshold
                          ? 'مجاني'
                          : `${villagesShippingFee} ${currency}`}{' '}
                        • حد أدنى {minOrderVillages} {currency}
                      </div>
                    )}
                    <div>
                      <strong className="text-[#231710]">شحن المحافظات:</strong> مراكز المنيا من{' '}
                      {getLowestGovernorateShippingFee(storeData?.shippingRates)} {currency} • القاهرة والجيزة 50 {currency} (مجاني فوق {govFreeThreshold} {currency})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowShippingDetails(false)}
                    aria-label="إخفاء تفاصيل الشحن"
                    className="text-[11px] font-bold text-[#9A6836] hover:text-[#231710] shrink-0 cursor-pointer"
                  >
                    إخفاء
                  </button>
                </div>
                <div className="flex items-center gap-1.5 text-[#2F5D46] font-bold pt-1 border-t border-[#EFE7DB]">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {pageContent.enableCod !== false
                      ? 'الدفع عند الاستلام متاح • طلب بدون تسجيل حساب'
                      : 'طلب سريع بدون تسجيل حساب'}
                  </span>
                </div>
              </div>
            )}

            {/* Compact Totals Summary */}
            <div className="space-y-1 text-xs sm:text-sm border-t border-[#EFE7DB] pt-2.5 tabular-nums">
              {(discountAmount > 0 || earnedCashback > 0) && (
                <div className="flex justify-between text-[#5C493C]">
                  <span>المجموع الفرعي</span>
                  <span className="font-bold text-[#231710]">{cartSubtotal} {currency}</span>
                </div>
              )}
              {discountAmount > 0 && (
                <div className="flex justify-between text-[#2F5D46] font-bold">
                  <span>الخصم</span>
                  <span>- {discountAmount} {currency}</span>
                </div>
              )}
              {earnedCashback > 0 && (
                <div className="flex justify-between text-[#9A6836] font-semibold text-xs">
                  <span>كاش باك محفظة VIP ({settings?.vipCashbackPercent ?? 5}%)</span>
                  <span>+ {earnedCashback} {currency}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline text-[#231710] font-cairo font-black text-base pt-1">
                <span>الإجمالي قبل التوصيل</span>
                <span>{netSubtotal} {currency}</span>
              </div>
              {!showShippingDetails && (
                <div className="flex items-center justify-between text-[11px] text-[#5C493C]">
                  <span>
                    توصيل {cityName}:{' '}
                    <strong className="text-[#231710]">
                      {cartSubtotal >= freeShippingThreshold
                        ? 'مجاني'
                        : `${bandarShippingFee} ${currency}`}
                    </strong>
                    {' '}• محافظات من {getLowestGovernorateShippingFee(storeData?.shippingRates)} {currency}
                  </span>
                  {(appliedCoupon || showCouponForm) && (
                    <button
                      type="button"
                      onClick={() => setShowShippingDetails(true)}
                      className="text-[#9A6836] font-bold hover:underline cursor-pointer shrink-0 mr-1"
                    >
                      التفاصيل
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2">
              <Link
                href="/checkout"
                onClick={() => {
                  if (typeof document !== 'undefined') {
                    document.body.style.overflow = '';
                  }
                  setIsCartOpen(false, true);
                }}
                className="w-full min-h-[44px] sm:min-h-[50px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] py-2.5 px-4 rounded-control font-cairo font-black text-sm sm:text-[15px] flex items-center justify-center gap-2 transition shadow-subtle"
              >
                <span>إتمام الطلب</span>
                <ArrowLeft className="w-4 h-4" />
              </Link>

              <a
                href={buildCartWhatsAppUrl({
                  cart,
                  whatsappNumber: settings?.whatsappNumber,
                  storeName,
                  currency,
                  netSubtotal,
                  appliedCouponCode: appliedCoupon?.code,
                  discountAmount,
                })}
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackPixelEvent('Contact', {
                    source: 'cart_drawer_whatsapp',
                    value: netSubtotal,
                    currency: 'EGP',
                    num_items: cart.reduce((s, i) => s + i.quantity, 0),
                  })
                }
                className="w-full min-h-[40px] sm:min-h-[44px] bg-[#FFFDF9] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] py-2 px-3 rounded-control font-cairo font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition"
              >
                <MessageCircle className="w-4 h-4 text-[#2F5D46]" />
                <span>طلب سريع عبر واتساب</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
