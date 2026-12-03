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
  getResolvedPageContent,
  getResolvedReceiptConfig,
  getResolvedThemeConfig,
} from '@/lib/defaults';
import { getProductCostForWeight } from '@/lib/pricing';
import { appendAuditLog } from '@/lib/audit-log';
import { CommandActor, CommandError } from './pipeline';
import { syncCatalogProductsStockInTx } from './stock-catalog-sync.helper';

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
  const hasStorefrontCmsPerm =
    role === 'super_admin' ||
    hasRolePermission(role, 'storefront_cms', db.settings, actor.customRoleId);

  let supplierOnlyProductApplied = false;

  if (role !== 'super_admin' || actor.customRoleId) {
    if (body.settings && !hasSettingsPerm && !hasStorefrontCmsPerm) {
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
    if (body.categories && !hasRolePermission(role, 'categories', db.settings, actor.customRoleId)) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل الأقسام (403 Forbidden)',
        403
      );
    }
    if (body.shippingRates && !hasRolePermission(role, 'shipping', db.settings, actor.customRoleId)) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل أسعار الشحن (403 Forbidden)',
        403
      );
    }
    if (body.coupons && !hasRolePermission(role, 'coupons', db.settings, actor.customRoleId)) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل الكوبونات (403 Forbidden)',
        403
      );
    }
    if (
      (body.promotions || body.flashPromotions) &&
      !hasRolePermission(role, 'operations', db.settings, actor.customRoleId)
    ) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل العمليات أو العروض (403 Forbidden)',
        403
      );
    }

    if (body.products) {
      const hasFullProductsPerm = hasRolePermission(role, 'products', db.settings, actor.customRoleId);
      const hasSupplyPerm = hasRolePermission(role, 'supply_portal', db.settings, actor.customRoleId);
      if (!hasFullProductsPerm && !hasSupplyPerm) {
        throw new CommandError(
          'عزل الأدوار: هذا الدور غير مصرح له بتعديل بيانات المتجر أو الكتالوج (403 Forbidden)',
          403
        );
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

  if (body.settings && !hasSettingsPerm && hasStorefrontCmsPerm) {
    const STOREFRONT_CMS_KEYS = [
      'announcementText',
      'allowOutOfStockSale',
      'storefrontShowOutOfStock',
      'storefrontDefaultSort',
      'storefrontRequireAltPhone',
      'storefrontRequireAddress',
      'storefrontMinOnlineOrder',
      'storefrontCheckoutSuccessNote',
      'freeShippingThreshold',
      'governoratesFreeShippingThreshold',
      'whatsappNumber',
      'enableInstapay',
      'instapayAccount',
      'enableVodafoneCash',
      'vodafoneCashNumber',
    ] as const;
    const safePatch: Record<string, unknown> = {};
    for (const k of STOREFRONT_CMS_KEYS) {
      if (Object.prototype.hasOwnProperty.call(body.settings, k)) {
        safePatch[k] = body.settings[k];
      }
    }
    if (body.settings.pageContent) {
      safePatch.pageContent = {
        ...getResolvedPageContent(db.settings),
        ...body.settings.pageContent,
      };
    }
    db.settings = { ...db.settings, ...safePatch };
    appendAuditLog(db, {
      action: 'settings_update',
      actorUsername: actor.username || 'staff',
      actorDisplayName: actor.displayName || 'إدارة المتجر',
      actorRole: role,
      targetType: 'settings',
      summary: `تحديث إعدادات المتجر الإلكتروني (${db.settings.storeName})`,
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

    const incomingRolePermissions =
      role === 'super_admin' && body.settings.rolePermissions
        ? getResolvedRolePermissions({ ...db.settings, rolePermissions: body.settings.rolePermissions })
        : getResolvedRolePermissions(db.settings);
    const incomingCustomRoles =
      role === 'super_admin' && Array.isArray(body.settings.customRoles)
        ? getResolvedCustomRoles({ ...db.settings, customRoles: body.settings.customRoles })
        : getResolvedCustomRoles(db.settings);

    if (
      role === 'super_admin' &&
      Array.isArray(body.settings.customRoles) &&
      Array.isArray(db.staffAccounts)
    ) {
      const validCustomRoleIds = new Set(incomingCustomRoles.map((r) => r.id));
      for (const acc of db.staffAccounts) {
        if (acc.customRoleId && !validCustomRoleIds.has(acc.customRoleId)) {
          acc.customRoleId = undefined;
        }
      }
    }

    const prevStoreName = db.settings.storeName;
    const prevEnableTax = db.settings.enableTax;
    const prevEnableCredit = db.settings.enableCreditSales;

    const cleanIncomingSettings = { ...body.settings } as Record<string, unknown>;
    for (const secretKey of [
      'adminPassword',
      'supplierPassword',
      'cashierPassword',
      'accountantPassword',
      'riderPassword',
      'customerPassword',
      'managerPassword',
      'promoPartnerPassword',
      'wesamAdminPassword',
    ]) {
      delete cleanIncomingSettings[secretKey];
    }

    const pickRoleUser = (key: string, fallback: string) =>
      role === 'super_admin' && typeof body.settings[key] === 'string' && body.settings[key].trim()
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
      thermalPaperWidthMm: resolvedPaperWidthMm,
      posWorkMode: 'shift',
      rolePermissions: incomingRolePermissions,
      customRoles: incomingCustomRoles,
    } as Record<string, unknown>;
    delete nextSettings.adminPassword;
    delete nextSettings.supplierPassword;
    delete nextSettings.cashierPassword;
    delete nextSettings.accountantPassword;
    delete nextSettings.riderPassword;
    db.settings = nextSettings as unknown as typeof db.settings;

    appendAuditLog(db, {
      action: 'settings_update',
      actorUsername: actor.username || 'admin',
      actorDisplayName: actor.displayName || 'الإدارة',
      actorRole: role,
      targetType: 'settings',
      summary: `تحديث إعدادات المتجر (${db.settings.storeName})`,
      beforeValue: {
        storeName: prevStoreName,
        enableTax: prevEnableTax,
        enableCreditSales: prevEnableCredit,
      },
      afterValue: {
        storeName: db.settings.storeName,
        enableTax: db.settings.enableTax,
        enableCreditSales: db.settings.enableCreditSales,
      },
    });
  }

  if (body.categories) db.categories = body.categories;
  if (body.products && !supplierOnlyProductApplied) {
    const incomingProds: Product[] = Array.isArray(body.products) ? body.products : [];
    syncCatalogProductsStockInTx(db, actor, incomingProds);
  }
  if (body.shippingRates) db.shippingRates = body.shippingRates;
  if (body.coupons) db.coupons = body.coupons;

  if (body.promotions || body.flashPromotions) {
    const incomingPromos: FlashPromotion[] = Array.isArray(body.promotions)
      ? body.promotions
      : Array.isArray(body.flashPromotions)
        ? body.flashPromotions
        : [];
    const marginCheck = validatePromotionsMarginSafety(incomingPromos, db.products || []);
    if (!marginCheck.ok) {
      throw new CommandError(marginCheck.error, 400, {
        suggestedSafePrice: marginCheck.suggestedSafePrice,
      });
    }
    db.promotions = incomingPromos;
    db.flashPromotions = incomingPromos;
  }

  db.staffAccounts = preservedStaffAccounts;
  return sanitizeStoreDataForRole(db, role) as unknown as Record<string, unknown>;
}
