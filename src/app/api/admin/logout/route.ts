import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const forwardedProto = request.headers.get('x-forwarded-proto') || '';
  const isHttps =
    request.nextUrl.protocol === 'https:' ||
    forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  const response = NextResponse.json({ success: true });
  response.cookies.set({
    name: 'admin_session',
    value: '',
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}
