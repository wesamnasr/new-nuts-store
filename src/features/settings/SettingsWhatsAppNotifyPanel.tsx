'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  MessageCircle,
  Send,
} from 'lucide-react';
import type { StoreSettings, WhatsAppNotificationProvider } from '@/types/store';
import { stripUiEmojis } from '@/lib/defaults';
import { WHATSAPP_PROVIDERS_META } from './whatsapp-providers.meta';

export interface WhatsAppNotifyDraft {
  enabled: boolean;
  notifyOrders: boolean;
  provider: WhatsAppNotificationProvider;
  recipients: string;
  prepGroupId: string;
  apiKey: string;
  instanceId: string;
  apiBaseUrl: string;
  metaTemplateName: string;
  metaTemplateLang: string;
  sendReceiptImage: boolean;
}

export function buildWhatsAppNotifyDraft(settings: StoreSettings): WhatsAppNotifyDraft {
  return {
    enabled: Boolean(settings.whatsappNotificationsEnabled),
    notifyOrders: settings.whatsappNotifyNewOrders !== false,
    provider: settings.whatsappNotificationProvider || 'callmebot',
    recipients: settings.whatsappNotifyRecipients || '',
    prepGroupId: settings.whatsappPrepGroupId || '',
    apiKey: settings.whatsappApiKey || '',
    instanceId: settings.whatsappInstanceId || '',
    apiBaseUrl: settings.whatsappApiBaseUrl || '',
    metaTemplateName: settings.whatsappMetaTemplateName || '',
    metaTemplateLang: settings.whatsappMetaTemplateLang || 'ar',
    sendReceiptImage: settings.whatsappSendReceiptImage !== false,
  };
}

interface SettingsWhatsAppNotifyPanelProps {
  visible: boolean;
  draft: WhatsAppNotifyDraft;
  adminToken: string;
  onChangeDraft: (patch: Partial<WhatsAppNotifyDraft>) => void;
}

