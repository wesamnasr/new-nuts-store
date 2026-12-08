'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Command,
  ExternalLink,
  LogOut,
  Menu,
  MoreHorizontal,
  RotateCcw,
  Search,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AdminRole, StoreSettings } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import { buildUrlWithParams } from '@/lib/url-sync';
import { LEGACY_OFFERS_TABS, LEGACY_STOREFRONT_TABS, type AdminTab } from './admin.constants';
import CloudHubSyncStatusPill from './CloudHubSyncStatusPill';

export interface AdminNavItem {
  id: AdminTab;
  group: 'sales' | 'inventory' | 'accounting' | 'management';
  label: string;
  icon: React.ReactNode;
  urgentCount?: number;
  roles: AdminRole[];
}

const NAV_GROUPS: Array<{ id: AdminNavItem['group']; title: string }> = [
  { id: 'sales', title: 'المبيعات' },
  { id: 'inventory', title: 'المخزون والتوريد' },
  { id: 'accounting', title: 'الحسابات' },
  { id: 'management', title: 'الإدارة والإعدادات' },
];

const PRIMARY_NAV_PRIORITY: AdminTab[] = [
  'overview',
  'orders',
  'offers',
  'products',
  'accounting_portal',
  'cashier_portal',
];

interface AdminShellLayoutProps {
  settings: StoreSettings;
  activeTab: AdminTab;
  posFocusMode: boolean;
  navItems: AdminNavItem[];
  currentNavLabel: string;
  roleHeaderBadge: { label: string; roleLabel?: string; cls: string };
  isFullAdmin: boolean;
  currentRole: AdminRole;
  saving: boolean;
  isSoundMuted: boolean;
  onSelectTab: (tab: AdminTab, extraParams?: Record<string, string | null>) => void;
  onLogout: () => void;
  onOpenCommandPalette: () => void;
  onToggleSound: () => void;
  children: React.ReactNode;
}

