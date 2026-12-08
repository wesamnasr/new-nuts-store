'use client';

import { useCallback, useState } from 'react';
import type { Order, PosExpense, PosReturnRecord, PosShift } from '@/types/store';
import type { StickerPreviewData } from '@/components/SupermarketReceiptModal';
import type { PosPinChallenge, PosPrintMode } from '@/features/pos/pos.types';

export function usePosModalsAndPrint() {
  const [offlineBannerDismissed, setOfflineBannerDismissed] = useState(false);
  const [posLoading, setPosLoading] = useState(false);
  const [showQuickAddProduct, setShowQuickAddProduct] = useState(false);
  const [showCloseShiftModal, setShowCloseShiftModal] = useState(false);
  const [posScreenLocked, setPosScreenLocked] = useState(false);
  const [printedOrder, setPrintedOrder] = useState<Order | null>(null);
  const [printedOrderIsReprint, setPrintedOrderIsReprint] = useState(false);
  const [printedShift, setPrintedShift] = useState<PosShift | null>(null);
  const [printedReturn, setPrintedReturn] = useState<PosReturnRecord | null>(null);
  const [printedExpense, setPrintedExpense] = useState<PosExpense | null>(null);
  const [initialReturnOrder, setInitialReturnOrder] = useState<Order | null>(null);
  const [stickerPreviewItem, setStickerPreviewItem] = useState<StickerPreviewData | null>(null);
  const [printMode, setPrintMode] = useState<PosPrintMode>('receipt');
  const [showManualDiscountModal, setShowManualDiscountModal] = useState(false);
  const [draftManualDiscount, setDraftManualDiscount] = useState('');
  const [draftManualDiscountReason, setDraftManualDiscountReason] = useState('');
  const [showManualDrawerReasonModal, setShowManualDrawerReasonModal] = useState(false);
  const [manualDrawerReason, setManualDrawerReason] = useState('');
  const [posPinChallenge, setPosPinChallenge] = useState<PosPinChallenge | null>(null);
  const [posPinError, setPosPinError] = useState<string | null>(null);
  const [posPinLoading, setPosPinLoading] = useState(false);

  const openPrintPreview = useCallback(
    (
      mode: PosPrintMode,
      payload: {
        order?: Order | null;
        reprint?: boolean;
        sticker?: StickerPreviewData | null;
        shift?: PosShift | null;
        ret?: PosReturnRecord | null;
        expense?: PosExpense | null;
      }
    ) => {
      setPrintedOrder(payload.order ?? null);
      setPrintedOrderIsReprint(Boolean(payload.reprint));
      setStickerPreviewItem(payload.sticker ?? null);
      setPrintedShift(payload.shift ?? null);
      setPrintedReturn(payload.ret ?? null);
      setPrintedExpense(payload.expense ?? null);
      setPrintMode(mode);
    },
    []
  );

  const closeAllPrintModals = useCallback(() => {
    setPrintedOrder(null);
    setPrintedOrderIsReprint(false);
    setPrintedReturn(null);
    setPrintedExpense(null);
    setStickerPreviewItem(null);
    setPrintedShift(null);
    if (printMode === 'zreport' || printMode === 'return' || printMode === 'expense') {
      setPrintMode('receipt');
    }
  }, [printMode]);

  const requestManualDrawerModal = useCallback(() => {
    setManualDrawerReason('');
    setShowManualDrawerReasonModal(true);
  }, []);

  return {
    offlineBannerDismissed,
    setOfflineBannerDismissed,
    posLoading,
    setPosLoading,
    showQuickAddProduct,
    setShowQuickAddProduct,
    showCloseShiftModal,
    setShowCloseShiftModal,
    posScreenLocked,
    setPosScreenLocked,
    printedOrder,
    printedOrderIsReprint,
    printedShift,
    printedReturn,
    printedExpense,
    initialReturnOrder,
    setInitialReturnOrder,
    stickerPreviewItem,
    printMode,
    showManualDiscountModal,
    setShowManualDiscountModal,
    draftManualDiscount,
    setDraftManualDiscount,
    draftManualDiscountReason,
    setDraftManualDiscountReason,
    showManualDrawerReasonModal,
    setShowManualDrawerReasonModal,
    manualDrawerReason,
    setManualDrawerReason,
    posPinChallenge,
    setPosPinChallenge,
    posPinError,
    setPosPinError,
    posPinLoading,
    setPosPinLoading,
    openPrintPreview,
    closeAllPrintModals,
    requestManualDrawerModal,
  };
}
