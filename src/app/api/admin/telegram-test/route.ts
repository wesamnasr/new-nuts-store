import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/auth';
import { getDbAsync } from '@/lib/db';
import { sendRawTelegramMessage, escapeTelegramHtml } from '@/lib/telegram';
import { formatCairoDateTime, parseRecipientList } from '@/core/domain/order-notification-formatter';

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
    const settings = db.settings || {};

    const token = String(body.token || settings.telegramBotToken || '').trim();
    const rawChatId = body.chatId !== undefined ? String(body.chatId) : settings.telegramChatId || '';
    const rawPrepGroupChatId =
      body.prepGroupChatId !== undefined
        ? String(body.prepGroupChatId)
        : settings.telegramPrepGroupChatId || '';

    const targetChatIds = parseRecipientList(rawChatId, rawPrepGroupChatId);

    if (!token || targetChatIds.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'يرجى إدخال توكن البوت (Bot Token) ومعرّف المحادثة (Chat ID) أولاً.',
        },
        { status: 400 }
      );
    }

    const storeName = settings.storeName || 'محمصة حفصة للبن والمكسرات';
    const cityName = settings.cityName || 'الفرع الرئيسي';
    const testMessage = `🎉 <b>تجربة ربط بوت تلجرام بنجاح!</b>
━━━━━━━━━━━━━━━━━━━━
🏪 <b>المصدر:</b> ${escapeTelegramHtml(storeName)} — ${escapeTelegramHtml(cityName)}
👑 <b>المرسل:</b> ${escapeTelegramHtml(auth.displayName || auth.username || 'admin')}
⚡ <b>حالة الاتصال:</b> نشط ويعمل بنسبة 100%
📦 <b>إشعارات الطلبات:</b> جاهزة بالتفاصيل الكاملة وصور إيصالات التحويل
⏰ <b>التوقيت:</b> ${escapeTelegramHtml(formatCairoDateTime())}`;

    const results = await Promise.all(
      targetChatIds.map(async (chatId) => {
        const res = await sendRawTelegramMessage(token, chatId, testMessage, 7000, {
          bypassDesktopGuard: true,
        });
        return { chatId, ...res };
      })
    );

    const succeeded = results.filter((r) => r.success);
    const failed = results.filter((r) => !r.success);

    if (succeeded.length > 0 && failed.length === 0) {
      return NextResponse.json({
        success: true,
        message:
          succeeded.length > 1
            ? `تم إرسال رسالة الاختبار بنجاح إلى جميع الوجهات (${succeeded.length} محادثات/جروبات) على تلجرام!`
            : 'تم إرسال رسالة الاختبار بنجاح إلى تلجرام! تفقد محادثة البوت الآن',
        messageId: succeeded[0].messageId,
        results,
      });
    }

    if (succeeded.length > 0 && failed.length > 0) {
      const failedSummary = failed.map((f) => `${f.chatId}: ${f.error}`).join(' | ');
      return NextResponse.json(
        {
          success: true,
          partial: true,
          message: `وصلت الرسالة إلى ${succeeded.length} وجهة بنجاح، وتعذر الإرسال إلى ${failed.length} وجهة (${failedSummary})`,
          results,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error:
          failed[0]?.error ||
          'فشل الاتصال بسيرفر تلجرام. تأكد من صحة التوكن وChat ID وأنك ضغطت Start للبوت أو أضفته مشرفاً بالجروب.',
        results,
      },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('Telegram test error:', err);
    return NextResponse.json(
      {
        success: false,
        error: 'تعذر إرسال رسالة الاختبار، يرجى التحقق من إعدادات البوت والمحاولة مجدداً',
      },
      { status: 500 }
    );
  }
}
