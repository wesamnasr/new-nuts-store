'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useStore } from '@/context/StoreContext';
import type { Order, PosReturnRecord, PosShift } from '@/types/store';
import { getCityName, getCurrencySymbol, getResolvedFeatureFlags } from '@/lib/defaults';
import { updateUrlQueryParams } from '@/lib/url-sync';
import SupermarketReceiptModal, { type StickerPreviewData } from '@/components/SupermarketReceiptModal';
import type { PosPageId, PosPinChallenge, PosPrintMode } from '@/features/pos/pos.types';
import { usePosSessionAndSync } from '@/features/pos/usePosSessionAndSync';
import { usePosLayoutAndAudio } from '@/features/pos/usePosLayoutAndAudio';
import { usePosOperations } from '@/features/pos/usePosOperations';
import { usePosCheckout } from '@/features/pos/usePosCheckout';
import { usePosBarcodeAndShortcuts } from '@/features/pos/usePosBarcodeAndShortcuts';
import { PosAuthCheckingScreen, PosLoginScreen } from '@/features/pos/PosAuthScreens';
import PosTopBar from '@/features/pos/PosTopBar';
import { PosOfflineBanner, PosShiftGateCard } from '@/features/pos/PosShiftGateCard';
import PosWorkspaceBody from '@/features/pos/PosWorkspaceBody';
import PosQuickAddProductModal from '@/features/pos/PosQuickAddProductModal';
import PosSecurityModals from '@/features/pos/PosSecurityModals';

export type { PosPageId };

