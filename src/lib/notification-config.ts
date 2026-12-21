/**
 * Server-Only Immutable Notification Configuration (`src/lib/notification-config.ts`)
 *
 * Security Invariant:
 * All Telegram & WhatsApp notification credentials, chat IDs, and group JIDs are
 * strictly server-locked via encrypted/sensitive environment variables (Vercel Env).
 * They are NEVER stored in mutable database settings, NEVER editable from the UI,
 * and NEVER returned to any client role (including `super_admin` and `admin`).
 */

import type { StoreSettings, WhatsAppNotificationProvider } from '@/types/store';

export const LOCKED_NOTIFICATION_SETTINGS_KEYS = [
  'telegramBotToken',
  'telegramChatId',
  'telegramPrepGroupChatId',
  'telegramSendReceiptPhoto',
  'telegramNotificationsEnabled',
  'telegramNotifyNewOrders',
  'telegramNotifySupplyInvoices',
  'telegramNotifyZReport',
  'telegramNotifyLowStock',
  'whatsappNotificationsEnabled',
  'whatsappNotifyNewOrders',
  'whatsappNotificationProvider',
  'whatsappNotifyRecipients',
  'whatsappPrepGroupId',
  'whatsappApiKey',
  'whatsappInstanceId',
  'whatsappApiBaseUrl',
  'whatsappMetaTemplateName',
  'whatsappMetaTemplateLang',
  'whatsappSendReceiptImage',
] as const;

export type LockedNotificationSettingKey = (typeof LOCKED_NOTIFICATION_SETTINGS_KEYS)[number];

/**
 * Strips every Telegram & WhatsApp notification field from a settings object
 * so sensitive tokens, chat IDs, and group IDs are never exposed or persisted via UI/API.
 */
export function stripNotificationSettings<T extends Record<string, unknown>>(obj: T): T {
  const copy = { ...obj };
  for (const key of LOCKED_NOTIFICATION_SETTINGS_KEYS) {
    delete copy[key];
  }
  return copy;
}

function envBool(name: string, defaultValue: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const lower = raw.trim().toLowerCase();
  if (lower === 'false' || lower === '0' || lower === 'no' || lower === 'off') return false;
  if (lower === 'true' || lower === '1' || lower === 'yes' || lower === 'on') return true;
  return defaultValue;
}

export interface TelegramRuntimeConfig {
  enabled: boolean;
  botToken: string;
  chatId: string;
  prepGroupChatId: string;
  sendReceiptPhoto: boolean;
  notifyNewOrders: boolean;
  notifySupplyInvoices: boolean;
  notifyZReport: boolean;
  notifyLowStock: boolean;
}

/**
 * Resolves immutable Telegram notification settings strictly from server environment variables.
 */
export function resolveTelegramRuntimeConfig(): TelegramRuntimeConfig {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  const prepGroupChatId = (process.env.TELEGRAM_PREP_GROUP_CHAT_ID || '').trim();
  const hasCreds = Boolean(botToken && (chatId || prepGroupChatId));

  return {
    enabled: envBool('TELEGRAM_NOTIFICATIONS_ENABLED', hasCreds) && hasCreds,
    botToken,
    chatId,
    prepGroupChatId,
    sendReceiptPhoto: envBool('TELEGRAM_SEND_RECEIPT_PHOTO', true),
    notifyNewOrders: envBool('TELEGRAM_NOTIFY_NEW_ORDERS', true),
    notifySupplyInvoices: envBool('TELEGRAM_NOTIFY_SUPPLY_INVOICES', true),
    notifyZReport: envBool('TELEGRAM_NOTIFY_Z_REPORT', true),
    notifyLowStock: envBool('TELEGRAM_NOTIFY_LOW_STOCK', true),
  };
}

export interface WhatsAppRuntimeConfig {
  enabled: boolean;
  notifyNewOrders: boolean;
  provider: WhatsAppNotificationProvider;
  recipients: string;
  prepGroupId: string;
  apiKey: string;
  instanceId: string;
  apiBaseUrl: string;
  metaTemplateName: string;
  metaTemplateLang: string;
  sendReceiptImage: boolean;
}

const VALID_WA_PROVIDERS: ReadonlySet<WhatsAppNotificationProvider> = new Set([
  'callmebot',
  'green_api',
  'ultramsg',
  'evolution_api',
  'meta_cloud',
  'custom_webhook',
]);

/**
 * Resolves immutable WhatsApp notification settings strictly from server environment variables.
 */
export function resolveWhatsAppRuntimeConfig(): WhatsAppRuntimeConfig {
  const rawProvider = (process.env.WHATSAPP_NOTIFICATION_PROVIDER || 'green_api').trim();
  const provider: WhatsAppNotificationProvider = VALID_WA_PROVIDERS.has(
    rawProvider as WhatsAppNotificationProvider
  )
    ? (rawProvider as WhatsAppNotificationProvider)
    : 'green_api';

  const recipients = (process.env.WHATSAPP_NOTIFY_RECIPIENTS || '').trim();
  const prepGroupId = (process.env.WHATSAPP_PREP_GROUP_ID || '').trim();
  const apiKey = (process.env.WHATSAPP_API_KEY || '').trim();
  const instanceId = (process.env.WHATSAPP_INSTANCE_ID || '').trim();
  const apiBaseUrl = (process.env.WHATSAPP_API_BASE_URL || '').trim();
  const hasTarget =
    provider === 'custom_webhook' ? Boolean(apiBaseUrl) : Boolean(recipients || prepGroupId);

  return {
    enabled: envBool('WHATSAPP_NOTIFICATIONS_ENABLED', hasTarget) && hasTarget,
    notifyNewOrders: envBool('WHATSAPP_NOTIFY_NEW_ORDERS', true),
    provider,
    recipients,
    prepGroupId,
    apiKey,
    instanceId,
    apiBaseUrl,
    metaTemplateName: (process.env.WHATSAPP_META_TEMPLATE_NAME || '').trim(),
    metaTemplateLang: (process.env.WHATSAPP_META_TEMPLATE_LANG || 'ar').trim() || 'ar',
    sendReceiptImage: envBool('WHATSAPP_SEND_RECEIPT_IMAGE', true),
  };
}

/**
 * Helper to synthesize a server-only StoreSettings overlay for notification formatters
 * without ever mutating or exposing credentials on `db.settings`.
 */
export function mergeSafeDisplaySettings(settings?: StoreSettings | null): StoreSettings | undefined {
  return settings || undefined;
}
