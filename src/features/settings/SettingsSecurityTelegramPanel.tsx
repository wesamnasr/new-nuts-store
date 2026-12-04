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

interface SettingsSecurityTelegramPanelProps {
  visible: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  telegramEnabled: boolean;
  telegramNotifyOrders: boolean;
  telegramNotifySupply: boolean;
  telegramNotifyZReport: boolean;
  telegramNotifyLowStock: boolean;
  telegramTesting: boolean;
  telegramTestFeedback: { success: boolean; message: string } | null;
  onTelegramBotTokenChange: (v: string) => void;
  onTelegramChatIdChange: (v: string) => void;
  onTelegramEnabledChange: (v: boolean) => void;
  onTelegramNotifyOrdersChange: (v: boolean) => void;
  onTelegramNotifySupplyChange: (v: boolean) => void;
  onTelegramNotifyZReportChange: (v: boolean) => void;
  onTelegramNotifyLowStockChange: (v: boolean) => void;
  onTestTelegram: (botToken: string, chatId: string) => void;
}

const TELEGRAM_SETUP_STEPS = [
  {
    step: '١',
    title: 'إنشاء البوت والحصول على رمز التوكن (Bot Token)',
    body: 'افتح تطبيق تلجرام وابحث عن البوت الرسمي @BotFather، اضغط Start ثم أرسل الأمر /newbot. اكتب اسماً للبوت (مثلاً: تنبيهات محمصة حفصة) ثم اسم مستخدم ينتهي بكلمة bot (مثلاً: hafsa_roastery_bot). سيُرسل لك @BotFather رمز التوكن الطويل — انسخه وضعه في خانة «رمز بوت تلجرام» بالأسفل.',
  },
  {
    step: '٢',
    title: 'تفعيل البوت (لحسابك الشخصي أو لجروب الإدارة)',
    body: 'إذا كنت تريد وصول الإشعارات لحسابك الشخصي: افتح رابط البوت الذي أنشأته للتو واضغط على زر Start (خطوة إلزامية). أما إذا كنت تريد وصول الإشعارات لجروب فريق العمل: أضف البوت داخل الجروب وارفعه إلى «مشرف / Admin» ليتمكن من الإرسال.',
  },
  {
    step: '٣',
    title: 'استخراج معرّف المحادثة أو المجموعة (Chat ID)',
    body: 'للحساب الشخصي: ابحث في تلجرام عن @userinfobot أو @getmyid_bot واضغط Start وانسخ الرقم المقابل لكلمة Id (مثال: 123456789). أما لجروب الإدارة: أضف البوت @RawDataBot للجروب مؤقتاً وانسخ الرقم الموجود بجانب chat.id (يبدأ غالباً بـ -100 مثل -1001987654321)، ثم يمكنك إزالة @RawDataBot من الجروب بعد نسخ الرقم.',
  },
  {
    step: '٤',
    title: 'التفعيل والاختبار الفوري ثم الحفظ',
    body: 'الصق رمز البوت ومعرّف المحادثة في الخانتين بالأسفل، فعّل خيار «تفعيل إشعارات تلجرام»، حدّد التنبيهات المطلوبة، واضغط على «إرسال إشعار تجريبي». فور وصول رسالة التهنئة على تلجرام اضغط «حفظ التغييرات» لتثبيت الربط.',
  },
] as const;

export default function SettingsSecurityTelegramPanel({
  visible,
  telegramBotToken,
  telegramChatId,
  telegramEnabled,
  telegramNotifyOrders,
  telegramNotifySupply,
  telegramNotifyZReport,
  telegramNotifyLowStock,
  telegramTesting,
  telegramTestFeedback,
  onTelegramBotTokenChange,
  onTelegramChatIdChange,
  onTelegramEnabledChange,
  onTelegramNotifyOrdersChange,
  onTelegramNotifySupplyChange,
  onTelegramNotifyZReportChange,
  onTelegramNotifyLowStockChange,
  onTestTelegram,
}: SettingsSecurityTelegramPanelProps) {
  const [showGuide, setShowGuide] = useState<boolean>(
    !telegramBotToken.trim() || !telegramChatId.trim()
  );

  return (
    <div className={visible ? 'space-y-4' : 'hidden'}>
      <div className="flex items-start justify-between flex-wrap gap-3 border-b border-[#E8E0D5] pb-3">
        <div>
          <h3 className="text-base font-bold text-[#231710] flex items-center gap-2">
            <Send className="w-4 h-4 text-[#9A6836]" />
            <span>إشعارات بوت تلجرام الفورية</span>
          </h3>
          <p className="text-xs text-[#6B5644] mt-0.5">
            إرسال تنبيهات لحظية لإدارة المحمصة عند وصول طلبات أونلاين جديدة، فواتير التوريد، تقفيل الوردية، والنواقص الحرجة.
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
              checked={telegramEnabled}
              onChange={(e) => onTelegramEnabledChange(e.target.checked)}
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
            value={telegramBotToken}
            onChange={(e) => onTelegramBotTokenChange(e.target.value)}
            placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ..."
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            معرّف محادثة أو مجموعة الإدارة (Chat ID)
          </label>
          <input
            name="telegramChatId"
            dir="ltr"
            value={telegramChatId}
            onChange={(e) => onTelegramChatIdChange(e.target.value)}
            placeholder="-1001234567890"
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>

        <div className="sm:col-span-2 pt-3 border-t border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={telegramNotifyOrders}
                onChange={(e) => onTelegramNotifyOrdersChange(e.target.checked)}
                className="rounded text-[#231710]"
              />
              <span>طلبات الأونلاين الجديدة</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={telegramNotifySupply}
                onChange={(e) => onTelegramNotifySupplyChange(e.target.checked)}
                className="rounded text-[#231710]"
              />
              <span>فواتير التوريد والمخزون</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={telegramNotifyZReport}
                onChange={(e) => onTelegramNotifyZReportChange(e.target.checked)}
                className="rounded text-[#231710]"
              />
              <span>تقفيل وردية الكاشير</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={telegramNotifyLowStock}
                onChange={(e) => onTelegramNotifyLowStockChange(e.target.checked)}
                className="rounded text-[#231710]"
              />
              <span>تنبيهات النواقص الحرجة (≤ 5 كجم)</span>
            </label>
          </div>

          <button
            type="button"
            disabled={telegramTesting}
            onClick={() => onTestTelegram(telegramBotToken.trim(), telegramChatId.trim())}
            className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{telegramTesting ? 'جاري الإرسال...' : 'إرسال إشعار تجريبي'}</span>
          </button>
        </div>

        {telegramTestFeedback && (
          <div
            className={`sm:col-span-2 text-xs font-bold p-3 rounded-xl border flex items-center gap-2 ${
              telegramTestFeedback.success
                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                : 'bg-rose-50 text-rose-900 border-rose-300'
            }`}
          >
            {telegramTestFeedback.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{telegramTestFeedback.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
