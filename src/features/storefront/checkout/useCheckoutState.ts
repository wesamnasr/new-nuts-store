'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@/context/StoreContext';
import type { DeliveryMethodType, Order, PaymentMethod } from '@/types/store';
import { validateEgyptianPhone } from '@/lib/validation';
import {
  getCityName,
  getCurrencySymbol,
  getResolvedBandarZones,
  getResolvedDeliveryBatches,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getResolvedVillageZones,
} from '@/lib/defaults';
import { calculateVipCashback } from '@/lib/pricing';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import {
  getFreeShippingThresholdForMethod,
  getGovernorateShippingRates,
  resolveOrderFulfillmentHub,
} from '@/lib/egypt-shipping';
import { readBrowserCookie } from '@/components/MarketingPixels';
import {
  readSavedAdAttribution,
  resolveMetaFbcValue,
} from '@/lib/ad-attribution';

export function useCheckoutState() {
  const {
    cart,
    cartSubtotal,
    addToCart,
    updateQuantity,
    removeFromCart,
    appliedCoupon,
    applyCouponCode,
    removeCoupon,
    discountAmount,
    clearCart,
    storeData,
    activeVipMember,
    setActiveVipPhone,
    refreshStore,
    trackPixelEvent,
  } = useStore();

  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const pageContent = getResolvedPageContent(settings);
  const isVipWalletEnabled =
    featureFlags.enableVipWallet && pageContent.enableVipWallet !== false;
  const enabledPaymentOptions = useMemo(() => {
    const list: Array<{ id: PaymentMethod; label: string }> = [];
    if (pageContent.enableCod !== false) {
      list.push({ id: 'cod', label: 'الدفع نقداً عند الاستلام' });
    }
    if (pageContent.enableVodafoneCash !== false) {
      list.push({ id: 'vodafone_cash', label: 'فودافون كاش' });
    }
    if (pageContent.enableInstapay !== false) {
      list.push({ id: 'instapay', label: 'إنستا باي (InstaPay)' });
    }
    if (isVipWalletEnabled) {
      list.push({ id: 'vip_wallet', label: 'خصم من محفظة VIP' });
    }
    if (list.length === 0) {
      list.push({ id: 'cod', label: 'الدفع نقداً عند الاستلام' });
    }
    return list;
  }, [
    pageContent.enableCod,
    pageContent.enableVodafoneCash,
    pageContent.enableInstapay,
    isVipWalletEnabled,
  ]);
  const currency = getCurrencySymbol(settings);
  const cityName = getCityName(settings);
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const storeAddress = settings?.address || 'مركز بني مزار — أمام مسجد الزراعيين مباشرة';
  const bandarZones = useMemo(() => getResolvedBandarZones(settings), [settings]);
  const villageZones = useMemo(() => getResolvedVillageZones(settings), [settings]);
  const deliveryBatches = useMemo(() => getResolvedDeliveryBatches(settings), [settings]);
  const governorateRates = useMemo(
    () => getGovernorateShippingRates(storeData?.shippingRates),
    [storeData?.shippingRates]
  );

  const freeShippingThreshold = settings?.freeShippingThreshold || 300;
  const governoratesFreeThreshold = getFreeShippingThresholdForMethod(
    'governorate_shipping',
    settings
  );
  const minOrderVillages = settings?.minOrderVillages || 200;

  const [customerName, setCustomerName] = useState(activeVipMember?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(activeVipMember?.phone || '');
  const [customerAltPhone, setCustomerAltPhone] = useState('');

  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethodType>('bandar_fast');
  const [selectedGovernorate, setSelectedGovernorate] = useState<string>(
    governorateRates[0]?.governorate || 'القاهرة'
  );
  const [bandarZone, setBandarZone] = useState<string>(bandarZones[0] || '');
  const [villageName, setVillageName] = useState<string>(villageZones[0] || '');
  const [deliveryBatchSlot, setDeliveryBatchSlot] = useState<string>(deliveryBatches[0] || '');
  const [addressArea, setAddressArea] = useState('');
  const [addressStreet, setAddressStreet] = useState('');
  const [addressDetails, setAddressDetails] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (
      governorateRates.length > 0 &&
      !governorateRates.some((r) => r.governorate === selectedGovernorate)
    ) {
      setSelectedGovernorate(governorateRates[0].governorate);
    }
  }, [governorateRates, selectedGovernorate]);

  useEffect(() => {
    if (bandarZones.length > 0 && !bandarZones.includes(bandarZone)) {
      setBandarZone(bandarZones[0]);
    }
  }, [bandarZones, bandarZone]);

  useEffect(() => {
    if (villageZones.length > 0 && !villageZones.includes(villageName)) {
      setVillageName(villageZones[0]);
    }
  }, [villageZones, villageName]);

  useEffect(() => {
    if (deliveryBatches.length > 0 && !deliveryBatches.includes(deliveryBatchSlot)) {
      setDeliveryBatchSlot(deliveryBatches[0]);
    }
  }, [deliveryBatches, deliveryBatchSlot]);

  useEffect(() => {
    if (!featureFlags.enableVillageBatches && deliveryMethod === 'villages_scheduled') {
      setDeliveryMethod('bandar_fast');
    }
  }, [featureFlags.enableVillageBatches, deliveryMethod]);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    () => enabledPaymentOptions[0]?.id || 'cod'
  );
  useEffect(() => {
    if (!enabledPaymentOptions.some((opt) => opt.id === paymentMethod)) {
      setPaymentMethod(enabledPaymentOptions[0]?.id || 'cod');
    }
  }, [enabledPaymentOptions, paymentMethod]);
  const [paymentReference, setPaymentReference] = useState('');
  const [copiedTransferTarget, setCopiedTransferTarget] = useState(false);
  const [paymentReceiptImage, setPaymentReceiptImage] = useState<string | null>(null);
  const [compressingReceipt, setCompressingReceipt] = useState(false);
  const [useVipWallet, setUseVipWallet] = useState<boolean>(false);
  const [vipPin, setVipPin] = useState<string>('');

  const [couponInput, setCouponInput] = useState('');
  const [couponFeedback, setCouponFeedback] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const submittingOrderRef = useRef(false);
  const initiatedCheckoutRef = useRef(false);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initiatedCheckoutRef.current || cart.length === 0) return;
    initiatedCheckoutRef.current = true;
    trackPixelEvent('InitiateCheckout', {
      value: Math.max(0, cartSubtotal - discountAmount),
      currency: 'EGP',
      content_ids: cart.map((i) => i.productId),
      content_type: 'product',
      num_items: cart.reduce((s, i) => s + i.quantity, 0),
    });
  }, [cart, cartSubtotal, discountAmount, trackPixelEvent]);

  useEffect(() => {
    const clean = customerPhone.replace(/\D/g, '');
    if (clean.length === 11 && isVipWalletEnabled) {
      setActiveVipPhone(clean);
    }
  }, [customerPhone, setActiveVipPhone, isVipWalletEnabled]);

  const selectedGovRate = useMemo(
    () =>
      governorateRates.find((r) => r.governorate === selectedGovernorate) || governorateRates[0],
    [governorateRates, selectedGovernorate]
  );

  const activeFreeShippingThreshold = getFreeShippingThresholdForMethod(deliveryMethod, settings);

  const shippingCost = useMemo(() => {
    if (deliveryMethod === 'store_pickup') return 0;
    if (cartSubtotal >= activeFreeShippingThreshold) return 0;
    if (deliveryMethod === 'governorate_shipping') return selectedGovRate?.price ?? 65;
    if (deliveryMethod === 'bandar_fast') return settings?.bandarShippingCost ?? 20;
    if (deliveryMethod === 'villages_scheduled') return settings?.villagesShippingCost ?? 25;
    return 20;
  }, [
    deliveryMethod,
    cartSubtotal,
    activeFreeShippingThreshold,
    selectedGovRate?.price,
    settings,
  ]);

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
    () =>
      calculateOrderTaxBreakdown(cart, storeData?.products || [], discountAmount, settings),
    [cart, storeData?.products, discountAmount, settings]
  );

  const totalBeforeWallet = Math.max(
    0,
    Math.round((cartSubtotal - discountAmount + taxBreakdown.totalAddition + shippingCost) * 100) /
      100
  );

  const vipWalletDiscount = useMemo(() => {
    if (
      isVipWalletEnabled &&
      (useVipWallet || paymentMethod === 'vip_wallet') &&
      activeVipMember &&
      activeVipMember.pointsBalance > 0
    ) {
      return Math.min(activeVipMember.pointsBalance, totalBeforeWallet);
    }
    return 0;
  }, [isVipWalletEnabled, useVipWallet, paymentMethod, activeVipMember, totalBeforeWallet]);

  const finalTotal = Math.max(
    0,
    Math.round((totalBeforeWallet - vipWalletDiscount) * 100) / 100
  );

  const expectedCashback = useMemo(
    () =>
      isVipWalletEnabled
        ? calculateVipCashback(
            Math.max(0, cartSubtotal - discountAmount),
            settings?.vipMinOrderForCashback || 150,
            settings?.vipCashbackPercentage || settings?.vipCashbackPercent || 5
          )
        : 0,
    [isVipWalletEnabled, cartSubtotal, discountAmount, settings]
  );

  const isVillageBelowMinimum =
    deliveryMethod === 'villages_scheduled' && cartSubtotal < minOrderVillages;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingOrderRef.current) return;
    setErrorMsg(null);

    const resolvedArea =
      deliveryMethod === 'governorate_shipping'
        ? addressArea.trim()
        : deliveryMethod === 'bandar_fast'
          ? bandarZone.trim()
          : deliveryMethod === 'villages_scheduled'
            ? villageName.trim()
            : '';
    const cleanStreet = addressStreet.trim();
    const cleanDetails = addressDetails.trim();

    if (deliveryMethod === 'governorate_shipping' && (!resolvedArea || !cleanStreet)) {
      setErrorMsg('يرجى إدخال المنطقة / الحي واسم الشارع بالتفصيل لشحن المحافظات');
      return;
    }
    if (
      (deliveryMethod === 'bandar_fast' || deliveryMethod === 'villages_scheduled') &&
      !cleanStreet
    ) {
      setErrorMsg('يرجى إدخال اسم الشارع بالتفصيل لإتمام الطلب');
      return;
    }

    const resolvedAddress =
      deliveryMethod === 'store_pickup'
        ? address.trim() || `استلام من الفرع (${storeAddress})`
        : [
            resolvedArea ? `المنطقة: ${resolvedArea}` : '',
            cleanStreet ? `الشارع: ${cleanStreet}` : '',
            cleanDetails,
          ]
            .filter(Boolean)
            .join(' — ');

    if (!customerName.trim() || !customerPhone.trim() || !resolvedAddress) {
      setErrorMsg('يرجى إدخال الاسم ورقم الموبايل والعنوان بالتفصيل لإتمام الطلب');
      return;
    }

    if (customerAltPhone.trim()) {
      const altCheck = validateEgyptianPhone(customerAltPhone);
      if (!altCheck.isValid) {
        setErrorMsg(`رقم الموبايل البديل غير صحيح: ${altCheck.error || 'يرجى إدخال رقم مصري من 11 رقماً'}`);
        return;
      }
    }

    const phoneValidation = validateEgyptianPhone(customerPhone);
    if (!phoneValidation.isValid) {
      setErrorMsg(
        phoneValidation.error ||
          'يرجى إدخال رقم موبايل مصري صحيح (010، 011، 012، 015) مكون من 11 رقماً'
      );
      return;
    }

    const minOnlineOrder = Number(settings?.storefrontMinOnlineOrder) || 0;
    if (minOnlineOrder > 0 && cartSubtotal < minOnlineOrder) {
      setErrorMsg(
        `الحد الأدنى للطلب الأونلاين هو ${minOnlineOrder} ${currency} (متبقي ${
          minOnlineOrder - cartSubtotal
        } ${currency}).`
      );
      return;
    }

    if (isVillageBelowMinimum) {
      setErrorMsg(
        `الحد الأدنى لطلبات المناطق الخارجية المجدولة هو ${minOrderVillages} ${currency} (متبقي ${
          minOrderVillages - cartSubtotal
        } ${currency}).`
      );
      return;
    }

    if (
      (paymentMethod === 'instapay' || paymentMethod === 'vodafone_cash') &&
      finalTotal > 0 &&
      !paymentReceiptImage
    ) {
      setErrorMsg('يرجى إرفاق صورة إيصال التحويل (Screenshot) لتأكيد الدفع عبر إنستاباي أو فودافون كاش');
      return;
    }

    if (
      isVipWalletEnabled &&
      (useVipWallet || paymentMethod === 'vip_wallet') &&
      activeVipMember &&
      activeVipMember.pointsBalance > 0 &&
      (!vipPin.trim() || !/^\d{4}$/.test(vipPin.trim()))
    ) {
      setErrorMsg('يرجى إدخال الرمز السري لمحفظة VIP (4 أرقام عددية) لتأكيد خصم الرصيد');
      return;
    }

    const resolvedGovernorate =
      deliveryMethod === 'store_pickup'
        ? `${cityName} - استلام من الفرع`
        : deliveryMethod === 'governorate_shipping'
          ? selectedGovernorate
          : deliveryMethod === 'villages_scheduled'
            ? `مناطق مجدولة (${cityName}) - ${villageName}`
            : `${cityName} - ${bandarZone}`;

    const metaEventId = `hfs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    submittingOrderRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: phoneValidation.normalized,
          customerAltPhone: customerAltPhone.trim() || undefined,
          governorate: resolvedGovernorate,
          deliveryMethod,
          villageName: deliveryMethod === 'villages_scheduled' ? villageName : undefined,
          deliveryBatchSlot:
            deliveryMethod === 'villages_scheduled' ? deliveryBatchSlot : undefined,
          addressArea: resolvedArea || undefined,
          addressStreet: deliveryMethod !== 'store_pickup' ? cleanStreet || undefined : undefined,
          addressDetails: deliveryMethod !== 'store_pickup' ? cleanDetails || undefined : undefined,
          address: resolvedAddress,
          notes: notes.trim(),
          items: cart,
          subtotal: cartSubtotal,
          shippingCost,
          discountAmount,
          useVipWallet:
            isVipWalletEnabled && (useVipWallet || paymentMethod === 'vip_wallet'),
          vipPin:
            isVipWalletEnabled && (useVipWallet || paymentMethod === 'vip_wallet')
              ? vipPin.trim()
              : undefined,
          couponCode: appliedCoupon?.code,
          total: finalTotal,
          paymentMethod,
          paymentReference:
            paymentReference.trim() ||
            (paymentReceiptImage ? 'مرفق صورة إيصال التحويل' : undefined),
          paymentReceiptImage:
            paymentMethod === 'instapay' || paymentMethod === 'vodafone_cash'
              ? paymentReceiptImage || undefined
              : undefined,
          metaEventId,
          adAttribution: readSavedAdAttribution() || undefined,
          fbp: readBrowserCookie('_fbp'),
          fbc: resolveMetaFbcValue(readBrowserCookie('_fbc')),
          eventSourceUrl: typeof window !== 'undefined' ? window.location.href : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل إرسال الطلب');

      setCompletedOrder(data.order);
      trackPixelEvent(
        'Purchase',
        {
          orderNumber: data.order.orderNumber,
          value: data.order.total,
          currency: 'EGP',
          content_ids: cart.map((i) => i.productId),
          content_type: 'product',
          num_items: cart.reduce((s, i) => s + i.quantity, 0),
        },
        { eventID: data.order.metaEventId || metaEventId }
      );

      try {
        if (typeof window !== 'undefined' && data.order?.orderNumber) {
          const prevRaw = localStorage.getItem('oasis_recent_orders');
          const prevList: string[] = prevRaw ? JSON.parse(prevRaw) : [];
          const nextList = [
            data.order.orderNumber,
            ...prevList.filter((num) => num !== data.order.orderNumber),
          ].slice(0, 10);
          localStorage.setItem('oasis_recent_orders', JSON.stringify(nextList));
        }
      } catch {
        // Ignore storage error
      }

      clearCart();
      await refreshStore();
    } catch (err: any) {
      setErrorMsg(err.message || 'حدث خطأ أثناء تسجيل الطلب');
    } finally {
      submittingOrderRef.current = false;
      setSubmitting(false);
    }
  };

  return {
    cart, cartSubtotal, addToCart, updateQuantity, removeFromCart,
    appliedCoupon, applyCouponCode, removeCoupon, discountAmount, clearCart,
    storeData, settings, featureFlags, pageContent, isVipWalletEnabled, enabledPaymentOptions,
    currency, cityName, storeName, storeAddress,
    bandarZones, villageZones, deliveryBatches, governorateRates,
    freeShippingThreshold, governoratesFreeThreshold, minOrderVillages,
    activeVipMember, customerName, setCustomerName, customerPhone, setCustomerPhone,
    customerAltPhone, setCustomerAltPhone,
    deliveryMethod, setDeliveryMethod, selectedGovernorate, setSelectedGovernorate,
    bandarZone, setBandarZone, villageName, setVillageName,
    deliveryBatchSlot, setDeliveryBatchSlot,
    addressArea, setAddressArea, addressStreet, setAddressStreet, addressDetails, setAddressDetails,
    address, setAddress, notes, setNotes,
    paymentMethod, setPaymentMethod, paymentReference, setPaymentReference,
    copiedTransferTarget, setCopiedTransferTarget, paymentReceiptImage, setPaymentReceiptImage,
    compressingReceipt, setCompressingReceipt, useVipWallet, setUseVipWallet,
    vipPin, setVipPin, couponInput, setCouponInput, couponFeedback, setCouponFeedback,
    submitting, completedOrder, showReceiptModal, setShowReceiptModal, errorMsg, setErrorMsg,
    selectedGovRate, shippingCost, resolvedHub, taxBreakdown, vipWalletDiscount,
    finalTotal, expectedCashback, isVillageBelowMinimum, handlePlaceOrder,
  };
}
