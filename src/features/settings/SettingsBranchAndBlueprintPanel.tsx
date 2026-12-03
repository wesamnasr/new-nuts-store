'use client';

import React from 'react';
import { Check, Palette } from 'lucide-react';
import type {
  StoreFeatureFlags,
  StoreSettings,
  StoreThemeConfig,
  StoreThemeId,
} from '@/types/store';
import { STORE_THEMES } from '@/lib/defaults';

interface SettingsBranchAndBlueprintPanelProps {
  settingsSubTab: string;
  settings: StoreSettings;
  themeDraft: StoreThemeConfig;
  featureFlagsDraft: StoreFeatureFlags;
  posWorkModeDraft: 'daily' | 'shift';
  allowOutOfStockSaleDraft: boolean;
  desktopUpdateVersionDraft: string;
  desktopUpdateUrlDraft: string;
  desktopUpdateNotesDraft: string;
  currencySymbolDraft: string;
  orderPrefixDraft: string;
  cityNameDraft: string;
  bandarShippingCostDraft: number;
  villagesShippingCostDraft: number;
  minOrderVillagesDraft: number;
  bandarZonesText: string;
  villageZonesText: string;
  deliveryBatchesText: string;
  onBorderRadiusChange: (rad: 'rounded' | 'sharp' | 'pill') => void;
  onSelectThemePreset: (id: StoreThemeId) => void;
  onFeatureFlagsChange: (next: StoreFeatureFlags) => void;
  onPosWorkModeChange: (mode: 'daily' | 'shift') => void;
  onAllowOutOfStockChange: (val: boolean) => void;
  onDesktopUpdateVersionChange: (val: string) => void;
  onDesktopUpdateUrlChange: (val: string) => void;
  onDesktopUpdateNotesChange: (val: string) => void;
  onCurrencySymbolChange: (val: string) => void;
  onOrderPrefixChange: (val: string) => void;
  onCityNameChange: (val: string) => void;
  onBandarShippingCostChange: (val: number) => void;
  onVillagesShippingCostChange: (val: number) => void;
  onMinOrderVillagesChange: (val: number) => void;
  onBandarZonesTextChange: (val: string) => void;
  onVillageZonesTextChange: (val: string) => void;
  onDeliveryBatchesTextChange: (val: string) => void;
}

