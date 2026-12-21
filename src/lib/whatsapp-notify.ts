/**
 * Server-Locked Multi-Provider WhatsApp Order Notification Dispatcher (`src/lib/whatsapp-notify.ts`)
 *
 * Security Invariant:
 * Reads provider credentials, instance IDs, API tokens, and target phone/group IDs
 * EXCLUSIVELY from server environment variables via `resolveWhatsAppRuntimeConfig()`.
 * Mutable `db.settings` is used strictly for public display metadata (storeName, currencySymbol).
 */

import type {
  CartItem,
  Order,
  StoreSettings,
  WhatsAppNotificationProvider,
} from '@/types/store';
import {
  formatOrderPrepText,
  formatOrderReceiptCaption,
  formatUpsellUpdateText,
  parseRecipientList,
} from '@/core/domain/order-notification-formatter';
import {
  resolveWhatsAppRuntimeConfig,
  type WhatsAppRuntimeConfig,
} from '@/lib/notification-config';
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

function isDesktopOutboundDisabled(bypass?: boolean): boolean {
  if (bypass) return false;
  return process.env.HAFSA_DESKTOP_HUB === '1' || process.env.HAFSA_LOCAL_DB_ONLY === '1';
}

async function dispatchToRecipients(params: {
  config: WhatsAppRuntimeConfig;
  recipients: string[];
  displaySettings?: StoreSettings;
  messageText: string;
  order?: Order;
  receiptImage?: string;
  receiptCaption?: string;
  useMetaTemplate: boolean;
  timeoutMs: number;
}): Promise<WhatsAppNotificationResult> {
  const {
    config,
    recipients,
    displaySettings,
    messageText,
    order,
    receiptImage,
    receiptCaption,
    useMetaTemplate,
    timeoutMs,
  } = params;

  const recipientResults = await Promise.all(
    recipients.map((recipient) => {
      switch (config.provider) {
        case 'callmebot':
          return sendViaCallMeBot(recipient, config.apiKey, messageText, timeoutMs);
        case 'green_api':
          return sendViaGreenApi(
            recipient,
            config.instanceId,
            config.apiKey,
            config.apiBaseUrl,
            messageText,
            receiptImage,
            receiptCaption,
            timeoutMs
          );
        case 'ultramsg':
          return sendViaUltraMsg(
            recipient,
            config.instanceId,
            config.apiKey,
            messageText,
            receiptImage,
            receiptCaption,
            timeoutMs
          );
        case 'evolution_api':
          return sendViaEvolutionApi(
            recipient,
            config.apiBaseUrl,
            config.instanceId,
            config.apiKey,
            messageText,
            receiptImage,
            receiptCaption,
            timeoutMs
          );
        case 'meta_cloud':
          return sendViaMetaCloud(
            recipient,
            config.instanceId,
            config.apiKey,
            messageText,
            useMetaTemplate ? config.metaTemplateName : undefined,
            config.metaTemplateLang,
            order,
            displaySettings,
            timeoutMs
          );
        default:
          return Promise.resolve<WhatsAppRecipientResult>({
            recipient,
            success: false,
            error: `بوابة غير مدعومة: ${config.provider}`,
          });
      }
    })
  );

  const sentCount = recipientResults.filter((r) => r.success).length;
  const failedCount = recipientResults.length - sentCount;
  return {
    success: sentCount > 0,
    provider: config.provider,
    sentCount,
    failedCount,
    recipientResults,
    error: sentCount > 0 ? undefined : recipientResults.find((r) => !r.success)?.error,
  };
}

/**
 * High-level dispatcher for automated (or manually resent) WhatsApp Order Alerts.
 * Uses strictly server-locked Vercel environment configuration.
 */
export async function sendStoreWhatsAppAlert(
  settings: StoreSettings | undefined | null,
  eventType: WhatsAppNotificationEventType,
  data: any,
  options: WhatsAppSendOptions = {}
): Promise<WhatsAppNotificationResult> {
  if (isDesktopOutboundDisabled(options.bypassDesktopGuard)) {
    return {
      success: false,
      skipped: true,
      error: 'Standalone Desktop Local Mode — outbound WhatsApp notifications disabled',
    };
  }

  const config = resolveWhatsAppRuntimeConfig();
  if (!config.enabled && !options.manualDispatch) {
    return {
      success: false,
      skipped: true,
      error: 'WhatsApp notifications disabled in server environment',
    };
  }
  if (!config.notifyNewOrders && !options.manualDispatch) {
    return { success: false, skipped: true, error: 'New order WhatsApp notifications disabled' };
  }

  const displaySettings = settings || undefined;
  const timeoutMs = options.timeoutMs ?? 8000;

  let messageText = '';
  let orderObj: Order | undefined;
  let receiptImage: string | undefined;
  let receiptCaption: string | undefined;

  if (eventType === 'new_order') {
    orderObj = data as Order;
    if (!orderObj) return { success: false, skipped: true, error: 'Missing order payload' };
    messageText = formatOrderPrepText(orderObj, displaySettings);
    if (orderObj.paymentReceiptImage && config.sendReceiptImage) {
      receiptImage = orderObj.paymentReceiptImage;
      receiptCaption = formatOrderReceiptCaption(orderObj, displaySettings);
    }
  } else if (eventType === 'order_upsell') {
    const payload = data as { order: Order; addedItem: CartItem };
    if (!payload?.order || !payload?.addedItem) {
      return { success: false, skipped: true, error: 'Missing upsell payload' };
    }
    orderObj = payload.order;
    messageText = formatUpsellUpdateText(payload.order, payload.addedItem, displaySettings);
  }

  if (!messageText) {
    return { success: false, skipped: true, error: 'Empty WhatsApp message' };
  }

  const recipients = parseRecipientList(config.recipients, config.prepGroupId);

  if (config.provider === 'custom_webhook') {
    const webhookRes = await sendViaCustomWebhook(
      config.apiBaseUrl,
      config.apiKey,
      {
        event: eventType,
        storeName: displaySettings?.storeName || 'محمصة حفصة للبن والمكسرات',
        recipients,
        prepGroupId: config.prepGroupId || undefined,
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
      provider: config.provider,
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
      provider: config.provider,
      error: 'WhatsApp recipients not configured in server environment',
    };
  }

  return dispatchToRecipients({
    config,
    recipients,
    displaySettings,
    messageText,
    order: orderObj,
    receiptImage,
    receiptCaption,
    useMetaTemplate: eventType === 'new_order',
    timeoutMs,
  });
}
