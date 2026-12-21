/**
 * Telegram Bot Webhook & Instant Push Notifications Engine
 * Target: ميزان كلاود للتجارة الذكية (MizanPOS White-Label Blueprint)
 *
 * Provides automated instant alerts to roastery management & preparation team on:
 * 1. New Online Orders (Full zero-truncation items, custom boxes, coffee blends, customer, address, payment ref, receipt photo)
 * 2. Post-Checkout 1-Click Upsell additions on online orders
 * 3. Supply Invoices (Admin chat only — never sent to prep group)
 * 4. Cashier Shift Closing Z-Report (Admin chat only — never sent to prep group)
 * 5. Critical Low-Stock & Inventory Adjustments (Admin chat only)
 */

import type {
  CartItem,
  InventoryAdjustment,
  Order,
  PosShift,
  StoreSettings,
  SupplyInvoice,
} from '@/types/store';
import {
  escapeNotificationHtml,
  formatCairoTime,
  formatOrderPrepTelegramHtml,
  formatOrderReceiptCaption,
  formatUpsellUpdateTelegramHtml,
  parseRecipientList,
  splitMessageIntoChunks,
} from '@/core/domain/order-notification-formatter';

export interface TelegramNotificationResult {
  success: boolean;
  skipped?: boolean;
  messageId?: number;
  sentCount?: number;
  failedCount?: number;
  recipientResults?: Array<{
    chatId: string;
    success: boolean;
    messageId?: number;
    error?: string;
  }>;
  error?: string;
}

export type TelegramNotificationEventType =
  | 'new_order'
  | 'order_upsell'
  | 'supply_invoice'
  | 'z_report'
  | 'low_stock'
  | 'inventory_adjustment';

export interface LowStockAlertItem {
  productId: string;
  productName: string;
  previousStockKg: number;
  remainingStockKg: number;
}

export interface TelegramSendOptions {
  timeoutMs?: number;
  bypassDesktopGuard?: boolean;
  manualDispatch?: boolean;
}

/**
 * Escapes characters that have special meaning in Telegram HTML mode
 */
export function escapeTelegramHtml(text: string | number | null | undefined): string {
  return escapeNotificationHtml(text);
}

function isDesktopOutboundDisabled(bypass?: boolean): boolean {
  if (bypass) return false;
  return process.env.HAFSA_DESKTOP_HUB === '1' || process.env.HAFSA_LOCAL_DB_ONLY === '1';
}

function validateBotToken(token?: string | null): { valid: boolean; clean: string; error?: string } {
  const clean = (token || '').trim();
  if (!clean) {
    return { valid: false, clean: '', error: 'Missing Telegram bot token' };
  }
  if (
    clean.startsWith('YOUR_') ||
    clean === 'TELEGRAM_BOT_TOKEN' ||
    clean.length < 15 ||
    !clean.includes(':')
  ) {
    return { valid: false, clean: '', error: 'Invalid or placeholder Telegram bot token' };
  }
  return { valid: true, clean };
}

/**
 * Sends a single HTML-formatted chunk to Telegram Bot API.
 */
