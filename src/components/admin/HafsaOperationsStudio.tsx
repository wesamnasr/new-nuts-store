'use client';

import React, { useState } from 'react';
import { Bell, Scale, ShieldCheck } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import type { AdminRole } from '@/types/store';
import { getCurrencySymbol, getResolvedFeatureFlags } from '@/lib/defaults';
import PreLaunchResetSafeguard from './PreLaunchResetSafeguard';
import ErpMasterModulesStudio from './ErpMasterModulesStudio';
import KiloPriceUpdaterPanel from '@/features/operations/KiloPriceUpdaterPanel';
import {
  updateUrlQueryParams,
  buildUrlWithParams,
  useBrowserUrlSync,
} from '@/lib/url-sync';

interface HafsaOperationsStudioProps {
  adminToken: string | null;
  onUpdateStorePayload: (
    partial: Record<string, any>,
    successToast: string
  ) => Promise<void | boolean>;
  canMutate?: boolean;
  currentRole?: AdminRole;
}

type OperationsSubTab = 'kilo_updater' | 'erp_modules' | 'pre_launch_reset';

export default function HafsaOperationsStudio({
  adminToken,
  onUpdateStorePayload,
  canMutate = true,
  currentRole = 'super_admin',
}: HafsaOperationsStudioProps) {
  const { storeData, refreshStore, showToast } = useStore();
  const [subTab, setSubTab] = useState<OperationsSubTab>('kilo_updater');

  useBrowserUrlSync((params) => {
    const st = params.get('subtab');
    if (st && ['kilo_updater', 'erp_modules', 'pre_launch_reset'].includes(st)) {
      setSubTab(st as OperationsSubTab);
    } else if (!st) {
      setSubTab('kilo_updater');
    }
  });

  const products = storeData?.products || [];
  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const currency = getCurrencySymbol(settings);

  const playOrderChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(587.33, now);
      osc1.frequency.setValueAtTime(880, now + 0.15);
      gain1.gain.setValueAtTime(0.25, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.65);
      showToast('تم تشغيل جرس تنبيه الطلبات الصوتية بنجاح');
    } catch {
      showToast('تنبيه طلب جديد في الفرع الرئيسي');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-6 space-y-5 mb-6">
      {/* Studio Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E8E0D5] pb-4">
        <div>
          <h2 className="font-cairo text-lg sm:text-xl font-bold text-[#231710]">
            أدوات التشغيل وأسعار الكيلو والمخازن
          </h2>
          <p className="text-xs text-[#6B5644] mt-0.5">
            تحديث أسعار الكيلو والـ ٤ أوزان، إدارة المخازن والمكونات وطرق التجهيز، وتصفير العمليات قبل الافتتاح.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <a
            href="/pos"
            className="min-h-[40px] bg-[#FAF6F0] hover:bg-[#F2ECE2] text-[#231710] border border-[#E8E0D5] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
          >
            <Scale className="w-3.5 h-3.5 text-[#9A6836]" />
            <span>نقطة البيع (POS)</span>
          </a>
          <button
            type="button"
            onClick={playOrderChime}
            className="min-h-[40px] bg-[#231710] hover:bg-[#3A271C] text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>اختبار جرس التنبيه</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[#FAF6F0] p-1.5 rounded-xl border border-[#E8E0D5]">
        {([
          { id: 'kilo_updater', label: 'أسعار الكيلو والأوزان' },
          { id: 'erp_modules', label: 'المخازن والمكونات والتجهيز' },
          { id: 'pre_launch_reset', label: 'تصفير العمليات (الافتتاح)' },
        ] as const).map((tab) => (
          <a
            key={tab.id}
            href={buildUrlWithParams('/admin', {
              tab: 'operations',
              subtab: tab.id === 'kilo_updater' ? null : tab.id,
            })}
            onClick={(e) => {
              e.preventDefault();
              setSubTab(tab.id);
              updateUrlQueryParams({ subtab: tab.id === 'kilo_updater' ? null : tab.id });
            }}
            className={`min-h-[40px] inline-flex items-center px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
              subTab === tab.id
                ? 'bg-[#231710] text-white'
                : 'text-[#6B5644] hover:text-[#231710]'
            }`}
          >
            {tab.label}
          </a>
        ))}
      </div>

      {/* TAB 1: 1-Click Kilo Price & 4-Weights Updater */}
      {subTab === 'kilo_updater' && (
        <KiloPriceUpdaterPanel
          products={products}
          currency={currency}
          canMutate={canMutate}
          onUpdateStorePayload={onUpdateStorePayload}
        />
      )}

      {/* TAB 2: Multi-Warehouse Transfers, BOM, Modifiers & Roasting */}
      {subTab === 'erp_modules' && (
        <ErpMasterModulesStudio
          products={products}
          currency={currency}
          canMutate={canMutate}
          enableHallsAndTables={featureFlags.enableHallsAndTables}
          enableBlindShiftClose={featureFlags.enableBlindShiftClose}
          onRefreshStore={refreshStore}
          showToast={showToast}
        />
      )}

      {/* TAB 3: Pre-Launch Operational Reset & Purge (Super Admin Only) */}
      {subTab === 'pre_launch_reset' && (
        <div className="space-y-4">
          {currentRole === 'super_admin' ? (
            <PreLaunchResetSafeguard
              adminToken={adminToken}
              isSuperAdmin={true}
              onResetComplete={refreshStore}
            />
          ) : (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 text-amber-950 flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-amber-700 shrink-0" />
              <div>
                <h4 className="text-xs font-bold">أداة مقصورة حصرياً على المدير العام فقط</h4>
                <p className="text-xs text-amber-800 mt-0.5">
                  تصفير العمليات التجريبية والورديات قبل الافتتاح الرسمي يتطلب صلاحية المدير العام لتأمين بيانات الفرع.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
