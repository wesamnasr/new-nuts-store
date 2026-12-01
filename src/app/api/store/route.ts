import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { queryStorefrontDirect } from '@/lib/relational-queries';
import {
  verifyAdminRequest,
  sanitizePublicStoreData,
  sanitizeStoreDataForRole,
  generateAdminToken,
  getResolvedCustomRoles,
  getResolvedRolePermissions,
  hasRolePermission,
} from '@/lib/auth';
import {
  getResolvedPageContent,
  getResolvedReceiptConfig,
  getResolvedThemeConfig,
} from '@/lib/defaults';
import { appendAuditLog } from '@/lib/audit-log';
import { getProductCostForWeight } from '@/lib/pricing';
import { FlashPromotion, Product } from '@/types/store';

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
      computedCost = Math.round((itemsCost + Math.max(0, Number(promo.packagingCost) || 0)) * 100) / 100;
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

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const hasAuthCandidate = Boolean(
    request &&
      (request.headers.get('authorization') ||
        (request.headers.get('cookie') || '').includes('admin_session'))
  );

  if (hasAuthCandidate) {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (auth.isAuthenticated && auth.role) {
      return NextResponse.json(sanitizeStoreDataForRole(db, auth.role), {
        headers: {
          'Cache-Control': 'private, no-store, max-age=0',
          Vary: 'Authorization, Cookie',
        },
      });
    }
  }

  // Public visitors query ONLY categories, products, active coupons & public config directly from Postgres
  // (NEVER loading orders, audit logs, shifts, treasury, VIP members, or staff accounts)
  const publicDb = await queryStorefrontDirect();
  return NextResponse.json(sanitizePublicStoreData(publicDb), {
    headers: {
      'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=300',
      Vary: 'Authorization, Cookie',
    },
  });
}

