import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CartItem, Coupon, Order, PaymentMethod, PosOrderType, PosPaymentSplit, PosRegisterConfig, PosShift, Product, StoreSettings, VipMember } from '@/types/store';
import {
  DEFAULT_POS_CART_WIDTH,
  MAX_POS_CART_WIDTH,
  MIN_POS_CART_WIDTH,
  type HeldPosInvoice,
} from '@/components/pos/PosActiveInvoiceSidebar';
import { calculateVipCashback } from '@/lib/pricing';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import { validateCoupon, validateEgyptianPhone } from '@/lib/validation';
import {
  CUSTOMER_DISPLAY_CHANNEL,
  CUSTOMER_DISPLAY_STORAGE_KEY,
  type CustomerDisplaySnapshot,
} from '@/lib/customer-display';
import {
  HELD_INVOICES_STORAGE_KEY,
  POS_ACTIVE_CART_STORAGE_KEY,
  POS_CART_WIDTH_STORAGE_KEY,
} from './pos.types';

export function computePosCartTotals(params: {
  posItems: CartItem[];
  posOrderType: PosOrderType;
  cashierDiscount: number;
  couponCode: string;
  activeCouponsList: Coupon[];
  paymentMethod: PaymentMethod;
  useVipWallet: boolean;
  matchedVipMember: VipMember | null;
  cashTenderedInput: number | '';
  products: Product[];
  settings: StoreSettings | undefined;
}) {
  const {
    posItems,
    posOrderType,
    cashierDiscount,
    couponCode,
    activeCouponsList,
    paymentMethod,
    useVipWallet,
    matchedVipMember,
    cashTenderedInput,
    products,
    settings,
  } = params;

  const posSubtotal = posItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const posRawCostTotal = posItems.reduce((sum, i) => {
    const unitCost = i.rawCostEgp || Math.round(i.unitPrice * 0.7);
    return sum + unitCost * i.quantity;
  }, 0);

  let couponValidation = { isValid: false, discountAmount: 0, error: '' };
  if (couponCode.trim()) {
    const clean = couponCode.trim().toUpperCase();
    const matched = activeCouponsList.find((c) => c.code.toUpperCase() === clean);
    const res = validateCoupon(matched, posSubtotal);
    couponValidation = {
      isValid: res.isValid,
      discountAmount: res.isValid ? res.discountAmount : 0,
      error: res.isValid ? '' : res.error || 'كود الكوبون غير صالح',
    };
  }

  const posShipping =
    posOrderType === 'phone_delivery'
      ? posSubtotal >= (settings?.freeShippingThreshold ?? 500)
        ? 0
        : (settings?.bandarShippingCost ?? 20)
      : 0;
  const manualSafeDiscount = Math.max(0, Math.min(posSubtotal, Number(cashierDiscount) || 0));
  const safeDiscount = Math.max(0, Math.min(posSubtotal, manualSafeDiscount + couponValidation.discountAmount));
  const posTaxBreakdown = calculateOrderTaxBreakdown(posItems, products, safeDiscount, settings);
  const totalBeforeVipWallet = Math.max(
    0,
    Math.round((posSubtotal - safeDiscount + posShipping + posTaxBreakdown.totalAddition) * 100) / 100
  );
  const vipWalletRedeemable =
    paymentMethod === 'split' || !useVipWallet || !matchedVipMember
      ? 0
      : Math.min(matchedVipMember.pointsBalance || 0, totalBeforeVipWallet);

  const posNetTotal = Math.max(0, Math.round((totalBeforeVipWallet - vipWalletRedeemable) * 100) / 100);
  const posNetProfit = Math.round(
    posNetTotal - (posTaxBreakdown.taxEnabled ? posTaxBreakdown.taxAmount : 0) - posShipping - posRawCostTotal
  );
  const posProfitMargin = posNetTotal > 0 ? Math.round((posNetProfit / posNetTotal) * 1000) / 10 : 0;
  const posVipCashbackEarned =
    paymentMethod === 'credit'
      ? 0
      : calculateVipCashback(
          Math.max(0, posSubtotal - safeDiscount - vipWalletRedeemable),
          settings?.vipMinOrderForCashback || 150,
          settings?.vipCashbackPercent || 5
        );
  const effectiveCashTendered =
    cashTenderedInput === '' ? posNetTotal : Math.max(0, Number(cashTenderedInput) || 0);
  const changeDue = Math.max(0, effectiveCashTendered - posNetTotal);

  return {
    posSubtotal,
    posRawCostTotal,
    couponValidation,
    posShipping,
    manualSafeDiscount,
    safeDiscount,
    posTaxBreakdown,
    vipWalletRedeemable,
    posNetTotal,
    posNetProfit,
    posProfitMargin,
    posVipCashbackEarned,
    effectiveCashTendered,
    changeDue,
  };
}

