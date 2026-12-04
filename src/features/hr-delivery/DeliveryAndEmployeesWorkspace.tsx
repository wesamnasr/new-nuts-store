'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Truck, Users } from 'lucide-react';
import type { DeliveryCompany, EmployeeRecord } from '@/types/store';
import { buildUrlWithParams, updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import { fetchErpModulesSnapshot, saveErpCollection } from './erp-collections.api';
import DeliveryPartnersTab from './DeliveryPartnersTab';
import EmployeesPayrollTab from './EmployeesPayrollTab';

type HrDeliverySubTab = 'delivery_partners' | 'employees';

interface DeliveryAndEmployeesWorkspaceProps {
  currency: string;
  canMutate: boolean;
  onRefreshStore: () => void;
  showToast: (title: string, subtitle?: string) => void;
}

export default function DeliveryAndEmployeesWorkspace({
  currency,
  canMutate,
  onRefreshStore,
  showToast,
}: DeliveryAndEmployeesWorkspaceProps) {
  const [subTab, setSubTab] = useState<HrDeliverySubTab>('delivery_partners');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [deliveryCompanies, setDeliveryCompanies] = useState<DeliveryCompany[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);

  useBrowserUrlSync((params) => {
    const st = params.get('subtab');
    if (st === 'employees' || st === 'delivery_partners') {
      setSubTab(st);
    } else if (!st) {
      setSubTab('delivery_partners');
    }
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchErpModulesSnapshot();
      if (res.ok && res.data) {
        setDeliveryCompanies(res.data.deliveryCompanies);
        setEmployees(res.data.employees);
      } else if (res.error) {
        showToast('تعذر تحميل البيانات', res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveCompanies = async (
    next: DeliveryCompany[],
    successMsg: string
  ): Promise<boolean> => {
    if (!canMutate || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await saveErpCollection('deliveryCompanies', next);
      if (!res.ok) {
        showToast('تعذر حفظ شركاء التوصيل', res.error || 'error');
        return false;
      }
      setDeliveryCompanies(res.items || next);
      showToast(successMsg);
      onRefreshStore();
      return true;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleSaveEmployees = async (
    next: EmployeeRecord[],
    successMsg: string
  ): Promise<boolean> => {
    if (!canMutate || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await saveErpCollection('employees', next);
      if (!res.ok) {
        showToast('تعذر حفظ بيانات الموظفين', res.error || 'error');
        return false;
      }
      setEmployees(res.items || next);
      showToast(successMsg);
      onRefreshStore();
      return true;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const tabs: Array<{
    id: HrDeliverySubTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'delivery_partners',
      label: 'شركاء التوصيل',
      count: deliveryCompanies.length,
      icon: <Truck className="w-4 h-4" />,
    },
    {
      id: 'employees',
      label: 'الموظفين والرواتب',
      count: employees.length,
      icon: <Users className="w-4 h-4" />,
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-6 space-y-5">
      <div className="border-b border-[#E8E0D5] pb-4">
        <h2 className="font-cairo text-lg sm:text-xl font-bold text-[#231710]">
          شركاء التوصيل والموظفين
        </h2>
        <p className="text-xs text-[#6B5644] mt-0.5">
          إدارة شركات ومكاتب التوصيل ونسب العمولات، وتكويد الموظفين والرواتب الشهرية في تبويبين منفصلين.
        </p>
      </div>

      {/* Dedicated Separate Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-[#FAF6F0] p-1.5 rounded-xl border border-[#E8E0D5]">
        {tabs.map((tab) => {
          const isActive = subTab === tab.id;
          return (
            <a
              key={tab.id}
              href={buildUrlWithParams('/admin', {
                tab: 'hr_delivery',
                subtab: tab.id === 'delivery_partners' ? null : tab.id,
              })}
              onClick={(e) => {
                e.preventDefault();
                setSubTab(tab.id);
                updateUrlQueryParams({
                  tab: 'hr_delivery',
                  subtab: tab.id === 'delivery_partners' ? null : tab.id,
                });
              }}
              className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                isActive
                  ? 'bg-[#231710] text-white'
                  : 'text-[#6B5644] hover:text-[#231710] hover:bg-white/70'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] tabular-nums ${
                  isActive ? 'bg-white/15 text-white' : 'bg-white border border-[#E8E0D5] text-[#231710]'
                }`}
              >
                {tab.count}
              </span>
            </a>
          );
        })}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs font-bold text-[#6B5644]">
          جاري تحميل بيانات شركاء التوصيل والموظفين...
        </div>
      ) : subTab === 'delivery_partners' ? (
        <DeliveryPartnersTab
          deliveryCompanies={deliveryCompanies}
          canMutate={canMutate}
          saving={saving}
          onSaveCompanies={handleSaveCompanies}
          showToast={showToast}
        />
      ) : (
        <EmployeesPayrollTab
          employees={employees}
          currency={currency}
          canMutate={canMutate}
          saving={saving}
          onSaveEmployees={handleSaveEmployees}
          showToast={showToast}
        />
      )}
    </div>
  );
}