export default function HafsaPosCashierPage() {
  const pathname = usePathname();
  const isEmbeddedInAdmin = pathname?.startsWith('/admin') ?? false;
  const syncPosUrl = useCallback(
    (updates: Record<string, string | null>) => {
      updateUrlQueryParams(
        isEmbeddedInAdmin ? { tab: 'cashier_portal', subtab: null, ...updates } : updates
      );
    },
    [isEmbeddedInAdmin]
  );

  const { storeData, refreshStore, showToast } = useStore();
  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const currency = getCurrencySymbol(settings);
  const cityName = getCityName(settings);
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';

  // Modals, print & security state
  const [offlineBannerDismissed, setOfflineBannerDismissed] = useState(false);
  const [posLoading, setPosLoading] = useState(false);
  const [showQuickAddProduct, setShowQuickAddProduct] = useState(false);
  const [posScreenLocked, setPosScreenLocked] = useState(false);
  const [printedOrder, setPrintedOrder] = useState<Order | null>(null);
  const [printedOrderIsReprint, setPrintedOrderIsReprint] = useState(false);
  const [printedShift, setPrintedShift] = useState<PosShift | null>(null);
  const [printedReturn, setPrintedReturn] = useState<PosReturnRecord | null>(null);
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

  const session = usePosSessionAndSync({ isEmbeddedInAdmin, storeData, refreshStore, showToast });
  const layout = usePosLayoutAndAudio({
    isEmbeddedInAdmin,
    posAuthenticated: session.posAuthenticated,
    onRequestDesktopDrawerOpen: useCallback(() => {
      setManualDrawerReason('');
      setShowManualDrawerReasonModal(true);
    }, []),
  });

  const canSeeProfits = session.posRole === 'super_admin' || session.posRole === 'accountant';
  const rawProductsSource =
    storeData?.products && storeData.products.length > 0 ? storeData.products : session.offlineCatalogProducts;
  const products = useMemo(() => rawProductsSource.filter((p) => p.showInPos !== false), [rawProductsSource]);
  const categories =
    storeData?.categories && storeData.categories.length > 0 ? storeData.categories : session.offlineCatalogCategories;
  const promotions = storeData?.promotions || [];

  const openPrintPreview = useCallback(
    (
      mode: PosPrintMode,
      payload: { order?: Order | null; reprint?: boolean; sticker?: StickerPreviewData | null; shift?: PosShift | null; ret?: PosReturnRecord | null }
    ) => {
      setPrintedOrder(payload.order ?? null);
      setPrintedOrderIsReprint(Boolean(payload.reprint));
      setStickerPreviewItem(payload.sticker ?? null);
      setPrintedShift(payload.shift ?? null);
      setPrintedReturn(payload.ret ?? null);
      setPrintMode(mode);
    },
    []
  );

  const ops = usePosOperations({
    posAuthenticated: session.posAuthenticated,
    isOnline: session.isOnline,
    posToken: session.posToken,
    selectedRegisterId: session.selectedRegisterId,
    posRegisters: session.posRegisters,
    activeShift: session.activeShift,
    currency,
    canSeeProfits,
    maxCashierExpenseWithoutPin: session.maxCashierExpenseWithoutPin,
    getPosAuthHeaders: session.getPosAuthHeaders,
    fetchPosData: session.fetchPosData,
    refreshStore,
    showToast,
    playCashierBeep: layout.playCashierBeep,
    setPosLoading,
    setOfflineQueueCount: session.setOfflineQueueCount,
    setPosPinChallenge,
    setPosPinError,
    onShiftClosedZReport: (closedShift) => openPrintPreview('zreport', { shift: closedShift }),
  });

  const checkout = usePosCheckout({
    posAuthenticated: session.posAuthenticated,
    storeData,
    settings,
    storeName,
    currency,
    cityName,
    posCoupons: session.posCoupons,
    posVipMembers: session.posVipMembers,
    selectedRegisterId: session.selectedRegisterId,
    posRegisters: session.posRegisters,
    activeShift: session.activeShift,
    posStaffDisplayName: session.posStaffDisplayName,
    getPosAuthHeaders: session.getPosAuthHeaders,
    fetchPosData: session.fetchPosData,
    refreshStore,
    showToast,
    playCashierBeep: layout.playCashierBeep,
    logPosException: ops.logPosException,
    setPosLoading,
    setOfflineQueueCount: session.setOfflineQueueCount,
    setPosPinChallenge,
    setPosPinError,
    onOrderCompletedForPrint: (order) => openPrintPreview('receipt', { order, reprint: false }),
  });

  const closeAllPrintModals = useCallback(() => {
    setPrintedOrder(null);
    setPrintedOrderIsReprint(false);
    setPrintedReturn(null);
    setStickerPreviewItem(null);
    setPrintedShift(null);
    if (printMode === 'zreport' || printMode === 'return') setPrintMode('receipt');
  }, [printMode]);

  const { lastScanNotice, handleManualOrInputScan } = usePosBarcodeAndShortcuts({
    posAuthenticated: session.posAuthenticated,
    posScreenLocked,
    onLockScreen: () => setPosScreenLocked(true),
    hasOpenPrintModal: Boolean(printedOrder || printedReturn || stickerPreviewItem || printedShift),
    printMode,
    onClosePrintModals: closeAllPrintModals,
    featureFlags,
    posItemsCount: checkout.posItems.length,
    posLoading,
    recentPosOrders: session.recentPosOrders,
    onlineQueueOrders: session.onlineQueueOrders,
    products,
    currency,
    setActivePage: layout.setActivePage,
    setInitialReturnOrder,
    setPaymentMethod: checkout.setPaymentMethod,
    addPosItem: checkout.addPosItem,
    onHoldCurrentInvoice: checkout.handleHoldCurrentInvoice,
    onCompleteInvoice: checkout.handleCompletePosInvoice,
    playCashierBeep: layout.playCashierBeep,
    showToast,
  });

  const pendingOnlineCount = useMemo(
    () =>
      session.onlineQueueOrders.filter(
        (o) => o.status === 'pending' || o.status === 'confirmed' || o.status === 'roasting_packing'
      ).length,
    [session.onlineQueueOrders]
  );

  if (session.posAuthChecking) return <PosAuthCheckingScreen />;
  if (!session.posAuthenticated) {
    return (
      <PosLoginScreen
        storeName={storeName}
        username={session.posLoginUsername}
        password={session.posLoginPassword}
        error={session.posLoginError}
        onUsernameChange={session.setPosLoginUsername}
        onPasswordChange={session.setPosLoginPassword}
        onSubmit={session.handlePosLogin}
      />
    );
  }

  const isSellingPage =
    layout.activePage === 'direct_sales' ||
    layout.activePage === 'boxes' ||
    layout.activePage === 'coffee_blend';
  const effectivePosWorkMode: 'daily' | 'shift' =
    settings?.posWorkMode === 'shift' || settings?.posWorkMode === 'daily'
      ? settings.posWorkMode
      : session.posWorkMode;
  const effectiveAllowOutOfStockSale =
    typeof settings?.allowOutOfStockSale === 'boolean'
      ? settings.allowOutOfStockSale
      : session.allowOutOfStockSale;
  const showOfflineBanner = (!session.isOnline || session.offlineQueueCount > 0) && !offlineBannerDismissed;
  const isShiftGateLocked = effectivePosWorkMode === 'shift' && !session.activeShift;

  const invoiceSidebarProps = {
    posItems: checkout.posItems,
    setPosItems: checkout.setPosItems,
    posOrderType: checkout.posOrderType,
    setPosOrderType: checkout.setPosOrderType,
    chairNumber: checkout.chairNumber,
    setChairNumber: checkout.setChairNumber,
    customerPhone: checkout.customerPhone,
    setCustomerPhone: checkout.setCustomerPhone,
    customerName: checkout.customerName,
    setCustomerName: checkout.setCustomerName,
    deliveryAddress: checkout.deliveryAddress,
    setDeliveryAddress: checkout.setDeliveryAddress,
    invoiceNotes: checkout.invoiceNotes,
    setInvoiceNotes: checkout.setInvoiceNotes,
    cashierDiscount: checkout.cashierDiscount,
    setCashierDiscount: checkout.setCashierDiscount,
    couponCode: checkout.couponCode,
    setCouponCode: checkout.setCouponCode,
    couponDiscount: checkout.couponValidation.discountAmount,
    couponError: checkout.couponValidation.error,
    coupons: checkout.activeCouponsList,
    useVipWallet: checkout.useVipWallet,
    setUseVipWallet: checkout.setUseVipWallet,
    paymentMethod: checkout.paymentMethod,
    setPaymentMethod: checkout.setPaymentMethod,
    paymentSplits: checkout.paymentSplits,
    setPaymentSplits: checkout.setPaymentSplits,
    paymentReference: checkout.paymentReference,
    setPaymentReference: checkout.setPaymentReference,
    cashTenderedInput: checkout.cashTenderedInput,
    setCashTenderedInput: checkout.setCashTenderedInput,
    matchedVipMember: checkout.matchedVipMember,
    creditConfig: session.creditConfig,
    taxConfig: session.taxConfig,
    posTaxAmount: checkout.posTaxBreakdown.taxAmount,
    onCollectCustomerDebt: ops.handleCollectCustomerDebt,
    posSubtotal: checkout.posSubtotal,
    posShipping: checkout.posShipping,
    vipWalletRedeemable: checkout.vipWalletRedeemable,
    posNetTotal: checkout.posNetTotal,
    posRawCostTotal: checkout.posRawCostTotal,
    posNetProfit: checkout.posNetProfit,
    posProfitMargin: checkout.posProfitMargin,
    posVipCashbackEarned: checkout.posVipCashbackEarned,
    changeDue: checkout.changeDue,
    canSeeProfits,
    posLoading,
    onCompleteInvoice: checkout.handleCompletePosInvoice,
    onPrintItemSticker: (sticker: StickerPreviewData) => openPrintPreview('sticker', { sticker }),
    heldInvoices: checkout.heldInvoices,
    onHoldCurrentInvoice: checkout.handleHoldCurrentInvoice,
    onRestoreHeldInvoice: checkout.handleRestoreHeldInvoice,
    onDeleteHeldInvoice: checkout.handleDeleteHeldInvoice,
    cartWidth: checkout.cartWidth,
    onChangeCartWidth: checkout.handleChangeCartWidth,
    embeddedInAdmin: isEmbeddedInAdmin && !layout.isAdminFocusMode,
    hasOfflineBanner: showOfflineBanner,
    showWhatsappChannel: featureFlags.showWhatsappPosChannel !== false,
    showGlassBarChannel: featureFlags.showGlassBarPosChannel !== false,
    showVipClub: featureFlags.enableVipWallet !== false,
    onScanCode: handleManualOrInputScan,
    lastScanNotice,
    currencySymbol: currency,
    vipMinOrder: settings?.vipMinOrderForCashback || 150,
    requireElectronicPaymentRef: session.requireElectronicPaymentRef,
    onRequestManualDiscount: () => {
      setDraftManualDiscount(checkout.cashierDiscount > 0 ? String(checkout.cashierDiscount) : '');
      setDraftManualDiscountReason(checkout.manualDiscountReason || '');
      setShowManualDiscountModal(true);
    },
    onItemRemovedFromCart: (removed: { productName: string; quantity: number; unitPrice: number }) =>
      ops.logPosException(
        'cart_item_removed',
        `حذف صنف «${removed.productName}» (${removed.quantity}× ${removed.unitPrice} ${currency}) من السلة`,
        removed.unitPrice * removed.quantity
      ),
  };

  return (
    <div className={isEmbeddedInAdmin ? 'bg-[#F1F5F9] text-slate-900 pb-4' : 'min-h-screen bg-[#F1F5F9] text-slate-900 pb-6'}>
      <div className="flex flex-col print:hidden">
        <PosTopBar
          isEmbeddedInAdmin={isEmbeddedInAdmin}
          isAdminFocusMode={layout.isAdminFocusMode}
          onToggleAdminFocusMode={() => layout.setIsAdminFocusMode((prev) => !prev)}
          storeName={storeName}
          currency={currency}
          activePage={layout.activePage}
          setActivePage={layout.setActivePage}
          boxTab={layout.boxTab}
          setBoxTab={layout.setBoxTab}
          coffeeTab={layout.coffeeTab}
          setCoffeeTab={layout.setCoffeeTab}
          syncPosUrl={syncPosUrl}
          featureFlags={featureFlags}
          pendingOnlineCount={pendingOnlineCount}
          isOnline={session.isOnline}
          offlineQueueCount={session.offlineQueueCount}
          offlineBannerDismissed={offlineBannerDismissed}
          onShowOfflineBanner={() => setOfflineBannerDismissed(false)}
          catalogWidthPct={layout.catalogWidthPct}
          onUpdateCatalogSplitPct={layout.updateCatalogSplitPct}
          posRole={session.posRole}
          canSeeProfits={canSeeProfits}
          onOpenQuickAddProduct={() => setShowQuickAddProduct(true)}
          isPosAudioMuted={layout.isPosAudioMuted}
          setIsPosAudioMuted={layout.setIsPosAudioMuted}
          isPosAutoPrint={layout.isPosAutoPrint}
          setIsPosAutoPrint={layout.setIsPosAutoPrint}
          activeShift={session.activeShift}
          blindCloseActive={session.blindCloseActive}
          isSellingPage={isSellingPage}
          posItemsCount={checkout.posItems.length}
          posNetTotal={checkout.posNetTotal}
          onLogout={session.handlePosLogout}
        />

        <main className="flex-1 min-w-0 w-full px-3 sm:px-4 pt-2 space-y-2">
          {showOfflineBanner && (
            <PosOfflineBanner
              isOnline={session.isOnline}
              offlineQueueCount={session.offlineQueueCount}
              isSyncingOffline={session.isSyncingOffline}
              onSyncNow={session.handleSyncOfflineQueue}
              onDismiss={() => setOfflineBannerDismissed(true)}
            />
          )}

          {isShiftGateLocked ? (
            <PosShiftGateCard
              currency={currency}
              posStaffDisplayName={session.posStaffDisplayName}
              suggestedOpeningFloat={session.suggestedOpeningFloat}
              posLoading={posLoading}
              onOpenNewShift={ops.handleOpenNewShift}
            />
          ) : (
            <PosWorkspaceBody
              activePage={layout.activePage}
              isSellingPage={isSellingPage}
              isEmbeddedInAdmin={isEmbeddedInAdmin}
              isAdminFocusMode={layout.isAdminFocusMode}
              splitContainerRef={layout.splitContainerRef}
              isDraggingSplit={layout.isDraggingSplit}
              setIsDraggingSplit={layout.setIsDraggingSplit}
              catalogWidthPct={layout.catalogWidthPct}
              updateCatalogSplitPct={layout.updateCatalogSplitPct}
              products={products}
              categories={categories}
              promotions={promotions}
              canSeeProfits={canSeeProfits}
              canAddProduct={session.posRole === 'super_admin' || session.posRole === 'admin'}
              selectedCategoryId={layout.selectedCategoryId}
              setSelectedCategoryId={layout.setSelectedCategoryId}
              featureFlags={featureFlags}
              currency={currency}
              prepMethods={session.posPrepMethods}
              productAddons={session.posProductAddons}
              allowOutOfStockSale={effectiveAllowOutOfStockSale}
              boxTab={layout.boxTab}
              setBoxTab={layout.setBoxTab}
              coffeeTab={layout.coffeeTab}
              setCoffeeTab={layout.setCoffeeTab}
              invoiceSidebarProps={invoiceSidebarProps}
              recentPosOrders={session.recentPosOrders}
              onlineQueueOrders={session.onlineQueueOrders}
              posShifts={session.posShifts}
              activeShift={session.activeShift}
              openShifts={session.openShifts}
              posRegisters={session.posRegisters}
              selectedRegisterId={session.selectedRegisterId}
              onSelectRegisterId={session.handleSelectRegisterId}
              posExpenses={session.posExpenses}
              posReturns={session.posReturns}
              blindCloseActive={session.blindCloseActive}
              suggestedOpeningFloat={session.suggestedOpeningFloat}
              maxCashierExpenseWithoutPin={session.maxCashierExpenseWithoutPin}
              expenseCategories={session.posExpenseCategories}
              posLoading={posLoading}
              defaultCashierName={session.posStaffDisplayName || undefined}
              requireEmployeeCredentials={effectivePosWorkMode === 'shift'}
              availableRiders={session.availableRiders}
              initialReturnOrder={initialReturnOrder}
              setInitialReturnOrder={setInitialReturnOrder}
              invoiceSourceFilter={layout.invoiceSourceFilter}
              setInvoiceSourceFilter={layout.setInvoiceSourceFilter}
              onlineDeliveryFilter={layout.onlineDeliveryFilter}
              setOnlineDeliveryFilter={layout.setOnlineDeliveryFilter}
              addPosItem={checkout.addPosItem}
              onOpenQuickAddProduct={() => setShowQuickAddProduct(true)}
              openPrintPreview={openPrintPreview}
              onRefreshPosData={() => session.fetchPosData()}
              playCashierBeep={layout.playCashierBeep}
              showToast={showToast}
              onCreateReturn={ops.handleCreatePosReturn}
              onCorrectPaymentMethod={ops.handleCorrectPaymentMethod}
              onOpenNewShift={ops.handleOpenNewShift}
              onCloseShift={ops.handleCloseShift}
              onAddExpense={async (title, amount, category) => { await ops.handleAddExpense(title, amount, category); }}
              onCashMovement={ops.handleCashMovement}
              onUpdateOrderStatus={ops.handleUpdateOnlineOrderStatus}
              onAssignRider={ops.handleAssignOnlineOrderRider}
              onSettleRiderCod={ops.handleSettleRiderCod}
            />
          )}
        </main>
      </div>

      <PosQuickAddProductModal
        isOpen={showQuickAddProduct}
        categories={categories}
        rawProductsSource={rawProductsSource}
        currency={currency}
        posToken={session.posToken}
        onClose={() => setShowQuickAddProduct(false)}
        refreshStore={refreshStore}
        showToast={showToast}
      />

      <PosSecurityModals
        currency={currency}
        canSeeProfits={canSeeProfits}
        posSubtotal={checkout.posSubtotal}
        posItemsCount={checkout.posItems.length}
        posRole={session.posRole}
        posStaffUsername={session.posStaffUsername}
        posLoginUsername={session.posLoginUsername}
        getPosAuthHeaders={session.getPosAuthHeaders}
        showToast={showToast}
        showManualDiscountModal={showManualDiscountModal}
        draftManualDiscount={draftManualDiscount}
        draftManualDiscountReason={draftManualDiscountReason}
        onDraftManualDiscountChange={setDraftManualDiscount}
        onDraftManualDiscountReasonChange={setDraftManualDiscountReason}
        onCloseManualDiscountModal={() => setShowManualDiscountModal(false)}
        onApplyManualDiscount={(amount, reason, pin) => {
          checkout.setCashierDiscount(amount);
          checkout.setManualDiscountReason(reason);
          checkout.setApprovedDiscountPin(pin);
        }}
        showManualDrawerReasonModal={showManualDrawerReasonModal}
        manualDrawerReason={manualDrawerReason}
        onManualDrawerReasonChange={setManualDrawerReason}
        onCloseManualDrawerReasonModal={() => setShowManualDrawerReasonModal(false)}
        executeManualDrawerOpen={ops.executeManualDrawerOpen}
        posScreenLocked={posScreenLocked}
        onUnlockScreen={() => setPosScreenLocked(false)}
        posPinChallenge={posPinChallenge}
        posPinError={posPinError}
        posPinLoading={posPinLoading}
        setPosPinChallenge={setPosPinChallenge}
        setPosPinError={setPosPinError}
        setPosPinLoading={setPosPinLoading}
      />

      {(printedOrder || printedReturn || stickerPreviewItem || (printMode === 'zreport' && (printedShift || session.activeShift))) && (
        <SupermarketReceiptModal
          order={printedOrder}
          returnRecord={printedReturn}
          sticker={stickerPreviewItem}
          shift={printMode === 'zreport' ? printedShift || session.activeShift : null}
          mode={printMode}
          settings={settings}
          autoPrintOnMount={layout.isPosAutoPrint || Boolean(settings?.enableDirectEscPosPrint)}
          showProfit={canSeeProfits}
          isReprint={printedOrderIsReprint}
          canManualDrawerOpen={canSeeProfits}
          onRequestManualDrawerOpen={() => {
            setManualDrawerReason('');
            setShowManualDrawerReasonModal(true);
          }}
          onReprintPrinted={ops.handleReprintPrinted}
          onClose={() => {
            closeAllPrintModals();
            setTimeout(() => {
              const input = document.getElementById('pos-barcode-input') as HTMLInputElement | null;
              if (input) input.focus();
            }, 60);
          }}
        />
      )}
    </div>
  );
}
