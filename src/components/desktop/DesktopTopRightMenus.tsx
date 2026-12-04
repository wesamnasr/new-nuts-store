'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Cloud,
  Download,
  FolderOpen,
  HardDrive,
  Maximize2,
  Navigation,
  Power,
  Printer,
  RefreshCw,
  Settings,
  Wrench,
} from 'lucide-react';

interface DesktopBridgeApi {
  isDesktop?: boolean;
  getPrinters?: () => Promise<Array<{ name: string; displayName?: string }>>;
  setPrinter?: (name: string) => Promise<{ ok: boolean }>;
  printTestReceipt?: (printerName?: string) => Promise<{ ok: boolean; error?: string }>;
  openCashDrawer?: (
    printerName?: string,
    profileId?: string
  ) => Promise<{ ok: boolean; printerName?: string; error?: string }>;
  openHardwareWizard?: () => Promise<{ ok: boolean }>;
  getConfig?: () => Promise<{
    mode?: 'remote' | 'local';
    startRoute?: string;
    printerName?: string;
    openAtLogin?: boolean;
    activeConnectionKind?: 'remote' | 'local';
    appVersion?: string;
    backupStatus?: { totalFiles?: number; maxFiles?: number; latestDate?: string | null };
    lastUpdateInfo?: DesktopUpdatePayload | null;
  }>;
  updateConfig?: (partial: Record<string, unknown>) => Promise<{ ok: boolean }>;
  runBackupNow?: () => Promise<{ ok: boolean; filePath?: string; totalFiles?: number; error?: string }>;
  openBackupDir?: () => Promise<{ ok: boolean }>;
  checkForUpdates?: () => Promise<DesktopUpdatePayload>;
  installUpdate?: (payload: DesktopUpdatePayload) => Promise<{ ok: boolean; error?: string }>;
  onUpdateEvent?: (cb: (payload: DesktopUpdateEvent) => void) => () => void;
  navigate?: (routePath: string) => Promise<{ ok: boolean }>;
  reloadWindow?: () => Promise<{ ok: boolean }>;
  toggleFullScreen?: () => Promise<{ ok: boolean }>;
  quitApp?: () => Promise<{ ok: boolean }>;
  switchConnectionMode?: (mode: 'remote' | 'local') => Promise<{ ok: boolean; error?: string }>;
  reconnectCloud?: () => Promise<{ ok: boolean; error?: string }>;
}

interface DesktopUpdatePayload {
  ok?: boolean;
  updateAvailable?: boolean;
  currentVersion?: string;
  latestVersion?: string;
  downloadUrl?: string;
  releaseNotes?: string;
  sha256?: string;
  error?: string;
}

interface DesktopUpdateEvent extends DesktopUpdatePayload {
  type?: 'available' | 'up-to-date' | 'progress' | 'error';
  percent?: number;
}

type OpenMenuId = 'nav' | 'hardware' | 'sync' | null;

