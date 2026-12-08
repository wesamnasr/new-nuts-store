'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Monitor,
  Plus,
  Printer,
  Settings,
  ShoppingBag,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AdminRole, PosShift, StoreFeatureFlags } from '@/types/store';
import { toggleAudioMuted } from '@/lib/audio-chime';
import { formatLoggedUserHeaderLabel } from '@/features/admin/admin.nav';
import { POS_AUTO_PRINT_STORAGE_KEY, type PosPageId } from './pos.types';
import PosTopBarNavMenus from './PosTopBarNavMenus';

interface PosTopBarProps {
  isEmbeddedInAdmin: boolean;
  isAdminFocusMode: boolean;
  onToggleAdminFocusMode: () => void;
  storeName: string;
  currency: string;
  activePage: PosPageId;
  setActivePage: (p: PosPageId) => void;
  syncPosUrl: (updates: Record<string, string | null>) => void;
  featureFlags: StoreFeatureFlags;
  pendingOnlineCount: number;
  isOnline: boolean;
  offlineQueueCount: number;
  offlineBannerDismissed: boolean;
  onShowOfflineBanner: () => void;
  catalogWidthPct: number;
  onUpdateCatalogSplitPct: (pct: number) => void;
  posRole: AdminRole;
  posStaffUsername?: string;
  posStaffDisplayName?: string;
  canSeeProfits: boolean;
  onOpenQuickAddProduct: () => void;
  onOpenCloseShiftModal: () => void;
  isPosAudioMuted: boolean;
  setIsPosAudioMuted: (v: boolean) => void;
  isPosAutoPrint: boolean;
  setIsPosAutoPrint: (v: boolean) => void;
  activeShift: PosShift | null;
  isSellingPage: boolean;
  posItemsCount: number;
  posNetTotal: number;
  onLogout: () => void;
}

