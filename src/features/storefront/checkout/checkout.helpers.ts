import type { Order } from '@/types/store';
import { getFulfillmentHubLabel } from '@/lib/egypt-shipping';

export async function compressReceiptImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('ملف الصورة غير مدعوم'));
      img.onload = () => {
        const maxWidth = 900;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/webp', 0.72);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function buildOrderWhatsAppMessage(params: {
  order: Order;
  storeName: string;
  storeAddress: string;
  currency: string;
  enableVipWallet: boolean;
}): string {
  const { order, storeName, storeAddress, currency, enableVipWallet } = params;
  const itemsLines = order.items
    .map((item, idx) => {
      if (item.isPartitionedBox && item.partitionedSlots) {
        const slotsDetail = item.partitionedSlots
          .map(
            (s) =>
              `خانة ${s.slotIndex}: ${s.productName}${s.roastOption ? ` (${s.roastOption})` : ''}`
          )
          .join(' + ');
        return `${idx + 1}. ${item.productName} (${item.quantity} × ${item.unitPrice} ${currency})\n   - التفاصيل: [${slotsDetail}]`;
      }
      if (item.isCoffeeBlend && item.coffeeBlendSpec) {
        return `${idx + 1}. ${item.productName} (${item.quantity} × ${item.unitPrice} ${currency})\n   - التوليفة: [${item.coffeeBlendSpec.baristaLabel}]`;
      }
      const notesPart = item.workerNotes ? `\n   - ملاحظة التجهيز: ${item.workerNotes}` : '';
      return `${idx + 1}. ${item.productName} — ${item.weightLabel}${item.roastOption ? ` (${item.roastOption})` : ''} × ${
        item.quantity
      } = ${item.unitPrice * item.quantity} ${currency}${notesPart}`;
    })
    .join('\n');

  const deliveryDesc =
    order.deliveryMethod === 'store_pickup'
      ? `استلام سريع من الفرع (${storeAddress})`
      : order.deliveryMethod === 'governorate_shipping'
        ? `شحن محافظات (${order.governorate}) — ${getFulfillmentHubLabel(order.fulfillmentHub)}`
        : order.deliveryMethod === 'villages_scheduled'
          ? `توصيل مجدول (${order.villageName || ''} — ${order.deliveryBatchSlot || ''})`
          : `توصيل محلي سريع (${order.governorate})`;

  const payDesc =
    order.paymentMethod === 'cod'
      ? 'كاش عند الاستلام'
      : order.paymentMethod === 'vodafone_cash'
        ? `فودافون كاش (${order.paymentReference || ''})`
        : order.paymentMethod === 'instapay'
          ? `إنستاباي (${order.paymentReference || ''})`
          : 'خصم من محفظة VIP';

  return (
    `*طلب جديد — ${storeName}*\n` +
    `رقم الطلب: *#${order.orderNumber}*\n` +
    `العميل: ${order.customerName}\n` +
    `الموبايل: ${order.customerPhone}\n` +
    `الاستلام: ${deliveryDesc}\n` +
    `العنوان التفصيلي: ${order.address}\n` +
    `--------------------------------\n` +
    `*الأصناف المطلوبة:*\n${itemsLines}\n` +
    `--------------------------------\n` +
    `المجموع الفرعي: ${order.subtotal} ${currency}\n` +
    `خدمة التوصيل: ${order.shippingCost === 0 ? 'مجاني' : `${order.shippingCost} ${currency}`}\n` +
    (order.discountAmount > 0 ? `خصم الكوبون: -${order.discountAmount} ${currency}\n` : '') +
    (order.vipWalletRedeemed && order.vipWalletRedeemed > 0
      ? `خصم محفظة VIP: -${order.vipWalletRedeemed} ${currency}\n`
      : '') +
    `*الإجمالي النهائي المطلوب: ${order.total} ${currency}*\n` +
    `طريقة الدفع: ${payDesc}` +
    (enableVipWallet
      ? `\nكاش باك مضاف لمحفظة VIP: +${order.vipCashbackEarned || 0} ${currency}`
      : '')
  );
}
