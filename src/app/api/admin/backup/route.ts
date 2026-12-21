import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { queryFullBackupSnapshotDirect } from '@/lib/relational-queries';
import { verifyAdminRequest } from '@/lib/auth';
import { appendAuditLog } from '@/lib/audit-log';
import { stripPrototypePollutionKeys } from '@/lib/security';
import { DatabaseSchema, StoreSettings } from '@/types/store';

export const dynamic = 'force-dynamic';

function verifyDesktopBackupSecret(provided: string | null, expected: string | undefined): boolean {
  const a = (provided || '').trim();
  const b = (expected || '').trim();
  if (a.length < 24 || b.length < 24) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * GET /api/admin/backup
 * Downloads a complete redacted JSON snapshot assembled directly from all relational tables.
 * Authorized ONLY via:
 *  1) Active `super_admin` session, OR
 *  2) Dedicated Desktop Auto-Backup Secret (`x-desktop-backup-secret`) verified via constant-time comparison
 *     (keeps cashier accounts 100% isolated from financial/cost data while allowing local PC 30-day backups).
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const configuredSecret =
      (process.env.DESKTOP_BACKUP_SECRET || '').trim() ||
      (db.settings?.desktopBackupSecret || '').trim();
    const providedSecret = request.headers.get('x-desktop-backup-secret');
    const isDesktopSecretValid = verifyDesktopBackupSecret(providedSecret, configuredSecret);

    let actorUsername = 'desktop_auto_backup';
    let actorDisplayName = 'النسخ الاحتياطي التلقائي (جهاز الديسكتوب)';

    if (!isDesktopSecretValid) {
      const auth = verifyAdminRequest(request, ['super_admin', 'admin']);
      if (!auth.isAuthenticated) {
        return NextResponse.json(
          { error: auth.error || 'غير مصرح بالوصول — يتطلب صلاحية المدير العام أو رمز النسخ الاحتياطي المعتمد' },
          { status: auth.statusCode || 401 }
        );
      }
      actorUsername = auth.username || 'admin';
      actorDisplayName = auth.displayName || auth.username || 'المدير العام';
    }

    const exportedAt = new Date().toISOString();
    const dateSlug = exportedAt.split('T')[0];

    await withDbTransaction(async (liveDb) => {
      appendAuditLog(liveDb, {
        action: 'system_backup',
        actorUsername,
        actorDisplayName,
        actorRole: 'super_admin',
        targetType: 'database',
        summary: `${
          isDesktopSecretValid
            ? 'سحب نسخة احتياطية محلية تلقائية لجهاز الكاشير'
            : 'تصدير نسخة احتياطية كاملة للنظام'
        } (${liveDb.products.length} صنف • ${liveDb.orders.length} طلب)`,
      });
    });

    const latestDb = await queryFullBackupSnapshotDirect();
    const safeSettings = { ...latestDb.settings };
    delete safeSettings.adminPassword;
    delete safeSettings.supplierPassword;
    delete safeSettings.cashierPassword;
    delete safeSettings.accountantPassword;
    delete safeSettings.riderPassword;
    delete (safeSettings as Record<string, unknown>).customerPassword;
    delete safeSettings.managerPin;
    delete safeSettings.telegramBotToken;
    delete safeSettings.whatsappApiKey;
    delete safeSettings.desktopBackupSecret;
    delete safeSettings.metaCapiAccessToken;

    const redactedDb = {
      ...latestDb,
      settings: safeSettings,
      staffAccounts: (latestDb.staffAccounts || []).map((acc) => {
        const copy = { ...acc };
        delete (copy as any).passwordHash;
        return copy;
      }),
      vipMembers: (latestDb.vipMembers || []).map((m) => {
        const copy = { ...m };
        delete copy.pinHash;
        return copy;
      }),
    };

    const payload = {
      backupVersion: 3,
      storageEngine: 'direct_relational',
      redactedSecrets: true,
      exportedAt,
      data: redactedDb,
    };

    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="hafsa-roastery-backup-${dateSlug}.json"`,
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (error: any) {
    console.error('GET /api/admin/backup error:', error);
    return NextResponse.json(
      { error: 'فشل تصدير النسخة الاحتياطية، يرجى المحاولة لاحقاً' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/backup
 * Super Admin ONLY: inspect, generate/rotate, or revoke the dedicated Desktop PC Auto-Backup Secret.
 */
export async function PATCH(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request, ['super_admin']);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: auth.error || 'غير مصرح بالوصول — إدارة رمز النسخ الاحتياطي مخصصة للمدير العام فقط' },
        { status: auth.statusCode || 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || 'get_secret_status');
    const envOverrideActive = Boolean((process.env.DESKTOP_BACKUP_SECRET || '').trim().length >= 24);

    if (action === 'get_secret_status') {
      const activeSecret =
        (process.env.DESKTOP_BACKUP_SECRET || '').trim() ||
        (db.settings?.desktopBackupSecret || '').trim();
      return NextResponse.json({
        success: true,
        configured: activeSecret.length >= 24,
        envOverrideActive,
        maskedPreview:
          activeSecret.length >= 12
            ? `${activeSecret.slice(0, 6)}••••••••${activeSecret.slice(-4)}`
            : null,
      });
    }

    if (action === 'rotate_secret') {
      const nextSecret = `HFSB-${crypto.randomBytes(24).toString('hex')}`;
      await withDbTransaction(async (liveDb) => {
        liveDb.settings = {
          ...liveDb.settings,
          desktopBackupSecret: nextSecret,
        };
        appendAuditLog(liveDb, {
          action: 'settings_update',
          actorUsername: auth.username || 'admin',
          actorDisplayName: auth.displayName || auth.username || 'المدير العام',
          actorRole: 'super_admin',
          targetType: 'settings',
          targetId: 'desktopBackupSecret',
          summary: 'توليد / تدوير رمز النسخ الاحتياطي التلقائي لجهاز الديسكتوب',
        });
      });

      return NextResponse.json({
        success: true,
        configured: true,
        envOverrideActive,
        secret: nextSecret,
        maskedPreview: `${nextSecret.slice(0, 6)}••••••••${nextSecret.slice(-4)}`,
        message: 'تم توليد رمز النسخ الاحتياطي بنجاح — انسخه وضعه في إعدادات برنامج الديسكتوب بالمحل',
      });
    }

    if (action === 'revoke_secret') {
      await withDbTransaction(async (liveDb) => {
        const nextSettings = { ...liveDb.settings };
        delete nextSettings.desktopBackupSecret;
        liveDb.settings = nextSettings;
        appendAuditLog(liveDb, {
          action: 'settings_update',
          actorUsername: auth.username || 'admin',
          actorDisplayName: auth.displayName || auth.username || 'المدير العام',
          actorRole: 'super_admin',
          targetType: 'settings',
          targetId: 'desktopBackupSecret',
          summary: 'إلغاء وإيقاف رمز النسخ الاحتياطي التلقائي لجهاز الديسكتوب',
        });
      });

      return NextResponse.json({
        success: true,
        configured: envOverrideActive,
        envOverrideActive,
        maskedPreview: null,
        message: 'تم إلغاء رمز النسخ الاحتياطي التلقائي بنجاح',
      });
    }

    return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 });
  } catch (error: any) {
    console.error('PATCH /api/admin/backup error:', error);
    return NextResponse.json(
      { error: 'فشل تحديث رمز النسخ الاحتياطي' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/backup
 * Validates and restores a full JSON snapshot into the operational database
 * while protecting active super_admin credentials from accidental lockout.
 */
export async function POST(request: NextRequest) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request, ['super_admin']);
    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: auth.error || 'غير مصرح بالوصول — يتطلب صلاحية المدير العام لاستعادة النسخة الاحتياطية' },
        { status: auth.statusCode || 401 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      return NextResponse.json(
        { error: 'ملف النسخة الاحتياطية غير صالح (JSON تالف أو فارغ)' },
        { status: 400 }
      );
    }

    const sanitizedBody = stripPrototypePollutionKeys(rawBody);
    const candidate: Partial<DatabaseSchema> =
      sanitizedBody.data && typeof sanitizedBody.data === 'object' ? sanitizedBody.data : sanitizedBody;

    if (
      !candidate.settings ||
      typeof candidate.settings !== 'object' ||
      !Array.isArray(candidate.products) ||
      !Array.isArray(candidate.categories)
    ) {
      return NextResponse.json(
        { error: 'بنية ملف النسخة الاحتياطية غير مكتملة (يلزم وجود الإعدادات والأقسام والمنتجات)' },
        { status: 400 }
      );
    }

    const summaryStats = await withDbTransaction(async (db) => {
      // Preserve existing live credentials, secrets & hashes when restoring a redacted backup
      // (Never re-inject plaintext password keys into settings — scrypt staffAccounts is the sole auth source)
      const existingSettings = db.settings;
      const incomingSettings: Partial<StoreSettings> = candidate.settings || {};
      const safeAdminUsername =
        incomingSettings.adminUsername?.trim() || existingSettings.adminUsername || 'admin';

      const mergedSettings: StoreSettings = {
        ...existingSettings,
        ...incomingSettings,
        adminUsername: safeAdminUsername,
        managerPin: incomingSettings.managerPin?.trim() || existingSettings.managerPin,
        telegramBotToken:
          incomingSettings.telegramBotToken?.trim() || existingSettings.telegramBotToken,
        whatsappApiKey:
          incomingSettings.whatsappApiKey?.trim() || existingSettings.whatsappApiKey,
        desktopBackupSecret:
          incomingSettings.desktopBackupSecret?.trim() || existingSettings.desktopBackupSecret,
        metaCapiAccessToken:
          incomingSettings.metaCapiAccessToken?.trim() || existingSettings.metaCapiAccessToken,
        deletedSyncIds: incomingSettings.deletedSyncIds || {},
        lastTransactionsResetAt: incomingSettings.lastTransactionsResetAt || '',
      };
      delete mergedSettings.adminPassword;
      delete mergedSettings.supplierPassword;
      delete mergedSettings.cashierPassword;
      delete mergedSettings.accountantPassword;
      delete mergedSettings.riderPassword;
      db.settings = mergedSettings;
      db.categories = candidate.categories || [];
      db.products = candidate.products || [];
      if (Array.isArray(candidate.shippingRates)) db.shippingRates = candidate.shippingRates;
      if (Array.isArray(candidate.coupons)) db.coupons = candidate.coupons;
      if (Array.isArray(candidate.orders)) db.orders = candidate.orders;
      if (Array.isArray(candidate.vipMembers)) {
        const existingPinByPhone = new Map(
          (db.vipMembers || []).filter((m) => m.pinHash).map((m) => [m.phone, m.pinHash])
        );
        db.vipMembers = candidate.vipMembers.map((m) => ({
          ...m,
          pinHash: m.pinHash || existingPinByPhone.get(m.phone),
        }));
      }
      if (Array.isArray(candidate.promotions)) db.promotions = candidate.promotions;
      if (Array.isArray(candidate.flashPromotions)) db.flashPromotions = candidate.flashPromotions;
      if (Array.isArray(candidate.posShifts)) db.posShifts = candidate.posShifts;
      if (Array.isArray(candidate.posExpenses)) db.posExpenses = candidate.posExpenses;
      if (Array.isArray(candidate.posReturns)) db.posReturns = candidate.posReturns;
      if (Array.isArray(candidate.supplyInvoices)) db.supplyInvoices = candidate.supplyInvoices;
      if (Array.isArray(candidate.supplierPayments)) db.supplierPayments = candidate.supplierPayments;
      if (Array.isArray(candidate.supplyReturns)) db.supplyReturns = candidate.supplyReturns;
      if (Array.isArray(candidate.treasuryTransactions)) {
        db.treasuryTransactions = candidate.treasuryTransactions;
      }
      if (Array.isArray(candidate.inventoryAdjustments)) {
        db.inventoryAdjustments = candidate.inventoryAdjustments;
      }
      if (Array.isArray(candidate.staffAccounts) && candidate.staffAccounts.length > 0) {
        const existingHashByKey = new Map<string, string>();
        for (const s of db.staffAccounts || []) {
          if (s.passwordHash) {
            existingHashByKey.set(s.id, s.passwordHash);
            existingHashByKey.set(s.username.toLowerCase(), s.passwordHash);
          }
        }
        const mergedStaff = candidate.staffAccounts
          .map((s) => ({
            ...s,
            passwordHash:
              s.passwordHash ||
              existingHashByKey.get(s.id) ||
              existingHashByKey.get((s.username || '').toLowerCase()) ||
              '',
          }))
          .filter((s) => Boolean(s.passwordHash));
        if (mergedStaff.length > 0) {
          db.staffAccounts = mergedStaff;
        }
      }
      if (Array.isArray(candidate.warehouses)) db.warehouses = candidate.warehouses;
      if (Array.isArray(candidate.warehouseTransfers)) db.warehouseTransfers = candidate.warehouseTransfers;
      if (Array.isArray(candidate.bomRecipes)) db.bomRecipes = candidate.bomRecipes;
      if (Array.isArray(candidate.prepMethods)) db.prepMethods = candidate.prepMethods;
      if (Array.isArray(candidate.productAddons)) db.productAddons = candidate.productAddons;
      if (Array.isArray(candidate.deliveryCompanies)) db.deliveryCompanies = candidate.deliveryCompanies;
      if (Array.isArray(candidate.suppliers)) db.suppliers = candidate.suppliers;
      if (Array.isArray(candidate.employees)) db.employees = candidate.employees;
      if (Array.isArray(candidate.diningHalls)) db.diningHalls = candidate.diningHalls;
      if (Array.isArray(candidate.expenseCategories)) db.expenseCategories = candidate.expenseCategories;
      if (Array.isArray(candidate.partnerWithdrawals)) db.partnerWithdrawals = candidate.partnerWithdrawals;
      if (Array.isArray(candidate.roastingBatches)) db.roastingBatches = candidate.roastingBatches;
      if (Array.isArray(candidate.journalEntries)) db.journalEntries = candidate.journalEntries;
      if (Array.isArray(candidate.stockMovements)) db.stockMovements = candidate.stockMovements;
      if (Array.isArray(candidate.inventoryBatches)) db.inventoryBatches = candidate.inventoryBatches;
      if (Array.isArray(candidate.auditLogs)) db.auditLogs = candidate.auditLogs;
      if (candidate.sequences && typeof candidate.sequences === 'object') {
        db.sequences = candidate.sequences;
      }
      if (candidate.idempotencyKeys && typeof candidate.idempotencyKeys === 'object') {
        db.idempotencyKeys = candidate.idempotencyKeys;
      }

      appendAuditLog(db, {
        action: 'system_restore',
        actorUsername: auth.username || 'admin',
        actorDisplayName: auth.displayName || auth.username || 'المدير العام',
        actorRole: 'super_admin',
        targetType: 'database',
        summary: `استعادة نسخة احتياطية كاملة (${db.products.length} صنف • ${db.orders.length} طلب • ${(db.posShifts || []).length} وردية)`,
      });

      return {
        productsCount: db.products.length,
        categoriesCount: db.categories.length,
        ordersCount: db.orders.length,
        shiftsCount: (db.posShifts || []).length,
      };
    });

    return NextResponse.json({
      success: true,
      restored: summaryStats,
      message: 'تمت استعادة النسخة الاحتياطية الكاملة بنجاح',
    });
  } catch (error: any) {
    console.error('POST /api/admin/backup error:', error);
    return NextResponse.json(
      { error: 'تعذر استعادة النسخة الاحتياطية، يرجى التحقق من سلامة الملف والمحاولة مجدداً' },
      { status: 500 }
    );
  }
}