async function sendSingleTelegramChunk(
  cleanToken: string,
  cleanChatId: string,
  chunkHtml: string,
  timeoutMs: number
): Promise<TelegramNotificationResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`https://api.telegram.org/bot${cleanToken}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: cleanChatId,
        text: chunkHtml,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });

    clearTimeout(timer);

    const json = await res.json().catch(() => ({}));
    if (res.ok && json.ok) {
      return {
        success: true,
        messageId: json.result?.message_id,
      };
    }

    return {
      success: false,
      error: json.description || `HTTP ${res.status}: ${res.statusText}`,
    };
  } catch (err: any) {
    clearTimeout(timer);
    return {
      success: false,
      error:
        err?.name === 'AbortError'
          ? 'Telegram Bot API request timed out'
          : err?.message || 'Network communication error',
    };
  }
}

/**
 * Sends a raw HTML-formatted message to Telegram Bot API (auto-chunks > 3950 chars safely).
 */
export async function sendRawTelegramMessage(
  token?: string | null,
  chatId?: string | null,
  htmlText?: string | null,
  timeoutMs = 7000,
  options: TelegramSendOptions = {}
): Promise<TelegramNotificationResult> {
  if (isDesktopOutboundDisabled(options.bypassDesktopGuard)) {
    return {
      success: false,
      skipped: true,
      error: 'Standalone Desktop Local Mode — outbound Telegram webhooks disabled',
    };
  }

  const tokenCheck = validateBotToken(token);
  const cleanChatId = (chatId || '').trim();
  const cleanText = (htmlText || '').trim();

  if (!tokenCheck.valid || !cleanChatId || !cleanText) {
    return {
      success: false,
      skipped: true,
      error: tokenCheck.error || 'Missing Telegram bot token, chat ID, or message text',
    };
  }

  const chunks = splitMessageIntoChunks(cleanText, 3950);
  let lastMessageId: number | undefined;
  for (const chunk of chunks) {
    const res = await sendSingleTelegramChunk(
      tokenCheck.clean,
      cleanChatId,
      chunk,
      options.timeoutMs ?? timeoutMs
    );
    if (!res.success) {
      return res;
    }
    lastMessageId = res.messageId;
  }

  return {
    success: true,
    messageId: lastMessageId,
  };
}

/**
 * Sends a base64 Data-URL image (such as a customer's InstaPay/Vodafone Cash transfer receipt)
 * directly to a Telegram chat using Bot API `sendPhoto`.
 */
export async function sendRawTelegramPhoto(
  token?: string | null,
  chatId?: string | null,
  imageDataUrl?: string | null,
  caption?: string | null,
  timeoutMs = 9000,
  options: TelegramSendOptions = {}
): Promise<TelegramNotificationResult> {
  if (isDesktopOutboundDisabled(options.bypassDesktopGuard)) {
    return {
      success: false,
      skipped: true,
      error: 'Standalone Desktop Local Mode — outbound Telegram photo disabled',
    };
  }

  const tokenCheck = validateBotToken(token);
  const cleanChatId = (chatId || '').trim();
  if (!tokenCheck.valid || !cleanChatId || !imageDataUrl) {
    return { success: false, skipped: true, error: 'Missing Telegram photo parameters' };
  }

  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    imageDataUrl.trim()
  );
  if (!match) {
    return { success: false, skipped: true, error: 'Unsupported receipt image format' };
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = mimeType.split('/')[1] || 'jpg';
  const rawBuffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (rawBuffer.length === 0) {
    return { success: false, skipped: true, error: 'Empty receipt image payload' };
  }

  const formData = new FormData();
  formData.append('chat_id', cleanChatId);
  formData.append(
    'photo',
    new Blob([new Uint8Array(rawBuffer)], { type: mimeType }),
    `receipt.${ext}`
  );
  if (caption?.trim()) {
    formData.append('caption', caption.trim().slice(0, 1000));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? timeoutMs);

  try {
    const res = await fetch(`https://api.telegram.org/bot${tokenCheck.clean}/sendPhoto`, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.ok) {
      return { success: true, messageId: json.result?.message_id };
    }
    return {
      success: false,
      error: json.description || `HTTP ${res.status}: ${res.statusText}`,
    };
  } catch (err: any) {
    clearTimeout(timer);
    return {
      success: false,
      error:
        err?.name === 'AbortError'
          ? 'Telegram photo upload timed out'
          : err?.message || 'Telegram photo network error',
    };
  }
}

/**
 * Formats a new incoming online order into a complete, zero-truncation Arabic Telegram message
 */
export function formatOrderTelegramMessage(
  order: Order,
  storeSettings?: StoreSettings
): string {
  return formatOrderPrepTelegramHtml(order, storeSettings);
}

/**
 * Formats a supply invoice update into an Arabic Telegram alert
 */
