'use client';

import React, { useMemo, useState } from 'react';
import { ClipboardList, TrendingUp, Wallet } from 'lucide-react';
import type {
  AdminRole,
  Category,
  Coupon,
  DatabaseSchema,
  Order,
  Product,
  StoreSettings,
  SupplyInvoice,
} from '@/types/store';
import { buildUrlWithParams, useBrowserUrlSync } from '@/lib/url-sync';
import type { AdminTab } from '@/features/admin/admin.constants';
import type { useAdminSession } from '@/features/admin/useAdminSession';
import AccountantIsolationPortal from '@/components/admin/AccountantIsolationPortal';
import SupplyInvoicesApprovalModule from '@/components/admin/SupplyInvoicesApprovalModule';
import AccountingExpensesHubPanel from './AccountingExpensesHubPanel';

export type AccountingHubSection = 'reports' | 'supply_invoices' | 'expenses';

export interface AccountingHubWorkspaceProps {
  activeTab: AdminTab;
  canAccessTab: (tabId: AdminTab) => boolean;
  storeData: DatabaseSchema;
  settings: StoreSettings;
  orders: Order[];
  products: Product[];
  categories: Category[];
  coupons: Coupon[];
  currencySymbol: string;
  isFullAdmin: boolean;
  currentRole: AdminRole;
  session: ReturnType<typeof useAdminSession>;
  effectiveSupplyInvoices: SupplyInvoice[];
  pendingSupplyInvoicesCount: number;
  filteredSupplyInvoices: SupplyInvoice[];
  supplyInvoiceFilter: 'all' | 'pending' | 'approved' | 'rejected';
  setSupplyInvoiceFilter: React.Dispatch<
    React.SetStateAction<'all' | 'pending' | 'approved' | 'rejected'>
  >;
  expandedAdminInvoiceId: string | null;
  setExpandedAdminInvoiceId: React.Dispatch<React.SetStateAction<string | null>>;
  onSelectTab: (tab: AdminTab, extraParams?: Record<string, string | null>) => void;
  onExportAllOrdersCsv: () => void;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function AccountingHubWorkspace(props: AccountingHubWorkspaceProps) {
  const {
    activeTab,
    canAccessTab,
    storeData,
    settings,
    orders,
    products,
    categories,
    coupons,
    currencySymbol,
    isFullAdmin,
    currentRole,
    session,
    effectiveSupplyInvoices,
    pendingSupplyInvoicesCount,
    filteredSupplyInvoices,
    supplyInvoiceFilter,
    setSupplyInvoiceFilter,
    expandedAdminInvoiceId,
    setExpandedAdminInvoiceId,
    onSelectTab,
    onExportAllOrdersCsv,
    refreshStore,
    showToast,
  } = props;

  const [hubParam, setHubParam] = useState<string | null>(null);

  useBrowserUrlSync((params) => {
    setHubParam(params.get('hub'));
  });

  const canReports = canAccessTab('accounting_portal');
  const canSupply = canAccessTab('supply_invoices');
  const canExpenses = canAccessTab('accounting_portal');

  const availableSections = useMemo<
    Array<{
      id: AccountingHubSection;
      label: string;
      icon: React.ReactNode;
      badge?: number;
      href: string;
      onClick: () => void;
    }>
  >(() => {
    const items: Array<{
      id: AccountingHubSection;
      label: string;
      icon: React.ReactNode;
      badge?: number;
      href: string;
      onClick: () => void;
    }> = [];

    if (canReports) {
      items.push({
        id: 'reports',
        label: 'التقارير والمراجعة المالية',
        icon: <TrendingUp className="w-4 h-4" />,
        href: buildUrlWithParams('/admin', { tab: 'accounting_portal', hub: null }),
        onClick: () => {
          setHubParam(null);
          onSelectTab('accounting_portal', { hub: null });
        },
      });
    }
    if (canSupply) {
      items.push({
        id: 'supply_invoices',
        label: 'فواتير التوريد',
        icon: <ClipboardList className="w-4 h-4" />,
        badge: pendingSupplyInvoicesCount > 0 ? pendingSupplyInvoicesCount : undefined,
        href: buildUrlWithParams('/admin', { tab: 'supply_invoices', hub: null }),
        onClick: () => {
          setHubParam(null);
          onSelectTab('supply_invoices', { hub: null });
        },
      });
    }
    if (canExpenses) {
      items.push({
        id: 'expenses',
        label: 'المصروفات وبنودها',
        icon: <Wallet className="w-4 h-4" />,
        href: buildUrlWithParams('/admin', { tab: 'accounting_portal', hub: 'expenses' }),
        onClick: () => {
          setHubParam('expenses');
          onSelectTab('accounting_portal', { hub: 'expenses', subtab: null });
        },
      });
    }

    return items;
  }, [canReports, canSupply, canExpenses, pendingSupplyInvoicesCount, onSelectTab]);

  const resolvedSection: AccountingHubSection = useMemo(() => {
    let desired: AccountingHubSection = 'reports';
    if (activeTab === 'supply_invoices') desired = 'supply_invoices';
    else if (hubParam === 'expenses') desired = 'expenses';
    else if (hubParam === 'supply_invoices') desired = 'supply_invoices';
    else desired = 'reports';

    if (availableSections.some((s) => s.id === desired)) return desired;
    return availableSections[0]?.id || 'reports';
  }, [activeTab, hubParam, availableSections]);

  return (
    <div className="space-y-4">
      {/* Unified Accounting Hub Navigation Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-2 flex flex-wrap items-center gap-1.5 shadow-xs">
        {availableSections.map((sec) => {
          const isActive = resolvedSection === sec.id;
          return (
            <a
              key={sec.id}
              href={sec.href}
              onClick={(e) => {
                e.preventDefault();
                sec.onClick();
              }}
              className={`min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                isActive
                  ? 'bg-[#0F1E3A] text-white shadow-xs'
                  : 'text-[#6B5644] hover:text-[#0F1E3A] hover:bg-[#FAF6F0]'
              }`}
            >
              {sec.icon}
              <span>{sec.label}</span>
              {sec.badge !== undefined && sec.badge > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                    isActive ? 'bg-[#D4AF37] text-[#231710]' : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {sec.badge}
                </span>
              )}
            </a>
          );
        })}
      </div>

      {/* Section 1: Financial Reports & Audit */}
      {resolvedSection === 'reports' && canReports && (
        <AccountantIsolationPortal
          orders={orders}
          products={products}
          categories={categories}
          posShifts={storeData.posShifts || []}
          posExpenses={storeData.posExpenses || []}
          posReturns={storeData.posReturns || []}
          inventoryAdjustments={storeData.inventoryAdjustments || []}
          journalEntriesCount={storeData.journalEntries?.length || 0}
          treasuryTransactions={storeData.treasuryTransactions || []}
          supplyReturns={storeData.supplyReturns || []}
          expenseCategories={storeData.expenseCategories || []}
          vipMembers={storeData.vipMembers || []}
          coupons={coupons}
          supplyInvoices={effectiveSupplyInvoices}
          partnerWithdrawals={storeData.partnerWithdrawals || []}
          auditLogs={storeData.auditLogs || []}
          adminToken={session.adminToken}
          settings={settings}
          canMutate={isFullAdmin}
          onRefreshStore={refreshStore}
          onExportOrdersCsv={onExportAllOrdersCsv}
          onOpenOrdersTab={() => onSelectTab('orders')}
          onOpenSupplyInvoicesTab={() => onSelectTab('supply_invoices')}
          onOpenOperationsTab={() => onSelectTab('operations')}
          onOpenProductsTab={() => onSelectTab('products')}
        />
      )}

      {/* Section 2: Supply Invoices */}
      {resolvedSection === 'supply_invoices' && canSupply && (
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

      {/* Section 3: Expenses & Expense Categories */}
      {resolvedSection === 'expenses' && canExpenses && (
        <AccountingExpensesHubPanel
          posExpenses={storeData.posExpenses || []}
          initialExpenseCategories={storeData.expenseCategories || []}
          currency={currencySymbol}
          canMutate={isFullAdmin}
          onRefreshStore={() => void refreshStore({ force: true })}
          showToast={(title, sub) => showToast(sub ? `${title}: ${sub}` : title, sub === 'error' ? 'error' : 'success')}
        />
      )}
    </div>
  );
}