export default function SettingsWhatsAppNotifyPanel({
  visible,
  draft,
  adminToken,
  onChangeDraft,
}: SettingsWhatsAppNotifyPanelProps) {
  const activeMeta =
    WHATSAPP_PROVIDERS_META.find((p) => p.id === draft.provider) || WHATSAPP_PROVIDERS_META[0];
  const [showGuide, setShowGuide] = useState<boolean>(
    !draft.recipients.trim() && !draft.apiBaseUrl.trim()
  );
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [testing, setTesting] = useState<boolean>(false);
  const [testFeedback, setTestFeedback] = useState<{ success: boolean; message: string } | null>(
    null
  );

  const handleTestWhatsApp = async () => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers['Authorization'] = `Bearer ${adminToken}`;
        headers['x-admin-token'] = adminToken;
      }
      const res = await fetch('/api/admin/whatsapp-test', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          provider: draft.provider,
          recipients: draft.recipients.trim(),
          prepGroupId: draft.prepGroupId.trim(),
          apiKey: draft.apiKey.trim(),
          instanceId: draft.instanceId.trim(),
          apiBaseUrl: draft.apiBaseUrl.trim(),
          metaTemplateName: draft.metaTemplateName.trim(),
          metaTemplateLang: draft.metaTemplateLang.trim() || 'ar',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setTestFeedback({
          success: true,
          message: stripUiEmojis(data.message || 'تم الإرسال بنجاح'),
        });
      } else {
        setTestFeedback({
          success: false,
          message: stripUiEmojis(
            data.error || 'فشل إرسال رسالة اختبار الواتساب — تحقق من إعدادات البوابة والمستلم'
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
    <div className={visible ? 'space-y-4 pt-6 mt-6 border-t-2 border-[#E8E0D5]' : 'hidden'}>
      <div className="flex items-start justify-between flex-wrap gap-3 border-b border-[#E8E0D5] pb-3">
        <div>
          <h3 className="text-base font-bold text-[#231710] flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-[#25D366]" />
            <span>إشعارات واتساب الفورية للطلبات الأونلاين</span>
          </h3>
          <p className="text-xs text-[#6B5644] mt-0.5">
            إرسال تفاصيل كل طلب جديد من الموقع تلقائياً إلى واتسابك الشخصي و/أو جروب فريق التجهيز فور تأكيد العميل.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowGuide((prev) => !prev)}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{showGuide ? 'إخفاء شرح البوابة' : `شرح الربط (${activeMeta.label})`}</span>
            {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <label className="flex items-center gap-2 cursor-pointer bg-white px-3.5 py-2 rounded-xl border border-[#E8E0D5]">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => onChangeDraft({ enabled: e.target.checked })}
              className="w-4 h-4 rounded text-[#231710] cursor-pointer"
            />
            <span className="text-xs font-bold text-[#231710]">تفعيل إشعارات واتساب</span>
          </label>
        </div>
      </div>

      {/* Provider Selector Grid */}
      <div className="space-y-2">
        <label className="block text-xs font-bold text-[#231710]">
          اختر بوابة إرسال الواتساب (يمكنك التبديل في أي وقت بدون تعديل كود)
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {WHATSAPP_PROVIDERS_META.map((p) => {
            const active = draft.provider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onChangeDraft({ provider: p.id });
                  setTestFeedback(null);
                }}
                className={`p-2.5 rounded-xl border text-right transition cursor-pointer ${
                  active
                    ? 'bg-[#231710] text-white border-[#231710] shadow-xs'
                    : 'bg-[#FAF6F0] hover:bg-white text-[#231710] border-[#E8E0D5]'
                }`}
              >
                <div className="text-xs font-extrabold">{p.label}</div>
                <div
                  className={`text-[10px] mt-0.5 leading-snug ${
                    active ? 'text-[#D4AF37]' : 'text-[#6B5644]'
                  }`}
                >
                  {p.badge}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Provider-Specific Arabic Setup Guide */}
      {showGuide && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-emerald-950 font-extrabold text-xs sm:text-sm">
              <BookOpen className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>خطوات تفعيل بوابة {activeMeta.label}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold">
              <span
                className={`px-2 py-0.5 rounded-full border ${
                  activeMeta.supportsGroups
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-amber-50 text-amber-900 border-amber-200'
                }`}
              >
                {activeMeta.supportsGroups
                  ? 'يدعم الإرسال المباشر للجروبات (@g.us)'
                  : 'إرسال للأرقام الشخصية (وتحويل يدوي للجروب)'}
              </span>
              {activeMeta.supportsImages && (
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-900 border border-blue-200">
                  يدعم إرسال صور الإيصالات
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeMeta.steps.map((item) => (
              <div
                key={item.step}
                className="bg-white border border-emerald-100 rounded-xl p-3 space-y-1.5"
              >
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-emerald-700 text-white text-xs font-black flex items-center justify-center shrink-0">
                    {item.step}
                  </span>
                  <h4 className="text-xs font-extrabold text-slate-900">{item.title}</h4>
                </div>
                <p className="text-[11px] text-slate-700 leading-relaxed pr-8">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Provider Configuration Form Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            {draft.provider === 'callmebot'
              ? 'رقمك الشخصي (أو عدة أرقام بصيغة الرقم:المفتاح في كل سطر)'
              : draft.provider === 'custom_webhook'
                ? 'أرقام/وجهات المستلمين المرفقة في Webhook (اختياري)'
                : 'رقمك الشخصي / أرقام الإدارة المستلمة (كل رقم بسطر أو بفاصلة)'}
          </label>
          <textarea
            rows={2}
            dir="ltr"
            value={draft.recipients}
            onChange={(e) => onChangeDraft({ recipients: e.target.value })}
            placeholder={
              draft.provider === 'callmebot'
                ? '201107677672\n201098765432:987654'
                : '201107677672'
            }
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            {activeMeta.supportsGroups
              ? 'معرّف جروب فريق التجهيز (@g.us) أو رقم زميل إضافي (اختياري)'
              : 'رقم زميل إضافي (اختياري — للتجهيز الموازي)'}
          </label>
          <textarea
            rows={2}
            dir="ltr"
            value={draft.prepGroupId}
            onChange={(e) => onChangeDraft({ prepGroupId: e.target.value })}
            placeholder={
              activeMeta.supportsGroups
                ? '120363012345678901@g.us'
                : draft.provider === 'callmebot'
                  ? '201012345678:APIKEY'
                  : '201012345678'
            }
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>

        {activeMeta.needsInstanceId && (
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              {activeMeta.instanceLabel}
            </label>
            <input
              type="text"
              dir="ltr"
              value={draft.instanceId}
              onChange={(e) => onChangeDraft({ instanceId: e.target.value })}
              placeholder={activeMeta.instancePlaceholder}
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
            />
          </div>
        )}

        {activeMeta.needsApiKey && (
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              {activeMeta.apiKeyLabel}
            </label>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                dir="ltr"
                value={draft.apiKey}
                onChange={(e) => onChangeDraft({ apiKey: e.target.value })}
                placeholder={activeMeta.apiKeyPlaceholder}
                className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 pl-10 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                title={showApiKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6B5644] hover:text-[#231710] cursor-pointer"
              >
                {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        {activeMeta.needsBaseUrl && (
          <div className={activeMeta.needsInstanceId ? 'sm:col-span-2' : ''}>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              {activeMeta.baseUrlLabel}
            </label>
            <input
              type="url"
              dir="ltr"
              value={draft.apiBaseUrl}
              onChange={(e) => onChangeDraft({ apiBaseUrl: e.target.value })}
              placeholder={activeMeta.baseUrlPlaceholder}
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
            />
          </div>
        )}

        {draft.provider === 'meta_cloud' && (
          <>
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1.5">
                اسم قالب Meta المعتمد (اختياري — اتركه فارغاً للنص الكامل المباشر)
              </label>
              <input
                type="text"
                dir="ltr"
                value={draft.metaTemplateName}
                onChange={(e) => onChangeDraft({ metaTemplateName: e.target.value })}
                placeholder="new_order_alert"
                className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1.5">
                لغة قالب Meta (افتراضي: ar)
              </label>
              <input
                type="text"
                dir="ltr"
                value={draft.metaTemplateLang}
                onChange={(e) => onChangeDraft({ metaTemplateLang: e.target.value })}
                placeholder="ar"
                className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
              />
            </div>
          </>
        )}

        {/* Toggles + Live Test Button */}
        <div className="sm:col-span-2 pt-3 border-t border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyOrders}
                onChange={(e) => onChangeDraft({ notifyOrders: e.target.checked })}
                className="rounded text-[#231710]"
              />
              <span>إشعار فوري بكل طلب أونلاين وإضافاته</span>
            </label>
            {activeMeta.supportsImages && (
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.sendReceiptImage}
                  onChange={(e) => onChangeDraft({ sendReceiptImage: e.target.checked })}
                  className="rounded text-[#231710]"
                />
                <span>إرسال صورة إيصال إنستاباي / فودافون كاش تلقائياً</span>
              </label>
            )}
          </div>

          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestWhatsApp()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{testing ? 'جاري الإرسال...' : 'إرسال إشعار واتساب تجريبي'}</span>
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
