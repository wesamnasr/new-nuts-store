/**
 * Shared Relational Query Helpers & Cairo Date Range SQL Bounds (`src/core/queries/shared.ts`)
 */

import { neon } from '@neondatabase/serverless';
import {
  ensurePostgresSchema,
  extractStoreConfigSlice,
  getDbAsync,
  isMissingRelationError,
  parseJsonPayload,
  withPostgresRetry,
  type StoreConfigSlice,
} from '@/infra/db';
import {
  getCairoTodaySlug,
  shiftDateSlugDays,
  toCairoDateSlug,
  type CairoDateRangeSpec,
} from '@/lib/cairo-time';

export async function ensureConfigRowExists(pgUrl: string): Promise<StoreConfigSlice> {
  return withPostgresRetry('ensureConfigRowExists', async () => {
    const sql = neon(pgUrl);
    try {
      const rows = await sql`SELECT config FROM store_config WHERE id = 'main' LIMIT 1`;
      if (Array.isArray(rows) && rows.length > 0 && rows[0]?.config) {
        return parseJsonPayload<StoreConfigSlice>(rows[0].config);
      }
    } catch (err) {
      if (isMissingRelationError(err)) {
        await ensurePostgresSchema();
      } else {
        throw err;
      }
    }

    const bootstrapped = await getDbAsync();
    return extractStoreConfigSlice(bootstrapped);
  });
}

export function mapPayloadRows<T>(rows: unknown): T[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r: any) => parseJsonPayload<T>(r?.payload ?? r));
}

/**
 * Converts a `CairoDateRangeSpec` (`all | today | this_week | this_month | custom`)
 * into canonical `Africa/Cairo` `YYYY-MM-DD` inclusive SQL date bounds.
 */
export function resolveCairoDateRangeBounds(
  filter?: CairoDateRangeSpec,
  now: Date = new Date()
): { fromSlug?: string; toSlug?: string } {
  if (!filter || !filter.preset || filter.preset === 'all') {
    return {};
  }

  const todaySlug = getCairoTodaySlug(now);

  if (filter.preset === 'today') {
    return { fromSlug: todaySlug, toSlug: todaySlug };
  }

  if (filter.preset === 'this_week') {
    return { fromSlug: shiftDateSlugDays(todaySlug, -6), toSlug: todaySlug };
  }

  if (filter.preset === 'this_month') {
    return { fromSlug: `${todaySlug.slice(0, 7)}-01`, toSlug: todaySlug };
  }

  if (filter.preset === 'custom') {
    const fromSlug = filter.startDate ? toCairoDateSlug(filter.startDate) || undefined : undefined;
    const toSlug = filter.endDate ? toCairoDateSlug(filter.endDate) || undefined : undefined;
    return { fromSlug, toSlug };
  }

  return {};
}
