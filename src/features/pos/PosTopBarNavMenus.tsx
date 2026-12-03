'use client';

import React from 'react';
import { ChevronDown, Coffee, Gift, Monitor, Receipt, RotateCcw, Scale, Truck, Wallet, WifiOff } from 'lucide-react';
import type { StoreFeatureFlags } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import type { PosPageId } from './pos.types';

interface PosTopBarNavMenusProps {
  isEmbeddedInAdmin: boolean;
  storeName: string;
  activePage: PosPageId;
  setActivePage: (p: PosPageId) => void;
  boxTab: 'ready' | 'touch_builder';
  setBoxTab: (t: 'ready' | 'touch_builder') => void;
  coffeeTab: 'ready' | 'custom_bag';
  setCoffeeTab: (t: 'ready' | 'custom_bag') => void;
  openNavMenu: null | 'boxes_coffee' | 'invoices_online';
  setOpenNavMenu: React.Dispatch<React.SetStateAction<null | 'boxes_coffee' | 'invoices_online'>>;
  syncPosUrl: (updates: Record<string, string | null>) => void;
  featureFlags: StoreFeatureFlags;
  pendingOnlineCount: number;
  isOnline: boolean;
  offlineQueueCount: number;
  offlineBannerDismissed: boolean;
  onShowOfflineBanner: () => void;
}

