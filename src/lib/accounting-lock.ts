import type { StoreSettings } from '@/types/store';
import { toCairoDateSlug } from '@/lib/cairo-time';

/**
 * Normalizes an ISO timestamp or YYYY-MM-DD date string to Africa/Cairo YYYY-MM-DD.
 */
export function extractDateSlug(dateLike?: string | null): string | null {
  return toCairoDateSlug(dateLike);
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
