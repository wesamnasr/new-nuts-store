import { NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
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
    const db = await getDbAsync();
    const s = db.settings;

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
      'إصدار v1.3.1: شريط حالة أوفلاين ثابت واحد أعلى الشاشة بدون تنبيهات متكررة، مرآة بيانات كاملة في الأوفلاين لكل شاشات الإدارة والمحاسبة والمخزون والكاشير، طابور أوفلاين موحّد لتعديلات المدير مع رفع تلقائي، ونظام Hybrid Smart Sync لتوفير 85-90% من استهلاك الإنترنت.';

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
          'Cache-Control': 'no-store, max-age=0',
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
