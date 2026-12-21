'use client';

import React from 'react';
import { AlertTriangle, Minus, Plus, Trash2 } from 'lucide-react';
import type {
  CartItem,
  Category,
  Coupon,
  DeliveryMethodType,
  Product,
  WeightVariant,
  StoreSettings,
} from '@/types/store';
import { sortProductsForStorefront } from '@/lib/storefront-order';

interface CheckoutSummarySidebarProps {
  cart: CartItem[];
  cartSubtotal: number;
  currency: string;
  cityName: string;
  settings?: StoreSettings;
  products: Product[];
  categories?: Category[];
  deliveryMethod: DeliveryMethodType;
  setDeliveryMethod: (m: DeliveryMethodType) => void;
  selectedGovernorate: string;
  shippingCost: number;
  appliedCoupon: Coupon | null;
  discountAmount: number;
  couponInput: string;
  setCouponInput: (v: string) => void;
  couponFeedback: { success: boolean; message: string } | null;
  setCouponFeedback: (v: { success: boolean; message: string } | null) => void;
  applyCouponCode: (code: string) => { success: boolean; message: string };
  removeCoupon: () => void;
  taxBreakdown: {
    taxEnabled: boolean;
    taxAmount: number;
    taxRatePercent: number;
    taxInclusive: boolean;
  };
  vipWalletDiscount: number;
  finalTotal: number;
  expectedCashback: number;
  minOrderVillages: number;
  isVillageBelowMinimum: boolean;
  submitting: boolean;
  clearCart: () => void;
  updateQuantity: (cartItemId: string, qty: number) => void;
  removeFromCart: (cartItemId: string) => void;
  addToCart: (product: Product, weight: WeightVariant, roastOption: string, quantity?: number) => void;
}

