'use client';

import React from 'react';
import { Lock, Receipt, Scale, Truck, Wallet, WifiOff } from 'lucide-react';
import type { PosPageId } from './pos.types';
import { getSafeImageUrl } from '@/lib/defaults';

interface PosTopBarNavMenusProps {
  isEmbeddedInAdmin: boolean;
  storeName: string;
  hasOpenShift: boolean;
  activePage: PosPageId;
  setActivePage: (p: PosPageId) => void;
  syncPosUrl: (updates: Record<string, string | null>) => void;
  pendingOnlineCount: number;
  isOnline: boolean;
  offlineQueueCount: number;
  offlineBannerDismissed: boolean;
  onShowOfflineBanner: () => void;
}

export default function PosTopBarNavMenus({
  isEmbeddedInAdmin,
  storeName,
  hasOpenShift,
  activePage,
  setActivePage,
  syncPosUrl,
  pendingOnlineCount,
  isOnline,
  offlineQueueCount,
  offlineBannerDismissed,
  onShowOfflineBanner,
}: PosTopBarNavMenusProps) {
  const isDirectSalesFamily =
    activePage === 'direct_sales' || activePage === 'boxes' || activePage === 'coffee_blend';

  return (
    <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 min-w-0">
      {!isEmbeddedInAdmin && (
        <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-200 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
              alt={storeName}
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-cairo font-extrabold text-xs text-slate-900 max-w-[120px] truncate hidden 2xl:inline">
            كاشير {storeName}
          </span>
        </div>
      )}

      {hasOpenShift ? (
        <>
          <button
            type="button"
            onClick={() => {
              setActivePage('direct_sales');
              syncPosUrl({ posPage: null, posSub: null });
            }}
            title="البيع المباشر والبوكسات والبن (F1)"
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
              isDirectSalesFamily
                ? 'bg-[#231710] text-[#FAF6F0] border-[#231710] shadow-xs'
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
            title="فواتير ومرتجعات الوردية الحالية (F4)"
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
              activePage === 'invoices_table'
                ? 'bg-[#231710] text-[#FAF6F0] border-[#231710] shadow-xs'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5 shrink-0" />
            <span>الفواتير والمرتجعات</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePage('shift_expenses');
              syncPosUrl({ posPage: 'shift_expenses', posSub: null });
            }}
            title="فواتير مصروفات الوردية الحالية (F5)"
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
              activePage === 'shift_expenses'
                ? 'bg-[#231710] text-[#FAF6F0] border-[#231710] shadow-xs'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <Wallet className="w-3.5 h-3.5 shrink-0" />
            <span>فواتير المصروفات</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePage('online_orders');
              syncPosUrl({ posPage: 'online_orders', posSub: null });
            }}
            title="طلبات الأونلاين (F6)"
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
              activePage === 'online_orders'
                ? 'bg-[#231710] text-[#FAF6F0] border-[#231710] shadow-xs'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <Truck className="w-3.5 h-3.5 shrink-0" />
            <span>الأونلاين</span>
            {pendingOnlineCount > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full font-extrabold tabular-nums leading-none ${
                  activePage === 'online_orders'
                    ? 'bg-[#D4AF37] text-[#231710]'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {pendingOnlineCount}
              </span>
            )}
          </button>
        </>
      ) : (
        <span className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#FAF6F0] border border-[#DEC9AF] text-xs font-cairo font-extrabold text-[#231710] inline-flex items-center gap-1.5 shrink-0">
          <Lock className="w-3.5 h-3.5 text-[#C88A4B] shrink-0" />
          <span>نقطة البيع مقفلة لحين فتح الوردية</span>
        </span>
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
