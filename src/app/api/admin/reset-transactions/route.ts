import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest, verifyPasswordConstantTime } from '@/lib/auth';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { DatabaseSchema } from '@/types/store';
import { sendRawTelegramMessage, escapeTelegramHtml } from '@/lib/telegram';
import { resolveTelegramRuntimeConfig } from '@/lib/notification-config';
import { parseRecipientList } from '@/core/domain/order-notification-formatter';
import { appendAuditLog } from '@/lib/audit-log';
import { verifySameOriginCsrf } from '@/lib/security';

export const dynamic = 'force-dynamic';

export interface ResetTransactionsRequestPayload {
  confirmationText: string;
  password?: string;
  clearOrders?: boolean;
  clearShifts?: boolean;
  clearExpenses?: boolean;
  clearSupplyInvoices?: boolean;
  clearVipMembers?: boolean;
  clearTreasury?: boolean;
  resetStockToZero?: boolean;
  clearCatalog?: boolean;
}

export async function POST(request: NextRequest) {
  const csrf = verifySameOriginCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  // 1. Hydrate DB on cold start & enforce Super Admin ONLY
  const initialDb = await getDbAsync();
  const auth = verifyAdminRequest(request, ['super_admin']);
  if (!auth.isAuthenticated) {
    return NextResponse.json(
      { error: auth.error || 'غير مصرح - يلزم تسجيل الدخول كمدير عام' },
      { status: auth.statusCode || 401 }
    );
  }

  try {
    const body: ResetTransactionsRequestPayload = await request.json().catch(() => ({}));
    const rawConfirmation = typeof body.confirmationText === 'string' ? body.confirmationText.trim() : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    // 2. Strict Confirmation Text Guard
    const validConfirmations = [
      'تصفير البرنامج للبدء من جديد',
      'تصفير العمليات التجريبية',
      'CONFIRM_PURGE_TEST_DATA',
      'CONFIRM_RESET',
    ];

    if (!validConfirmations.includes(rawConfirmation)) {
      return NextResponse.json(
        {
          error:
            'نص التأكيد غير صحيح. يرجى كتابة «تصفير البرنامج للبدء من جديد» للمتابعة وحماية النظام من الحذف غير المقصود.',
          requiredConfirmation: 'تصفير البرنامج للبدء من جديد',
        },
        { status: 400 }
      );
    }

    // 3. Mandatory Super-Admin Password Verification (Constant-Time scrypt)
    if (!rawPassword.trim()) {
      return NextResponse.json(
        { error: 'يرجى إدخال كلمة سر المدير العام لتأكيد تصفير البرنامج للبدء من جديد.' },
        { status: 403 }
      );
    }
    const staffList = Array.isArray(initialDb.staffAccounts) ? initialDb.staffAccounts : [];
    const liveSuperAdmin =
      staffList.find((acc) => auth.staffId && acc.id === auth.staffId) ||
      staffList.find(
        (acc) => auth.username && acc.username.trim().toLowerCase() === auth.username.trim().toLowerCase()
      );
    const passwordMatches = Boolean(
      liveSuperAdmin &&
        liveSuperAdmin.active !== false &&
        verifyPasswordConstantTime(rawPassword, liveSuperAdmin.passwordHash)
    );
    if (!passwordMatches) {
      return NextResponse.json(
        { error: 'كلمة سر المدير العام غير صحيحة — تم إلغاء عملية التصفير لحماية البيانات.' },
        { status: 403 }
      );
    }

    const clearOrders = body.clearOrders !== false;
    const clearShifts = body.clearShifts !== false;
    const clearExpenses = body.clearExpenses !== false;
    const clearSupplyInvoices = body.clearSupplyInvoices !== false;
    const clearVipMembers = body.clearVipMembers !== false;
    const clearTreasury = body.clearTreasury !== false;
    const resetStockToZero = body.resetStockToZero === true;
    const clearCatalog = body.clearCatalog === true;

    // 4. Atomic Database Purge Transaction (Neon Postgres + Local State)
    const outcome = await withDbTransaction(async (db: DatabaseSchema) => {
      const countsBefore = {
        orders: Array.isArray(db.orders) ? db.orders.length : 0,
        posReturns: Array.isArray(db.posReturns) ? db.posReturns.length : 0,
        posShifts: Array.isArray(db.posShifts) ? db.posShifts.length : 0,
        posExpenses: Array.isArray(db.posExpenses) ? db.posExpenses.length : 0,
        supplyInvoices: Array.isArray(db.supplyInvoices) ? db.supplyInvoices.length : 0,
        supplyReturns: Array.isArray(db.supplyReturns) ? db.supplyReturns.length : 0,
        vipMembers: Array.isArray(db.vipMembers) ? db.vipMembers.length : 0,
        treasuryTransactions: Array.isArray(db.treasuryTransactions)
          ? db.treasuryTransactions.length
          : 0,
        journalEntries: Array.isArray(db.journalEntries) ? db.journalEntries.length : 0,
      };

      if (clearOrders) {
        db.orders = [];
        db.posReturns = [];
        if (Array.isArray(db.coupons)) {
          db.coupons = db.coupons.map((c) => ({ ...c, usedCount: 0 }));
        }
      }
      if (clearShifts) {
        db.posShifts = [];
      }
      if (clearExpenses) {
        db.posExpenses = [];
      }
      if (clearSupplyInvoices) {
        db.supplyInvoices = [];
        db.supplierPayments = [];
        db.supplyReturns = [];
      }
      if (clearVipMembers) {
        db.vipMembers = [];
      }
      if (clearTreasury) {
        db.treasuryTransactions = [];
      }
      if (clearCatalog) {
        db.products = [];
        db.categories = [];
        db.promotions = [];
        db.flashPromotions = [];
        db.coupons = [];
        db.bomRecipes = [];
        db.isSeeded = true;
      } else if (resetStockToZero && Array.isArray(db.products)) {
        db.products = db.products.map((p) => ({
          ...p,
          stockKg: 0,
          inStock: false,
          warehouseStocks: {},
        }));
      }
      db.isSeeded = true;
      db.inventoryAdjustments = [];
      db.roastingBatches = [];
      db.partnerWithdrawals = [];
      db.warehouseTransfers = [];
      db.journalEntries = [];
      db.stockMovements = [];
      db.inventoryBatches = [];
      db.sequences = {};
      db.idempotencyKeys = {};
      if (db.settings) {
        db.settings.lastTransactionsResetAt = new Date().toISOString();
        db.settings.deletedSyncIds = {};
      }

      appendAuditLog(db, {
        action: 'system_reset',
        actorUsername: auth.username || 'admin',
        actorDisplayName: auth.displayName || auth.username || 'المدير العام',
        actorRole: auth.role || 'super_admin',
        targetType: 'database',
        summary: `تصفير البرنامج للبدء من جديد بكلمة السر (فواتير مبيعات: ${countsBefore.orders}، مرتجعات: ${countsBefore.posReturns}، توريد: ${countsBefore.supplyInvoices}، ورديات: ${countsBefore.posShifts})`,
        beforeValue: countsBefore,
      });

      // Catalog & System Integrity Assertion: Ensure core entities were NOT compromised
      if (!Array.isArray(db.products) || db.products.length === 0) {
        throw new Error('فشل التحقق من سلامة النظام: لا يمكن تصفير الكتالوج الرئيسي');
      }
      if (!Array.isArray(db.categories) || db.categories.length === 0) {
        throw new Error('فشل التحقق من سلامة النظام: لا يمكن تصفير الأقسام الرئيسية');
      }
      if (!Array.isArray(db.staffAccounts) || db.staffAccounts.length === 0) {
        throw new Error('فشل التحقق من سلامة النظام: حسابات الموظفين يجب أن تبقى سليمة 100%');
      }

      return {
        purged: countsBefore,
        preserved: {
          productsCount: db.products.length,
          categoriesCount: db.categories.length,
          staffAccountsCount: db.staffAccounts.length,
          couponsCount: Array.isArray(db.coupons) ? db.coupons.length : 0,
          shippingRatesCount: Array.isArray(db.shippingRates) ? db.shippingRates.length : 0,
        },
        settings: db.settings,
      };
    });

    const nowIso = new Date().toISOString();
    const adminDisplayName = auth.displayName || auth.username || 'المدير العام';

    // 4. Instant Telegram Security Notification Dispatch (strictly from server env)
    const tgCfg = resolveTelegramRuntimeConfig();
    const adminChatIds = parseRecipientList(tgCfg.chatId);
    if (tgCfg.enabled && tgCfg.botToken && adminChatIds.length > 0) {
      const storeName = outcome.settings?.storeName || 'محمصة حفصة للبن والمكسرات';
      const cityName = outcome.settings?.cityName || 'الفرع الرئيسي';
      const telegramHtml = `🛡️ <b>تنبيه أمني عاجل — تصفير العمليات وتجهيز الافتتاح</b>
🏬 <b>المتجر:</b> ${escapeTelegramHtml(storeName)} — ${escapeTelegramHtml(cityName)}
👤 <b>المنفذ:</b> ${escapeTelegramHtml(adminDisplayName)} (صلاحية: المدير العام)
━━━━━━━━━━━━━━━━━━━━
🗑️ <b>البيانات التي تم تصفيرها بنجاح:</b>
  • الطلبات المحذوفة: <b>${outcome.purged.orders}</b> طلب
  • الورديات المصفرة: <b>${outcome.purged.posShifts}</b> وردية
  • المصروفات المصفرة: <b>${outcome.purged.posExpenses}</b> مصروف
  • فواتير التوريد: <b>${outcome.purged.supplyInvoices}</b> فاتورة
  • أعضاء VIP التجريبيين: <b>${outcome.purged.vipMembers}</b> عضو
━━━━━━━━━━━━━━━━━━━━
📦 <b>البيانات المحمية 100%:</b>
  • الكتالوج: <b>${outcome.preserved.productsCount}</b> منتج
  • حسابات الموظفين: <b>${outcome.preserved.staffAccountsCount}</b> حساب نشط
⏰ <b>التوقيت:</b> ${new Date().toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' })}`;

      Promise.allSettled(
        adminChatIds.map((cid) => sendRawTelegramMessage(tgCfg.botToken, cid, telegramHtml))
      ).catch((err) => console.error('Failed to dispatch reset alert to Telegram:', err));
    }

    return NextResponse.json({
      success: true,
      message:
        'تم تصفير العمليات التجريبية وتجهيز الفرع للافتتاح الرسمي بنجاح مع الحفاظ التام على الكتالوج والإعدادات وحسابات الموظفين.',
      purged: outcome.purged,
      preserved: outcome.preserved,
      executedBy: adminDisplayName,
      timestamp: nowIso,
    });
  } catch (error: any) {
    console.error('Pre-launch reset transactions error:', error);
    return NextResponse.json(
      { error: 'حدث خطأ داخلي أثناء معالجة تصفير العمليات' },
      { status: 500 }
    );
  }
}
