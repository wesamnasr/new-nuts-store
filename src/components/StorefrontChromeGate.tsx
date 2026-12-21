'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import Navbar from '@/components/Navbar';
import CartDrawer from '@/components/CartDrawer';
import FloatingWhatsApp from '@/components/FloatingWhatsApp';
import StickyCartBar from '@/components/StickyCartBar';
import MobileBottomNav from '@/components/MobileBottomNav';
import Footer from '@/components/Footer';

const STAFF_ROUTE_PREFIXES = [
  '/pos',
  '/admin',
  '/cashier',
  '/supplier',
  '/accountant',
  '/rider',
];

function isOperationalStaffPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return STAFF_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Unmounts all public Storefront chrome (`Navbar`, `CartDrawer`, `StickyCartBar`,
 * `MobileBottomNav`, `FloatingWhatsApp`, `Footer`) on POS & Admin operational screens
 * so old Cashier PCs spend zero CPU/RAM hydrating or re-rendering e-commerce widgets.
 */
export function StorefrontHeaderGate() {
  const pathname = usePathname();
  if (isOperationalStaffPath(pathname)) return null;
  return <Navbar />;
}

export function StorefrontFooterAndDrawersGate() {
  const pathname = usePathname();
  if (isOperationalStaffPath(pathname)) return null;
  return (
    <>
      <CartDrawer />
      <StickyCartBar />
      <MobileBottomNav />
      <FloatingWhatsApp />
      <Footer />
    </>
  );
}
