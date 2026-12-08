'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CartItem, Order, PaymentMethod, Product, StoreFeatureFlags } from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import {
  isUnitProduct,
  mapPhysicalScannerKeyToAscii,
  normalizeBarcodeScanInput,
  parseScaleBarcode,
} from '@/lib/pricing';
import type { PosPageId, PosPrintMode, PosScanNotice } from './pos.types';

interface UsePosBarcodeAndShortcutsParams {
  posAuthenticated: boolean;
  posScreenLocked: boolean;
  onLockScreen: () => void;
  hasOpenPrintModal: boolean;
  printMode: PosPrintMode;
  onClosePrintModals: () => void;
  featureFlags: StoreFeatureFlags;
  posItemsCount: number;
  posLoading: boolean;
  recentPosOrders: Order[];
  onlineQueueOrders: Order[];
  products: Product[];
  currency: string;
  setActivePage: (p: PosPageId) => void;
  setInitialReturnOrder: (o: Order | null) => void;
  setPaymentMethod: (m: PaymentMethod) => void;
  addPosItem: (item: CartItem) => void;
  onHoldCurrentInvoice: () => void;
  onCompleteInvoice: (overrideMethod?: PaymentMethod) => Promise<{ ok: boolean; error?: string }>;
  playCashierBeep: (freq?: number, duration?: number) => void;
  showToast: (title: string, sub?: string) => void;
}

