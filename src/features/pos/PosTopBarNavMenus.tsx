'use client';

import React from 'react';
import { Monitor, Receipt, Scale, Truck, Wallet, WifiOff } from 'lucide-react';
import type { StoreFeatureFlags } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import type { PosPageId } from './pos.types';

interface PosTopBarNavMenusProps {
  isEmbeddedInAdmin: boolean;
  storeName: string;
  activePage: PosPageId;
  setActivePage: (p: PosPageId) => void;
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
  syncPosUrl,
  featureFlags,
  pendingOnlineCount,
  isOnline,
  offlineQueueCount,
  offlineBannerDismissed,
  onShowOfflineBanner,
}: PosTopBarNavMenusProps) {
  const isDirectSalesFamily =
    activePage === 'direct_sales' || activePage === 'boxes' || activePage === 'coffee_blend';

  return (
    <div className="flex flex-wrap lg:flex-nowrap items-center gap-1 min-w-0">
      {!isEmbeddedInAdmin && (
        <div className="hidden sm:flex items-center gap-1.5 pl-1.5 border-l border-slate-200 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
              alt={storeName}
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-cairo font-extrabold text-xs text-slate-900 max-w-[110px] truncate hidden 2xl:inline">
            كاشير {storeName}
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setActivePage('direct_sales');
          syncPosUrl({ posPage: null, posSub: null });
        }}
        title="البيع المباشر والبوكسات والبن (F1)"
        className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
          isDirectSalesFamily
            ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
        }`}
      >
        <Scale className="w-3.5 h-3.5 shrink-0" />
        <span>البيع المباشر</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setActivePage('invoices_table');
          syncPosUrl({ posPage: 'invoices_table', posSub: null });
        }}
        title="الفواتير والمرتجعات (F4)"
        className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
          activePage === 'invoices_table'
            ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
        }`}
      >
        <Receipt className="w-3.5 h-3.5 shrink-0" />
        <span>الفواتير والمرتجعات</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setActivePage('online_orders');
          syncPosUrl({ posPage: 'online_orders', posSub: null });
        }}
        title="طلبات الأونلاين (F6)"
        className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
          activePage === 'online_orders'
            ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
        }`}
      >
        <Truck className="w-3.5 h-3.5 shrink-0" />
        <span>الأونلاين</span>
        {pendingOnlineCount > 0 && (
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-extrabold tabular-nums leading-none ${
              activePage === 'online_orders'
                ? 'bg-white text-blue-700'
                : 'bg-rose-600 text-white'
            }`}
          >
            {pendingOnlineCount}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          setActivePage('shift_summary');
          syncPosUrl({ posPage: 'shift_summary', posSub: null });
        }}
        title="الوردية والدرج (F5)"
        className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
          activePage === 'shift_summary'
            ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
        }`}
      >
        <Wallet className="w-3.5 h-3.5 shrink-0" />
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
          aria-label="شاشة العميل"
          className="min-h-[36px] px-2 py-1.5 rounded-lg text-xs font-cairo font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
        >
          <Monitor className="w-3.5 h-3.5 shrink-0 text-slate-600" />
          <span className="hidden 2xl:inline">شاشة العميل</span>
        </button>
      )}

      {(!isOnline || offlineQueueCount > 0) && offlineBannerDismissed && (
        <button
          type="button"
          onClick={onShowOfflineBanner}
          title="إظهار تفاصيل وضع الأوفلاين والمزامنة"
          className="min-h-[36px] px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-700" />
          <span>{offlineQueueCount > 0 ? `أوفلاين (${offlineQueueCount})` : 'أوفلاين'}</span>
        </button>
      )}
    </div>
  );
}
