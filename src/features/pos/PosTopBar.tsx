'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  LogOut,
  Maximize2,
  Minimize2,
  Plus,
  Printer,
  ShoppingBag,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import type { AdminRole, PosShift, StoreFeatureFlags } from '@/types/store';
import { toggleAudioMuted } from '@/lib/audio-chime';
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
  boxTab: 'ready' | 'touch_builder';
  setBoxTab: (t: 'ready' | 'touch_builder') => void;
  coffeeTab: 'ready' | 'custom_bag';
  setCoffeeTab: (t: 'ready' | 'custom_bag') => void;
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
  canSeeProfits: boolean;
  onOpenQuickAddProduct: () => void;
  isPosAudioMuted: boolean;
  setIsPosAudioMuted: (v: boolean) => void;
  isPosAutoPrint: boolean;
  setIsPosAutoPrint: (v: boolean) => void;
  activeShift: PosShift | null;
  blindCloseActive: boolean;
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
  boxTab,
  setBoxTab,
  coffeeTab,
  setCoffeeTab,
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
  canSeeProfits,
  onOpenQuickAddProduct,
  isPosAudioMuted,
  setIsPosAudioMuted,
  isPosAutoPrint,
  setIsPosAutoPrint,
  activeShift,
  blindCloseActive,
  isSellingPage,
  posItemsCount,
  posNetTotal,
  onLogout,
}: PosTopBarProps) {
  const [openNavMenu, setOpenNavMenu] = useState<null | 'boxes_coffee'>(null);
  const topBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openNavMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (topBarRef.current && !topBarRef.current.contains(e.target as Node)) setOpenNavMenu(null);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenNavMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openNavMenu]);

  return (
    <header
      ref={topBarRef}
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
          activePage={activePage}
          setActivePage={setActivePage}
          boxTab={boxTab}
          setBoxTab={setBoxTab}
          coffeeTab={coffeeTab}
          setCoffeeTab={setCoffeeTab}
          openNavMenu={openNavMenu}
          setOpenNavMenu={setOpenNavMenu}
          syncPosUrl={syncPosUrl}
          featureFlags={featureFlags}
          pendingOnlineCount={pendingOnlineCount}
          isOnline={isOnline}
          offlineQueueCount={offlineQueueCount}
          offlineBannerDismissed={offlineBannerDismissed}
          onShowOfflineBanner={onShowOfflineBanner}
        />

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-1 shrink-0">
          {isSellingPage && (
            <div
              title="توزيع عرض شاشة المنتجات مقابل الفاتورة"
              className="hidden xl:flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5 shrink-0"
            >
              {[
                { pct: 38, label: '38/62', title: 'فاتورة عريضة (38% منتجات / 62% فاتورة)' },
                { pct: 50, label: '50/50', title: 'متوازن (50% / 50%)' },
                { pct: 62, label: '62/38', title: 'منتجات عريضة (62% منتجات / 38% فاتورة)' },
              ].map((opt) => (
                <button
                  key={opt.pct}
                  type="button"
                  title={opt.title}
                  onClick={() => onUpdateCatalogSplitPct(opt.pct)}
                  className={`px-1.5 py-1 rounded-md text-[10px] font-bold tabular-nums transition cursor-pointer whitespace-nowrap ${
                    Math.abs(catalogWidthPct - opt.pct) <= 4
                      ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {activePage !== 'direct_sales' && (posRole === 'super_admin' || posRole === 'admin') && (
            <button
              type="button"
              onClick={onOpenQuickAddProduct}
              title="إضافة منتج جديد مباشرة من شاشة الكاشير"
              className="min-h-[36px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold bg-blue-700 hover:bg-blue-800 text-white flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>إضافة منتج</span>
            </button>
          )}

          {(!isEmbeddedInAdmin || isAdminFocusMode) && (
            <button
              type="button"
              onClick={() => setIsPosAudioMuted(toggleAudioMuted())}
              title={isPosAudioMuted ? 'تفعيل جرس تنبيهات الطلبات' : 'كتم جرس تنبيهات الطلبات'}
              aria-label={isPosAudioMuted ? 'الصوت مكتوم' : 'الجرس نشط'}
              className={`min-h-[36px] py-1.5 px-2 rounded-lg text-xs font-cairo font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border ${
                isPosAudioMuted
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              {isPosAudioMuted ? (
                <VolumeX className="w-4 h-4 text-rose-600 shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 text-slate-600 shrink-0" />
              )}
              <span className="hidden 2xl:inline">
                {isPosAudioMuted ? 'الصوت مكتوم' : 'الجرس نشط'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const next = !isPosAutoPrint;
              setIsPosAutoPrint(next);
              try {
                localStorage.setItem(POS_AUTO_PRINT_STORAGE_KEY, next ? '1' : '0');
              } catch {}
            }}
            title={
              isPosAutoPrint
                ? 'الطباعة التلقائية فور البيع مفعّلة — اضغط للتحويل إلى المعاينة والطباعة اليدوية'
                : 'تفعيل الطباعة التلقائية فور إتمام الفاتورة'
            }
            aria-label={isPosAutoPrint ? 'طباعة تلقائية' : 'طباعة يدوية'}
            className={`min-h-[36px] py-1.5 px-2 rounded-lg text-xs font-cairo font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border ${
              isPosAutoPrint
                ? 'bg-blue-50 text-blue-800 border-blue-200'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
            }`}
          >
            <Printer className={`w-4 h-4 shrink-0 ${isPosAutoPrint ? 'text-blue-700' : 'text-slate-500'}`} />
            <span className="hidden 2xl:inline">
              {isPosAutoPrint ? 'طباعة تلقائية' : 'طباعة يدوية'}
            </span>
          </button>

          {activeShift ? (
            <button
              type="button"
              onClick={() => {
                setOpenNavMenu(null);
                setActivePage('shift_summary');
                syncPosUrl({ posPage: 'shift_summary', posSub: null });
              }}
              title={
                blindCloseActive && !canSeeProfits
                  ? `وردية مفتوحة نشطة (${activeShift.shiftNumber})`
                  : `درج الوردية: ${activeShift.expectedCashInDrawer} ${currency}`
              }
              className="min-h-[36px] bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg py-1.5 px-2.5 text-xs font-cairo font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition tabular-nums"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
              {blindCloseActive && !canSeeProfits ? (
                <span>وردية • {activeShift.shiftNumber}</span>
              ) : (
                <>
                  <span className="hidden 2xl:inline text-emerald-800">درج الوردية:</span>
                  <span>
                    {activeShift.expectedCashInDrawer} {currency}
                  </span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setOpenNavMenu(null);
                setActivePage('shift_summary');
                syncPosUrl({ posPage: 'shift_summary', posSub: null });
              }}
              className="min-h-[36px] bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-cairo font-extrabold py-1.5 px-2.5 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Wallet className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>افتح وردية</span>
            </button>
          )}

          {!isSellingPage && posItemsCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setOpenNavMenu(null);
                setActivePage('direct_sales');
                syncPosUrl({ posPage: null, posSub: null });
              }}
              className="min-h-[36px] bg-blue-700 hover:bg-blue-800 text-white py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>
                الفاتورة ({posNetTotal} {currency})
              </span>
            </button>
          )}

          {isEmbeddedInAdmin && (
            <button
              type="button"
              onClick={onToggleAdminFocusMode}
              title={
                isAdminFocusMode
                  ? 'إظهار القائمة الجانبية للوحة الإدارة'
                  : 'وضع ملء الشاشة (إخفاء قائمة الإدارة)'
              }
              className={`min-h-[36px] py-1.5 px-2 rounded-lg text-xs font-cairo font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition border ${
                isAdminFocusMode
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              {isAdminFocusMode ? (
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              )}
              <span className="hidden 2xl:inline">
                {isAdminFocusMode ? 'إظهار القائمة' : 'ملء الشاشة'}
              </span>
            </button>
          )}

          {!isEmbeddedInAdmin && canSeeProfits && (
            <Link
              href="/admin"
              title="لوحة الإدارة"
              className="min-h-[36px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 flex items-center gap-1 whitespace-nowrap shrink-0 transition"
            >
              <span>الإدارة</span>
              <ArrowRight className="w-3.5 h-3.5 rotate-180 shrink-0 text-slate-500" />
            </Link>
          )}

          {!isEmbeddedInAdmin && (
            <button
              type="button"
              onClick={onLogout}
              title="خروج الكاشير"
              className="min-h-[36px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold bg-white hover:bg-rose-50 text-rose-700 border border-slate-300 hover:border-rose-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
