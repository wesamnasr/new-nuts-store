'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { useStore } from '@/context/StoreContext';
import { getResolvedPageContent, stripUiEmojis } from '@/lib/defaults';
import { formatWhatsAppPhone } from '@/lib/validation';
import { useIsProductLanding } from '@/lib/ad-mode';

export default function FloatingWhatsApp() {
  const { storeData, isCartOpen, cartCount, trackPixelEvent } = useStore();
  const pathname = usePathname();
  const isProductLanding = useIsProductLanding();

  // Keep focused checkout, builders, product landing, VIP, and info forms 100% unobstructed.
  const isAllowedFabRoute =
    pathname === '/' || pathname === '/shop' || pathname === '/storefront-preview';

  if (
    !isAllowedFabRoute ||
    isProductLanding ||
    isCartOpen
  ) {
    return null;
  }

  const settings = storeData?.settings;
  const pageContent = getResolvedPageContent(settings);
  if (pageContent.showFloatingWhatsapp === false) {
    return null;
  }

  const storeName = stripUiEmojis(
    settings?.storeName || 'محمصة حفصة للبن والمكسرات'
  );
  const whatsappNumber = formatWhatsAppPhone(settings?.whatsappNumber);
  const tooltipText =
    stripUiEmojis(pageContent.floatingWhatsappText || '') ||
    'اطلب أو استفسر عبر واتساب';

  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    `مرحباً ${storeName}، أود الاستفسار والطلب من المتجر.`
  )}`;

  const hasStickyCart = cartCount > 0;

  return (
    <div
      style={{ bottom: 'calc(var(--bottom-nav-h, 64px) + var(--safe-bottom, 0px) + 18px)' }}
      className={`fixed left-3 sm:left-5 lg:!bottom-5 z-40 ${
        hasStickyCart ? 'hidden lg:flex' : 'flex'
      } items-center gap-2.5 group print:hidden transition-all duration-200`}
    >
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noreferrer"
        onClick={() =>
          trackPixelEvent('Contact', {
            source: 'floating_whatsapp',
            page: pathname || '/',
          })
        }
        aria-label={tooltipText}
        title={tooltipText}
        className="relative w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#2F5D46]/95 hover:bg-[#274E3A] text-[#FAF6F0] ring-2 ring-[#FAF6F0]/90 shadow-elevated flex items-center justify-center transition-transform duration-200 hover:scale-105 active:scale-95"
      >
        <svg
          viewBox="0 0 32 32"
          fill="currentColor"
          aria-hidden="true"
          className="w-6 h-6 relative z-10"
        >
          <path d="M19.11 17.205c-.372 0-1.088 1.39-1.518 1.39a.63.63 0 0 1-.315-.1c-.802-.402-1.504-.817-2.163-1.447-.545-.516-1.146-1.29-1.46-1.963a.426.426 0 0 1-.073-.215c0-.33.99-.945.99-1.49 0-.143-.73-2.09-.832-2.335-.143-.372-.214-.487-.6-.487-.187 0-.36-.043-.53-.043-.302 0-.53.115-.746.315-.688.645-1.032 1.318-1.06 2.264v.114c-.015.99.472 1.977 1.017 2.78 1.23 1.82 2.506 3.41 4.554 4.34.616.287 2.035.888 2.722.888.817 0 2.15-.515 2.478-1.318.13-.33.244-.73.244-1.088 0-.058 0-.144-.03-.215-.1-.172-2.434-1.39-2.678-1.39zm-2.908 7.593c-1.747 0-3.48-.53-4.942-1.49L7.793 24.41l1.132-3.337a8.955 8.955 0 0 1-1.72-5.272c0-4.955 4.04-8.995 8.997-8.995S25.2 10.845 25.2 15.8c0 4.958-4.04 8.998-8.998 8.998zm0-19.798c-5.96 0-10.8 4.842-10.8 10.8 0 1.964.53 3.898 1.546 5.574L5 27.176l5.974-1.92a10.807 10.807 0 0 0 16.03-9.455c0-5.958-4.842-10.8-10.802-10.8z" />
        </svg>
      </a>

      <span className="hidden lg:inline-block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 bg-[#FFFDF9] text-[#231710] border border-[#E6DDD0] shadow-card rounded-xl px-3.5 py-2 text-xs font-cairo font-bold whitespace-nowrap">
        {tooltipText}
      </span>
    </div>
  );
}
