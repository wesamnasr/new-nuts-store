/**
 * Seed Loader & Canonical Database Normalizer (`src/infra/db/seed.ts`)
 *
 * Permanent Governance Rule (`AGENTS.md` §1):
 * `data/store-db.json` is strictly an initial Seed file for bootstrapping empty installations
 * (or explicit local offline dev mode without `DATABASE_URL`).
 */

import type { DatabaseSchema } from '@/core/domain/types';
import {
  getResolvedBandarZones,
  getResolvedDeliveryBatches,
  getResolvedPageContent,
  getResolvedThemeConfig,
  getResolvedVillageZones,
  getSafeImageUrl,
  upgradeLegacyCategoryImage,
  upgradeLegacyProductImage,
} from '@/lib/defaults';
import { normalizeCanonicalAliasesAcrossDb } from '@/lib/legacy-aliases';
import seedJson from '../../../data/store-db.json';
import { syncStaffAccounts } from './staff-bootstrap';

export const initialDatabase: DatabaseSchema = seedJson as unknown as DatabaseSchema;

export function createNormalizedSeedDatabase(): DatabaseSchema {
  return normalizeDatabase(structuredClone(initialDatabase));
}

export function normalizeDatabase(parsed: DatabaseSchema): DatabaseSchema {
  const hasExistingUserData =
    (Array.isArray(parsed.products) && parsed.products.length > 0) ||
    (Array.isArray(parsed.orders) && parsed.orders.length > 0);
  const alreadySeeded = parsed.isSeeded === true || hasExistingUserData;
  const hasCanonicalCategories =
    Array.isArray(parsed.categories) &&
    parsed.categories.some((c) => c.id === 'cat-snacks') &&
    parsed.categories.some((c) => c.id === 'cat-coffee-espresso');

  if (!alreadySeeded && !hasCanonicalCategories) {
    parsed.categories = structuredClone(initialDatabase.categories);
    parsed.products = structuredClone(initialDatabase.products);
    parsed.settings = {
      ...structuredClone(initialDatabase.settings),
      adminUsername: parsed.settings?.adminUsername || 'admin',
      supplierUsername: parsed.settings?.supplierUsername || 'sup',
      cashierUsername: parsed.settings?.cashierUsername || 'cash',
      accountantUsername: parsed.settings?.accountantUsername || 'acc',
      riderUsername: parsed.settings?.riderUsername || 'rider',
    };
  }

  if (parsed.settings) {
    if (!alreadySeeded && parsed.settings.storeName === 'محمصة الواحة الذهبية') {
      parsed.settings = {
        ...structuredClone(initialDatabase.settings),
        adminUsername: parsed.settings.adminUsername || 'admin',
        supplierUsername: parsed.settings.supplierUsername || 'sup',
        cashierUsername: parsed.settings.cashierUsername || 'cash',
        accountantUsername: parsed.settings.accountantUsername || 'acc',
        riderUsername: parsed.settings.riderUsername || 'rider',
      };
      parsed.categories = structuredClone(initialDatabase.categories);
      parsed.shippingRates = structuredClone(initialDatabase.shippingRates);
      parsed.coupons = structuredClone(initialDatabase.coupons);
    }
    parsed.settings.pageContent = getResolvedPageContent(parsed.settings);
    parsed.settings.themeConfig = getResolvedThemeConfig(parsed.settings);
    if (!parsed.settings.adminUsername || parsed.settings.adminUsername === 'admin_hafsa') {
      parsed.settings.adminUsername = 'admin';
    }
    if (
      !parsed.settings.supplierUsername ||
      parsed.settings.supplierUsername === 'supplier' ||
      parsed.settings.supplierUsername === 'supplier_arafat'
    ) {
      parsed.settings.supplierUsername = 'sup';
    }
    if (
      !parsed.settings.cashierUsername ||
      parsed.settings.cashierUsername === 'cashier' ||
      parsed.settings.cashierUsername === 'cashier_pos'
    ) {
      parsed.settings.cashierUsername = 'cash';
    }
    if (
      !parsed.settings.accountantUsername ||
      parsed.settings.accountantUsername === 'accountant' ||
      parsed.settings.accountantUsername === 'accountant_fin'
    ) {
      parsed.settings.accountantUsername = 'acc';
    }
    if (!parsed.settings.riderUsername || parsed.settings.riderUsername === 'rider_delivery') {
      parsed.settings.riderUsername = 'rider';
    }
    if (typeof parsed.settings.vipCashbackPercent !== 'number') {
      parsed.settings.vipCashbackPercent =
        typeof parsed.settings.vipCashbackPercentage === 'number'
          ? parsed.settings.vipCashbackPercentage
          : 5;
    }
    parsed.settings.vipCashbackPercentage = parsed.settings.vipCashbackPercent;
    if (typeof parsed.settings.vipMinOrderForCashback !== 'number') {
      parsed.settings.vipMinOrderForCashback = 150;
    }
    if (typeof parsed.settings.requireElectronicPaymentRef !== 'boolean') {
      parsed.settings.requireElectronicPaymentRef = true;
    }
    if (typeof parsed.settings.maxCashierExpenseWithoutPin !== 'number') {
      parsed.settings.maxCashierExpenseWithoutPin = 100;
    }
    parsed.settings.featureFlags = {
      ...(parsed.settings.featureFlags || {}),
      enableBlindShiftClose: parsed.settings.featureFlags?.enableBlindShiftClose ?? true,
    };
    if (typeof parsed.settings.villageMinOrderAmount !== 'number') {
      parsed.settings.villageMinOrderAmount = 200;
    }
    if (typeof parsed.settings.governoratesFreeShippingThreshold !== 'number') {
      parsed.settings.governoratesFreeShippingThreshold = 650;
    }
    if (typeof parsed.settings.enableTax !== 'boolean') {
      parsed.settings.enableTax = false;
    }
    if (typeof parsed.settings.taxRatePercent !== 'number') {
      parsed.settings.taxRatePercent = 14;
    }
    if (parsed.settings.taxPricingMode !== 'exclusive') {
      parsed.settings.taxPricingMode = 'inclusive';
    }
    if (typeof parsed.settings.enableCreditSales !== 'boolean') {
      parsed.settings.enableCreditSales = false;
    }
    if (typeof parsed.settings.creditSalesRequireApproval !== 'boolean') {
      parsed.settings.creditSalesRequireApproval = true;
    }
    // Mandatory shift mode is permanently locked for all POS roles (Cashier / Admin / Accountant)
    parsed.settings.posWorkMode = 'shift';
    if (typeof parsed.settings.allowOutOfStockSale !== 'boolean') {
      parsed.settings.allowOutOfStockSale = false;
    }
    if (!Array.isArray(parsed.settings.posRegisters) || parsed.settings.posRegisters.length === 0) {
      parsed.settings.posRegisters = [
        { id: 'reg-1', name: 'ماكينة كاشير 1 (الرئيسية)', active: true },
        { id: 'reg-2', name: 'ماكينة كاشير 2 (الفرعية)', active: true },
      ];
    }
    if (Array.isArray(parsed.settings.bandarZones)) {
      parsed.settings.bandarZones = getResolvedBandarZones(parsed.settings);
    }
    if (Array.isArray(parsed.settings.villageZones)) {
      parsed.settings.villageZones = getResolvedVillageZones(parsed.settings);
    }
    if (Array.isArray(parsed.settings.deliveryBatches)) {
      parsed.settings.deliveryBatches = getResolvedDeliveryBatches(parsed.settings);
    }
  }

  if (!Array.isArray(parsed.categories)) {
    parsed.categories = alreadySeeded ? [] : structuredClone(initialDatabase.categories);
  } else if (!alreadySeeded && parsed.categories.length < 6) {
    parsed.categories = structuredClone(initialDatabase.categories);
  }

  if (!Array.isArray(parsed.products)) {
    parsed.products = alreadySeeded ? [] : structuredClone(initialDatabase.products);
  } else if (!alreadySeeded && parsed.products.length < 20) {
    parsed.products = structuredClone(initialDatabase.products);
  }

  if (!Array.isArray(parsed.vipMembers)) {
    parsed.vipMembers = structuredClone(initialDatabase.vipMembers || []);
  }
  if (!Array.isArray(parsed.promotions) || (!alreadySeeded && parsed.promotions.length === 0)) {
    parsed.promotions = alreadySeeded
      ? (Array.isArray(parsed.promotions) ? parsed.promotions : [])
      : structuredClone(initialDatabase.promotions || []);
  }
  const seedDemoPromoIds = new Set([
    'promo-thursday-bundle',
    'promo-roqan-coffee',
    'promo-vip-secret-1',
  ]);
  const allowSeedPromoExtend = process.env.MIZAN_DISABLE_DEMO_PROMO_EXTEND !== '1';
  if (allowSeedPromoExtend) {
    for (const promo of parsed.promotions) {
      if (
        seedDemoPromoIds.has(promo.id) &&
        promo.active !== false &&
        promo.endsAt &&
        Date.parse(promo.endsAt) < Date.now()
      ) {
        promo.endsAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      }
    }
  }
  if (!Array.isArray(parsed.flashPromotions) || (!alreadySeeded && parsed.flashPromotions.length === 0)) {
    parsed.flashPromotions = structuredClone(parsed.promotions);
  } else if (allowSeedPromoExtend) {
    for (const promo of parsed.flashPromotions) {
      if (
        seedDemoPromoIds.has(promo.id) &&
        promo.active !== false &&
        promo.endsAt &&
        Date.parse(promo.endsAt) < Date.now()
      ) {
        promo.endsAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      }
    }
  }
  if (!Array.isArray(parsed.posShifts)) parsed.posShifts = structuredClone(initialDatabase.posShifts || []);
  if (!Array.isArray(parsed.posExpenses)) parsed.posExpenses = structuredClone(initialDatabase.posExpenses || []);
  if (!Array.isArray(parsed.posReturns)) parsed.posReturns = [];
  if (!Array.isArray(parsed.supplyInvoices)) parsed.supplyInvoices = structuredClone(initialDatabase.supplyInvoices || []);
  if (!Array.isArray(parsed.supplierPayments)) parsed.supplierPayments = [];
  if (!Array.isArray(parsed.supplyReturns)) parsed.supplyReturns = [];
  if (!Array.isArray(parsed.treasuryTransactions)) parsed.treasuryTransactions = [];
  if (!Array.isArray(parsed.inventoryAdjustments)) parsed.inventoryAdjustments = [];
  if (!Array.isArray(parsed.auditLogs)) parsed.auditLogs = [];

  if (!Array.isArray(parsed.warehouses) || parsed.warehouses.length === 0) {
    parsed.warehouses = [
      {
        id: 'wh-pos',
        code: 'WH-POS',
        name: 'المخزن الرئيسي وصالة البيع',
        isPosBranch: true,
        isMainStore: true,
        active: true,
      },
    ];
  }
  const activeWarehouses = parsed.warehouses.filter((w) => w.active !== false);
  if (activeWarehouses.length === 1 && Array.isArray(parsed.products)) {
    const singleWhId = activeWarehouses[0].id;
    for (const prod of parsed.products) {
      const normalizedQty = typeof prod.stockKg === 'number' ? Math.round(prod.stockKg * 1000) / 1000 : 0;
      if (prod.warehouseStocks && typeof prod.warehouseStocks === 'object') {
        prod.warehouseStocks = { [singleWhId]: normalizedQty };
      }
    }
  }
  if (!Array.isArray(parsed.warehouseTransfers)) parsed.warehouseTransfers = [];
  if (!Array.isArray(parsed.bomRecipes)) parsed.bomRecipes = [];
  if (!Array.isArray(parsed.prepMethods) || parsed.prepMethods.length === 0) {
    parsed.prepMethods = [
      { id: 'pm-1', name: 'تحميص فاتح', groupName: 'درجة التحميص', extraPrice: 0, active: true },
      { id: 'pm-2', name: 'تحميص وسط', groupName: 'درجة التحميص', extraPrice: 0, active: true },
      { id: 'pm-3', name: 'تحميص غامق', groupName: 'درجة التحميص', extraPrice: 0, active: true },
      { id: 'pm-4', name: 'سادة صافي', groupName: 'التحويج', extraPrice: 0, active: true },
      { id: 'pm-5', name: 'محوج مخصوص (حبهان ومستكة)', groupName: 'التحويج', extraPrice: 15, active: true },
      { id: 'pm-6', name: 'طحن ناعم (تركي)', groupName: 'درجة الطحن', extraPrice: 0, active: true },
      { id: 'pm-7', name: 'محمص مملح', groupName: 'المكسرات واللب', extraPrice: 0, active: true },
      { id: 'pm-8', name: 'بدون ملح (صحي)', groupName: 'المكسرات واللب', extraPrice: 0, active: true },
    ];
  }
  if (!Array.isArray(parsed.productAddons) || parsed.productAddons.length === 0) {
    parsed.productAddons = [
      { id: 'ad-1', name: 'حبهان أخضر إضافي', extraPrice: 15, extraCost: 8, active: true },
      { id: 'ad-2', name: 'مستكة وقرنفل', extraPrice: 10, extraCost: 5, active: true },
      { id: 'ad-3', name: 'شوت إسبريسو إضافي', extraPrice: 15, extraCost: 6, active: true },
      { id: 'ad-4', name: 'تغليف هدايا فاخر وكارت إهداء', extraPrice: 25, extraCost: 12, active: true },
    ];
  }
  if (!Array.isArray(parsed.deliveryCompanies)) {
    parsed.deliveryCompanies = [{ id: 'dc-1', name: 'توصيل الفرع المباشر', commissionPercent: 0, active: true }];
  }
  if (!Array.isArray(parsed.suppliers)) {
    const derived = new Map<string, { id: string; code: string; name: string; active: boolean; createdAt: string }>();
    let seq = 1;
    for (const inv of Array.isArray(parsed.supplyInvoices) ? parsed.supplyInvoices : []) {
      const name = (inv.supplierName || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!derived.has(key)) {
        derived.set(key, {
          id: (inv.supplierId || '').trim() || `sup-${seq}`,
          code: `SUP-${String(seq).padStart(3, '0')}`,
          name,
          active: true,
          createdAt: inv.createdAt || new Date().toISOString(),
        });
        seq += 1;
      }
    }
    parsed.suppliers = Array.from(derived.values());
  }
  if (!Array.isArray(parsed.employees)) parsed.employees = [];
  if (!Array.isArray(parsed.diningHalls) || parsed.diningHalls.length === 0) {
    parsed.diningHalls = [
      {
        id: 'hall-bar',
        name: 'بار القهوة والزجاج',
        active: true,
        tables: [
          { id: 'tbl-1', name: 'كرسي / طاولة 1', capacity: 2, active: true },
          { id: 'tbl-2', name: 'كرسي / طاولة 2', capacity: 2, active: true },
          { id: 'tbl-3', name: 'كرسي / طاولة 3', capacity: 2, active: true },
          { id: 'tbl-4', name: 'كرسي / طاولة 4', capacity: 2, active: true },
        ],
      },
    ];
  }
  if (!Array.isArray(parsed.expenseCategories) || parsed.expenseCategories.length === 0) {
    parsed.expenseCategories = [
      { id: 'ec-1', key: 'raw_materials', label: 'خامات وتوريدات', active: true },
      { id: 'ec-2', key: 'packaging', label: 'أكياس وعبوات تغليف', active: true },
      { id: 'ec-3', key: 'utilities', label: 'كهرباء ومرافق وغاز', active: true },
      { id: 'ec-4', key: 'delivery_rider', label: 'طيارين وتوصيل طلبات', active: true },
      { id: 'ec-5', key: 'other', label: 'مصروفات تشغيلية أخرى', active: true },
    ];
  }
  if (!Array.isArray(parsed.roastingBatches)) parsed.roastingBatches = [];
  if (!Array.isArray(parsed.stockMovements)) parsed.stockMovements = [];
  if (!Array.isArray(parsed.inventoryBatches)) parsed.inventoryBatches = [];
  if (!Array.isArray(parsed.journalEntries)) parsed.journalEntries = [];
  if (!parsed.sequences || typeof parsed.sequences !== 'object') parsed.sequences = {};
  if (!parsed.idempotencyKeys || typeof parsed.idempotencyKeys !== 'object') parsed.idempotencyKeys = {};
  parsed.isSeeded = true;

  if (Array.isArray(parsed.orders)) {
    for (const order of parsed.orders) {
      if ((order.status as string) === 'preparing') {
        order.status = 'roasting_packing';
      } else if (
        !order.status ||
        ![
          'pending',
          'confirmed',
          'roasting_packing',
          'shipped',
          'delivered',
          'delivery_failed',
          'cancelled',
        ].includes(order.status)
      ) {
        order.status = 'pending';
      }
      if (Array.isArray(order.items)) {
        for (const item of order.items) {
          item.productImage = getSafeImageUrl(item.productImage);
          if (Array.isArray(item.customBreakdown)) {
            for (const part of item.customBreakdown) {
              part.productImage = getSafeImageUrl(part.productImage);
            }
          }
        }
      }
    }
  }

  if (Array.isArray(parsed.products)) {
    for (const prod of parsed.products) {
      prod.image = upgradeLegacyProductImage(prod.id, getSafeImageUrl(prod.image));
      if (prod.subCategory === 'بيكان ومكاديميا') {
        prod.subCategory = 'بيكان وماكاديميا';
      }
      prod.showOnline = prod.showOnline !== false;
      prod.showInPos = prod.showInPos !== false;
      prod.stockKg = typeof prod.stockKg === 'number' ? prod.stockKg : 50;
      prod.packagingCost = typeof prod.packagingCost === 'number' ? prod.packagingCost : 5;
      if (typeof prod.inStock !== 'boolean') {
        prod.inStock = prod.stockKg > 0;
      }
      if (prod.sellingMode === 'unit') {
        const uLabel = prod.unitLabel?.trim() || 'قطعة';
        const uPrice =
          typeof prod.unitPrice === 'number' && prod.unitPrice > 0
            ? prod.unitPrice
            : prod.pricePerKg || prod.weights?.[0]?.price || 100;
        const uCost =
          typeof prod.unitCost === 'number' && prod.unitCost >= 0
            ? prod.unitCost
            : prod.costPerKg || Math.round(uPrice * 0.72);
        prod.unitLabel = uLabel;
        prod.unitPrice = uPrice;
        prod.unitCost = uCost;
        prod.pricePerKg = uPrice;
        prod.costPerKg = uCost;
        if (!Array.isArray(prod.weights) || prod.weights.length === 0) {
          prod.weights = [
            {
              id: 'u-1',
              label: uLabel,
              unitsCount: 1,
              weightGrams: 1000,
              grams: 1000,
              price: uPrice,
            },
          ];
        }
      } else if (
        Array.isArray(parsed.products) &&
        Array.isArray(prod.weights) &&
        !prod.weights.some((w) => (w.weightGrams || w.grams) === 125)
      ) {
        const w1000 = prod.weights.find((w) => (w.weightGrams || w.grams) === 1000);
        const w250 = prod.weights.find((w) => (w.weightGrams || w.grams) === 250);
        const w125Price = w1000
          ? Math.round(w1000.price * 0.125)
          : w250
            ? Math.round(w250.price * 0.5)
            : 50;
        prod.weights.unshift({
          id: 'w-125',
          label: 'ثمن كيلو (125 جم)',
          grams: 125,
          weightGrams: 125,
          price: w125Price,
        });
      }
    }
  }

  if (Array.isArray(parsed.categories)) {
    for (const cat of parsed.categories) {
      cat.image = upgradeLegacyCategoryImage(cat.id, getSafeImageUrl(cat.image));
    }
  }

  syncStaffAccounts(parsed);
  normalizeCanonicalAliasesAcrossDb(parsed);

  return parsed;
}
