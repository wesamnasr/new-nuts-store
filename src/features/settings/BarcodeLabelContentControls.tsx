'use client';

import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { BarcodeLabelConfig } from '@/core/domain/types';

type ToggleFieldKey = keyof Pick<
  Required<BarcodeLabelConfig>,
  | 'showStoreName'
  | 'showStoreTagline'
  | 'showProductName'
  | 'showCategory'
  | 'showPrice'
  | 'showUnitOrWeight'
  | 'showBarcodeNumber'
  | 'showPluBadge'
  | 'showProductionDate'
  | 'showExpiryDate'
  | 'showFooterNote'
  | 'showQrCode'
>;

const TOGGLE_FIELDS: ReadonlyArray<{ key: ToggleFieldKey; label: string }> = [
  { key: 'showStoreName', label: 'اسم المحمصة في الأعلى' },
  { key: 'showStoreTagline', label: 'الشعار الفرعي أسفل الاسم' },
  { key: 'showProductName', label: 'اسم المنتج' },
  { key: 'showCategory', label: 'القسم / التصنيف' },
  { key: 'showPrice', label: 'السعر والعملة' },
  { key: 'showUnitOrWeight', label: 'الوزن أو وحدة البيع' },
  { key: 'showBarcodeNumber', label: 'رقم الباركود أسفل الخطوط' },
  { key: 'showPluBadge', label: 'شارة رقم الميزان PLU' },
  { key: 'showProductionDate', label: 'تاريخ الإنتاج' },
  { key: 'showExpiryDate', label: 'تاريخ الصلاحية / الانتهاء' },
  { key: 'showFooterNote', label: 'ملاحظة سفلية' },
  { key: 'showQrCode', label: 'رمز QR مصغر بجوار الباركود' },
];

interface BarcodeLabelContentControlsProps {
  draft: Required<BarcodeLabelConfig>;
  onUpdateDraft: (patch: Partial<Required<BarcodeLabelConfig>>) => void;
}

export default function BarcodeLabelContentControls({
  draft,
  onUpdateDraft,
}: BarcodeLabelContentControlsProps) {
  return (
    <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 space-y-4">
      <div className="flex items-center gap-2 text-[#231710] border-b border-[#F2ECE3] pb-3">
        <SlidersHorizontal className="w-4 h-4 text-[#D4AF37]" />
        <h3 className="text-sm font-extrabold">البيانات والنصوص الظاهرة على الباركود</h3>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {TOGGLE_FIELDS.map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#E8E0D5] bg-[#FAF6F0]/60 cursor-pointer hover:border-[#D4AF37]"
          >
            <span className="text-xs font-bold text-[#231710]">{item.label}</span>
            <input
              type="checkbox"
              checked={Boolean(draft[item.key])}
              onChange={(e) => onUpdateDraft({ [item.key]: e.target.checked })}
              className="w-4 h-4 accent-[#231710]"
            />
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        {draft.showStoreName && (
          <label className="space-y-1 text-xs font-bold text-[#231710]">
            <span>نص اسم المحمصة</span>
            <input
              type="text"
              value={draft.customStoreName}
              onChange={(e) => onUpdateDraft({ customStoreName: e.target.value })}
              placeholder="محمصة حفصة"
              className="w-full min-h-[38px] px-3 rounded-lg border border-[#D9CCBC] bg-white text-xs"
            />
          </label>
        )}
        {draft.showStoreTagline && (
          <label className="space-y-1 text-xs font-bold text-[#231710]">
            <span>الشعار الفرعي</span>
            <input
              type="text"
              value={draft.storeTagline}
              onChange={(e) => onUpdateDraft({ storeTagline: e.target.value })}
              className="w-full min-h-[38px] px-3 rounded-lg border border-[#D9CCBC] bg-white text-xs"
            />
          </label>
        )}
        {(draft.showProductionDate || draft.showExpiryDate) && (
          <label className="space-y-1 text-xs font-bold text-[#231710]">
            <span>مدة الصلاحية الافتراضية (بالأيام)</span>
            <input
              type="number"
              min={1}
              max={1095}
              value={draft.defaultShelfLifeDays}
              onChange={(e) =>
                onUpdateDraft({ defaultShelfLifeDays: Math.max(1, Number(e.target.value) || 180) })
              }
              className="w-full min-h-[38px] px-3 rounded-lg border border-[#D9CCBC] bg-white font-mono text-xs"
            />
          </label>
        )}
        {draft.showFooterNote && (
          <label className="space-y-1 text-xs font-bold text-[#231710] sm:col-span-2">
            <span>الملاحظة السفلية</span>
            <input
              type="text"
              value={draft.footerNote}
              onChange={(e) => onUpdateDraft({ footerNote: e.target.value })}
              className="w-full min-h-[38px] px-3 rounded-lg border border-[#D9CCBC] bg-white text-xs"
            />
          </label>
        )}
      </div>
    </section>
  );
}
