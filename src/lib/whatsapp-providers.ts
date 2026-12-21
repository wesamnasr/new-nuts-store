/**
 * WhatsApp Gateway Provider Transport Implementations (`src/lib/whatsapp-providers.ts`)
 *
 * Low-level HTTP transport adapters for all 6 supported WhatsApp providers:
 * CallMeBot, Green-API, UltraMsg, Evolution API, Meta Cloud API v21.0, and Custom Webhook.
 */

import type { Order, StoreSettings } from '@/types/store';
import {
  getDeliveryMethodLabel,
  getPaymentMethodLabel,
  splitMessageIntoChunks,
} from '@/core/domain/order-notification-formatter';
import { formatWhatsAppPhone } from '@/lib/validation';

export interface WhatsAppRecipientResult {
  recipient: string;
  success: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Validates user-supplied external gateway/webhook URLs against SSRF targets.
 */
export function isSafeOutboundGatewayUrl(rawUrl?: string | null): {
  valid: boolean;
  cleanUrl: string;
  error?: string;
} {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, cleanUrl: '', error: 'رابط البوابة أو Webhook غير مدخل' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      cleanUrl: '',
      error: 'صيغة رابط البوابة غير صحيحة (يجب أن يبدأ بـ https://)',
    };
  }
  const allowHttp = process.env.NODE_ENV !== 'production';
  if (parsed.protocol !== 'https:' && !(allowHttp && parsed.protocol === 'http:')) {
    return {
      valid: false,
      cleanUrl: '',
      error: 'يجب أن يستخدم رابط البوابة بروتوكول HTTPS الآمن',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isBlockedHost =
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isBlockedHost && process.env.NODE_ENV === 'production') {
    return {
      valid: false,
      cleanUrl: '',
      error: 'رابط البوابة يشير إلى عنوان داخلي غير مسموح به',
    };
  }

  return { valid: true, cleanUrl: trimmed };
}

/**
 * Normalizes a WhatsApp recipient entry:
 * - Preserves group / chat JIDs (`...@g.us`, `...@c.us`, `...@s.whatsapp.net`)
 * - Normalizes Egyptian / international phone numbers to E.164 digits (`201...`)
 */
export function normalizeWhatsAppRecipient(raw: string): {
  isGroup: boolean;
  jid: string;
  digits: string;
} {
  const clean = (raw || '').trim();
  if (clean.includes('@g.us')) {
    return { isGroup: true, jid: clean, digits: clean };
  }
  if (clean.includes('@c.us') || clean.includes('@s.whatsapp.net')) {
    const digitsOnly = clean.split('@')[0].replace(/\D/g, '');
    return { isGroup: false, jid: clean, digits: digitsOnly };
  }
  const normalizedPhone = formatWhatsAppPhone(clean);
  return {
    isGroup: false,
    jid: normalizedPhone ? `${normalizedPhone}@c.us` : '',
    digits: normalizedPhone,
  };
}

