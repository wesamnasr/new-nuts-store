import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/auth';
import { stripPrototypePollutionKeys } from '@/lib/security';
import {
  applyDesktopPushBatchToCloud,
  buildCloudPullPayloadForDesktop,
  DesktopPushPayload,
  isDesktopHubVersionSupported,
  MIN_SUPPORTED_DESKTOP_HUB_VERSION,
  resolveConfiguredSyncSecret,
  verifyDesktopSyncSecret,
} from '@/core/commands/desktop-sync.helper';

export const dynamic = 'force-dynamic';

async function authorizeCloudSyncRequest(request: NextRequest): Promise<
  | { ok: true; actor: string }
  | { ok: false; status: number; error: string }
> {
  const db = await getDbAsync();
  const configuredSecret = resolveConfiguredSyncSecret(db);
  const providedSecret =
    request.headers.get('x-desktop-sync-secret') ||
    request.headers.get('x-desktop-backup-secret');

  if (verifyDesktopSyncSecret(providedSecret, configuredSecret)) {
    return { ok: true, actor: 'desktop_hub_sync' };
  }

  const auth = verifyAdminRequest(request, ['super_admin', 'admin']);
  if (auth.isAuthenticated) {
    return { ok: true, actor: auth.username || 'admin' };
  }

  return {
    ok: false,
    status: 401,
    error: 'غير مصرح — يرجى ربط جهاز الديسكتوب برمز المزامنة أو تسجيل الدخول كمدير عام',
  };
}

export async function HEAD() {
  return new Response(null, {
    status: 200,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}

/**
 * GET /api/desktop-sync
 * Cloud -> Desktop pull: returns incoming online orders, upsells, reviews, VIP signups & CMS updates.
 */
export async function GET(request: NextRequest) {
  try {
    const authRes = await authorizeCloudSyncRequest(request);
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: authRes.status });
    }

    const url = new URL(request.url);
    if (url.searchParams.get('ping') === '1') {
      return NextResponse.json(
        { ok: true, serverNow: new Date().toISOString() },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const since = url.searchParams.get('since') || undefined;
    const cloudDb = await getDbAsync();
    const pullPayload = buildCloudPullPayloadForDesktop(cloudDb, since);

    return NextResponse.json(
      { ok: true, ...pullPayload },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET /api/desktop-sync error:', error);
    return NextResponse.json(
      { error: 'تعذر سحب تحديثات المتجر الإلكتروني من السحابة' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/desktop-sync
 * Desktop -> Cloud push: atomically merges reconciled shop catalog, POS sales/returns,
 * shifts, supply, stocktake, treasury & GL into Neon PostgreSQL while preserving any
 * in-flight online orders and newer Mobile CMS edits.
 */
export async function POST(request: NextRequest) {
  try {
    const authRes = await authorizeCloudSyncRequest(request);
    if (!authRes.ok) {
      return NextResponse.json({ error: authRes.error }, { status: authRes.status });
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      return NextResponse.json({ error: 'حزمة المزامنة غير صالحة (JSON تالف)' }, { status: 400 });
    }

    const sanitized = stripPrototypePollutionKeys(rawBody) as Partial<DesktopPushPayload>;
    if (!isDesktopHubVersionSupported(sanitized.hubVersion)) {
      return NextResponse.json(
        {
          error: `تم إيقاف الرفع من إصدار الديسك توب القديم (${sanitized.hubVersion || 'غير معروف'}) لحماية بيانات السحابة والمستخدمين — يرجى تثبيت تحديث الديسك توب الجديد (v${MIN_SUPPORTED_DESKTOP_HUB_VERSION}) أولاً.`,
          upgradeRequired: true,
          minHubVersion: MIN_SUPPORTED_DESKTOP_HUB_VERSION,
        },
        { status: 426 }
      );
    }
    if (!Array.isArray(sanitized.products) || !Array.isArray(sanitized.categories) || !sanitized.settings) {
      return NextResponse.json(
        { error: 'حزمة المزامنة غير مكتملة — يلزم وجود الإعدادات والأقسام والمنتجات' },
        { status: 400 }
      );
    }

    const summary = await withDbTransaction((cloudDb) =>
      applyDesktopPushBatchToCloud(cloudDb, sanitized as DesktopPushPayload)
    );

    try {
      revalidatePath('/', 'layout');
      revalidatePath('/shop');
      revalidatePath('/product/[slug]', 'page');
    } catch {
      // Ignore outside Next request lifecycle
    }

    return NextResponse.json(
      { ok: true, ...summary },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('POST /api/desktop-sync error:', error);
    return NextResponse.json(
      { error: 'فشل دمج بيانات جهاز المحل مع السحابة — أعد المحاولة بعد لحظات' },
      { status: 500 }
    );
  }
}
