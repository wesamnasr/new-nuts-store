import crypto from 'crypto';
import type { DatabaseSchema, Order, VipMember } from '@/types/store';

/**
 * Resolve server-side HMAC signing secret.
 * In production, prefers ADMIN_SESSION_SECRET / ADMIN_JWT_SECRET; if not yet configured,
 * derives a deployment-unique key from DATABASE_URL rather than relying solely on a static string.
 */
export function getServerSigningSecret(): string {
  const explicit =
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.ADMIN_JWT_SECRET?.trim();
  if (explicit) return explicit;

  const dbSeed =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.NEON_DATABASE_URL?.trim() ||
    '';

  if (dbSeed) {
    return crypto
      .createHash('sha256')
      .update(`hafsa-runtime-fallback-v2:${dbSeed}`)
      .digest('hex');
  }

  return 'golden-oasis-admin-secret-salt-v1';
}

/**
 * Extract trusted client IP address from Vercel / reverse-proxy headers.
 */
export function getTrustedClientIp(request: Request): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) {
    const parts = vercelIp.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[0];
  }
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) return cfIp.trim();

  const realIp = request.headers.get('x-real-ip');
  if (realIp && realIp.trim()) return realIp.trim();

  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[0];
  }
  return 'local';
}

/**
 * Same-Origin CSRF validation for cookie-authenticated mutating requests.
 * Requests authenticating via explicit Bearer / x-admin-token headers are immune to CSRF.
 */