export default function PosTopBarNavMenus({
  isEmbeddedInAdmin,
  storeName,
  activePage,
  setActivePage,
  boxTab,
  setBoxTab,
  coffeeTab,
  setCoffeeTab,
  openNavMenu,
  setOpenNavMenu,
  syncPosUrl,
  featureFlags,
  pendingOnlineCount,
  isOnline,
  offlineQueueCount,
  offlineBannerDismissed,
  onShowOfflineBanner,
}: PosTopBarNavMenusProps) {
  const isBoxesOrCoffeeActive = activePage === 'boxes' || activePage === 'coffee_blend';
  const isInvoicesOrOnlineActive = activePage === 'invoices_table' || activePage === 'online_orders';
  const showBoxesOrCoffeeChoice = featureFlags.enableCustomBoxes || featureFlags.enableCoffeeBlender;

  return (
    <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
      {!isEmbeddedInAdmin && (
        <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-200">
          <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
              alt={storeName}
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-cairo font-extrabold text-xs text-slate-900 max-w-[115px] truncate hidden 2xl:inline">
            كاشير {storeName}
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setOpenNavMenu(null);
          setActivePage('direct_sales');
          syncPosUrl({ posPage: null, posSub: null });
        }}
        title="البيع المباشر (F1)"
        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
          activePage === 'direct_sales'
            ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
        }`}
      >
        <Scale className="w-4 h-4 shrink-0" />
        <span>البيع المباشر</span>
      </button>

      {showBoxesOrCoffeeChoice && (
        <div className="relative">
          <button
            type="button"
            aria-expanded={openNavMenu === 'boxes_coffee'}
            onClick={() =>
              setOpenNavMenu((prev) => (prev === 'boxes_coffee' ? null : 'boxes_coffee'))
            }
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
              isBoxesOrCoffeeActive
                ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <Gift className="w-4 h-4 shrink-0" />
            <span>البوكسات والبن</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${
                openNavMenu === 'boxes_coffee' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openNavMenu === 'boxes_coffee' && (
            <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-2xl border border-[#E8E0D5] shadow-xl p-1.5 z-50 space-y-1">
              {featureFlags.enableCustomBoxes && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePage('boxes');
                      setBoxTab('ready');
                      setOpenNavMenu(null);
                      syncPosUrl({ posPage: 'boxes', posSub: 'ready' });
                    }}
                    className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-cairo font-bold flex items-center gap-2 transition cursor-pointer text-right ${
                      activePage === 'boxes' && boxTab === 'ready'
                        ? 'bg-[#231710] text-white'
                        : 'text-[#231710] hover:bg-[#FAF6F0]'
                    }`}
                  >
                    <Gift className="w-4 h-4 shrink-0 text-[#9A6836]" />
                    <span>{featureFlags.boxesModuleLabel || 'البوكسات'} — الجاهزة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePage('boxes');
                      setBoxTab('touch_builder');
                      setOpenNavMenu(null);
                      syncPosUrl({ posPage: 'boxes', posSub: 'touch_builder' });
                    }}
                    className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-cairo font-bold flex items-center gap-2 transition cursor-pointer text-right ${
                      activePage === 'boxes' && boxTab === 'touch_builder'
                        ? 'bg-[#231710] text-white'
                        : 'text-[#231710] hover:bg-[#FAF6F0]'
                    }`}
                  >
                    <Gift className="w-4 h-4 shrink-0 text-[#9A6836]" />
                    <span>تكوين بوكس باللمس</span>
                  </button>
                </>
              )}

              {featureFlags.enableCoffeeBlender && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePage('coffee_blend');
                      setCoffeeTab('ready');
                      setOpenNavMenu(null);
                      syncPosUrl({ posPage: 'coffee_blend', posSub: 'ready' });
                    }}
                    className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-cairo font-bold flex items-center gap-2 transition cursor-pointer text-right ${
                      activePage === 'coffee_blend' && coffeeTab === 'ready'
                        ? 'bg-[#231710] text-white'
                        : 'text-[#231710] hover:bg-[#FAF6F0]'
                    }`}
                  >
                    <Coffee className="w-4 h-4 shrink-0 text-[#9A6836]" />
                    <span>{featureFlags.blenderModuleLabel || 'توليفة البن'} — الجاهز</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePage('coffee_blend');
                      setCoffeeTab('custom_bag');
                      setOpenNavMenu(null);
                      syncPosUrl({ posPage: 'coffee_blend', posSub: 'custom_bag' });
                    }}
                    className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-cairo font-bold flex items-center gap-2 transition cursor-pointer text-right ${
                      activePage === 'coffee_blend' && coffeeTab === 'custom_bag'
                        ? 'bg-[#231710] text-white'
                        : 'text-[#231710] hover:bg-[#FAF6F0]'
                    }`}
                  >
                    <Coffee className="w-4 h-4 shrink-0 text-[#9A6836]" />
                    <span>خلط توليفة مخصوصة</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className="relative">
        <button
          type="button"
          aria-expanded={openNavMenu === 'invoices_online'}
          onClick={() =>
            setOpenNavMenu((prev) => (prev === 'invoices_online' ? null : 'invoices_online'))
          }
          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
            isInvoicesOrOnlineActive
              ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
              : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
          }`}
        >
          <Receipt className="w-4 h-4 shrink-0" />
          <span>الفواتير والأونلاين</span>
          {pendingOnlineCount > 0 && (
            <span className="text-[11px] px-1.5 py-0.5 rounded-full font-bold tabular-nums bg-rose-600 text-white leading-none">
              {pendingOnlineCount}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              openNavMenu === 'invoices_online' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openNavMenu === 'invoices_online' && (
          <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-xl border border-slate-200 shadow-lg p-1.5 z-50 space-y-1">
            <button
              type="button"
              onClick={() => {
                setActivePage('invoices_table');
                setOpenNavMenu(null);
                syncPosUrl({ posPage: 'invoices_table', posSub: null });
              }}
              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                activePage === 'invoices_table'
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2">
                <Receipt className="w-4 h-4 shrink-0 text-slate-500" />
                <span>الفواتير والمرتجعات</span>
              </span>
              <span className="text-[11px] text-slate-400">F4</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActivePage('online_orders');
                setOpenNavMenu(null);
                syncPosUrl({ posPage: 'online_orders', posSub: null });
              }}
              className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                activePage === 'online_orders'
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2">
                <Truck className="w-4 h-4 shrink-0 text-slate-500" />
                <span>طلبات الأونلاين</span>
              </span>
              {pendingOnlineCount > 0 ? (
                <span className="text-[11px] px-2 py-0.5 rounded-full font-bold tabular-nums bg-rose-50 text-rose-700 border border-rose-200">
                  {pendingOnlineCount}
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">F6</span>
              )}
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          setOpenNavMenu(null);
          setActivePage('invoices_table');
          syncPosUrl({ posPage: 'invoices_table', posSub: null });
        }}
        title="الفواتير والمرتجعات السريعة (F4)"
        className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
          activePage === 'invoices_table'
            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
            : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
        }`}
      >
        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
        <span>مرتجع / فواتير</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setOpenNavMenu(null);
          setActivePage('shift_summary');
          syncPosUrl({ posPage: 'shift_summary', posSub: null });
        }}
        title="الوردية والدرج (F5)"
        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
          activePage === 'shift_summary'
            ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
        }`}
      >
        <Wallet className="w-4 h-4 shrink-0" />
        <span>الوردية والدرج</span>
      </button>

      {featureFlags.showCustomerDisplayBtn !== false && (
        <button
          type="button"
          onClick={() => {
            window.open(
              '/pos/customer-display',
              'mizan_customer_display',
              'width=1024,height=720,menubar=no,toolbar=no,location=no,status=no'
            );
          }}
          title="فتح شاشة عرض العميل اللحظية على شاشة ثانية أو تابلت"
          className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-cairo font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-1.5 transition cursor-pointer"
        >
          <Monitor className="w-4 h-4 shrink-0 text-slate-500" />
          <span className="hidden xl:inline">شاشة العميل</span>
        </button>
      )}

      {(!isOnline || offlineQueueCount > 0) && offlineBannerDismissed && (
        <button
          type="button"
          onClick={onShowOfflineBanner}
          title="إظهار تفاصيل وضع الأوفلاين والمزامنة"
          className="min-h-[36px] px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-700" />
          <span>{offlineQueueCount > 0 ? `أوفلاين (${offlineQueueCount})` : 'أوفلاين'}</span>
        </button>
      )}
    </div>
  );
}
