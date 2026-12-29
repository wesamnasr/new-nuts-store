'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MapPin, ShoppingBag, Truck } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import type { CartItem, DeliveryMethodType, PaymentMethod } from '@/types/store';
import {
  getCityName,
  getCurrencySymbol,
  getResolvedBandarZones,
  getResolvedDeliveryBatches,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getResolvedVillageZones,
  stripUiEmojis,
} from '@/lib/defaults';
import {
  getFreeShippingThresholdForMethod,
  getGovernorateShippingRates,
  resolveOrderFulfillmentHub,
} from '@/lib/egypt-shipping';
import { calculateVipCashback } from '@/lib/pricing';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import CheckoutDeliveryStep from '@/features/storefront/checkout/CheckoutDeliveryStep';
import CheckoutPaymentStep from '@/features/storefront/checkout/CheckoutPaymentStep';
import CheckoutSummarySidebar from '@/features/storefront/checkout/CheckoutSummarySidebar';

interface CheckoutSectionPreviewProps {
  mode: 'local_delivery' | 'checkout';
}

const SIMULATED_PRESETS = [150, 280, 450, 700] as const;

export default function CheckoutSectionPreview({ mode }: CheckoutSectionPreviewProps) {
  const { storeData } = useStore();
  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const pageContent = getResolvedPageContent(settings);
  const currency = getCurrencySymbol(settings);
  const cityName = getCityName(settings);
  const storeAddress = settings?.address || 'مركز بني مزار — أمام مسجد الزراعيين مباشرة';

  const bandarZones = useMemo(() => getResolvedBandarZones(settings), [settings]);
  const villageZones = useMemo(() => getResolvedVillageZones(settings), [settings]);
  const deliveryBatches = useMemo(() => getResolvedDeliveryBatches(settings), [settings]);
  const governorateRates = useMemo(
    () => getGovernorateShippingRates(storeData?.shippingRates),
    [storeData?.shippingRates]
  );

  const isVipWalletEnabled = featureFlags.enableVipWallet && pageContent.enableVipWallet !== false;

  const enabledPaymentOptions = useMemo(() => {
    const list: Array<{ id: PaymentMethod; label: string }> = [];
    if (pageContent.enableCod !== false) list.push({ id: 'cod', label: 'الدفع نقداً عند الاستلام' });
    if (pageContent.enableVodafoneCash !== false) list.push({ id: 'vodafone_cash', label: 'فودافون كاش' });
    if (pageContent.enableInstapay !== false) list.push({ id: 'instapay', label: 'إنستا باي (InstaPay)' });
    if (isVipWalletEnabled) list.push({ id: 'vip_wallet', label: 'خصم من محفظة VIP' });
    if (list.length === 0) list.push({ id: 'cod', label: 'الدفع نقداً عند الاستلام' });
    return list;
  }, [pageContent.enableCod, pageContent.enableVodafoneCash, pageContent.enableInstapay, isVipWalletEnabled]);

  const [simulatedTotal, setSimulatedTotal] = useState<number>(mode === 'local_delivery' ? 150 : 450);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethodType>(
    mode === 'local_delivery'
      ? featureFlags.enableVillageBatches
        ? 'villages_scheduled'
        : 'bandar_fast'
      : 'governorate_shipping'
  );

  useEffect(() => {
    if (mode === 'local_delivery') {
      setSimulatedTotal(150);
      setDeliveryMethod(featureFlags.enableVillageBatches ? 'villages_scheduled' : 'bandar_fast');
    } else {
      setSimulatedTotal(450);
      setDeliveryMethod('governorate_shipping');
    }
  }, [mode, featureFlags.enableVillageBatches]);

  useEffect(() => {
    if (!featureFlags.enableVillageBatches && deliveryMethod === 'villages_scheduled') {
      setDeliveryMethod('bandar_fast');
    }
  }, [featureFlags.enableVillageBatches, deliveryMethod]);

  const [selectedGovernorate, setSelectedGovernorate] = useState<string>(
    governorateRates[0]?.governorate || 'القاهرة'
  );
  const [bandarZone, setBandarZone] = useState<string>(bandarZones[0] || '');
  const [villageName, setVillageName] = useState<string>(villageZones[0] || '');
  const [deliveryBatchSlot, setDeliveryBatchSlot] = useState<string>(deliveryBatches[0] || '');

  useEffect(() => {
    if (governorateRates.length > 0 && !governorateRates.some((r) => r.governorate === selectedGovernorate)) {
      setSelectedGovernorate(governorateRates[0].governorate);
    }
  }, [governorateRates, selectedGovernorate]);

  useEffect(() => {
    if (bandarZones.length > 0 && !bandarZones.includes(bandarZone)) setBandarZone(bandarZones[0]);
  }, [bandarZones, bandarZone]);

  useEffect(() => {
    if (villageZones.length > 0 && !villageZones.includes(villageName)) setVillageName(villageZones[0]);
  }, [villageZones, villageName]);

  useEffect(() => {
    if (deliveryBatches.length > 0 && !deliveryBatches.includes(deliveryBatchSlot)) {
      setDeliveryBatchSlot(deliveryBatches[0]);
    }
  }, [deliveryBatches, deliveryBatchSlot]);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    () => enabledPaymentOptions[0]?.id || 'cod'
  );
  useEffect(() => {
    if (!enabledPaymentOptions.some((opt) => opt.id === paymentMethod)) {
      setPaymentMethod(enabledPaymentOptions[0]?.id || 'cod');
    }
  }, [enabledPaymentOptions, paymentMethod]);

  const [customerName, setCustomerName] = useState('أحمد محمد حسن');
  const [customerPhone, setCustomerPhone] = useState('01012345678');
  const [customerAltPhone, setCustomerAltPhone] = useState('');
  const [addressArea, setAddressArea] = useState('مدينة نصر');
  const [addressStreet, setAddressStreet] = useState('شارع بورسعيد');
  const [addressDetails, setAddressDetails] = useState('عمارة ١٢ — بجوار محمصة حفصة');
  const [address, setAddress] = useState('شارع بورسعيد — بجوار محمصة حفصة');
  const [notes, setNotes] = useState('');
  const [copiedTransferTarget, setCopiedTransferTarget] = useState(false);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentReceiptImage, setPaymentReceiptImage] = useState<string | null>(null);
  const [compressingReceipt, setCompressingReceipt] = useState(false);
  const [useVipWallet, setUseVipWallet] = useState(false);
  const [vipPin, setVipPin] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [couponFeedback, setCouponFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sampleProduct = useMemo(
    () => (storeData?.products || []).find((p) => p.showOnline !== false) || storeData?.products?.[0],
    [storeData?.products]
  );

  const simulatedCart: CartItem[] = useMemo(() => {
    const productId = sampleProduct?.id || 'preview-prod-1';
    return [
      {
        cartItemId: `${productId}-preview`,
        productId,
        productName: sampleProduct?.name || 'مكسرات مشكلة ملكية',
        productImage: sampleProduct?.image || '/images/products/royal-mix.webp',
        weightId: 'w-250',
        weightLabel: '250 جرام',
        roastOption: sampleProduct?.roastOptions?.[0] || 'محمص مملح',
        unitPrice: simulatedTotal,
        quantity: 1,
      },
    ];
  }, [sampleProduct, simulatedTotal]);

  const cartSubtotal = simulatedTotal;
  const freeShippingThreshold = settings?.freeShippingThreshold ?? 500;
  const governoratesFreeThreshold = getFreeShippingThresholdForMethod('governorate_shipping', settings);
  const minOrderVillages = settings?.minOrderVillages ?? 200;
  const minOnlineOrder = Number(settings?.storefrontMinOnlineOrder ?? 0);

  const selectedGovRate = useMemo(
    () => governorateRates.find((r) => r.governorate === selectedGovernorate) || governorateRates[0],
    [governorateRates, selectedGovernorate]
  );

  const activeFreeThreshold = getFreeShippingThresholdForMethod(deliveryMethod, settings);

  const shippingCost = useMemo(() => {
    if (deliveryMethod === 'store_pickup' || cartSubtotal >= activeFreeThreshold) return 0;
    if (deliveryMethod === 'governorate_shipping') return selectedGovRate?.price ?? 65;
    if (deliveryMethod === 'bandar_fast') return settings?.bandarShippingCost ?? 20;
    if (deliveryMethod === 'villages_scheduled') return settings?.villagesShippingCost ?? 25;
    return 20;
  }, [deliveryMethod, cartSubtotal, activeFreeThreshold, selectedGovRate?.price, settings]);

  const resolvedHub = useMemo(
    () =>
      resolveOrderFulfillmentHub(
        deliveryMethod,
        deliveryMethod === 'governorate_shipping' ? selectedGovernorate : cityName,
        storeData?.shippingRates
      ),
    [deliveryMethod, selectedGovernorate, cityName, storeData?.shippingRates]
  );

  const taxBreakdown = useMemo(
    () => calculateOrderTaxBreakdown(simulatedCart, storeData?.products || [], 0, settings),
    [simulatedCart, storeData?.products, settings]
  );

  const finalTotal = Math.max(
    0,
    Math.round((cartSubtotal + taxBreakdown.totalAddition + shippingCost) * 100) / 100
  );

  const expectedCashback = useMemo(
    () =>
      isVipWalletEnabled
        ? calculateVipCashback(
            cartSubtotal,
            settings?.vipMinOrderForCashback || 150,
            settings?.vipCashbackPercentage || settings?.vipCashbackPercent || 5
          )
        : 0,
    [isVipWalletEnabled, cartSubtotal, settings]
  );

  const isVillageBelowMinimum =
    deliveryMethod === 'villages_scheduled' && cartSubtotal < minOrderVillages;
  const isBelowMinOnlineOrder = minOnlineOrder > 0 && cartSubtotal < minOnlineOrder;
  const checkoutTitle = stripUiEmojis(pageContent.checkoutPageTitle) || 'مراجعة الشحن والدفع';
  const checkoutDesc = stripUiEmojis(pageContent.checkoutPageDesc || '');
  const noop = () => {};

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-14">
      <div className="bg-white border-b border-[#E8E0D5] py-4 px-4 mb-4">
        <div className="max-w-6xl mx-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-cairo text-lg sm:text-2xl font-bold text-[#231710]">
                {mode === 'local_delivery' ? `التوصيل المحلي • ${cityName} والقرى` : checkoutTitle}
              </h1>
              {mode === 'checkout' && checkoutDesc && (
                <p className="text-xs sm:text-sm text-[#5C493C] mt-0.5">{checkoutDesc}</p>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3ECE1] border border-[#E6DDD0] text-xs font-cairo font-bold text-[#9A6836]">
              {mode === 'local_delivery' ? (
                <>
                  <MapPin className="w-3.5 h-3.5" />
                  <span>
                    {bandarZones.length} حي • {villageZones.length} قرية • {deliveryBatches.length} دورة
                  </span>
                </>
              ) : (
                <>
                  <Truck className="w-3.5 h-3.5" />
                  <span>{governorateRates.length} محافظة ومخزنين</span>
                </>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF6F0] border border-[#E6DDD0] rounded-xl px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#231710]">
              <ShoppingBag className="w-4 h-4 text-[#9A6836]" />
              <span>محاكاة سلة العميل لاختبار الحدود والشحن المجاني:</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
              {SIMULATED_PRESETS.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  onClick={() => setSimulatedTotal(amount)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-cairo font-extrabold border transition cursor-pointer ${
                    simulatedTotal === amount
                      ? 'bg-[#D4AF37] text-[#231710] border-[#C39A24]'
                      : 'bg-white text-[#231710] border-[#E6DDD0] hover:border-[#C88A4B]'
                  }`}
                >
                  {amount} {currency}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 space-y-5">
        {isBelowMinOnlineOrder && (
          <div className="bg-amber-50 border border-[#C88A4B] text-[#231710] rounded-xl px-4 py-3 text-xs font-bold tabular-nums">
            تنبيه الحد الأدنى للطلب الأونلاين ({minOnlineOrder} {currency}): السلة المحاكاة ({cartSubtotal}{' '}
            {currency}) أقل من الحد الأدنى المضبوط.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            <CheckoutDeliveryStep
              cart={simulatedCart}
              cartSubtotal={cartSubtotal}
              currency={currency}
              cityName={cityName}
              storeAddress={storeAddress}
              settings={settings}
              products={storeData?.products || []}
              categories={storeData?.categories}
              enableVipWallet={isVipWalletEnabled}
              enableVillageBatches={featureFlags.enableVillageBatches}
              freeShippingThreshold={freeShippingThreshold}
              governoratesFreeThreshold={governoratesFreeThreshold}
              minOrderVillages={minOrderVillages}
              isVillageBelowMinimum={isVillageBelowMinimum}
              bandarZones={bandarZones}
              villageZones={villageZones}
              deliveryBatches={deliveryBatches}
              governorateRates={governorateRates}
              selectedGovRate={selectedGovRate}
              resolvedHub={resolvedHub}
              errorMsg={errorMsg}
              customerName={customerName}
              setCustomerName={setCustomerName}
              customerPhone={customerPhone}
              setCustomerPhone={setCustomerPhone}
              customerAltPhone={customerAltPhone}
              setCustomerAltPhone={setCustomerAltPhone}
              deliveryMethod={deliveryMethod}
              setDeliveryMethod={setDeliveryMethod}
              selectedGovernorate={selectedGovernorate}
              setSelectedGovernorate={setSelectedGovernorate}
              bandarZone={bandarZone}
              setBandarZone={setBandarZone}
              villageName={villageName}
              setVillageName={setVillageName}
              deliveryBatchSlot={deliveryBatchSlot}
              setDeliveryBatchSlot={setDeliveryBatchSlot}
              addressArea={addressArea}
              setAddressArea={setAddressArea}
              addressStreet={addressStreet}
              setAddressStreet={setAddressStreet}
              addressDetails={addressDetails}
              setAddressDetails={setAddressDetails}
              address={address}
              setAddress={setAddress}
              notes={notes}
              setNotes={setNotes}
              clearCart={noop}
              updateQuantity={noop}
              removeFromCart={noop}
              addToCart={noop}
            />

            {mode === 'checkout' && (
              <>
                <CheckoutPaymentStep
                  paymentOptions={enabledPaymentOptions}
                  paymentMethod={paymentMethod}
                  setPaymentMethod={setPaymentMethod}
                  enableVipWallet={isVipWalletEnabled}
                  activeVipMember={null}
                  currency={currency}
                  useVipWallet={useVipWallet}
                  setUseVipWallet={setUseVipWallet}
                  vipPin={vipPin}
                  setVipPin={setVipPin}
                  settings={settings}
                  copiedTransferTarget={copiedTransferTarget}
                  setCopiedTransferTarget={setCopiedTransferTarget}
                  paymentReference={paymentReference}
                  setPaymentReference={setPaymentReference}
                  paymentReceiptImage={paymentReceiptImage}
                  setPaymentReceiptImage={setPaymentReceiptImage}
                  compressingReceipt={compressingReceipt}
                  setCompressingReceipt={setCompressingReceipt}
                  setErrorMsg={setErrorMsg}
                />

                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E8E0D5] space-y-2">
                  <div className="flex items-center gap-2 text-xs font-cairo font-extrabold text-[#2F5D46]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>معاينة رسالة تأكيد الطلب بعد الإتمام</span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#5C493C] bg-[#FAF6F0] border border-[#E6DDD0] rounded-xl p-3 leading-relaxed">
                    {stripUiEmojis(settings?.storefrontCheckoutSuccessNote || '') ||
                      'تم استلام طلبك بنجاح! سنتواصل معك لتأكيد موعد التوصيل.'}
                  </p>
                </div>
              </>
            )}
          </div>

          <CheckoutSummarySidebar
            cart={simulatedCart}
            cartSubtotal={cartSubtotal}
            currency={currency}
            cityName={cityName}
            settings={settings}
            products={storeData?.products || []}
            categories={storeData?.categories}
            deliveryMethod={deliveryMethod}
            setDeliveryMethod={setDeliveryMethod}
            selectedGovernorate={selectedGovernorate}
            shippingCost={shippingCost}
            appliedCoupon={null}
            discountAmount={0}
            couponInput={couponInput}
            setCouponInput={setCouponInput}
            couponFeedback={couponFeedback}
            setCouponFeedback={setCouponFeedback}
            applyCouponCode={() => ({
              success: false,
              message: 'معاينة الكوبون متاحة في الموقع المباشر',
            })}
            removeCoupon={noop}
            taxBreakdown={taxBreakdown}
            vipWalletDiscount={0}
            finalTotal={finalTotal}
            expectedCashback={expectedCashback}
            minOrderVillages={minOrderVillages}
            isVillageBelowMinimum={isVillageBelowMinimum}
            submitting={false}
            clearCart={noop}
            updateQuantity={noop}
            removeFromCart={noop}
            addToCart={noop}
          />
        </div>
      </div>
    </div>
  );
}