function parseBase64DataUrl(dataUrl?: string | null): {
  mimeType: string;
  ext: string;
  base64: string;
  buffer: Buffer;
} | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = mimeType.split('/')[1] || 'jpg';
  const base64 = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) return null;
  return { mimeType, ext, base64, buffer };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function sendViaCallMeBot(
  recipientEntry: string,
  defaultApiKey: string,
  messageText: string,
  timeoutMs: number
): Promise<WhatsAppRecipientResult> {
  const colonIdx = recipientEntry.indexOf(':');
  const rawPhone = colonIdx > 0 ? recipientEntry.slice(0, colonIdx).trim() : recipientEntry.trim();
  const apiKey = (colonIdx > 0 ? recipientEntry.slice(colonIdx + 1).trim() : defaultApiKey).trim();

  if (rawPhone.includes('@g.us')) {
    return {
      recipient: rawPhone,
      success: false,
      error:
        'CallMeBot يدعم الأرقام الشخصية فقط ولا يدعم معرفات الجروبات (@g.us) — استخدم Green-API أو UltraMsg أو Evolution للجروبات',
    };
  }

  const digits = formatWhatsAppPhone(rawPhone);
  if (!digits || !apiKey) {
    return {
      recipient: rawPhone || recipientEntry,
      success: false,
      error: 'رقم الهاتف أو مفتاح CallMeBot API Key غير مكتمل',
    };
  }

  const chunks = splitMessageIntoChunks(messageText, 1200);
  try {
    for (const chunk of chunks) {
      const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
        digits
      )}&text=${encodeURIComponent(chunk)}&apikey=${encodeURIComponent(apiKey)}`;
      const res = await fetchWithTimeout(url, { method: 'GET' }, timeoutMs);
      const bodyText = await res.text().catch(() => '');
      const lower = bodyText.toLowerCase();
      if (!res.ok || lower.includes('apikey is invalid') || lower.includes('error:')) {
        return {
          recipient: digits,
          success: false,
          error: bodyText.trim().slice(0, 180) || `HTTP ${res.status}`,
        };
      }
    }
    return { recipient: digits, success: true };
  } catch (err: any) {
    return {
      recipient: digits,
      success: false,
      error:
        err?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال بـ CallMeBot'
          : err?.message || 'تعذر الاتصال بـ CallMeBot',
    };
  }
}

export async function sendViaGreenApi(
  recipientEntry: string,
  instanceId: string,
  apiToken: string,
  baseUrlOverride: string | undefined,
  messageText: string,
  receiptImage: string | undefined,
  receiptCaption: string | undefined,
  timeoutMs: number
): Promise<WhatsAppRecipientResult> {
  const cleanInstance = instanceId.trim();
  const cleanToken = apiToken.trim();
  if (!cleanInstance || !cleanToken) {
    return {
      recipient: recipientEntry,
      success: false,
      error: 'بيانات Green-API غير مكتملة (idInstance و apiTokenInstance مطلوبان)',
    };
  }

  let apiHost = 'https://api.green-api.com';
  if (baseUrlOverride?.trim()) {
    const check = isSafeOutboundGatewayUrl(baseUrlOverride);
    if (!check.valid) return { recipient: recipientEntry, success: false, error: check.error };
    apiHost = check.cleanUrl;
  }

  const target = normalizeWhatsAppRecipient(recipientEntry);
  if (!target.jid) {
    return { recipient: recipientEntry, success: false, error: 'رقم أو معرّف المحادثة غير صالح' };
  }

  try {
    const res = await fetchWithTimeout(
      `${apiHost}/waInstance${encodeURIComponent(cleanInstance)}/sendMessage/${encodeURIComponent(
        cleanToken
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: target.jid, message: messageText, linkPreview: false }),
      },
      timeoutMs
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.idMessage) {
      return {
        recipient: target.jid,
        success: false,
        error: json?.message || json?.error || `Green-API HTTP ${res.status}`,
      };
    }

    const parsedImg = parseBase64DataUrl(receiptImage);
    if (parsedImg) {
      const formData = new FormData();
      formData.append('chatId', target.jid);
      formData.append(
        'file',
        new Blob([new Uint8Array(parsedImg.buffer)], { type: parsedImg.mimeType }),
        `receipt.${parsedImg.ext}`
      );
      if (receiptCaption) formData.append('caption', receiptCaption.slice(0, 1000));
      await fetchWithTimeout(
        `${apiHost}/waInstance${encodeURIComponent(
          cleanInstance
        )}/sendFileByUpload/${encodeURIComponent(cleanToken)}`,
        { method: 'POST', body: formData },
        Math.max(timeoutMs, 10000)
      ).catch((imgErr) => console.error('Green-API receipt image error:', imgErr));
    }

    return { recipient: target.jid, success: true, messageId: String(json.idMessage) };
  } catch (err: any) {
    return {
      recipient: target.jid,
      success: false,
      error:
        err?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال بـ Green-API'
          : err?.message || 'خطأ في الاتصال بـ Green-API',
    };
  }
}

