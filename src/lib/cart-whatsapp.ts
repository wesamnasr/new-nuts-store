import type { CartItem, ShippingRate } from '@/types/store';
import { getGovernorateShippingRates } from '@/lib/egypt-shipping';
import { formatWhatsAppPhone } from '@/lib/validation';

export function getLowestGovernorateShippingFee(rates?: ShippingRate[]): number {
  const list = getGovernorateShippingRates(rates);
  if (!list.length) return 45;
  const prices = list
    .map((r) => Number(r.price))
    .filter((p) => Number.isFinite(p) && p > 0);
  return prices.length > 0 ? Math.min(...prices) : 45;
}

export function formatCartItemForWhatsApp(
  item: CartItem,
  index: number,
  currency: string
): string {
  const roastPart =
    item.roastOption && item.roastOption !== 'تشكيلة فاخرة'
      ? ` — ${item.roastOption}`
      : '';
  const header = `${index + 1}. ${item.productName} (${item.weightLabel}${roastPart}) × ${item.quantity} = ${
    item.unitPrice * item.quantity
  } ${currency}`;

  const extraLines: string[] = [];

  const slots = item.boxSlots?.length ? item.boxSlots : item.partitionedSlots;
  if (item.isPartitionedBox && slots && slots.length > 0) {
    const slotText = slots
      .map(
        (s, idx) =>
          `${s.slotTitle || `خانة ${s.slotNumber || idx + 1}`}: ${s.productName}${
            s.roastOption ? ` (${s.roastOption})` : ''
          }`
      )
      .join(' | ');
    extraLines.push(`   • محتويات البوكس: ${slotText}`);
  } else if (item.isCustomMix && item.customBreakdown && item.customBreakdown.length > 0) {
    const mixText = item.customBreakdown
      .map((m) => `${m.productName} (${m.weightGrams} جم)`)
      .join(' + ');
    extraLines.push(`   • مكونات التشكيلة: ${mixText}`);
  }

  if (item.isCoffeeBlend && item.coffeeBlendSpec?.baristaLabel) {
    extraLines.push(`   • وصفة المطحنة: ${item.coffeeBlendSpec.baristaLabel}`);
  } else if (item.workerNotes) {
    extraLines.push(`   • ملاحظات: ${item.workerNotes}`);
  }

  return [header, ...extraLines].join('\n');
}

export function buildCartWhatsAppUrl(params: {
  cart: CartItem[];
  whatsappNumber?: string | null;
  storeName: string;
  currency: string;
  netSubtotal: number;
  appliedCouponCode?: string | null;
  discountAmount?: number;
}): string {
  const phone = formatWhatsAppPhone(params.whatsappNumber || '01107677672');
  const lines = params.cart.map((item, idx) =>
    formatCartItemForWhatsApp(item, idx, params.currency)
  );
  const couponLine =
    params.appliedCouponCode && (params.discountAmount || 0) > 0
      ? `\nكود الخصم: ${params.appliedCouponCode} (-${params.discountAmount} ${params.currency})`
      : '';
  const msg =
    `مرحباً ${params.storeName}، أرغب في طلب الأصناف التالية:\n` +
    `${lines.join('\n')}${couponLine}\n` +
    `الإجمالي قبل التوصيل: ${params.netSubtotal} ${params.currency}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}
