import type { Order, PosReturnItem, PosReturnRecord } from '@/types/store';

export const POS_RETURN_QUICK_REASONS = [
  'العميل غيّر رأيه',
  'استبدال بصنف آخر',
  'خطأ في الوزن أو الصنف',
  'خطأ كاشير',
  'صنف تالف / معيب',
] as const;

export const POS_REFUND_METHODS: Array<{ id: PosReturnRecord['refundMethod']; label: string }> = [
  { id: 'cash', label: 'نقداً من الدرج' },
  { id: 'original_electronic', label: 'رد إلكتروني' },
  { id: 'vip_wallet', label: 'محفظة VIP' },
  { id: 'credit_deduction', label: 'خصم آجل' },
];

export interface ReturnDraftRow {
  key: string;
  cartItemId?: string;
  productId: string;
  productName: string;
  soldQty: number;
  previouslyReturnedQty: number;
  remainingQty: number;
  unitPrice: number;
  unitLabel?: string;
  weightGrams?: number;
  returnQty: number;
  condition: 'restock' | 'damaged';
}

export interface PosReturnDraftPayload {
  orderId: string;
  items: PosReturnItem[];
  refundMethod: PosReturnRecord['refundMethod'];
  reason: string;
  customerPhone?: string;
}

export function collectOrderReturns(order: Order, posReturns: PosReturnRecord[]): PosReturnRecord[] {
  const byKey = new Map<string, PosReturnRecord>();
  for (const r of order.returnRecords || []) byKey.set(r.clientIdempotencyKey || r.id, r);
  for (const r of posReturns || []) {
    if (r.orderId === order.id || (order.orderNumber && r.orderNumber === order.orderNumber)) {
      byKey.set(r.clientIdempotencyKey || r.id, r);
    }
  }
  return Array.from(byKey.values());
}

export function buildReturnDraftRows(
  order: Order,
  matchedReturns: PosReturnRecord[]
): ReturnDraftRow[] {
  return (order.items || []).map((it, idx) => {
    const soldQty = Number(it.quantity) || 1;
    const previouslyReturnedQty = matchedReturns.reduce((sum, rec) => {
      const hit = (rec.items || []).find(
        (ri) =>
          (it.cartItemId && ri.cartItemId === it.cartItemId) ||
          (!it.cartItemId &&
            ri.productId === it.productId &&
            (!it.weightLabel || !ri.unitLabel || ri.unitLabel === it.weightLabel))
      );
      return sum + (Number(hit?.returnQty) || 0);
    }, 0);
    const remainingQty = Math.max(0, soldQty - previouslyReturnedQty);
    return {
      key: it.cartItemId || `${it.productId}-${idx}`,
      cartItemId: it.cartItemId,
      productId: it.productId,
      productName: it.productName,
      soldQty,
      previouslyReturnedQty,
      remainingQty,
      unitPrice: Number(it.unitPrice) || 0,
      unitLabel: it.weightLabel,
      weightGrams: it.customWeightGrams,
      returnQty: 0,
      condition: 'restock',
    };
  });
}

export function resolveDefaultRefundMethod(order: Order): PosReturnRecord['refundMethod'] {
  if (order.paymentMethod === 'credit' || (order.creditDueAmount || 0) > 0) {
    return 'credit_deduction';
  }
  if (
    order.paymentMethod === 'card' ||
    order.paymentMethod === 'instapay' ||
    order.paymentMethod === 'vodafone_cash'
  ) {
    return 'original_electronic';
  }
  return 'cash';
}
