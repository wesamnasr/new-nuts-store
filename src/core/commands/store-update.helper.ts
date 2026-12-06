/**
 * Store Catalog, Settings, CMS & Promotions Update Helper (`src/core/commands/store-update.helper.ts`)
 * Invoked exclusively by `executeStockOps` (`mode: 'store_config_update'`).
 * Closes Pre-Launch Gap #5:
 *  - Blocks raw `body.orders` & `body.vipMembers` overwrites (must go through unified commands / backup).
 *  - Delegates ALL `body.products` stock mutations & opening balances to `syncCatalogProductsStockInTx`
 *    (with Accounting Period Lock + immutable Stock Ledger + InventoryAdjustment + Double-Entry GL!).
 *  - Enforces 18% minimum profit-margin floor on promotions (`UX_CONSTITUTION.md`).
 */

import type { DatabaseSchema, FlashPromotion, Product, StaffRole } from '@/types/store';
import {
  getResolvedCustomRoles,
  getResolvedRolePermissions,
  hasRolePermission,
  sanitizeStoreDataForRole,
} from '@/lib/auth';
import {
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getResolvedReceiptConfig,
  getResolvedThemeConfig,
} from '@/lib/defaults';
import { getResolvedBarcodeLabelConfig } from '@/lib/barcode-label-config';
import { getProductCostForWeight } from '@/lib/pricing';
import { appendAuditLog } from '@/lib/audit-log';
import { CommandActor, CommandError } from './pipeline';
import { applyPrimaryRoleCredentialsInTx } from './store-role-creds.helper';
import {
  syncCatalogImportBatchInTx,
  syncCatalogProductsStockInTx,
} from './stock-catalog-sync.helper';
import { runMergeCanonicalCatalogInTx } from './catalog-canonical-merge.helper';
import { stampCmsUpdatedAtIfTouched } from './desktop-sync.helper';

const MIN_SAFE_PROMO_MARGIN_PCT = 18;

function validatePromotionsMarginSafety(
  incomingPromos: FlashPromotion[],
  products: Product[]
): { ok: true } | { ok: false; error: string; suggestedSafePrice?: number } {
  for (const promo of incomingPromos) {
    if (!promo || promo.active === false) continue;
    const promoPrice = Number(promo.promoPrice ?? promo.discountedPrice ?? 0);
    if (!Number.isFinite(promoPrice) || promoPrice <= 0) {
      return {
        ok: false,
        error: `سعر العرض «${promo.title || 'بدون اسم'}» يجب أن يكون أكبر من صفر`,
      };
    }

    let computedCost = 0;
    if (Array.isArray(promo.items) && promo.items.length > 0) {
      const itemsCost = promo.items.reduce((sum, it) => {
        const prod = products.find((p) => p.id === it.productId);
        const grams = Number(it.weightGrams) || 250;
        const qty = Math.max(1, Number(it.quantity) || 1);
        const unitCost = prod
          ? getProductCostForWeight(prod, grams)
          : Math.max(0, Number(it.unitCost) || 0);
        return sum + unitCost * qty;
      }, 0);
      computedCost =
        Math.round((itemsCost + Math.max(0, Number(promo.packagingCost) || 0)) * 100) / 100;
    } else if (typeof promo.totalRawCost === 'number' && promo.totalRawCost > 0) {
      computedCost = promo.totalRawCost;
    } else if (typeof promo.costPrice === 'number' && promo.costPrice > 0) {
      computedCost = promo.costPrice;
    }

    if (computedCost > 0) {
      const marginPct = ((promoPrice - computedCost) / promoPrice) * 100;
      if (marginPct + 0.05 < MIN_SAFE_PROMO_MARGIN_PCT) {
        const suggestedSafePrice = Math.ceil(computedCost / (1 - MIN_SAFE_PROMO_MARGIN_PCT / 100));
        return {
          ok: false,
          suggestedSafePrice,
          error: `قفل حماية الأرباح: العرض «${promo.title}» يحقق هامش ربح (${Math.round(marginPct * 10) / 10}%) أقل من الحد الآمن (${MIN_SAFE_PROMO_MARGIN_PCT}%). السعر الأدنى الآمن للنشر هو ${suggestedSafePrice} ج.م.`,
        };
      }
    }
  }
  return { ok: true };
}

