'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import type { DateRangePreset } from '@/lib/financials';
import { getResolvedCustomRoles, getResolvedRolePermissions } from '@/lib/permissions';
import type {
  AdminRole,
  Category,
  Coupon,
  DatabaseSchema,
  Order,
  OrderStatus,
  Product,
  ShippingRate,
  StoreSettings,
  StoreThemeConfig,
  SupplyInvoice,
} from '@/types/store';
import SupplierIsolationPortal from '@/components/admin/SupplierIsolationPortal';
import AccountsAndPermissionsWorkspace from '@/components/admin/AccountsAndPermissionsWorkspace';
import HafsaOperationsStudio from '@/components/admin/HafsaOperationsStudio';
import StorefrontCmsWorkspace from '@/components/admin/StorefrontCmsWorkspace';
import AccountingHubWorkspace from '@/features/accounting/AccountingHubWorkspace';
import SupplyInvoicesApprovalModule from '@/components/admin/SupplyInvoicesApprovalModule';
import DeliveryAndEmployeesWorkspace from '@/features/hr-delivery/DeliveryAndEmployeesWorkspace';
import AdminOffersHub from '@/features/offers/AdminOffersHub';
import { LEGACY_OFFERS_TABS, LEGACY_STOREFRONT_TABS, type AdminTab } from './admin.constants';
import type { useAdminSession } from './useAdminSession';
import AdminOverviewTab from './overview/AdminOverviewTab';
import AdminOrdersTab from '@/features/orders/AdminOrdersTab';
import AdminProductsTab from '@/features/catalog/AdminProductsTab';
import AdminCategoriesTab from '@/features/catalog/AdminCategoriesTab';
import AdminSettingsTab, { type SettingsSubTab } from '@/features/settings/AdminSettingsTab';

const HafsaPosCashierPage = dynamic(() => import('@/app/pos/page'), { ssr: false });

export interface AdminTabContentProps {
  activeTab: AdminTab;
  canAccessTab: (tabId: AdminTab) => boolean;
  storeData: DatabaseSchema;
  settings: StoreSettings;
  orders: Order[];
  products: Product[];
  categories: Category[];
  shippingRates: ShippingRate[];
  coupons: Coupon[];
  currencySymbol: string;
  isFullAdmin: boolean;
  session: ReturnType<typeof useAdminSession>;
  effectiveSupplyInvoices: SupplyInvoice[];
  pendingSupplyInvoicesCount: number;
  filteredSupplyInvoices: SupplyInvoice[];
  supplyInvoiceFilter: 'all' | 'pending' | 'approved' | 'rejected';
  setSupplyInvoiceFilter: React.Dispatch<React.SetStateAction<'all' | 'pending' | 'approved' | 'rejected'>>;
  expandedAdminInvoiceId: string | null;
  setExpandedAdminInvoiceId: React.Dispatch<React.SetStateAction<string | null>>;
  overviewDatePreset: DateRangePreset;
  setOverviewDatePreset: (p: DateRangePreset) => void;
  overviewCustomStart: string;
  setOverviewCustomStart: (v: string) => void;
  overviewCustomEnd: string;
  setOverviewCustomEnd: (v: string) => void;
  orderSearch: string;
  setOrderSearch: (v: string) => void;
  orderStatusFilter: 'all' | OrderStatus;
  setOrderStatusFilter: (v: 'all' | OrderStatus) => void;
  productSearch: string;
  setProductSearch: (v: string) => void;
  productCategoryFilter: string;
  setProductCategoryFilter: (v: string) => void;
  productStockFilter: 'all' | 'in' | 'low' | 'out';
  setProductStockFilter: (v: 'all' | 'in' | 'low' | 'out') => void;
  editingProduct: Product | null;
  setEditingProduct: React.Dispatch<React.SetStateAction<Product | null>>;
  isCreatingProduct: boolean;
  setIsCreatingProduct: React.Dispatch<React.SetStateAction<boolean>>;
  settingsSubTab: SettingsSubTab;
  setSettingsSubTab: (t: SettingsSubTab) => void;
  onSelectTab: (tab: AdminTab, extraParams?: Record<string, string | null>) => void;
  onSetActiveTabDirect: (tab: AdminTab) => void;
  onOrderStatusChange: (orderId: string, status: OrderStatus) => Promise<void>;
  onToggleProductStock: (productId: string) => Promise<void>;
  onExportAllOrdersCsv: () => void;
  onPrintInvoice: (ord: Order) => void;
  onPreviewReceipt: (ord: Order) => void;
  onOpenRapidBarcode: (mode?: 'bind_existing' | 'new_and_csv') => void;
  onOpenInventoryAdjustment: () => void;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
  setThemeOverride: (theme: StoreThemeConfig | null) => void;
}

