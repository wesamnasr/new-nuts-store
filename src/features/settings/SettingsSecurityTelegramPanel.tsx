'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Send,
} from 'lucide-react';
import type { StoreSettings } from '@/types/store';
import { stripUiEmojis } from '@/lib/defaults';

export interface TelegramNotifyDraft {
  botToken: string;
  chatId: string;
  prepGroupChatId: string;
  sendReceiptPhoto: boolean;
  enabled: boolean;
  notifyOrders: boolean;
  notifySupply: boolean;
  notifyZReport: boolean;
  notifyLowStock: boolean;
}

export function buildTelegramNotifyDraft(settings: StoreSettings): TelegramNotifyDraft {
  return {
    botToken: settings.telegramBotToken || '',
    chatId: settings.telegramChatId || '',
    prepGroupChatId: settings.telegramPrepGroupChatId || '',
    sendReceiptPhoto: settings.telegramSendReceiptPhoto !== false,
    enabled: Boolean(settings.telegramNotificationsEnabled),
    notifyOrders: settings.telegramNotifyNewOrders !== false,
    notifySupply: settings.telegramNotifySupplyInvoices !== false,
    notifyZReport: settings.telegramNotifyZReport !== false,
    notifyLowStock: settings.telegramNotifyLowStock !== false,
  };
}

interface SettingsSecurityTelegramPanelProps {
  visible: boolean;
  draft: TelegramNotifyDraft;
  adminToken: string;
  onChangeDraft: (patch: Partial<TelegramNotifyDraft>) => void;
}

const TELEGRAM_SETUP_STEPS = [
  {
    step: '١',
    title: 'إنشاء البوت والحصول على رمز التوكن (Bot Token)',
    body: 'افتح تطبيق تلجرام وابحث عن البوت الرسمي @BotFather، اضغط Start ثم أرسل الأمر /newbot. اكتب اسماً للبوت (مثلاً: تنبيهات محمصة حفصة) ثم اسم مستخدم ينتهي بكلمة bot (مثلاً: hafsa_roastery_bot). سيُرسل لك @BotFather رمز التوكن الطويل — انسخه وضعه في خانة «رمز بوت تلجرام» بالأسفل.',
  },
  {
    step: '٢',
    title: 'تفعيل البوت (لحسابك الشخصي أو لجروب التجهيز)',
    body: 'إذا كنت تريد وصول الإشعارات لحسابك الشخصي: افتح رابط البوت الذي أنشأته للتو واضغط على زر Start (خطوة إلزامية). أما إذا كنت تريد وصول الإشعارات لجروب فريق التجهيز: أضف البوت داخل الجروب وارفعه إلى «مشرف / Admin» ليتمكن من الإرسال.',
  },
  {
    step: '٣',
    title: 'استخراج معرّف المحادثة أو المجموعة (Chat ID)',
    body: 'للحساب الشخصي: ابحث في تلجرام عن @userinfobot أو @getmyid_bot واضغط Start وانسخ الرقم المقابل لكلمة Id (مثال: 123456789). أما لجروب التجهيز: أضف البوت @RawDataBot للجروب مؤقتاً وانسخ الرقم الموجود بجانب chat.id (يبدأ غالباً بـ -100 مثل -1001987654321)، ثم يمكنك إزالة @RawDataBot من الجروب بعد نسخ الرقم.',
  },
  {
    step: '٤',
    title: 'التفعيل والاختبار الفوري ثم الحفظ',
    body: 'الصق رمز البوت ومعرّف المحادثة (وجروب التجهيز إن وجد) في الخانات بالأسفل، فعّل خيار «تفعيل إشعارات تلجرام»، واضغط «إرسال إشعار تلجرام تجريبي». فور وصول رسالة التهنئة اضغط «حفظ التغييرات».',
  },
] as const;

