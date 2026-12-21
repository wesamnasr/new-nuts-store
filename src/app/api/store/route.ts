import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getDb, getDbAsync } from '@/lib/db';
import { queryStorefrontDirect } from '@/lib/relational-queries';
import {
  generateAdminToken,
  normalizeAdminRole,
  projectStoreDataForOperationalView,
  verifyAdminRequest,
  sanitizePublicStoreData,
  sanitizeStoreDataForRole,
} from '@/lib/auth';
import { getTrustedClientIp } from '@/lib/security';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeStockOps,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const hasAuthCandidate = Boolean(
    request &&
      (request.headers.get('authorization') ||
        request.headers.get('x-admin-token') ||
        (request.headers.get('cookie') || '').includes('admin_session'))
  );

  if (hasAuthCandidate) {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (auth.isAuthenticated && auth.role) {
      const viewMode = (() => {
        try { return new URL(request.url).searchParams.get('view'); } catch { return null; }
      })();
      const projected = projectStoreDataForOperationalView(
        sanitizeStoreDataForRole(db, auth.role),
        viewMode
      );
      return NextResponse.json(projected, {
        headers: {
          'Cache-Control': 'private, no-store, max-age=0',
          Vary: 'Authorization, x-admin-token, Cookie',
          'x-hafsa-projection': 'staff',
        },
      });
    }
  }

  const publicDb = await queryStorefrontDirect();
  return NextResponse.json(sanitizePublicStoreData(publicDb), {
    headers: {
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
      Vary: 'Authorization, x-admin-token, Cookie',
      'x-hafsa-projection': 'public',
    },
  });
}

export async function PUT(request: NextRequest) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول (401 Unauthorized)' }, { status: 401 });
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
        {
          error:
            'عزل الأدوار: المحاسب بصلاحية مراجعة وتدقيق مالي للقراءة فقط وممنوع من تعديل بيانات المتجر (403 Forbidden)',
        },
        { status: 403 }
      );
    }
    if (role === 'cashier' && !auth.customRoleId) {
      return NextResponse.json(
        {
          error:
            'عزل الأدوار: الكاشير ينفذ عملياته عبر شاشة الكاشير فقط وممنوع من تعديل قاعدة بيانات المتجر (403 Forbidden)',
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const findSelfAcc = () =>
      (getDb().staffAccounts || []).find(
        (acc) =>
          (auth.staffId && acc.id === auth.staffId) ||
          (!auth.staffId && acc.isPrimary && normalizeAdminRole(acc.role) === normalizeAdminRole(role))
      );
    const prevSelf = findSelfAcc();
    const prevSelfSig = prevSelf ? `${prevSelf.username}:${prevSelf.passwordHash}` : '';

    const result = await executeStockOps({ mode: 'store_config_update', actor, body });

    if (process.env.HAFSA_DESKTOP_HUB !== '1') {
      try {
        revalidatePath('/', 'layout');
        revalidatePath('/shop');
        revalidatePath('/product/[slug]', 'page');
      } catch {
        // Ignore revalidate errors outside Next request lifecycle
      }
    }

    const response = NextResponse.json(result.payload, { status: result.status });
    const nextSelf = findSelfAcc();
    if (
      prevSelfSig &&
      nextSelf &&
      nextSelf.active !== false &&
      `${nextSelf.username}:${nextSelf.passwordHash}` !== prevSelfSig
    ) {
      const rotatedToken = generateAdminToken(
        nextSelf.passwordHash,
        normalizeAdminRole(nextSelf.role),
        { staffId: nextSelf.id, username: nextSelf.username, displayName: nextSelf.displayName }
      ).token;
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
  } catch (error) {
    console.error('Error updating store:', error);
    return commandErrorToResponse(error, 'فشل تحديث بيانات المتجر');
  }
}
