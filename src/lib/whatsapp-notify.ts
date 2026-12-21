/**
 * Multi-Provider Automated WhatsApp Order Notification Dispatcher (`src/lib/whatsapp-notify.ts`)
 *
 * High-level orchestrator delegating transport delivery to `src/lib/whatsapp-providers.ts`.
 */

import type {
  CartItem,
  Order,
  StoreSettings,
  WhatsAppNotificationProvider,
} from '@/types/store';
import {
  formatCairoDateTime,
  formatOrderPrepText,
  formatOrderReceiptCaption,
  formatUpsellUpdateText,
  parseRecipientList,
} from '@/core/domain/order-notification-formatter';
import {
  isSafeOutboundGatewayUrl,
  normalizeWhatsAppRecipient,
  sendViaCallMeBot,
  sendViaCustomWebhook,
  sendViaEvolutionApi,
  sendViaGreenApi,
  sendViaMetaCloud,
  sendViaUltraMsg,
  type WhatsAppRecipientResult,
} from './whatsapp-providers';

export { isSafeOutboundGatewayUrl, normalizeWhatsAppRecipient, type WhatsAppRecipientResult };

export type WhatsAppNotificationEventType = 'new_order' | 'order_upsell';

export interface WhatsAppNotificationResult {
  success: boolean;
  skipped?: boolean;
  provider?: WhatsAppNotificationProvider;
  sentCount?: number;
  failedCount?: number;
  recipientResults?: WhatsAppRecipientResult[];
  error?: string;
}

export interface WhatsAppSendOptions {
  timeoutMs?: number;
  bypassDesktopGuard?: boolean;
  manualDispatch?: boolean;
}

const VALID_PROVIDERS: ReadonlySet<WhatsAppNotificationProvider> = new Set([
  'callmebot',
  'green_api',
  'ultramsg',
  'evolution_api',
  'meta_cloud',
  'custom_webhook',
]);

export function resolveWhatsAppProvider(raw?: string | null): WhatsAppNotificationProvider {
  if (raw && VALID_PROVIDERS.has(raw as WhatsAppNotificationProvider)) {
    return raw as WhatsAppNotificationProvider;
  }
  return 'callmebot';
}

function isDesktopOutboundDisabled(bypass?: boolean): boolean {
  if (bypass) return false;
  return process.env.HAFSA_DESKTOP_HUB === '1' || process.env.HAFSA_LOCAL_DB_ONLY === '1';
}

async function dispatchToRecipients(params: {
  provider: WhatsAppNotificationProvider;
  recipients: string[];
  settings: StoreSettings;
  messageText: string;
  order?: Order;
  receiptImage?: string;
  receiptCaption?: string;
  useMetaTemplate: boolean;
  timeoutMs: number;
}): Promise<WhatsAppNotificationResult> {
  const {
    provider,
    recipients,
    settings,
    messageText,
    order,
    receiptImage,
    receiptCaption,
    useMetaTemplate,
    timeoutMs,
  } = params;

  const recipientResults = await Promise.all(
    recipients.map((recipient) => {
      switch (provider) {
        case 'callmebot':
          return sendViaCallMeBot(recipient, settings.whatsappApiKey || '', messageText, timeoutMs);
        case 'green_api':
          return sendViaGreenApi(
            recipient,
            settings.whatsappInstanceId || '',
            settings.whatsappApiKey || '',
            settings.whatsappApiBaseUrl,
            messageText,
            receiptImage,
            receiptCaption,
            timeoutMs
          );
        case 'ultramsg':
          return sendViaUltraMsg(
            recipient,
            settings.whatsappInstanceId || '',
            settings.whatsappApiKey || '',
            messageText,
            receiptImage,
            receiptCaption,
            timeoutMs
          );
        case 'evolution_api':
          return sendViaEvolutionApi(
            recipient,
            settings.whatsappApiBaseUrl,
            settings.whatsappInstanceId || '',
            settings.whatsappApiKey || '',
            messageText,
            receiptImage,
            receiptCaption,
            timeoutMs
          );
        case 'meta_cloud':
          return sendViaMetaCloud(
            recipient,
            settings.whatsappInstanceId || '',
            settings.whatsappApiKey || '',
            messageText,
            useMetaTemplate ? settings.whatsappMetaTemplateName : undefined,
            settings.whatsappMetaTemplateLang,
            order,
            settings,
            timeoutMs
          );
        default:
          return Promise.resolve<WhatsAppRecipientResult>({
            recipient,
            success: false,
            error: `بوابة غير مدعومة: ${provider}`,
          });
      }
    })
  );

  const sentCount = recipientResults.filter((r) => r.success).length;
  const failedCount = recipientResults.length - sentCount;
  return {
    success: sentCount > 0,
    provider,
    sentCount,
    failedCount,
    recipientResults,
    error: sentCount > 0 ? undefined : recipientResults.find((r) => !r.success)?.error,
  };
}

