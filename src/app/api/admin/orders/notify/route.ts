import { NextRequest, NextResponse } from 'next/server';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { getDbAsync } from '@/lib/db';
import { sendStoreTelegramAlert } from '@/lib/telegram';
import { sendStoreWhatsAppAlert } from '@/lib/whatsapp-notify';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/orders/notify
 * Manually dispatches or resends an existing order's full preparation notification
 * to configured Telegram and/or WhatsApp channels (owner + team prep group).
 */
export async function POST(request: NextRequest) {
  const db = await getDbAsync();
  const auth = verifyAdminRequest(request);
  if (!auth.isAuthenticated) {
    return NextResponse.json(
      { error: auth.error || 'غير مصرح لك بالوصول (401 Unauthorized)' },
      { status: auth.statusCode || 401 }
    );
  }

  const isManager = auth.role === 'super_admin' || auth.role === 'admin';
  const canNotifyOrders =
    isManager ||
    hasRolePermission(auth.role, 'orders', db.settings, auth.customRoleId) ||
    hasRolePermission(auth.role, 'cashier_portal', db.settings, auth.customRoleId);

  if (!canNotifyOrders) {
    return NextResponse.json(
      { error: 'عزل الأدوار: هذا الدور غير مصرح له بإرسال إشعارات الطلبات' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim() : '';

    const order = (db.orders || []).find(
      (o) => (orderId && o.id === orderId) || (orderNumber && o.orderNumber === orderNumber)
    );
    if (!order) {
      return NextResponse.json({ error: 'الطلب المطلوب غير موجود' }, { status: 404 });
    }

    const requestedChannels: string[] = Array.isArray(body.channels)
      ? body.channels.map((c: unknown) => String(c))
      : ['telegram', 'whatsapp'];

    const sendTelegram = requestedChannels.includes('telegram');
    const sendWhatsApp = requestedChannels.includes('whatsapp');

    const [telegramRes, whatsappRes] = await Promise.all([
      sendTelegram
        ? sendStoreTelegramAlert(db.settings, 'new_order', order, {
            bypassDesktopGuard: true,
            manualDispatch: true,
          })
        : Promise.resolve(null),
      sendWhatsApp
        ? sendStoreWhatsAppAlert(db.settings, 'new_order', order, {
            bypassDesktopGuard: true,
            manualDispatch: true,
          })
        : Promise.resolve(null),
    ]);

    const summaryParts: string[] = [];
    let anySuccess = false;

    if (telegramRes) {
      if (telegramRes.success) {
        anySuccess = true;
        summaryParts.push(`تلجرام: تم الإرسال (${telegramRes.sentCount || 1} وجهة)`);
      } else if (!telegramRes.skipped) {
        summaryParts.push(`تلجرام: فشل (${telegramRes.error || 'تحقق من الإعدادات'})`);
      } else {
        summaryParts.push('تلجرام: غير مضبوط');
      }
    }

    if (whatsappRes) {
      if (whatsappRes.success) {
        anySuccess = true;
        summaryParts.push(`واتساب: تم الإرسال (${whatsappRes.sentCount || 1} وجهة)`);
      } else if (!whatsappRes.skipped) {
        summaryParts.push(`واتساب: فشل (${whatsappRes.error || 'تحقق من الإعدادات'})`);
      } else {
        summaryParts.push('واتساب: غير مضبوط');
      }
    }

    return NextResponse.json(
      {
        success: anySuccess,
        message: anySuccess
          ? `تم إرسال إشعار الطلب #${order.orderNumber} — ${summaryParts.join(' • ')}`
          : `لم يتم إرسال الإشعار — ${summaryParts.join(' • ')} (فعّل إعدادات تلجرام أو واتساب أولاً من الإعدادات)`,
        telegram: telegramRes,
        whatsapp: whatsappRes,
      },
      { status: anySuccess ? 200 : 400 }
    );
  } catch (err: any) {
    console.error('Order manual notify error:', err);
    return NextResponse.json(
      { error: 'حدث خطأ أثناء إرسال إشعار الطلب' },
      { status: 500 }
    );
  }
}
