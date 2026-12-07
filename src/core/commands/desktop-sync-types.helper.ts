/**
 * Shared Types, Security & Storefront CMS Helpers for Desktop Hub Sync
 * (`src/core/commands/desktop-sync-types.helper.ts`)
 */

import crypto from 'crypto';
import type {
  DatabaseSchema,
  Order,
  Product,
  ShippingRate,
  StorePageContent,
  StoreSettings,
  StoreThemeConfig,
  VipMember,
} from '@/types/store';

export interface CloudCmsSnapshot {
  cmsUpdatedAt: string;
  themeConfig?: StoreThemeConfig;
  pageContent?: StorePageContent;
  shippingRates?: ShippingRate[];
  announcementText?: string;
  tagline?: string;
  bandarZones?: string[];
  villageZones?: string[];
  deliveryBatches?: string[];
  freeShippingThreshold?: number;
  governoratesFreeShippingThreshold?: number;
  villageMinOrderAmount?: number;
  bandarShippingCost?: number;
  villagesShippingCost?: number;
  storefrontShowOutOfStock?: boolean;
  storefrontDefaultSort?: StoreSettings['storefrontDefaultSort'];
  storefrontRequireAltPhone?: boolean;
  storefrontRequireAddress?: boolean;
  storefrontMinOnlineOrder?: number;
  storefrontCheckoutSuccessNote?: string;
}

export interface CloudPullPayload {
  serverNow: string;
  onlineOrders: Order[];
  productReviews: Array<{
    productId: string;
    reviews: NonNullable<Product['reviews']>;
    rating: number;
    reviewsCount: number;
  }>;
  vipMembers: VipMember[];
  cmsSnapshot: CloudCmsSnapshot | null;
}

export interface DesktopPushPayload {
  hubVersion: string;
  pushedAt: string;
  lastPullAt?: string;
  cmsUpdatedAt: string;
  settings: StoreSettings;
  categories: DatabaseSchema['categories'];
  products: DatabaseSchema['products'];
  shippingRates: DatabaseSchema['shippingRates'];
  coupons: DatabaseSchema['coupons'];
  promotions: NonNullable<DatabaseSchema['promotions']>;
  orders: Order[];
  vipMembers: VipMember[];
  posShifts: NonNullable<DatabaseSchema['posShifts']>;
  posExpenses: NonNullable<DatabaseSchema['posExpenses']>;
  posReturns: NonNullable<DatabaseSchema['posReturns']>;
  supplyInvoices: NonNullable<DatabaseSchema['supplyInvoices']>;
  supplierPayments: NonNullable<DatabaseSchema['supplierPayments']>;
  supplyReturns: NonNullable<DatabaseSchema['supplyReturns']>;
  treasuryTransactions: NonNullable<DatabaseSchema['treasuryTransactions']>;
  staffAccounts: NonNullable<DatabaseSchema['staffAccounts']>;
  inventoryAdjustments: NonNullable<DatabaseSchema['inventoryAdjustments']>;
  auditLogs: NonNullable<DatabaseSchema['auditLogs']>;
  warehouses: NonNullable<DatabaseSchema['warehouses']>;
  warehouseTransfers: NonNullable<DatabaseSchema['warehouseTransfers']>;
  bomRecipes: NonNullable<DatabaseSchema['bomRecipes']>;
  prepMethods: NonNullable<DatabaseSchema['prepMethods']>;
  productAddons: NonNullable<DatabaseSchema['productAddons']>;
  deliveryCompanies: NonNullable<DatabaseSchema['deliveryCompanies']>;
  suppliers: NonNullable<DatabaseSchema['suppliers']>;
  employees: NonNullable<DatabaseSchema['employees']>;
  diningHalls: NonNullable<DatabaseSchema['diningHalls']>;
  expenseCategories: NonNullable<DatabaseSchema['expenseCategories']>;
  partnerWithdrawals: NonNullable<DatabaseSchema['partnerWithdrawals']>;
  roastingBatches: NonNullable<DatabaseSchema['roastingBatches']>;
  stockMovements: NonNullable<DatabaseSchema['stockMovements']>;
  inventoryBatches: NonNullable<DatabaseSchema['inventoryBatches']>;
  journalEntries: NonNullable<DatabaseSchema['journalEntries']>;
  sequences: Record<string, number>;
  idempotencyKeys: NonNullable<DatabaseSchema['idempotencyKeys']>;
}

