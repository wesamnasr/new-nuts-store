import type {
  CartItem,
  Order,
  PaymentMethod,
  PosOrderType,
  PosPaymentSplit,
  PosRegisterConfig,
  PosShift,
} from '@/types/store';
import type { HeldPosInvoice } from '@/components/pos/PosActiveInvoiceSidebar';
import type { CustomerDisplaySnapshot } from '@/lib/customer-display';

export function buildHeldInvoiceSnapshot(params: {
  items: CartItem[];
  posOrderType: PosOrderType;
  chairNumber: 1 | 2 | 3 | 4;
  customerPhone: string;
  customerName: string;
  deliveryAddress: string;
  invoiceNotes: string;
  cashierDiscount: number;
  couponCode: string;
  heldCount: number;
}): HeldPosInvoice {
  const label =
    params.customerName.trim() ||
    params.customerPhone.trim() ||
    (params.posOrderType === 'glass_bar_dine_in'
      ? `البار كرسي ${params.chairNumber}`
      : `فاتورة معلقة #${params.heldCount + 1}`);

  return {
    id: `held-${Date.now()}`,
    label,
    createdAt: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
    items: params.items,
    posOrderType: params.posOrderType,
    chairNumber: params.chairNumber,
    customerPhone: params.customerPhone,
    customerName: params.customerName,
    deliveryAddress: params.deliveryAddress,
    invoiceNotes: params.invoiceNotes,
    cashierDiscount: params.cashierDiscount,
    couponCode: params.couponCode || undefined,
  };
}

export function buildCompletedCustomerDisplaySnapshot(params: {
  order: Order;
  storeName: string;
  currency: string;
  fallbackSubtotal: number;
}): CustomerDisplaySnapshot {
  const { order, storeName, currency, fallbackSubtotal } = params;
  return {
    status: 'completed',
    storeName,
    currency,
    items: [],
    subtotal: order.subtotal || fallbackSubtotal,
    discount: order.discountAmount || 0,
    vipRedeemed: order.vipWalletRedeemed || 0,
    shipping: order.shippingCost || 0,
    taxAmount: order.taxAmount || 0,
    netTotal: order.total,
    vipCashbackEarned: order.vipCashbackEarned || 0,
    customerName: order.customerName,
    lastCompletedOrderNumber: order.orderNumber,
    lastCompletedTotal: order.total,
    lastChangeDue: order.changeDue || 0,
    updatedAt: Date.now(),
  };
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
  posStaffUsername?: string;
  customerName: string;
  customerPhone: string;
  cityName: string;
  deliveryAddress: string;
  invoiceNotes: string;
  posItems: CartItem[];
  posSubtotal: number;
  posShipping: number;
  safeDiscount: number;
  vipWalletRedeemable?: number;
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
    cashierId: params.posStaffUsername || params.activeShift?.cashierId || params.posStaffDisplayName || 'pos-cashier',
    cashierName: params.posStaffDisplayName || params.activeShift?.cashierName || 'كاشير الفرع',
    createdByUsername: params.posStaffUsername || params.activeShift?.cashierId || undefined,
    createdByDisplayName: params.posStaffDisplayName || params.activeShift?.cashierName || 'كاشير الفرع',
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
    vipRedeemedAmount: params.vipWalletRedeemable || 0,
    vipWalletRedeemed: params.vipWalletRedeemable || 0,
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
    status: params.posOrderType === 'phone_delivery' || isWhatsappOrder ? 'roasting_packing' : 'delivered',
    createdAt: new Date().toISOString(),
  };
}

export function validatePosCheckoutPreFlight(params: {
  chosenPaymentMethod: PaymentMethod;
  posOrderType: PosOrderType;
  cashTenderedInput: number | '';
  posNetTotal: number;
  currency: string;
  paymentSplits: PosPaymentSplit[];
  paymentReference: string;
  requireElectronicPaymentRef: boolean;
  creditConfig?: { enableCreditSales: boolean; creditSalesRequireApproval: boolean };
  customerPhone: string;
}): { title: string; error: string } | null {
  const {
    chosenPaymentMethod,
    posOrderType,
    cashTenderedInput,
    posNetTotal,
    currency,
    paymentSplits,
    paymentReference,
    requireElectronicPaymentRef,
    creditConfig,
    customerPhone,
  } = params;

  if (
    chosenPaymentMethod === 'cod' &&
    posOrderType !== 'phone_delivery' &&
    posOrderType !== 'whatsapp_online' &&
    cashTenderedInput !== '' &&
    Number(cashTenderedInput) < posNetTotal - 0.01
  ) {
    const missingAmt = Math.max(
      0,
      Math.round((posNetTotal - Number(cashTenderedInput || 0)) * 100) / 100
    );
    return {
      title: 'قفل الشكك النقدي',
      error: `لا يمكن إغلاق الفاتورة بمبلغ ناقص — باقي ${missingAmt} ${currency} لإتمام الدفع`,
    };
  }

  if (chosenPaymentMethod === 'split') {
    const activeSplits = paymentSplits.filter((s) => Number(s.amount || 0) > 0);
    const splitSum =
      Math.round(activeSplits.reduce((sum, s) => sum + Number(s.amount || 0), 0) * 100) / 100;
    if (activeSplits.length < 2 || Math.abs(splitSum - posNetTotal) > 0.5) {
      return {
        title: 'توزيع الدفع المقسم غير مطابق',
        error: `مجموع الدفع المقسم (${splitSum} ${currency}) يجب أن يطابق الإجمالي (${posNetTotal} ${currency}) بوسيلتين على الأقل`,
      };
    }
  }

  const splitNeedsRef =
    chosenPaymentMethod === 'split' &&
    paymentSplits.some(
      (s) =>
        (s.method === 'instapay' || s.method === 'vodafone_cash') &&
        Number(s.amount || 0) > 0 &&
        !s.reference?.trim()
    );
  if (
    requireElectronicPaymentRef &&
    (chosenPaymentMethod === 'instapay' ||
      chosenPaymentMethod === 'vodafone_cash' ||
      splitNeedsRef) &&
    !paymentReference.trim()
  ) {
    return {
      title: 'رقم مرجع التحويل إلزامي',
      error: 'يرجى إدخال رقم العملية المرجعي لتحويل إنستاباي أو فودافون كاش قبل إصدار الفاتورة',
    };
  }

  const hasCreditPortion =
    chosenPaymentMethod === 'credit' ||
    (chosenPaymentMethod === 'split' &&
      paymentSplits.some((s) => s.method === 'credit' && Number(s.amount || 0) > 0));
  if (hasCreditPortion) {
    if (!creditConfig?.enableCreditSales) {
      return {
        title: 'البيع الآجل مقفل',
        error: 'البيع الآجل متوقف ومقفل حالياً من إعدادات الإدارة',
      };
    }
    if (!customerPhone.trim()) {
      return {
        title: 'رقم هاتف العميل مطلوب',
        error: 'يتطلب البيع الآجل إدخال رقم موبايل العميل المعتمد أولاً',
      };
    }
  }

  return null;
}
