import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { extractAdminToken, verifyAdminRequest } from '@/lib/auth';
import { getTrustedClientIp } from '@/lib/security';
import { buildRiderOrdersQueryPayload } from '@/core/queries';
import {
  buildCommandActor,
  commandErrorToResponse,
  executeTreasury,
} from '@/core/commands';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    if (!extractAdminToken(request)) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول (401 Unauthorized)' }, { status: 401 });
    }
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول (401 Unauthorized)' }, { status: 401 });
    }
    const { status, payload } = buildRiderOrdersQueryPayload(
      db,
      auth,
      new URL(request.url).searchParams
    );
    return NextResponse.json(payload, { status });
  } catch (error) {
    console.error('GET /api/rider/orders error:', error);
    return commandErrorToResponse(error, 'تعذر تحميل طلبات التوصيل');
  }
}

export async function PATCH(request: NextRequest) {
  try {
    if (!extractAdminToken(request)) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول (401 Unauthorized)' }, { status: 401 });
    }
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول (401 Unauthorized)' }, { status: 401 });
    }
    const body = await request.json();
    const actor = buildCommandActor(auth, getTrustedClientIp(request));
    const result = await executeTreasury({ mode: 'rider_order_update', actor, body });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (error) {
    console.error('Error updating rider order:', error);
    return commandErrorToResponse(error, 'حدث خطأ أثناء تحديث حالة الطلب');
  }
}