/**
 * High-level dispatcher for automated (or manually resent) WhatsApp Order Alerts.
 */
export async function sendStoreWhatsAppAlert(
  settings: StoreSettings | undefined | null,
  eventType: WhatsAppNotificationEventType,
  data: any,
  options: WhatsAppSendOptions = {}
): Promise<WhatsAppNotificationResult> {
  if (!settings) {
    return { success: false, skipped: true, error: 'No store settings provided' };
  }
  if (isDesktopOutboundDisabled(options.bypassDesktopGuard)) {
    return {
      success: false,
      skipped: true,
      error: 'Standalone Desktop Local Mode — outbound WhatsApp notifications disabled',
    };
  }
  if (!settings.whatsappNotificationsEnabled && !options.manualDispatch) {
    return {
      success: false,
      skipped: true,
      error: 'WhatsApp notifications disabled in store settings',
    };
  }
  if (settings.whatsappNotifyNewOrders === false && !options.manualDispatch) {
    return { success: false, skipped: true, error: 'New order WhatsApp notifications disabled' };
  }

  const provider = resolveWhatsAppProvider(settings.whatsappNotificationProvider);
  const timeoutMs = options.timeoutMs ?? 8000;

  let messageText = '';
  let orderObj: Order | undefined;
  let receiptImage: string | undefined;
  let receiptCaption: string | undefined;

  if (eventType === 'new_order') {
    orderObj = data as Order;
    if (!orderObj) return { success: false, skipped: true, error: 'Missing order payload' };
    messageText = formatOrderPrepText(orderObj, settings);
    if (orderObj.paymentReceiptImage && settings.whatsappSendReceiptImage !== false) {
      receiptImage = orderObj.paymentReceiptImage;
      receiptCaption = formatOrderReceiptCaption(orderObj, settings);
    }
  } else if (eventType === 'order_upsell') {
    const payload = data as { order: Order; addedItem: CartItem };
    if (!payload?.order || !payload?.addedItem) {
      return { success: false, skipped: true, error: 'Missing upsell payload' };
    }
    orderObj = payload.order;
    messageText = formatUpsellUpdateText(payload.order, payload.addedItem, settings);
  }

  if (!messageText) {
    return { success: false, skipped: true, error: 'Empty WhatsApp message' };
  }

  const recipients = parseRecipientList(
    settings.whatsappNotifyRecipients,
    settings.whatsappPrepGroupId
  );

  if (provider === 'custom_webhook') {
    const webhookRes = await sendViaCustomWebhook(
      settings.whatsappApiBaseUrl,
      settings.whatsappApiKey,
      {
        event: eventType,
        storeName: settings.storeName || 'محمصة حفصة للبن والمكسرات',
        recipients,
        prepGroupId: settings.whatsappPrepGroupId?.trim() || undefined,
        text: messageText,
        order: orderObj
          ? {
              id: orderObj.id,
              orderNumber: orderObj.orderNumber,
              customerName: orderObj.customerName,
              customerPhone: orderObj.customerPhone,
              customerAltPhone: orderObj.customerAltPhone,
              governorate: orderObj.governorate,
              villageName: orderObj.villageName,
              deliveryMethod: orderObj.deliveryMethod,
              deliveryBatchSlot: orderObj.deliveryBatchSlot || orderObj.deliverySlot,
              fulfillmentHub: orderObj.fulfillmentHub,
              address: orderObj.address,
              notes: orderObj.notes,
              paymentMethod: orderObj.paymentMethod,
              paymentReference: orderObj.paymentReference,
              subtotal: orderObj.subtotal,
              shippingCost: orderObj.shippingCost,
              discountAmount: orderObj.discountAmount,
              total: orderObj.total,
              items: orderObj.items,
              createdAt: orderObj.createdAt,
            }
          : undefined,
        hasReceiptImage: Boolean(receiptImage),
        receiptImageDataUrl: receiptImage,
        receiptCaption,
        sentAt: new Date().toISOString(),
      },
      timeoutMs
    );
    return {
      success: webhookRes.success,
      provider,
      sentCount: webhookRes.success ? 1 : 0,
      failedCount: webhookRes.success ? 0 : 1,
      recipientResults: [webhookRes],
      error: webhookRes.error,
    };
  }

  if (recipients.length === 0) {
    return {
      success: false,
      skipped: true,
      provider,
      error: 'لم يتم إدخال رقم واتساب أو معرّف جروب التجهيز المستلم',
    };
  }

  return dispatchToRecipients({
    provider,
    recipients,
    settings,
    messageText,
    order: orderObj,
    receiptImage,
    receiptCaption,
    useMetaTemplate: eventType === 'new_order',
    timeoutMs,
  });
}

