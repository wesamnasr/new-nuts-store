'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@/context/StoreContext';
import { isAudioMuted, playOrderAlertChime, toggleAudioMuted } from '@/lib/audio-chime';
import { usePosRealtimeSse } from '@/lib/use-pos-realtime-sse';
import { isAppOfflineNow, isDesktopLocalHubRuntime } from '@/lib/offline-data-cache';
import { HYBRID_SYNC_CONFIG, getAdminOfflineOutbox } from '@/lib/admin-offline-outbox';
import { mergeSupplyInvoicesWithOfflineOutbox } from '@/lib/admin-offline-projection';
import { updateOrderStatusOnlineOrOffline } from '@/features/admin/admin-offline.helpers';
import { broadcastLiveSync } from '@/lib/live-sync';
import { getCurrencySymbol } from '@/lib/defaults';
import { getProductStockUnitLabel } from '@/lib/pricing';
import { getResolvedRolePermissions, hasRolePermission } from '@/lib/permissions';
import { updateUrlQueryParams } from '@/lib/url-sync';
import type { DateRangePreset } from '@/lib/financials';
import type { AdminPermissionId, Order, OrderStatus, Product, SupplyInvoice } from '@/types/store';

import { getDefaultTabForRole, LEGACY_OFFERS_TABS, LEGACY_STOREFRONT_TABS, type AdminTab } from '@/features/admin/admin.constants';
import { buildAdminNavItems, getRoleHeaderBadge } from '@/features/admin/admin.nav';
import { useAdminSession } from '@/features/admin/useAdminSession';
import { downloadOrdersCsvFile, useAdminUrlSync } from '@/features/admin/useAdminUrlSync';
import AdminLoginScreen, { AdminSessionLoadingScreen, AdminUnauthorizedScreen } from '@/features/admin/AdminLoginScreen';
import AdminShellLayout from '@/features/admin/AdminShellLayout';
import AdminTabContent from '@/features/admin/AdminTabContent';
import AdminGlobalModals from '@/features/admin/AdminGlobalModals';
import { normalizeSettingsSubTab, type SettingsSubTab } from '@/features/settings/AdminSettingsTab';

