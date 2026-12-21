'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { stripUiEmojis } from '@/lib/defaults';
import { useCheckoutState } from '@/features/storefront/checkout/useCheckoutState';
import CheckoutOrderSuccessView from '@/features/storefront/checkout/CheckoutOrderSuccessView';
import CheckoutDeliveryStep from '@/features/storefront/checkout/CheckoutDeliveryStep';
import CheckoutPaymentStep from '@/features/storefront/checkout/CheckoutPaymentStep';
import CheckoutSummarySidebar from '@/features/storefront/checkout/CheckoutSummarySidebar';

export default function CheckoutPage() {
  const c = useCheckoutState();

  // Always start /checkout (and post-order success / validation alerts) cleanly at top of viewport
  useEffect(() => {
    if (typeof window === 'undefined') return;
    document.body.style.overflow = '';
    const scrollTopNow = () => {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      } catch {
        window.scrollTo(0, 0);
      }
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    scrollTopNow();
    const raf = window.requestAnimationFrame(scrollTopNow);
    const timer = window.setTimeout(scrollTopNow, 80);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [c.completedOrder, c.errorMsg]);

  if (c.completedOrder) {
    return (
      <CheckoutOrderSuccessView
        completedOrder={c.completedOrder}
        settings={c.settings}
        storeName={c.storeName}
        storeAddress={c.storeAddress}
        currency={c.currency}
        enableVipWallet={c.isVipWalletEnabled}
        showReceiptModal={c.showReceiptModal}
        setShowReceiptModal={c.setShowReceiptModal}
      />
    );
  }

  const paymentOptions = c.enabledPaymentOptions;
  const checkoutTitle =
    stripUiEmojis(c.pageContent.checkoutPageTitle) || 'مراجعة الشحن والدفع';

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-20 lg:pb-16">
      <div className="bg-white border-b border-[#E8E0D5] py-3.5 sm:py-6 px-4 mb-4 sm:mb-6">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
          <h1 className="font-cairo text-lg sm:text-2xl font-bold text-[#231710]">
            {checkoutTitle}
          </h1>
          {c.cart.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710]">
                <span className="w-5 h-5 rounded-full bg-[#231710] text-white text-[11px] flex items-center justify-center">
                  1
                </span>
                <span>الاستلام والعنوان</span>
              </span>
              <span className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710]">
                <span className="w-5 h-5 rounded-full bg-[#231710] text-white text-[11px] flex items-center justify-center">
                  2
                </span>
                <span>الدفع والمحفظة</span>
              </span>
              <span className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710]">
                <span className="w-5 h-5 rounded-full bg-[#231710] text-white text-[11px] flex items-center justify-center">
                  3
                </span>
                <span>تأكيد الطلب</span>
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 space-y-6">
        {c.cart.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-[#E8E0D5] space-y-4">
            <h2 className="font-cairo text-lg font-bold text-[#231710]">
              سلة المشتريات فارغة حالياً
            </h2>
            <div className="flex justify-center gap-2.5 pt-1">
              <Link
                href="/shop"
                className="min-h-[44px] inline-flex items-center bg-[#231710] text-[#FAF6F0] px-5 py-2.5 rounded-xl font-cairo font-bold text-xs"
              >
                تصفح المتجر
              </Link>
              {c.featureFlags.enableCustomBoxes && (
                <Link
                  href="/build-box"
                  className="min-h-[44px] inline-flex items-center bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] px-5 py-2.5 rounded-xl font-cairo font-bold text-xs"
                >
                  {c.featureFlags.boxesModuleLabel || 'صمّم بوكسك'}
                </Link>
              )}
            </div>
          </div>
        ) : (
          <form
            onSubmit={c.handlePlaceOrder}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            <div className="lg:col-span-7 space-y-5">
              <CheckoutDeliveryStep
                cart={c.cart}
                cartSubtotal={c.cartSubtotal}
                currency={c.currency}
                cityName={c.cityName}
                storeAddress={c.storeAddress}
                settings={c.settings}
                products={c.storeData?.products || []}
                categories={c.storeData?.categories}
                enableVipWallet={c.isVipWalletEnabled}
                enableVillageBatches={c.featureFlags.enableVillageBatches}
                freeShippingThreshold={c.freeShippingThreshold}
                governoratesFreeThreshold={c.governoratesFreeThreshold}
                minOrderVillages={c.minOrderVillages}
                isVillageBelowMinimum={c.isVillageBelowMinimum}
                bandarZones={c.bandarZones}
                villageZones={c.villageZones}
                deliveryBatches={c.deliveryBatches}
                governorateRates={c.governorateRates}
                selectedGovRate={c.selectedGovRate}
                resolvedHub={c.resolvedHub}
                errorMsg={c.errorMsg}
                customerName={c.customerName}
                setCustomerName={c.setCustomerName}
                customerPhone={c.customerPhone}
                setCustomerPhone={c.setCustomerPhone}
                customerAltPhone={c.customerAltPhone}
                setCustomerAltPhone={c.setCustomerAltPhone}
                deliveryMethod={c.deliveryMethod}
                setDeliveryMethod={c.setDeliveryMethod}
                selectedGovernorate={c.selectedGovernorate}
                setSelectedGovernorate={c.setSelectedGovernorate}
                bandarZone={c.bandarZone}
                setBandarZone={c.setBandarZone}
                villageName={c.villageName}
                setVillageName={c.setVillageName}
                deliveryBatchSlot={c.deliveryBatchSlot}
                setDeliveryBatchSlot={c.setDeliveryBatchSlot}
                addressArea={c.addressArea}
                setAddressArea={c.setAddressArea}
                addressStreet={c.addressStreet}
                setAddressStreet={c.setAddressStreet}
                addressDetails={c.addressDetails}
                setAddressDetails={c.setAddressDetails}
                address={c.address}
                setAddress={c.setAddress}
                notes={c.notes}
                setNotes={c.setNotes}
                clearCart={c.clearCart}
                updateQuantity={c.updateQuantity}
                removeFromCart={c.removeFromCart}
                addToCart={c.addToCart}
              />

              <CheckoutPaymentStep
                paymentOptions={paymentOptions}
                paymentMethod={c.paymentMethod}
                setPaymentMethod={c.setPaymentMethod}
                enableVipWallet={c.isVipWalletEnabled}
                activeVipMember={c.activeVipMember}
                currency={c.currency}
                useVipWallet={c.useVipWallet}
                setUseVipWallet={c.setUseVipWallet}
                vipPin={c.vipPin}
                setVipPin={c.setVipPin}
                settings={c.settings}
                copiedTransferTarget={c.copiedTransferTarget}
                setCopiedTransferTarget={c.setCopiedTransferTarget}
                paymentReference={c.paymentReference}
                setPaymentReference={c.setPaymentReference}
                paymentReceiptImage={c.paymentReceiptImage}
                setPaymentReceiptImage={c.setPaymentReceiptImage}
                compressingReceipt={c.compressingReceipt}
                setCompressingReceipt={c.setCompressingReceipt}
                setErrorMsg={c.setErrorMsg}
              />
            </div>

            <CheckoutSummarySidebar
              cart={c.cart}
              cartSubtotal={c.cartSubtotal}
              currency={c.currency}
              cityName={c.cityName}
              settings={c.settings}
              products={c.storeData?.products || []}
              categories={c.storeData?.categories}
              deliveryMethod={c.deliveryMethod}
              setDeliveryMethod={c.setDeliveryMethod}
              selectedGovernorate={c.selectedGovernorate}
              shippingCost={c.shippingCost}
              appliedCoupon={c.appliedCoupon}
              discountAmount={c.discountAmount}
              couponInput={c.couponInput}
              setCouponInput={c.setCouponInput}
              couponFeedback={c.couponFeedback}
              setCouponFeedback={c.setCouponFeedback}
              applyCouponCode={c.applyCouponCode}
              removeCoupon={c.removeCoupon}
              taxBreakdown={c.taxBreakdown}
              vipWalletDiscount={c.vipWalletDiscount}
              finalTotal={c.finalTotal}
              expectedCashback={c.expectedCashback}
              minOrderVillages={c.minOrderVillages}
              isVillageBelowMinimum={c.isVillageBelowMinimum}
              submitting={c.submitting}
              clearCart={c.clearCart}
              updateQuantity={c.updateQuantity}
              removeFromCart={c.removeFromCart}
              addToCart={c.addToCart}
            />
          </form>
        )}
      </div>
    </div>
  );
}
