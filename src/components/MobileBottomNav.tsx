'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Store, Gift, Crown, ShoppingBag } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { getResolvedFeatureFlags, getResolvedPageContent } from '@/lib/defaults';
import { useIsProductLanding } from '@/lib/ad-mode';

export default function MobileBottomNav() {
  const pathname = usePathname();
  const isProductLanding = useIsProductLanding();
  const { cartCount, storeData } = useStore();
  const featureFlags = getResolvedFeatureFlags(storeData?.settings);
  const pageContent = getResolvedPageContent(storeData?.settings);
  const isVipWalletEnabled =
    featureFlags.enableVipWallet && pageContent.enableVipWallet !== false;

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
    { href: '/', label: 'الرئيسية', icon: Home, match: pathname === '/', enabled: true },
    { href: '/shop', label: 'المتجر', icon: Store, match: pathname?.startsWith('/shop'), enabled: true },
    {
      href: '/build-box',
      label: 'صمّم بوكسك',
      icon: Gift,
      match: pathname?.startsWith('/build-box'),
      enabled: featureFlags.enableCustomBoxes,
    },
    {
      href: '/vip',
      label: 'محفظة VIP',
      icon: Crown,
      match: pathname?.startsWith('/vip'),
      enabled: isVipWalletEnabled,
    },
  ].filter((item) => item.enabled);

  const totalCols = navLinks.length + 1;
  const gridColsClass =
    totalCols === 5 ? 'grid-cols-5' : totalCols === 4 ? 'grid-cols-4' : 'grid-cols-3';

  return (
    <nav
      aria-label="التنقل السريع للهاتف"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E6DDD0] shadow-[0_-6px_22px_-8px_rgba(35,23,16,0.12)] pb-safe-bottom print:hidden"
    >
      <div className={`grid ${gridColsClass} items-center max-w-lg mx-auto px-1 h-[52px]`}>
        {navLinks.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                item.match
                  ? 'text-[#231710] font-extrabold bg-[#F3ECE1]/85'
                  : 'text-[#5C493C] hover:text-[#231710] font-semibold'
              }`}
            >
              {item.match && (
                <span className="absolute top-0 inset-x-3 h-[2px] rounded-b-full bg-[#D4AF37]" />
              )}
              <Icon
                className={`w-4 h-4 ${item.match ? 'text-[#9A6836]' : 'text-[#5C493C]'}`}
              />
              <span className="font-cairo text-[10px] leading-none whitespace-nowrap">
                {item.label}
              </span>
            </Link>
          );
        })}

        <Link
          href="/cart"
          rel="nofollow"
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
            pathname?.startsWith('/cart')
              ? 'text-[#231710] font-extrabold bg-[#F3ECE1]/85'
              : 'text-[#231710] hover:bg-[#F3ECE1]/70 font-bold'
          }`}
          aria-label="سلة المشتريات"
        >
          {pathname?.startsWith('/cart') && (
            <span className="absolute top-0 inset-x-3 h-[2px] rounded-b-full bg-[#D4AF37]" />
          )}
          <div className="relative">
            <ShoppingBag
              className={`w-4 h-4 ${
                pathname?.startsWith('/cart') ? 'text-[#9A6836]' : 'text-[#231710]'
              }`}
            />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D4AF37] text-[#231710] text-[9px] font-black flex items-center justify-center tabular-nums leading-none border border-white shadow-sm">
                {cartCount}
              </span>
            )}
          </div>
          <span className="font-cairo text-[10px] leading-none">السلة</span>
        </Link>
      </div>
    </nav>
  );
}