export default function AdminDashboardPage() {
  const { storeData, refreshStore, applyStoreSnapshot, showToast, setThemeOverride } = useStore();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>('branch');
  const [posFocusMode] = useState(false);

  // Shared cross-tab filters & modals
  const [overviewDatePreset, setOverviewDatePreset] = useState<DateRangePreset>('all');
  const [overviewCustomStart, setOverviewCustomStart] = useState('');
  const [overviewCustomEnd, setOverviewCustomEnd] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>('all');
  const [productStockFilter, setProductStockFilter] = useState<'all' | 'in' | 'low' | 'out'>('all');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);

  // Supply invoice UI state
  const [supplyInvoiceFilter, setSupplyInvoiceFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [expandedAdminInvoiceId, setExpandedAdminInvoiceId] = useState<string | null>(null);

  // Global modals & preferences
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<Order | null>(null);
  const [receiptPreviewOrder, setReceiptPreviewOrder] = useState<Order | null>(null);
  const [isInventoryAdjustmentModalOpen, setIsInventoryAdjustmentModalOpen] = useState(false);
  const [isRapidBarcodeModalOpen, setIsRapidBarcodeModalOpen] = useState(false);
  const [rapidBarcodeInitialMode, setRapidBarcodeInitialMode] = useState<'bind_existing' | 'new_and_csv'>('bind_existing');
  const [quickRestockProduct, setQuickRestockProduct] = useState<Product | null>(null);
  const [quickRestockQty, setQuickRestockQty] = useState('10');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [isSoundMuted, setIsSoundMuted] = useState(false);

  const prevAdminOrdersCountRef = useRef(0);
  const isInitialAdminOrdersRef = useRef(true);

  const session = useAdminSession({
    storeData,
    refreshStore,
    applyStoreSnapshot,
    showToast,
    onInitialTabResolved: setActiveTab,
  });

  const orders = storeData?.orders || [];
  const products = storeData?.products || [];
  const categories = storeData?.categories || [];
  const shippingRates = storeData?.shippingRates || [];
  const coupons = storeData?.coupons || [];
  const settings = storeData?.settings;

  const isSystemAdmin = !session.currentCustomRoleId && session.currentRole === 'super_admin';
  const isFullAdmin =
    !session.currentCustomRoleId &&
    (session.currentRole === 'super_admin' || session.currentRole === 'admin');

  const canAccessTab = useCallback(
    (tabId: AdminTab): boolean => {
      if (tabId === 'permissions') return isSystemAdmin;
      if (isFullAdmin) return true;
      return hasRolePermission(
        session.currentRole,
        tabId as AdminPermissionId,
        settings,
        session.currentCustomRoleId || undefined
      );
    },
    [isSystemAdmin, isFullAdmin, session.currentRole, session.currentCustomRoleId, settings]
  );

  // Preferences & global Ctrl+K shortcut
  useEffect(() => {
    setIsSoundMuted(isAudioMuted());
    try {
      document.documentElement.removeAttribute('data-table-density');
      window.localStorage.removeItem('hafsa_table_density');
    } catch {}
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  // Fetch supply invoices when entering relevant tabs
  useEffect(() => {
    if (
      (activeTab === 'supply_invoices' || activeTab === 'accounting_portal') &&
      session.isAuthenticated &&
      session.adminToken
    ) {
      void session.fetchSupplyInvoices();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, session.isAuthenticated, session.adminToken]);

  // New unfulfilled order chime alert
  useEffect(() => {
    if (!session.isAuthenticated) return;
    const unfulfilled = orders.filter((o) => o.status === 'pending' || o.status === 'confirmed');
    if (!isInitialAdminOrdersRef.current && unfulfilled.length > prevAdminOrdersCountRef.current) {
      playOrderAlertChime();
      showToast('تنبيه: وصل طلب أونلاين جديد بانتظار المراجعة والتجهيز!');
    }
    isInitialAdminOrdersRef.current = false;
    prevAdminOrdersCountRef.current = unfulfilled.length;
  }, [orders, session.isAuthenticated, showToast]);

  const isLocalDesktop = isDesktopLocalHubRuntime();

  // Real-time SSE stream for immediate updates on Cloud Web (disabled on standalone Desktop Local Hub)
  usePosRealtimeSse({
    enabled: !isLocalDesktop && session.isAuthenticated && !isRapidBarcodeModalOpen,
    onOrderEvent: () => {
      void refreshStore({ force: true });
      if (session.adminToken) {
        void session.fetchSupplyInvoices();
      }
      broadcastLiveSync('all');
    },
  });

  // Hybrid Smart Sync: 3-minute calm background fallback on Cloud Web (disabled on standalone Desktop Local Hub)
  useEffect(() => {
    if (isLocalDesktop || !session.isAuthenticated || isRapidBarcodeModalOpen) return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (isAppOfflineNow()) return;
      void refreshStore();
    }, HYBRID_SYNC_CONFIG.ONLINE_FALLBACK_POLL_MS);
    return () => clearInterval(interval);
  }, [isLocalDesktop, session.isAuthenticated, isRapidBarcodeModalOpen, refreshStore]);

  // RBAC guard on activeTab
  useEffect(() => {
    if (!settings) return;
    if (activeTab === 'permissions' && !isSystemAdmin) {
      showToast('التحكم في الحسابات والصلاحيات وكلمات المرور متاح للأدمن فقط');
      const fallbackTab = getDefaultTabForRole(session.currentRole);
      setActiveTab(fallbackTab);
      updateUrlQueryParams({ tab: fallbackTab }, { replace: true });
      return;
    }
    if (session.currentRole === 'super_admin' || session.currentRole === 'admin') return;
    if (!session.currentCustomRoleId && session.currentRole === 'delivery_rider') {
      window.location.replace('/rider');
      return;
    }
    if (!canAccessTab(activeTab)) {
      showToast('عذراً، ليس لديك صلاحيات للوصول إلى هذه الصفحة');
      const resolved = getResolvedRolePermissions(settings);
      const allowedList =
        session.currentRole === 'supplier' ||
        session.currentRole === 'accountant' ||
        session.currentRole === 'cashier'
          ? resolved[session.currentRole]
          : [];
      if (allowedList.length > 0) {
        const nextAllowedTab = allowedList[0] as AdminTab;
        setActiveTab(nextAllowedTab);
        updateUrlQueryParams({ tab: nextAllowedTab }, { replace: true });
      }
    }
  }, [session.currentRole, session.currentCustomRoleId, activeTab, settings, canAccessTab, showToast]);

  const selectTab = useCallback(
    (nextTab: AdminTab, extraParams?: Record<string, string | null>) => {
      if (nextTab === 'settings' && extraParams?.subtab === 'security') {
        setActiveTab('permissions');
        updateUrlQueryParams({ tab: 'permissions', subtab: null });
        return;
      }
      setActiveTab(nextTab);
      if (nextTab === 'settings') {
        const sSub = extraParams?.subtab;
        setSettingsSubTab(normalizeSettingsSubTab(sSub));
      }
      updateUrlQueryParams({
        tab: nextTab,
        hub: null,
        subtab: null,
        status: null,
        invoice: null,
        productModal: null,
        invStatus: null,
        posPage: null,
        posSub: null,
        cat: null,
        ...extraParams,
      });
    },
    []
  );

  useAdminUrlSync({
    orders,
    products,
    canAccessTab,
    setActiveTab,
    setSettingsSubTab,
    setOrderStatusFilter,
    setSupplyInvoiceFilter,
    setProductCategoryFilter,
    setSelectedInvoiceOrder,
    setIsCreatingProduct,
    setEditingProduct,
  });

  const effectiveSupplyInvoices = useMemo<SupplyInvoice[]>(() => {
    const storeInvoices = (storeData as unknown as { supplyInvoices?: SupplyInvoice[] })?.supplyInvoices;
    if (Array.isArray(storeInvoices)) {
      return storeInvoices;
    }
    return mergeSupplyInvoicesWithOfflineOutbox(session.supplyInvoices, getAdminOfflineOutbox()).supplyInvoices;
  }, [session.supplyInvoices, storeData]);

  const pendingSupplyInvoicesCount = useMemo(
    () => effectiveSupplyInvoices.filter((i) => i.status === 'pending').length,
    [effectiveSupplyInvoices]
  );

  const filteredSupplyInvoices = useMemo(
    () => effectiveSupplyInvoices.filter((inv) => supplyInvoiceFilter === 'all' || inv.status === supplyInvoiceFilter),
    [effectiveSupplyInvoices, supplyInvoiceFilter]
  );

  const handleOrderStatusChange = (orderId: string, status: OrderStatus) =>
    updateOrderStatusOnlineOrOffline({
      orderId, status, adminToken: session.adminToken,
      storeData, orders, applyStoreSnapshot, refreshStore, showToast,
    });

  const handleToggleProductStock = async (prodId: string) => {
    const target = products.find((p) => p.id === prodId);
    if (!target) return;
    if (!target.inStock || (typeof target.stockKg === 'number' && target.stockKg <= 0)) {
      setQuickRestockProduct(target);
      setQuickRestockQty('10');
      return;
    }
    await session.updateStorePayload(
      { products: products.map((p) => (p.id === prodId ? { ...p, inStock: false } : p)) },
      `تم تعيين «${target.name}» كنافد مؤقتاً`
    );
  };

  const handleConfirmQuickRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickRestockProduct) return;
    const qty = Number(quickRestockQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      showToast('يرجى إدخال كمية صحيحة أكبر من صفر');
      return;
    }
    await session.updateStorePayload(
      {
        products: products.map((p) =>
          p.id === quickRestockProduct.id
            ? { ...p, stockKg: Math.round(qty * 1000) / 1000, inStock: true, lastRestockedAt: new Date().toISOString() }
            : p
        ),
      },
      `تمت إعادة توفير «${quickRestockProduct.name}» برصيد ${qty} ${getProductStockUnitLabel(quickRestockProduct)}`
    );
    setQuickRestockProduct(null);
  };

  const handleExportAllOrdersCsv = () => downloadOrdersCsvFile(orders, showToast);

  if (!session.authLoading && session.unauthorizedAccess) {
    return (
      <AdminUnauthorizedScreen
        message={session.unauthorizedAccess.message}
        returnHref={session.unauthorizedAccess.returnHref}
        returnLabel={session.unauthorizedAccess.returnLabel}
        onLogout={session.handleLogout}
      />
    );
  }

  if (session.authLoading) {
    return <AdminSessionLoadingScreen />;
  }

  if (!session.isAuthenticated) {
    return (
      <AdminLoginScreen
        storeName={settings?.storeName}
        loginUsername={session.loginUsername}
        loginPassword={session.loginPassword}
        loginError={session.loginError}
        loginSubmitting={session.loginSubmitting}
        onUsernameChange={session.setLoginUsername}
        onPasswordChange={session.setLoginPassword}
        onSubmit={session.handleLogin}
      />
    );
  }

  if (!storeData || !settings) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8 text-center font-bold text-xs">
        جاري تحميل بيانات النظام...
      </div>
    );
  }

  const currencySymbol = getCurrencySymbol(settings);
  const activeOrdersCount = orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length;
  const allNavItems = buildAdminNavItems({
    currentRole: session.currentRole,
    activeOrdersCount,
    pendingSupplyInvoicesCount: canAccessTab('supply_invoices') ? pendingSupplyInvoicesCount : 0,
  });
  const navItems = allNavItems.filter((item) => {
    if (item.id === 'cashier_portal') {
      return (
        isFullAdmin ||
        session.currentRole === 'cashier' ||
        (Boolean(session.currentCustomRoleId) && canAccessTab('cashier_portal'))
      );
    }
    return canAccessTab(item.id);
  });
  const effectiveNavTab: AdminTab = LEGACY_OFFERS_TABS.includes(activeTab)
    ? 'offers'
    : LEGACY_STOREFRONT_TABS.includes(activeTab)
      ? 'storefront_cms'
      : activeTab;
  const currentNav = allNavItems.find((n) => n.id === effectiveNavTab) || navItems[0];
  const roleHeaderBadge = getRoleHeaderBadge(
    session.currentRole,
    session.currentCustomRoleName,
    session.currentUsername,
    session.currentDisplayName
  );

  const openPrintInvoice = (ord: Order) => {
    setSelectedInvoiceOrder(ord);
    updateUrlQueryParams({ invoice: ord.orderNumber });
  };

  return (
    <AdminShellLayout
      settings={settings}
      activeTab={activeTab}
      posFocusMode={posFocusMode}
      navItems={navItems}
      currentNavLabel={currentNav?.label || ''}
      roleHeaderBadge={roleHeaderBadge}
      isFullAdmin={isFullAdmin}
      currentRole={session.currentRole}
      saving={session.saving}
      isSoundMuted={isSoundMuted}
      onSelectTab={selectTab}
      onLogout={session.handleLogout}
      onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      onToggleSound={() => setIsSoundMuted(toggleAudioMuted())}
    >
      <AdminTabContent
        activeTab={activeTab}
        canAccessTab={canAccessTab}
        storeData={storeData}
        settings={settings}
        orders={orders}
        products={products}
        categories={categories}
        shippingRates={shippingRates}
        coupons={coupons}
        currencySymbol={currencySymbol}
        isFullAdmin={isFullAdmin}
        session={session}
        effectiveSupplyInvoices={effectiveSupplyInvoices}
        pendingSupplyInvoicesCount={pendingSupplyInvoicesCount}
        filteredSupplyInvoices={filteredSupplyInvoices}
        supplyInvoiceFilter={supplyInvoiceFilter}
        setSupplyInvoiceFilter={setSupplyInvoiceFilter}
        expandedAdminInvoiceId={expandedAdminInvoiceId}
        setExpandedAdminInvoiceId={setExpandedAdminInvoiceId}
        overviewDatePreset={overviewDatePreset}
        setOverviewDatePreset={setOverviewDatePreset}
        overviewCustomStart={overviewCustomStart}
        setOverviewCustomStart={setOverviewCustomStart}
        overviewCustomEnd={overviewCustomEnd}
        setOverviewCustomEnd={setOverviewCustomEnd}
        orderSearch={orderSearch}
        setOrderSearch={setOrderSearch}
        orderStatusFilter={orderStatusFilter}
        setOrderStatusFilter={setOrderStatusFilter}
        productSearch={productSearch}
        setProductSearch={setProductSearch}
        productCategoryFilter={productCategoryFilter}
        setProductCategoryFilter={setProductCategoryFilter}
        productStockFilter={productStockFilter}
        setProductStockFilter={setProductStockFilter}
        editingProduct={editingProduct}
        setEditingProduct={setEditingProduct}
        isCreatingProduct={isCreatingProduct}
        setIsCreatingProduct={setIsCreatingProduct}
        settingsSubTab={settingsSubTab}
        setSettingsSubTab={setSettingsSubTab}
        onSelectTab={selectTab}
        onSetActiveTabDirect={setActiveTab}
        onOrderStatusChange={handleOrderStatusChange}
        onToggleProductStock={handleToggleProductStock}
        onExportAllOrdersCsv={handleExportAllOrdersCsv}
        onPrintInvoice={openPrintInvoice}
        onPreviewReceipt={setReceiptPreviewOrder}
        onOpenRapidBarcode={(mode?: 'bind_existing' | 'new_and_csv') => {
          setRapidBarcodeInitialMode(mode === 'new_and_csv' ? 'new_and_csv' : 'bind_existing');
          setIsRapidBarcodeModalOpen(true);
        }}
        onOpenInventoryAdjustment={() => setIsInventoryAdjustmentModalOpen(true)}
        refreshStore={refreshStore}
        showToast={showToast}
        setThemeOverride={setThemeOverride}
      />

      <AdminGlobalModals
        settings={settings}
        products={products}
        categories={categories}
        orders={orders}
        currencySymbol={currencySymbol}
        currentRole={session.currentRole}
        isFullAdmin={isFullAdmin}
        saving={session.saving}
        canAccessAccounting={canAccessTab('accounting_portal')}
        navItems={navItems}
        selectedInvoiceOrder={selectedInvoiceOrder}
        onCloseInvoiceOrder={() => setSelectedInvoiceOrder(null)}
        isInventoryAdjustmentModalOpen={isInventoryAdjustmentModalOpen}
        onCloseInventoryAdjustment={() => setIsInventoryAdjustmentModalOpen(false)}
        isRapidBarcodeModalOpen={isRapidBarcodeModalOpen}
        rapidBarcodeInitialMode={rapidBarcodeInitialMode}
        onCloseRapidBarcode={() => setIsRapidBarcodeModalOpen(false)}
        quickRestockProduct={quickRestockProduct}
        quickRestockQty={quickRestockQty}
        onQuickRestockQtyChange={setQuickRestockQty}
        onCloseQuickRestock={() => setQuickRestockProduct(null)}
        onConfirmQuickRestock={handleConfirmQuickRestock}
        receiptPreviewOrder={receiptPreviewOrder}
        onCloseReceiptPreview={() => setReceiptPreviewOrder(null)}
        commandPaletteOpen={commandPaletteOpen}
        onCloseCommandPalette={() => setCommandPaletteOpen(false)}
        onSelectTab={selectTab}
        onJumpToOrder={(orderNumber) => {
          selectTab('orders');
          setOrderSearch(orderNumber);
        }}
        onJumpToProduct={(productName) => {
          selectTab('products');
          setProductSearch(productName);
        }}
        updateStorePayload={session.updateStorePayload}
        saveCatalogImportBatch={session.saveCatalogImportBatch}
        refreshStore={refreshStore}
      />
    </AdminShellLayout>
  );
}
