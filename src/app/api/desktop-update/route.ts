import { NextResponse } from 'next/server';
import { queryStoreSettingsDirect } from '@/lib/relational-queries';
import pkg from '../../../../package.json';

export const dynamic = 'force-dynamic';

/**
 * Ultra-lightweight connectivity probe (~0 bytes body, zero DB query)
 * used by Desktop failover & offline adaptive backoff monitors.
 */
export async function HEAD() {
  return new Response(null, {
    status: 200,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}

/**
 * Online Desktop Auto-Updater Manifest Endpoint
 * Desktop clients poll GET /api/desktop-update on startup (and via manual button).
 * Can be updated either from Admin Settings (desktopUpdateVersion / desktopUpdateUrl / desktopUpdateNotes)
 * or via environment variables (DESKTOP_UPDATE_VERSION / DESKTOP_UPDATE_URL / DESKTOP_UPDATE_SHA256).
 */
export async function GET() {
  try {
    const s = await queryStoreSettingsDirect();

    const version =
      (s?.desktopUpdateVersion || '').trim() ||
      (process.env.DESKTOP_UPDATE_VERSION || '').trim() ||
      pkg.version ||
      '1.3.1';

    const downloadUrl =
      (s?.desktopUpdateUrl || '').trim() ||
      (process.env.DESKTOP_UPDATE_URL || '').trim() ||
      '';

    const releaseNotes =
      (s?.desktopUpdateNotes || '').trim() ||
      (process.env.DESKTOP_UPDATE_NOTES || '').trim() ||
      'إصدار v2.0.5: إعادة بناء شاملة لنظام الورديات والفتح والتقفيل المبسّط، فتح فوري للوردية بدون إعادة كتابة كلمة السر، تسليم واستلام متصل في خطوة واحدة، بيع مباشر للمدير، ولوحة متابعة وتقفيل حي للورديات من الإدارة.';

    const sha256 =
      (s?.desktopUpdateSha256 || '').trim() ||
      (process.env.DESKTOP_UPDATE_SHA256 || '').trim() ||
      '';

    const publishedAt =
      (s?.desktopUpdatePublishedAt || '').trim() ||
      new Date().toISOString();

    return NextResponse.json(
      {
        version,
        downloadUrl,
        releaseNotes,
        sha256,
        publishedAt,
        preserveLocalData: true,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    );
  } catch (err) {
    console.error('GET /api/desktop-update error:', err);
    return NextResponse.json(
      {
        version: pkg.version || '1.3.0',
        downloadUrl: '',
        releaseNotes: '',
        sha256: '',
        publishedAt: '',
        preserveLocalData: true,
      },
      { status: 200 }
    );
  }
}
