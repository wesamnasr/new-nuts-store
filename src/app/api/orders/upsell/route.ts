import { NextRequest, NextResponse } from 'next/server';
import { checkMemoryRateLimit, getTrustedClientIp } from '@/lib/security';
import { scheduleAfterResponse } from '@/lib/background-task';
import { commandErrorToResponse, executeSale } from '@/core/commands';

export const dynamic = 'force-dynamic';

/**
 * POST /api/orders/upsell
 * Thin controller delegating post-checkout 1-click upsell (-15%, 15-min window)
 * to Unified Command #1 (`executeSale` — channel `upsell_addition`).
 */
export async function POST(request: NextRequest) {
  try {
    const clientIp = getTrustedClientIp(request);
    const rl = checkMemoryRateLimit('order-upsell', clientIp, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'تم تجاوز عدد المحاولات المسموح بها مؤقتاً' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const result = await executeSale({
      channel: 'upsell_addition',
      body,
      clientIp,
      scheduleBackground: scheduleAfterResponse,
    });
    return NextResponse.json(result.payload, { status: result.status });
  } catch (error) {
    console.error('Upsell API error:', error);
    return commandErrorToResponse(error, 'تعذر إضافة العرض للطلب، يرجى المحاولة مرة أخرى');
  }
}
