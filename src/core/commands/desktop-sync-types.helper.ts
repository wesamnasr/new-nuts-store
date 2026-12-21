/**
 * Shared Types, Security & Storefront CMS Helpers for Desktop Hub Sync
 * (`src/core/commands/desktop-sync-types.helper.ts`)
 */

import crypto from 'crypto';
import { LOCKED_NOTIFICATION_SETTINGS_KEYS } from '@/lib/notification-config';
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

export interface CloudOperationalPullSlice {
  deletedSyncIds?: Record<string, string>;
  lastTransactionsResetAt?: string;
  posExpenses?: NonNullable<DatabaseSchema['posExpenses']>;
  posShifts?: NonNullable<DatabaseSchema['posShifts']>;
  posReturns?: NonNullable<DatabaseSchema['posReturns']>;
  posOrders?: Order[];
  supplyInvoices?: NonNullable<DatabaseSchema['supplyInvoices']>;
  supplierPayments?: NonNullable<DatabaseSchema['supplierPayments']>;
  supplyReturns?: NonNullable<DatabaseSchema['supplyReturns']>;
  treasuryTransactions?: NonNullable<DatabaseSchema['treasuryTransactions']>;
  inventoryAdjustments?: NonNullable<DatabaseSchema['inventoryAdjustments']>;
  roastingBatches?: NonNullable<DatabaseSchema['roastingBatches']>;
  warehouseTransfers?: NonNullable<DatabaseSchema['warehouseTransfers']>;
  partnerWithdrawals?: NonNullable<DatabaseSchema['partnerWithdrawals']>;
  stockMovements?: NonNullable<DatabaseSchema['stockMovements']>;
  inventoryBatches?: NonNullable<DatabaseSchema['inventoryBatches']>;
  journalEntries?: NonNullable<DatabaseSchema['journalEntries']>;
  expenseCategories?: NonNullable<DatabaseSchema['expenseCategories']>;
  suppliers?: NonNullable<DatabaseSchema['suppliers']>;
  coupons?: DatabaseSchema['coupons'];
  promotions?: NonNullable<DatabaseSchema['promotions']>;
  employees?: NonNullable<DatabaseSchema['employees']>;
  deliveryCompanies?: NonNullable<DatabaseSchema['deliveryCompanies']>;
  products?: DatabaseSchema['products'];
  categories?: DatabaseSchema['categories'];
  staffAccounts?: NonNullable<DatabaseSchema['staffAccounts']>;
  settingsUpdatedAt?: string;
  cloudSettings?: Partial<StoreSettings>;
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
  operationalSlice?: CloudOperationalPullSlice;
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

export const MIN_SUPPORTED_DESKTOP_HUB_VERSION = '2.1.0';

export function isDesktopHubVersionSupported(
  hubVersion?: string | null,
  minVersion = MIN_SUPPORTED_DESKTOP_HUB_VERSION
): boolean {
  const raw = String(hubVersion || '').trim().replace(/^v/i, '').split('-')[0];
  if (!raw) return false;
  const pa = raw.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = minVersion.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return true;
    if (va < vb) return false;
  }
  return true;
}

export function buildDesktopPushPayload(
  localDb: DatabaseSchema,
  hubVersion = '2.1.0',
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
    'desktopBackupSecret',
    'metaCapiAccessToken',
    ...LOCKED_NOTIFICATION_SETTINGS_KEYS,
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

const MAX_SYNC_TOMBSTONES = 3000;

export function pruneSyncTombstones(
  map: Record<string, string> | undefined | null
): Record<string, string> {
  if (!map || typeof map !== 'object') return {};
  const entries = Object.entries(map).filter(
    ([k, v]) => Boolean(k && typeof v === 'string' && v.length > 0)
  );
  if (entries.length <= MAX_SYNC_TOMBSTONES) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => b[1].localeCompare(a[1]));
  return Object.fromEntries(entries.slice(0, MAX_SYNC_TOMBSTONES));
}

export function mergeDeletedSyncIds(
  a?: Record<string, string> | null,
  b?: Record<string, string> | null
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const src of [a, b]) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, ts] of Object.entries(src)) {
      if (!k || typeof ts !== 'string' || !ts) continue;
      const prev = merged[k];
      if (!prev || ts > prev) merged[k] = ts;
    }
  }
  return pruneSyncTombstones(merged);
}

export function isSyncIdDeleted(
  tombstones: Record<string, string> | undefined | null,
  collection: string,
  id: string | undefined | null,
  recordCreatedAt?: string
): boolean {
  if (!tombstones || !id) return false;
  const deletedAt = tombstones[`${collection}:${id}`];
  if (!deletedAt) return false;
  if (recordCreatedAt) {
    const delMs = Date.parse(deletedAt) || 0;
    const recMs = Date.parse(recordCreatedAt) || 0;
    if (delMs > 0 && recMs > delMs + 1000) return false;
  }
  return true;
}

export function recordDeletedSyncIds(
  db: DatabaseSchema,
  collection: string,
  ids: Array<string | undefined | null>,
  deletedAtIso = new Date().toISOString()
): void {
  if (!db.settings) return;
  const current: Record<string, string> = { ...(db.settings.deletedSyncIds || {}) };
  let changed = false;
  for (const rawId of ids) {
    const clean = typeof rawId === 'string' ? rawId.trim() : '';
    if (!clean) continue;
    current[`${collection}:${clean}`] = deletedAtIso;
    changed = true;
  }
  if (changed) {
    db.settings.deletedSyncIds = pruneSyncTombstones(current);
  }
}

export function recordCollectionDiffTombstones<T extends { id?: string }>(
  db: DatabaseSchema,
  collection: string,
  prevItems: T[] | undefined,
  nextItems: T[] | undefined
): void {
  if (!db.settings) return;
  const nextIds = new Set(
    (nextItems || []).map((it) => (typeof it?.id === 'string' ? it.id.trim() : '')).filter(Boolean)
  );
  const current: Record<string, string> = { ...(db.settings.deletedSyncIds || {}) };
  let changed = false;
  const nowIso = new Date().toISOString();

  for (const id of nextIds) {
    const key = `${collection}:${id}`;
    if (current[key]) {
      delete current[key];
      changed = true;
    }
  }
  for (const prev of prevItems || []) {
    const id = typeof prev?.id === 'string' ? prev.id.trim() : '';
    if (id && !nextIds.has(id)) {
      current[`${collection}:${id}`] = nowIso;
      changed = true;
    }
  }
  if (changed) {
    db.settings.deletedSyncIds = pruneSyncTombstones(current);
  }
}

export function recordStoreCatalogDiffTombstones(
  db: DatabaseSchema,
  body: Record<string, unknown>
): void {
  if (Array.isArray(body.categories)) {
    recordCollectionDiffTombstones(db, 'categories', db.categories, body.categories as Array<{ id?: string }>);
  }
  if (Array.isArray(body.products)) {
    recordCollectionDiffTombstones(db, 'products', db.products, body.products as Array<{ id?: string }>);
  }
  if (Array.isArray(body.coupons)) {
    recordCollectionDiffTombstones(db, 'coupons', db.coupons, body.coupons as Array<{ id?: string }>);
  }
  const incomingPromos = Array.isArray(body.promotions)
    ? body.promotions
    : Array.isArray(body.flashPromotions)
      ? body.flashPromotions
      : null;
  if (incomingPromos) {
    recordCollectionDiffTombstones(db, 'promotions', db.promotions, incomingPromos as Array<{ id?: string }>);
  }
}