export function verifySameOriginCsrf(request: Request): {
  ok: boolean;
  error?: string;
} {
  const method = (request.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  // Explicit header auth (Bearer / x-admin-token) is not sent automatically by cross-site forms
  if (
    request.headers.get('authorization') ||
    request.headers.get('x-admin-token')
  ) {
    return { ok: true };
  }

  const origin = request.headers.get('origin')?.trim();
  const referer = request.headers.get('referer')?.trim();
  const hostHeader = (
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    ''
  )
    .toLowerCase()
    .split(':')[0];

  const allowedHosts = new Set<string>([
    'hafsahnuts.com',
    'www.hafsahnuts.com',
    'localhost',
    '127.0.0.1',
  ]);
  if (hostHeader) allowedHosts.add(hostHeader);

  const checkUrlHost = (rawUrl: string): boolean => {
    try {
      const u = new URL(rawUrl);
      const h = u.hostname.toLowerCase();
      return allowedHosts.has(h) || h.endsWith('.vercel.app');
    } catch {
      return false;
    }
  };

  if (origin) {
    if (!checkUrlHost(origin)) {
      return {
        ok: false,
        error: 'تم رفض الطلب لحماية الجلسة (Origin غير مصرح به — CSRF Protection)',
      };
    }
    return { ok: true };
  }

  if (referer && !checkUrlHost(referer)) {
    return {
      ok: false,
      error: 'تم رفض الطلب لحماية الجلسة (Referer غير مصرح به — CSRF Protection)',
    };
  }

  return { ok: true };
}

// Fast bounded in-memory sliding window rate limiter for public routes
const memoryRateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkMemoryRateLimit(
  bucket: string,
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  // Opportunistic cleanup to keep memory bounded
  if (memoryRateBuckets.size > 2000) {
    for (const [k, v] of memoryRateBuckets.entries()) {
      if (now > v.resetAt) memoryRateBuckets.delete(k);
    }
  }

  const fullKey = `${bucket}:${key}`;
  const entry = memoryRateBuckets.get(fullKey);
  if (!entry || now > entry.resetAt) {
    memoryRateBuckets.set(fullKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Count recent persisted audit events of a given action (survives Vercel serverless cold starts!).
 */
export function countRecentAuditFailures(
  db: DatabaseSchema,
  action: string,
  windowMs: number,
  matcher: (log: { actorUsername?: string; ipAddress?: string; targetId?: string }) => boolean
): number {
  const logs = Array.isArray(db.auditLogs) ? db.auditLogs : [];
  const cutoff = Date.now() - windowMs;
  let count = 0;
  for (const log of logs) {
    if (!log || log.action !== action) continue;
    const ts = new Date(log.createdAt || 0).getTime();
    if (!Number.isFinite(ts) || ts < cutoff) continue;
    if (matcher(log)) count += 1;
  }
  return count;
}

/**
 * Generate a high-entropy, human-readable order number (6 unambiguous alphanumeric chars = >1B space).
 */
const ORDER_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function generateSecureOrderNumber(prefix: string): string {
  const cleanPrefix =
    (prefix || 'HFS')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'HFS';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += ORDER_ALPHABET[bytes[i] % ORDER_ALPHABET.length];
  }
  return `${cleanPrefix}-${suffix}`;
}

/**
 * Signed single-order opaque token for the 15-minute post-purchase upsell endpoint.
 * Returned ONLY once when POST /api/orders creates the order; never exposed via GET /api/orders.
 */
export function signUpsellToken(
  orderId: string,
  orderNumber: string,
  normalizedPhone: string,
  createdAtIso: string
): string {
  const secret = getServerSigningSecret();
  const payload = `upsell-v1:${orderId}:${orderNumber}:${normalizedPhone}:${createdAtIso}`;
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function verifyUpsellToken(
  candidateToken: string,
  orderId: string,
  orderNumber: string,
  normalizedPhone: string,
  createdAtIso: string
): boolean {
  if (!candidateToken || typeof candidateToken !== 'string') return false;
  const expected = signUpsellToken(orderId, orderNumber, normalizedPhone, createdAtIso);
  const a = Buffer.from(candidateToken.trim());
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Mask PII fields before returning an order on the public tracking endpoint (GET /api/orders).
 */
export function maskNameForPublic(rawName?: string): string {
  const clean = String(rawName || '').trim();
  if (!clean) return 'عميل حفصة';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].length <= 2 ? parts[0] : `${parts[0].slice(0, 2)}***`;
  }
  return `${parts[0]} ${parts[1][0]}***`;
}

export function maskPhoneForPublic(rawPhone?: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 6) return '***';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

export function sanitizeOrderForPublicTracking(order: Order): Order {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    customerName: maskNameForPublic(order.customerName),
    customerPhone: maskPhoneForPublic(order.customerPhone),
    governorate: order.governorate,
    deliveryMethod: order.deliveryMethod,
    villageName: order.villageName,
    deliveryBatchSlot: order.deliveryBatchSlot,
    address: order.villageName || order.governorate || 'عنوان التوصيل المسجل',
    notes: '',
    items: Array.isArray(order.items)
      ? order.items.map((item) => {
          const itemCopy = { ...item };
          delete itemCopy.rawCostEgp;
          return itemCopy;
        })
      : [],
    subtotal: order.subtotal,
    shippingCost: order.shippingCost,
    discountAmount: order.discountAmount,
    vipWalletRedeemed: order.vipWalletRedeemed,
    vipCashbackEarned: order.vipCashbackEarned,
    taxAmount: order.taxAmount,
    taxRatePercent: order.taxRatePercent,
    taxInclusive: order.taxInclusive,
    total: order.total,
    paymentMethod: order.paymentMethod,
    status: order.status,
    createdAt: order.createdAt,
    deliveredAt: order.deliveredAt,
  };
}

/**
 * Sanitize VIP member response for unauthenticated public phone lookups (minimizes PII exposure).
 */
export function sanitizeVipMemberForPublic(member: VipMember) {
  const { pinHash, transactions, ...rest } = member;
  return {
    ...rest,
    customerName: maskNameForPublic(member.customerName),
    phone: member.phone,
    hasPin: Boolean(pinHash),
    // Keep only last 3 masked summary entries (without leaking unrelated notes)
    transactions: Array.isArray(transactions)
      ? transactions.slice(0, 3).map((tx) => ({
          id: tx.id,
          type: tx.type,
          amountEgp: tx.amountEgp,
          description: tx.type === 'earned' ? 'إضافة كاش باك' : tx.type === 'redeemed' ? 'استبدال رصيد' : 'تحديث رصيد',
          date: tx.date,
        }))
      : [],
  };
}

/**
 * Strictly validate safe raster image bytes (JPEG, PNG, WebP, AVIF) — blocks SVG/HTML/script polyglots.
 */
export const SAFE_RASTER_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export function detectRasterMimeFromMagicBytes(buf: Buffer): string | null {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  // AVIF: ....ftypavif or ....ftypavis
  const box = buf.toString('ascii', 4, 12);
  if (box === 'ftypavif' || box === 'ftypavis' || box === 'ftypmif1') {
    return 'image/avif';
  }
  return null;
}

export function validateSafeImageDataUrl(
  rawDataUrl: unknown,
  maxBytes: number
): { valid: boolean; mime?: string; buffer?: Buffer; cleanDataUrl?: string; error?: string } {
  if (typeof rawDataUrl !== 'string') {
    return { valid: false, error: 'تنسيق الصورة غير صالح' };
  }
  const trimmed = rawDataUrl.trim();
  const match = trimmed.match(/^data:(image\/(?:jpeg|png|webp|avif));base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) {
    return {
      valid: false,
      error: 'نوع الصورة غير مدعوم. الأنواع المسموحة فقط: JPEG, PNG, WebP, AVIF',
    };
  }
  const declaredMime = match[1];
  const base64Clean = match[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((base64Clean.length * 3) / 4);
  if (approxBytes <= 0 || approxBytes > maxBytes) {
    return { valid: false, error: 'حجم الصورة يتجاوز الحد المسموح به' };
  }
  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) {
    return { valid: false, error: 'حجم الصورة يتجاوز الحد المسموح به' };
  }
  const detectedMime = detectRasterMimeFromMagicBytes(buffer);
  if (!detectedMime || !SAFE_RASTER_MIME_TYPES.has(detectedMime)) {
    return { valid: false, error: 'محتوى الملف ليس صورة صالحة' };
  }
  return {
    valid: true,
    mime: detectedMime,
    buffer,
    cleanDataUrl: `data:${detectedMime};base64,${buffer.toString('base64')}`,
  };
}

/**
 * Recursively strip prototype-pollution keys (__proto__, constructor, prototype) from untrusted JSON.
 */
export function stripPrototypePollutionKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripPrototypePollutionKeys(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      clean[k] = stripPrototypePollutionKeys(v);
    }
    return clean as T;
  }
  return input;
}

/**
 * Safely serialize JSON-LD for embedding inside <script type="application/ld+json">
 * without allowing </script> breakout.
 */
export function safeJsonLdStringify(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
