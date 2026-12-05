'use client';

import React from 'react';
import { Coffee, Gift } from 'lucide-react';
import type {
  DynamicBoxPresetConfig,
  DynamicCoffeeOriginConfig,
  DynamicCoffeeSpicingExtra,
  StorePageContent,
  StoreSettings,
} from '@/types/store';
import {
  getDefaultCoffeeBlenderConfig,
  getDefaultDynamicBoxPresets,
  getResolvedCoffeeOrigins,
  getResolvedCoffeeSpicingExtra,
  getResolvedPartitionedBoxPresets,
} from '@/lib/dynamic-storefront';
import { getCurrencySymbol } from '@/lib/defaults';
import { sanitizeDecimalInput } from '@/lib/form-guards';

interface DynamicBoxesAndCoffeeEditorProps {
  settings: StoreSettings;
  pageDraft: StorePageContent;
  setPageDraft: React.Dispatch<React.SetStateAction<StorePageContent>>;
}

export default function DynamicBoxesAndCoffeeEditor({
  settings,
  pageDraft,
  setPageDraft,
}: DynamicBoxesAndCoffeeEditorProps) {
  const currency = getCurrencySymbol(settings);

  const activeBoxPresets: DynamicBoxPresetConfig[] = React.useMemo(() => {
    const resolved = getResolvedPartitionedBoxPresets({ ...settings, pageContent: pageDraft });
    return (['roqan_4', 'family_6', 'vip_6'] as const).map((id) => {
      const p = resolved[id];
      return {
        id,
        title: p.title,
        subtitle: p.subtitle,
        badge: p.badge,
        slotsCount: p.slotsCount,
        gramsPerSlot: p.gramsPerSlot,
        basePrice: p.basePrice,
        packagingCost: p.packagingCost,
        minMarginPercent: p.minMarginPercent,
      };
    });
  }, [settings, pageDraft]);

  const activeCoffeeOrigins: DynamicCoffeeOriginConfig[] = React.useMemo(
    () => getResolvedCoffeeOrigins({ ...settings, pageContent: pageDraft }),
    [settings, pageDraft]
  );

  const activeSpicingExtra: DynamicCoffeeSpicingExtra = React.useMemo(
    () => getResolvedCoffeeSpicingExtra({ ...settings, pageContent: pageDraft }),
    [settings, pageDraft]
  );

  const updateBoxPreset = (
    id: DynamicBoxPresetConfig['id'],
    patch: Partial<DynamicBoxPresetConfig>
  ) => {
    const base = pageDraft.partitionedBoxPresets?.length
      ? activeBoxPresets
      : getDefaultDynamicBoxPresets();
    const next = base.map((item) => (item.id === id ? { ...item, ...patch } : item));
    setPageDraft((prev) => ({ ...prev, partitionedBoxPresets: next }));
  };

  const updateCoffeeOrigin = (
    id: DynamicCoffeeOriginConfig['id'],
    patch: Partial<DynamicCoffeeOriginConfig>
  ) => {
    const base = pageDraft.coffeeBlenderConfig?.origins?.length
      ? activeCoffeeOrigins
      : getDefaultCoffeeBlenderConfig().origins;
    const nextOrigins = base.map((o) => (o.id === id ? { ...o, ...patch } : o));
    setPageDraft((prev) => ({
      ...prev,
      coffeeBlenderConfig: {
        origins: nextOrigins,
        spicingExtra: activeSpicingExtra,
      },
    }));
  };

  const updateSpicingExtra = (key: keyof DynamicCoffeeSpicingExtra, val: number) => {
    setPageDraft((prev) => ({
      ...prev,
      coffeeBlenderConfig: {
        origins: activeCoffeeOrigins,
        spicingExtra: {
          ...activeSpicingExtra,
          [key]: Math.max(0, val),
        },
      },
    }));
  };

  return (
    <div className="space-y-5">
      {/* 1. Partitioned Gift Boxes Presets */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <Gift className="w-4 h-4 text-amber-700" />
          <div>
            <h3 className="font-cairo font-extrabold text-sm text-slate-900">
              أسعار وأوزان البوكسات المقسمة الجاهزة (/build-box والصفحة الرئيسية)
            </h3>
            <p className="text-[11px] text-slate-500">
              عدّل اسم البوكس وسعر البيع الأساسي ووزن الخانة وتكلفة التغليف مع حماية هامش ربح لا يقل عن ١٨٪.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {activeBoxPresets.map((box) => (
            <div
              key={box.id}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-900">
                  {box.title} ({box.slotsCount} خانات • {box.slotsCount * box.gramsPerSlot} جم)
                </span>
                <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  هامش أمان ≥ {Math.max(18, box.minMarginPercent)}%
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 tabular-nums">
                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">اسم البوكس</label>
                  <input
                    type="text"
                    value={box.title}
                    onChange={(e) => updateBoxPreset(box.id, { title: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    السعر ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={box.basePrice}
                    onChange={(e) =>
                      updateBoxPreset(box.id, {
                        basePrice: Number(sanitizeDecimalInput(e.target.value)) || 0,
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-center outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    جرام/خانة
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={box.gramsPerSlot}
                    onChange={(e) =>
                      updateBoxPreset(box.id, {
                        gramsPerSlot: Math.max(25, Number(sanitizeDecimalInput(e.target.value)) || 25),
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-center outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    التغليف ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={box.packagingCost}
                    onChange={(e) =>
                      updateBoxPreset(box.id, {
                        packagingCost: Number(sanitizeDecimalInput(e.target.value)) || 0,
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-center outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Coffee Blender Origins & Spicing Surcharges */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <Coffee className="w-4 h-4 text-amber-800" />
          <div>
            <h3 className="font-cairo font-extrabold text-sm text-slate-900">
              معمل توليفات البن — أسعار الكيلو للأنواع والتحويج (/coffee-blender)
            </h3>
            <p className="text-[11px] text-slate-500">
              تتحكم هذه الأسعار فوراً في حاسبة العميل أونلاين وفي التسعير الفعلي للطلبات على السيرفر.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
          {activeCoffeeOrigins.map((origin) => (
            <div
              key={origin.id}
              className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
            >
              <input
                type="text"
                value={origin.name}
                onChange={(e) => updateCoffeeOrigin(origin.id, { name: e.target.value })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none focus:border-blue-600"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    سعر الكيلو ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={origin.pricePerKg}
                    onChange={(e) =>
                      updateCoffeeOrigin(origin.id, {
                        pricePerKg: Number(sanitizeDecimalInput(e.target.value)) || 0,
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    التكلفة/كجم ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={origin.costPerKg}
                    onChange={(e) =>
                      updateCoffeeOrigin(origin.id, {
                        costPerKg: Number(sanitizeDecimalInput(e.target.value)) || 0,
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-center"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 tabular-nums">
          {[
            { key: 'plain' as const, label: 'سادة بدون تحويجة' },
            { key: 'light_cardamom' as const, label: 'تحويجة خفيفة' },
            { key: 'special_spiced' as const, label: 'تحويجة مخصوصة' },
            { key: 'royal_saffron' as const, label: 'تحويجة ملكية زعفران' },
          ].map((sp) => (
            <div key={sp.key} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-[10px] font-bold text-slate-700 mb-1 truncate">
                {sp.label} (+{currency}/كجم)
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={activeSpicingExtra[sp.key]}
                onChange={(e) =>
                  updateSpicingExtra(sp.key, Number(sanitizeDecimalInput(e.target.value)) || 0)
                }
                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-center"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
