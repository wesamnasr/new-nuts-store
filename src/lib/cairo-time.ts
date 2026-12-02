/**
 * Canonical Africa/Cairo Timezone Utility (Client & Server Safe)
 *
 * Ensures daily/weekly/monthly financial reports, shift boundaries, and accounting period locks
 * use Egypt local calendar dates (Africa/Cairo, automatically handling UTC+2 / UTC+3 DST)
 * instead of the host server's UTC clock (e.g., Vercel serverless functions).
 */

export const CAIRO_TIME_ZONE = 'Africa/Cairo';

const cairoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAIRO_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Converts any Date / ISO string / epoch ms into a canonical Cairo calendar date slug: "YYYY-MM-DD".
 * Preserves bare "YYYY-MM-DD" strings directly without UTC drift.
 */
export function toCairoDateSlug(input: Date | string | number | null | undefined): string | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const ms = Date.parse(trimmed);
    if (Number.isNaN(ms)) return null;
    return cairoDateFormatter.format(new Date(ms));
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  return cairoDateFormatter.format(d);
}

/**
 * Returns today's calendar date in Africa/Cairo ("YYYY-MM-DD").
 */
export function getCairoTodaySlug(now: Date = new Date()): string {
  return cairoDateFormatter.format(now);
}

/**
 * Shifts a "YYYY-MM-DD" slug by `deltaDays` cleanly using pure calendar math (DST-immune).
 */
export function shiftDateSlugDays(dateSlug: string, deltaDays: number): string {
  const [y, m, d] = dateSlug.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = utcDate.getUTCFullYear();
  const mm = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Returns the first day of the current Cairo calendar month ("YYYY-MM-01").
 */
export function getCairoMonthStartSlug(now: Date = new Date()): string {
  const today = getCairoTodaySlug(now);
  return `${today.slice(0, 7)}-01`;
}

export interface CairoDateRangeSpec {
  preset?: 'all' | 'today' | 'this_week' | 'this_month' | 'custom';
  startDate?: string;
  endDate?: string;
}

/**
 * Checks whether an ISO timestamp or YYYY-MM-DD slug falls within a Cairo-calendar date range.
 */
export function isTimestampInCairoDateRange(
  rawTimestamp: string | undefined | null,
  filter?: CairoDateRangeSpec,
  now: Date = new Date()
): boolean {
  if (!filter || !filter.preset || filter.preset === 'all') return true;
  if (!rawTimestamp) return true;

  const itemSlug = toCairoDateSlug(rawTimestamp);
  if (!itemSlug) return true;

  const todaySlug = getCairoTodaySlug(now);

  if (filter.preset === 'today') {
    return itemSlug === todaySlug;
  }

  if (filter.preset === 'this_week') {
    const weekStartSlug = shiftDateSlugDays(todaySlug, -6);
    return itemSlug >= weekStartSlug && itemSlug <= todaySlug;
  }

  if (filter.preset === 'this_month') {
    const monthStartSlug = `${todaySlug.slice(0, 7)}-01`;
    return itemSlug >= monthStartSlug && itemSlug <= todaySlug;
  }

  if (filter.preset === 'custom') {
    if (filter.startDate) {
      const startSlug = toCairoDateSlug(filter.startDate);
      if (startSlug && itemSlug < startSlug) return false;
    }
    if (filter.endDate) {
      const endSlug = toCairoDateSlug(filter.endDate);
      if (endSlug && itemSlug > endSlug) return false;
    }
    return true;
  }

  return true;
}