export default function SettingsBranchAndBlueprintPanel({
  settingsSubTab,
  settings,
  themeDraft,
  featureFlagsDraft,
  posWorkModeDraft,
  allowOutOfStockSaleDraft,
  desktopUpdateVersionDraft,
  desktopUpdateUrlDraft,
  desktopUpdateNotesDraft,
  currencySymbolDraft,
  orderPrefixDraft,
  cityNameDraft,
  bandarShippingCostDraft,
  villagesShippingCostDraft,
  minOrderVillagesDraft,
  bandarZonesText,
  villageZonesText,
  deliveryBatchesText,
  onBorderRadiusChange,
  onSelectThemePreset,
  onFeatureFlagsChange,
  onPosWorkModeChange,
  onAllowOutOfStockChange,
  onDesktopUpdateVersionChange,
  onDesktopUpdateUrlChange,
  onDesktopUpdateNotesChange,
  onCurrencySymbolChange,
  onOrderPrefixChange,
  onCityNameChange,
  onBandarShippingCostChange,
  onVillagesShippingCostChange,
  onMinOrderVillagesChange,
  onBandarZonesTextChange,
  onVillageZonesTextChange,
  onDeliveryBatchesTextChange,
}: SettingsBranchAndBlueprintPanelProps) {
  return (
    <>
      {/* Sub-Tab 1: بيانات الفرع */}
      <div className={settingsSubTab === 'branch' ? 'space-y-4' : 'hidden'}>
        <div className="border-b border-[#E8E0D5] pb-3">
          <h3 className="text-base font-bold text-[#231710]">بيانات الفرع والتواصل</h3>
          <p className="text-xs text-[#6B5644] mt-0.5">
            الاسم التجاري للمتجر، عنوان الفرع، مواعيد العمل، وأرقام خدمة العملاء.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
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
          <div className="md:col-span-2 xl:col-span-3">
            <label className="block text-xs font-bold text-[#231710] mb-1.5">نص الشريط العلوي للمتجر</label>
            <input name="announcementText" defaultValue={settings.announcementText} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-medium text-[#231710] focus:outline-none focus:border-[#231710]" />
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
          <div className="md:col-span-2 xl:col-span-3">
            <label className="block text-xs font-bold text-[#231710] mb-1.5">رابط موقع الفرع على خرائط جوجل</label>
            <input name="googleMapsUrl" dir="ltr" defaultValue={settings.googleMapsUrl || ''} placeholder="https://maps.google.com/?q=Cairo+Egypt" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2 text-sm font-mono text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
        </div>
      </div>

      {/* Sub-Tab 1B: الهوية والثيمات والموديولات */}
      <div className={settingsSubTab === 'blueprint' ? 'space-y-5' : 'hidden'}>
        <div className="border-b border-[#E8E0D5] pb-3 flex items-start justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-base font-bold text-[#231710] flex items-center gap-2">
              <Palette className="w-4 h-4 text-[#9A6836]" />
              <span>تخصيص الهوية البصرية والموديولات والمنطقة</span>
            </h3>
            <p className="text-xs text-[#6B5644] mt-0.5">
              تحكم كامل في الثيم اللوني للمتجر، تفعيل أو إخفاء الموديولات حسب نشاطك التجاري، والعملة ونطاق التوصيل.
            </p>
          </div>
        </div>

        {/* 1. Multi-Industry Theme Selector */}
        <div className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <label className="text-xs font-bold text-[#231710]">
              1. اختر الثيم البصري للمتجر (معاينة فورية حية):
            </label>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[#6B5644] font-medium">حواف البطاقات والأزرار:</span>
              {([
                { id: 'rounded', label: 'دائري ناعم' },
                { id: 'sharp', label: 'هندسي حاد' },
                { id: 'pill', label: 'انسيابي كامل' },
              ] as const).map((rad) => (
                <button
                  key={rad.id}
                  type="button"
                  onClick={() => onBorderRadiusChange(rad.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    themeDraft.borderRadius === rad.id
                      ? 'bg-[#231710] text-white border-[#231710]'
                      : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                  }`}
                >
                  {rad.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {STORE_THEMES.map((thm) => {
              const isSelected = themeDraft.themeId === thm.id;
              return (
                <button
                  key={thm.id}
                  type="button"
                  onClick={() => onSelectThemePreset(thm.id)}
                  className={`text-right p-3.5 rounded-2xl border-2 transition cursor-pointer space-y-2 ${
                    isSelected ? 'border-[#231710] bg-[#FAF6F0] shadow-sm' : 'border-[#E8E0D5] bg-white hover:border-[#C8B8A6]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-[#231710]">{thm.name}</span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${thm.isDark ? 'bg-zinc-900 text-amber-300 border-zinc-700' : 'bg-amber-50 text-amber-900 border-amber-200'}`}>
                      {thm.isDark ? 'وضع داكن فاخر' : 'وضع نهاري مشرق'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6B5644] leading-relaxed">{thm.description}</p>
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full border border-black/15" style={{ backgroundColor: thm.swatches.primary }} title="اللون الأساسي" />
                      <span className="w-5 h-5 rounded-full border border-black/15" style={{ backgroundColor: thm.swatches.accent }} title="اللون المميز" />
                      <span className="w-5 h-5 rounded-full border border-black/15" style={{ backgroundColor: thm.swatches.bg }} title="لون الخلفية" />
                    </div>
                    {isSelected && (
                      <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>مفعل حالياً</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Modular Feature Flags */}
        <div className="pt-4 border-t border-[#E8E0D5] space-y-3">
          <label className="block text-xs font-bold text-[#231710]">2. الموديولات التخصصية القابلة للتفعيل أو الإيقاف:</label>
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
              { key: 'enableVillageBatches' as const, title: 'نظام دورات التوصيل المجدولة للمناطق والضواحي', desc: 'تقسيم التوصيل إلى سريع داخل المدينة ودورات مجدولة للقرى' },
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

        {/* 2B. POS Operating Mode & Desktop Auto-Update */}
        <div className="pt-4 border-t border-[#E8E0D5] space-y-3">
          <label className="block text-xs font-bold text-[#231710]">
            2ب. قواعد تشغيل الكاشير والمخزون والتحديث الأونلاين للديسك توب:
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-extrabold text-slate-900">نظام تشغيل الكاشير (يومي / ورديات)</div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => onPosWorkModeChange('daily')} className={`p-2.5 rounded-xl text-xs font-bold border text-right cursor-pointer transition ${posWorkModeDraft === 'daily' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-300'}`}>
                  <div>العمل اليومي المباشر</div>
                  <div className={`text-[10px] mt-0.5 ${posWorkModeDraft === 'daily' ? 'text-blue-100' : 'text-slate-500'}`}>بيع مباشر يومي بدون إلزام فتح وردية</div>
                </button>
                <button type="button" onClick={() => onPosWorkModeChange('shift')} className={`p-2.5 rounded-xl text-xs font-bold border text-right cursor-pointer transition ${posWorkModeDraft === 'shift' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-300'}`}>
                  <div>نظام الورديات الإلزامي</div>
                  <div className={`text-[10px] mt-0.5 ${posWorkModeDraft === 'shift' ? 'text-blue-100' : 'text-slate-500'}`}>لا يفتح الكاشير إلا باسم وكلمة سر الموظف والافتتاحي</div>
                </button>
              </div>
            </div>

            <label className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-extrabold text-emerald-950">السماح بالبيع حتى مع عدم توفر الكمية (كاشير + أونلاين)</div>
                <div className="text-[11px] text-emerald-800 mt-0.5">يتيح إتمام البيع عند وجود البضاعة فعلياً بالمحل قبل تحديث رصيدها في المخزن</div>
              </div>
              <input type="checkbox" checked={allowOutOfStockSaleDraft} onChange={(e) => onAllowOutOfStockChange(e.target.checked)} className="w-5 h-5 accent-emerald-700 shrink-0" />
            </label>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2.5">
            <div className="text-xs font-extrabold text-blue-950">نشر تحديث أونلاين لبرنامج الديسك توب (تحديث تلقائي بدون مسح البيانات)</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">رقم الإصدار الجديد (مثال: 1.2.0)</label>
                <input type="text" dir="ltr" value={desktopUpdateVersionDraft} onChange={(e) => onDesktopUpdateVersionChange(e.target.value)} placeholder="1.2.0" className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">رابط تحميل ملف التثبيت المباشر (.exe)</label>
                <input type="text" dir="ltr" value={desktopUpdateUrlDraft} onChange={(e) => onDesktopUpdateUrlChange(e.target.value)} placeholder="https://github.com/.../releases/download/v1.2.0/Hafsa-POS-Setup.exe" className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">ملاحظات التحديث للمستخدم (اختياري)</label>
              <input type="text" value={desktopUpdateNotesDraft} onChange={(e) => onDesktopUpdateNotesChange(e.target.value)} placeholder="مثال: تحسينات طباعة الفاتورة والدرج وإصلاحات سريعة..." className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs" />
            </div>
          </div>
        </div>

        {/* 3. Currency, Order Prefix & Local Delivery Geography */}
        <div className="pt-4 border-t border-[#E8E0D5] space-y-4">
          <label className="block text-xs font-bold text-[#231710]">3. العملة، بادئة الفواتير، والنطاق الجغرافي للتوصيل المحلي:</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">رمز العملة (ج.م / ر.س / د.إ)</label>
              <input type="text" value={currencySymbolDraft} onChange={(e) => onCurrencySymbolChange(e.target.value)} placeholder="ج.م" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">بادئة أرقام الفواتير (مثال: NUT أو POS)</label>
              <input type="text" dir="ltr" value={orderPrefixDraft} onChange={(e) => onOrderPrefixChange(e.target.value.toUpperCase())} placeholder="NUT" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#231710]" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">اسم المدينة / نطاق الفرع الرئيسي</label>
              <input type="text" value={cityNameDraft} onChange={(e) => onCityNameChange(e.target.value)} placeholder="القاهرة / الرياض / الإسكندرية" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">رسوم التوصيل السريع داخل المدينة ({currencySymbolDraft})</label>
              <input type="number" min={0} value={bandarShippingCostDraft} onChange={(e) => onBandarShippingCostChange(Number(e.target.value))} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">رسوم توصيل الضواحي والقرى ({currencySymbolDraft})</label>
              <input type="number" min={0} value={villagesShippingCostDraft} onChange={(e) => onVillagesShippingCostChange(Number(e.target.value))} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">الحد الأدنى لطلبات الضواحي والقرى ({currencySymbolDraft})</label>
              <input type="number" min={0} value={minOrderVillagesDraft} onChange={(e) => onMinOrderVillagesChange(Number(e.target.value))} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">أحياء ومناطق المدينة (منطقة في كل سطر)</label>
              <textarea rows={4} value={bandarZonesText} onChange={(e) => onBandarZonesTextChange(e.target.value)} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs text-[#231710]" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">القرى والضواحي التابعة (منطقة في كل سطر)</label>
              <textarea rows={4} value={villageZonesText} onChange={(e) => onVillageZonesTextChange(e.target.value)} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs text-[#231710]" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#231710] mb-1">مواعيد دورات التوصيل (موعد في كل سطر)</label>
              <textarea rows={4} value={deliveryBatchesText} onChange={(e) => onDeliveryBatchesTextChange(e.target.value)} placeholder="دورة التوزيع الأولى (الساعة 2:00 ظهراً)" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs text-[#231710]" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