export async function sendViaUltraMsg(
  recipientEntry: string,
  instanceId: string,
  token: string,
  messageText: string,
  receiptImage: string | undefined,
  receiptCaption: string | undefined,
  timeoutMs: number
): Promise<WhatsAppRecipientResult> {
  const rawInst = instanceId.trim();
  const cleanToken = token.trim();
  if (!rawInst || !cleanToken) {
    return {
      recipient: recipientEntry,
      success: false,
      error: 'بيانات UltraMsg غير مكتملة (Instance ID و Token مطلوبان)',
    };
  }
  const cleanInstance = rawInst.startsWith('instance') ? rawInst : `instance${rawInst}`;
  const target = normalizeWhatsAppRecipient(recipientEntry);
  const toValue = target.isGroup ? target.jid : target.digits ? `+${target.digits}` : '';
  if (!toValue) {
    return { recipient: recipientEntry, success: false, error: 'رقم أو معرّف الجروب غير صالح' };
  }

  try {
    const res = await fetchWithTimeout(
      `https://api.ultramsg.com/${encodeURIComponent(cleanInstance)}/messages/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: cleanToken, to: toValue, body: messageText }),
      },
      timeoutMs
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.error) {
      return {
        recipient: toValue,
        success: false,
        error:
          typeof json?.error === 'string'
            ? json.error
            : JSON.stringify(json?.error || `UltraMsg HTTP ${res.status}`),
      };
    }

    if (parseBase64DataUrl(receiptImage)) {
      await fetchWithTimeout(
        `https://api.ultramsg.com/${encodeURIComponent(cleanInstance)}/messages/image`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: cleanToken,
            to: toValue,
            image: receiptImage,
            caption: (receiptCaption || '').slice(0, 1000),
          }),
        },
        Math.max(timeoutMs, 10000)
      ).catch((imgErr) => console.error('UltraMsg receipt image error:', imgErr));
    }

    return {
      recipient: toValue,
      success: true,
      messageId: json?.id ? String(json.id) : undefined,
    };
  } catch (err: any) {
    return {
      recipient: toValue,
      success: false,
      error:
        err?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال بـ UltraMsg'
          : err?.message || 'خطأ في الاتصال بـ UltraMsg',
    };
  }
}

export async function sendViaEvolutionApi(
  recipientEntry: string,
  baseUrl: string | undefined,
  instanceName: string,
  apiKey: string,
  messageText: string,
  receiptImage: string | undefined,
  receiptCaption: string | undefined,
  timeoutMs: number
): Promise<WhatsAppRecipientResult> {
  const urlCheck = isSafeOutboundGatewayUrl(baseUrl);
  if (!urlCheck.valid) return { recipient: recipientEntry, success: false, error: urlCheck.error };
  const cleanInstance = instanceName.trim();
  const cleanKey = apiKey.trim();
  if (!cleanInstance || !cleanKey) {
    return {
      recipient: recipientEntry,
      success: false,
      error: 'بيانات Evolution API غير مكتملة (اسم Instance و API Key مطلوبان)',
    };
  }

  const target = normalizeWhatsAppRecipient(recipientEntry);
  const numberField = target.isGroup ? target.jid : target.digits;
  if (!numberField) {
    return { recipient: recipientEntry, success: false, error: 'رقم أو معرّف الجروب غير صالح' };
  }

  try {
    const res = await fetchWithTimeout(
      `${urlCheck.cleanUrl}/message/sendText/${encodeURIComponent(cleanInstance)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cleanKey },
        body: JSON.stringify({ number: numberField, text: messageText }),
      },
      timeoutMs
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        recipient: numberField,
        success: false,
        error: json?.message || json?.error || `Evolution API HTTP ${res.status}`,
      };
    }

    const parsedImg = parseBase64DataUrl(receiptImage);
    if (parsedImg) {
      await fetchWithTimeout(
        `${urlCheck.cleanUrl}/message/sendMedia/${encodeURIComponent(cleanInstance)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: cleanKey },
          body: JSON.stringify({
            number: numberField,
            mediatype: 'image',
            mimetype: parsedImg.mimeType,
            caption: (receiptCaption || '').slice(0, 1000),
            media: parsedImg.base64,
            fileName: `receipt.${parsedImg.ext}`,
          }),
        },
        Math.max(timeoutMs, 10000)
      ).catch((imgErr) => console.error('Evolution receipt image error:', imgErr));
    }

    return {
      recipient: numberField,
      success: true,
      messageId: json?.key?.id ? String(json.key.id) : undefined,
    };
  } catch (err: any) {
    return {
      recipient: numberField,
      success: false,
      error:
        err?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال بسيرفر Evolution API'
          : err?.message || 'خطأ في الاتصال بسيرفر Evolution API',
    };
  }
}

