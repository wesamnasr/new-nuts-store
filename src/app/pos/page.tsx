'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useStore } from '@/context/StoreContext';
import { getCityName, getCurrencySymbol, getResolvedFeatureFlags } from '@/lib/defaults';
import { updateUrlQueryParams } from '@/lib/url-sync';
import SupermarketReceiptModal, { type StickerPreviewData } from '@/components/SupermarketReceiptModal';
import type { PosPageId } from '@/features/pos/pos.types';
import { usePosModalsAndPrint } from '@/features/pos/usePosModalsAndPrint';
import { usePosSessionAndSync } from '@/features/pos/usePosSessionAndSync';
import { usePosLayoutAndAudio } from '@/features/pos/usePosLayoutAndAudio';
import { usePosOperations } from '@/features/pos/usePosOperations';
import { usePosCheckout } from '@/features/pos/usePosCheckout';
import { usePosBarcodeAndShortcuts } from '@/features/pos/usePosBarcodeAndShortcuts';
import { PosAuthCheckingScreen, PosLoginScreen } from '@/features/pos/PosAuthScreens';
import PosTopBar from '@/features/pos/PosTopBar';
import {
  computeUnsettledRiderStats,
  PosManagerActiveShiftBanner,
  PosOfflineBanner,
  PosShiftGateCard,
} from '@/features/pos/PosShiftGateCard';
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

  const modals = usePosModalsAndPrint();
  const session = usePosSessionAndSync({ isEmbeddedInAdmin, storeData, refreshStore, showToast });
  const layout = usePosLayoutAndAudio({
    isEmbeddedInAdmin,
    posAuthenticated: session.posAuthenticated,
    onRequestDesktopDrawerOpen: modals.requestManualDrawerModal,
  });

  const canSeeProfits =
    session.posRole === 'super_admin' ||
    session.posRole === 'admin' ||
    session.posRole === 'accountant';
  const rawProductsSource =
    storeData?.products && storeData.products.length > 0 ? storeData.products : session.offlineCatalogProducts;
  const products = useMemo(() => rawProductsSource.filter((p) => p.showInPos !== false), [rawProductsSource]);
  const categories =
    storeData?.categories && storeData.categories.length > 0 ? storeData.categories : session.offlineCatalogCategories;
  const promotions = storeData?.promotions || [];

  const ops = usePosOperations({
    posAuthenticated: session.posAuthenticated,
    isOnline: session.isOnline,
    posToken: session.posToken,
    selectedRegisterId: session.selectedRegisterId,
    posRegisters: session.posRegisters,
    activeShift: session.activeShift,
    currency,
    canSeeProfits,
    posStaffDisplayName: session.posStaffDisplayName,
    posStaffUsername: session.posStaffUsername,
    offlinePinVerifier: session.offlinePinVerifier,
    recentPosOrders: session.recentPosOrders,
    onlineQueueOrders: session.onlineQueueOrders,
    onMarkOffline: session.markNetworkOffline,
    maxCashierExpenseWithoutPin: session.maxCashierExpenseWithoutPin,
    getPosAuthHeaders: session.getPosAuthHeaders,
    fetchPosData: session.fetchPosData,
    refreshStore,
    showToast,
    playCashierBeep: layout.playCashierBeep,
    setPosLoading: modals.setPosLoading,
    setOfflineQueueCount: session.setOfflineQueueCount,
    setPosPinChallenge: modals.setPosPinChallenge,
    setPosPinError: modals.setPosPinError,
    onShiftClosedZReport: (closedShift) => modals.openPrintPreview('zreport', { shift: closedShift }),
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
    posStaffUsername: session.posStaffUsername,
    requireElectronicPaymentRef: session.requireElectronicPaymentRef,
    creditConfig: session.creditConfig,
    isOnline: session.isOnline,
    onMarkOffline: session.markNetworkOffline,
    getPosAuthHeaders: session.getPosAuthHeaders,
    fetchPosData: session.fetchPosData,
    refreshStore,
    showToast,
    playCashierBeep: layout.playCashierBeep,
    logPosException: ops.logPosException,
    setPosLoading: modals.setPosLoading,
    setOfflineQueueCount: session.setOfflineQueueCount,
    setPosPinChallenge: modals.setPosPinChallenge,
    setPosPinError: modals.setPosPinError,
    onOrderCompletedForPrint: (order) => modals.openPrintPreview('receipt', { order, reprint: false }),
  });

  const { lastScanNotice, handleManualOrInputScan } = usePosBarcodeAndShortcuts({
    posAuthenticated: session.posAuthenticated,
    posScreenLocked: modals.posScreenLocked,
    onLockScreen: () => modals.setPosScreenLocked(true),
    hasOpenPrintModal: Boolean(
      modals.printedOrder || modals.printedReturn || modals.stickerPreviewItem || modals.printedShift
    ),
    printMode: modals.printMode,
    onClosePrintModals: modals.closeAllPrintModals,
    featureFlags,
    posItemsCount: checkout.posItems.length,
    posLoading: modals.posLoading,
    recentPosOrders: session.recentPosOrders,
    onlineQueueOrders: session.onlineQueueOrders,
    products,
    currency,
    setActivePage: layout.setActivePage,
    setInitialReturnOrder: modals.setInitialReturnOrder,
    setPaymentMethod: checkout.setPaymentMethod,
    addPosItem: checkout.addPosItem,
    onHoldCurrentInvoice: checkout.handleHoldCurrentInvoice,
    onCompleteInvoice: checkout.handleCompletePosInvoice,
    playCashierBeep: layout.playCashierBeep,
    showToast,
  });

  const [requestedShiftSubTab, setRequestedShiftSubTab] = useState<
    'drawer_ops' | 'close_shift' | 'handover' | 'open_shift' | 'history' | undefined
  >(undefined);
  const unsettledRiderStats = useMemo(
    () => computeUnsettledRiderStats([...session.recentPosOrders, ...session.onlineQueueOrders]),
    [session.recentPosOrders, session.onlineQueueOrders]
  );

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
        pendingOfflineCount={session.offlineQueueCount}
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
  const effectivePosWorkMode: 'shift' = 'shift';
  const effectiveAllowOutOfStockSale =
    typeof settings?.allowOutOfStockSale === 'boolean'
      ? settings.allowOutOfStockSale
      : session.allowOutOfStockSale;
  const showOfflineBanner =
    (!session.isOnline || session.offlineQueueCount > 0) && !modals.offlineBannerDismissed;
  const isManagerRole = session.posRole === 'super_admin' || session.posRole === 'admin';
  const activeShiftOwnerConflict =
    session.activeShift &&
    session.posStaffUsername &&
    session.activeShift.cashierId &&
    session.activeShift.cashierId.trim().toLowerCase() !==
      session.posStaffUsername.trim().toLowerCase()
      ? {
          shiftNumber: session.activeShift.shiftNumber,
          cashierName: session.activeShift.cashierName,
        }
      : null;
  const isShiftGateLocked =
    isSellingPage && (!session.activeShift || (!isManagerRole && Boolean(activeShiftOwnerConflict)));

  const invoiceSidebarProps = {
    posItems: checkout.posItems, setPosItems: checkout.setPosItems,
    posOrderType: checkout.posOrderType, setPosOrderType: checkout.setPosOrderType,
    chairNumber: checkout.chairNumber, setChairNumber: checkout.setChairNumber,
    customerPhone: checkout.customerPhone, setCustomerPhone: checkout.setCustomerPhone,
    customerName: checkout.customerName, setCustomerName: checkout.setCustomerName,
    deliveryAddress: checkout.deliveryAddress, setDeliveryAddress: checkout.setDeliveryAddress,
    invoiceNotes: checkout.invoiceNotes, setInvoiceNotes: checkout.setInvoiceNotes,
    cashierDiscount: checkout.cashierDiscount, setCashierDiscount: checkout.setCashierDiscount,
    couponCode: checkout.couponCode, setCouponCode: checkout.setCouponCode,
    couponDiscount: checkout.couponValidation.discountAmount, couponError: checkout.couponValidation.error,
    coupons: checkout.activeCouponsList,
    useVipWallet: checkout.useVipWallet, setUseVipWallet: checkout.setUseVipWallet,
    paymentMethod: checkout.paymentMethod, setPaymentMethod: checkout.setPaymentMethod,
    paymentSplits: checkout.paymentSplits, setPaymentSplits: checkout.setPaymentSplits,
    paymentReference: checkout.paymentReference, setPaymentReference: checkout.setPaymentReference,
    cashTenderedInput: checkout.cashTenderedInput, setCashTenderedInput: checkout.setCashTenderedInput,
    matchedVipMember: checkout.matchedVipMember, creditConfig: session.creditConfig,
    taxConfig: session.taxConfig, posTaxAmount: checkout.posTaxBreakdown.taxAmount,
    onCollectCustomerDebt: ops.handleCollectCustomerDebt,
    posSubtotal: checkout.posSubtotal, posShipping: checkout.posShipping,
    vipWalletRedeemable: checkout.vipWalletRedeemable, posNetTotal: checkout.posNetTotal,
    posRawCostTotal: checkout.posRawCostTotal, posNetProfit: checkout.posNetProfit,
    posProfitMargin: checkout.posProfitMargin, posVipCashbackEarned: checkout.posVipCashbackEarned,
    changeDue: checkout.changeDue, canSeeProfits, posLoading: modals.posLoading,
    onCompleteInvoice: checkout.handleCompletePosInvoice,
    onPrintItemSticker: (sticker: StickerPreviewData) => modals.openPrintPreview('sticker', { sticker }),
    heldInvoices: checkout.heldInvoices, onHoldCurrentInvoice: checkout.handleHoldCurrentInvoice,
    onRestoreHeldInvoice: checkout.handleRestoreHeldInvoice, onDeleteHeldInvoice: checkout.handleDeleteHeldInvoice,
    cartWidth: checkout.cartWidth, onChangeCartWidth: checkout.handleChangeCartWidth,
    embeddedInAdmin: isEmbeddedInAdmin && !layout.isAdminFocusMode,
    hasOfflineBanner: showOfflineBanner,
    showWhatsappChannel: featureFlags.showWhatsappPosChannel !== false,
    showGlassBarChannel: featureFlags.showGlassBarPosChannel !== false,
    showVipClub: featureFlags.enableVipWallet !== false,
    onScanCode: handleManualOrInputScan, lastScanNotice, currencySymbol: currency,
    vipMinOrder: settings?.vipMinOrderForCashback || 150,
    requireElectronicPaymentRef: session.requireElectronicPaymentRef,
    onRequestManualDiscount: () => {
      modals.setDraftManualDiscount(checkout.cashierDiscount > 0 ? String(checkout.cashierDiscount) : '');
      modals.setDraftManualDiscountReason(checkout.manualDiscountReason || '');
      modals.setShowManualDiscountModal(true);
    },
    onItemRemovedFromCart: (removed: { productName: string; quantity: number; unitPrice: number }) =>
      ops.logPosException(
        'cart_item_removed',
        `حذف صنف «${removed.productName}» (${removed.quantity}× ${removed.unitPrice} ${currency}) من السلة`,
        removed.unitPrice * removed.quantity
      ),
  };

  return (
    <div className={isEmbeddedInAdmin ? 'bg-[#F1F5F9] text-slate-900 pb-4 w-full max-w-full overflow-x-clip' : 'min-h-screen bg-[#F1F5F9] text-slate-900 pb-6 w-full max-w-full overflow-x-clip'}>
      <div className="flex flex-col min-w-0 w-full print:hidden">
        <PosTopBar
          isEmbeddedInAdmin={isEmbeddedInAdmin}
          isAdminFocusMode={layout.isAdminFocusMode}
          onToggleAdminFocusMode={() => layout.setIsAdminFocusMode((prev) => !prev)}
          storeName={storeName}
          currency={currency}
          activePage={layout.activePage}
          setActivePage={layout.setActivePage}
          syncPosUrl={syncPosUrl}
          featureFlags={featureFlags}
          pendingOnlineCount={pendingOnlineCount}
          isOnline={session.isOnline}
          offlineQueueCount={session.offlineQueueCount}
          offlineBannerDismissed={modals.offlineBannerDismissed}
          onShowOfflineBanner={() => modals.setOfflineBannerDismissed(false)}
          catalogWidthPct={layout.catalogWidthPct}
          onUpdateCatalogSplitPct={layout.updateCatalogSplitPct}
          posRole={session.posRole}
          posStaffUsername={session.posStaffUsername}
          posStaffDisplayName={session.posStaffDisplayName}
          canSeeProfits={canSeeProfits}
          onOpenQuickAddProduct={() => modals.setShowQuickAddProduct(true)}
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
              syncProgressText={session.syncProgressText}
              onSyncNow={() => void session.handleSyncOfflineQueue({ silent: false })}
              onDismiss={() => modals.setOfflineBannerDismissed(true)}
            />
          )}

          {isManagerRole && activeShiftOwnerConflict && isSellingPage && (
            <PosManagerActiveShiftBanner
              shiftNumber={activeShiftOwnerConflict.shiftNumber}
              cashierName={activeShiftOwnerConflict.cashierName}
              onRequestHandover={() => {
                setRequestedShiftSubTab('handover');
                layout.setActivePage('shift_summary');
                syncPosUrl({ posPage: 'shift_summary', posSub: null });
              }}
              onRequestClose={() => {
                setRequestedShiftSubTab('close_shift');
                layout.setActivePage('shift_summary');
                syncPosUrl({ posPage: 'shift_summary', posSub: null });
              }}
            />
          )}

          {isShiftGateLocked ? (
            <PosShiftGateCard
              posStaffDisplayName={session.posStaffDisplayName}
              posStaffUsername={session.posStaffUsername}
              posRole={session.posRole}
              canSeeProfits={canSeeProfits}
              blindCloseActive={session.blindCloseActive}
              suggestedOpeningFloat={session.suggestedOpeningFloat}
              posLoading={modals.posLoading}
              activeShift={session.activeShift}
              activeShiftOwnerConflict={activeShiftOwnerConflict}
              onOpenNewShift={ops.handleOpenNewShift}
              onHandoverShift={ops.handleHandoverShift}
            />
          ) : (
            <PosWorkspaceBody
              activePage={layout.activePage}
              setActivePage={layout.setActivePage}
              syncPosUrl={syncPosUrl}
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
              settings={settings}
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
              isOnline={session.isOnline}
              posRegisters={session.posRegisters}
              selectedRegisterId={session.selectedRegisterId}
              onSelectRegisterId={session.handleSelectRegisterId}
              posExpenses={session.posExpenses}
              posReturns={session.posReturns}
              blindCloseActive={session.blindCloseActive}
              suggestedOpeningFloat={session.suggestedOpeningFloat}
              maxCashierExpenseWithoutPin={session.maxCashierExpenseWithoutPin}
              expenseCategories={session.posExpenseCategories}
              posLoading={modals.posLoading}
              defaultCashierName={session.posStaffDisplayName || undefined}
              defaultCashierUsername={session.posStaffUsername || undefined}
              requireEmployeeCredentials={effectivePosWorkMode === 'shift'}
              availableRiders={session.availableRiders}
              initialReturnOrder={modals.initialReturnOrder}
              setInitialReturnOrder={modals.setInitialReturnOrder}
              invoiceSourceFilter={layout.invoiceSourceFilter}
              setInvoiceSourceFilter={layout.setInvoiceSourceFilter}
              onlineDeliveryFilter={layout.onlineDeliveryFilter}
              setOnlineDeliveryFilter={layout.setOnlineDeliveryFilter}
              addPosItem={checkout.addPosItem}
              onOpenQuickAddProduct={() => modals.setShowQuickAddProduct(true)}
              openPrintPreview={modals.openPrintPreview}
              onRefreshPosData={() => session.fetchPosData()}
              playCashierBeep={layout.playCashierBeep}
              showToast={showToast}
              onCreateReturn={ops.handleCreatePosReturn}
              onCorrectPaymentMethod={ops.handleCorrectPaymentMethod}
              onOpenNewShift={ops.handleOpenNewShift}
              onCloseShift={ops.handleCloseShift}
              onHandoverShift={ops.handleHandoverShift}
              heldInvoicesCount={checkout.heldInvoices.length}
              unsettledRiderOrdersCount={unsettledRiderStats.count}
              unsettledRiderCodAmount={unsettledRiderStats.amount}
              initialShiftSubTab={requestedShiftSubTab}
              onAddExpense={ops.handleAddExpense}
              onCashMovement={ops.handleCashMovement}
              onUpdateOrderStatus={ops.handleUpdateOnlineOrderStatus}
              onAssignRider={ops.handleAssignOnlineOrderRider}
              onSettleRiderCod={ops.handleSettleRiderCod}
            />
          )}
        </main>
      </div>

      <PosQuickAddProductModal
        isOpen={modals.showQuickAddProduct} categories={categories} rawProductsSource={rawProductsSource}
        currency={currency} posToken={session.posToken} onClose={() => modals.setShowQuickAddProduct(false)}
        refreshStore={refreshStore} showToast={showToast}
      />

      <PosSecurityModals
        currency={currency} canSeeProfits={canSeeProfits} posSubtotal={checkout.posSubtotal}
        posItemsCount={checkout.posItems.length} posRole={session.posRole}
        posStaffDisplayName={session.posStaffDisplayName} posStaffUsername={session.posStaffUsername}
        posLoginUsername={session.posLoginUsername} isOnline={session.isOnline}
        offlinePinVerifier={session.offlinePinVerifier} getPosAuthHeaders={session.getPosAuthHeaders}
        showToast={showToast} showManualDiscountModal={modals.showManualDiscountModal}
        draftManualDiscount={modals.draftManualDiscount} draftManualDiscountReason={modals.draftManualDiscountReason}
        onDraftManualDiscountChange={modals.setDraftManualDiscount}
        onDraftManualDiscountReasonChange={modals.setDraftManualDiscountReason}
        onCloseManualDiscountModal={() => modals.setShowManualDiscountModal(false)}
        onApplyManualDiscount={(amount, reason, pin) => {
          checkout.setCashierDiscount(amount);
          checkout.setManualDiscountReason(reason);
          checkout.setApprovedDiscountPin(pin);
        }}
        showManualDrawerReasonModal={modals.showManualDrawerReasonModal}
        manualDrawerReason={modals.manualDrawerReason} onManualDrawerReasonChange={modals.setManualDrawerReason}
        onCloseManualDrawerReasonModal={() => modals.setShowManualDrawerReasonModal(false)}
        executeManualDrawerOpen={ops.executeManualDrawerOpen} posScreenLocked={modals.posScreenLocked}
        onUnlockScreen={() => modals.setPosScreenLocked(false)} posPinChallenge={modals.posPinChallenge}
        posPinError={modals.posPinError} posPinLoading={modals.posPinLoading}
        setPosPinChallenge={modals.setPosPinChallenge} setPosPinError={modals.setPosPinError}
        setPosPinLoading={modals.setPosPinLoading}
      />

      {(modals.printedOrder || modals.printedReturn || modals.stickerPreviewItem ||
        (modals.printMode === 'zreport' && (modals.printedShift || session.activeShift))) && (
        <SupermarketReceiptModal
          order={modals.printedOrder}
          returnRecord={modals.printedReturn}
          sticker={modals.stickerPreviewItem}
          shift={modals.printMode === 'zreport' ? modals.printedShift || session.activeShift : null}
          mode={modals.printMode}
          settings={settings}
          autoPrintOnMount={layout.isPosAutoPrint || Boolean(settings?.enableDirectEscPosPrint)}
          showProfit={canSeeProfits}
          isReprint={modals.printedOrderIsReprint}
          canManualDrawerOpen={canSeeProfits}
          onRequestManualDrawerOpen={modals.requestManualDrawerModal}
          onReprintPrinted={ops.handleReprintPrinted}
          onClose={() => {
            modals.closeAllPrintModals();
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
