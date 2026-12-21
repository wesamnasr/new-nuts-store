import { NextRequest, NextResponse } from 'next/server';
import { createSqlClient, detectPostgresProvider, getPostgresUrl } from '@/infra/db';

export const dynamic = 'force-dynamic';

/**
 * Ultra-lightweight health check & Supabase Free keep-alive endpoint.
 * - `GET /api/health` -> zero DB queries (instant liveness check for Desktop & monitors)
 * - `GET /api/health?db=1` -> single `SELECT 1` ping (invoked every 3 days by Vercel Cron
 *   to prevent Supabase Free Tier 7-day auto-pause without waking full table hydration)
 */
export async function GET(request: NextRequest) {
  const localHub = process.env.HAFSA_DESKTOP_HUB === '1';
  const checkDb = (() => {
    try {
      return new URL(request.url).searchParams.get('db') === '1';
    } catch {
      return false;
    }
  })();

  if (!checkDb) {
    return NextResponse.json(
      { ok: true, localHub, ts: Date.now() },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }

  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    return NextResponse.json(
      { ok: true, localHub, provider: 'local', dbConnected: true, ts: Date.now() },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }

  const provider = detectPostgresProvider(pgUrl);
  try {
    const sql = createSqlClient(pgUrl);
    await sql.query('SELECT 1 AS alive');
    return NextResponse.json(
      { ok: true, localHub, provider, dbConnected: true, ts: Date.now() },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('[Hafsa Health] DB ping failed:', err);
    return NextResponse.json(
      { ok: false, localHub, provider, dbConnected: false, ts: Date.now() },
      { status: 503, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}
