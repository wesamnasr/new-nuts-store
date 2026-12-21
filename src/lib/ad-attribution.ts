/**
 * Paid-Ads UTM & Click-ID Attribution Helper (`src/lib/ad-attribution.ts`)
 *
 * Captures UTM campaign parameters and click IDs (`fbclid`, `gclid`, `ttclid`) on first
 * landing into `sessionStorage` so every online order retains its true acquisition channel
 * even after multi-page browsing, and generates a valid Meta `_fbc` fallback value when
 * iOS Safari / Facebook In-App Browser delays cookie creation.
 */

import type { OrderAdAttribution } from '@/core/domain/types/orders';
export type { OrderAdAttribution };

const STORAGE_KEY = 'hafsa_ad_attribution_v1';
const FBC_STORAGE_KEY = 'hafsa_meta_fbc_v1';

function sanitizeParam(val: string | null | undefined, maxLen = 120): string | undefined {
  if (!val) return undefined;
  const clean = val.trim().slice(0, maxLen);
  return clean || undefined;
}

/**
 * Captures UTM & ad click IDs from the current browser URL into `sessionStorage`.
 * Preserves first-touch values while upgrading whenever a fresh paid click (`utm_*` / `fbclid` / `gclid` / `ttclid`) arrives.
 */
export function captureAdAttributionFromLocation(): OrderAdAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = sanitizeParam(params.get('utm_source'), 80);
    const utmMedium = sanitizeParam(params.get('utm_medium'), 80);
    const utmCampaign = sanitizeParam(params.get('utm_campaign'), 120);
    const utmContent = sanitizeParam(params.get('utm_content'), 120);
    const utmTerm = sanitizeParam(params.get('utm_term'), 120);
    const fbclid = sanitizeParam(params.get('fbclid'), 160);
    const gclid = sanitizeParam(params.get('gclid'), 160);
    const ttclid = sanitizeParam(params.get('ttclid'), 160);

    if (fbclid) {
      const synthesizedFbc = `fb.1.${Date.now()}.${fbclid}`;
      sessionStorage.setItem(FBC_STORAGE_KEY, synthesizedFbc);
    }

    const hasNewAdParams = Boolean(
      utmSource || utmMedium || utmCampaign || utmContent || utmTerm || fbclid || gclid || ttclid
    );

    const existing = readSavedAdAttribution();
    if (!hasNewAdParams && existing) {
      return existing;
    }

    let referrerHost: string | undefined;
    if (document.referrer) {
      try {
        const refUrl = new URL(document.referrer);
        if (refUrl.hostname && refUrl.hostname !== window.location.hostname) {
          referrerHost = refUrl.hostname.slice(0, 120);
        }
      } catch {
        // Ignore malformed referrer URLs
      }
    }

    // Infer channel if only fbclid/gclid/ttclid or social referrer is present
    const inferredSource =
      utmSource ||
      (fbclid
        ? 'facebook'
        : gclid
          ? 'google'
          : ttclid
            ? 'tiktok'
            : referrerHost?.includes('facebook.') || referrerHost?.includes('fb.')
              ? 'facebook'
              : referrerHost?.includes('instagram.')
                ? 'instagram'
                : referrerHost?.includes('tiktok.')
                  ? 'tiktok'
                  : referrerHost?.includes('google.')
                    ? 'google'
                    : undefined);

    const inferredMedium =
      utmMedium || (fbclid || gclid || ttclid ? 'paid_social' : undefined);

    if (!inferredSource && !inferredMedium && !utmCampaign && !referrerHost) {
      return existing;
    }

    const next: OrderAdAttribution = {
      ...(existing || {}),
      ...(inferredSource ? { utmSource: inferredSource } : {}),
      ...(inferredMedium ? { utmMedium: inferredMedium } : {}),
      ...(utmCampaign ? { utmCampaign } : {}),
      ...(utmContent ? { utmContent } : {}),
      ...(utmTerm ? { utmTerm } : {}),
      ...(fbclid ? { fbclid } : {}),
      ...(gclid ? { gclid } : {}),
      ...(ttclid ? { ttclid } : {}),
      landingPath: existing?.landingPath || window.location.pathname.slice(0, 160),
      ...(referrerHost ? { referrerHost } : {}),
      capturedAt: new Date().toISOString(),
    };

    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export function readSavedAdAttribution(): OrderAdAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as OrderAdAttribution) : null;
  } catch {
    return null;
  }
}