/**
 * Dispatches a live test notification using draft or saved WhatsApp gateway settings.
 */
export async function sendTestWhatsAppNotification(
  mergedSettings: StoreSettings,
  actorLabel: string
): Promise<WhatsAppNotificationResult> {
  const storeName = mergedSettings.storeName || 'محمصة حفصة للبن والمكسرات';
  const cityName = mergedSettings.cityName || 'الفرع الرئيسي';
  const provider = resolveWhatsAppProvider(mergedSettings.whatsappNotificationProvider);
  const testText = [
    `🎉 *تجربة ربط إشعارات واتساب بنجاح!*`,
    '━━━━━━━━━━━━━━━━━━━━',
    `🏪 *المتجر:* ${storeName} — ${cityName}`,
    `👑 *المرسل:* ${actorLabel}`,
    `⚡ *بوابة الإرسال:* ${provider}`,
    `📦 *الحالة:* جاهز لاستقبال تفاصيل الطلبات الأونلاين فوراً للتحويل والتجهيز`,
    `⏰ *التوقيت:* ${formatCairoDateTime()}`,
  ].join('\n');

  const recipients = parseRecipientList(
    mergedSettings.whatsappNotifyRecipients,
    mergedSettings.whatsappPrepGroupId
  );

  if (provider === 'custom_webhook') {
    const res = await sendViaCustomWebhook(
      mergedSettings.whatsappApiBaseUrl,
      mergedSettings.whatsappApiKey,
      {
        event: 'test_notification',
        storeName,
        recipients,
        prepGroupId: mergedSettings.whatsappPrepGroupId?.trim() || undefined,
        text: testText,
        sentAt: new Date().toISOString(),
      },
      9000
    );
    return {
      success: res.success,
      provider,
      sentCount: res.success ? 1 : 0,
      failedCount: res.success ? 0 : 1,
      recipientResults: [res],
      error: res.error,
    };
  }

  if (recipients.length === 0) {
    return {
      success: false,
      provider,
      error: 'يرجى إدخال رقم واتساب المستلم أو معرّف الجروب أولاً.',
    };
  }

  return dispatchToRecipients({
    provider,
    recipients,
    settings: mergedSettings,
    messageText: testText,
    useMetaTemplate: false,
    timeoutMs: 9000,
  });
}
