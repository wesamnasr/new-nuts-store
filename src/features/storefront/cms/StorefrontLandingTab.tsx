'use client';

import React from 'react';
import { RotateCcw, Save } from 'lucide-react';
import type { StorePageContent } from '@/types/store';
import { preventEnterFormSubmit } from '@/lib/form-guards';

interface StorefrontLandingTabProps {
  pageDraft: StorePageContent;
  setPageDraft: React.Dispatch<React.SetStateAction<StorePageContent>>;
  announcementText: string;
  setAnnouncementText: (val: string) => void;
  isDirty?: boolean;
  onReset?: () => void;
  saving?: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export default function StorefrontLandingTab({
  pageDraft,
  setPageDraft,
  announcementText,
  setAnnouncementText,
  isDirty = false,
  onReset,
  saving = false,
  onSubmit,
}: StorefrontLandingTabProps) {
  return (
    <form
      onSubmit={onSubmit}
      onKeyDown={preventEnterFormSubmit}
      className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5"
    >
      <div className="space-y-3">
        <h3 className="font-cairo font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">
          شريط الإعلان العلوي والواجهة الرئيسية (Hero)
        </h3>

        <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <span className="text-xs font-bold text-slate-800">
            إظهار شريط الإعلان العلوي المتحرك
          </span>
          <input
            type="checkbox"
            checked={pageDraft.showAnnouncementBar}
            onChange={(e) =>
              setPageDraft({ ...pageDraft, showAnnouncementBar: e.target.checked })
            }
            className="w-4 h-4 accent-blue-700"
          />
        </label>

        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">
            نص شريط الإعلان العلوي
          </label>
          <input
            type="text"
            value={announcementText}
            onChange={(e) => setAnnouncementText(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium outline-none focus:border-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              بداية العنوان الرئيسي
            </label>
            <input
              type="text"
              value={pageDraft.heroTitlePrefix}
              onChange={(e) =>
                setPageDraft({ ...pageDraft, heroTitlePrefix: e.target.value })
              }
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              الكلمة المميزة في العنوان
            </label>
            <input
              type="text"
              value={pageDraft.heroTitleHighlight}
              onChange={(e) =>
                setPageDraft({ ...pageDraft, heroTitleHighlight: e.target.value })
              }
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              تكملة العنوان
            </label>
            <input
              type="text"
              value={pageDraft.heroTitleSuffix}
              onChange={(e) =>
                setPageDraft({ ...pageDraft, heroTitleSuffix: e.target.value })
              }
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">
            الوصف التسويقي تحت العنوان الرئيسي
          </label>
          <textarea
            rows={2}
            value={pageDraft.heroDescription}
            onChange={(e) =>
              setPageDraft({ ...pageDraft, heroDescription: e.target.value })
            }
            className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              نص الزر الرئيسي (CTA)
            </label>
            <input
              type="text"
              value={pageDraft.heroPrimaryCtaText}
              onChange={(e) =>
                setPageDraft({ ...pageDraft, heroPrimaryCtaText: e.target.value })
              }
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              وجهة الزر الرئيسي (الرابط)
            </label>
            <select
              value={pageDraft.heroPrimaryCtaUrl || ''}
              onChange={(e) =>
                setPageDraft({
                  ...pageDraft,
                  heroPrimaryCtaUrl: e.target.value || undefined,
                })
              }
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
            >
              <option value="">تلقائي حسب نص الزر (/shop أو /build-box)</option>
              <option value="/shop">تصفح المتجر بالكامل (/shop)</option>
              <option value="/build-box">استوديو صمّم بوكسك (/build-box)</option>
              <option value="/coffee-blender">معمل توليفات البن (/coffee-blender)</option>
              <option value="/#special-offers">قسم العروض الخاطفة (/#special-offers)</option>
              <option value="/vip">نادي ومحفظة VIP (/vip)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              رابط صورة البانر الرئيسي
            </label>
            <input
              type="text"
              dir="ltr"
              value={pageDraft.heroImage}
              onChange={(e) => setPageDraft({ ...pageDraft, heroImage: e.target.value })}
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Section Visibility Switches */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <h3 className="font-cairo font-bold text-sm text-slate-900">
          الأقسام الظاهرة والمخفية في صفحة الهبوط
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {[
            { key: 'showFlashDealsSection' as const, label: 'قسم العروض الخاطفة والخصومات' },
            { key: 'showCustomBoxBanner' as const, label: 'بانر صمّم بوكسك المخصص' },
            { key: 'showMixedBoxesSection' as const, label: 'قسم البوكسات الجاهزة والهدايا' },
            { key: 'showCoffeeBlenderBanner' as const, label: 'بانر معمل توليفات البن' },
            { key: 'showCouponsSection' as const, label: 'قسم كوبونات الخصم' },
            { key: 'showTrustSection' as const, label: 'قسم لماذا تختارنا وضمان الجودة' },
            { key: 'showFloatingWhatsapp' as const, label: 'زر الواتساب العائم للعملاء' },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
            >
              <span className="text-xs font-bold text-slate-800">{item.label}</span>
              <input
                type="checkbox"
                checked={pageDraft[item.key] !== false}
                onChange={(e) =>
                  setPageDraft({ ...pageDraft, [item.key]: e.target.checked })
                }
                className="w-4 h-4 accent-blue-700 shrink-0"
              />
            </label>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
        {isDirty ? (
          <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
            تعديلات غير محفوظة — معروضة الآن في المعاينة الحية قبل النشر
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">
            أي تعديل هنا يظهر فوراً في الصورة المصغرة قبل الحفظ النهائي.
          </span>
        )}
        <div className="flex items-center gap-2">
          {isDirty && onReset && (
            <button
              type="button"
              disabled={saving}
              onClick={onReset}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تراجع</span>
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري النشر...' : 'حفظ ونشر صفحة الهبوط على اللايف'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