export default function CheckoutSummarySidebar({
  cart,
  cartSubtotal,
  currency,
  cityName,
  settings,
  products,
  categories,
  deliveryMethod,
  setDeliveryMethod,
  selectedGovernorate,
  shippingCost,
  appliedCoupon,
  discountAmount,
  couponInput,
  setCouponInput,
  couponFeedback,
  setCouponFeedback,
  applyCouponCode,
  removeCoupon,
  taxBreakdown,
  vipWalletDiscount,
  finalTotal,
  expectedCashback,
  minOrderVillages,
  isVillageBelowMinimum,
  submitting,
  clearCart,
  updateQuantity,
  removeFromCart,
  addToCart,
}: CheckoutSummarySidebarProps) {
  return (
    <div className="lg:col-span-5 lg:sticky lg:top-24 bg-white rounded-2xl p-5 sm:p-6 border border-[#E8E0D5] space-y-4">
      <div className="border-b border-[#F0EAE0] pb-3 flex items-center justify-between gap-2">
        <h3 className="font-cairo text-base font-bold text-[#231710] flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-[#231710] text-white text-xs flex items-center justify-center font-bold">
            3
          </span>
          <span>مراجعة وتأكيد الطلب ({cart.length} أصناف)</span>
        </h3>
        <button
          type="button"
          onClick={clearCart}
          className="hidden lg:inline-flex text-[11px] font-bold text-[#B83B2B] hover:underline items-center gap-1 cursor-pointer shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>تفريغ السلة</span>
        </button>
      </div>

      {/* Rendered on Desktop only — Mobile uses collapsible CheckoutMobileCartBar to avoid duplicating items */}
      <div className="hidden lg:block space-y-2.5 max-h-72 overflow-y-auto pr-1">
        {cart.map((item) => (
          <div
            key={item.cartItemId}
            className="flex flex-col gap-2 bg-[#FAF6F0] p-3 rounded-xl border border-[#E8E0D5] text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-cairo font-bold text-[#231710] truncate">
                  {item.productName} × {item.quantity}
                </div>
                <div className="text-[11px] text-[#6E5D4F]">
                  {item.weightLabel}
                  {item.roastOption ? ` • ${item.roastOption}` : ''}
                </div>
                {item.isPartitionedBox && item.partitionedSlots && (
                  <div className="text-[11px] text-[#5C4A3D] mt-0.5">
                    الأقسام: {item.partitionedSlots.map((s) => s.productName).join(' + ')}
                  </div>
                )}
                {item.isCoffeeBlend && item.coffeeBlendSpec && (
                  <div className="text-[11px] text-[#5C4A3D] mt-0.5">
                    {item.coffeeBlendSpec.baristaLabel}
                  </div>
                )}
                {item.isCustomMix && item.customBreakdown && item.customBreakdown.length > 0 && (
                  <div className="text-[11px] text-[#5C4A3D] mt-0.5 space-y-0.5">
                    <span className="block font-medium">مكونات العلبة المشكلة:</span>
                    <div className="text-[11px] text-[#6E5D4F]">
                      {item.customBreakdown
                        .map(
                          (b) =>
                            `${b.productName} (${b.roastOption} • ${b.percentage}% • ${b.weightGrams}جم)`
                        )
                        .join(' + ')}
                    </div>
                  </div>
                )}
              </div>
              <span className="font-bold text-[#231710] shrink-0 tabular-nums">
                {item.unitPrice * item.quantity} {currency}
              </span>
            </div>

            <div className="flex items-center justify-between pt-1.5 border-t border-[#EFE7DB]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                  aria-label="تقليل الكمية"
                  className="w-7 h-7 rounded-lg bg-white border border-[#E8E0D5] flex items-center justify-center text-[#231710] cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-6 text-center font-bold tabular-nums">{item.quantity}</span>
                <button
                  type="button"
                  onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                  aria-label="زيادة الكمية"
                  className="w-7 h-7 rounded-lg bg-white border border-[#E8E0D5] flex items-center justify-center text-[#231710] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => removeFromCart(item.cartItemId)}
                className="text-[11px] font-bold text-[#B83B2B] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>حذف</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Coupon Code Box */}
      <div className="pt-3 border-t border-[#F0EAE0] space-y-2">
        <label className="block text-[11px] font-bold text-[#5C4A3D]">
          لديك كود خصم أو كوبون؟
        </label>
        {appliedCoupon ? (
          <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs">
            <div className="min-w-0">
              <span className="font-mono font-bold text-emerald-900">{appliedCoupon.code}</span>
              <span className="text-emerald-700 mr-1.5">
                (-{discountAmount} {currency})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                removeCoupon();
                setCouponFeedback(null);
              }}
              className="text-[11px] font-bold text-[#B83B2B] hover:underline shrink-0 cursor-pointer"
            >
              إزالة
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              type="text"
              value={couponInput}
              onChange={(e) => {
                setCouponInput(e.target.value);
                if (couponFeedback) setCouponFeedback(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!couponInput.trim()) return;
                  const result = applyCouponCode(couponInput);
                  setCouponFeedback(result);
                  if (result.success) setCouponInput('');
                }
              }}
              placeholder="أدخل كود الخصم إن وُجد"
              className="flex-1 min-w-0 min-h-[44px] bg-[#FAF6F0] border border-[#E6DDD0] focus:border-[#231710] rounded-control px-3.5 py-2 text-sm font-mono font-bold text-[#231710] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!couponInput.trim()) return;
                const result = applyCouponCode(couponInput);
                setCouponFeedback(result);
                if (result.success) setCouponInput('');
              }}
              className="min-h-[44px] px-4 py-2 rounded-control bg-[#F3ECE1] hover:bg-[#E6DDD0] border border-[#E6DDD0] text-[#231710] font-cairo text-xs sm:text-sm font-extrabold shrink-0 cursor-pointer transition"
            >
              تطبيق
            </button>
          </div>
        )}
        {couponFeedback && (
          <p
            className={`text-[11px] font-bold ${
              couponFeedback.success ? 'text-emerald-700' : 'text-[#B83B2B]'
            }`}
          >
            {couponFeedback.message}
          </p>
        )}
      </div>

      {/* Totals */}
      <div className="space-y-2 pt-3 border-t border-[#F0EAE0] text-xs tabular-nums">
        <div className="flex justify-between text-[#6E5D4F]">
          <span>المجموع الفرعي</span>
          <span className="font-bold text-[#231710]">
            {cartSubtotal} {currency}
          </span>
        </div>
        <div className="flex justify-between text-[#6E5D4F]">
          <span>
            خدمة التوصيل (
            {deliveryMethod === 'store_pickup'
              ? 'استلام فرع'
              : deliveryMethod === 'governorate_shipping'
                ? selectedGovernorate
                : cityName}
            )
          </span>
          <span className="font-bold text-[#231710]">
            {shippingCost === 0 ? 'مجاني' : `${shippingCost} ${currency}`}
          </span>
        </div>
        {discountAmount > 0 && (
          <div className="flex justify-between text-[#3B6E4C] font-bold">
            <span>خصم الكوبون</span>
            <span>
              -{discountAmount} {currency}
            </span>
          </div>
        )}
        {taxBreakdown.taxEnabled && taxBreakdown.taxAmount > 0 && (
          <div className="flex justify-between text-[#6E5D4F]">
            <span>
              ضريبة القيمة المضافة ({taxBreakdown.taxRatePercent}%{' '}
              {taxBreakdown.taxInclusive ? 'شاملة' : 'مضافة'})
            </span>
            <span className="font-bold text-[#231710]">
              {taxBreakdown.taxInclusive ? '' : '+'}
              {taxBreakdown.taxAmount} {currency}
            </span>
          </div>
        )}
        {vipWalletDiscount > 0 && (
          <div className="flex justify-between text-[#3B6E4C] font-bold">
            <span>خصم رصيد محفظة VIP</span>
            <span>
              -{vipWalletDiscount} {currency}
            </span>
          </div>
        )}
        <div className="flex justify-between text-base font-cairo font-bold text-[#231710] pt-2.5 border-t border-[#F0EAE0]">
          <span>الإجمالي النهائي</span>
          <span>
            {finalTotal} {currency}
          </span>
        </div>
        {expectedCashback > 0 && (
          <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-2.5 text-xs font-medium text-[#5C4A3D] flex items-center justify-between">
            <span>كاش باك {settings?.vipCashbackPercent ?? 5}% يضاف لمحفظتك</span>
            <span className="text-[#3B6E4C] font-bold">
              +{expectedCashback} {currency}
            </span>
          </div>
        )}
      </div>

      {isVillageBelowMinimum && (
        <div className="bg-amber-50 border border-[#C88A4B]/70 rounded-xl p-3.5 space-y-2.5 text-xs">
          <div className="flex items-start gap-2 font-bold text-[#231710]">
            <AlertTriangle className="w-4 h-4 text-[#9A6836] shrink-0 mt-0.5" />
            <span className="tabular-nums leading-relaxed">
              الحد الأدنى لتوصيل القرى هو {minOrderVillages} {currency} — باقي{' '}
              <strong className="text-[#9A6836]">
                {minOrderVillages - cartSubtotal} {currency}
              </strong>{' '}
              فقط لإكمال الطلب.
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {sortProductsForStorefront(
              products.filter(
                (p) =>
                  (p.inStock || settings?.allowOutOfStockSale !== false) &&
                  p.showOnline !== false &&
                  p.weights?.length > 0
              ),
              categories
            )
              .slice(0, 2)
              .map((quickProd) => {
                const w = quickProd.weights[0];
                return (
                  <button
                    key={quickProd.id}
                    type="button"
                    onClick={() =>
                      addToCart(quickProd, w, quickProd.roastOptions?.[0] || 'محمص مملح', 1)
                    }
                    className="min-h-[38px] bg-white hover:bg-[#231710] hover:text-white text-[#231710] border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition tabular-nums"
                  >
                    + {quickProd.name} ({w.price} {currency})
                  </button>
                );
              })}
            <button
              type="button"
              onClick={() => setDeliveryMethod('bandar_fast')}
              className="min-h-[38px] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#5C493C] border border-[#E6DDD0] rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition"
            >
              تبديل لبندر {cityName}
            </button>
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || isVillageBelowMinimum}
        className={`w-full min-h-[52px] py-3.5 px-5 rounded-control font-cairo font-black text-sm sm:text-[15px] flex items-center justify-center gap-2 transition cursor-pointer shadow-card tabular-nums ${
          submitting || isVillageBelowMinimum
            ? 'bg-[#F3ECE1] text-[#7A6859] border border-[#E6DDD0] cursor-not-allowed'
            : 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
        }`}
      >
        {submitting
          ? 'جاري تسجيل الطلب...'
          : isVillageBelowMinimum
            ? `الحد الأدنى للقرى ${minOrderVillages} ${currency} (باقي ${minOrderVillages - cartSubtotal} ${currency})`
            : `تأكيد الطلب (${finalTotal} ${currency})`}
      </button>
    </div>
  );
}
