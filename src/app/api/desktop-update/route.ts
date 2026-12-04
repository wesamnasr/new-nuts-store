import { NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import pkg from '../../../../package.json';

export const dynamic = 'force-dynamic';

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
      '1.3.0';

    const downloadUrl =
      (s?.desktopUpdateUrl || '').trim() ||
      (process.env.DESKTOP_UPDATE_URL || '').trim() ||
      '';

    const releaseNotes =
      (s?.desktopUpdateNotes || '').trim() ||
      (process.env.DESKTOP_UPDATE_NOTES || '').trim() ||
      'إصدار v1.3.0: المزامنة السحابية الفورية (Cloud-First + SSE) مع صمود أوفلاين كامل حتى 30 يوماً عبر SQLite WAL ودمج تلقائي للفواتير والورديات، تتبع المستخدم القائم بالعملية، صفوف فاتورة POS مدمجة، تطوير شامل للمتجر والموبايل وفيديو الهيرو، وتحديثات المحاسبة والمخزون وإكسل.';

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
