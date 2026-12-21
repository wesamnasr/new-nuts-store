/**
 * Shared Order Preparation Notification Formatter (`src/core/domain/order-notification-formatter.ts`)
 *
 * Pure domain module (zero HTTP, zero UI): formats complete, zero-truncation Arabic
 * order preparation cards for:
 *  - Automated Telegram Bot alerts (HTML mode)
 *  - Automated WhatsApp Gateway alerts (WhatsApp Markdown)
 *  - 1-Click Manual WhatsApp Forwarding & Clipboard Copy in Admin / POS
 *  - Post-Checkout 1-Click Upsell addition updates
 */

import type { CartItem, Order, StoreSettings } from './types';
import { getFulfillmentHubLabel } from '@/lib/egypt-shipping';
import { formatWhatsAppPhone } from '@/lib/validation';

export const CAIRO_TIMEZONE = 'Africa/Cairo';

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
    return safeDate.toLocaleString('ar-EG', {
      timeZone: CAIRO_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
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
      ? `استلام من الفرع (${order.pickupTime})`
      : 'استلام فوري من الفرع';
  }
  if (order.deliveryMethod === 'bandar_fast') {
    return `توصيل فوري داخل ${cityName}`;
  }
  if (order.deliveryMethod === 'villages_scheduled') {
    const village = order.villageName || 'المناطق الفرعية';
    return slot ? `دورة توصيل مجدولة (${village} — ${slot})` : `دورة توصيل مجدولة (${village})`;
  }
  return `شحن محافظات (${order.governorate || cityName})`;
}