export default function DesktopTopRightMenus({
  onNotify,
  compact = false,
}: {
  onNotify?: (title: string, subtitle?: string) => void;
  compact?: boolean;
}) {
  const [bridge, setBridge] = useState<DesktopBridgeApi | null>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenuId>(null);
  const [printers, setPrinters] = useState<Array<{ name: string; displayName?: string }>>([]);
  const [cfg, setCfg] = useState<{
    mode?: 'remote' | 'local';
    startRoute?: string;
    printerName?: string;
    openAtLogin?: boolean;
    activeConnectionKind?: 'remote' | 'local';
    appVersion?: string;
    backupStatus?: { totalFiles?: number; maxFiles?: number; latestDate?: string | null };
  }>({});
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdatePayload | null>(null);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const win = window as unknown as { mizanDesktop?: DesktopBridgeApi };
    if (!win.mizanDesktop?.isDesktop) return;
    const api = win.mizanDesktop;
    setBridge(api);

    const refresh = async () => {
      try {
        const [c, p] = await Promise.all([
          api.getConfig?.(),
          api.getPrinters?.(),
        ]);
        if (c) {
          setCfg(c);
          if (c.lastUpdateInfo?.updateAvailable) {
            setUpdateInfo(c.lastUpdateInfo);
          }
        }
        if (Array.isArray(p)) setPrinters(p);
      } catch {}
    };
    void refresh();

    const unsub = api.onUpdateEvent?.((ev) => {
      if (ev?.type === 'available' && ev.updateAvailable) {
        setUpdateInfo(ev);
      } else if (ev?.type === 'progress') {
        setUpdateProgress(typeof ev.percent === 'number' ? ev.percent : 0);
      }
    });

    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      unsub?.();
    };
  }, []);

  if (!bridge) return null;

  const notify = (title: string, subtitle?: string) => {
    if (onNotify) onNotify(title, subtitle);
  };

  const refreshDesktopState = async () => {
    try {
      const [c, p] = await Promise.all([bridge.getConfig?.(), bridge.getPrinters?.()]);
      if (c) setCfg(c);
      if (Array.isArray(p)) setPrinters(p);
    } catch {}
  };

  const handleToggle = (id: OpenMenuId) => {
    setOpenMenu((prev) => {
      const next = prev === id ? null : id;
      if (next) void refreshDesktopState();
      return next;
    });
  };

  const handleCheckUpdates = async () => {
    setOpenMenu(null);
    setCheckingUpdate(true);
    try {
      const res = await bridge.checkForUpdates?.();
      if (!res?.ok) {
        notify('تعذر فحص التحديثات', res?.error || 'تأكد من اتصال الإنترنت');
        return;
      }
      if (res.updateAvailable) {
        setUpdateInfo(res);
        notify(`يتوفر تحديث جديد v${res.latestVersion}`, res.releaseNotes || 'اضغط على زر التحديث للتثبيت');
      } else {
        notify('البرنامج محدّث لأحدث إصدار', `الإصدار الحالي v${res.currentVersion || cfg.appVersion || '1.2.0'}`);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.downloadUrl) return;
    setUpdateProgress(1);
    notify('جاري تحميل التحديث الأونلاين...', 'بياناتك وأكواد المنتجات محفوظة ولن تُمسح');
    const res = await bridge.installUpdate?.(updateInfo);
    if (!res?.ok) {
      setUpdateProgress(null);
      notify('تعذر تثبيت التحديث', res?.error || 'حاول مجدداً');
    }
  };

  const btnCls = compact
    ? 'h-7 px-2 rounded-md text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer whitespace-nowrap'
    : 'h-8 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer whitespace-nowrap';

  return (
    <div ref={containerRef} className="flex items-center gap-1 shrink-0 relative" dir="rtl">
      {/* 1. محمصة حفصة — التنقل */}
      <div className="relative">
        <button
          type="button"
          onClick={() => handleToggle('nav')}
          className={`${btnCls} ${
            openMenu === 'nav'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
          }`}
        >
          <Navigation className="w-3.5 h-3.5 text-blue-700 shrink-0" />
          <span>محمصة حفصة — التنقل</span>
          <ChevronDown className="w-3 h-3 opacity-70" />
        </button>

        {openMenu === 'nav' && (
          <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-xl border border-slate-200 shadow-xl p-1.5 z-[100] space-y-0.5 text-xs">
            {[
              { label: 'لوحة الإدارة — النظرة العامة', route: '/admin?tab=overview' },
              { label: 'شاشة الكاشير المباشرة (POS)', route: '/pos' },
              { label: 'الطلبات والفواتير', route: '/admin?tab=orders' },
              { label: 'المنتجات والأسعار والمخزون', route: '/admin?tab=products' },
              { label: 'العروض والتسويق والولاء', route: '/admin?tab=offers' },
              { label: 'إدارة المتجر الإلكتروني والشحن', route: '/admin?tab=storefront_cms' },
              { label: 'التقارير والمراجعة المالية', route: '/admin?tab=accounting_portal' },
              { label: 'التوريدات والمشتريات', route: '/admin?tab=supply_invoices' },
              { label: 'الإعدادات وتصميم الفاتورة', route: '/admin?tab=settings' },
              { label: 'معاينة المتجر الإلكتروني', route: '/' },
            ].map((item) => (
              <button
                key={item.route}
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  void bridge.navigate?.(item.route);
                }}
                className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-100 font-bold text-slate-800 cursor-pointer transition"
              >
                {item.label}
              </button>
            ))}
            <div className="border-t border-slate-200 my-1" />
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  void bridge.reloadWindow?.();
                }}
                className="px-2 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>تحديث</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  void bridge.toggleFullScreen?.();
                }}
                className="px-2 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>ملء الشاشة</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                void bridge.quitApp?.();
              }}
              className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-rose-50 text-rose-700 font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
              <span>إغلاق البرنامج</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. الأجهزة والطابعة والدرج */}
      <div className="relative">
        <button
          type="button"
          onClick={() => handleToggle('hardware')}
          className={`${btnCls} ${
            openMenu === 'hardware'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
          }`}
        >
          <Printer className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>الأجهزة والطباعة</span>
          <ChevronDown className="w-3 h-3 opacity-70" />
        </button>

        {openMenu === 'hardware' && (
          <div className="absolute right-0 top-full mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-xl p-1.5 z-[100] space-y-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                void bridge.openHardwareWizard?.();
              }}
              className="w-full text-right px-2.5 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-900 font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span>معالج الطابعة والدرج والماسح (Ctrl+H)</span>
            </button>

            <div className="border-t border-slate-200 pt-1">
              <div className="px-2 py-0.5 text-[10px] font-bold text-slate-500">اختر الطابعة الحرارية:</div>
              <button
                type="button"
                onClick={async () => {
                  await bridge.setPrinter?.('');
                  setCfg((prev) => ({ ...prev, printerName: '' }));
                  notify('تم اختيار الطابعة الافتراضية لويندوز');
                  setOpenMenu(null);
                }}
                className={`w-full text-right px-2.5 py-1 rounded-lg font-bold cursor-pointer truncate ${
                  !cfg.printerName ? 'bg-emerald-50 text-emerald-800' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                {!cfg.printerName ? '✓ ' : ''}الطابعة الافتراضية للويندوز
              </button>
              <div className="max-h-32 overflow-y-auto space-y-0.5">
                {printers.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={async () => {
                      await bridge.setPrinter?.(p.name);
                      setCfg((prev) => ({ ...prev, printerName: p.name }));
                      notify('تم تثبيت الطابعة الحرارية', p.displayName || p.name);
                      setOpenMenu(null);
                    }}
                    className={`w-full text-right px-2.5 py-1 rounded-lg font-bold cursor-pointer truncate ${
                      cfg.printerName === p.name
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    {cfg.printerName === p.name ? '✓ ' : ''}
                    {p.displayName || p.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-200 pt-1 space-y-0.5">
              <button
                type="button"
                onClick={async () => {
                  setOpenMenu(null);
                  const res = await bridge.printTestReceipt?.(cfg.printerName || '');
                  notify(
                    res?.ok ? 'تمت طباعة بون الاختبار بنجاح' : 'فشل طباعة بون الاختبار',
                    res?.error || ''
                  );
                }}
                className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-100 font-bold text-slate-800 cursor-pointer"
              >
                طباعة بون اختبار 80mm الآن
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  const ev = new CustomEvent('mizan:request-manual-drawer-open', {
                    cancelable: true,
                  });
                  window.dispatchEvent(ev);
                  if (!ev.defaultPrevented) {
                    notify(
                      'فتح الدرج اليدوي محمي بكود المدير وسجل الرقابة',
                      'افتح شاشة الكاشير (/pos) لطلب الفتح اليدوي أو استخدم معالج الأجهزة (Ctrl+H) لاختبار التوصيل'
                    );
                  }
                }}
                className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-amber-50 font-bold text-amber-900 cursor-pointer"
              >
                فتح درج النقدية يدوياً (Ctrl+D)
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. الربط والتشغيل والنسخ الاحتياطي والتحديث */}
      <div className="relative">
        <button
          type="button"
          onClick={() => handleToggle('sync')}
          className={`${btnCls} ${
            openMenu === 'sync'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
          }`}
        >
          <Cloud className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>الربط والنسخ الاحتياطي</span>
          <ChevronDown className="w-3 h-3 opacity-70" />
        </button>

        {openMenu === 'sync' && (
          <div className="absolute right-0 top-full mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-xl p-1.5 z-[100] space-y-1 text-xs">
            <div className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700 flex items-center justify-between">
              <span>إصدار الديسك توب:</span>
              <span dir="ltr">v{cfg.appVersion || '1.2.0'}</span>
            </div>

            <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
              {cfg.activeConnectionKind === 'remote' || !cfg.activeConnectionKind
                ? '✓ الوضع السحابي المباشر هو الأصل (مزامنة تلقائية)'
                : 'وضع أوفلاين طارئ نشط — يرجع للسحابة تلقائياً'}
            </div>
            <button
              type="button"
              onClick={async () => {
                setOpenMenu(null);
                const res = await (bridge.reconnectCloud?.() ?? bridge.switchConnectionMode?.('remote'));
                if (res && !res.ok) {
                  notify('السحابة غير متاحة حالياً', res.error || 'سيتم الرجوع والمزامنة تلقائياً فور عودة الإنترنت');
                } else {
                  notify('تم تأكيد الاتصال بالسحابة المباشرة', 'جميع البيانات متصلة وموحدة مع المتجر الأونلاين');
                }
              }}
              className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-100 font-bold text-slate-800 cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-700" />
              <span>إعادة الاتصال والمزامنة مع السحابة الآن</span>
            </button>

            <div className="border-t border-slate-200 pt-1 space-y-0.5">
              <button
                type="button"
                onClick={async () => {
                  setOpenMenu(null);
                  const res = await bridge.runBackupNow?.();
                  notify(
                    res?.ok ? 'تم حفظ النسخة الاحتياطية المحلية بنجاح' : 'تعذر أخذ النسخة الاحتياطية',
                    res?.ok ? `${res.totalFiles || 1}/30 نسخة محفوظة` : res?.error
                  );
                }}
                className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-100 font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <HardDrive className="w-3.5 h-3.5 text-slate-500" />
                <span>أخذ نسخة احتياطية محلية الآن</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  void bridge.openBackupDir?.();
                }}
                className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-100 font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                <span>فتح مجلد النسخ الاحتياطي</span>
              </button>
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={handleCheckUpdates}
                className="w-full text-right px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 font-bold text-blue-900 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{checkingUpdate ? 'جاري الفحص...' : 'التحقق من التحديثات الأونلاين الآن'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  void bridge.openHardwareWizard?.();
                }}
                className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-100 font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-slate-500" />
                <span>إعدادات التشغيل التلقائي والربط</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* One-Click Online Update Available Pill */}
      {updateInfo?.updateAvailable && (
        <button
          type="button"
          onClick={handleInstallUpdate}
          disabled={updateProgress !== null}
          className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shadow-xs animate-pulse"
        >
          <Download className="w-3.5 h-3.5" />
          <span>
            {updateProgress !== null
              ? `جاري التحميل ${updateProgress}%`
              : `تحديث v${updateInfo.latestVersion} متاح`}
          </span>
        </button>
      )}
    </div>
  );
}