export async function sendViaMetaCloud(
  recipientEntry: string,
  phoneNumberId: string,
  accessToken: string,
  messageText: string,
  templateName: string | undefined,
  templateLang: string | undefined,
  order: Order | undefined,
  settings: StoreSettings | undefined,
  timeoutMs: number
): Promise<WhatsAppRecipientResult> {
  const cleanPhoneId = phoneNumberId.trim();
  const cleanToken = accessToken.trim();
  if (!cleanPhoneId || !cleanToken) {
    return {
      recipient: recipientEntry,
      success: false,
      error: 'بيانات Meta Cloud API غير مكتملة (Phone Number ID و Access Token مطلوبان)',
    };
  }
  if (recipientEntry.includes('@g.us')) {
    return {
      recipient: recipientEntry,
      success: false,
      error: 'Meta Cloud API الرسمي يرسل للأرقام الشخصية فقط ولا يدعم إرسال مباشر للجروبات',
    };
  }
  const digits = formatWhatsAppPhone(recipientEntry);
  if (!digits) {
    return { recipient: recipientEntry, success: false, error: 'رقم واتساب المستلم غير صالح' };
  }

  const cleanTemplate = (templateName || '').trim();
  let bodyPayload: Record<string, unknown>;

  if (cleanTemplate && order) {
    const currency = settings?.currencySymbol?.trim() || 'ج.م';
    const itemsCompact = (order.items || [])
      .map((i) => `${i.productName} (${i.weightLabel}) ×${i.quantity}`)
      .join(' | ')
      .slice(0, 450);
    const sanitizeParam = (v: string) =>
      v.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 900) || '-';

    bodyPayload = {
      messaging_product: 'whatsapp',
      to: digits,
      type: 'template',
      template: {
        name: cleanTemplate,
        language: { code: (templateLang || 'ar').trim() || 'ar' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: sanitizeParam(`#${order.orderNumber}`) },
              { type: 'text', text: sanitizeParam(`${order.customerName} (${order.customerPhone})`) },
              {
                type: 'text',
                text: sanitizeParam(
                  `${getDeliveryMethodLabel(order, settings)} — ${order.address || ''}`
                ),
              },
              { type: 'text', text: sanitizeParam(itemsCompact) },
              {
                type: 'text',
                text: sanitizeParam(`${order.total} ${currency} — ${getPaymentMethodLabel(order)}`),
              },
            ],
          },
        ],
      },
    };
  } else {
    bodyPayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: digits,
      type: 'text',
      text: { preview_url: false, body: messageText.slice(0, 4090) },
    };
  }

  try {
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(cleanPhoneId)}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cleanToken}`,
        },
        body: JSON.stringify(bodyPayload),
      },
      timeoutMs
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.error) {
      return {
        recipient: digits,
        success: false,
        error: json?.error?.message || `Meta Cloud API HTTP ${res.status}`,
      };
    }
    return {
      recipient: digits,
      success: true,
      messageId: json?.messages?.[0]?.id ? String(json.messages[0].id) : undefined,
    };
  } catch (err: any) {
    return {
      recipient: digits,
      success: false,
      error:
        err?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال بـ Meta WhatsApp API'
          : err?.message || 'خطأ في الاتصال بـ Meta WhatsApp API',
    };
  }
}

export async function sendViaCustomWebhook(
  webhookUrl: string | undefined,
  bearerToken: string | undefined,
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<WhatsAppRecipientResult> {
  const urlCheck = isSafeOutboundGatewayUrl(webhookUrl);
  if (!urlCheck.valid) return { recipient: 'webhook', success: false, error: urlCheck.error };

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (bearerToken?.trim()) headers['Authorization'] = `Bearer ${bearerToken.trim()}`;

  try {
    const res = await fetchWithTimeout(
      urlCheck.cleanUrl,
      { method: 'POST', headers, body: JSON.stringify(payload) },
      timeoutMs
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return {
        recipient: urlCheck.cleanUrl,
        success: false,
        error: txt.trim().slice(0, 180) || `Webhook HTTP ${res.status}`,
      };
    }
    return { recipient: urlCheck.cleanUrl, success: true };
  } catch (err: any) {
    return {
      recipient: urlCheck.cleanUrl,
      success: false,
      error:
        err?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال برابط Webhook'
          : err?.message || 'خطأ في الاتصال برابط Webhook',
    };
  }
}