export function getPaymentMethodLabel(order: Order): string {
  switch (order.paymentMethod) {
    case 'cod':
      return order.orderSource === 'pos'
        ? 'نقدي بالدرج'
        : 'الدفع عند الاستلام (كاش)';
    case 'instapay':
      return 'تحويل إنستاباي (InstaPay)';
    case 'vodafone_cash':
      return 'تحويل محفظة إلكترونية / فودافون كاش';
    case 'card':
      return 'بطاقة / ماكينة فيزا';
    case 'vip_wallet':
      return 'خصم كامل من محفظة VIP';
    case 'credit':
      return 'بيع آجل';
    case 'split':
      return 'دفع مقسّم (أكثر من وسيلة)';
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
      const roastPart = slot.roastOption ? ` (${slot.roastOption})` : '';
      details.push(`   • خانة ${slotNo}: ${slot.productName}${gramsPart}${roastPart}`);
    });
  } else if (item.isCustomMix && Array.isArray(item.customBreakdown) && item.customBreakdown.length > 0) {
    details.push('مكونات التوليفة المخصصة:');
    item.customBreakdown.forEach((part) => {
      const roastPart = part.roastOption ? ` (${part.roastOption})` : '';
      details.push(`   • ${part.productName}${roastPart} — ${part.weightGrams} جم (${part.percentage}%)`);
    });
  }

  if (item.isCoffeeBlend && item.coffeeBlendSpec) {
    const spec = item.coffeeBlendSpec;
    if (spec.baristaLabel) {
      details.push(`أوردر المطحنة: ${spec.baristaLabel}`);
    } else {
      const parts = [spec.roastLevel, spec.spicing, spec.grindType].filter(Boolean);
      if (parts.length > 0) details.push(`مواصفات البن: ${parts.join(' • ')}`);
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
    details.push(`ملاحظة التجهيز للعامل: ${item.workerNotes.trim()}`);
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
 * Formats a complete, zero-truncation Arabic Order Preparation Card for WhatsApp
 * (also ideal for 1-click forwarding to a team preparation group or clipboard copy).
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
  const totalPieces = (order.items || []).reduce((sum, item) => sum + (item.quantity || 1), 0);
  const vipRedeemed = Number(order.vipRedeemedAmount || order.vipWalletRedeemed || 0);
  const customerWaLink = buildCustomerWhatsAppLink(order.customerPhone);
  const header = options.headerOverride || `🔔 *طلب أونلاين جديد — جاهز للتجهيز*`;

  const lines: string[] = [
    header,
    `🏪 *${storeName}*`,
    '━━━━━━━━━━━━━━━━━━━━',
    `📦 *رقم الطلب:* #${order.orderNumber}`,
    `⏰ *توقيت الطلب:* ${formatCairoDateTime(order.createdAt)}`,
    '',
    '👤 *بيانات العميل:*',
    `• الاسم: *${order.customerName}*`,
    `• الموبايل: ${order.customerPhone}`,
  ];

  if (order.customerAltPhone?.trim()) {
    lines.push(`• موبايل بديل: ${order.customerAltPhone.trim()}`);
  }
  if (customerWaLink) {
    lines.push(`• واتساب العميل: ${customerWaLink}`);
  }

  lines.push('');
  lines.push('📍 *التوصيل والعنوان:*');
  lines.push(`• نوع الاستلام: ${deliveryLabel}`);
  if (order.governorate?.trim()) {
    const areaLine = order.villageName?.trim()
      ? `${order.governorate.trim()} — ${order.villageName.trim()}`
      : order.governorate.trim();
    lines.push(`• المحافظة / المنطقة: ${areaLine}`);
  }
  if (order.deliveryBatchSlot || order.deliverySlot) {
    lines.push(`• موعد الدورة: ${order.deliveryBatchSlot || order.deliverySlot}`);
  }
  lines.push(`• العنوان التفصيلي: ${order.address || cityName}`);
  lines.push(`• مخزن التجهيز: ${hubLabel}`);
  if (order.notes?.trim()) {
    lines.push(`📝 *ملاحظات العميل:* ${order.notes.trim()}`);
  }

  lines.push('');
  lines.push(`💳 *الدفع والتحويل:*`);
  lines.push(`• طريقة الدفع: *${paymentLabel}*`);
  if (order.paymentMethod === 'split' && Array.isArray(order.paymentSplits) && order.paymentSplits.length > 0) {
    const splitDesc = order.paymentSplits
      .map((sp) => `${getSplitMethodShortLabel(sp.method)}: ${sp.amount} ${currency}`)
      .join(' + ');
    lines.push(`• تفاصيل التقسيم: ${splitDesc}`);
  }
  if (order.paymentReference?.trim()) {
    lines.push(`• رقم / حساب التحويل: *${order.paymentReference.trim()}*`);
  }
  if (order.paymentReceiptImage) {
    lines.push('• إيصال التحويل: ✅ مرفق سكرين شوت التحويل');
  }

  lines.push('');
  lines.push(`📋 *الأصناف المطلوبة (${order.items?.length || 0} صنف • ${totalPieces} عبوة):*`);
  (order.items || []).forEach((item, idx) => {
    const weightDesc = item.customWeightGrams
      ? ` (${item.customWeightGrams} جم)`
      : item.weightLabel
        ? ` (${item.weightLabel})`
        : '';
    const roastDesc = item.roastOption ? ` [${item.roastOption}]` : '';
    const qty = item.quantity || 1;
    const lineTotal = item.unitPrice * qty;
    lines.push(`${idx + 1}. *${item.productName}*${weightDesc}${roastDesc} × ${qty} = *${lineTotal} ${currency}*`);

    const subDetails = resolveItemSubDetails(item);
    for (const sub of subDetails) {
      lines.push(`   ${sub}`);
    }
  });

  lines.push('━━━━━━━━━━━━━━━━━━━━');
  lines.push(`💰 قيمة الأصناف: ${order.subtotal} ${currency}`);
  lines.push(
    `🛵 تكلفة الشحن: ${order.shippingCost === 0 ? 'مجاني' : `${order.shippingCost} ${currency}`}`
  );
  if (order.discountAmount > 0) {
    const couponSuffix = order.couponCode ? ` (كوبون: ${order.couponCode})` : '';
    lines.push(`🎟️ الخصم: -${order.discountAmount} ${currency}${couponSuffix}`);
  }
  if ((order.taxAmount || 0) > 0) {
    const taxMode = order.taxInclusive ? 'شاملة بالسعر' : 'مضافة';
    lines.push(
      `🧾 الضريبة (${order.taxRatePercent ?? 14}% ${taxMode}): ${order.taxAmount} ${currency}`
    );
  }
  if (vipRedeemed > 0) {
    lines.push(`👑 خصم محفظة VIP: -${vipRedeemed} ${currency}`);
  }
  lines.push(`🏷️ *الإجمالي النهائي المطلوب: ${order.total} ${currencyFull}*`);
  if ((order.vipCashbackEarned || 0) > 0) {
    const pendingTag = order.vipCashbackPending ? ' (معلّق لحين التسليم)' : '';
    lines.push(`✨ كاش باك VIP: +${order.vipCashbackEarned} ${currency}${pendingTag}`);
  }

  if (options.includeAdminLink !== false) {
    lines.push('');
    lines.push(`🔗 فتح الطلب بالنظام: ${resolveOrderAdminUrl(order.orderNumber, options.siteUrl)}`);
  }

  return lines.join('\n');
}

/**
 * Formats the exact same complete, zero-truncation Arabic Order Preparation Card
 * in rich Telegram HTML mode (with tap-to-copy order number & phone, and clickable links).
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
  const totalPieces = (order.items || []).reduce((sum, item) => sum + (item.quantity || 1), 0);
  const vipRedeemed = Number(order.vipRedeemedAmount || order.vipWalletRedeemed || 0);
  const customerWaLink = buildCustomerWhatsAppLink(order.customerPhone);
  const header =
    options.headerOverride ||
    `🔔 <b>طلب أونلاين جديد — جاهز للتجهيز | ${e(storeName)}</b>`;

  const lines: string[] = [
    header,
    '━━━━━━━━━━━━━━━━━━━━',
    `📦 <b>رقم الطلب:</b> <code>#${e(order.orderNumber)}</code>`,
    `⏰ <b>توقيت الطلب:</b> ${e(formatCairoDateTime(order.createdAt))}`,
    '',
    '👤 <b>بيانات العميل:</b>',
    `• <b>الاسم:</b> ${e(order.customerName)}`,
    `• <b>الموبايل:</b> <code>${e(order.customerPhone)}</code>${
      customerWaLink ? ` — <a href="${customerWaLink}">مراسلة واتساب</a>` : ''
    }`,
  ];

  if (order.customerAltPhone?.trim()) {
    lines.push(`• <b>موبايل بديل:</b> <code>${e(order.customerAltPhone.trim())}</code>`);
  }

  lines.push('');
  lines.push('📍 <b>التوصيل والعنوان:</b>');
  lines.push(`• <b>نوع الاستلام:</b> ${e(deliveryLabel)}`);
  if (order.governorate?.trim()) {
    const areaLine = order.villageName?.trim()
      ? `${order.governorate.trim()} — ${order.villageName.trim()}`
      : order.governorate.trim();
    lines.push(`• <b>المحافظة / المنطقة:</b> ${e(areaLine)}`);
  }
  if (order.deliveryBatchSlot || order.deliverySlot) {
    lines.push(`• <b>موعد الدورة:</b> ${e(order.deliveryBatchSlot || order.deliverySlot)}`);
  }
  lines.push(`• <b>العنوان التفصيلي:</b> ${e(order.address || cityName)}`);
  lines.push(`• <b>مخزن التجهيز:</b> ${e(hubLabel)}`);
  if (order.notes?.trim()) {
    lines.push(`📝 <b>ملاحظات العميل:</b> <i>${e(order.notes.trim())}</i>`);
  }

  lines.push('');
  lines.push('💳 <b>الدفع والتحويل:</b>');
  lines.push(`• <b>طريقة الدفع:</b> <b>${e(paymentLabel)}</b>`);
  if (order.paymentMethod === 'split' && Array.isArray(order.paymentSplits) && order.paymentSplits.length > 0) {
    const splitDesc = order.paymentSplits
      .map((sp) => `${getSplitMethodShortLabel(sp.method)}: ${sp.amount} ${currency}`)
      .join(' + ');
    lines.push(`• <b>تفاصيل التقسيم:</b> ${e(splitDesc)}`);
  }
  if (order.paymentReference?.trim()) {
    lines.push(`• <b>رقم / حساب التحويل:</b> <code>${e(order.paymentReference.trim())}</code>`);
  }
  if (order.paymentReceiptImage) {
    lines.push('• <b>إيصال التحويل:</b> ✅ مرفق سكرين شوت التحويل');
  }

  lines.push('');
  lines.push(
    `📋 <b>الأصناف المطلوبة (${order.items?.length || 0} صنف • ${totalPieces} عبوة):</b>`
  );
  (order.items || []).forEach((item, idx) => {
    const weightDesc = item.customWeightGrams
      ? ` (${e(item.customWeightGrams)} جم)`
      : item.weightLabel
        ? ` (${e(item.weightLabel)})`
        : '';
    const roastDesc = item.roastOption ? ` [${e(item.roastOption)}]` : '';
    const qty = item.quantity || 1;
    const lineTotal = item.unitPrice * qty;
    lines.push(
      `${idx + 1}. <b>${e(item.productName)}</b>${weightDesc}${roastDesc} × ${qty} = <b>${lineTotal} ${e(currency)}</b>`
    );

    const subDetails = resolveItemSubDetails(item);
    for (const sub of subDetails) {
      lines.push(`   <i>${e(sub)}</i>`);
    }
  });

  lines.push('━━━━━━━━━━━━━━━━━━━━');
  lines.push(`💰 <b>قيمة الأصناف:</b> ${order.subtotal} ${e(currency)}`);
  lines.push(
    `🛵 <b>تكلفة الشحن:</b> ${order.shippingCost === 0 ? 'مجاني' : `${order.shippingCost} ${e(currency)}`}`
  );
  if (order.discountAmount > 0) {
    const couponSuffix = order.couponCode ? ` (كوبون: ${e(order.couponCode)})` : '';
    lines.push(`🎟️ <b>الخصم:</b> -${order.discountAmount} ${e(currency)}${couponSuffix}`);
  }
  if ((order.taxAmount || 0) > 0) {
    const taxMode = order.taxInclusive ? 'شاملة بالسعر' : 'مضافة';
    lines.push(
      `🧾 <b>الضريبة (${order.taxRatePercent ?? 14}% ${taxMode}):</b> ${order.taxAmount} ${e(currency)}`
    );
  }
  if (vipRedeemed > 0) {
    lines.push(`👑 <b>خصم محفظة VIP:</b> -${vipRedeemed} ${e(currency)}`);
  }
  lines.push(`🏷️ <b>الإجمالي النهائي المطلوب:</b> <b>${order.total} ${e(currencyFull)}</b>`);
  if ((order.vipCashbackEarned || 0) > 0) {
    const pendingTag = order.vipCashbackPending ? ' (معلّق لحين التسليم)' : '';
    lines.push(`✨ <b>كاش باك VIP:</b> +${order.vipCashbackEarned} ${e(currency)}${pendingTag}`);
  }

  if (options.includeAdminLink !== false) {
    const adminUrl = resolveOrderAdminUrl(order.orderNumber, options.siteUrl);
    lines.push('');
    lines.push(`🔗 <a href="${adminUrl}">فتح تفاصيل الطلب في لوحة الإدارة</a>`);
  }

  return lines.join('\n');
}

export function formatOrderReceiptCaption(order: Order, storeSettings?: StoreSettings): string {
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  const refPart = order.paymentReference?.trim() ? ` | مرجع: ${order.paymentReference.trim()}` : '';
  return `🧾 إيصال تحويل الطلب #${order.orderNumber} — ${order.customerName} (${getPaymentMethodLabel(order)} — ${order.total} ${currency}${refPart})`;
}

export function formatUpsellUpdateText(
  order: Order,
  addedItem: CartItem,
  storeSettings?: StoreSettings
): string {
  const storeName = storeSettings?.storeName?.trim() || 'محمصة حفصة للبن والمكسرات';
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  return [
    `➕ *تحديث على الطلب #${order.orderNumber} (إضافة سريعة)*`,
    `🏪 ${storeName}`,
    '━━━━━━━━━━━━━━━━━━━━',
    `👤 العميل: *${order.customerName}* (${order.customerPhone})`,
    `🆕 *الصنف المضاف:* ${addedItem.productName} (${addedItem.weightLabel}) × ${addedItem.quantity} = *${addedItem.unitPrice * addedItem.quantity} ${currency}*`,
    `🏷️ *الإجمالي الجديد بعد الإضافة:* *${order.total} ${currency}*`,
    `⏰ التوقيت: ${formatCairoTime()}`,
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
    `➕ <b>تحديث على الطلب <code>#${e(order.orderNumber)}</code> (إضافة سريعة)</b>`,
    `🏪 ${e(storeName)}`,
    '━━━━━━━━━━━━━━━━━━━━',
    `👤 <b>العميل:</b> ${e(order.customerName)} (<code>${e(order.customerPhone)}</code>)`,
    `🆕 <b>الصنف المضاف:</b> <b>${e(addedItem.productName)}</b> (${e(addedItem.weightLabel)}) × ${addedItem.quantity} = <b>${addedItem.unitPrice * addedItem.quantity} ${e(currency)}</b>`,
    `🏷️ <b>الإجمالي الجديد بعد الإضافة:</b> <b>${order.total} ${e(currency)}</b>`,
    `⏰ <b>التوقيت:</b> ${e(formatCairoTime())}`,
  ].join('\n');
}