export async function PUT(request: NextRequest) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح لك بالوصول (401 Unauthorized)' },
        { status: 401 }
      );
    }

    const role = auth.role || 'super_admin';
    if (role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بتعديل بيانات المتجر (403 Forbidden)' },
        { status: 403 }
      );
    }
    if (role === 'accountant' && !auth.customRoleId) {
      return NextResponse.json(
        { error: 'عزل الأدوار: المحاسب بصلاحية مراجعة وتدقيق مالي للقراءة فقط وممنوع من تعديل بيانات المتجر (403 Forbidden)' },
        { status: 403 }
      );
    }
    if (role === 'cashier' && !auth.customRoleId) {
      return NextResponse.json(
        { error: 'عزل الأدوار: الكاشير ينفذ عملياته عبر شاشة الكاشير فقط وممنوع من تعديل قاعدة بيانات المتجر (403 Forbidden)' },
        { status: 403 }
      );
    }

    const body = await request.json();

    return await withDbTransaction(async (db) => {
      // Preserve server-side scrypt staffAccounts so client payloads never overwrite passwordHash
      const preservedStaffAccounts = db.staffAccounts;

      // Non-admin role permission checks for PUT /api/store (respects customRoleId!)
      const hasSettingsPerm =
        role === 'super_admin' ||
        hasRolePermission(role, 'settings', db.settings, auth.customRoleId);
      const hasStorefrontCmsPerm =
        role === 'super_admin' ||
        hasRolePermission(role, 'storefront_cms', db.settings, auth.customRoleId);

      if (role !== 'super_admin' || auth.customRoleId) {
        if (
          (role === 'accountant' || role === 'cashier' || role === 'supplier' || role === 'admin') &&
          body.settings &&
          !hasSettingsPerm &&
          !hasStorefrontCmsPerm
        ) {
          return NextResponse.json(
            {
              error:
                'عزل الأدوار: هذا الدور غير مصرح له بتعديل إعدادات المتجر (403 Forbidden)',
            },
            { status: 403 }
          );
        }

        if (body.rolePermissions || body.staffAccounts) {
          return NextResponse.json(
            {
              error:
                'عزل الأدوار: تعديل صلاحيات وحسابات الموظفين متاح للأدمن فقط (403 Forbidden)',
            },
            { status: 403 }
          );
        }

        if (body.categories && !hasRolePermission(role, 'categories', db.settings, auth.customRoleId)) {
          return NextResponse.json(
            {
              error:
                'عزل الأدوار: هذا الدور غير مصرح له بتعديل الأقسام (403 Forbidden)',
            },
            { status: 403 }
          );
        }

        if (body.shippingRates && !hasRolePermission(role, 'shipping', db.settings, auth.customRoleId)) {
          return NextResponse.json(
            {
              error:
                'عزل الأدوار: هذا الدور غير مصرح له بتعديل أسعار الشحن (403 Forbidden)',
            },
            { status: 403 }
          );
        }

        if (body.coupons && !hasRolePermission(role, 'coupons', db.settings, auth.customRoleId)) {
          return NextResponse.json(
            {
              error:
                'عزل الأدوار: هذا الدور غير مصرح له بتعديل الكوبونات (403 Forbidden)',
            },
            { status: 403 }
          );
        }

        if (
          (body.vipMembers || body.promotions || body.flashPromotions) &&
          !hasRolePermission(role, 'operations', db.settings, auth.customRoleId)
        ) {
          return NextResponse.json(
            {
              error:
                'عزل الأدوار: هذا الدور غير مصرح له بتعديل العمليات أو العروض (403 Forbidden)',
            },
            { status: 403 }
          );
        }

        if (body.orders) {
          return NextResponse.json(
            {
              error:
                'عزل الأدوار: استبدال سجل الطلبات بالكامل محظور لغير المدير العام — استخدم واجهة الطلبات الرسمية (403 Forbidden)',
            },
            { status: 403 }
          );
        }

        if (body.products) {
          const hasFullProductsPerm = hasRolePermission(role, 'products', db.settings, auth.customRoleId);
          const hasSupplyPerm = hasRolePermission(role, 'supply_portal', db.settings, auth.customRoleId);

          if (!hasFullProductsPerm && !hasSupplyPerm) {
            return NextResponse.json(
              {
                error:
                  'عزل الأدوار: هذا الدور غير مصرح له بتعديل بيانات المتجر أو الكتالوج (403 Forbidden)',
              },
              { status: 403 }
            );
          }

          if (!hasFullProductsPerm && hasSupplyPerm) {
            const incomingProducts: Product[] = Array.isArray(body.products) ? body.products : [];
            const existingMap = new Map(db.products.map((p) => [p.id, p]));
            for (const inc of incomingProducts) {
              const existing = existingMap.get(inc.id);
              if (!existing || Number(inc.pricePerKg) !== Number(existing.pricePerKg)) {
                return NextResponse.json(
                  {
                    error:
                      'عزل الأدوار: المورد مصرح له بتحديث تكلفة الجملة والمخزون فقط وليس سعر البيع للجمهور (403 Forbidden)',
                  },
                  { status: 403 }
                );
              }
            }

            db.products = db.products.map((existing) => {
              const updated = incomingProducts.find((p) => p.id === existing.id);
              if (!updated) return existing;
              return {
                ...existing,
                costPerKg:
                  typeof updated.costPerKg === 'number' ? updated.costPerKg : existing.costPerKg,
                packagingCost:
                  typeof updated.packagingCost === 'number'
                    ? updated.packagingCost
                    : existing.packagingCost,
                origin: typeof updated.origin === 'string' ? updated.origin : existing.origin,
                inStock: typeof updated.inStock === 'boolean' ? updated.inStock : existing.inStock,
              };
            });
            delete body.products;
          }
        }
      }

      let rotatedToken: string | null = null;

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
        db.settings = {
          ...db.settings,
          ...safePatch,
        };
        appendAuditLog(db, {
          action: 'settings_update',
          actorUsername: auth.username || 'staff',
          actorDisplayName: auth.displayName || auth.username || 'إدارة المتجر',
          actorRole: role,
          targetType: 'settings',
          summary: `تحديث إعدادات المتجر الإلكتروني (${db.settings.storeName})`,
        });
      } else if (body.settings && hasSettingsPerm) {
        const incomingPageContent = body.settings.pageContent
          ? {
              ...getResolvedPageContent(db.settings),
              ...body.settings.pageContent,
            }
          : getResolvedPageContent(db.settings);

        const incomingThemeConfig = body.settings.themeConfig
          ? {
              ...getResolvedThemeConfig(db.settings),
              ...body.settings.themeConfig,
            }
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
            : body.settings.thermalPaperWidthMm === 58 ||
                body.settings.thermalPaperWidthMm === 80
              ? body.settings.thermalPaperWidthMm
              : incomingReceiptConfig.paperWidthMm;

        const incomingRolePermissions =
          role === 'super_admin' && body.settings.rolePermissions
            ? getResolvedRolePermissions({
                ...db.settings,
                rolePermissions: body.settings.rolePermissions,
              })
            : getResolvedRolePermissions(db.settings);

        const incomingCustomRoles =
          role === 'super_admin' && Array.isArray(body.settings.customRoles)
            ? getResolvedCustomRoles({
                ...db.settings,
                customRoles: body.settings.customRoles,
              })
            : getResolvedCustomRoles(db.settings);

        if (role === 'super_admin' && Array.isArray(body.settings.customRoles) && Array.isArray(db.staffAccounts)) {
          const validCustomRoleIds = new Set(incomingCustomRoles.map((r) => r.id));
          for (const acc of db.staffAccounts) {
            if (acc.customRoleId && !validCustomRoleIds.has(acc.customRoleId)) {
              acc.customRoleId = undefined;
            }
          }
        }

        const newAdminUsername =
          role === 'super_admin' &&
          typeof body.settings.adminUsername === 'string' &&
          body.settings.adminUsername.trim()
            ? body.settings.adminUsername.trim()
            : db.settings.adminUsername || 'admin';

        const newPassword =
          role === 'super_admin' &&
          typeof body.settings.adminPassword === 'string' &&
          body.settings.adminPassword.trim()
            ? body.settings.adminPassword.trim()
            : db.settings.adminPassword || '123456';

        const newSupplierUsername =
          role === 'super_admin' &&
          typeof body.settings.supplierUsername === 'string' &&
          body.settings.supplierUsername.trim()
            ? body.settings.supplierUsername.trim()
            : db.settings.supplierUsername || 'sup';

        const newSupplierPassword =
          role === 'super_admin' &&
          typeof body.settings.supplierPassword === 'string' &&
          body.settings.supplierPassword.trim()
            ? body.settings.supplierPassword.trim()
            : db.settings.supplierPassword || '123456';

        const newCashierUsername =
          role === 'super_admin' &&
          typeof body.settings.cashierUsername === 'string' &&
          body.settings.cashierUsername.trim()
            ? body.settings.cashierUsername.trim()
            : db.settings.cashierUsername || 'cash';

        const newCashierPassword =
          role === 'super_admin' &&
          typeof body.settings.cashierPassword === 'string' &&
          body.settings.cashierPassword.trim()
            ? body.settings.cashierPassword.trim()
            : db.settings.cashierPassword || '123456';

        const newAccountantUsername =
          role === 'super_admin' &&
          typeof body.settings.accountantUsername === 'string' &&
          body.settings.accountantUsername.trim()
            ? body.settings.accountantUsername.trim()
            : db.settings.accountantUsername || 'acc';

        const newAccountantPassword =
          role === 'super_admin' &&
          typeof body.settings.accountantPassword === 'string' &&
          body.settings.accountantPassword.trim()
            ? body.settings.accountantPassword.trim()
            : db.settings.accountantPassword || '123456';

        const newRiderUsername =
          role === 'super_admin' &&
          typeof body.settings.riderUsername === 'string' &&
          body.settings.riderUsername.trim()
            ? body.settings.riderUsername.trim()
            : db.settings.riderUsername || 'rider';

        const newRiderPassword =
          role === 'super_admin' &&
          typeof body.settings.riderPassword === 'string' &&
          body.settings.riderPassword.trim()
            ? body.settings.riderPassword.trim()
            : db.settings.riderPassword || '123456';

        if (role === 'super_admin' && newPassword !== (db.settings.adminPassword || '123456')) {
          rotatedToken = generateAdminToken(newPassword).token;
        }

        const prevStoreName = db.settings.storeName;
        const prevEnableTax = db.settings.enableTax;
        const prevEnableCredit = db.settings.enableCreditSales;

        db.settings = {
          ...db.settings,
          ...body.settings,
          adminUsername: newAdminUsername,
          adminPassword: newPassword,
          supplierUsername: newSupplierUsername,
          supplierPassword: newSupplierPassword,
          cashierUsername: newCashierUsername,
          cashierPassword: newCashierPassword,
          accountantUsername: newAccountantUsername,
          accountantPassword: newAccountantPassword,
          riderUsername: newRiderUsername,
          riderPassword: newRiderPassword,
          pageContent: incomingPageContent,
          themeConfig: incomingThemeConfig,
          receiptConfig: {
            ...incomingReceiptConfig,
            paperWidthMm: resolvedPaperWidthMm,
          },
          thermalPaperWidthMm: resolvedPaperWidthMm,
          rolePermissions: incomingRolePermissions,
          customRoles: incomingCustomRoles,
        };

        appendAuditLog(db, {
          action: 'settings_update',
          actorUsername: auth.username || 'admin',
          actorDisplayName: auth.displayName || auth.username || 'الإدارة',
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
      if (body.categories) {
        db.categories = body.categories;
      }
      if (body.products) {
        const oldPriceMap = new Map(
          (Array.isArray(db.products) ? db.products : []).map((p) => [
            p.id,
            { name: p.name, pricePerKg: p.pricePerKg, unitPrice: p.unitPrice, costPerKg: p.costPerKg },
          ])
        );
        const incomingProds: Product[] = Array.isArray(body.products) ? body.products : [];
        const priceChanges: Array<{ id: string; name: string; from?: number; to?: number }> = [];
        for (const nextP of incomingProds) {
          const prevP = oldPriceMap.get(nextP.id);
          if (
            prevP &&
            (Number(prevP.pricePerKg || 0) !== Number(nextP.pricePerKg || 0) ||
              Number(prevP.unitPrice || 0) !== Number(nextP.unitPrice || 0))
          ) {
            priceChanges.push({
              id: nextP.id,
              name: nextP.name,
              from: prevP.unitPrice || prevP.pricePerKg,
              to: nextP.unitPrice || nextP.pricePerKg,
            });
          }
        }
        db.products = body.products;
        if (priceChanges.length > 0) {
          appendAuditLog(db, {
            action: 'price_change',
            actorUsername: auth.username || 'admin',
            actorDisplayName: auth.displayName || auth.username || 'الإدارة',
            actorRole: role,
            targetType: 'products',
            targetId: priceChanges[0].id,
            summary: `تعديل أسعار البيع لعدد (${priceChanges.length}) صنف — منها «${priceChanges[0].name}» (${priceChanges[0].from} ← ${priceChanges[0].to} ج.م)`,
            afterValue: priceChanges.slice(0, 10),
          });
        } else {
          appendAuditLog(db, {
            action: 'product_update',
            actorUsername: auth.username || 'admin',
            actorDisplayName: auth.displayName || auth.username || 'الإدارة',
            actorRole: role,
            targetType: 'products',
            summary: `تحديث كتالوج المنتجات (إجمالي ${incomingProds.length} صنف)`,
          });
        }
      }
      if (body.shippingRates) {
        db.shippingRates = body.shippingRates;
      }
      if (body.coupons) {
        db.coupons = body.coupons;
      }
      if (body.orders) {
        db.orders = body.orders;
      }
      if (body.vipMembers) {
        db.vipMembers = body.vipMembers;
      }
      if (body.promotions || body.flashPromotions) {
        const incomingPromos: FlashPromotion[] = Array.isArray(body.promotions)
          ? body.promotions
          : Array.isArray(body.flashPromotions)
            ? body.flashPromotions
            : [];
        const marginCheck = validatePromotionsMarginSafety(incomingPromos, db.products || []);
        if (!marginCheck.ok) {
          return NextResponse.json(
            {
              error: marginCheck.error,
              suggestedSafePrice: marginCheck.suggestedSafePrice,
            },
            { status: 400 }
          );
        }
        db.promotions = incomingPromos;
        db.flashPromotions = incomingPromos;
      }

      db.staffAccounts = preservedStaffAccounts;

      // Refresh ISR product, catalog, and homepage caches immediately after Admin edits
      try {
        revalidatePath('/', 'layout');
        revalidatePath('/shop');
        revalidatePath('/product/[slug]', 'page');
      } catch {
        // Ignore revalidate errors outside Next request lifecycle
      }

      const response = NextResponse.json(sanitizeStoreDataForRole(db, role));

      if (rotatedToken) {
        response.headers.set('x-new-admin-token', rotatedToken);
        response.cookies.set({
          name: 'admin_session',
          value: rotatedToken,
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: 24 * 60 * 60,
        });
      }

      return response;
    });
  } catch (error) {
    console.error('Error updating store:', error);
    return NextResponse.json({ error: 'فشل تحديث بيانات المتجر' }, { status: 500 });
  }
}