export default function AdminTabContent(props: AdminTabContentProps) {
  const {
    activeTab,
    canAccessTab,
    storeData,
    settings,
    orders,
    products,
    categories,
    shippingRates,
    coupons,
    currencySymbol,
    isFullAdmin,
    session,
    effectiveSupplyInvoices,
    pendingSupplyInvoicesCount,
    filteredSupplyInvoices,
    supplyInvoiceFilter,
    setSupplyInvoiceFilter,
    expandedAdminInvoiceId,
    setExpandedAdminInvoiceId,
    overviewDatePreset,
    setOverviewDatePreset,
    overviewCustomStart,
    setOverviewCustomStart,
    overviewCustomEnd,
    setOverviewCustomEnd,
    orderSearch,
    setOrderSearch,
    orderStatusFilter,
    setOrderStatusFilter,
    productSearch,
    setProductSearch,
    productCategoryFilter,
    setProductCategoryFilter,
    productStockFilter,
    setProductStockFilter,
    editingProduct,
    setEditingProduct,
    isCreatingProduct,
    setIsCreatingProduct,
    settingsSubTab,
    setSettingsSubTab,
    onSelectTab,
    onSetActiveTabDirect,
    onOrderStatusChange,
    onToggleProductStock,
    onExportAllOrdersCsv,
    onPrintInvoice,
    onPreviewReceipt,
    onOpenRapidBarcode,
    onOpenInventoryAdjustment,
    refreshStore,
    showToast,
    setThemeOverride,
  } = props;

  const currentRole: AdminRole = session.currentRole;

  return (
    <>
      {activeTab === 'supply_portal' && canAccessTab('supply_portal') && (
        <SupplierIsolationPortal
          products={products}
          categories={categories}
          saving={session.saving}
          supplyInvoices={effectiveSupplyInvoices}
          onInvoiceCreated={(inv) => session.setSupplyInvoices((prev) => [inv, ...prev])}
          onUpdateStorePayload={async (payload, msg) => { await session.updateStorePayload(payload, msg); }}
        />
      )}

      {activeTab === 'supply_invoices' && canAccessTab('supply_invoices') && (
        <SupplyInvoicesApprovalModule
          effectiveSupplyInvoices={effectiveSupplyInvoices}
          pendingSupplyInvoicesCount={pendingSupplyInvoicesCount}
          loadingSupplyInvoices={session.loadingSupplyInvoices}
          supplyInvoiceFilter={supplyInvoiceFilter}
          setSupplyInvoiceFilter={setSupplyInvoiceFilter}
          filteredSupplyInvoices={filteredSupplyInvoices}
          expandedAdminInvoiceId={expandedAdminInvoiceId}
          setExpandedAdminInvoiceId={setExpandedAdminInvoiceId}
          actionLoadingInvoiceId={session.actionLoadingInvoiceId}
          products={products}
          orders={orders}
          storeName={settings.storeName}
          invoiceReviewNotes={session.invoiceReviewNotes}
          setInvoiceReviewNotes={session.setInvoiceReviewNotes}
          fetchSupplyInvoices={() => session.fetchSupplyInvoices()}
          handleReviewSupplyInvoice={session.handleReviewSupplyInvoice}
          canApprove={isFullAdmin || currentRole === 'supplier'}
        />
      )}

      {activeTab === 'accounting_portal' && canAccessTab('accounting_portal') && (
        <AccountingHubWorkspace
          storeData={storeData}
          settings={settings}
          orders={orders}
          products={products}
          currencySymbol={currencySymbol}
          isFullAdmin={isFullAdmin}
          currentRole={currentRole}
          effectiveSupplyInvoices={effectiveSupplyInvoices}
          onSelectTab={onSelectTab}
          refreshStore={refreshStore}
          showToast={showToast}
        />
      )}

      {(activeTab === 'offers' || LEGACY_OFFERS_TABS.includes(activeTab)) &&
        canAccessTab('offers') && (
          <AdminOffersHub
            activeTab={activeTab}
            storeData={storeData}
            settings={settings}
            products={products}
            categories={categories}
            coupons={coupons}
            currencySymbol={currencySymbol}
            canMutate={isFullAdmin || canAccessTab('offers')}
            saving={session.saving}
            updateStorePayload={session.updateStorePayload}
            showToast={showToast}
          />
        )}

      {(activeTab === 'storefront_cms' || LEGACY_STOREFRONT_TABS.includes(activeTab)) &&
        canAccessTab('storefront_cms') && (
          <StorefrontCmsWorkspace
            activeTab={activeTab}
            settings={settings}
            products={products}
            categories={categories}
            shippingRates={shippingRates}
            orders={orders}
            setThemeOverride={setThemeOverride}
            saving={session.saving}
            onUpdateStorePayload={async (payload, msg) => {
              await session.updateStorePayload(payload, msg);
            }}
          />
        )}

      {activeTab === 'hr_delivery' && canAccessTab('hr_delivery') && (
        <DeliveryAndEmployeesWorkspace
          adminToken={session.adminToken}
          initialDeliveryCompanies={storeData.deliveryCompanies}
          initialEmployees={storeData.employees}
          currency={currencySymbol}
          canMutate={isFullAdmin}
          onRefreshStore={() => void refreshStore({ force: true })}
          showToast={(title, sub) =>
            showToast(sub ? `${title}: ${sub}` : title, sub === 'error' ? 'error' : 'success')
          }
        />
      )}

      {activeTab === 'cashier_portal' && canAccessTab('cashier_portal') && (
        <div className="rounded-xl overflow-x-clip border border-slate-200 bg-slate-100 shadow-xs">
          <HafsaPosCashierPage />
        </div>
      )}

      {activeTab === 'operations' && canAccessTab('operations') && (
        <HafsaOperationsStudio
          adminToken={session.adminToken}
          onUpdateStorePayload={(payload, msg) => session.updateStorePayload(payload, msg)}
          canMutate={isFullAdmin}
          currentRole={currentRole}
        />
      )}

      {activeTab === 'overview' && canAccessTab('overview') && (
        <AdminOverviewTab
          storeData={storeData}
          settings={settings}
          orders={orders}
          products={products}
          categories={categories}
          effectiveSupplyInvoices={effectiveSupplyInvoices}
          pendingSupplyInvoicesCount={pendingSupplyInvoicesCount}
          currencySymbol={currencySymbol}
          isFullAdmin={isFullAdmin}
          currentRole={currentRole}
          overviewDatePreset={overviewDatePreset}
          overviewCustomStart={overviewCustomStart}
          overviewCustomEnd={overviewCustomEnd}
          onDatePresetChange={setOverviewDatePreset}
          onCustomStartChange={setOverviewCustomStart}
          onCustomEndChange={setOverviewCustomEnd}
          orderStatusFilter={orderStatusFilter}
          onOrderStatusFilterChange={setOrderStatusFilter}
          onOrderStatusChange={onOrderStatusChange}
          onSelectTab={onSelectTab}
          onOpenProductsStockFilter={(filter) => {
            setProductStockFilter(filter);
            onSelectTab('products');
          }}
          onToggleProductStock={onToggleProductStock}
          onPrintInvoice={onPrintInvoice}
        />
      )}

      {activeTab === 'orders' && (
        <AdminOrdersTab
          orders={orders}
          products={products}
          shippingRates={shippingRates}
          staffAccounts={storeData.staffAccounts || []}
          settings={settings}
          adminToken={session.adminToken}
          currentUsername={session.currentUsername}
          isFullAdmin={isFullAdmin}
          currentRole={currentRole}
          orderSearch={orderSearch}
          onOrderSearchChange={setOrderSearch}
          orderStatusFilter={orderStatusFilter}
          onOrderStatusFilterChange={setOrderStatusFilter}
          overviewDatePreset={overviewDatePreset}
          overviewCustomStart={overviewCustomStart}
          overviewCustomEnd={overviewCustomEnd}
          onDatePresetChange={setOverviewDatePreset}
          onOrderStatusChange={onOrderStatusChange}
          onPrintInvoice={onPrintInvoice}
          onPreviewReceipt={onPreviewReceipt}
          refreshStore={refreshStore}
          showToast={showToast}
        />
      )}

      {activeTab === 'products' && (
        <AdminProductsTab
          products={products}
          categories={categories}
          settings={settings}
          currencySymbol={currencySymbol}
          onOpenBarcodeSettings={
            canAccessTab('settings')
              ? () => {
                  setSettingsSubTab('barcode_label');
                  onSelectTab('settings', { subtab: 'barcode_label' });
                }
              : undefined
          }
          isFullAdmin={isFullAdmin}
          currentRole={currentRole}
          saving={session.saving}
          productSearch={productSearch}
          onProductSearchChange={setProductSearch}
          productCategoryFilter={productCategoryFilter}
          onProductCategoryFilterChange={setProductCategoryFilter}
          productStockFilter={productStockFilter}
          onProductStockFilterChange={setProductStockFilter}
          editingProduct={editingProduct}
          setEditingProduct={setEditingProduct}
          isCreatingProduct={isCreatingProduct}
          setIsCreatingProduct={setIsCreatingProduct}
          onOpenRapidBarcode={onOpenRapidBarcode}
          onOpenInventoryAdjustment={onOpenInventoryAdjustment}
          onToggleProductStock={onToggleProductStock}
          updateStorePayload={session.updateStorePayload}
          saveCatalogImportBatch={session.saveCatalogImportBatch}
          adminToken={session.adminToken}
          refreshStore={refreshStore}
          showToast={showToast}
        />
      )}

      {activeTab === 'categories' && (
        <AdminCategoriesTab
          categories={categories}
          products={products}
          isFullAdmin={isFullAdmin}
          currentRole={currentRole}
          saving={session.saving}
          updateStorePayload={session.updateStorePayload}
          onOpenCategoryProducts={(catId) => {
            setProductCategoryFilter(catId);
            onSetActiveTabDirect(currentRole === 'supplier' ? 'supply_portal' : 'products');
          }}
        />
      )}

      {activeTab === 'permissions' && currentRole === 'super_admin' && !session.currentCustomRoleId && (
        <AccountsAndPermissionsWorkspace
          adminToken={session.adminToken}
          rolePermissions={getResolvedRolePermissions(settings)}
          customRoles={getResolvedCustomRoles(settings)}
          isSavingPermissions={session.saving}
          onNotify={showToast}
          onSaveRolesAndPermissions={async (updatedPerms, updatedCustomRoles, msg) => {
            await session.updateStorePayload(
              { settings: { ...settings, rolePermissions: updatedPerms, customRoles: updatedCustomRoles } },
              msg || 'تم حفظ وتطبيق الأدوار والصلاحيات بنجاح'
            );
          }}
        />
      )}

      {activeTab === 'settings' && canAccessTab('settings') && (
        <AdminSettingsTab
          storeData={storeData}
          settings={settings}
          settingsSubTab={settingsSubTab}
          onSettingsSubTabChange={setSettingsSubTab}
          adminToken={session.adminToken}
          currentRole={currentRole}
          isFullAdmin={isFullAdmin}
          saving={session.saving}
          savingRef={session.savingRef}
          updateStorePayload={session.updateStorePayload}
          refreshStore={refreshStore}
          showToast={showToast}
          onOpenPermissionsTab={() => onSelectTab('permissions')}
        />
      )}
    </>
  );
}
