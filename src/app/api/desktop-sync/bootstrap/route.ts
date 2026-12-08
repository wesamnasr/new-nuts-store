import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { normalizeAdminRole, verifyAdminRequest } from '@/lib/auth';
import { verifyPasswordConstantTime } from '@/lib/password-hash';
import { queryFullBackupSnapshotDirect } from '@/lib/relational-queries';
import { appendAuditLog } from '@/lib/audit-log';
import {
  resolveConfiguredSyncSecret,
  verifyDesktopSyncSecret,
} from '@/core/commands/desktop-sync.helper';

export const dynamic = 'force-dynamic';

/**
 * POST /api/desktop-sync/bootstrap
 * One-click First-Run Activation & Disaster Recovery for the Shop Desktop Hub.
 * Authenticates via:
 *  1) `super_admin` username + password right from the Activation Wizard, OR
 *  2) Existing `x-desktop-sync-secret`, OR
 *  3) Active `super_admin` session cookie/token.
 *
 * Returns the complete live Neon snapshot (INCLUDING active `staffAccounts` scrypt password hashes
 * so every cashier/accountant/admin can log in 100% offline from minute one!) and automatically
 * provisions/returns a permanent `pairingSecret` so zero manual token copy-pasting is needed.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const db = await getDbAsync();
    const configuredSecret = resolveConfiguredSyncSecret(db);
    const providedSecret =
      request.headers.get('x-desktop-sync-secret') ||
      request.headers.get('x-desktop-backup-secret') ||
      (typeof body.syncSecret === 'string' ? body.syncSecret : '');

    let actorUsername = '';
    let actorDisplayName = '';
    let authorized = false;

    if (verifyDesktopSyncSecret(providedSecret, configuredSecret)) {
      authorized = true;
      actorUsername = 'desktop_hub_pairing';
      actorDisplayName = 'جهاز المحل (تفعيل بمفتاح المزامنة)';
    }

    if (!authorized && typeof body.username === 'string' && typeof body.password === 'string') {
      const cleanUser = body.username.trim().toLowerCase();
      const cleanPass = body.password.trim();
      const matched = (db.staffAccounts || []).find(
        (acc) =>
          acc.active !== false &&
          (acc.role === 'super_admin' || acc.role === 'admin') &&
          String(acc.username || '').trim().toLowerCase() === cleanUser
      );
      if (matched && verifyPasswordConstantTime(cleanPass, matched.passwordHash)) {
        authorized = true;
        actorUsername = matched.username;
        actorDisplayName = matched.displayName || matched.username;
      }
    }

    if (!authorized) {
      const auth = verifyAdminRequest(request, ['super_admin', 'admin']);
      if (auth.isAuthenticated) {
        authorized = true;
        actorUsername = auth.username || 'admin';
        actorDisplayName = auth.displayName || auth.username || 'المدير العام';
      }
    }

    if (!authorized) {
      return NextResponse.json(
        { error: 'بيانات الدخول غير صحيحة — يرجى إدخال حساب المدير العام أو مفتاح المزامنة الصحيح' },
        { status: 401 }
      );
    }

    // Ensure a strong permanent pairing secret exists on Cloud so Desktop syncs seamlessly in background
    let pairingSecret = configuredSecret;
    const nowIso = new Date().toISOString();

    await withDbTransaction((liveDb) => {
      const currentSecret = resolveConfiguredSyncSecret(liveDb);
      if (currentSecret.length >= 24) {
        pairingSecret = currentSecret;
      } else {
        pairingSecret = `HFSB-${crypto.randomBytes(24).toString('hex')}`;
        liveDb.settings = {
          ...liveDb.settings,
          desktopBackupSecret: pairingSecret,
        };
      }
      liveDb.settings = {
        ...liveDb.settings,
        desktopHubPairedAt: liveDb.settings?.desktopHubPairedAt || nowIso,
        lastDesktopSyncAt: nowIso,
      };
      appendAuditLog(liveDb, {
        action: 'system_backup',
        actorUsername,
        actorDisplayName,
        actorRole: 'super_admin',
        targetType: 'database',
        summary: `تفعيل وربط جهاز المحل (Local-First Hub) وسحب النسخة الحية (${liveDb.products.length} صنف • ${liveDb.orders.length} طلب)`,
      });
    });

    const fullSnapshot = await queryFullBackupSnapshotDirect();

    return NextResponse.json(
      {
        ok: true,
        bootstrappedAt: nowIso,
        pairingSecret,
        counts: {
          products: fullSnapshot.products?.length || 0,
          categories: fullSnapshot.categories?.length || 0,
          orders: fullSnapshot.orders?.length || 0,
          staffAccounts: fullSnapshot.staffAccounts?.length || 0,
        },
        snapshot: fullSnapshot,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('POST /api/desktop-sync/bootstrap error:', error);
    return NextResponse.json(
      { error: 'تعذر سحب نسخة التفعيل من السحابة — تأكد من الاتصال بالإنترنت وأعد المحاولة' },
      { status: 500 }
    );
  }
}
