'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Guarantees every storefront route transition lands cleanly at the very top of the page (scrollY = 0)
 * and releases any lingering body scroll locks left by drawers/modals (fixing mobile Safari/Chrome
 * landing at the bottom of /checkout when transitioning from CartDrawer or scrolled pages).
 */
export default function RouteScrollManager() {
  const pathname = usePathname();
  const prevPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (prevPathRef.current === pathname) return;
    prevPathRef.current = pathname;

    // Release any residual drawer/modal body scroll lock immediately on route change
    if (document.body.style.overflow === 'hidden') {
      document.body.style.overflow = '';
    }

    // Preserve deliberate in-page hash jumps (e.g., /#special-offers, /#best-sellers)
    if (window.location.hash && window.location.hash.length > 1) {
      return;
    }

    const forceTop = () => {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      } catch {
        window.scrollTo(0, 0);
      }
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };

    forceTop();
    const rafId = window.requestAnimationFrame(forceTop);
    const timerId = window.setTimeout(forceTop, 60);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [pathname]);

  return null;
}