export function formatSupplyInvoiceTelegramMessage(
  invoice: SupplyInvoice,
  storeSettings?: StoreSettings
): string {
  const storeName = storeSettings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  const statusLabel =
    invoice.status === 'approved'
      ? '✅ تم اعتماد الفاتورة وتحديث المخزون الفعلي'
      : invoice.status === 'rejected'
        ? '❌ تم رفض الفاتورة من الإدارة'
        : '⏳ مسودة توريد جديدة مرفوعة بانتظار اعتماد الإدارة';

  const itemsFormatted = (invoice.items || [])
    .map((item, idx) => {
      return `${idx + 1}. <b>${escapeTelegramHtml(item.productName)}</b>: ${item.quantityKg} × ${item.costPerKg} = <b>${item.totalCost} ${escapeTelegramHtml(currency)}</b>`;
    })
    .slice(0, 12)
    .join('\n');

  const extraCount = (invoice.items?.length || 0) - 12;
  const extraText = extraCount > 0 ? `\n<i>... وعدد ${extraCount} أصناف توريد أخرى</i>` : '';

  return `📦 <b>فاتورة توريد مخزون | ${escapeTelegramHtml(storeName)}</b>
━━━━━━━━━━━━━━━━━━━━
📑 <b>رقم الفاتورة:</b> <code>${escapeTelegramHtml(invoice.invoiceNumber)}</code>
🏢 <b>المورد:</b> ${escapeTelegramHtml(invoice.supplierName)}
📊 <b>الحالة:</b> ${statusLabel}
💵 <b>إجمالي قيمة التوريد:</b> <b>${invoice.totalAmount} ${escapeTelegramHtml(currency)}</b>
${invoice.notes ? `📝 <b>ملاحظات المورد:</b> <i>${escapeTelegramHtml(invoice.notes)}</i>\n` : ''}${invoice.adminNotes ? `✍️ <b>ملاحظات الإدارة:</b> <i>${escapeTelegramHtml(invoice.adminNotes)}</i>\n` : ''}
📋 <b>أصناف الفاتورة:</b>
${itemsFormatted}${extraText}
━━━━━━━━━━━━━━━━━━━━
⏰ <b>التوقيت:</b> ${escapeTelegramHtml(formatCairoTime())}`;
}

/**
 * Formats a cashier shift closing Z-Report into an Arabic Telegram alert
 */
export function formatShiftZReportTelegramMessage(
  shift: PosShift,
  storeSettings?: StoreSettings
): string {
  const storeName = storeSettings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  const variance = shift.variance ?? shift.cashDifference ?? 0;
  const varianceLabel =
    variance === 0
      ? `✅ مطابق تماماً (0 ${escapeTelegramHtml(currency)} عجز / زيادة)`
      : variance > 0
        ? `🟢 زيادة بالدرج: +${variance} ${escapeTelegramHtml(currency)}`
        : `🔴 عجز بالدرج: ${variance} ${escapeTelegramHtml(currency)}`;

  return `🧾 <b>تقفيل وردية الكاشير (Z-Report) | ${escapeTelegramHtml(storeName)}</b>
━━━━━━━━━━━━━━━━━━━━
🔢 <b>رقم الوردية:</b> <code>${escapeTelegramHtml(shift.shiftNumber)}</code>
👤 <b>كاشير الصالة:</b> ${escapeTelegramHtml(shift.cashierName)}
🕒 <b>فترة الوردية:</b> ${escapeTelegramHtml(shift.shiftPeriod)}
📦 <b>إجمالي الفواتير الصادرة:</b> ${shift.ordersCount} فاتورة
━━━━━━━━━━━━━━━━━━━━
💵 <b>إجمالي المبيعات الكلي:</b> <b>${shift.totalRevenue} ${escapeTelegramHtml(currency)}</b>
💰 <b>عهدة الكاش الفعلية بالدرج:</b> <b>${shift.actualClosingCash ?? shift.actualCash ?? 0} ${escapeTelegramHtml(currency)}</b>
   (المتوقع دفترياً: ${shift.expectedCashInDrawer ?? shift.expectedCash ?? 0} ${escapeTelegramHtml(currency)})${(shift.riderCodSettledTotal || 0) > 0 ? `\n🛵 <b>توريدات عهدة المناديب (COD) بالدرج:</b> <b>+${shift.riderCodSettledTotal} ${escapeTelegramHtml(currency)}</b>` : ''}
💳 <b>مبيعات ماكينة الفيزا (Card):</b> <b>${shift.cardSalesTotal ?? shift.cardSales ?? 0} ${escapeTelegramHtml(currency)}</b>
📱 <b>مدفوعات المحافظ الإلكترونية:</b> ${(shift.vodafoneCashTotal || 0) + (shift.instapayTotal || 0)} ${escapeTelegramHtml(currency)}
💸 <b>مصروفات الوردية المسجلة:</b> <b>${shift.expensesTotal ?? shift.expenses ?? 0} ${escapeTelegramHtml(currency)}</b>
⚖️ <b>نتيجة مطابقة درج النقدية:</b> ${varianceLabel}
━━━━━━━━━━━━━━━━━━━━
⏰ <b>توقيت تقفيل الوردية:</b> ${escapeTelegramHtml(formatCairoTime())}`;
}