/**
 * Returns the Meta `_fbc` browser cookie, falling back to the `fb.1.<ts>.<fbclid>` value
 * captured on landing if Meta Pixel hasn't written the cookie yet.
 */
export function resolveMetaFbcValue(cookieFbc?: string): string | undefined {
  if (cookieFbc && cookieFbc.trim()) return cookieFbc.trim();
  if (typeof window === 'undefined') return undefined;
  try {
    const saved = sessionStorage.getItem(FBC_STORAGE_KEY);
    return saved && saved.trim() ? saved.trim() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Human-readable Arabic label summarizing an order's ad/traffic source for Admin UI & notifications.
 */
export function formatOrderAttributionLabel(attr?: OrderAdAttribution | null): string | null {
  if (!attr) return null;
  const parts: string[] = [];
  if (attr.utmSource) {
    const srcLower = attr.utmSource.toLowerCase();
    if (srcLower === 'facebook' || srcLower === 'fb') parts.push('فيسبوك');
    else if (srcLower === 'instagram' || srcLower === 'ig') parts.push('إنستجرام');
    else if (srcLower === 'tiktok') parts.push('تيك توك');
    else if (srcLower === 'google') parts.push('جوجل');
    else if (srcLower === 'whatsapp') parts.push('واتساب');
    else parts.push(attr.utmSource);
  } else if (attr.referrerHost) {
    parts.push(attr.referrerHost);
  }
  if (attr.utmCampaign) parts.push(`حملة: ${attr.utmCampaign}`);
  else if (attr.fbclid) parts.push('إعلان ميتا ممول');
  else if (attr.ttclid) parts.push('إعلان تيك توك');
  else if (attr.gclid) parts.push('إعلان جوجل');
  return parts.length > 0 ? parts.join(' • ') : null;
}

/**
 * Server-safe sanitizer for incoming `body.adAttribution` payloads from checkout endpoints.
 */
export function sanitizeIncomingAdAttribution(raw: unknown): OrderAdAttribution | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const pick = (val: unknown, maxLen = 120): string | undefined =>
    typeof val === 'string' && val.trim() ? val.trim().slice(0, maxLen) : undefined;
  const candidate: OrderAdAttribution = {
    ...(pick(src.utmSource, 80) ? { utmSource: pick(src.utmSource, 80) } : {}),
    ...(pick(src.utmMedium, 80) ? { utmMedium: pick(src.utmMedium, 80) } : {}),
    ...(pick(src.utmCampaign, 120) ? { utmCampaign: pick(src.utmCampaign, 120) } : {}),
    ...(pick(src.utmContent, 120) ? { utmContent: pick(src.utmContent, 120) } : {}),
    ...(pick(src.utmTerm, 120) ? { utmTerm: pick(src.utmTerm, 120) } : {}),
    ...(pick(src.fbclid, 160) ? { fbclid: pick(src.fbclid, 160) } : {}),
    ...(pick(src.gclid, 160) ? { gclid: pick(src.gclid, 160) } : {}),
    ...(pick(src.ttclid, 160) ? { ttclid: pick(src.ttclid, 160) } : {}),
    ...(pick(src.landingPath, 160) ? { landingPath: pick(src.landingPath, 160) } : {}),
    ...(pick(src.referrerHost, 120) ? { referrerHost: pick(src.referrerHost, 120) } : {}),
    ...(pick(src.capturedAt, 40) ? { capturedAt: pick(src.capturedAt, 40) } : {}),
  };
  return Object.keys(candidate).length > 0 ? candidate : undefined;
}
