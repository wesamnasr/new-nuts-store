import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/auth';
import { getDbAsync } from '@/lib/db';
import {
  resolveWhatsAppProvider,
  sendTestWhatsAppNotification,
} from '@/lib/whatsapp-notify';
import type { StoreSettings } from '@/types/store';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const db = await getDbAsync();
  const auth = verifyAdminRequest(request, ['super_admin', 'admin']);
  if (!auth.isAuthenticated) {
    return NextResponse.json(
      { error: auth.error || 'غير مصرح لك بإجراء هذا الاختبار (صلاحية المدير العام مطلوبة)' },
      { status: auth.statusCode || 401 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const saved = db.settings || ({} as StoreSettings);

    const mergedSettings: StoreSettings = {
      ...saved,
      whatsappNotificationProvider: resolveWhatsAppProvider(
        body.provider !== undefined ? String(body.provider) : saved.whatsappNotificationProvider
      ),
      whatsappNotifyRecipients:
        body.recipients !== undefined
          ? String(body.recipients)
          : saved.whatsappNotifyRecipients || '',
      whatsappPrepGroupId:
        body.prepGroupId !== undefined ? String(body.prepGroupId) : saved.whatsappPrepGroupId || '',
      whatsappApiKey:
        typeof body.apiKey === 'string' && body.apiKey.trim()
          ? body.apiKey.trim()
          : saved.whatsappApiKey || '',
      whatsappInstanceId:
        body.instanceId !== undefined ? String(body.instanceId) : saved.whatsappInstanceId || '',
      whatsappApiBaseUrl:
        body.apiBaseUrl !== undefined ? String(body.apiBaseUrl) : saved.whatsappApiBaseUrl || '',
      whatsappMetaTemplateName:
        body.metaTemplateName !== undefined
          ? String(body.metaTemplateName)
          : saved.whatsappMetaTemplateName || '',
      whatsappMetaTemplateLang:
        body.metaTemplateLang !== undefined
          ? String(body.metaTemplateLang)
          : saved.whatsappMetaTemplateLang || 'ar',
    };

    const result = await sendTestWhatsAppNotification(
      mergedSettings,
      auth.displayName || auth.username || 'admin'
    );

    if (result.success && (result.failedCount || 0) === 0) {
      return NextResponse.json({
        success: true,
        message:
          (result.sentCount || 1) > 1
            ? `تم إرسال رسالة اختبار الواتساب بنجاح إلى جميع المستلمين (${result.sentCount} وجهات)!`
            : 'تم إرسال رسالة اختبار الواتساب بنجاح! تفقد واتساب الآن',
        results: result.recipientResults,
      });
    }

    if (result.success && (result.failedCount || 0) > 0) {
      const failedList = (result.recipientResults || [])
        .filter((r) => !r.success)
        .map((r) => `${r.recipient}: ${r.error}`)
        .join(' | ');
      return NextResponse.json({
        success: true,
        partial: true,
        message: `وصلت الرسالة إلى ${result.sentCount} وجهة بنجاح، وتعذر الإرسال إلى ${result.failedCount} وجهة (${failedList})`,
        results: result.recipientResults,
      });
    }

    return NextResponse.json(
      {
        success: false,
        error: result.error || 'فشل إرسال رسالة اختبار الواتساب، تأكد من بيانات البوابة والمستلم.',
        results: result.recipientResults,
      },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('WhatsApp test error:', err);
    return NextResponse.json(
      {
        success: false,
        error: 'تعذر إرسال رسالة الاختبار، يرجى مراجعة إعدادات الواتساب والمحاولة مرة أخرى',
      },
      { status: 500 }
    );
  }
}
