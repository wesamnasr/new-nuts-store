'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@/context/StoreContext';
import { isAudioMuted, playOrderAlertChime, toggleAudioMuted } from '@/lib/audio-chime';
import { generateOrdersCsv } from '@/lib/csv';
import { getCurrencySymbol } from '@/lib/defaults';
import { getProductStockUnitLabel } from '@/lib/pricing';
import { getResolvedRolePermissions, hasRolePermission } from '@/lib/permissions';
import { updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import type { DateRangePreset } from '@/lib/financials';
import type { AdminPermissionId, Order, OrderStatus, Product, SupplyInvoice } from '@/types/store';

import {
  ALL_ADMIN_TABS,
  CANONICAL_ORDER_STATUSES,
  getDefaultTabForRole,
  type AdminTab,
} from '@/features/admin/admin.constants';
import { buildAdminNavItems, getRoleHeaderBadge } from '@/features/admin/admin.nav';
import { useAdminSession } from '@/features/admin/useAdminSession';
import AdminLoginScreen, {
  AdminSessionLoadingScreen,
  AdminUnauthorizedScreen,
} from '@/features/admin/AdminLoginScreen';
import AdminShellLayout from '@/features/admin/AdminShellLayout';
import AdminTabContent from '@/features/admin/AdminTabContent';
import AdminGlobalModals from '@/features/admin/AdminGlobalModals';
import type { SettingsSubTab } from '@/features/settings/AdminSettingsTab';

const VALID_SETTINGS_SUBTABS: SettingsSubTab[] = [
  'branch',
  'receipt',
  'blueprint',
  'payment',
  'security',
  'telegram',
  'backup',
];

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
  const [quickRestockProduct, setQuickRestockProduct] = useState<Product | null>(null);
  const [quickRestockQty, setQuickRestockQty] = useState('10');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [tableDensityPref, setTableDensityPref] = useState<'compact' | 'comfortable'>('compact');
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

  const isFullAdmin =
    !session.currentCustomRoleId &&
    (session.currentRole === 'super_admin' || session.currentRole === 'admin');

  const canAccessTab = useCallback(
    (tabId: AdminTab): boolean => {
      if (isFullAdmin) return true;
      if (tabId === 'permissions') return isFullAdmin;
      return hasRolePermission(
        session.currentRole,
        tabId as AdminPermissionId,
        settings,
        session.currentCustomRoleId || undefined
      );
    },
    [isFullAdmin, session.currentRole, session.currentCustomRoleId, settings]
  );

  // Preferences & global Ctrl+K shortcut
  useEffect(() => {
    setIsSoundMuted(isAudioMuted());
    try {
      const saved = window.localStorage.getItem('hafsa_table_density');
      if (saved === 'comfortable' || saved === 'compact') {
        setTableDensityPref(saved);
        document.documentElement.setAttribute('data-table-density', saved);
      }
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

  // 20s background polling (paused when hidden or barcode modal open)
  useEffect(() => {
    if (!session.isAuthenticated || isRapidBarcodeModalOpen) return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void refreshStore();
    }, 20000);
    return () => clearInterval(interval);
  }, [session.isAuthenticated, isRapidBarcodeModalOpen, refreshStore]);

  // RBAC guard on activeTab
  useEffect(() => {
    if (!settings) return;
    if (session.currentRole === 'super_admin' || session.currentRole === 'admin') return;
    if (!session.currentCustomRoleId && session.currentRole === 'delivery_rider') {
      window.location.replace('/rider');
      return;
    }
    if (activeTab === 'permissions') {
      showToast('ليس لديك صلاحيات للوصول إلى صفحة الحسابات والصلاحيات');
      const fallbackTab = getDefaultTabForRole(session.currentRole);
      setActiveTab(fallbackTab);
      updateUrlQueryParams({ tab: fallbackTab }, { replace: true });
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
      setActiveTab(nextTab);
      if (nextTab === 'settings') {
        const sSub = extraParams?.subtab;
        setSettingsSubTab(sSub && VALID_SETTINGS_SUBTABS.includes(sSub as SettingsSubTab) ? (sSub as SettingsSubTab) : 'branch');
      }
      updateUrlQueryParams({
        tab: nextTab,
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

  useBrowserUrlSync((params, pathname) => {
    const subParam = params.get('subtab');
    const qTab = params.get('tab') as AdminTab | null;
    const parts = pathname.split('/').filter(Boolean);
    const pathTab: AdminTab | null =
      parts[0] === 'admin' && parts[1] && ALL_ADMIN_TABS.includes(parts[1] as AdminTab)
        ? (parts[1] as AdminTab)
        : parts[0] === 'accountant'
          ? 'accounting_portal'
          : parts[0] === 'supplier'
            ? 'supply_portal'
            : null;
    const resolvedTab = qTab && ALL_ADMIN_TABS.includes(qTab) ? qTab : pathTab;
    if (resolvedTab && canAccessTab(resolvedTab)) {
      setActiveTab(resolvedTab);
      if (resolvedTab === 'settings') {
        setSettingsSubTab(subParam && VALID_SETTINGS_SUBTABS.includes(subParam as SettingsSubTab) ? (subParam as SettingsSubTab) : 'branch');
      }
    }
    const stParam = params.get('status');
    setOrderStatusFilter(
      stParam && (stParam === 'all' || CANONICAL_ORDER_STATUSES.includes(stParam as OrderStatus))
        ? (stParam as 'all' | OrderStatus)
        : 'all'
    );
    const invStParam = params.get('invStatus');
    setSupplyInvoiceFilter(
      invStParam && ['all', 'pending', 'approved', 'rejected'].includes(invStParam)
        ? (invStParam as 'all' | 'pending' | 'approved' | 'rejected')
        : 'all'
    );
    setProductCategoryFilter(params.get('cat') || 'all');

    const invoiceParam = params.get('invoice');
    if (invoiceParam && orders.length > 0) {
      const foundOrd = orders.find((o) => o.orderNumber === invoiceParam || o.id === invoiceParam);
      if (foundOrd) setSelectedInvoiceOrder(foundOrd);
    } else if (!invoiceParam) {
      setSelectedInvoiceOrder(null);
    }

    const prodModalParam = params.get('productModal');
    if (prodModalParam && products.length > 0 && prodModalParam !== 'new') {
      const foundProd = products.find((p) => p.slug === prodModalParam || p.id === prodModalParam);
      if (foundProd) {
        setIsCreatingProduct(false);
        setEditingProduct(foundProd);
      }
    } else if (!prodModalParam) {
      setEditingProduct(null);
      setIsCreatingProduct(false);
    }
  });

  const effectiveSupplyInvoices = useMemo<SupplyInvoice[]>(() => {
    if (session.supplyInvoices.length > 0) return session.supplyInvoices;
    const storeInvoices = (storeData as unknown as { supplyInvoices?: SupplyInvoice[] })?.supplyInvoices;
    return Array.isArray(storeInvoices) ? storeInvoices : [];
  }, [session.supplyInvoices, storeData]);

  const pendingSupplyInvoicesCount = useMemo(
    () => effectiveSupplyInvoices.filter((i) => i.status === 'pending').length,
    [effectiveSupplyInvoices]
  );

  const filteredSupplyInvoices = useMemo(
    () => effectiveSupplyInvoices.filter((inv) => supplyInvoiceFilter === 'all' || inv.status === supplyInvoiceFilter),
    [effectiveSupplyInvoices, supplyInvoiceFilter]
  );

  const handleOrderStatusChange = async (orderId: string, status: OrderStatus) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (session.adminToken) {
      headers['Authorization'] = `Bearer ${session.adminToken}`;
      headers['x-admin-token'] = session.adminToken;
    }
    const res = await fetch('/api/orders', { method: 'PATCH', headers, body: JSON.stringify({ orderId, status }) });
    if (res.ok) {
      await refreshStore();
      showToast('تم تحديث حالة الطلب بنجاح');
    }
  };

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

  const handleExportAllOrdersCsv = () => {
    if (!orders.length) {
      showToast('لا توجد طلبات للتصدير حالياً');
      return;
    }
    const blob = new Blob([generateOrdersCsv(orders)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `hafsa-roastery-orders-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`تم تصدير ${orders.length} طلب بنجاح إلى ملف CSV`);
  };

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
    pendingSupplyInvoicesCount,
  });
  const navItems = allNavItems.filter((item) =>
    item.id === 'cashier_portal'
      ? isFullAdmin || session.currentRole === 'cashier' || (Boolean(session.currentCustomRoleId) && canAccessTab('cashier_portal'))
      : canAccessTab(item.id)
  );
  const currentNav = allNavItems.find((n) => n.id === activeTab) || navItems[0];
  const roleHeaderBadge = getRoleHeaderBadge(session.currentRole, session.currentCustomRoleName);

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
      tableDensityPref={tableDensityPref}
      onSelectTab={selectTab}
      onLogout={session.handleLogout}
      onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      onToggleTableDensity={() => {
        const next = tableDensityPref === 'compact' ? 'comfortable' : 'compact';
        setTableDensityPref(next);
        document.documentElement.setAttribute('data-table-density', next);
        try { window.localStorage.setItem('hafsa_table_density', next); } catch {}
      }}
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
        onOpenRapidBarcode={() => setIsRapidBarcodeModalOpen(true)}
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
        refreshStore={refreshStore}
      />
    </AdminShellLayout>
  );
}
