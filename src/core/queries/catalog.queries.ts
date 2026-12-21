/**
 * Catalog & VIP Direct Relational Queries (`src/core/queries/catalog.queries.ts`)
 *
 * Strictly enforces No-Silent-Fallback when `DATABASE_URL` is configured (`AGENTS.md` §1).
 */

import type {
  Category,
  Coupon,
  DatabaseSchema,
  Product,
  StoreSettings,
  VipMember,
} from '@/core/domain/types';
import {
  createSqlClient,
  getDbAsync,
  getPostgresUrl,
  parseJsonPayload,
  withPostgresRetry,
} from '@/infra/db';
import {
  getResolvedPageContent,
  getResolvedReceiptConfig,
  getResolvedThemeConfig,
  getSafeImageUrl,
  upgradeLegacyCategoryImage,
  upgradeLegacyProductImage,
} from '@/lib/defaults';
import { upgradeLegacyProductName } from '@/lib/product-name-upgrades';
import { getResolvedBarcodeLabelConfig } from '@/lib/barcode-label-config';
import { ensureConfigRowExists, mapPayloadRows } from './shared';

const STOREFRONT_PG_CACHE_TTL_MS = 30_000;

declare global {
  // eslint-disable-next-line no-var
  var __newNutsStorefrontCache: DatabaseSchema | undefined;
  // eslint-disable-next-line no-var
  var __newNutsStorefrontCacheTs: number | undefined;
  // eslint-disable-next-line no-var
  var __newNutsStorefrontInFlight: Promise<DatabaseSchema> | undefined;
}

export function invalidateStorefrontQueryCache(): void {
  globalThis.__newNutsStorefrontCache = undefined;
  globalThis.__newNutsStorefrontCacheTs = 0;
}

/**
 * Lightweight Settings-Only Direct Query (reads ONLY the single `store_config` row — zero 22-table hydration).
 */
export async function queryStoreSettingsDirect(): Promise<StoreSettings | undefined> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    return db.settings;
  }

  if (
    globalThis.__newNutsStorefrontCache &&
    globalThis.__newNutsStorefrontCacheTs &&
    Date.now() - globalThis.__newNutsStorefrontCacheTs < STOREFRONT_PG_CACHE_TTL_MS
  ) {
    return globalThis.__newNutsStorefrontCache.settings;
  }

  const configSlice = await ensureConfigRowExists(pgUrl);
  return configSlice.settings;
}

/**
 * Public Storefront Catalog Query (loads ONLY `store_config` + `categories` + `products` + active `coupons`)
 * with 30s write-invalidated in-memory cache + in-flight deduplication to prevent redundant Neon wake-ups.
 */
export async function queryStorefrontDirect(): Promise<DatabaseSchema> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    return getDbAsync();
  }

  if (
    globalThis.__newNutsStorefrontCache &&
    globalThis.__newNutsStorefrontCacheTs &&
    Date.now() - globalThis.__newNutsStorefrontCacheTs < STOREFRONT_PG_CACHE_TTL_MS
  ) {
    return structuredClone(globalThis.__newNutsStorefrontCache);
  }

  if (globalThis.__newNutsStorefrontInFlight) {
    const shared = await globalThis.__newNutsStorefrontInFlight;
    return structuredClone(shared);
  }

  const inFlight = withPostgresRetry('queryStorefrontDirect', async () => {
    const configSlice = await ensureConfigRowExists(pgUrl);
    const sql = createSqlClient(pgUrl);
    const [catRows, prodRows, couponRows] = await sql.transaction((txn) => [
      txn.query(`SELECT payload FROM categories ORDER BY sort_order ASC`),
      txn.query(`SELECT payload FROM products ORDER BY id ASC`),
      txn.query(`SELECT payload FROM coupons WHERE active = TRUE ORDER BY code ASC`),
    ]);

    const normalizedSettings: StoreSettings = configSlice.settings
      ? {
          ...configSlice.settings,
          pageContent: getResolvedPageContent(configSlice.settings),
          themeConfig: getResolvedThemeConfig(configSlice.settings),
          receiptConfig: getResolvedReceiptConfig(configSlice.settings),
          barcodeLabelConfig: getResolvedBarcodeLabelConfig(configSlice.settings),
          posWorkMode: 'shift',
          allowOutOfStockSale: configSlice.settings.allowOutOfStockSale !== false,
        }
      : configSlice.settings;

    const snapshot: DatabaseSchema = {
      ...configSlice,
      settings: normalizedSettings,
      categories: mapPayloadRows<Category>(catRows).map((c) => ({
        ...c,
        image: upgradeLegacyCategoryImage(c.id, getSafeImageUrl(c.image)),
      })),
      products: mapPayloadRows<Product>(prodRows).map((p) => ({
        ...p,
        name: upgradeLegacyProductName(p.id, p.name),
        image: upgradeLegacyProductImage(p.id, getSafeImageUrl(p.image)),
      })),
      coupons: mapPayloadRows<Coupon>(couponRows),
      orders: [],
      vipMembers: [],
      posShifts: [],
      posExpenses: [],
      posReturns: [],
      supplyInvoices: [],
      supplierPayments: [],
      treasuryTransactions: [],
      staffAccounts: [],
      inventoryAdjustments: [],
      roastingBatches: [],
      auditLogs: [],
    };
    globalThis.__newNutsStorefrontCache = structuredClone(snapshot);
    globalThis.__newNutsStorefrontCacheTs = Date.now();
    return snapshot;
  });

  globalThis.__newNutsStorefrontInFlight = inFlight;
  try {
    const res = await inFlight;
    return structuredClone(res);
  } finally {
    globalThis.__newNutsStorefrontInFlight = undefined;
  }
}

/**
 * O(1) Indexed Direct VIP Lookup by normalized phone number.
 */
export async function queryVipMemberDirect(normalizedPhone: string): Promise<{
  member: VipMember | null;
  settings: StoreSettings;
}> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    const member = (db.vipMembers || []).find((m) => m.phone === normalizedPhone) || null;
    return { member, settings: db.settings };
  }

  return withPostgresRetry('queryVipMemberDirect', async () => {
    const configSlice = await ensureConfigRowExists(pgUrl);
    const sql = createSqlClient(pgUrl);
    const rows = await sql`SELECT payload FROM vip_members WHERE phone = ${normalizedPhone} LIMIT 1`;
    const member =
      Array.isArray(rows) && rows.length > 0 && rows[0]?.payload
        ? parseJsonPayload<VipMember>(rows[0].payload)
        : null;
    return { member, settings: configSlice.settings };
  });
}