export const CMS_SETTING_KEYS: Array<keyof StoreSettings> = [
  'themeConfig',
  'pageContent',
  'announcementText',
  'tagline',
  'bandarZones',
  'villageZones',
  'deliveryBatches',
  'freeShippingThreshold',
  'governoratesFreeShippingThreshold',
  'villageMinOrderAmount',
  'bandarShippingCost',
  'villagesShippingCost',
  'storefrontShowOutOfStock',
  'storefrontDefaultSort',
  'storefrontRequireAltPhone',
  'storefrontRequireAddress',
  'storefrontMinOnlineOrder',
  'storefrontCheckoutSuccessNote',
];

export function verifyDesktopSyncSecret(
  provided: string | null | undefined,
  expected: string | null | undefined
): boolean {
  const a = String(provided || '').trim();
  const b = String(expected || '').trim();
  if (a.length < 24 || b.length < 24) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function resolveConfiguredSyncSecret(db: DatabaseSchema): string {
  return (
    (process.env.DESKTOP_SYNC_SECRET || '').trim() ||
    (process.env.DESKTOP_BACKUP_SECRET || '').trim() ||
    (db.settings?.desktopBackupSecret || '').trim()
  );
}

export function isOnlineStorefrontOrder(order: Order): boolean {
  if (order.orderSource === 'online') return true;
  if (order.orderSource === 'pos') return false;
  return !String(order.orderNumber || '').toUpperCase().startsWith('POS-');
}

export function getOrderTimestampMs(order: Order): number {
  return Math.max(
    Date.parse(order.statusUpdatedAt || '') || 0,
    Date.parse(order.deliveredAt || '') || 0,
    Date.parse(order.createdAt || '') || 0
  );
}

export function stampCmsUpdatedAtIfTouched(
  db: DatabaseSchema,
  body: Record<string, unknown>
): void {
  const incomingSettings =
    body.settings && typeof body.settings === 'object'
      ? (body.settings as Record<string, unknown>)
      : null;
  const touchedCms =
    body.shippingRates !== undefined ||
    Boolean(
      incomingSettings && CMS_SETTING_KEYS.some((k) => incomingSettings[k as string] !== undefined)
    );
  if (touchedCms && db.settings) {
    db.settings.cmsUpdatedAt = new Date().toISOString();
  }
}

export function extractCmsSnapshot(db: DatabaseSchema): CloudCmsSnapshot | null {
  const ts = String(db.settings?.cmsUpdatedAt || '').trim();
  if (!ts) return null;
  return {
    cmsUpdatedAt: ts,
    themeConfig: db.settings.themeConfig,
    pageContent: db.settings.pageContent,
    shippingRates: db.shippingRates,
    announcementText: db.settings.announcementText,
    tagline: db.settings.tagline,
    bandarZones: db.settings.bandarZones,
    villageZones: db.settings.villageZones,
    deliveryBatches: db.settings.deliveryBatches,
    freeShippingThreshold: db.settings.freeShippingThreshold,
    governoratesFreeShippingThreshold: db.settings.governoratesFreeShippingThreshold,
    villageMinOrderAmount: db.settings.villageMinOrderAmount,
    bandarShippingCost: db.settings.bandarShippingCost,
    villagesShippingCost: db.settings.villagesShippingCost,
    storefrontShowOutOfStock: db.settings.storefrontShowOutOfStock,
    storefrontDefaultSort: db.settings.storefrontDefaultSort,
    storefrontRequireAltPhone: db.settings.storefrontRequireAltPhone,
    storefrontRequireAddress: db.settings.storefrontRequireAddress,
    storefrontMinOnlineOrder: db.settings.storefrontMinOnlineOrder,
    storefrontCheckoutSuccessNote: db.settings.storefrontCheckoutSuccessNote,
  };
}

export function applyCmsSnapshotToDb(db: DatabaseSchema, cms: CloudCmsSnapshot): void {
  if (!cms || !cms.cmsUpdatedAt) return;
  const nextSettings: StoreSettings = { ...db.settings, cmsUpdatedAt: cms.cmsUpdatedAt };
  for (const key of CMS_SETTING_KEYS) {
    const val = (cms as unknown as Record<string, unknown>)[key as string];
    if (val !== undefined) {
      (nextSettings as unknown as Record<string, unknown>)[key as string] = structuredClone(val);
    }
  }
  db.settings = nextSettings;
  if (Array.isArray(cms.shippingRates) && cms.shippingRates.length > 0) {
    db.shippingRates = structuredClone(cms.shippingRates);
  }
}

export function buildDesktopPushPayload(
  localDb: DatabaseSchema,
  hubVersion = '2.0.5',
  lastPullAt = ''
): DesktopPushPayload {
  const safeSettings = structuredClone(localDb.settings);
  delete safeSettings.desktopBackupSecret;
  return {
    hubVersion,
    pushedAt: new Date().toISOString(),
    ...(lastPullAt ? { lastPullAt } : {}),
    cmsUpdatedAt: localDb.settings?.cmsUpdatedAt || '',
    settings: safeSettings,
    categories: localDb.categories || [],
    products: localDb.products || [],
    shippingRates: localDb.shippingRates || [],
    coupons: localDb.coupons || [],
    promotions: localDb.promotions || localDb.flashPromotions || [],
    orders: localDb.orders || [],
    vipMembers: localDb.vipMembers || [],
    posShifts: localDb.posShifts || [],
    posExpenses: localDb.posExpenses || [],
    posReturns: localDb.posReturns || [],
    supplyInvoices: localDb.supplyInvoices || [],
    supplierPayments: localDb.supplierPayments || [],
    supplyReturns: localDb.supplyReturns || [],
    treasuryTransactions: localDb.treasuryTransactions || [],
    staffAccounts: localDb.staffAccounts || [],
    inventoryAdjustments: localDb.inventoryAdjustments || [],
    auditLogs: localDb.auditLogs || [],
    warehouses: localDb.warehouses || [],
    warehouseTransfers: localDb.warehouseTransfers || [],
    bomRecipes: localDb.bomRecipes || [],
    prepMethods: localDb.prepMethods || [],
    productAddons: localDb.productAddons || [],
    deliveryCompanies: localDb.deliveryCompanies || [],
    suppliers: localDb.suppliers || [],
    employees: localDb.employees || [],
    diningHalls: localDb.diningHalls || [],
    expenseCategories: localDb.expenseCategories || [],
    partnerWithdrawals: localDb.partnerWithdrawals || [],
    roastingBatches: localDb.roastingBatches || [],
    stockMovements: localDb.stockMovements || [],
    inventoryBatches: localDb.inventoryBatches || [],
    journalEntries: localDb.journalEntries || [],
    sequences: localDb.sequences || {},
    idempotencyKeys: localDb.idempotencyKeys || {},
  };
}

export function buildRedactedLocalBackupPayload(db: DatabaseSchema): Record<string, unknown> {
  const safeSettings = { ...(db.settings || {}) } as Record<string, unknown>;
  for (const secretKey of [
    'adminPassword',
    'supplierPassword',
    'cashierPassword',
    'accountantPassword',
    'riderPassword',
    'customerPassword',
    'managerPin',
    'telegramBotToken',
    'desktopBackupSecret',
    'metaCapiAccessToken',
  ]) {
    delete safeSettings[secretKey];
  }
  return {
    backupVersion: 4,
    storageEngine: 'local_hub_sqlite_wal',
    redactedSecrets: true,
    exportedAt: new Date().toISOString(),
    data: {
      ...db,
      settings: safeSettings,
      staffAccounts: (db.staffAccounts || []).map(({ passwordHash: _ph, ...rest }) => rest),
      vipMembers: (db.vipMembers || []).map(({ pinHash: _p, ...rest }) => rest),
    },
  };
}