export default function PosTopBar({
  isEmbeddedInAdmin,
  isAdminFocusMode,
  onToggleAdminFocusMode,
  storeName,
  currency,
  activePage,
  setActivePage,
  syncPosUrl,
  featureFlags,
  pendingOnlineCount,
  isOnline,
  offlineQueueCount,
  offlineBannerDismissed,
  onShowOfflineBanner,
  catalogWidthPct,
  onUpdateCatalogSplitPct,
  posRole,
  posStaffUsername,
  posStaffDisplayName,
  canSeeProfits,
  onOpenQuickAddProduct,
  onOpenCloseShiftModal,
  isPosAudioMuted,
  setIsPosAudioMuted,
  isPosAutoPrint,
  setIsPosAutoPrint,
  activeShift,
  isSellingPage,
  posItemsCount,
  posNetTotal,
  onLogout,
}: PosTopBarProps) {
  const [toolsPopoverOpen, setToolsPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const hasOpenShift = Boolean(activeShift);

  useEffect(() => {
    if (!toolsPopoverOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setToolsPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolsPopoverOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [toolsPopoverOpen]);

  return (
    <header
      className={
        isEmbeddedInAdmin
          ? 'bg-white text-slate-900 border-b border-slate-200 px-2 sm:px-3 py-1.5 relative z-30 rounded-t-xl'
          : 'sticky top-0 z-30 bg-white text-slate-900 border-b border-slate-200 px-2.5 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
      }
    >
      <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5">
        <PosTopBarNavMenus
          isEmbeddedInAdmin={isEmbeddedInAdmin}
          storeName={storeName}
          hasOpenShift={hasOpenShift}
          activePage={activePage}
          setActivePage={setActivePage}
          syncPosUrl={syncPosUrl}
          pendingOnlineCount={pendingOnlineCount}
          isOnline={isOnline}
          offlineQueueCount={offlineQueueCount}
          offlineBannerDismissed={offlineBannerDismissed}
          onShowOfflineBanner={onShowOfflineBanner}
        />

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 shrink-0">
          {hasOpenShift && !isSellingPage && posItemsCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActivePage('direct_sales');
                syncPosUrl({ posPage: null, posSub: null });
              }}
              className="min-h-[36px] bg-[#231710] hover:bg-[#3A271C] text-[#FAF6F0] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span>
                الفاتورة ({posNetTotal} {currency})
              </span>
            </button>
          )}

          {activeShift && (
            <>
              <span
                title={`وردية ${activeShift.shiftNumber} • فُتحت بواسطة ${activeShift.cashierName} (${activeShift.shiftPeriod})`}
                className="min-h-[36px] bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-lg py-1.5 px-2.5 text-xs font-cairo font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse shrink-0" />
                <span>وردية {activeShift.shiftNumber.replace('SHIFT-', '#')}</span>
                <span className="text-emerald-800">• {activeShift.cashierName}</span>
                <span className="hidden xl:inline text-emerald-800">
                  • {activeShift.expectedCashInDrawer} {currency}
                </span>
              </span>

              <button
                type="button"
                onClick={onOpenCloseShiftModal}
                title="فتح نافذة تقفيل وإغلاق الوردية الحالية"
                className="min-h-[36px] bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-lg py-1.5 px-3 text-xs font-cairo font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition shadow-xs"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>إغلاق الوردية</span>
              </button>
            </>
          )}

          {(posStaffUsername || posStaffDisplayName) && (
            <span
              dir="auto"
              title={`المستخدم الحالي: ${posStaffDisplayName || posStaffUsername}`}
              className="min-h-[36px] py-1.5 px-3 rounded-lg text-xs font-cairo font-extrabold bg-[#231710] text-[#FAF6F0] border border-[#231710] inline-flex items-center gap-1.5 max-w-[240px] truncate shrink-0"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span className="truncate">
                {formatLoggedUserHeaderLabel(posStaffUsername, posStaffDisplayName, 'كاشير')}
              </span>
              <span className="text-[11px] font-bold text-[#D4AF37] shrink-0">
                • {posRole === 'super_admin' ? 'أدمن' : posRole === 'admin' ? 'مدير عام' : posRole === 'accountant' ? 'محاسب' : 'كاشير'}
              </span>
            </span>
          )}

          {!isEmbeddedInAdmin && canSeeProfits && (
            <Link
              href="/admin"
              title="العودة إلى لوحة الإدارة"
              className="min-h-[36px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 flex items-center gap-1 whitespace-nowrap shrink-0 transition"
            >
              <span>الإدارة</span>
              <ArrowRight className="w-3.5 h-3.5 rotate-180 shrink-0 text-slate-500" />
            </Link>
          )}

          {!hasOpenShift && !isEmbeddedInAdmin && (
            <button
              type="button"
              onClick={onLogout}
              title="تسجيل الخروج"
              className="min-h-[36px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold bg-white hover:bg-rose-50 text-rose-700 border border-slate-300 hover:border-rose-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>خروج</span>
            </button>
          )}

          {/* Compact Cashier Tools & Settings Gear Popover */}
          <div ref={popoverRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setToolsPopoverOpen((v) => !v)}
              title="أدوات وإعدادات الكاشير"
              aria-label="أدوات وإعدادات الكاشير"
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1 border cursor-pointer transition ${
                toolsPopoverOpen
                  ? 'bg-[#231710] text-white border-[#231710]'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span className="hidden 2xl:inline">الأدوات</span>
            </button>

            {toolsPopoverOpen && (
              <div className="absolute left-0 mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-xl p-2 space-y-1.5 z-50 text-xs font-cairo">
                <button
                  type="button"
                  onClick={() => {
                    const next = !isPosAutoPrint;
                    setIsPosAutoPrint(next);
                    try {
                      localStorage.setItem(POS_AUTO_PRINT_STORAGE_KEY, next ? '1' : '0');
                    } catch {}
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer text-right"
                >
                  <span className="flex items-center gap-2 font-bold text-slate-800">
                    <Printer className="w-4 h-4 text-slate-600 shrink-0" />
                    <span>طباعة الفواتير</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                      isPosAutoPrint
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {isPosAutoPrint ? 'تلقائية' : 'يدوية'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPosAudioMuted(toggleAudioMuted())}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer text-right"
                >
                  <span className="flex items-center gap-2 font-bold text-slate-800">
                    {isPosAudioMuted ? (
                      <VolumeX className="w-4 h-4 text-rose-600 shrink-0" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span>جرس التنبيهات</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                      isPosAudioMuted ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {isPosAudioMuted ? 'مكتوم' : 'نشط'}
                  </span>
                </button>

                {hasOpenShift && isSellingPage && (
                  <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-600 block">
                      تقسيم عرض المنتجات / الفاتورة:
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { pct: 38, label: '38/62' },
                        { pct: 50, label: '50/50' },
                        { pct: 62, label: '62/38' },
                      ].map((opt) => (
                        <button
                          key={opt.pct}
                          type="button"
                          onClick={() => onUpdateCatalogSplitPct(opt.pct)}
                          className={`py-1 rounded-md text-[11px] font-extrabold tabular-nums cursor-pointer transition ${
                            Math.abs(catalogWidthPct - opt.pct) <= 4
                              ? 'bg-[#231710] text-white'
                              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {featureFlags.showCustomerDisplayBtn !== false && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsPopoverOpen(false);
                      window.open(
                        '/pos/customer-display',
                        'mizan_customer_display',
                        'width=1024,height=720,menubar=no,toolbar=no,location=no,status=no'
                      );
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2 font-bold text-slate-800 cursor-pointer text-right"
                  >
                    <Monitor className="w-4 h-4 text-slate-600 shrink-0" />
                    <span>فتح شاشة عرض العميل</span>
                  </button>
                )}

                {isEmbeddedInAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsPopoverOpen(false);
                      onToggleAdminFocusMode();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2 font-bold text-slate-800 cursor-pointer text-right"
                  >
                    {isAdminFocusMode ? (
                      <Minimize2 className="w-4 h-4 text-slate-600 shrink-0" />
                    ) : (
                      <Maximize2 className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span>{isAdminFocusMode ? 'إظهار قائمة الإدارة' : 'وضع ملء الشاشة'}</span>
                  </button>
                )}

                {hasOpenShift && (posRole === 'super_admin' || posRole === 'admin') && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsPopoverOpen(false);
                      onOpenQuickAddProduct();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2 font-bold text-slate-800 cursor-pointer text-right"
                  >
                    <Plus className="w-4 h-4 text-slate-600 shrink-0" />
                    <span>إضافة منتج سريع</span>
                  </button>
                )}

                {!isEmbeddedInAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsPopoverOpen(false);
                      onLogout();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 text-rose-700 border-t border-slate-100 flex items-center gap-2 font-extrabold cursor-pointer text-right"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>تسجيل الخروج</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
