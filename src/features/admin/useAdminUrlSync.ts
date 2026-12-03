'use client';

import { generateOrdersCsv } from '@/lib/csv';
import { useBrowserUrlSync } from '@/lib/url-sync';
import type { Order, OrderStatus, Product } from '@/types/store';
import {
  ALL_ADMIN_TABS,
  CANONICAL_ORDER_STATUSES,
  type AdminTab,
} from '@/features/admin/admin.constants';
import type { SettingsSubTab } from '@/features/settings/AdminSettingsTab';

export const VALID_SETTINGS_SUBTABS: SettingsSubTab[] = [
  'branch',
  'receipt',
  'blueprint',
  'payment',
  'security',
  'telegram',
  'backup',
];

export interface UseAdminUrlSyncParams {
  orders: Order[];
  products: Product[];
  canAccessTab: (tabId: AdminTab) => boolean;
  setActiveTab: (tab: AdminTab) => void;
  setSettingsSubTab: (sub: SettingsSubTab) => void;
  setOrderStatusFilter: (status: 'all' | OrderStatus) => void;
  setSupplyInvoiceFilter: (status: 'all' | 'pending' | 'approved' | 'rejected') => void;
  setProductCategoryFilter: (cat: string) => void;
  setSelectedInvoiceOrder: (order: Order | null) => void;
  setIsCreatingProduct: (v: boolean) => void;
  setEditingProduct: (prod: Product | null) => void;
}

export function useAdminUrlSync({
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
}: UseAdminUrlSyncParams) {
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
        setSettingsSubTab(
          subParam && VALID_SETTINGS_SUBTABS.includes(subParam as SettingsSubTab)
            ? (subParam as SettingsSubTab)
            : 'branch'
        );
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
}

export function downloadOrdersCsvFile(orders: Order[], showToast: (msg: string) => void) {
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
}
