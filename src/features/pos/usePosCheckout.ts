'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  CartItem,
  Coupon,
  DatabaseSchema,
  Order,
  PaymentMethod,
  PosOrderType,
  PosPaymentSplit,
  PosRegisterConfig,
  PosShift,
  StoreSettings,
  VipMember,
} from '@/types/store';
import { enqueuePosOfflineInvoice, getPosOfflineQueue } from '@/lib/pos-offline';
import { broadcastLiveSync } from '@/lib/live-sync';
import type { PosPinChallenge } from './pos.types';
import {
  computePosCartTotals,
  usePosCustomerDisplay,
  usePosPersistedCartAndHeld,
  usePosVipLookup,
} from './pos-checkout.helpers';
import {
  buildCompletedCustomerDisplaySnapshot,
  buildHeldInvoiceSnapshot,
  buildOfflinePosOrder,
  validatePosCheckoutPreFlight,
} from './pos-checkout-actions.helpers';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

interface UsePosCheckoutParams {
  posAuthenticated: boolean;
  storeData: DatabaseSchema | null;
  settings: StoreSettings | undefined;
  storeName: string;
  currency: string;
  cityName: string;
  posCoupons: Coupon[];
  posVipMembers: VipMember[];
  selectedRegisterId: string;
  posRegisters: PosRegisterConfig[];
  activeShift: PosShift | null;
  posStaffDisplayName: string;
  posStaffUsername?: string;
  requireElectronicPaymentRef?: boolean;
  creditConfig?: {
    enableCreditSales: boolean;
    creditSalesRequireApproval: boolean;
  };
  isOnline: boolean;
  onMarkOffline: () => void;
  getPosAuthHeaders: () => Record<string, string>;
  fetchPosData: () => Promise<void>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (title: string, sub?: string) => void;
  playCashierBeep: (freq?: number, duration?: number) => void;
  logPosException: (
    type: 'cart_item_removed' | 'held_invoice_deleted',
    details: string,
    amount?: number
  ) => void;
  setPosLoading: (v: boolean) => void;
  setOfflineQueueCount: (n: number) => void;
  setPosPinChallenge: (c: PosPinChallenge | null) => void;
  setPosPinError: (e: string | null) => void;
  onOrderCompletedForPrint: (order: Order) => void;
}