export function usePosBarcodeAndShortcuts({
  posAuthenticated,
  posScreenLocked,
  onLockScreen,
  hasOpenPrintModal,
  printMode,
  onClosePrintModals,
  featureFlags,
  posItemsCount,
  posLoading,
  recentPosOrders,
  onlineQueueOrders,
  products,
  currency,
  setActivePage,
  setInitialReturnOrder,
  setPaymentMethod,
  addPosItem,
  onHoldCurrentInvoice,
  onCompleteInvoice,
  playCashierBeep,
  showToast,
}: UsePosBarcodeAndShortcutsParams) {
  const [lastScanNotice, setLastScanNotice] = useState<PosScanNotice | null>(null);
  const lastScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hidBufferRef = useRef('');
  const hidLastKeyAtRef = useRef(0);
  const hidIdleFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashScanNotice = useCallback((notice: PosScanNotice) => {
    setLastScanNotice(notice);
    if (lastScanTimerRef.current) clearTimeout(lastScanTimerRef.current);
    lastScanTimerRef.current = setTimeout(() => setLastScanNotice(null), 4500);
  }, []);

  const handleScannedBarcode = useCallback(
    (rawInput: string, source: 'hid' | 'manual'): boolean => {
      const trimmed = (rawInput || '').trim();
      if (!trimmed) return false;
      const scanned = normalizeBarcodeScanInput(trimmed);
      if (source === 'hid' && !scanned) return false;

      const cleanUpper = (scanned || trimmed).replace(/^\*|\*$/g, '').toUpperCase();
      const matchedOrder = [...recentPosOrders, ...onlineQueueOrders].find(
        (o) => o.orderNumber.toUpperCase() === cleanUpper || o.id.toUpperCase() === cleanUpper
      );
      if (matchedOrder) {
        playCashierBeep(880, 0.14);
        setInitialReturnOrder(matchedOrder);
        setActivePage('invoices_table');
        if (source === 'manual') {
          flashScanNotice({
            ok: true,
            title: `فاتورة مرتجع #${matchedOrder.orderNumber}`,
            subtitle: 'تم فتح نافذة الاسترجاع',
          });
        }
        showToast(
          `تم مسح باركود الفاتورة #${matchedOrder.orderNumber}`,
          'تم فتح نافذة الاسترجاع السريع للفاتورة'
        );
        return true;
      }

      const parsed = parseScaleBarcode(trimmed, products);
      if (!parsed) {
        playCashierBeep(320, 0.25);
        const codeLabel = source === 'hid' ? scanned || trimmed : trimmed;
        flashScanNotice({ ok: false, title: 'كود غير معروف', subtitle: codeLabel });
        showToast(
          source === 'hid' ? 'باركود غير معروف' : 'كود غير معروف',
          `لم يتم العثور على صنف مطابق لـ: ${codeLabel}`
        );
        return false;
      }

      const { product, calc, barcodeKind, matchedVariant, quantity: scannedQty } = parsed;
      const resolvedQty = Math.max(1, Math.floor(Number(scannedQty) || 1));
      const isDeterministicSku = barcodeKind === 'sku' || isUnitProduct(product);
      const weightId =
        matchedVariant?.id || (isUnitProduct(product) ? 'u-1' : `scale-${calc.weightGrams}`);
      const prefix = source === 'hid' ? 'pos-hid' : 'pos-bc';
      const cartItemId = isDeterministicSku
        ? `pos-sku-${product.id}-${weightId}`
        : `${prefix}-${product.id}-${calc.weightGrams}-${calc.unitPrice}-${Date.now()}`;

      addPosItem({
        cartItemId,
        productId: product.id,
        productName: product.name,
        productImage: getSafeImageUrl(product.image),
        weightId,
        weightLabel: calc.weightLabel,
        roastOption: product.roastOptions?.[0] || '',
        unitPrice: calc.unitPrice,
        quantity: resolvedQty,
        rawCostEgp: calc.rawCostEgp,
        customWeightGrams: calc.weightGrams,
        barcodeLabel: calc.barcodeLabel,
      });
      const scanSubtitle =
        resolvedQty > 1
          ? `${resolvedQty} × ${calc.weightLabel} • ${calc.unitPrice * resolvedQty} ${currency}`
          : `${calc.weightLabel} • ${calc.unitPrice} ${currency}`;
      flashScanNotice({
        ok: true,
        title: `تم مسح: ${product.name}`,
        subtitle: scanSubtitle,
      });
      if (source === 'hid') {
        showToast(`تمت إضافة "${product.name}" بالماسح`, scanSubtitle);
      }
      return true;
    },
    [
      recentPosOrders,
      onlineQueueOrders,
      products,
      addPosItem,
      playCashierBeep,
      showToast,
      flashScanNotice,
      currency,
      setActivePage,
      setInitialReturnOrder,
    ]
  );

  const handleManualOrInputScan = useCallback(
    (rawCode: string): boolean => handleScannedBarcode(rawCode, 'manual'),
    [handleScannedBarcode]
  );

  useEffect(() => {
    if (!posAuthenticated) return;

    const handleGlobalPosKeys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        hidBufferRef.current = '';
        if (hidIdleFlushTimerRef.current) {
          clearTimeout(hidIdleFlushTimerRef.current);
          hidIdleFlushTimerRef.current = null;
        }
        if (hasOpenPrintModal) {
          e.preventDefault();
          onClosePrintModals();
          return;
        }
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        (e.code === 'KeyL' || e.key.toLowerCase() === 'l')
      ) {
        e.preventDefault();
        onLockScreen();
        return;
      }

      if (posScreenLocked) return;

      if (e.key === 'F1') {
        e.preventDefault();
        setActivePage('direct_sales');
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        setActivePage('direct_sales');
        setTimeout(() => {
          const searchEl = document.getElementById('pos-search-input') as HTMLInputElement | null;
          if (searchEl) {
            searchEl.focus();
            searchEl.select();
          }
        }, 40);
        return;
      }
      if (e.key === 'F3') {
        if (featureFlags.enableCoffeeBlender) {
          e.preventDefault();
          setActivePage('coffee_blend');
        } else if (featureFlags.enableCustomBoxes) {
          e.preventDefault();
          setActivePage('boxes');
        }
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        setActivePage('invoices_table');
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        setActivePage('shift_expenses');
        return;
      }
      if (e.key === 'F6') {
        e.preventDefault();
        setActivePage('online_orders');
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        onHoldCurrentInvoice();
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        if (posItemsCount > 0 && !posLoading) void onCompleteInvoice();
        return;
      }

      // Global HID USB/Bluetooth Barcode Scanner Detector
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      const targetId = target?.id || '';
      if (
        targetId === 'pos-barcode-input' ||
        targetId === 'pos-search-input' ||
        targetId === 'pos-return-reason-input'
      ) {
        return;
      }
      const isEditableField =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const now = Date.now();
      const delta = now - hidLastKeyAtRef.current;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const rawScanned = hidBufferRef.current.trim();
        hidBufferRef.current = '';
        if (hidIdleFlushTimerRef.current) {
          clearTimeout(hidIdleFlushTimerRef.current);
          hidIdleFlushTimerRef.current = null;
        }
        const scanned = normalizeBarcodeScanInput(rawScanned);
        const minLen = isEditableField ? 6 : 4;
        const maxEnterDelta = isEditableField ? 220 : 500;

        if (scanned.length >= minLen && delta < maxEnterDelta) {
          e.preventDefault();
          e.stopPropagation();

          if (isEditableField && target instanceof HTMLInputElement && target.type !== 'password') {
            const curVal = target.value || '';
            if (curVal.length >= rawScanned.length) {
              const cleanedVal = curVal.slice(0, Math.max(0, curVal.length - rawScanned.length));
              const nativeSetter = Object.getOwnPropertyDescriptor(
                window.HTMLInputElement.prototype,
                'value'
              )?.set;
              if (nativeSetter) {
                nativeSetter.call(target, cleanedVal);
                target.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }
            target.blur();
          }

          handleScannedBarcode(rawScanned, 'hid');
        }
        return;
      }

      const mappedChar = mapPhysicalScannerKeyToAscii(e);
      if (mappedChar) {
        const resetThreshold = isEditableField ? 120 : 350;
        hidBufferRef.current = delta > resetThreshold ? mappedChar : hidBufferRef.current + mappedChar;
        hidLastKeyAtRef.current = now;

        if (hidIdleFlushTimerRef.current) {
          clearTimeout(hidIdleFlushTimerRef.current);
          hidIdleFlushTimerRef.current = null;
        }
        if (!isEditableField) {
          const snapshot = hidBufferRef.current;
          if (/^\d{12,18}$/.test(normalizeBarcodeScanInput(snapshot))) {
            hidIdleFlushTimerRef.current = setTimeout(() => {
              if (hidBufferRef.current === snapshot) {
                hidBufferRef.current = '';
                handleScannedBarcode(snapshot, 'hid');
              }
            }, 220);
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalPosKeys);
    return () => {
      window.removeEventListener('keydown', handleGlobalPosKeys);
      if (hidIdleFlushTimerRef.current) {
        clearTimeout(hidIdleFlushTimerRef.current);
        hidIdleFlushTimerRef.current = null;
      }
    };
  }, [
    posAuthenticated,
    posScreenLocked,
    hasOpenPrintModal,
    printMode,
    featureFlags.enableCoffeeBlender,
    featureFlags.enableCustomBoxes,
    posItemsCount,
    posLoading,
    handleScannedBarcode,
    onClosePrintModals,
    onLockScreen,
    setActivePage,
    setPaymentMethod,
    onHoldCurrentInvoice,
    onCompleteInvoice,
  ]);

  return { lastScanNotice, handleManualOrInputScan };
}
