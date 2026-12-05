'use client';

import React from 'react';
import { Palette, RotateCcw, Save, Sparkles } from 'lucide-react';
import type { StoreSettings, StoreThemeConfig, StoreThemeId } from '@/types/store';
import { getResolvedThemeConfig, STORE_THEMES } from '@/lib/defaults';

interface StorefrontThemeTabProps {
  settings: StoreSettings;
  themeDraft: StoreThemeConfig;
  setThemeDraft: React.Dispatch<React.SetStateAction<StoreThemeConfig>>;
  isDirty: boolean;
  saving?: boolean;
  onSave: () => void;
  onReset: () => void;
}

export default function StorefrontThemeTab({
  settings,
  themeDraft,
  setThemeDraft,
  isDirty,
  saving = false,
  onSave,
  onReset,
}: StorefrontThemeTabProps) {
  const liveTheme = getResolvedThemeConfig(settings);

  const handleSelectDraftThemePreset = (id: StoreThemeId) => {
    const preset = STORE_THEMES.find((t) => t.id === id);
    if (!preset) return;
    setThemeDraft((prev) => ({
      ...prev,
      themeId: preset.id,
      heroLayout: preset.defaults.heroLayout,
      navbarStyle: preset.defaults.navbarStyle,
      cardStyle: preset.defaults.cardStyle,
      borderRadius: preset.defaults.borderRadius,
    }));
  };

  const handleBorderRadiusDraft = (rad: 'rounded' | 'sharp' | 'pill') => {
    setThemeDraft((prev) => ({ ...prev, borderRadius: rad }));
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
              الهوية البصرية وثيمات المتجر الإلكتروني
            </h3>
            <p className="text-[11px] text-slate-500">
              جرّب القالب البصري ونمط الحواف في المعاينة الحية أولاً، ثم اضغط «حفظ ونشر الثيم على اللايف» لاعتماده للعملاء.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-bold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>معاينة فورية قبل الحفظ والنشر</span>
        </span>
      </div>

      {/* Theme Preset Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {STORE_THEMES.map((theme) => {
          const isSelectedDraft = themeDraft.themeId === theme.id;
          const isLiveSaved = liveTheme.themeId === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              disabled={saving}
              onClick={() => handleSelectDraftThemePreset(theme.id)}
              className={`text-right p-4 rounded-xl border-2 transition cursor-pointer relative disabled:opacity-60 ${
                isSelectedDraft
                  ? 'border-blue-700 bg-blue-50/40 shadow-sm'
                  : 'border-slate-200 hover:border-slate-400 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="font-cairo font-black text-xs sm:text-sm text-slate-900">
                  {theme.name}
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                    theme.isDark
                      ? 'bg-zinc-900 text-amber-300 border-zinc-700'
                      : 'bg-amber-50 text-amber-900 border-amber-200'
                  }`}
                >
                  {theme.isDark ? 'وضع داكن فاخر' : 'وضع نهاري مشرق'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {theme.description}
              </p>
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100 gap-2">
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
                <div className="flex items-center gap-1.5">
                  {isLiveSaved && (
                    <span className="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                      المنشور لايف
                    </span>
                  )}
                  {isSelectedDraft && (
                    <span className="text-[10px] font-black bg-[#D4AF37] text-[#231710] px-2.5 py-0.5 rounded-full">
                      {isLiveSaved ? 'النشط' : 'المحدد للمعاينة'}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Border Radius Controls */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-extrabold text-slate-900">
            نمط حواف البطاقات والأزرار
          </div>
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
              onClick={() => handleBorderRadiusDraft(rad.id)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer disabled:opacity-60 ${
                themeDraft.borderRadius === rad.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {rad.label}
            </button>
          ))}
        </div>
      </div>

      {/* Draft Publish / Discard Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
        {isDirty ? (
          <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
            الثيم المختار قيد المعاينة الحية ولم يُنشر على اللايف بعد
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">
            الهوية المختارة مطابقة تماماً للموقع اللايف.
          </span>
        )}
        <div className="flex items-center gap-2">
          {isDirty && (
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
            type="button"
            disabled={!isDirty || saving}
            onClick={onSave}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري النشر...' : 'حفظ ونشر الثيم على اللايف'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