/**
 * Formats a critical low-stock (<= 5) or out-of-stock alert into an Arabic Telegram message
 */
export function formatLowStockTelegramMessage(
  items: LowStockAlertItem[],
  sourceLabel = 'مبيعات الفرع / المتجر الإلكتروني',
  storeSettings?: StoreSettings
): string {
  const storeName = storeSettings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const lines = (items || [])
    .map((item, idx) => {
      const statusBadge =
        item.remainingStockKg <= 0
          ? '🚨 <b>نفد بالكامل (0 رصيد متاح)</b>'
          : `⚠️ <b>حد حرج (${item.remainingStockKg} متبقي)</b>`;
      return `${idx + 1}. <b>${escapeTelegramHtml(item.productName)}</b> — ${statusBadge} <i>(كان ${item.previousStockKg})</i>`;
    })
    .join('\n');

  return `⚠️ <b>تنبيه نقص مخزون حرج (≤ 5) | ${escapeTelegramHtml(storeName)}</b>
━━━━━━━━━━━━━━━━━━━━
📡 <b>مصدر السحب:</b> ${escapeTelegramHtml(sourceLabel)}
📋 <b>الأصناف التي تتطلب توريداً عاجلاً (${items?.length || 0}):</b>
${lines}
━━━━━━━━━━━━━━━━━━━━
📦 <i>يرجى مراجعة بوابة التوريد والمخزون لرفع فاتورة استعاضة فورية.</i>
⏰ <b>التوقيت:</b> ${escapeTelegramHtml(formatCairoTime())}`;
}

export function formatInventoryAdjustmentTelegramMessage(
  adj: InventoryAdjustment,
  storeSettings?: StoreSettings
): string {
  const storeName = storeSettings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const currency = storeSettings?.currencySymbol?.trim() || 'ج.م';
  const diffSign = adj.differenceKg > 0 ? '+' : '';
  const diffFormatted = `${diffSign}${adj.differenceKg}`;
  const costImpactFormatted = `${adj.totalCostImpact > 0 ? '+' : ''}${adj.totalCostImpact} ${escapeTelegramHtml(currency)}`;

  return `⚖️ <b>إشعار تسوية جرد المخزون | ${escapeTelegramHtml(storeName)}</b>
━━━━━━━━━━━━━━━━━━━━
🔢 <b>رقم الحركة:</b> <code>#${escapeTelegramHtml(adj.adjustmentNumber)}</code>
📦 <b>الصنف:</b> <b>${escapeTelegramHtml(adj.productName)}</b>
🏷️ <b>السبب:</b> ${escapeTelegramHtml(adj.reasonLabel || adj.reason)}
━━━━━━━━━━━━━━━━━━━━
📉 <b>الرصيد السابق:</b> ${adj.previousStockKg}
📈 <b>الرصيد الفعلي بعد الجرد:</b> ${adj.newStockKg}
⚖️ <b>الفارق الجردي:</b> <b>${diffFormatted}</b>
💰 <b>الأثر المالي للتكلفة:</b> <b>${costImpactFormatted}</b>
👤 <b>القائم بالتسوية:</b> ${escapeTelegramHtml(adj.adjustedBy)} (${escapeTelegramHtml(adj.adjustedByRole)})
${adj.notes ? `📝 <b>ملاحظات:</b> ${escapeTelegramHtml(adj.notes)}\n` : ''}━━━━━━━━━━━━━━━━━━━━
⏰ <b>التوقيت:</b> ${escapeTelegramHtml(formatCairoTime())}`;
}

/**
 * High-level automated dispatcher that checks store settings and dispatches Telegram
 * notifications safely across one or more target Chat IDs (including dedicated Prep Group for orders).
 */
