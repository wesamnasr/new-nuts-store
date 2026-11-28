'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingBag, ArrowLeft, Truck, Check } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { getCurrencySymbol } from '@/lib/defaults';
import { useIsProductLanding } from '@/lib/ad-mode';

export default function StickyCartBar() {
  const {
    cartCount,
    cartSubtotal,
    discountAmount,
    isCartOpen,
    setIsCartOpen,
    storeData,
  } = useStore();
  const pathname = usePathname();
  const isProductLanding = useIsProductLanding();

  // Show floating cart bar strictly on browsing pages (/ and /shop) so it NEVER covers
  // builder controls (/build-box, /coffee-blender), forms (/checkout, /vip), or /about cards.
  const isBrowsingRoute = pathname === '/' || pathname === '/shop';

  if (
    !isBrowsingRoute ||
    isProductLanding ||
    cartCount <= 0 ||
    isCartOpen
  ) {
    return null;
  }

  const currency = getCurrencySymbol(storeData?.settings);
  const freeThreshold = storeData?.settings.freeShippingThreshold || 300;
  const remainingForFree = Math.max(0, freeThreshold - cartSubtotal);
  const netSubtotal = Math.max(0, cartSubtotal - discountAmount);

  return (
    <div
      style={{ bottom: 'calc(var(--bottom-nav-h, 64px) + var(--safe-bottom, 0px) + 8px)' }}
      className="fixed lg:!bottom-5 inset-x-3 sm:left-auto sm:right-6 z-40 pointer-events-none flex justify-end sm:justify-start print:hidden"
    >
      <div className="pointer-events-auto bg-[#231710]/95 backdrop-blur-md text-[#FAF6F0] border border-[#3E2A1E] rounded-2xl px-3 py-2 sm:px-4 sm:py-2.5 shadow-elevated flex items-center justify-between gap-2.5 sm:gap-4 w-full sm:w-auto sm:min-w-[350px] max-w-md transition-all duration-300">
        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          className="flex items-center gap-2.5 sm:gap-3 text-right min-w-0 flex-1 min-h-[44px] cursor-pointer"
        >
          <div className="relative w-10 h-10 rounded-xl bg-white/15 text-[#FAF6F0] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
            <span className="absolute -top-1.5 -right-1.5 bg-[#D4AF37] text-[#231710] text-[11px] font-black min-w-[19px] h-[19px] px-1 rounded-full flex items-center justify-center tabular-nums leading-none">
              {cartCount}
            </span>
          </div>

          <div className="min-w-0 flex-1 leading-snug">
            <div className="font-cairo text-sm font-black text-[#FAF6F0] tabular-nums whitespace-nowrap">
              {netSubtotal} {currency}
            </div>
            <div className="text-xs text-[#EDE3D5] flex items-center gap-1 flex-wrap">
              {remainingForFree === 0 ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="text-emerald-200 font-bold">توصيل محلي مجاني مفعّل</span>
                </>
              ) : (
                <>
                  <Truck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>باقي {remainingForFree} {currency} للتوصيل المحلي المجاني</span>
                </>
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            href="/checkout"
            className="bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo text-xs sm:text-[13px] font-black min-h-[44px] px-4 py-2 rounded-control flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-subtle"
          >
            <span>إتمام الطلب</span>
            <ArrowLeft className="w-4 h-4 shrink-0" />
          </Link>
        </div>
      </div>
    </div>
  );
}
