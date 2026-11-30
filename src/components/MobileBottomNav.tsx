'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Store, Gift, Crown, ShoppingBag } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { useIsProductLanding } from '@/lib/ad-mode';

/**
 * Single Authoritative Mobile Bottom Navigation Bar (UX Constitution §4.1)
 * - Strictly 5 destinations inside the thumb zone on screens < lg.
 * - Auto-hides on staff portals, /product/* (so PDP sticky CTA is 100% unobstructed),
 *   and /checkout (so checkout inputs & final confirm CTA stay uncluttered).
 * - Respects iOS safe-area-inset-bottom.
 */
export default function MobileBottomNav() {
  const pathname = usePathname();
  const isProductLanding = useIsProductLanding();
  const { cartCount } = useStore();

  if (
    isProductLanding ||
    pathname?.startsWith('/checkout') ||
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/pos') ||
    pathname?.startsWith('/cashier') ||
    pathname?.startsWith('/supplier') ||
    pathname?.startsWith('/accountant') ||
    pathname?.startsWith('/rider')
  ) {
    return null;
  }

  const navLinks = [
    { href: '/', label: 'الرئيسية', icon: Home, match: pathname === '/' },
    { href: '/shop', label: 'المتجر', icon: Store, match: pathname?.startsWith('/shop') },
    { href: '/build-box', label: 'صمّم بوكسك', icon: Gift, match: pathname?.startsWith('/build-box') },
    { href: '/vip', label: 'محفظة VIP', icon: Crown, match: pathname?.startsWith('/vip') },
  ];

  return (
    <nav
      aria-label="التنقل السريع للهاتف"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E6DDD0] shadow-[0_-6px_22px_-8px_rgba(35,23,16,0.12)] pb-safe-bottom print:hidden"
    >
      <div className="grid grid-cols-5 items-center max-w-lg mx-auto px-1.5 h-[64px]">
        {navLinks.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                item.match
                  ? 'text-[#231710] font-extrabold bg-[#F3ECE1]/85'
                  : 'text-[#5C493C] hover:text-[#231710] font-semibold'
              }`}
            >
              {item.match && (
                <span className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full bg-[#D4AF37]" />
              )}
              <Icon
                className={`w-5 h-5 ${item.match ? 'text-[#9A6836]' : 'text-[#5C493C]'}`}
              />
              <span className="font-cairo text-[11px] leading-none whitespace-nowrap">
                {item.label}
              </span>
            </Link>
          );
        })}

        <Link
          href="/cart"
          className={`relative min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
            pathname?.startsWith('/cart')
              ? 'text-[#231710] font-extrabold bg-[#F3ECE1]/85'
              : 'text-[#231710] hover:bg-[#F3ECE1]/70 font-bold'
          }`}
          aria-label="سلة المشتريات"
        >
          {pathname?.startsWith('/cart') && (
            <span className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full bg-[#D4AF37]" />
          )}
          <div className="relative">
            <ShoppingBag
              className={`w-5 h-5 ${
                pathname?.startsWith('/cart') ? 'text-[#9A6836]' : 'text-[#231710]'
              }`}
            />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[19px] h-[19px] px-1 rounded-full bg-[#D4AF37] text-[#231710] text-[10px] font-black flex items-center justify-center tabular-nums leading-none border border-white shadow-sm">
                {cartCount}
              </span>
            )}
          </div>
          <span className="font-cairo text-[11px] leading-none">السلة</span>
        </Link>
      </div>
    </nav>
  );
}
