import type { StoreSettings } from '@/types/store';

/**
 * Normalizes an ISO timestamp or YYYY-MM-DD date string to YYYY-MM-DD (UTC/local-safe prefix).
 */
export function extractDateSlug(dateLike?: string | null): string | null {
  if (!dateLike || typeof dateLike !== 'string') return null;
  const trimmed = dateLike.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  const d = new Date(parsed);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns true if the target record date falls on or before the configured Accounting Period Lock date.
 */
export function isDateInLockedPeriod(
  targetIsoOrDate: string | undefined | null,
  accountingLockDate: string | undefined | null
): boolean {
  const lockSlug = extractDateSlug(accountingLockDate);
  if (!lockSlug) return false;
  const targetSlug = extractDateSlug(targetIsoOrDate);
  if (!targetSlug) return false;
  return targetSlug <= lockSlug;
}

/**
 * Validates whether a mutation against a record dated `targetIsoOrDate` is permitted under
 * `settings.accountingLockDate`. Returns an Arabic error string if locked, or null if allowed.
 */
export function getAccountingLockError(
  targetIsoOrDate: string | undefined | null,
  settings?: StoreSettings | null,
  entityLabel = 'هذا السجل المحاسبي'
): string | null {
  const lockDate = settings?.accountingLockDate;
  if (!lockDate) return null;
  if (isDateInLockedPeriod(targetIsoOrDate, lockDate)) {
    return `الفترة المحاسبية مغلقة حتى تاريخ (${lockDate}) — ممنوع تعديل أو حذف ${entityLabel} بأثر رجعي. للتصحيح يرجى إنشاء قيد عكسي بتاريخ اليوم أو فك القفل بصلاحية المدير العام.`;
  }
  return null;
}
