'use client';

import React from 'react';
import { Sliders } from 'lucide-react';
import type { StoreFeatureFlags, StoreSettings } from '@/types/store';

interface SettingsBranchAndBlueprintPanelProps {
  settingsSubTab: string;
  branchFormKey: number;
  settings: StoreSettings;
  featureFlagsDraft: StoreFeatureFlags;
  allowOutOfStockSaleDraft: boolean;
  currencySymbolDraft: string;
  orderPrefixDraft: string;
  onFeatureFlagsChange: (next: StoreFeatureFlags) => void;
  onAllowOutOfStockChange: (val: boolean) => void;
  onCurrencySymbolChange: (val: string) => void;
  onOrderPrefixChange: (val: string) => void;
}

export default function SettingsBranchAndBlueprintPanel({
  settingsSubTab,
  branchFormKey,
  settings,
  featureFlagsDraft,
  allowOutOfStockSaleDraft,
  currencySymbolDraft,
  orderPrefixDraft,
  onFeatureFlagsChange,
  onAllowOutOfStockChange,
  onCurrencySymbolChange,
  onOrderPrefixChange,
}: SettingsBranchAndBlueprintPanelProps) {
  return (
    <>
      {/* Sub-Tab 1: بيانات الفرع */}
      <div className={settingsSubTab === 'branch' ? 'space-y-4' : 'hidden'}>
        <div className="border-b border-[#E8E0D5] pb-3">
          <h3 className="text-base font-bold text-[#231710]">بيانات الفرع والتواصل والعملة</h3>
          <p className="text-xs text-[#6B5644] mt-0.5">
            الاسم التجاري للمتجر، عنوان الفرع، مواعيد العمل، أرقام خدمة العملاء، العملة، وبادئة الفواتير.
          </p>
        </div>

        <div key={`branch-${branchFormKey}`} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">الاسم التجاري للمتجر</label>
            <input name="storeName" defaultValue={settings.storeName} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-medium text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">الشعار اللفظي للمتجر</label>
            <input name="tagline" defaultValue={settings.tagline} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-medium text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">مواعيد العمل اليومية</label>
            <input name="workingHours" defaultValue={settings.workingHours} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">عنوان الفرع الرئيسي</label>
            <input name="address" defaultValue={settings.address} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">رقم واتساب لاستقبال الطلبات (بكود الدولة 20)</label>
            <input name="whatsappNumber" defaultValue={settings.whatsappNumber} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-mono text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">رقم هاتف خدمة العملاء</label>
            <input name="supportPhone" defaultValue={settings.supportPhone} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-mono text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">رمز العملة (ج.م / ر.س / د.إ)</label>
            <input
              type="text"
              value={currencySymbolDraft}
              onChange={(e) => onCurrencySymbolChange(e.target.value)}
              placeholder="ج.م"
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">بادئة أرقام الفواتير (مثال: NUT أو POS)</label>
            <input
              type="text"
              dir="ltr"
              value={orderPrefixDraft}
              onChange={(e) => onOrderPrefixChange(e.target.value.toUpperCase())}
              placeholder="NUT"
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
            />
          </div>
          <div className="md:col-span-2 xl:col-span-1">
            <label className="block text-xs font-bold text-[#231710] mb-1.5">رابط موقع الفرع على خرائط جوجل</label>
            <input name="googleMapsUrl" dir="ltr" defaultValue={settings.googleMapsUrl || ''} placeholder="https://maps.google.com/?q=Cairo+Egypt" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-mono text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">رابط صفحة فيسبوك الرسمية</label>
            <input name="facebookPageUrl" dir="ltr" defaultValue={settings.facebookPageUrl || ''} placeholder="https://www.facebook.com/..." className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-mono text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">رابط صفحة إنستجرام (اختياري)</label>
            <input name="instagramUrl" dir="ltr" defaultValue={settings.instagramUrl || ''} placeholder="https://www.instagram.com/..." className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-mono text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-[11px] text-slate-600">
          ملاحظة: إعدادات الهوية والثيمات، شريط الإعلان العلوي، مناطق وأسعار التوصيل المحلي والقرى، والدفع والشحن الأونلاين أصبحت موحّدة داخل قسم <strong>المتجر الإلكتروني</strong>.
        </div>
      </div>

      {/* Sub-Tab: موديولات النظام وقواعد التشغيل */}
      <div className={settingsSubTab === 'modules' ? 'space-y-5' : 'hidden'}>
        <div className="border-b border-[#E8E0D5] pb-3 flex items-start justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-base font-bold text-[#231710] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#9A6836]" />
              <span>موديولات النظام وقواعد تشغيل الكاشير والمخزون</span>
            </h3>
            <p className="text-xs text-[#6B5644] mt-0.5">
              تحكم في تفعيل أو إخفاء الموديولات التخصصية وقنوات البيع في الكاشير وقواعد البيع والمخزون.
            </p>
          </div>
        </div>

        {/* 1. Modular Feature Flags */}
        <div className="space-y-3">
          <label className="block text-xs font-bold text-[#231710]">1. الموديولات التخصصية القابلة للتفعيل أو الإيقاف:</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-bold text-[#231710]">موديول معمل الخلطات والتوليفات الخاصة</span>
                <input type="checkbox" checked={featureFlagsDraft.enableCoffeeBlender !== false} onChange={(e) => onFeatureFlagsChange({ ...featureFlagsDraft, enableCoffeeBlender: e.target.checked })} className="w-4 h-4 rounded text-[#231710]" />
              </label>
              <input type="text" value={featureFlagsDraft.blenderModuleLabel || ''} onChange={(e) => onFeatureFlagsChange({ ...featureFlagsDraft, blenderModuleLabel: e.target.value })} placeholder="مسمى الموديول (مثال: معمل التوليفات / ركن العطور)" className="w-full bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1.5 text-xs text-[#231710]" />
            </div>

            <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-bold text-[#231710]">موديول تجميع البوكسات والباقات المخصصة</span>
                <input type="checkbox" checked={featureFlagsDraft.enableCustomBoxes !== false} onChange={(e) => onFeatureFlagsChange({ ...featureFlagsDraft, enableCustomBoxes: e.target.checked })} className="w-4 h-4 rounded text-[#231710]" />
              </label>
              <input type="text" value={featureFlagsDraft.boxesModuleLabel || ''} onChange={(e) => onFeatureFlagsChange({ ...featureFlagsDraft, boxesModuleLabel: e.target.value })} placeholder="مسمى الموديول (مثال: صمّم بوكس هداياك)" className="w-full bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1.5 text-xs text-[#231710]" />
            </div>

            {[
              { key: 'enableWeightScale' as const, title: 'الميزان الإلكتروني الحر وباركود الأوزان (PLU)', desc: 'يدعم البيع بالوزن أو المبلغ الحر في شاشة الكاشير' },
              { key: 'enableVipWallet' as const, title: 'نادي الولاء ومحفظة الكاش باك (VIP)', desc: 'تجميع واستبدال رصيد المكافآت برقم هاتف العميل' },
              { key: 'showCustomerDisplayBtn' as const, title: 'إظهار زر «شاشة العميل» في الكاشير', desc: 'للعرض المباشر للأسعار على شاشة ثانية أمام الزبون' },
              { key: 'showWhatsappPosChannel' as const, title: 'إظهار خيار البيع «واتساب» في الكاشير', desc: 'لتصنيف الفواتير الواردة عبر محادثات الواتساب' },
              { key: 'showGlassBarPosChannel' as const, title: 'إظهار خيار البيع «البار» في الكاشير', desc: 'لتصنيف طلبات الجلوس على كراسي بار القهوة' },
            ].map((flag) => (
              <label key={flag.key} className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-[#231710]">{flag.title}</div>
                  <div className="text-[11px] text-[#6B5644] mt-0.5">{flag.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={featureFlagsDraft[flag.key] !== false}
                  onChange={(e) => onFeatureFlagsChange({ ...featureFlagsDraft, [flag.key]: e.target.checked })}
                  className="w-4 h-4 rounded text-[#231710]"
                />
              </label>
            ))}
          </div>
        </div>

        {/* 2. POS Operating Mode & Out-of-Stock Policy */}
        <div className="pt-4 border-t border-[#E8E0D5] space-y-3">
          <label className="block text-xs font-bold text-[#231710]">
            2. قواعد تشغيل الكاشير والمخزون:
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-[#231710]">نظام تشغيل الكاشير (الورديات الإلزامي)</div>
                <span className="text-[10px] font-extrabold bg-[#231710] text-[#D4AF37] px-2 py-0.5 rounded-full">
                  مُثبّت ومُفعّل دائماً
                </span>
              </div>
              <p className="text-[11px] text-[#6B5A4E] leading-relaxed">
                لا يُسمح بأي عملية بيع لأي موظف (كاشير أو مدير أو محاسب) إلا بعد فتح وردية باسم الحساب المسجّل دخوله وإدخال المبلغ الافتتاحي وكلمة السر الخاصة به.
              </p>
            </div>

            <label className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-extrabold text-emerald-950">السماح بالبيع حتى مع عدم توفر الكمية (كاشير + أونلاين)</div>
                <div className="text-[11px] text-emerald-800 mt-0.5">يتيح إتمام البيع عند وجود البضاعة فعلياً بالمحل قبل تحديث رصيدها في المخزن</div>
              </div>
              <input type="checkbox" checked={allowOutOfStockSaleDraft} onChange={(e) => onAllowOutOfStockChange(e.target.checked)} className="w-5 h-5 accent-emerald-700 shrink-0" />
            </label>
          </div>
        </div>
      </div>
    </>
  );
}
