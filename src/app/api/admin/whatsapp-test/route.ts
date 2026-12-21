import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * WhatsApp configuration is permanently server-locked in encrypted environment variables.
 * Direct credential testing/overriding via HTTP is disabled to prevent secret probing or tampering.
 */
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error:
        'إعدادات إشعارات واتساب مثبتة ومقفولة على السيرفر لأسباب أمنية وغير قابلة للعرض أو التعديل من الواجهة',
    },
    { status: 403 }
  );
}