export function usePosPersistedCartAndHeld(setPosItems: React.Dispatch<React.SetStateAction<CartItem[]>>, posItems: CartItem[]) {
  const [heldInvoices, setHeldInvoices] = useState<HeldPosInvoice[]>([]);
  const [cartWidth, setCartWidth] = useState<number>(DEFAULT_POS_CART_WIDTH);
  const cartHydratedRef = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HELD_INVOICES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setHeldInvoices(parsed);
      }
      const rawCart = localStorage.getItem(POS_ACTIVE_CART_STORAGE_KEY);
      if (rawCart) {
        const parsedCart = JSON.parse(rawCart);
        if (Array.isArray(parsedCart) && parsedCart.length > 0) setPosItems(parsedCart);
      }
      const savedWidth = Number(localStorage.getItem(POS_CART_WIDTH_STORAGE_KEY));
      if (!Number.isNaN(savedWidth) && savedWidth >= MIN_POS_CART_WIDTH && savedWidth <= MAX_POS_CART_WIDTH) {
        setCartWidth(savedWidth);
      }
    } catch {}
    cartHydratedRef.current = true;
  }, [setPosItems]);

  useEffect(() => {
    if (!cartHydratedRef.current) return;
    try {
      if (posItems.length > 0) {
        localStorage.setItem(POS_ACTIVE_CART_STORAGE_KEY, JSON.stringify(posItems));
      } else {
        localStorage.removeItem(POS_ACTIVE_CART_STORAGE_KEY);
      }
    } catch {}
  }, [posItems]);

  const handleChangeCartWidth = useCallback((nextWidth: number) => {
    const clamped = Math.min(MAX_POS_CART_WIDTH, Math.max(MIN_POS_CART_WIDTH, Math.round(nextWidth)));
    setCartWidth(clamped);
    try {
      localStorage.setItem(POS_CART_WIDTH_STORAGE_KEY, String(clamped));
    } catch {}
  }, []);

  const saveHeldInvoices = useCallback((next: HeldPosInvoice[]) => {
    setHeldInvoices(next);
    try {
      localStorage.setItem(HELD_INVOICES_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }, []);

  return { heldInvoices, cartWidth, handleChangeCartWidth, saveHeldInvoices };
}

export function usePosVipLookup(params: {
  posAuthenticated: boolean;
  customerPhone: string;
  customerName: string;
  setCustomerName: (v: string) => void;
  posVipMembers: VipMember[];
  storeVipMembers?: VipMember[];
}): VipMember | null {
  const { posAuthenticated, customerPhone, customerName, setCustomerName, posVipMembers, storeVipMembers } = params;
  const [lookedUpVipMember, setLookedUpVipMember] = useState<VipMember | null>(null);

  useEffect(() => {
    if (!posAuthenticated) return;
    const trimmed = customerPhone.trim();
    if (!trimmed) {
      setLookedUpVipMember(null);
      return;
    }
    const check = validateEgyptianPhone(trimmed);
    if (!check.isValid) {
      setLookedUpVipMember(null);
      return;
    }
    const pool = posVipMembers.length > 0 ? posVipMembers : storeVipMembers || [];
    if (pool.some((m) => m.phone === check.normalized)) {
      setLookedUpVipMember(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/vip?phone=${encodeURIComponent(check.normalized)}`, { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setLookedUpVipMember(data?.member || null);
      } catch {}
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerPhone, posAuthenticated, posVipMembers, storeVipMembers]);

  const matchedVipMember = useMemo<VipMember | null>(() => {
    const pool = posVipMembers.length > 0 ? posVipMembers : storeVipMembers || [];
    if (!customerPhone.trim()) return null;
    const check = validateEgyptianPhone(customerPhone);
    const target = check.isValid ? check.normalized : customerPhone.trim();
    const found =
      pool.find((m) => m.phone === target || m.membershipCode === customerPhone.trim()) ||
      (lookedUpVipMember &&
      (lookedUpVipMember.phone === target || lookedUpVipMember.membershipCode === customerPhone.trim())
        ? lookedUpVipMember
        : null);
    if (!found) return null;
    const bal = found.pointsBalance ?? found.walletBalance ?? 0;
    return {
      ...found,
      pointsBalance: bal,
      walletBalance: bal,
      customerName: found.customerName || found.name || 'عميل VIP',
    };
  }, [customerPhone, posVipMembers, storeVipMembers, lookedUpVipMember]);

  useEffect(() => {
    if (matchedVipMember && !customerName) {
      setCustomerName(matchedVipMember.customerName || matchedVipMember.name || '');
    }
  }, [matchedVipMember, customerName, setCustomerName]);

  return matchedVipMember;
}

export function usePosCustomerDisplay(params: {
  posAuthenticated: boolean;
  storeName: string;
  currency: string;
  posItems: CartItem[];
  posSubtotal: number;
  safeDiscount: number;
  vipWalletRedeemable: number;
  posShipping: number;
  taxEnabled: boolean;
  taxAmount: number;
  posNetTotal: number;
  posVipCashbackEarned: number;
  customerName: string;
}) {
  const channelRef = useRef<BroadcastChannel | null>(null);

  const broadcastCustomerDisplay = useCallback((payload: CustomerDisplaySnapshot) => {
    try {
      if (typeof window === 'undefined') return;
      if (!channelRef.current && typeof BroadcastChannel !== 'undefined') {
        channelRef.current = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
      }
      channelRef.current?.postMessage(payload);
      localStorage.setItem(CUSTOMER_DISPLAY_STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }, []);

  useEffect(() => {
    return () => {
      try {
        channelRef.current?.close();
      } catch {}
      channelRef.current = null;
    };
  }, []);

  const {
    posAuthenticated,
    storeName,
    currency,
    posItems,
    posSubtotal,
    safeDiscount,
    vipWalletRedeemable,
    posShipping,
    taxEnabled,
    taxAmount,
    posNetTotal,
    posVipCashbackEarned,
    customerName,
  } = params;

  useEffect(() => {
    if (!posAuthenticated) return;
    broadcastCustomerDisplay({
      status: posItems.length > 0 ? 'active' : 'idle',
      storeName,
      currency,
      items: posItems.map((it) => ({
        name: it.productName,
        weightLabel: it.weightLabel,
        roastOption: it.roastOption,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        lineTotal: Math.round(it.unitPrice * it.quantity * 100) / 100,
      })),
      subtotal: posSubtotal,
      discount: safeDiscount,
      vipRedeemed: vipWalletRedeemable,
      shipping: posShipping,
      taxAmount: taxEnabled ? taxAmount : 0,
      netTotal: posNetTotal,
      vipCashbackEarned: posVipCashbackEarned,
      customerName: customerName.trim() || undefined,
      updatedAt: Date.now(),
    });
  }, [
    posAuthenticated,
    storeName,
    currency,
    posItems,
    posSubtotal,
    safeDiscount,
    vipWalletRedeemable,
    posShipping,
    taxEnabled,
    taxAmount,
    posNetTotal,
    posVipCashbackEarned,
    customerName,
    broadcastCustomerDisplay,
  ]);

  return { broadcastCustomerDisplay };
}

export function buildOfflinePosOrder(params: {
  clientOrderId: string;
  clientOrderNumber: string;
  posOrderType: PosOrderType;
  chairNumber: 1 | 2 | 3 | 4;
  selectedRegisterId: string;
  selectedRegObj?: PosRegisterConfig;
  activeShift: PosShift | null;
  posStaffDisplayName: string;
  customerName: string;
  customerPhone: string;
  cityName: string;
  deliveryAddress: string;
  invoiceNotes: string;
  posItems: CartItem[];
  posSubtotal: number;
  posShipping: number;
  safeDiscount: number;
  couponCode: string;
  couponIsValid: boolean;
  posVipCashbackEarned: number;
  taxBreakdown: { taxEnabled: boolean; taxAmount: number; taxRatePercent: number; taxInclusive: boolean };
  posNetTotal: number;
  chosenPaymentMethod: PaymentMethod;
  effectiveCashTendered: number;
  changeDue: number;
  paymentSplits: PosPaymentSplit[];
  paymentReference: string;
}): Order {
  const isWhatsappOrder = params.posOrderType === 'whatsapp_online';
  return {
    id: params.clientOrderId,
    orderNumber: params.clientOrderNumber,
    orderSource: isWhatsappOrder ? 'online' : 'pos',
    posOrderType: params.posOrderType,
    chairNumber: params.posOrderType === 'glass_bar_dine_in' ? params.chairNumber : undefined,
    registerId: params.selectedRegisterId,
    registerName: params.selectedRegObj?.name,
    shiftId: params.activeShift?.id,
    cashierId: params.posStaffDisplayName || 'pos-cashier',
    cashierName: params.posStaffDisplayName || 'كاشير الفرع',
    customerName: params.customerName.trim() || 'عميل الفرع المباشر',
    customerPhone: params.customerPhone.trim() || '01000000000',
    governorate: `${params.cityName} — الفرع الرئيسي`,
    address:
      params.deliveryAddress.trim() ||
      (isWhatsappOrder
        ? `طلب واتساب / سوشيال أونلاين — ${params.cityName}`
        : 'استلام فوري من كاشير المحل'),
    notes: params.invoiceNotes.trim() ? `[أوفلاين] ${params.invoiceNotes.trim()}` : '[أوفلاين]',
    deliveryMethod:
      params.posOrderType === 'phone_delivery' || isWhatsappOrder ? 'bandar_fast' : 'store_pickup',
    items: [...params.posItems],
    subtotal: params.posSubtotal,
    shippingCost: params.posShipping,
    discountAmount: params.safeDiscount,
    couponCode: params.couponIsValid ? params.couponCode.trim().toUpperCase() : undefined,
    vipRedeemedAmount: 0,
    vipWalletRedeemed: 0,
    vipCashbackEarned: params.posVipCashbackEarned,
    ...(params.taxBreakdown.taxEnabled
      ? {
          taxAmount: params.taxBreakdown.taxAmount,
          taxRatePercent: params.taxBreakdown.taxRatePercent,
          taxInclusive: params.taxBreakdown.taxInclusive,
        }
      : {}),
    total: params.posNetTotal,
    cashTendered: params.chosenPaymentMethod === 'cod' ? params.effectiveCashTendered : undefined,
    changeDue: params.chosenPaymentMethod === 'cod' ? params.changeDue : 0,
    paymentMethod: params.chosenPaymentMethod,
    ...(params.chosenPaymentMethod === 'split' ? { paymentSplits: params.paymentSplits } : {}),
    paymentReference: params.paymentReference.trim() || undefined,
    clientIdempotencyKey: params.clientOrderId,
    status: params.posOrderType === 'phone_delivery' || isWhatsappOrder ? 'confirmed' : 'delivered',
    createdAt: new Date().toISOString(),
  };
}
