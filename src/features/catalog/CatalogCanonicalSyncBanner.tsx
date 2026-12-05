'use client';

import React, { useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import type { Category, Product, StoreSettings } from '@/types/store';

interface CatalogCanonicalSyncBannerProps {
  products: Product[];
  categories: Category[];
  settings?: StoreSettings;
  adminToken?: string;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function CatalogCanonicalSyncBanner({
  products,
  categories,
  settings,
  adminToken,
  refreshStore,
  showToast,
}: CatalogCanonicalSyncBannerProps) {
  const [syncing, setSyncing] = useState(false);

  const syncDiagnostics = useMemo(() => {
    const byId = new Map((products || []).map((p) => [p.id, p]));
    const catIds = new Set((categories || []).map((c) => c.id));
    const missingBatch2 = !byId.has('prod-b2-01') || !byId.has('prod-b2-26');
    const missingCoffee = !byId.has('prod-cof-01') || !byId.has('prod-cof-07');
    const missingCats = !catIds.has('cat-coffee-espresso') || !catIds.has('cat-candy-jelly');
    const chickpeas = byId.get('prod-hf-s4');
    const chickpeasOutdatedPlu = Boolean(chickpeas && chickpeas.pluCode !== 40);
    const luxuryT3 = byId.get('prod-hf-01');
    const unitHasCollidingPlu = Boolean(luxuryT3 && typeof luxuryT3.pluCode === 'number');
    const oosDisabled = settings?.allowOutOfStockSale !== true;

    const needsSync =
      missingBatch2 ||
      missingCoffee ||
      missingCats ||
      chickpeasOutdatedPlu ||
      unitHasCollidingPlu ||
      oosDisabled;

    return {
      needsSync,
      missingApprox: Math.max(0, 91 - (products || []).length),
      chickpeasOutdatedPlu,
      oosDisabled,
    };
  }, [products, categories, settings]);

  if (!syncDiagnostics.needsSync) return null;

  const handleRunSafeSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
      const res = await fetch('/api/store', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ mergeCanonicalCatalog: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'تعذر تنفيذ المزامنة الآمنة للكتالوج', 'error');
        return;
      }
      await refreshStore({ force: true });
      const s = data.canonicalSyncSummary;
      showToast(
        s
          ? `تمت المزامنة الآمنة بنجاح: إضافة ${s.addedCount} صنف وتحديث ${s.updatedCount} صنف وأكواد الميزان الـ ٥٩ (مع الحفاظ على أرصدة ومبيعات اليوم)`
          : 'تمت مزامنة الأصناف وأكواد الميزان الـ ٥٩ بنجاح بدون المساس بمبيعات اليوم'
      );
    } catch {
      showToast('تعذر الاتصال بالسيرفر أثناء مزامنة الكتالوج', 'error');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#D4AF37] bg-[#FAF6F0] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
      <div className="flex items-start gap-2.5 text-xs text-[#231710] max-w-3xl">
        <ShieldCheck className="w-5 h-5 text-[#9A6836] shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <div className="font-cairo font-extrabold text-sm text-[#231710]">
            تحديث الكتالوج وأكواد الميزان الـ ٥٩ جاهز للمزامنة الآمنة
          </div>
          <p className="font-medium text-[#5C493C] leading-relaxed">
            {syncDiagnostics.missingApprox > 0
              ? `يوجد ${syncDiagnostics.missingApprox} صنف ناقص على قاعدة البيانات السحابية، `
              : ''}
            {syncDiagnostics.chickpeasOutdatedPlu
              ? 'وأكواد الميزان الحالية غير مطابقة لشيت الـ ٥٩ صنف (مثل الحمص كود ٤٠)، '
              : ''}
            المزامنة تضيف الأصناف الناقصة وتصحح الباركود وأكواد الميزان والأقسام الـ ٦ وتفعّل البيع عند النفاد{' '}
            <strong>بدون المساس نهائياً بمبيعات أو أرصدة اليوم</strong>.
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={syncing}
        onClick={() => void handleRunSafeSync()}
        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#C39D2A] text-[#231710] font-cairo font-extrabold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition shrink-0 shadow-xs"
      >
        <RefreshCw className={`w-4 h-4 text-[#231710] ${syncing ? 'animate-spin' : ''}`} />
        <span>{syncing ? 'جاري المزامنة الآمنة...' : 'مزامنة الأصناف وأكواد الميزان الآن'}</span>
      </button>
    </div>
  );
}