export function usePosCheckout({
  posAuthenticated,
  storeData,
  settings,
  storeName,
  currency,
  cityName,
  posCoupons,
  posVipMembers,
  selectedRegisterId,
  posRegisters,
  activeShift,
  posStaffDisplayName,
  posStaffUsername,
  requireElectronicPaymentRef = true,
  creditConfig,
  isOnline,
  onMarkOffline,
  getPosAuthHeaders,
  showToast,
  playCashierBeep,
  logPosException,
  setPosLoading,
  setOfflineQueueCount,
  setPosPinChallenge,
  setPosPinError,
  onOrderCompletedForPrint,
}: UsePosCheckoutParams) {
  const [posItems, setPosItems] = useState<CartItem[]>([]);
  const [posOrderType, setPosOrderType] = useState<PosOrderType>('counter_takeaway');
  const [chairNumber, setChairNumber] = useState<1 | 2 | 3 | 4>(1);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [cashierDiscount, setCashierDiscount] = useState(0);
  const [approvedDiscountPin, setApprovedDiscountPin] = useState('');
  const [manualDiscountReason, setManualDiscountReason] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [useVipWallet, setUseVipWallet] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [paymentSplits, setPaymentSplits] = useState<PosPaymentSplit[]>([]);
  const [paymentReference, setPaymentReference] = useState('');
  const [cashTenderedInput, setCashTenderedInput] = useState<number | ''>('');
  const completingInvoiceRef = useRef(false);

  const { heldInvoices, cartWidth, handleChangeCartWidth, saveHeldInvoices } =
    usePosPersistedCartAndHeld(setPosItems, posItems);

  const matchedVipMember = usePosVipLookup({
    posAuthenticated,
    customerPhone,
    customerName,
    setCustomerName,
    posVipMembers,
    storeVipMembers: storeData?.vipMembers,
  });

  const addPosItem = useCallback(
    (item: CartItem) => {
      playCashierBeep(960, 0.1);
      setPosItems((prev) => {
        const idx = prev.findIndex((i) => i.cartItemId === item.cartItemId);
        if (idx > -1) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + item.quantity };
          return updated;
        }
        return [...prev, item];
      });
    },
    [playCashierBeep]
  );

  const resetCartState = useCallback(() => {
    setPosItems([]);
    setCashierDiscount(0);
    setApprovedDiscountPin('');
    setManualDiscountReason('');
    setCouponCode('');
    setPaymentSplits([]);
    setPaymentReference('');
    setCustomerPhone('');
    setCustomerName('');
    setDeliveryAddress('');
    setCashTenderedInput('');
    setInvoiceNotes('');
    setUseVipWallet(false);
    setPaymentMethod('cod');
    setPosOrderType('counter_takeaway');
  }, []);

  const handleHoldCurrentInvoice = useCallback(() => {
    if (posItems.length === 0) return;
    const newHeld = buildHeldInvoiceSnapshot({
      items: posItems, posOrderType, chairNumber, customerPhone, customerName,
      deliveryAddress, invoiceNotes, cashierDiscount, couponCode, heldCount: heldInvoices.length,
    });
    saveHeldInvoices([newHeld, ...heldInvoices]);
    resetCartState();
    showToast(`تم تعليق "${newHeld.label}" مؤقتاً`, 'يمكنك استرجاعها في أي وقت بضغطة واحدة');
  }, [
    posItems, customerName, customerPhone, posOrderType, chairNumber, heldInvoices,
    deliveryAddress, invoiceNotes, cashierDiscount, couponCode, saveHeldInvoices, resetCartState, showToast,
  ]);

  const handleRestoreHeldInvoice = useCallback(
    (id: string) => {
      const target = heldInvoices.find((h) => h.id === id);
      if (!target) return;
      let nextHeldList = heldInvoices.filter((h) => h.id !== id);
      let autoHeldLabel: string | null = null;
      if (posItems.length > 0) {
        const autoHeld = buildHeldInvoiceSnapshot({
          items: posItems, posOrderType, chairNumber, customerPhone, customerName,
          deliveryAddress, invoiceNotes, cashierDiscount, couponCode, heldCount: heldInvoices.length,
        });
        autoHeldLabel = autoHeld.label;
        nextHeldList = [autoHeld, ...nextHeldList];
      }
      setPosItems(target.items);
      setPosOrderType(target.posOrderType);
      setChairNumber(target.chairNumber);
      setCustomerPhone(target.customerPhone);
      setCustomerName(target.customerName);
      setDeliveryAddress(target.deliveryAddress);
      setInvoiceNotes(target.invoiceNotes);
      setCashierDiscount(target.cashierDiscount);
      setApprovedDiscountPin('');
      setManualDiscountReason('');
      setCouponCode(target.couponCode || '');
      setPaymentSplits([]);
      setPaymentReference('');
      setCashTenderedInput('');
      saveHeldInvoices(nextHeldList);
      showToast(
        `تم استرجاع "${target.label}" إلى الفاتورة النشطة`,
        autoHeldLabel ? `تم تعليق الفاتورة السابقة ("${autoHeldLabel}") تلقائياً لحمايتها` : undefined
      );
    },
    [
      heldInvoices, posItems, customerName, customerPhone, posOrderType, chairNumber,
      deliveryAddress, invoiceNotes, cashierDiscount, couponCode, saveHeldInvoices, showToast,
    ]
  );

  const handleDeleteHeldInvoice = useCallback(
    (id: string) => {
      const target = heldInvoices.find((h) => h.id === id);
      if (target) {
        const estTotal = (target.items || []).reduce((s, it) => s + it.unitPrice * it.quantity, 0);
        logPosException(
          'held_invoice_deleted',
          `حذف فاتورة معلقة «${target.label}» (${target.items.length} أصناف)`,
          estTotal
        );
      }
      saveHeldInvoices(heldInvoices.filter((h) => h.id !== id));
    },
    [heldInvoices, logPosException, saveHeldInvoices]
  );

  const activeCouponsList = useMemo(
    () => (posCoupons.length > 0 ? posCoupons : (storeData?.coupons || []).filter((c) => c.active)),
    [posCoupons, storeData?.coupons]
  );

  const totals = useMemo(
    () =>
      computePosCartTotals({
        posItems, posOrderType, cashierDiscount, couponCode, activeCouponsList,
        paymentMethod, useVipWallet, matchedVipMember, cashTenderedInput,
        products: storeData?.products || [], settings,
      }),
    [posItems, posOrderType, cashierDiscount, couponCode, activeCouponsList, paymentMethod, useVipWallet, matchedVipMember, cashTenderedInput, storeData?.products, settings]
  );

  const { broadcastCustomerDisplay } = usePosCustomerDisplay({
    posAuthenticated,
    storeName,
    currency,
    posItems,
    posSubtotal: totals.posSubtotal,
    safeDiscount: totals.safeDiscount,
    vipWalletRedeemable: totals.vipWalletRedeemable,
    posShipping: totals.posShipping,
    taxEnabled: totals.posTaxBreakdown.taxEnabled,
    taxAmount: totals.posTaxBreakdown.taxAmount,
    posNetTotal: totals.posNetTotal,
    posVipCashbackEarned: totals.posVipCashbackEarned,
    customerName,
  });

  const handleCompletePosInvoice = async (
    overridePaymentMethod?: PaymentMethod,
    extraAuth?: {
      managerPin?: string;
      allowOutOfStockOverride?: boolean;
      clientOrderId?: string;
      clientOrderNumber?: string;
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (completingInvoiceRef.current) return { ok: false, error: 'جارٍ إصدار الفاتورة بالفعل' };
    if (posItems.length === 0) {
      showToast('الفاتورة فارغة، أضف صنفاً واحداً على الأقل');
      return { ok: false, error: 'الفاتورة فارغة' };
    }
    if (!activeShift || activeShift.status !== 'open') {
      showToast('الوردية مغلقة', 'يجب فتح وردية باسمك وإدخال المبلغ الافتتاحي وكلمة السر قبل البيع');
      return { ok: false, error: 'يجب فتح وردية قبل البيع' };
    }
    if (
      posStaffUsername &&
      activeShift.cashierId &&
      activeShift.cashierId.trim().toLowerCase() !== posStaffUsername.trim().toLowerCase()
    ) {
      showToast('الوردية باسم موظف آخر', `أغلق وردية «${activeShift.cashierName}» وافتح وردية باسمك أولاً`);
      return { ok: false, error: 'الوردية مفتوحة باسم موظف آخر' };
    }
    completingInvoiceRef.current = true;
    try {
      const chosenPaymentMethod: PaymentMethod =
        typeof overridePaymentMethod === 'string' ? overridePaymentMethod : paymentMethod;

      // Unified Pre-Flight Checkout Guards (Protects BOTH CTA click AND F9 shortcut, online & offline)
      const preFlightError = validatePosCheckoutPreFlight({
        chosenPaymentMethod,
        posOrderType,
        cashTenderedInput,
        posNetTotal: totals.posNetTotal,
        currency,
        paymentSplits,
        paymentReference,
        requireElectronicPaymentRef,
        creditConfig,
        customerPhone,
      });
      if (preFlightError) {
        showToast(preFlightError.title, preFlightError.error);
        return { ok: false, error: preFlightError.error };
      }

      const currentlyOffline = !isOnline || isBrowserNetworkOffline();
      const selectedRegObj = posRegisters.find((r) => r.id === selectedRegisterId);
      const clientOrderId =
        extraAuth?.clientOrderId ||
        `pos-ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const isWhatsappOrder = posOrderType === 'whatsapp_online';
      const deterministicSuffix = Math.random().toString(36).slice(2, 8).toUpperCase();
      const clientOrderNumber =
        extraAuth?.clientOrderNumber || `${isWhatsappOrder ? 'WA-' : 'POS-'}${deterministicSuffix}`;

      const saveOfflineFallback = () => {
        const offlineOrder = buildOfflinePosOrder({
          clientOrderId, clientOrderNumber, posOrderType, chairNumber, selectedRegisterId,
          selectedRegObj, activeShift, posStaffDisplayName, posStaffUsername, customerName, customerPhone,
          cityName, deliveryAddress, invoiceNotes, posItems, posSubtotal: totals.posSubtotal,
          posShipping: totals.posShipping, safeDiscount: totals.safeDiscount,
          vipWalletRedeemable: totals.vipWalletRedeemable, couponCode,
          couponIsValid: totals.couponValidation.isValid,
          posVipCashbackEarned: totals.posVipCashbackEarned,
          taxBreakdown: totals.posTaxBreakdown, posNetTotal: totals.posNetTotal,
          chosenPaymentMethod, effectiveCashTendered: totals.effectiveCashTendered,
          changeDue: totals.changeDue, paymentSplits, paymentReference,
        });
        enqueuePosOfflineInvoice(offlineOrder);
        setOfflineQueueCount(getPosOfflineQueue().length);
        playCashierBeep(1046.5, 0.25);
        onOrderCompletedForPrint(offlineOrder);
        resetCartState();
        showToast(
          `تم إصدار الفاتورة ${clientOrderNumber} بنجاح`,
          'محفوظة محلياً وظاهرة في السجل والتقارير — ستُزامن تلقائياً فور عودة الإنترنت'
        );
      };

      if (currentlyOffline) {
        saveOfflineFallback();
        setPosLoading(false);
        return { ok: true };
      }

      setPosLoading(true);
      const abortCtrl = new AbortController();
      const timeoutId = setTimeout(() => abortCtrl.abort(), 8000);
      try {
        const res = await fetch('/api/pos', {
          method: 'POST',
          headers: getPosAuthHeaders(),
          signal: abortCtrl.signal,
          body: JSON.stringify({
            action: 'create_invoice',
            clientOrderId,
            clientOrderNumber,
            registerId: selectedRegisterId,
            registerName: selectedRegObj?.name,
            cashierName: posStaffDisplayName || undefined,
            items: posItems,
            posOrderType,
            chairNumber: posOrderType === 'glass_bar_dine_in' ? chairNumber : undefined,
            customerPhone: customerPhone.trim() || undefined,
            customerName: customerName.trim() || undefined,
            address: deliveryAddress.trim() || undefined,
            notes: invoiceNotes.trim() || undefined,
            discountAmount: totals.manualSafeDiscount,
            manualDiscountReason: manualDiscountReason || undefined,
            managerPin: extraAuth?.managerPin || approvedDiscountPin || undefined,
            allowOutOfStockOverride: extraAuth?.allowOutOfStockOverride || undefined,
            couponCode: totals.couponValidation.isValid ? couponCode.trim().toUpperCase() : undefined,
            shippingCost: totals.posShipping,
            useVipWallet,
            paymentMethod: chosenPaymentMethod,
            paymentSplits: chosenPaymentMethod === 'split' ? paymentSplits : undefined,
            paymentReference:
              chosenPaymentMethod !== 'cod' ? paymentReference.trim() || undefined : undefined,
            cashTendered: chosenPaymentMethod === 'cod' ? totals.effectiveCashTendered : undefined,
          }),
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (data.requiresManagerPinForOverride && !extraAuth?.allowOutOfStockOverride) {
            setPosPinError(null);
            setPosPinChallenge({
              title: 'اعتماد بيع كمية تفوق المخزون المسجل',
              subtitle:
                data.error ||
                'الكمية المطلوبة أكبر من رصيد المخزن الحالي — أدخل كود المدير السري للاستثناء الفوري وتوثيق السبب في سجل الرقابة.',
              actionLabel: 'اعتماد البيع وإصدار الفاتورة',
              onVerify: async (pin) =>
                await handleCompletePosInvoice(chosenPaymentMethod, {
                  managerPin: pin,
                  allowOutOfStockOverride: true,
                  clientOrderId,
                  clientOrderNumber,
                }),
            });
            return { ok: false, error: data.error };
          }
          if (data.requiresManagerPin && !extraAuth?.managerPin) {
            setPosPinError(null);
            setPosPinChallenge({
              title: 'اعتماد خصم الفاتورة بكود المدير السري',
              subtitle: data.error || 'يرجى إدخال كود المدير السري لاعتماد الخصم اليدوي.',
              actionLabel: 'اعتماد وإصدار الفاتورة',
              onVerify: async (pin) =>
                await handleCompletePosInvoice(chosenPaymentMethod, {
                  managerPin: pin,
                  clientOrderId,
                  clientOrderNumber,
                }),
            });
            return { ok: false, error: data.error };
          }
          showToast('تعذر إصدار الفاتورة', data.error);
          return { ok: false, error: data.error || 'تعذر إصدار الفاتورة' };
        }
        playCashierBeep(1046.5, 0.25);
        broadcastCustomerDisplay(
          buildCompletedCustomerDisplaySnapshot({
            order: data.order,
            storeName,
            currency,
            fallbackSubtotal: totals.posSubtotal,
          })
        );
        onOrderCompletedForPrint(data.order);
        resetCartState();
        showToast(
          `تم إصدار الفاتورة ${data.order.orderNumber} بنجاح`,
          `الإجمالي: ${data.order.total} ${currency} • الباقي للعميل: ${data.order.changeDue || 0} ${currency}`
        );
        // broadcastLiveSync('sale') already notifies both StoreContext (deduped slim refresh) and usePosSessionAndSync (fetchPosData)
        // — avoiding 4 duplicate overlapping API refreshes on low-end Cashier PCs!
        broadcastLiveSync('sale');
        return { ok: true };
      } catch {
        clearTimeout(timeoutId);
        onMarkOffline();
        saveOfflineFallback();
        return { ok: true };
      } finally {
        setPosLoading(false);
      }
    } finally {
      completingInvoiceRef.current = false;
    }
  };

  return {
    posItems, setPosItems, posOrderType, setPosOrderType, chairNumber, setChairNumber,
    customerPhone, setCustomerPhone, customerName, setCustomerName, deliveryAddress, setDeliveryAddress,
    invoiceNotes, setInvoiceNotes, cashierDiscount, setCashierDiscount,
    approvedDiscountPin, setApprovedDiscountPin, manualDiscountReason, setManualDiscountReason,
    couponCode, setCouponCode, useVipWallet, setUseVipWallet,
    paymentMethod, setPaymentMethod, paymentSplits, setPaymentSplits,
    paymentReference, setPaymentReference, cashTenderedInput, setCashTenderedInput,
    heldInvoices, cartWidth, handleChangeCartWidth, matchedVipMember,
    addPosItem, handleHoldCurrentInvoice, handleRestoreHeldInvoice, handleDeleteHeldInvoice,
    activeCouponsList, ...totals, handleCompletePosInvoice,
  };
}
