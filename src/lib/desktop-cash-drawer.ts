/**
 * Shared Fire-and-Forget Desktop Cash Drawer Auto-Open Trigger (`src/lib/desktop-cash-drawer.ts`)
 *
 * Used whenever an invoice, shift/accounting expense, or purchase/supply invoice is issued
 * so the RJ11 cash drawer opens automatically without blocking the UI.
 */

import { openCashDrawerDirect } from '@/lib/escpos-printer';

interface MizanDesktopDrawerBridge {
  isDesktop?: boolean;
  openCashDrawer?: (
    printerName?: string,
    profileId?: string
  ) => Promise<{ ok?: boolean; error?: string | null }>;
}

/**
 * Triggers the connected cash drawer automatically (Desktop IPC first, WebUSB fallback).
 * Never throws and never blocks the caller's save flow.
 */
export function triggerDesktopCashDrawerAutoOpen(autoOpenEnabled = true): void {
  if (!autoOpenEnabled || typeof window === 'undefined') return;
  try {
    const desk = (window as unknown as { mizanDesktop?: MizanDesktopDrawerBridge }).mizanDesktop;
    if (desk?.isDesktop && typeof desk.openCashDrawer === 'function') {
      void desk.openCashDrawer().catch(() => {});
      return;
    }
    void openCashDrawerDirect().catch(() => {});
  } catch {
    // Non-blocking hardware trigger
  }
}