export default function AdminShellLayout({
  settings,
  activeTab,
  posFocusMode,
  navItems,
  currentNavLabel,
  roleHeaderBadge,
  isFullAdmin,
  currentRole,
  saving,
  isSoundMuted,
  onSelectTab,
  onLogout,
  onOpenCommandPalette,
  onToggleSound,
  children,
}: AdminShellLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  const moreNavRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreNavOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (moreNavRef.current && !moreNavRef.current.contains(event.target as Node)) {
        setMoreNavOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreNavOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreNavOpen]);

  const prioritizedNavItems = [...navItems].sort((a, b) => {
    const idxA = PRIMARY_NAV_PRIORITY.indexOf(a.id);
    const idxB = PRIMARY_NAV_PRIORITY.indexOf(b.id);
    return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
  });
  const primaryTopNavItems = prioritizedNavItems.slice(0, 5);
  const secondaryTopNavItems = prioritizedNavItems.slice(5);
  const isItemActive = (itemId: AdminTab) =>
    itemId === 'offers'
      ? activeTab === 'offers' || LEGACY_OFFERS_TABS.includes(activeTab)
      : itemId === 'storefront_cms'
        ? activeTab === 'storefront_cms' || LEGACY_STOREFRONT_TABS.includes(activeTab)
        : activeTab === itemId;
  const isSecondaryTabActive = secondaryTopNavItems.some((item) => isItemActive(item.id));

  const makeTabHref = (tabId: AdminTab) =>
    buildUrlWithParams('/admin', {
      tab: tabId,
      hub: null,
      subtab: null,
      status: null,
      invoice: null,
      productModal: null,
      invStatus: null,
    });

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#F1F5F9] text-slate-900 flex flex-col lg:flex-row lg:items-start">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* RIGHT-HAND EXECUTIVE RTL SIDEBAR */}
      <aside
        className={`${
          activeTab === 'cashier_portal' && posFocusMode ? 'hidden' : 'flex'
        } fixed lg:sticky top-0 right-0 z-50 lg:z-30 h-screen max-h-screen w-60 shrink-0 lg:self-start overflow-hidden bg-white text-slate-900 border-l border-slate-200 shadow-[0_1px_4px_rgba(15,23,42,0.06)] flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="shrink-0 px-4 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
              <img
                src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
                alt={settings.storeName}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <h2 className="font-cairo text-xs font-extrabold text-slate-900 truncate">
                {settings.storeName}
              </h2>
              <div
                dir="auto"
                title={roleHeaderBadge.roleLabel ? `${roleHeaderBadge.label} • ${roleHeaderBadge.roleLabel}` : undefined}
                className="text-[11px] font-bold text-slate-700 truncate flex items-center gap-1"
              >
                <UserCheck className="w-3 h-3 text-blue-700 shrink-0" />
                <span className="truncate">{roleHeaderBadge.label}</span>
                {roleHeaderBadge.roleLabel && roleHeaderBadge.roleLabel !== roleHeaderBadge.label && (
                  <span className="text-[10px] font-extrabold text-slate-500 shrink-0">
                    ({roleHeaderBadge.roleLabel})
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-4">
          {NAV_GROUPS.map((grp) => {
            const groupItems = navItems.filter((item) => item.group === grp.id);
            if (groupItems.length === 0) return null;
            return (
              <div key={grp.id} className="space-y-1">
                <div className="px-2.5 text-[10px] font-extrabold text-slate-400 tracking-wide">
                  {grp.title}
                </div>
                {groupItems.map((item) => {
                  const isActive = isItemActive(item.id);
                  return (
                    <a
                      key={item.id}
                      href={makeTabHref(item.id)}
                      onClick={(e) => {
                        e.preventDefault();
                        onSelectTab(item.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full min-h-[36px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-right transition-colors ${
                        isActive
                          ? 'bg-blue-50 text-blue-700 font-extrabold border border-blue-200/80'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 font-semibold border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`}>
                          {item.icon}
                        </span>
                        <span className="text-xs truncate">{item.label}</span>
                      </div>

                      {item.urgentCount !== undefined && item.urgentCount > 0 && (
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 tabular-nums ${
                            isActive
                              ? 'bg-blue-700 text-white'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {item.urgentCount}
                        </span>
                      )}
                    </a>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 p-3 border-t border-slate-200 space-y-1.5 bg-slate-50/80">
          {(isFullAdmin || currentRole === 'cashier') && (
            <Link
              href="/pos"
              className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3 py-2 rounded-lg flex items-center justify-between transition"
            >
              <span>نقطة البيع (POS)</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-300" />
            </Link>
          )}
          <Link
            href="/"
            className="w-full bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 hover:text-slate-900 text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center justify-between transition"
          >
            <span>معاينة المتجر</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </Link>
          <button
            onClick={onLogout}
            className="w-full bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition border border-slate-200 hover:border-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل خروج</span>
          </button>
        </div>
      </aside>

      {/* MAIN WORKSPACE CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 w-full max-w-full">
        <header
          className={`${
            activeTab === 'cashier_portal' && posFocusMode ? 'hidden' : 'block'
          } sticky top-0 z-30 bg-white border-b border-slate-200`}
        >
          <div className="px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 shrink-0 cursor-pointer"
                aria-label="فتح القائمة الجانبية"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="font-cairo text-xs font-black text-slate-500 hidden xl:inline">
                  لوحة إدارة {settings.storeName}
                </span>
                <span className="text-slate-300 hidden xl:inline">|</span>
                <h1 className="font-cairo text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  {currentNavLabel}
                </h1>
                {saving && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] bg-blue-50 text-blue-700 border border-blue-200 font-bold px-2.5 py-0.5 rounded-full shrink-0">
                    <RotateCcw className="w-3 h-3 animate-spin" />
                    <span>جاري الحفظ...</span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenCommandPalette}
                title="البحث والأوامر السريعة (Ctrl + K)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-blue-700" />
                <span className="hidden md:inline">بحث سريع</span>
                <span className="hidden lg:inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-500 bg-white border border-slate-200 px-1 py-0.2 rounded">
                  <Command className="w-2.5 h-2.5" />K
                </span>
              </button>

              <span
                dir="auto"
                title={roleHeaderBadge.roleLabel ? `${roleHeaderBadge.label} — الدور: ${roleHeaderBadge.roleLabel}` : undefined}
                className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-lg border max-w-[260px] truncate ${roleHeaderBadge.cls}`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{roleHeaderBadge.label}</span>
                {roleHeaderBadge.roleLabel && roleHeaderBadge.roleLabel !== roleHeaderBadge.label && (
                  <span className="opacity-80 text-[11px] font-bold shrink-0">
                    • {roleHeaderBadge.roleLabel}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={onToggleSound}
                className={`p-1.5 rounded-lg border transition cursor-pointer ${
                  isSoundMuted
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                }`}
                title={isSoundMuted ? 'تشغيل التنبيه الصوتي للطلبات' : 'كتم التنبيه الصوتي'}
              >
                {isSoundMuted ? <VolumeX className="w-4 h-4 text-rose-600" /> : <Volume2 className="w-4 h-4 text-slate-700" />}
              </button>
            </div>
          </div>

          {/* Mobile/Tablet Top Navigation Bar */}
          <div className="lg:hidden flex items-center justify-between gap-2 px-4 sm:px-6 py-2 bg-slate-50 border-t border-slate-200">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
              {primaryTopNavItems.map((item) => {
                const isActive = isItemActive(item.id);
                return (
                  <a
                    key={item.id}
                    href={makeTabHref(item.id)}
                    onClick={(e) => {
                      e.preventDefault();
                      onSelectTab(item.id);
                      setMoreNavOpen(false);
                    }}
                    className={`min-h-[40px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 transition cursor-pointer ${
                      isActive
                        ? 'bg-blue-700 text-white font-extrabold shadow-xs'
                        : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-100 font-semibold'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span>{item.label}</span>
                    {item.urgentCount !== undefined && item.urgentCount > 0 && (
                      <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${isActive ? 'bg-white text-blue-700' : 'bg-rose-600 text-white'}`}>
                        {item.urgentCount}
                      </span>
                    )}
                  </a>
                );
              })}
            </div>

            {secondaryTopNavItems.length > 0 && (
              <div className="relative shrink-0" ref={moreNavRef}>
                <button
                  type="button"
                  onClick={() => setMoreNavOpen((prev) => !prev)}
                  aria-expanded={moreNavOpen}
                  className={`min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap transition cursor-pointer border ${
                    isSecondaryTabActive || moreNavOpen
                      ? 'bg-blue-700 text-white border-blue-700 font-extrabold'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-100 font-bold'
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4 shrink-0" />
                  <span>المزيد ▾</span>
                </button>

                {moreNavOpen && (
                  <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-xl p-1.5 z-50 space-y-1">
                    {secondaryTopNavItems.map((item) => {
                      const isActive = isItemActive(item.id);
                      return (
                        <a
                          key={item.id}
                          href={makeTabHref(item.id)}
                          onClick={(e) => {
                            e.preventDefault();
                            onSelectTab(item.id);
                            setMoreNavOpen(false);
                          }}
                          className={`min-h-[40px] w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition ${
                            isActive ? 'bg-blue-50 text-blue-700 font-extrabold border border-blue-200' : 'text-slate-800 hover:bg-slate-100 font-semibold'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className={isActive ? 'text-blue-700' : 'text-slate-400'}>{item.icon}</span>
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.urgentCount !== undefined && item.urgentCount > 0 && (
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${isActive ? 'bg-blue-700 text-white' : 'bg-rose-600 text-white'}`}>
                              {item.urgentCount}
                            </span>
                          )}
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main
          className={
            activeTab === 'cashier_portal'
              ? posFocusMode
                ? 'p-1.5 sm:p-2 w-full max-w-none min-w-0'
                : 'p-2 sm:p-3 w-full max-w-none min-w-0'
              : 'p-3 sm:p-4 lg:px-5 space-y-4 w-full max-w-none min-w-0'
          }
        >
          <CloudHubSyncStatusPill settings={settings} activeTab={activeTab} />
          {children}
        </main>
      </div>
    </div>
  );
}
