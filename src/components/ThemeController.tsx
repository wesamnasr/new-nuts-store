'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const OPERATIONAL_ROUTE_PREFIXES = [
  '/admin',
  '/pos',
  '/cashier',
  '/supplier',
  '/accountant',
  '/rider',
];

function isOperationalPath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === '/pos/customer-display' || pathname.startsWith('/pos/customer-display/')) {
    return false;
  }
  return OPERATIONAL_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Operational Density & Executive High-Contrast Controller (Single Source of Truth)
 * Theme attributes (data-theme, data-mode, data-radius, data-card-style, data-navbar-style)
 * are managed exclusively by StoreContext for the public customer storefront.
 * This controller enforces the compact high-contrast Slate ERP/POS system strictly on staff routes.
 */
export default function ThemeController() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (isOperationalPath(pathname)) {
      root.setAttribute('data-ops-density', 'compact');
    } else {
      root.removeAttribute('data-ops-density');
    }
  }, [pathname]);

  return null;
}
