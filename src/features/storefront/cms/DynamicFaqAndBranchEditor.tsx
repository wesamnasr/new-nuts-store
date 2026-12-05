'use client';

import React from 'react';
import { HelpCircle, Image as ImageIcon, Plus, ShieldCheck, Store, Trash2, Video } from 'lucide-react';
import type {
  AboutStoreZoneItem,
  HeroReelClipConfig,
  StoreFaqItem,
  StorePageContent,
  StoreSettings,
  TrustFeatureItem,
} from '@/types/store';
import {
  getResolvedAboutZones,
  getResolvedBranchMedia,
  getResolvedFaqItems,
  getResolvedHeroReelClips,
} from '@/lib/dynamic-storefront';

interface DynamicFaqAndBranchEditorProps {
  settings: StoreSettings;
  pageDraft: StorePageContent;
  setPageDraft: React.Dispatch<React.SetStateAction<StorePageContent>>;
}

export default function DynamicFaqAndBranchEditor({
  settings,
  pageDraft,
  setPageDraft,
}: DynamicFaqAndBranchEditorProps) {
  const effectiveSettings = React.useMemo(
    () => ({ ...settings, pageContent: pageDraft }),
    [settings, pageDraft]
  );

  const heroClips: HeroReelClipConfig[] = React.useMemo(
    () => getResolvedHeroReelClips(effectiveSettings),
    [effectiveSettings]
  );
  const faqItems: StoreFaqItem[] = React.useMemo(
    () => getResolvedFaqItems(effectiveSettings),
    [effectiveSettings]
  );
  const branchMedia = React.useMemo(
    () => getResolvedBranchMedia(effectiveSettings),
    [effectiveSettings]
  );
  const aboutZones: AboutStoreZoneItem[] = React.useMemo(
    () => getResolvedAboutZones(effectiveSettings),
    [effectiveSettings]
  );
  const trustFeatures: TrustFeatureItem[] = React.useMemo(
    () =>
      Array.isArray(pageDraft.trustFeatures) && pageDraft.trustFeatures.length > 0
        ? pageDraft.trustFeatures.slice(0, 4)
        : [
            { id: 'tf-1', icon: 'Flame', title: 'تحميص يومي طازج', description: '' },
            { id: 'tf-2', icon: 'Scale', title: 'أوزان على قد طلبك', description: '' },
            { id: 'tf-3', icon: 'Truck', title: 'توصيل سريع ٣٠ دقيقة', description: '' },
            { id: 'tf-4', icon: 'ShieldCheck', title: 'الدفع عند الاستلام', description: '' },
          ],
    [pageDraft.trustFeatures]
  );

  const updateTrustFeature = (idx: number, patch: Partial<TrustFeatureItem>) => {
    const next = trustFeatures.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    setPageDraft((prev) => ({ ...prev, trustFeatures: next }));
  };

  const updateHeroClip = (idx: number, patch: Partial<HeroReelClipConfig>) => {
    const next = heroClips.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    setPageDraft((prev) => ({ ...prev, heroReelClips: next }));
  };

  const updateFaq = (id: string, patch: Partial<StoreFaqItem>) => {
    const next = faqItems.map((f) => (f.id === id ? { ...f, ...patch } : f));
    setPageDraft((prev) => ({ ...prev, faqItems: next }));
  };

  const addFaq = () => {
    const next: StoreFaqItem[] = [
      ...faqItems,
      {
        id: `faq-${Date.now()}`,
        question: 'سؤال جديد للعملاء؟',
        answer: 'اكتب الإجابة الواضحة هنا...',
      },
    ];
    setPageDraft((prev) => ({ ...prev, faqItems: next }));
  };

  const deleteFaq = (id: string) => {
    const next = faqItems.filter((f) => f.id !== id);
    if (next.length === 0) return;
    setPageDraft((prev) => ({ ...prev, faqItems: next }));
  };

  const updateAboutZone = (id: string, patch: Partial<AboutStoreZoneItem>) => {
    const next = aboutZones.map((z) => (z.id === id ? { ...z, ...patch } : z));
    setPageDraft((prev) => ({ ...prev, aboutZones: next }));
  };

  return (
    <div className="space-y-5">
      {/* 1. Trust Strip Features */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <h3 className="font-cairo font-extrabold text-sm text-slate-900">
            عناصر شريط الثقة والضمان تحت البانر الرئيسي (٤ بطاقات)
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {trustFeatures.map((tf, idx) => (
            <div key={tf.id || idx} className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <select
                value={tf.icon}
                onChange={(e) => updateTrustFeature(idx, { icon: e.target.value })}
                className="bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-[11px] font-bold"
              >
                <option value="Flame">تحميص</option>
                <option value="Scale">ميزان</option>
                <option value="Truck">شحن</option>
                <option value="ShieldCheck">ضمان</option>
                <option value="Zap">سرعة</option>
                <option value="Crown">ملكي</option>
              </select>
              <input
                type="text"
                value={tf.title}
                onChange={(e) => updateTrustFeature(idx, { title: e.target.value })}
                className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none focus:border-blue-600"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 2. Hero Video Reel Clips */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
          <Video className="w-4 h-4 text-blue-700" />
          <h3 className="font-cairo font-extrabold text-sm text-slate-900">
            شريط مقاطع الفيديو المتتابع في البانر الرئيسي
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {heroClips.map((clip, idx) => (
            <div key={clip.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <input
                type="text"
                value={clip.label}
                onChange={(e) => updateHeroClip(idx, { label: e.target.value })}
                placeholder="عنوان المقطع"
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              />
              <input
                type="text"
                dir="ltr"
                value={clip.videoSrc}
                onChange={(e) => updateHeroClip(idx, { videoSrc: e.target.value })}
                placeholder="/videos/hero/01-nuts.mp4"
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-[11px] font-mono"
              />
              <input
                type="text"
                dir="ltr"
                value={clip.posterSrc}
                onChange={(e) => updateHeroClip(idx, { posterSrc: e.target.value })}
                placeholder="/images/products/royal-mix.webp"
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-[11px] font-mono"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 3. FAQ Editor */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-blue-700" />
            <h3 className="font-cairo font-extrabold text-sm text-slate-900">
              الأسئلة الشائعة في الصفحة الرئيسية ({faqItems.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={addFaq}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة سؤال</span>
          </button>
        </div>
        <div className="space-y-2.5">
          {faqItems.map((item) => (
            <div key={item.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={item.question}
                  onChange={(e) => updateFaq(item.id, { question: e.target.value })}
                  className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none focus:border-blue-600"
                />
                {faqItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteFaq(item.id)}
                    className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                    title="حذف السؤال"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={item.answer}
                onChange={(e) => updateFaq(item.id, { answer: e.target.value })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-blue-600"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 4. Branch Photos & About Pillars */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
          <Store className="w-4 h-4 text-amber-800" />
          <h3 className="font-cairo font-extrabold text-sm text-slate-900">
            صور الفرع وأركان صفحة «عن المحمصة» (/about)
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">شارة الفرع</label>
            <input
              type="text"
              value={branchMedia.branchBadgeLabel}
              onChange={(e) =>
                setPageDraft((prev) => ({ ...prev, branchBadgeLabel: e.target.value }))
              }
              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
              <ImageIcon className="w-3 h-3" />
              <span>صورة الواجهة الخارجية</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={branchMedia.exteriorImage}
              onChange={(e) =>
                setPageDraft((prev) => ({ ...prev, branchExteriorImage: e.target.value }))
              }
              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] font-mono"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
              <ImageIcon className="w-3 h-3" />
              <span>صورة المحل من الداخل</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={branchMedia.interiorImage}
              onChange={(e) =>
                setPageDraft((prev) => ({ ...prev, branchInteriorImage: e.target.value }))
              }
              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px] font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
          {aboutZones.map((zone) => (
            <div key={zone.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <input
                type="text"
                value={zone.title}
                onChange={(e) => updateAboutZone(zone.id, { title: e.target.value })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
