import { NextRequest, NextResponse } from 'next/server';
import { CANONICAL_HOST, SITE_URL } from '@/lib/seo';

const NOINDEX_PREFIXES = [
  '/admin',
  '/pos',
  '/cashier',
  '/supplier',
  '/accountant',
  '/rider',
  '/cart',
  '/checkout',
  '/track',
  '/track-order',
  '/storefront-preview',
  '/api',
];

function isLocalHost(host: string): boolean {
  const clean = host.toLowerCase().split(':')[0];
  return (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '0.0.0.0' ||
    clean.endsWith('.local')
  );
}

export function middleware(request: NextRequest) {
  const rawHost =
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    request.nextUrl.hostname ||
    '';
  const hostname = rawHost.toLowerCase().split(':')[0];
  const { pathname, search } = request.nextUrl;

  // 1. Canonical Host Consolidation:
  // Permanently 301-redirect any *.vercel.app or www.hafsahnuts.com traffic to https://hafsahnuts.com
  // and stamp X-Robots-Tag: noindex, nofollow so Google de-indexes duplicate Vercel URLs immediately.
  if (hostname && !isLocalHost(hostname) && hostname !== CANONICAL_HOST) {
    const isVercelAlias = hostname.endsWith('.vercel.app');
    const isWwwAlias = hostname === `www.${CANONICAL_HOST}`;

    if ((isVercelAlias || isWwwAlias) && !pathname.startsWith('/api/')) {
      const targetUrl = new URL(`${pathname}${search}`, SITE_URL);
      const redirectRes = NextResponse.redirect(targetUrl, 301);
      redirectRes.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return redirectRes;
    }

    if (isVercelAlias) {
      const apiRes = NextResponse.next();
      apiRes.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return apiRes;
    }
  }

  // 2. Protect internal ERP/POS/checkout/API endpoints from search indexing on the live domain
  const shouldNoIndex = NOINDEX_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (shouldNoIndex) {
    const res = NextResponse.next();
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon-48.png|icon-96.png|icon-144.png|icon-192.png|apple-touch-icon.png|sw.js|manifest.webmanifest|images/).*)',
  ],
};