export function runStoreConfigUpdateInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): Record<string, unknown> {
  const role = (actor.role === 'admin' ? 'super_admin' : actor.role || 'super_admin') as StaffRole;
  const preservedStaffAccounts = db.staffAccounts;

  // Hard Governance Guard: Orders & VIP Members MUST NEVER be overwritten directly via PUT /api/store
  if (body.orders !== undefined) {
    throw new CommandError(
      'قفل السلامة المحاسبية: استبدال سجل الطلبات مباشرة عبر /api/store محظور — استخدم واجهة الطلبات الرسمية أو استعادة النسخ الاحتياطي (/api/admin/backup)',
      403
    );
  }
  if (body.vipMembers !== undefined) {
    throw new CommandError(
      'قفل السلامة المحاسبية: استبدال محافظ وأرصدة VIP مباشرة عبر /api/store محظور — استخدم واجهة نادي الولاء (/api/vip) أو الائتمان (/api/admin/credit)',
      403
    );
  }

  const hasSettingsPerm =
    role === 'super_admin' ||
    hasRolePermission(role, 'settings', db.settings, actor.customRoleId);
  const hasOffersPerm =
    role === 'super_admin' ||
    hasRolePermission(role, 'offers', db.settings, actor.customRoleId);
  const hasStorefrontCmsPerm =
    role === 'super_admin' ||
    hasRolePermission(role, 'storefront_cms', db.settings, actor.customRoleId);

  let supplierOnlyProductApplied = false;
  let scopedProductApplied = false;
  let scopedCategoryApplied = false;

  if (role !== 'super_admin' || actor.customRoleId) {
    if (body.settings && !hasSettingsPerm && !hasStorefrontCmsPerm && !hasOffersPerm) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل إعدادات المتجر (403 Forbidden)',
        403
      );
    }
    if (body.rolePermissions || body.staffAccounts) {
      throw new CommandError(
        'عزل الأدوار: تعديل صلاحيات وحسابات الموظفين متاح للأدمن فقط (403 Forbidden)',
        403
      );
    }
    if (body.categories) {
      const hasFullCategoriesPerm = hasRolePermission(role, 'categories', db.settings, actor.customRoleId);
      if (!hasFullCategoriesPerm && !hasStorefrontCmsPerm) {
        throw new CommandError(
          'عزل الأدوار: هذا الدور غير مصرح له بتعديل الأقسام (403 Forbidden)',
          403
        );
      }
      if (!hasFullCategoriesPerm && hasStorefrontCmsPerm) {
        const incomingCats = Array.isArray(body.categories) ? body.categories : [];
        db.categories = db.categories.map((existing) => {
          const updated = incomingCats.find((c: { id?: string; showOnline?: boolean }) => c?.id === existing.id);
          if (!updated) return existing;
          return {
            ...existing,
            showOnline: typeof updated.showOnline === 'boolean' ? updated.showOnline : existing.showOnline,
          };
        });
        scopedCategoryApplied = true;
      }
    }
    if (
      body.shippingRates &&
      !hasStorefrontCmsPerm &&
      !hasRolePermission(role, 'shipping', db.settings, actor.customRoleId)
    ) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل أسعار الشحن (403 Forbidden)',
        403
      );
    }
    if (
      body.coupons &&
      !hasOffersPerm &&
      !hasRolePermission(role, 'coupons', db.settings, actor.customRoleId)
    ) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل الكوبونات (403 Forbidden)',
        403
      );
    }
    if (
      (body.promotions || body.flashPromotions) &&
      !hasOffersPerm &&
      !hasRolePermission(role, 'operations', db.settings, actor.customRoleId)
    ) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل العمليات أو العروض (403 Forbidden)',
        403
      );
    }

    if (body.catalogImportBatch) {
      const hasFullProductsPerm = hasRolePermission(role, 'products', db.settings, actor.customRoleId);
      if (!hasFullProductsPerm) {
        throw new CommandError(
          'عزل الأدوار: هذا الدور غير مصرح له باستيراد أو تعديل كتالوج المنتجات (403 Forbidden)',
          403
        );
      }
    }

    if (body.products) {
      const hasFullProductsPerm = hasRolePermission(role, 'products', db.settings, actor.customRoleId);
      const hasSupplyPerm = hasRolePermission(role, 'supply_portal', db.settings, actor.customRoleId);
      if (!hasFullProductsPerm && !hasSupplyPerm && !hasOffersPerm && !hasStorefrontCmsPerm) {
        throw new CommandError(
          'عزل الأدوار: هذا الدور غير مصرح له بتعديل بيانات المتجر أو الكتالوج (403 Forbidden)',
          403
        );
      }
      if (!hasFullProductsPerm && (hasOffersPerm || hasStorefrontCmsPerm) && !hasSupplyPerm) {
        const incomingProducts: Product[] = Array.isArray(body.products) ? body.products : [];
        db.products = db.products.map((existing) => {
          const updated = incomingProducts.find((p) => p.id === existing.id);
          if (!updated) return existing;
          const nextWeights = hasOffersPerm && Array.isArray(existing.weights)
            ? existing.weights.map((ew) => {
                const uw = Array.isArray(updated.weights)
                  ? updated.weights.find((w) => w.id === ew.id)
                  : undefined;
                return uw ? { ...ew, originalPrice: uw.originalPrice } : ew;
              })
            : existing.weights;
          return {
            ...existing,
            ...(hasStorefrontCmsPerm
              ? {
                  showOnline: typeof updated.showOnline === 'boolean' ? updated.showOnline : existing.showOnline,
                  slug: typeof updated.slug === 'string' && updated.slug.trim() ? updated.slug.trim() : existing.slug,
                }
              : {}),
            ...(hasOffersPerm
              ? {
                  featured: typeof updated.featured === 'boolean' ? updated.featured : existing.featured,
                  badge: typeof updated.badge === 'string' ? updated.badge : existing.badge,
                  videoUrl: typeof updated.videoUrl === 'string' ? updated.videoUrl : existing.videoUrl,
                  adHeadline: typeof updated.adHeadline === 'string' ? updated.adHeadline : existing.adHeadline,
                  adHighlights: Array.isArray(updated.adHighlights) ? updated.adHighlights : existing.adHighlights,
                  proofImages: Array.isArray(updated.proofImages) ? updated.proofImages : existing.proofImages,
                  reviews: Array.isArray(updated.reviews) ? updated.reviews : existing.reviews,
                  rating: typeof updated.rating === 'number' ? updated.rating : existing.rating,
                  reviewsCount: typeof updated.reviewsCount === 'number' ? updated.reviewsCount : existing.reviewsCount,
                  weights: nextWeights,
                }
              : {}),
          };
        });
        scopedProductApplied = true;
      }
      if (!hasFullProductsPerm && hasSupplyPerm) {
        const incomingProducts: Product[] = Array.isArray(body.products) ? body.products : [];
        const existingMap = new Map(db.products.map((p) => [p.id, p]));
        for (const inc of incomingProducts) {
          const existing = existingMap.get(inc.id);
          if (!existing || Number(inc.pricePerKg) !== Number(existing.pricePerKg)) {
            throw new CommandError(
              'عزل الأدوار: المورد مصرح له بتحديث تكلفة الجملة والمخزون فقط وليس سعر البيع للجمهور (403 Forbidden)',
              403
            );
          }
        }
        db.products = db.products.map((existing) => {
          const updated = incomingProducts.find((p) => p.id === existing.id);
          if (!updated) return existing;
          return {
            ...existing,
            costPerKg: typeof updated.costPerKg === 'number' ? updated.costPerKg : existing.costPerKg,
            packagingCost:
              typeof updated.packagingCost === 'number'
                ? updated.packagingCost
                : existing.packagingCost,
            origin: typeof updated.origin === 'string' ? updated.origin : existing.origin,
            inStock: typeof updated.inStock === 'boolean' ? updated.inStock : existing.inStock,
          };
        });
        supplierOnlyProductApplied = true;
      }
    }
  }

  if (body.rolePermissions && role === 'super_admin') {
    db.settings = {
      ...db.settings,
      rolePermissions: getResolvedRolePermissions({
        ...db.settings,
        rolePermissions: body.rolePermissions,
      }),
    };
  }

  if (body.settings && !hasSettingsPerm && (hasStorefrontCmsPerm || hasOffersPerm)) {
    const STOREFRONT_CMS_KEYS = [
      'announcementText', 'storefrontShowOutOfStock', 'storefrontDefaultSort',
      'storefrontRequireAltPhone', 'storefrontRequireAddress', 'storefrontMinOnlineOrder',
      'storefrontCheckoutSuccessNote', 'freeShippingThreshold', 'governoratesFreeShippingThreshold',
      'cityName', 'bandarShippingCost', 'villagesShippingCost', 'minOrderVillages',
      'villageMinOrderAmount', 'bandarZones', 'villageZones', 'deliveryBatches',
      'whatsappNumber', 'enableInstapay', 'instapayAddress', 'instapayAccount',
      'enableVodafoneCash', 'vodafoneCashNumber',
    ] as const;
    const OFFERS_SETTINGS_KEYS = [
      'metaPixelId', 'metaCapiAccessToken', 'metaCapiTestEventCode', 'tiktokPixelId',
      'vipCashbackPercent', 'vipCashbackPercentage', 'vipMinOrderForCashback',
    ] as const;
    const allowedKeys: readonly string[] = [
      ...(hasStorefrontCmsPerm ? STOREFRONT_CMS_KEYS : []),
      ...(hasOffersPerm ? OFFERS_SETTINGS_KEYS : []),
    ];
    const safePatch: Record<string, unknown> = {};
    for (const k of allowedKeys) {
      if (Object.prototype.hasOwnProperty.call(body.settings, k)) {
        safePatch[k] = body.settings[k];
      }
    }
    if (hasStorefrontCmsPerm && body.settings.pageContent) {
      safePatch.pageContent = { ...getResolvedPageContent(db.settings), ...body.settings.pageContent };
    }
    if (hasStorefrontCmsPerm && body.settings.themeConfig) {
      safePatch.themeConfig = { ...getResolvedThemeConfig(db.settings), ...body.settings.themeConfig };
    }
    if (
      hasStorefrontCmsPerm &&
      body.settings.featureFlags &&
      typeof body.settings.featureFlags.enableVillageBatches === 'boolean'
    ) {
      safePatch.featureFlags = {
        ...getResolvedFeatureFlags(db.settings),
        enableVillageBatches: body.settings.featureFlags.enableVillageBatches,
      };
    }
    if (hasOffersPerm && body.settings.receiptConfig) {
      safePatch.receiptConfig = {
        ...(db.settings.receiptConfig || {}),
        showPromoLine: body.settings.receiptConfig.showPromoLine,
        promoLine: body.settings.receiptConfig.promoLine,
      };
    }
    db.settings = { ...db.settings, ...safePatch };
    appendAuditLog(db, {
      action: 'settings_update',
      actorUsername: actor.username || 'staff',
      actorDisplayName: actor.displayName || (hasStorefrontCmsPerm ? 'إدارة المتجر' : 'إدارة العروض'),
      actorRole: role,
      targetType: 'settings',
      summary: hasStorefrontCmsPerm
        ? `تحديث إعدادات المتجر الإلكتروني (${db.settings.storeName})`
        : `تحديث إعدادات العروض والدعاية (${db.settings.storeName})`,
    });
  } else if (body.settings && hasSettingsPerm) {
    const incomingPageContent = body.settings.pageContent
      ? { ...getResolvedPageContent(db.settings), ...body.settings.pageContent }
      : getResolvedPageContent(db.settings);
    const incomingThemeConfig = body.settings.themeConfig
      ? { ...getResolvedThemeConfig(db.settings), ...body.settings.themeConfig }
      : getResolvedThemeConfig(db.settings);
    const incomingReceiptConfig = body.settings.receiptConfig
      ? getResolvedReceiptConfig({
          ...db.settings,
          ...body.settings,
          receiptConfig: {
            ...getResolvedReceiptConfig(db.settings),
            ...body.settings.receiptConfig,
          },
        })
      : getResolvedReceiptConfig({
          ...db.settings,
          ...(body.settings.thermalPaperWidthMm === 58 || body.settings.thermalPaperWidthMm === 80
            ? {
                thermalPaperWidthMm: body.settings.thermalPaperWidthMm,
                receiptConfig: {
                  ...getResolvedReceiptConfig(db.settings),
                  paperWidthMm: body.settings.thermalPaperWidthMm,
                },
              }
            : {}),
        });
    const resolvedPaperWidthMm: 58 | 80 =
      body.settings.receiptConfig?.paperWidthMm === 58 ||
      body.settings.receiptConfig?.paperWidthMm === 80
        ? body.settings.receiptConfig.paperWidthMm
        : body.settings.thermalPaperWidthMm === 58 || body.settings.thermalPaperWidthMm === 80
          ? body.settings.thermalPaperWidthMm
          : incomingReceiptConfig.paperWidthMm;

    const incomingBarcodeLabelConfig = body.settings.barcodeLabelConfig
      ? getResolvedBarcodeLabelConfig({
          ...db.settings,
          ...body.settings,
          barcodeLabelConfig: { ...getResolvedBarcodeLabelConfig(db.settings), ...body.settings.barcodeLabelConfig },
        })
      : getResolvedBarcodeLabelConfig(db.settings);

    const incomingRolePermissions =
      role === 'super_admin' && body.settings.rolePermissions
        ? getResolvedRolePermissions({ ...db.settings, rolePermissions: body.settings.rolePermissions })
        : getResolvedRolePermissions(db.settings);
    const incomingCustomRoles =
      role === 'super_admin' && Array.isArray(body.settings.customRoles)
        ? getResolvedCustomRoles({ ...db.settings, customRoles: body.settings.customRoles })
        : getResolvedCustomRoles(db.settings);

    if (role === 'super_admin' && Array.isArray(body.settings.customRoles) && Array.isArray(db.staffAccounts)) {
      const validCustomRoleIds = new Set(incomingCustomRoles.map((r) => r.id));
      for (const acc of db.staffAccounts) {
        if (acc.customRoleId && !validCustomRoleIds.has(acc.customRoleId)) acc.customRoleId = undefined;
      }
    }

    const prevStoreName = db.settings.storeName;
    const prevEnableTax = db.settings.enableTax;
    const prevEnableCredit = db.settings.enableCreditSales;
    const updatedRoleCredLabels = applyPrimaryRoleCredentialsInTx(
      role, actor, body.settings as Record<string, unknown>, preservedStaffAccounts, db.settings as unknown as Record<string, unknown>
    );

    const SECRET_KEYS = [
      'adminPassword', 'supplierPassword', 'cashierPassword', 'accountantPassword',
      'riderPassword', 'customerPassword', 'managerPassword', 'promoPartnerPassword', 'wesamAdminPassword',
    ];
    const cleanIncomingSettings = { ...body.settings } as Record<string, unknown>;
    for (const k of SECRET_KEYS) delete cleanIncomingSettings[k];

    const pickRoleUser = (key: string, fallback: string) =>
      role === 'super_admin' && !actor.customRoleId && typeof body.settings[key] === 'string' && body.settings[key].trim()
        ? body.settings[key].trim()
        : (db.settings as any)[key] || fallback;

    const nextSettings = {
      ...db.settings,
      ...cleanIncomingSettings,
      adminUsername: pickRoleUser('adminUsername', 'admin'),
      supplierUsername: pickRoleUser('supplierUsername', 'sup'),
      cashierUsername: pickRoleUser('cashierUsername', 'cash'),
      accountantUsername: pickRoleUser('accountantUsername', 'acc'),
      riderUsername: pickRoleUser('riderUsername', 'rider'),
      pageContent: incomingPageContent,
      themeConfig: incomingThemeConfig,
      receiptConfig: { ...incomingReceiptConfig, paperWidthMm: resolvedPaperWidthMm },
      barcodeLabelConfig: incomingBarcodeLabelConfig,
      thermalPaperWidthMm: resolvedPaperWidthMm,
      posWorkMode: 'shift',
      rolePermissions: incomingRolePermissions,
      customRoles: incomingCustomRoles,
    } as Record<string, unknown>;
    for (const k of SECRET_KEYS.slice(0, 5)) delete nextSettings[k];
    db.settings = nextSettings as unknown as typeof db.settings;

    appendAuditLog(db, {
      action: 'settings_update',
      actorUsername: actor.username || 'admin',
      actorDisplayName: actor.displayName || 'الإدارة',
      actorRole: role,
      targetType: 'settings',
      summary:
        updatedRoleCredLabels.length > 0
          ? `تحديث إعدادات المتجر وبيانات الدخول (${updatedRoleCredLabels.join('، ')})`
          : `تحديث إعدادات المتجر (${db.settings.storeName})`,
      beforeValue: { storeName: prevStoreName, enableTax: prevEnableTax, enableCreditSales: prevEnableCredit },
      afterValue: {
        storeName: db.settings.storeName,
        enableTax: db.settings.enableTax,
        enableCreditSales: db.settings.enableCreditSales,
        ...(updatedRoleCredLabels.length > 0 ? { updatedRoleCreds: updatedRoleCredLabels } : {}),
      },
    });
  }

  if (body.mergeCanonicalCatalog === true) {
    if (role !== 'super_admin') {
      throw new CommandError('عزل الأدوار: مزامنة الكتالوج المعتمد متاحة للمدير العام فقط (403)', 403);
    }
    const canonicalSyncSummary = runMergeCanonicalCatalogInTx(db, actor);
    db.staffAccounts = preservedStaffAccounts;
    return { ...(sanitizeStoreDataForRole(db, role) as unknown as Record<string, unknown>), canonicalSyncSummary };
  }

  if (body.categories && !scopedCategoryApplied) db.categories = body.categories;
  if (body.catalogImportBatch && Array.isArray(body.catalogImportBatch.products)) {
    syncCatalogImportBatchInTx(db, actor, body.catalogImportBatch);
  }
  if (body.products && !supplierOnlyProductApplied && !scopedProductApplied) {
    syncCatalogProductsStockInTx(db, actor, Array.isArray(body.products) ? body.products : []);
  }
  if (body.shippingRates) db.shippingRates = body.shippingRates;
  stampCmsUpdatedAtIfTouched(db, body);
  if (body.coupons) db.coupons = body.coupons;

  if (body.promotions || body.flashPromotions) {
    const incomingPromos: FlashPromotion[] = Array.isArray(body.promotions)
      ? body.promotions
      : Array.isArray(body.flashPromotions)
        ? body.flashPromotions
        : [];
    const marginCheck = validatePromotionsMarginSafety(incomingPromos, db.products || []);
    if (!marginCheck.ok) {
      throw new CommandError(marginCheck.error, 400, { suggestedSafePrice: marginCheck.suggestedSafePrice });
    }
    db.promotions = incomingPromos;
    db.flashPromotions = incomingPromos;
  }

  db.staffAccounts = preservedStaffAccounts;
  return sanitizeStoreDataForRole(db, role) as unknown as Record<string, unknown>;
}
