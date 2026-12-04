'use client';

import React, { useState } from 'react';
import { CheckCircle2, CloudDownload, RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { StoreSettings } from '@/types/store';

interface SettingsDesktopUpdatesPanelProps {
  visible: boolean;
  settings: StoreSettings;
  versionDraft: string;
  urlDraft: string;
  notesDraft: string;
  sha256Draft: string;
  onVersionChange: (val: string) => void;
  onUrlChange: (val: string) => void;
  onNotesChange: (val: string) => void;
  onSha256Change: (val: string) => void;
}

interface ManifestCheckResult {
  ok: boolean;
  version?: string;
  downloadUrl?: string;
  publishedAt?: string;
  error?: string;
}

export default function SettingsDesktopUpdatesPanel({
  visible,
  settings,
  versionDraft,
  urlDraft,
  notesDraft,
  sha256Draft,
  onVersionChange,
  onUrlChange,
  onNotesChange,
  onSha256Change,
}: SettingsDesktopUpdatesPanelProps) {
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<ManifestCheckResult | null>(null);

  const handleCheckManifest = async () => {
    setChecking(true);
    setCheckResult(null);
    try {
      const res = await fetch('/api/desktop-update', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.version) {
        setCheckResult({
          ok: true,
          version: String(data.version || ''),
          downloadUrl: String(data.downloadUrl || ''),
          publishedAt: String(data.publishedAt || ''),
        });
      } else {
        setCheckResult({ ok: false, error: 'تعذر قراءة بيانات التحديث من السيرفر.' });
      }
    } catch (err: unknown) {
      setCheckResult({
        ok: false,
        error: `خطأ اتصال: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setChecking(false);
    }
  };

  const formattedPublishedAt = settings.desktopUpdatePublishedAt
    ? new Date(settings.desktopUpdatePublishedAt).toLocaleString('ar-EG')
    : 'لم يتم النشر بعد';

  return (
    <div className={visible ? 'space-y-5' : 'hidden'}>
      <div className="border-b border-[#E8E0D5] pb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
            <CloudDownload className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#231710]">
              نشر التحديث التلقائي لبرنامج الديسكتوب (Windows POS)
            </h3>
            <p className="text-xs text-[#6B5644] mt-0.5">
              انشر إصداراً جديداً ليتم إشعار وتحديث أجهزة الكاشير تلقائياً دون مسح قواعد البيانات المحلية أو طابور الأوفلاين.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={checking}
          onClick={() => void handleCheckManifest()}
          className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'جاري الفحص...' : 'فحص التحديث المنشور حالياً'}</span>
        </button>
      </div>

      {/* Live Status Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5 text-xs">
        <div>
          <span className="text-[11px] font-bold text-[#6B5644] block">الإصدار المحفوظ حالياً</span>
          <span className="font-mono font-extrabold text-[#231710] text-sm">
            {settings.desktopUpdateVersion || 'غير محدد'}
          </span>
        </div>
        <div>
          <span className="text-[11px] font-bold text-[#6B5644] block">آخر تاريخ نشر</span>
          <span className="font-bold text-[#231710]">{formattedPublishedAt}</span>
        </div>
        <div>
          <span className="text-[11px] font-bold text-[#6B5644] block">سلامة البيانات المحلية</span>
          <span className="inline-flex items-center gap-1 font-bold text-emerald-800">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>محمية (تحديث آمن بدون مسح)</span>
          </span>
        </div>
      </div>

      {/* Release Inputs */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              رقم الإصدار الجديد (مثال: 1.2.1)
            </label>
            <input
              type="text"
              dir="ltr"
              value={versionDraft}
              onChange={(e) => onVersionChange(e.target.value)}
              placeholder="1.2.1"
              className="w-full bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-[#231710] outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              رابط تحميل ملف التثبيت المباشر (.exe)
            </label>
            <input
              type="text"
              dir="ltr"
              value={urlDraft}
              onChange={(e) => onUrlChange(e.target.value)}
              placeholder="https://github.com/.../releases/download/v1.2.1/Hafsa-POS-Setup.exe"
              className="w-full bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2 text-xs font-mono text-[#231710] outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              ملاحظات التحديث التي تظهر للكاشير عند وجود إصدار جديد
            </label>
            <textarea
              rows={3}
              value={notesDraft}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="مثال: تحسينات سرعة طباعة الفاتورة الحرارية، دعم استيراد ملفات Excel، وإصلاحات استقرار..."
              className="w-full bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2 text-xs text-[#231710] outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              بصمة التحقق SHA-256 (اختياري)
            </label>
            <input
              type="text"
              dir="ltr"
              value={sha256Draft}
              onChange={(e) => onSha256Change(e.target.value)}
              placeholder="اتركه فارغاً إن لم يتوفر"
              className="w-full bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2 text-xs font-mono text-[#231710] outline-none"
            />
            <p className="text-[11px] text-[#6B5644] mt-1.5 leading-relaxed">
              تُستخدم للتحقق من سلامة ملف التثبيت بعد التحميل قبل تشغيله تلقائياً.
            </p>
          </div>
        </div>
      </div>

      {/* Live Manifest Verification Feedback */}
      {checkResult && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            checkResult.ok
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : 'bg-rose-50 border-rose-300 text-rose-950'
          }`}
        >
          {checkResult.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1 min-w-0">
            {checkResult.ok ? (
              <>
                <div className="font-extrabold">
                  نقطة التحديث التلقائي تعمل بنجاح — الإصدار النشط: {checkResult.version}
                </div>
                <div className="text-[11px] text-emerald-900 break-all" dir="ltr">
                  {checkResult.downloadUrl || 'تنبيه: لم يتم إدخال رابط تحميل .exe بعد'}
                </div>
              </>
            ) : (
              <div className="font-bold">{checkResult.error}</div>
            )}
          </div>
        </div>
      )}

      {/* Quick Publishing Steps */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-1.5 text-xs text-blue-950">
        <div className="font-extrabold">كيف يعمل التحديث التلقائي لأجهزة الكاشير؟</div>
        <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-blue-900">
          <li>ارفع ملف التثبيت الجديد لبرنامج الديسكتوب وانسخ رابط التحميل المباشر الخاص به.</li>
          <li>اكتب رقم الإصدار الأعلى (مثلاً 1.2.1 بدلاً من 1.2.0) والصق الرابط والملاحظات ثم اضغط «حفظ التغييرات».</li>
          <li>عند فتح برنامج الكاشير على أي جهاز أو الضغط على «فحص التحديثات»، سيكتشف الإصدار الجديد ويقوم بالتحديث دون المساس بالفواتير أو بيانات الأوفلاين.</li>
        </ol>
      </div>
    </div>
  );
}
