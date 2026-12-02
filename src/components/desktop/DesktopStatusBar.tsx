'use client';

import React, { useEffect, useState } from 'react';
import { Cloud, HardDrive, Printer, ShieldCheck, Wrench } from 'lucide-react';
import DesktopTopRightMenus from '@/components/desktop/DesktopTopRightMenus';
import { getSafeImageUrl } from '@/lib/defaults';
import { useStore } from '@/context/StoreContext';

interface DesktopBridgeSnapshot {
  isDesktop?: boolean;
  getConfig?: () => Promise<{
    activeConnectionKind?: 'remote' | 'local';
    printerName?: string;
    appVersion?: string;
    backupStatus?: { totalFiles?: number; maxFiles?: number; latestDate?: string | null };
  }>;
  openHardwareWizard?: () => Promise<{ ok: boolean }>;
}

/**
 * Dedicated Slim Native Desktop Status & Command Strip (Electron Only)
 * - Renders ONLY inside the Electron desktop shell (returns null on regular web browsers).
 * - Houses the 3 RTL Desktop Menus + live Cloud/Local, Printer, Backup & Version health indicators,
 *   keeping the POS and Admin headers completely uncluttered.
 */
export default function DesktopStatusBar() {
  const { showToast } = useStore();
  const [bridge, setBridge] = useState<DesktopBridgeSnapshot | null>(null);
  const [status, setStatus] = useState<{
    connectionKind?: 'remote' | 'local';
    printerName?: string;
    appVersion?: string;
    backupCount?: number;
    backupMax?: number;
  }>({});

  useEffect(() => {
    const win = window as unknown as { mizanDesktop?: DesktopBridgeSnapshot };
    if (!win.mizanDesktop?.isDesktop) return;
    const api = win.mizanDesktop;
    setBridge(api);

    const load = async () => {
      try {
        const cfg = await api.getConfig?.();
        if (cfg) {
          setStatus({
            connectionKind: cfg.activeConnectionKind || 'remote',
            printerName: cfg.printerName || '',
            appVersion: cfg.appVersion || '1.2.0',
            backupCount: cfg.backupStatus?.totalFiles ?? 0,
            backupMax: cfg.backupStatus?.maxFiles ?? 30,
          });
        }
      } catch {}
    };
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (!bridge) return null;

  const isCloud = status.connectionKind !== 'local';

  return (
    <div
      dir="rtl"
      className="h-9 bg-slate-900 text-slate-100 border-b border-slate-800 px-3 flex items-center justify-between gap-2 text-[11px] select-none print:hidden z-[60] relative"
    >
      {/* Right Side: Official Mini Brand + Integrated RTL Desktop Menus */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 pl-2 border-l border-slate-700 shrink-0">
          <img
            src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
            alt="محمصة حفصة"
            className="w-5 h-5 object-contain"
          />
          <span className="font-cairo font-extrabold text-xs text-white hidden sm:inline">
            تطبيق محمصة حفصة
          </span>
        </div>

        <DesktopTopRightMenus compact onNotify={(t, s) => showToast(t, s)} />
      </div>

      {/* Left Side: Live Hardware & Sync Health Pills */}
      <div className="flex items-center gap-2 shrink-0 tabular-nums">
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-bold ${
            isCloud
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
          }`}
          title={isCloud ? 'متصل بالسيرفر السحابي' : 'يعمل بالوضع المحلي الاحتياطي'}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isCloud ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          {isCloud ? <Cloud className="w-3 h-3" /> : <HardDrive className="w-3 h-3" />}
          <span className="hidden md:inline">{isCloud ? 'سحابي متصل' : 'وضع محلي'}</span>
        </span>

        <button
          type="button"
          onClick={() => void bridge.openHardwareWizard?.()}
          title="إعداد واختبار الطابعة ودرج النقدية"
          className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold transition cursor-pointer"
        >
          <Printer className="w-3 h-3 text-blue-400" />
          <span className="max-w-[120px] truncate">
            {status.printerName || 'طابعة افتراضية'}
          </span>
        </button>

        <span
          className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 font-semibold"
          title="حالة النسخ الاحتياطي المحلي"
        >
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          <span>
            نسخ محلي: {status.backupCount ?? 0}/{status.backupMax ?? 30}
          </span>
        </span>

        <button
          type="button"
          onClick={() => void bridge.openHardwareWizard?.()}
          title="معالج الأجهزة والتحديثات"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-600/20 hover:bg-blue-600/35 text-blue-200 border border-blue-500/35 font-bold transition cursor-pointer"
        >
          <Wrench className="w-3 h-3" />
          <span className="font-mono">v{status.appVersion || '1.2.0'}</span>
        </button>
      </div>
    </div>
  );
}
