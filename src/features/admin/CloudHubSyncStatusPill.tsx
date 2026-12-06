'use client';

import React, { useEffect, useState } from 'react';
import { Info, MonitorCheck } from 'lucide-react';
import type { StoreSettings } from '@/types/store';
import type { AdminTab } from './admin.constants';

const SHOP_MASTER_TABS = new Set<AdminTab>([
  'products',
  'supply_invoices',
  'operations',
  'cashier_portal',
]);

function formatHubSyncTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return iso;
  }
}

interface CloudHubSyncStatusPillProps {
  settings: StoreSettings;
  activeTab: AdminTab;
}

/**
 * Web/Mobile-only status banner showing the latest sync time received from the Shop Desktop Hub.
 * Automatically hides inside Electron Desktop where the local PC itself IS the hub.
 */
export default function CloudHubSyncStatusPill({
  settings,
  activeTab,
}: CloudHubSyncStatusPillProps) {
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    const win = window as unknown as { mizanDesktop?: { isDesktop?: boolean } };
    setIsDesktop(Boolean(win.mizanDesktop?.isDesktop));
  }, []);

  if (isDesktop) return null;

  const formattedSync = formatHubSyncTime(settings?.lastDesktopSyncAt);
  const showMasterHint = Boolean(settings?.lastDesktopSyncAt) && SHOP_MASTER_TABS.has(activeTab);

  if (!formattedSync && !showMasterHint) return null;

  return (
    <div dir="rtl" className="space-y-2 print:hidden">
      {formattedSync && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-900">
          <div className="flex items-center gap-2 font-bold">
            <MonitorCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>وضع المتابعة السحابية (موبايل / ويب) — آخر مزامنة من جهاز المحل: {formattedSync}</span>
          </div>
          <span className="text-[11px] font-semibold text-emerald-700">
            التقارير • المبيعات • الورديات • طلبات الأونلاين • شكل المتجر
          </span>
        </div>
      )}
      {showMasterHint && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2 text-xs text-amber-950">
          <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>تنبيه لطيف:</strong> جهاز الكمبيوتر في المحل هو المرجع الأساسي لتعديل الأسعار والمخزون والتوريد — لتفادي أي تداخل، نفّذ تعديلات التشغيل اليومي من جهاز المحل، واستخدم الموبايل لمتابعة التقارير والورديات وطلبات الأونلاين وتعديل شكل المتجر.
          </span>
        </div>
      )}
    </div>
  );
}