export async function sendStoreTelegramAlert(
  settings: StoreSettings | undefined | null,
  eventType: TelegramNotificationEventType,
  data: any,
  options: TelegramSendOptions = {}
): Promise<TelegramNotificationResult> {
  if (!settings) {
    return { success: false, skipped: true, error: 'No store settings provided' };
  }

  if (!settings.telegramNotificationsEnabled && !options.manualDispatch) {
    return {
      success: false,
      skipped: true,
      error: 'Telegram notifications disabled in store settings',
    };
  }

  const token = settings.telegramBotToken;
  const isOrderEvent = eventType === 'new_order' || eventType === 'order_upsell';

  // Orders & upsells go to Admin chat(s) AND optional Team Preparation Group;
  // financial/stock/Z-report alerts strictly stay in Admin chat(s) only.
  const targetChatIds = isOrderEvent
    ? parseRecipientList(settings.telegramChatId, settings.telegramPrepGroupChatId)
    : parseRecipientList(settings.telegramChatId);

  if (!token || targetChatIds.length === 0) {
    return {
      success: false,
      skipped: true,
      error: 'Telegram bot token or chat ID is missing',
    };
  }

  // Check event-specific granular toggles (default to true if not explicitly false)
  if (isOrderEvent && settings.telegramNotifyNewOrders === false && !options.manualDispatch) {
    return { success: false, skipped: true, error: 'New order Telegram notifications disabled' };
  }
  if (eventType === 'supply_invoice' && settings.telegramNotifySupplyInvoices === false) {
    return {
      success: false,
      skipped: true,
      error: 'Supply invoice Telegram notifications disabled',
    };
  }
  if (eventType === 'z_report' && settings.telegramNotifyZReport === false) {
    return { success: false, skipped: true, error: 'Z-Report Telegram notifications disabled' };
  }
  if (eventType === 'low_stock' && settings.telegramNotifyLowStock === false) {
    return { success: false, skipped: true, error: 'Low stock Telegram notifications disabled' };
  }

  let messageHtml = '';
  let orderForPhoto: Order | null = null;

  try {
    if (eventType === 'new_order') {
      const order = data as Order;
      messageHtml = formatOrderTelegramMessage(order, settings);
      if (order?.paymentReceiptImage && settings.telegramSendReceiptPhoto !== false) {
        orderForPhoto = order;
      }
    } else if (eventType === 'order_upsell') {
      const payload = data as { order: Order; addedItem: CartItem };
      if (!payload?.order || !payload?.addedItem) {
        return { success: false, skipped: true, error: 'Invalid upsell payload' };
      }
      messageHtml = formatUpsellUpdateTelegramHtml(payload.order, payload.addedItem, settings);
    } else if (eventType === 'supply_invoice') {
      messageHtml = formatSupplyInvoiceTelegramMessage(data as SupplyInvoice, settings);
    } else if (eventType === 'z_report') {
      messageHtml = formatShiftZReportTelegramMessage(data as PosShift, settings);
    } else if (eventType === 'low_stock') {
      const payload = Array.isArray(data)
        ? { items: data as LowStockAlertItem[], sourceLabel: undefined }
        : (data as { items: LowStockAlertItem[]; sourceLabel?: string });
      if (!Array.isArray(payload?.items) || payload.items.length === 0) {
        return { success: false, skipped: true, error: 'No low-stock items to notify' };
      }
      messageHtml = formatLowStockTelegramMessage(payload.items, payload.sourceLabel, settings);
    } else if (eventType === 'inventory_adjustment') {
      messageHtml = formatInventoryAdjustmentTelegramMessage(
        data as InventoryAdjustment,
        settings
      );
    }
  } catch (err: any) {
    return {
      success: false,
      error: `Failed to format Telegram message: ${err?.message || err}`,
    };
  }

  if (!messageHtml) {
    return { success: false, skipped: true, error: 'Empty message generated' };
  }

  const settled = await Promise.all(
    targetChatIds.map(async (targetChatId) => {
      const res = await sendRawTelegramMessage(token, targetChatId, messageHtml, 7000, options);
      if (res.success && orderForPhoto?.paymentReceiptImage) {
        await sendRawTelegramPhoto(
          token,
          targetChatId,
          orderForPhoto.paymentReceiptImage,
          formatOrderReceiptCaption(orderForPhoto, settings),
          9000,
          options
        ).catch((photoErr) =>
          console.error(`Telegram receipt photo failed for ${targetChatId}:`, photoErr)
        );
      }
      return {
        chatId: targetChatId,
        success: res.success,
        messageId: res.messageId,
        error: res.error,
      };
    })
  );

  const sentCount = settled.filter((r) => r.success).length;
  const failedCount = settled.length - sentCount;
  const firstSuccess = settled.find((r) => r.success);
  const firstError = settled.find((r) => !r.success)?.error;

  return {
    success: sentCount > 0,
    messageId: firstSuccess?.messageId,
    sentCount,
    failedCount,
    recipientResults: settled,
    error: sentCount > 0 ? undefined : firstError || 'Failed to deliver Telegram notification',
  };
}
