'use client';

import React from 'react';
import { RotateCcw, Save } from 'lucide-react';
import type { StorePageContent, StoreSettings } from '@/types/store';
import { preventEnterFormSubmit } from '@/lib/form-guards';
import DynamicBoxesAndCoffeeEditor from '@/features/storefront/cms/DynamicBoxesAndCoffeeEditor';
import DynamicFaqAndBranchEditor from '@/features/storefront/cms/DynamicFaqAndBranchEditor';

interface StorefrontDynamicContentTabProps {
  settings: StoreSettings;
  pageDraft: StorePageContent;
  setPageDraft: React.Dispatch<React.SetStateAction<StorePageContent>>;
  isDirty?: boolean;
  onReset?: () => void;
  saving?: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export default function StorefrontDynamicContentTab({
  settings,
  pageDraft,
  setPageDraft,
  isDirty = false,
  onReset,
  saving = false,
  onSubmit,
}: StorefrontDynamicContentTabProps) {
  return (
    <form onSubmit={onSubmit} onKeyDown={preventEnterFormSubmit} className="space-y-5">
      <DynamicBoxesAndCoffeeEditor
        settings={settings}
        pageDraft={pageDraft}
        setPageDraft={setPageDraft}
      />

      <DynamicFaqAndBranchEditor
        settings={settings}
        pageDraft={pageDraft}
        setPageDraft={setPageDraft}
      />

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2">
        {isDirty ? (
          <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
            تعديلات الأسعار والمحتوى معروضة في المعاينة الحية قبل النشر
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">
            كل الأسعار والنصوص والصور في هذا القسم تُحفظ في قاعدة البيانات فور النشر.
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
            <span>{saving ? 'جاري النشر...' : 'حفظ ونشر المحتوى والأسعار على اللايف'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
