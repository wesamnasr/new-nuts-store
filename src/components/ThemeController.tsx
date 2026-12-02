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

function getOperationalSurface(pathname: string | null): 'admin' | 'pos' | 'rider' | null {
  if (!pathname) return null;
  if (pathname === '/pos/customer-display' || pathname.startsWith('/pos/customer-display/')) {
    return null;
  }
  if (pathname === '/rider' || pathname.startsWith('/rider/')) return 'rider';
  if (
    pathname === '/pos' ||
    pathname.startsWith('/pos/') ||
    pathname === '/cashier' ||
    pathname.startsWith('/cashier/')
  ) {
    return 'pos';
  }
  if (
    OPERATIONAL_ROUTE_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  ) {
    return 'admin';
  }
  return null;
}

/**
 * Operational Density & Executive High-Contrast Controller (Single Source of Truth)
 * Theme attributes (data-theme, data-mode, data-radius, data-card-style, data-navbar-style)
 * are managed exclusively by StoreContext for the public customer storefront.
 * This controller enforces the Executive High-Contrast Slate ERP/POS system strictly on staff routes,
 * while giving /rider full mobile field ergonomics and /pos comfortable touchscreen targets.
 */
export default function ThemeController() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const surface = getOperationalSurface(pathname);
    if (surface) {
      root.setAttribute('data-ops-density', 'compact');
      root.setAttribute('data-ops-surface', surface);
      try {
        const savedTableDensity = window.localStorage.getItem('hafsa_table_density');
        if (savedTableDensity === 'comfortable' || savedTableDensity === 'compact') {
          root.setAttribute('data-table-density', savedTableDensity);
        }
      } catch {
        // ignore storage errors
      }
    } else {
      root.removeAttribute('data-ops-density');
      root.removeAttribute('data-ops-surface');
      root.removeAttribute('data-table-density');
    }
  }, [pathname]);

  return null;
}
