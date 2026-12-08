'use client';

import React, { useMemo, useState } from 'react';
import { Clock, Landmark, TrendingUp, Truck, Wallet } from 'lucide-react';
import type {
  AdminRole,
  DatabaseSchema,
  Order,
  Product,
  StoreSettings,
  SupplyInvoice,
} from '@/types/store';
import { buildUrlWithParams, useBrowserUrlSync } from '@/lib/url-sync';
import type { AdminTab } from '@/features/admin/admin.constants';
import TreasuryAndLedgersModule from '@/components/admin/TreasuryAndLedgersModule';
import OwnerProfitSummaryPanel from './OwnerProfitSummaryPanel';
import AccountingExpensesHubPanel from './AccountingExpensesHubPanel';
import AccountingSuppliersAndCreditPanel from './AccountingSuppliersAndCreditPanel';
import AccountingShiftsArchivePanel from './AccountingShiftsArchivePanel';

export type AccountingHubSection =
  | 'profit'
  | 'treasury'
  | 'expenses'
  | 'suppliers_credit'
  | 'shifts';

export interface AccountingHubWorkspaceProps {
  storeData: DatabaseSchema;
  settings: StoreSettings;
  orders: Order[];
  products: Product[];
  currencySymbol: string;
  isFullAdmin: boolean;
  currentRole: AdminRole;
  effectiveSupplyInvoices: SupplyInvoice[];
  onSelectTab: (tab: AdminTab, extraParams?: Record<string, string | null>) => void;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

function resolveSectionFromUrl(hub: string | null, subtab: string | null): AccountingHubSection {
  if (hub === 'treasury' || subtab === 'treasury_ledgers') return 'treasury';
  if (hub === 'expenses' || subtab === 'expenses') return 'expenses';
  if (
    hub === 'suppliers_credit' ||
    subtab === 'suppliers_ledger' ||
    subtab === 'supply'
  ) {
    return 'suppliers_credit';
  }
  if (hub === 'shifts' || subtab === 'shifts') return 'shifts';
  return 'profit';
}

export default function AccountingHubWorkspace({
  storeData,
  settings,
  orders,
  products,
  currencySymbol,
  isFullAdmin,
  currentRole,
  effectiveSupplyInvoices,
  onSelectTab,
  refreshStore,
  showToast,
}: AccountingHubWorkspaceProps) {
  const [section, setSection] = useState<AccountingHubSection>(() => {
    if (typeof window === 'undefined') return 'profit';
    const sp = new URLSearchParams(window.location.search);
    return resolveSectionFromUrl(sp.get('hub'), sp.get('subtab'));
  });

  useBrowserUrlSync((params) => {
    setSection(resolveSectionFromUrl(params.get('hub'), params.get('subtab')));
  });

  // Round 1 A4: Accountant & Admin can record vouchers, expenses, supplier payments, and debt collections;
  // Period Lock, Deletions, and Reversals stay strictly Manager-only (`isFullAdmin`).
  const canRecordAccounting = isFullAdmin || currentRole === 'accountant';

  const unpaidSuppliersCount = useMemo(() => {
    const names = new Set<string>();
    for (const inv of effectiveSupplyInvoices) {
      if (inv.status !== 'approved') continue;
      const rem =
        typeof inv.remainingAmount === 'number'
          ? inv.remainingAmount
          : Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0) - (inv.returnedAmount || 0));
      if (rem > 0.01) names.add(inv.supplierId || inv.supplierName);
    }
    return names.size;
  }, [effectiveSupplyInvoices]);

  const navigateSection = (next: AccountingHubSection) => {
    setSection(next);
    onSelectTab('accounting_portal', {
      hub: next === 'profit' ? null : next,
      subtab: null,
    });
  };

  const navTabs: Array<{
    id: AccountingHubSection;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'profit',
      label: 'ملخص الأرباح والدخل',
      icon: <TrendingUp className="w-4 h-4" />,
    },
    {
      id: 'treasury',
      label: 'الخزينة والحسابات',
      icon: <Landmark className="w-4 h-4" />,
    },
    {
      id: 'expenses',
      label: 'المصروفات وبنودها',
      icon: <Wallet className="w-4 h-4" />,
    },
    {
      id: 'suppliers_credit',
      label: 'حسابات الموردين والذمم',
      icon: <Truck className="w-4 h-4" />,
      badge: unpaidSuppliersCount > 0 ? unpaidSuppliersCount : undefined,
    },
    {
      id: 'shifts',
      label: 'سجل الورديات وتقارير الإغلاق',
      icon: <Clock className="w-4 h-4" />,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Clean 5-Pillar Practical Owner Accounting Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-2 flex flex-wrap items-center gap-1.5 shadow-xs font-cairo">
        {navTabs.map((tab) => {
          const isActive = section === tab.id;
          return (
            <a
              key={tab.id}
              href={buildUrlWithParams('/admin', {
                tab: 'accounting_portal',
                hub: tab.id === 'profit' ? null : tab.id,
              })}
              onClick={(e) => {
                e.preventDefault();
                navigateSection(tab.id);
              }}
              className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                isActive
                  ? 'bg-[#231710] text-white shadow-xs'
                  : 'text-[#6B5644] hover:text-[#231710] hover:bg-[#FAF6F0]'
              }`}
            >
              <span className={isActive ? 'text-[#D4AF37]' : ''}>{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                    isActive
                      ? 'bg-[#D4AF37] text-[#231710]'
                      : 'bg-amber-50 text-amber-900 border border-amber-200'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </a>
          );
        })}
      </div>

      {section === 'profit' && (
        <OwnerProfitSummaryPanel
          storeData={storeData}
          orders={orders}
          products={products}
          supplyInvoices={effectiveSupplyInvoices}
          currency={currencySymbol}
          onNavigateSection={navigateSection}
          onRefreshStore={refreshStore}
        />
      )}

      {section === 'treasury' && (
        <TreasuryAndLedgersModule
          treasuryOnly
          readOnly={!canRecordAccounting}
          canAdminister={isFullAdmin}
          supplyInvoices={effectiveSupplyInvoices}
          onRefreshStore={() => void refreshStore({ force: true })}
        />
      )}

      {section === 'expenses' && (
        <AccountingExpensesHubPanel
          posExpenses={storeData.posExpenses || []}
          posShifts={storeData.posShifts || []}
          settings={settings}
          initialExpenseCategories={storeData.expenseCategories || []}
          currency={currencySymbol}
          canRecord={canRecordAccounting}
          canAdminister={isFullAdmin}
          onRefreshStore={() => void refreshStore({ force: true })}
          showToast={(title, sub) =>
            showToast(sub ? `${title}: ${sub}` : title, sub === 'error' ? 'error' : 'success')
          }
        />
      )}

      {section === 'suppliers_credit' && (
        <AccountingSuppliersAndCreditPanel
          supplyInvoices={effectiveSupplyInvoices}
          settings={settings}
          currency={currencySymbol}
          canRecord={canRecordAccounting}
          canAdminister={isFullAdmin}
          onRefreshStore={() => void refreshStore({ force: true })}
          showToast={showToast}
        />
      )}

      {section === 'shifts' && (
        <AccountingShiftsArchivePanel
          posShifts={storeData.posShifts || []}
          posExpenses={storeData.posExpenses || []}
          settings={settings}
          currency={currencySymbol}
          showProfit={isFullAdmin || currentRole === 'accountant'}
        />
      )}
    </div>
  );
}
