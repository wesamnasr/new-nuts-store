/**
 * Shared Order Preparation Notification Formatter (`src/core/domain/order-notification-formatter.ts`)
 *
 * Pure domain module (zero HTTP, zero UI): formats complete, zero-truncation,
 * strictly RTL-locked Arabic order preparation cards for:
 *  - Automated WhatsApp Gateway alerts (clean mobile-first RTL, zero raw URL code)
 *  - Automated Telegram Bot alerts (rich HTML mode with clickable Arabic links)
 *  - 1-Click Manual WhatsApp Forwarding & Clipboard Copy in Admin / POS
 *  - Post-Checkout 1-Click Upsell addition updates
 */

import type { CartItem, Order, StoreSettings } from './types';
import { getFulfillmentHubLabel } from '@/lib/egypt-shipping';
import { formatWhatsAppPhone } from '@/lib/validation';
import { formatOrderAttributionLabel } from '@/lib/ad-attribution';

export const CAIRO_TIMEZONE = 'Africa/Cairo';
const RLM = '\u200F';

function rtl(line: string): string {
  return line ? `${RLM}${line}` : '';
}

export function escapeNotificationHtml(text: string | number | null | undefined): string {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatCairoDateTime(isoOrDate?: string | Date): string {
  const dt = isoOrDate ? new Date(isoOrDate) : new Date();
  const safeDate = Number.isNaN(dt.getTime()) ? new Date() : dt;
  try {
    return safeDate
      .toLocaleString('ar-EG', {
        timeZone: CAIRO_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
      .replace('، ', ' — ');
  } catch {
    return safeDate.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function formatCairoTime(isoOrDate?: string | Date): string {
  const dt = isoOrDate ? new Date(isoOrDate) : new Date();
  const safeDate = Number.isNaN(dt.getTime()) ? new Date() : dt;
  try {
    return safeDate.toLocaleTimeString('ar-EG', {
      timeZone: CAIRO_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return safeDate.toISOString().slice(11, 16);
  }
}

/**
 * Splits comma / newline / Arabic-comma / semicolon-separated recipient lists
 * and returns deduplicated trimmed entries.
 */
export function parseRecipientList(...rawInputs: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const input of rawInputs) {
    if (!input || typeof input !== 'string') continue;
    const parts = input.split(/[\n\r,;،؛]+/);
    for (const part of parts) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        result.push(cleaned);
      }
    }
  }
  return result;
}

/**
 * Splits a long notification message cleanly along line boundaries so neither
 * Telegram (4096 char limit) nor CallMeBot (URL length limit) truncates items.
 */
export function splitMessageIntoChunks(text: string, maxChars = 3900): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const lines = clean.split('\n');
  const chunks: string[] = [];
  let current = '';

  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = '';
    }
    if (line.length <= maxChars) {
      current = line;
    } else {
      let remaining = line;
      while (remaining.length > maxChars) {
        chunks.push(remaining.slice(0, maxChars));
        remaining = remaining.slice(maxChars);
      }
      current = remaining;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

export function getDeliveryMethodLabel(order: Order, storeSettings?: StoreSettings): string {
  const cityName = storeSettings?.cityName?.trim() || 'المدينة الرئيسية';
  const slot = order.deliveryBatchSlot || order.deliverySlot;
  if (order.deliveryMethod === 'store_pickup') {
    return order.pickupTime
      ? `استلام من الفرع — ${order.pickupTime}`
      : 'استلام فوري من الفرع';
  }
  if (order.deliveryMethod === 'bandar_fast') {
    return `توصيل فوري داخل ${cityName}`;
  }
  if (order.deliveryMethod === 'villages_scheduled') {
    const village = order.villageName || 'المناطق الفرعية';
    return slot ? `توصيل مجدول — ${village} — ${slot}` : `توصيل مجدول — ${village}`;
  }
  return `شحن محافظات — ${order.governorate || cityName}`;
}

export function getPaymentMethodLabel(order: Order): string {
  switch (order.paymentMethod) {
    case 'cod':
      return order.orderSource === 'pos' ? 'نقدي بالدرج' : 'الدفع عند الاستلام (كاش)';
    case 'instapay':
      return 'تحويل إنستاباي (InstaPay)';
    case 'vodafone_cash':
      return 'تحويل فودافون كاش / محفظة إلكترونية';
    case 'card':
      return 'بطاقة / ماكينة فيزا';
    case 'vip_wallet':
      return 'خصم كامل من محفظة VIP';
    case 'credit':
      return 'بيع آجل';
    case 'split':
      return 'دفع مقسّم';
    default:
      return String(order.paymentMethod || 'الدفع عند الاستلام');
  }
}

function getSplitMethodShortLabel(method: string): string {
  switch (method) {
    case 'cod':
      return 'كاش';
    case 'instapay':
      return 'إنستاباي';
    case 'vodafone_cash':
      return 'محفظة إلكترونية';
    case 'card':
      return 'فيزا';
    case 'vip_wallet':
      return 'محفظة VIP';
    case 'credit':
      return 'آجل';
    default:
      return method;
  }
}

function resolveItemSubDetails(item: CartItem): string[] {
  const details: string[] = [];

  const slots =
    item.isPartitionedBox && Array.isArray(item.partitionedSlots) && item.partitionedSlots.length > 0
      ? item.partitionedSlots
      : item.isPartitionedBox && Array.isArray(item.boxSlots) && item.boxSlots.length > 0
        ? item.boxSlots
        : null;

  if (slots) {
    details.push('تعبئة خانات البوكس:');
    slots.forEach((slot, sIdx) => {
      const slotNo = slot.slotNumber || slot.slotIndex || sIdx + 1;
      const grams = slot.slotGrams || slot.weightGrams;
      const gramsPart = grams ? ` — ${grams} جم` : '';
      const roastPart = slot.roastOption ? ` — ${slot.roastOption}` : '';
      details.push(`   خانة ${slotNo}: ${slot.productName}${gramsPart}${roastPart}`);
    });
  } else if (item.isCustomMix && Array.isArray(item.customBreakdown) && item.customBreakdown.length > 0) {
    details.push('مكونات التوليفة:');
    item.customBreakdown.forEach((part) => {
      const roastPart = part.roastOption ? ` — ${part.roastOption}` : '';
      details.push(`   ${part.productName}${roastPart} — ${part.weightGrams} جم (${part.percentage}%)`);
    });
  }

  if (item.isCoffeeBlend && item.coffeeBlendSpec) {
    const spec = item.coffeeBlendSpec;
    if (spec.baristaLabel) {
      details.push(`أوردر المطحنة: ${spec.baristaLabel}`);
    } else {
      const parts = [spec.roastLevel, spec.spicing, spec.grindType].filter(Boolean);
      if (parts.length > 0) details.push(`مواصفات البن: ${parts.join(' — ')}`);
    }
    if (spec.notes) {
      details.push(`ملاحظة التوليفة: ${spec.notes}`);
    }
  }

  if (Array.isArray(item.selectedAddons) && item.selectedAddons.length > 0) {
    const addonNames = item.selectedAddons
      .map((a) => (a.extraPrice > 0 ? `${a.name} (+${a.extraPrice})` : a.name))
      .join('، ');
    details.push(`إضافات: ${addonNames}`);
  }

  if (item.workerNotes && item.workerNotes.trim()) {
    details.push(`ملاحظة للعامل: ${item.workerNotes.trim()}`);
  }

  return details;
}

function buildCustomerWhatsAppLink(phone?: string | null): string {
  const digits = formatWhatsAppPhone(phone || undefined);
  return digits ? `https://wa.me/${digits}` : '';
}

function resolveOrderAdminUrl(orderNumber: string, siteUrl?: string): string {
  const base = (siteUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://hafsahnuts.com')
    .trim()
    .replace(/\/+$/, '');
  return `${base}/admin?tab=orders&q=${encodeURIComponent(orderNumber)}`;
}

export interface OrderFormatOptions {
  siteUrl?: string;
  includeAdminLink?: boolean;
  headerOverride?: string;
}

/**
 * Formats a clean, strictly RTL-locked, mobile-first Arabic Order Preparation Card for WhatsApp
 * (zero raw URL query clutter, zero Markdown bullet glitches, zero item truncation).
 */
export function formatOrderPrepText(
  order: Order,
  storeSettings?: StoreSettings,
  options: OrderFormatOptions = {}
): string {
  const storeName = storeSettings?.storeName?.trim() || 'محمصة حفصة للبن والمكسرات';
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  const currencyFull = currency === 'ج.م' ? 'جنيه مصري' : currency;
  const cityName = storeSettings?.cityName?.trim() || 'المدينة الرئيسية';

  const deliveryLabel = getDeliveryMethodLabel(order, storeSettings);
  const hubLabel = getFulfillmentHubLabel(order.fulfillmentHub);
  const paymentLabel = getPaymentMethodLabel(order);
  const itemsCount = order.items?.length || 0;
  const totalPieces = (order.items || []).reduce((sum, item) => sum + (item.quantity || 1), 0);
  const vipRedeemed = Number(order.vipRedeemedAmount || order.vipWalletRedeemed || 0);
  const header = options.headerOverride || `🔔 *طلب أونلاين جديد — جاهز للتجهيز*`;

  const lines: string[] = [
    rtl(header),
    rtl(`🏪 ${storeName}`),
    rtl(`رقم الطلب: *${order.orderNumber}*`),
    rtl(`التوقيت: ${formatCairoDateTime(order.createdAt)}`),
    '',
    rtl('👤 *بيانات العميل*'),
    rtl(`الاسم: *${order.customerName}*`),
    rtl(`الموبايل: ${order.customerPhone}`),
  ];

  if (order.customerAltPhone?.trim()) {
    lines.push(rtl(`موبايل بديل: ${order.customerAltPhone.trim()}`));
  }

  lines.push('');
  lines.push(rtl('📍 *التوصيل والعنوان*'));
  lines.push(rtl(`الاستلام: ${deliveryLabel}`));
  if (order.deliveryMethod !== 'governorate_shipping' && order.governorate?.trim()) {
    const areaLine =
      order.villageName?.trim() && order.deliveryMethod !== 'villages_scheduled'
        ? `${order.governorate.trim()} — ${order.villageName.trim()}`
        : order.governorate.trim();
    lines.push(rtl(`المحافظة: ${areaLine}`));
  }
  if (order.addressArea?.trim() || order.addressStreet?.trim()) {
    if (order.addressArea?.trim()) {
      lines.push(rtl(`المنطقة / الحي: ${order.addressArea.trim()}`));
    }
    if (order.addressStreet?.trim()) {
      lines.push(rtl(`الشارع: ${order.addressStreet.trim()}`));
    }
    if (order.addressDetails?.trim()) {
      lines.push(rtl(`العمارة وعلامة مميزة: ${order.addressDetails.trim()}`));
    }
  } else {
    lines.push(rtl(`العنوان: ${order.address || cityName}`));
  }
  lines.push(rtl(`التجهيز من: ${hubLabel}`));
  const attributionLabel = formatOrderAttributionLabel(order.adAttribution);
  if (attributionLabel) {
    lines.push(rtl(`مصدر الطلب: ${attributionLabel}`));
  }
  if (order.notes?.trim()) {
    lines.push(rtl(`ملاحظات العميل: ${order.notes.trim()}`));
  }

  lines.push('');
  lines.push(rtl('💳 *الدفع والتحويل*'));
  lines.push(rtl(`الطريقة: ${paymentLabel}`));
  if (
    order.paymentMethod === 'split' &&
    Array.isArray(order.paymentSplits) &&
    order.paymentSplits.length > 0
  ) {
    const splitDesc = order.paymentSplits
      .map((sp) => `${getSplitMethodShortLabel(sp.method)} ${sp.amount} ${currency}`)
      .join(' + ');
    lines.push(rtl(`تفاصيل التقسيم: ${splitDesc}`));
  }
  if (order.paymentReference?.trim()) {
    lines.push(rtl(`رقم التحويل: *${order.paymentReference.trim()}*`));
  }
  if (order.paymentReceiptImage) {
    lines.push(rtl('إيصال التحويل: مرفق صورة التحويل'));
  }

  lines.push('');
  const countSummary =
    itemsCount === totalPieces
      ? `(${itemsCount} ${itemsCount === 1 ? 'صنف' : 'أصناف'})`
      : `(${itemsCount} أصناف — ${totalPieces} عبوة)`;
  lines.push(rtl(`📋 *الأصناف المطلوبة* ${countSummary}`));

  (order.items || []).forEach((item) => {
    const weightText = item.customWeightGrams
      ? `${item.customWeightGrams} جم`
      : item.weightLabel || '';
    const roastText = item.roastOption || '';
    const specLine = [weightText, roastText].filter(Boolean).join(' — ');
    const qty = item.quantity || 1;
    const lineTotal = item.unitPrice * qty;

    lines.push(rtl(`▫️ *${item.productName}*`));
    if (specLine) {
      lines.push(rtl(`   الوزن والتحميص: ${specLine}`));
    }
    lines.push(rtl(`   الكمية: ${qty} — السعر: *${lineTotal} ${currency}*`));

    const subDetails = resolveItemSubDetails(item);
    for (const sub of subDetails) {
      lines.push(rtl(`   ${sub}`));
    }
  });

  lines.push('');
  lines.push(rtl('💰 *ملخص الحساب*'));
  lines.push(rtl(`قيمة الأصناف: ${order.subtotal} ${currency}`));
  lines.push(
    rtl(`الشحن: ${order.shippingCost === 0 ? 'مجاني' : `${order.shippingCost} ${currency}`}`)
  );
  if (order.discountAmount > 0) {
    const couponSuffix = order.couponCode ? ` — كوبون ${order.couponCode}` : '';
    lines.push(rtl(`الخصم: -${order.discountAmount} ${currency}${couponSuffix}`));
  }
  if ((order.taxAmount || 0) > 0) {
    const taxMode = order.taxInclusive ? 'شاملة' : 'مضافة';
    lines.push(rtl(`الضريبة (${order.taxRatePercent ?? 14}% ${taxMode}): ${order.taxAmount} ${currency}`));
  }
  if (vipRedeemed > 0) {
    lines.push(rtl(`خصم محفظة VIP: -${vipRedeemed} ${currency}`));
  }
  lines.push(rtl(`*الإجمالي المطلوب: ${order.total} ${currencyFull}*`));
  if ((order.vipCashbackEarned || 0) > 0) {
    const pendingTag = order.vipCashbackPending ? ' (بعد التسليم)' : '';
    lines.push(rtl(`كاش باك VIP: +${order.vipCashbackEarned} ${currency}${pendingTag}`));
  }

  if (options.includeAdminLink === true) {
    lines.push('');
    lines.push(rtl(`رابط الطلب: ${resolveOrderAdminUrl(order.orderNumber, options.siteUrl)}`));
  }

  return lines.join('\n');
}

/**
 * Formats the exact same complete, zero-truncation Arabic Order Preparation Card
 * in rich Telegram HTML mode (with tap-to-copy order number & phone, and clean Arabic links).
 */
export function formatOrderPrepTelegramHtml(
  order: Order,
  storeSettings?: StoreSettings,
  options: OrderFormatOptions = {}
): string {
  const e = escapeNotificationHtml;
  const storeName = storeSettings?.storeName?.trim() || 'محمصة حفصة للبن والمكسرات';
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  const currencyFull = currency === 'ج.م' ? 'جنيه مصري' : currency;
  const cityName = storeSettings?.cityName?.trim() || 'المدينة الرئيسية';

  const deliveryLabel = getDeliveryMethodLabel(order, storeSettings);
  const hubLabel = getFulfillmentHubLabel(order.fulfillmentHub);
  const paymentLabel = getPaymentMethodLabel(order);
  const itemsCount = order.items?.length || 0;
  const totalPieces = (order.items || []).reduce((sum, item) => sum + (item.quantity || 1), 0);
  const vipRedeemed = Number(order.vipRedeemedAmount || order.vipWalletRedeemed || 0);
  const customerWaLink = buildCustomerWhatsAppLink(order.customerPhone);
  const header =
    options.headerOverride ||
    `🔔 <b>طلب أونلاين جديد — جاهز للتجهيز</b>`;

  const lines: string[] = [
    rtl(header),
    rtl(`🏪 ${e(storeName)}`),
    rtl(`📦 <b>رقم الطلب:</b> <code>${e(order.orderNumber)}</code>`),
    rtl(`⏰ <b>التوقيت:</b> ${e(formatCairoDateTime(order.createdAt))}`),
    '',
    rtl('👤 <b>بيانات العميل</b>'),
    rtl(`الاسم: <b>${e(order.customerName)}</b>`),
    rtl(
      `الموبايل: <code>${e(order.customerPhone)}</code>${
        customerWaLink ? ` — <a href="${customerWaLink}">واتساب العميل</a>` : ''
      }`
    ),
  ];

  if (order.customerAltPhone?.trim()) {
    lines.push(rtl(`موبايل بديل: <code>${e(order.customerAltPhone.trim())}</code>`));
  }

  lines.push('');
  lines.push(rtl('📍 <b>التوصيل والعنوان</b>'));
  lines.push(rtl(`الاستلام: ${e(deliveryLabel)}`));
  if (order.deliveryMethod !== 'governorate_shipping' && order.governorate?.trim()) {
    const areaLine =
      order.villageName?.trim() && order.deliveryMethod !== 'villages_scheduled'
        ? `${order.governorate.trim()} — ${order.villageName.trim()}`
        : order.governorate.trim();
    lines.push(rtl(`المحافظة: ${e(areaLine)}`));
  }
  if (order.addressArea?.trim() || order.addressStreet?.trim()) {
    if (order.addressArea?.trim()) {
      lines.push(rtl(`المنطقة / الحي: <b>${e(order.addressArea.trim())}</b>`));
    }
    if (order.addressStreet?.trim()) {
      lines.push(rtl(`الشارع: <b>${e(order.addressStreet.trim())}</b>`));
    }
    if (order.addressDetails?.trim()) {
      lines.push(rtl(`العمارة وعلامة مميزة: ${e(order.addressDetails.trim())}`));
    }
  } else {
    lines.push(rtl(`العنوان: ${e(order.address || cityName)}`));
  }
  lines.push(rtl(`التجهيز من: ${e(hubLabel)}`));
  const htmlAttributionLabel = formatOrderAttributionLabel(order.adAttribution);
  if (htmlAttributionLabel) {
    lines.push(rtl(`مصدر الطلب: <b>${e(htmlAttributionLabel)}</b>`));
  }
  if (order.notes?.trim()) {
    lines.push(rtl(`ملاحظات العميل: <i>${e(order.notes.trim())}</i>`));
  }

  lines.push('');
  lines.push(rtl('💳 <b>الدفع والتحويل</b>'));
  lines.push(rtl(`الطريقة: <b>${e(paymentLabel)}</b>`));
  if (
    order.paymentMethod === 'split' &&
    Array.isArray(order.paymentSplits) &&
    order.paymentSplits.length > 0
  ) {
    const splitDesc = order.paymentSplits
      .map((sp) => `${getSplitMethodShortLabel(sp.method)} ${sp.amount} ${currency}`)
      .join(' + ');
    lines.push(rtl(`تفاصيل التقسيم: ${e(splitDesc)}`));
  }
  if (order.paymentReference?.trim()) {
    lines.push(rtl(`رقم التحويل: <code>${e(order.paymentReference.trim())}</code>`));
  }
  if (order.paymentReceiptImage) {
    lines.push(rtl('إيصال التحويل: ✅ مرفق صورة التحويل'));
  }

  lines.push('');
  const countSummary =
    itemsCount === totalPieces
      ? `(${itemsCount} ${itemsCount === 1 ? 'صنف' : 'أصناف'})`
      : `(${itemsCount} أصناف — ${totalPieces} عبوة)`;
  lines.push(rtl(`📋 <b>الأصناف المطلوبة</b> ${e(countSummary)}`));

  (order.items || []).forEach((item) => {
    const weightText = item.customWeightGrams
      ? `${item.customWeightGrams} جم`
      : item.weightLabel || '';
    const roastText = item.roastOption || '';
    const specLine = [weightText, roastText].filter(Boolean).join(' — ');
    const qty = item.quantity || 1;
    const lineTotal = item.unitPrice * qty;

    lines.push(rtl(`▫️ <b>${e(item.productName)}</b>`));
    if (specLine) {
      lines.push(rtl(`   الوزن والتحميص: ${e(specLine)}`));
    }
    lines.push(rtl(`   الكمية: ${qty} — السعر: <b>${lineTotal} ${e(currency)}</b>`));

    const subDetails = resolveItemSubDetails(item);
    for (const sub of subDetails) {
      lines.push(rtl(`   <i>${e(sub)}</i>`));
    }
  });

  lines.push('');
  lines.push(rtl('💰 <b>ملخص الحساب</b>'));
  lines.push(rtl(`قيمة الأصناف: ${order.subtotal} ${e(currency)}`));
  lines.push(
    rtl(`الشحن: ${order.shippingCost === 0 ? 'مجاني' : `${order.shippingCost} ${e(currency)}`}`)
  );
  if (order.discountAmount > 0) {
    const couponSuffix = order.couponCode ? ` — كوبون ${e(order.couponCode)}` : '';
    lines.push(rtl(`الخصم: -${order.discountAmount} ${e(currency)}${couponSuffix}`));
  }
  if ((order.taxAmount || 0) > 0) {
    const taxMode = order.taxInclusive ? 'شاملة' : 'مضافة';
    lines.push(
      rtl(`الضريبة (${order.taxRatePercent ?? 14}% ${taxMode}): ${order.taxAmount} ${e(currency)}`)
    );
  }
  if (vipRedeemed > 0) {
    lines.push(rtl(`خصم محفظة VIP: -${vipRedeemed} ${e(currency)}`));
  }
  lines.push(rtl(`🏷️ <b>الإجمالي المطلوب: ${order.total} ${e(currencyFull)}</b>`));
  if ((order.vipCashbackEarned || 0) > 0) {
    const pendingTag = order.vipCashbackPending ? ' (بعد التسليم)' : '';
    lines.push(rtl(`كاش باك VIP: +${order.vipCashbackEarned} ${e(currency)}${pendingTag}`));
  }

  if (options.includeAdminLink !== false) {
    const adminUrl = resolveOrderAdminUrl(order.orderNumber, options.siteUrl);
    lines.push('');
    lines.push(rtl(`🔗 <a href="${adminUrl}">فتح تفاصيل الطلب في لوحة الإدارة</a>`));
  }

  return lines.join('\n');
}

export function formatOrderReceiptCaption(order: Order, storeSettings?: StoreSettings): string {
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  const refPart = order.paymentReference?.trim() ? ` — مرجع: ${order.paymentReference.trim()}` : '';
  return rtl(
    `🧾 إيصال تحويل الطلب ${order.orderNumber} — ${order.customerName} — ${getPaymentMethodLabel(order)} (${order.total} ${currency}${refPart})`
  );
}

export function formatUpsellUpdateText(
  order: Order,
  addedItem: CartItem,
  storeSettings?: StoreSettings
): string {
  const storeName = storeSettings?.storeName?.trim() || 'محمصة حفصة للبن والمكسرات';
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  return [
    rtl(`➕ *تحديث على الطلب ${order.orderNumber} — إضافة سريعة*`),
    rtl(`🏪 ${storeName}`),
    '',
    rtl(`العميل: *${order.customerName}* — ${order.customerPhone}`),
    rtl(`الصنف المضاف: *${addedItem.productName}*`),
    rtl(`الوزن: ${addedItem.weightLabel} — الكمية: ${addedItem.quantity} — السعر: *${addedItem.unitPrice * addedItem.quantity} ${currency}*`),
    rtl(`*الإجمالي الجديد للطلب: ${order.total} ${currency}*`),
    rtl(`التوقيت: ${formatCairoTime()}`),
  ].join('\n');
}

export function formatUpsellUpdateTelegramHtml(
  order: Order,
  addedItem: CartItem,
  storeSettings?: StoreSettings
): string {
  const e = escapeNotificationHtml;
  const storeName = storeSettings?.storeName?.trim() || 'محمصة حفصة للبن والمكسرات';
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  return [
    rtl(`➕ <b>تحديث على الطلب <code>${e(order.orderNumber)}</code> — إضافة سريعة</b>`),
    rtl(`🏪 ${e(storeName)}`),
    '',
    rtl(`العميل: <b>${e(order.customerName)}</b> — <code>${e(order.customerPhone)}</code>`),
    rtl(`الصنف المضاف: <b>${e(addedItem.productName)}</b>`),
    rtl(
      `الوزن: ${e(addedItem.weightLabel)} — الكمية: ${addedItem.quantity} — السعر: <b>${addedItem.unitPrice * addedItem.quantity} ${e(currency)}</b>`
    ),
    rtl(`<b>الإجمالي الجديد للطلب: ${order.total} ${e(currency)}</b>`),
    rtl(`التوقيت: ${e(formatCairoTime())}`),
  ].join('\n');
}