export default function SettingsSecurityTelegramPanel({
  visible,
  draft,
  adminToken,
  onChangeDraft,
}: SettingsSecurityTelegramPanelProps) {
  const [showGuide, setShowGuide] = useState<boolean>(
    !draft.botToken.trim() || !draft.chatId.trim()
  );
  const [testing, setTesting] = useState<boolean>(false);
  const [testFeedback, setTestFeedback] = useState<{ success: boolean; message: string } | null>(
    null
  );

  const handleTestTelegram = async () => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers['Authorization'] = `Bearer ${adminToken}`;
        headers['x-admin-token'] = adminToken;
      }
      const res = await fetch('/api/admin/telegram-test', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          token: draft.botToken.trim(),
          chatId: draft.chatId.trim(),
          prepGroupChatId: draft.prepGroupChatId.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setTestFeedback({ success: true, message: stripUiEmojis(data.message || '') });
      } else {
        setTestFeedback({
          success: false,
          message: stripUiEmojis(
            data.error || 'فشل الاتصال بسيرفر تلجرام. تحقق من رمز البوت ومعرف المحادثة'
          ),
        });
      }
    } catch (err: unknown) {
      setTestFeedback({
        success: false,
        message: `خطأ في الاتصال: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className={visible ? 'space-y-4' : 'hidden'}>
      <div className="flex items-start justify-between flex-wrap gap-3 border-b border-[#E8E0D5] pb-3">
        <div>
          <h3 className="text-base font-bold text-[#231710] flex items-center gap-2">
            <Send className="w-4 h-4 text-[#9A6836]" />
            <span>إشعارات بوت تلجرام الفورية</span>
          </h3>
          <p className="text-xs text-[#6B5644] mt-0.5">
            إرسال تنبيهات لحظية لحسابك ولجروب فريق التجهيز عند وصول طلبات أونلاين جديدة، مع صور إيصالات التحويل وتقارير الإدارة.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowGuide((prev) => !prev)}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{showGuide ? 'إخفاء خطوات الإعداد' : 'شرح خطوات الربط (٤ خطوات)'}</span>
            {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <label className="flex items-center gap-2 cursor-pointer bg-white px-3.5 py-2 rounded-xl border border-[#E8E0D5]">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => onChangeDraft({ enabled: e.target.checked })}
              className="w-4 h-4 rounded text-[#231710] cursor-pointer"
            />
            <span className="text-xs font-bold text-[#231710]">تفعيل إشعارات تلجرام</span>
          </label>
        </div>
      </div>

      {/* Step-by-Step Arabic Telegram Setup Guide */}
      {showGuide && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-blue-950 font-extrabold text-xs sm:text-sm">
            <BookOpen className="w-4 h-4 text-blue-700 shrink-0" />
            <span>دليل تشغيل وربط إشعارات تلجرام خطوة بخطوة</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {TELEGRAM_SETUP_STEPS.map((item) => (
              <div
                key={item.step}
                className="bg-white border border-blue-100 rounded-xl p-3 space-y-1.5 shadow-2xs"
              >
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-blue-700 text-white text-xs font-black flex items-center justify-center shrink-0">
                    {item.step}
                  </span>
                  <h4 className="text-xs font-extrabold text-slate-900">{item.title}</h4>
                </div>
                <p className="text-[11px] text-slate-700 leading-relaxed pr-8">{item.body}</p>
              </div>
            ))}
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-[11px] text-amber-950">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5 leading-relaxed">
              <div className="font-extrabold">أشهر سببين لفشل رسالة الاختبار:</div>
              <div>
                • <strong>chat not found أو bot can&apos;t initiate conversation:</strong> لم تضغط زر Start داخل محادثة البوت بعد، أو لم تضف البوت كمشرف داخل الجروب.
              </div>
              <div>
                • <strong>Unauthorized:</strong> رمز البوت غير مكتمل أو يحتوي على مسافة إضافية في البداية أو النهاية.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controlled Telegram Form Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            رمز بوت تلجرام (Bot Token)
          </label>
          <input
            name="telegramBotToken"
            dir="ltr"
            value={draft.botToken}
            onChange={(e) => onChangeDraft({ botToken: e.target.value })}
            placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ..."
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            معرّف محادثتك الشخصية / الإدارة (Chat ID)
          </label>
          <input
            name="telegramChatId"
            dir="ltr"
            value={draft.chatId}
            onChange={(e) => onChangeDraft({ chatId: e.target.value })}
            placeholder="123456789 (يمكن فصل أكثر من رقم بفاصلة)"
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            معرّف جروب فريق التجهيز على تلجرام (اختياري — Chat ID)
          </label>
          <input
            name="telegramPrepGroupChatId"
            dir="ltr"
            value={draft.prepGroupChatId}
            onChange={(e) => onChangeDraft({ prepGroupChatId: e.target.value })}
            placeholder="-1001234567890"
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          />
          <p className="text-[11px] text-[#6B5644] mt-1">
            جروب التجهيز يستقبل تفاصيل الطلبات الأونلاين الجديدة وإضافاتها فقط ليبدأ الزملاء التجهيز فوراً — ولا تصله تقارير تقفيل الورديات أو فواتير التوريد المالية حفاظاً على سرية الحسابات.
          </p>
        </div>

        <div className="sm:col-span-2 pt-3 border-t border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyOrders}
                onChange={(e) => onChangeDraft({ notifyOrders: e.target.checked })}
                className="rounded text-[#231710]"
              />
              <span>طلبات الأونلاين الجديدة</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.sendReceiptPhoto}
                onChange={(e) => onChangeDraft({ sendReceiptPhoto: e.target.checked })}
                className="rounded text-[#231710]"
              />
              <span>إرسال صورة إيصال التحويل تلقائياً</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifySupply}
                onChange={(e) => onChangeDraft({ notifySupply: e.target.checked })}
                className="rounded text-[#231710]"
              />
              <span>فواتير التوريد والمخزون</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyZReport}
                onChange={(e) => onChangeDraft({ notifyZReport: e.target.checked })}
                className="rounded text-[#231710]"
              />
              <span>تقفيل وردية الكاشير</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyLowStock}
                onChange={(e) => onChangeDraft({ notifyLowStock: e.target.checked })}
                className="rounded text-[#231710]"
              />
              <span>تنبيهات النواقص الحرجة (≤ 5 كجم)</span>
            </label>
          </div>

          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestTelegram()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{testing ? 'جاري الإرسال...' : 'إرسال إشعار تلجرام تجريبي'}</span>
          </button>
        </div>

        {testFeedback && (
          <div
            className={`sm:col-span-2 text-xs font-bold p-3 rounded-xl border flex items-center gap-2 ${
              testFeedback.success
                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                : 'bg-rose-50 text-rose-900 border-rose-300'
            }`}
          >
            {testFeedback.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{testFeedback.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
