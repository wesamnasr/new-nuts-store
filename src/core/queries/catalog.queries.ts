/**
 * Catalog & VIP Direct Relational Queries (`src/core/queries/catalog.queries.ts`)
 *
 * Strictly enforces No-Silent-Fallback when `DATABASE_URL` is configured (`AGENTS.md` §1).
 */

import { neon } from '@neondatabase/serverless';
import type {
  Category,
  Coupon,
  DatabaseSchema,
  Product,
  StoreSettings,
  VipMember,
} from '@/core/domain/types';
import {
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

/**
 * Public Storefront Catalog Query (loads ONLY `store_config` + `categories` + `products` + active `coupons`).
 */
export async function queryStorefrontDirect(): Promise<DatabaseSchema> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    return getDbAsync();
  }

  return withPostgresRetry('queryStorefrontDirect', async () => {
    const configSlice = await ensureConfigRowExists(pgUrl);
    const sql = neon(pgUrl);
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

    return {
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
  });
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
    const sql = neon(pgUrl);
    const rows = await sql`SELECT payload FROM vip_members WHERE phone = ${normalizedPhone} LIMIT 1`;
    const member =
      Array.isArray(rows) && rows.length > 0 && rows[0]?.payload
        ? parseJsonPayload<VipMember>(rows[0].payload)
        : null;
    return { member, settings: configSlice.settings };
  });
}
