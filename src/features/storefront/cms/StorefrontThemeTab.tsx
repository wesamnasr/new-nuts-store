'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Palette, Sparkles } from 'lucide-react';
import type { StoreSettings, StoreThemeConfig, StoreThemeId } from '@/types/store';
import { getResolvedThemeConfig, STORE_THEMES } from '@/lib/defaults';

interface StorefrontThemeTabProps {
  settings: StoreSettings;
  saving?: boolean;
  setThemeOverride?: (cfg: StoreThemeConfig | null) => void;
  onUpdateStorePayload: (
    partial: Record<string, unknown>,
    successMessage: string
  ) => Promise<void | boolean>;
}

export default function StorefrontThemeTab({
  settings,
  saving = false,
  setThemeOverride,
  onUpdateStorePayload,
}: StorefrontThemeTabProps) {
  const [themeDraft, setThemeDraft] = useState<StoreThemeConfig>(() =>
    getResolvedThemeConfig(settings)
  );
  const lastThemeSigRef = useRef<string>(JSON.stringify(settings.themeConfig || null));

  useEffect(() => {
    const sig = JSON.stringify(settings.themeConfig || null);
    if (sig === lastThemeSigRef.current) return;
    lastThemeSigRef.current = sig;
    setThemeDraft(getResolvedThemeConfig(settings));
  }, [settings]);

  const handleSelectAdminThemePreset = async (id: StoreThemeId) => {
    const preset = STORE_THEMES.find((t) => t.id === id);
    if (!preset) return;
    const nextConfig: StoreThemeConfig = {
      ...themeDraft,
      themeId: preset.id,
      heroLayout: preset.defaults.heroLayout,
      navbarStyle: preset.defaults.navbarStyle,
      cardStyle: preset.defaults.cardStyle,
      borderRadius: preset.defaults.borderRadius,
    };
    setThemeDraft(nextConfig);
    setThemeOverride?.(nextConfig);
    await onUpdateStorePayload(
      { settings: { ...settings, themeConfig: nextConfig } },
      `تم تفعيل وحفظ ثيم «${preset.name}» على كامل المتجر الإلكتروني`
    );
  };

  const handleBorderRadiusChange = async (rad: 'rounded' | 'sharp' | 'pill') => {
    const nextTheme: StoreThemeConfig = { ...themeDraft, borderRadius: rad };
    setThemeDraft(nextTheme);
    setThemeOverride?.(nextTheme);
    await onUpdateStorePayload(
      { settings: { ...settings, themeConfig: nextTheme } },
      'تم حفظ نمط حواف البطاقات والأزرار بنجاح'
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0">
            <Palette className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-cairo font-extrabold text-sm text-slate-900">
              الهوية البصرية وثيمات المتجر الإلكتروني (تطبيق فوري)
            </h3>
            <p className="text-[11px] text-slate-500">
              اختر القالب البصري ونمط الحواف ليظهر لعملاء المتجر وصفحة الهبوط فوراً دون التأثير على شاشة الكاشير أو الإدارة.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>حفظ تلقائي عند الاختيار</span>
        </span>
      </div>

      {/* Theme Preset Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {STORE_THEMES.map((theme) => {
          const isActive = themeDraft.themeId === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              disabled={saving}
              onClick={() => void handleSelectAdminThemePreset(theme.id)}
              className={`text-right p-4 rounded-xl border-2 transition cursor-pointer relative disabled:opacity-60 ${
                isActive
                  ? 'border-[#231710] bg-[#FAF6F0] shadow-sm'
                  : 'border-slate-200 hover:border-slate-400 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="font-cairo font-black text-xs sm:text-sm text-[#231710]">
                  {theme.name}
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    theme.isDark
                      ? 'bg-zinc-900 text-amber-300 border-zinc-700'
                      : 'bg-amber-50 text-amber-900 border-amber-200'
                  }`}
                >
                  {theme.isDark ? 'وضع داكن فاخر' : 'وضع نهاري مشرق'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{theme.description}</p>
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-5 h-5 rounded-full border border-black/15 shadow-xs"
                    style={{ backgroundColor: theme.swatches.primary }}
                    title="اللون الأساسي"
                  />
                  <span
                    className="w-5 h-5 rounded-full border border-black/15 shadow-xs"
                    style={{ backgroundColor: theme.swatches.accent }}
                    title="اللون المميز"
                  />
                  <span
                    className="w-5 h-5 rounded-full border border-black/15 shadow-xs"
                    style={{ backgroundColor: theme.swatches.bg }}
                    title="لون الخلفية"
                  />
                </div>
                {isActive && (
                  <span className="text-[10px] font-black bg-[#D4AF37] text-[#231710] px-2.5 py-0.5 rounded-full">
                    الثيم النشط حالياً
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Border Radius Controls */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-extrabold text-slate-900">نمط حواف البطاقات والأزرار</div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            يتحكم في استدارة بطاقات المنتجات والأزرار في المتجر الإلكتروني.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([
            { id: 'rounded', label: 'دائري عصري' },
            { id: 'sharp', label: 'حاد فخم' },
            { id: 'pill', label: 'ناعم كبسولة' },
          ] as const).map((rad) => (
            <button
              key={rad.id}
              type="button"
              disabled={saving}
              onClick={() => void handleBorderRadiusChange(rad.id)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer disabled:opacity-60 ${
                themeDraft.borderRadius === rad.id
                  ? 'bg-[#231710] text-white border-[#231710]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {rad.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
