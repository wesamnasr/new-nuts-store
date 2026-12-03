import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { queryVipMemberDirect } from '@/lib/relational-queries';
import { validateEgyptianPhone } from '@/lib/validation';
import { verifyAdminRequest } from '@/lib/auth';
import { sanitizeVipMember } from '@/lib/vip-pin';
import {
  checkMemoryRateLimit,
  getTrustedClientIp,
  sanitizeVipMemberForPublic,
} from '@/lib/security';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeTreasury,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawPhone = searchParams.get('phone')?.trim();

  if (!rawPhone) {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (auth.isAuthenticated) {
      if (auth.role !== 'super_admin' && auth.role !== 'admin' && auth.role !== 'accountant') {
        return NextResponse.json(
          {
            error:
              'عزل الأدوار: استعراض دليل أعضاء VIP بالكامل يقتصر على الإدارة والمحاسب فقط (403 Forbidden)',
          },
          { status: 403 }
        );
      }
      return NextResponse.json({
        vipMembers: (db.vipMembers || []).map(sanitizeVipMember),
      });
    }
    return NextResponse.json(
      { error: 'يرجى إدخال رقم الموبايل للاستعلام عن محفظة الولاء VIP' },
      { status: 400 }
    );
  }

  const hasAuthHeader = Boolean(
    request.headers.get('authorization') ||
      (request.headers.get('cookie') || '').includes('admin_session')
  );
  if (hasAuthHeader) await getDbAsync();
  const auth = verifyAdminRequest(request);

  if (!auth.isAuthenticated) {
    const rl = checkMemoryRateLimit('vip-lookup', getTrustedClientIp(request), 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'تم تجاوز عدد الاستعلامات المسموح بها، يرجى الانتظار قليلاً' },
        { status: 429 }
      );
    }
  }

  const phoneVal = validateEgyptianPhone(rawPhone);
  const normalized = phoneVal.isValid ? phoneVal.normalized : rawPhone.replace(/\D/g, '');

  let { member } = await queryVipMemberDirect(normalized);
  if (!member && rawPhone.toUpperCase().startsWith('VIP-')) {
    const db = await getDbAsync();
    member = (db.vipMembers || []).find((m) => m.qrCodeValue === rawPhone) || null;
  }

  if (!member) {
    return NextResponse.json(
      {
        found: false,
        phone: normalized,
        message: 'الرقم غير مسجل بعد في نادي الولاء VIP — يمكنك تفعيل محفظتك مجاناً الآن!',
      },
      { status: 200 }
    );
  }

  return NextResponse.json(
    {
      found: true,
      member: auth.isAuthenticated
        ? sanitizeVipMember(member)
        : sanitizeVipMemberForPublic(member),
    },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    const clientIp = getTrustedClientIp(request);
    const actor = auth.isAuthenticated ? buildCommandActor(auth, clientIp) : null;

    const result = await executeTreasury({
      mode: 'vip_wallet_op',
      actor,
      body,
      clientIp,
    });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (error) {
    console.error('Error in VIP API:', error);
    return commandErrorToResponse(error, 'حدث خطأ في خدمة محفظة الولاء VIP');
  }
}
