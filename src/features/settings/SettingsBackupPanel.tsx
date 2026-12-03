'use client';

import React from 'react';
import { Download, Upload } from 'lucide-react';
import DesktopBackupKeyCard from '@/components/admin/DesktopBackupKeyCard';
import AuditLogsViewer from '@/components/admin/AuditLogsViewer';
import PreLaunchResetSafeguard from '@/components/admin/PreLaunchResetSafeguard';
import type { AdminRole, DatabaseSchema } from '@/types/store';

interface SettingsBackupPanelProps {
  storeData: DatabaseSchema;
  adminToken: string;
  currentRole: AdminRole;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function SettingsBackupPanel({
  storeData,
  adminToken,
  currentRole,
  updateStorePayload,
  refreshStore,
  showToast,
}: SettingsBackupPanelProps) {
  const handleExportBackupJson = async () => {
    const dateStr = new Date().toISOString().split('T')[0];
    try {
      const headers: Record<string, string> = {};
      if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
      const res = await fetch('/api/admin/backup', { headers, cache: 'no-store' });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', `hafsa-roastery-backup-${dateStr}.json`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        showToast('تم تحميل النسخة الاحتياطية الكاملة والشاملة للنظام');
        return;
      }
    } catch {
      // Fallback to client snapshot
    }
    const blob = new Blob([JSON.stringify(storeData, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `store-backup-${dateStr}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('تم تحميل النسخة الاحتياطية الكاملة للنظام');
  };

  const handleImportBackupJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        const candidate = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
        if (!candidate.products || !candidate.categories || !candidate.settings) {
          showToast('ملف النسخة الاحتياطية غير صالح');
          return;
        }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
        const res = await fetch('/api/admin/backup', {
          method: 'POST',
          headers,
          body: JSON.stringify(parsed),
        });
        if (res.ok) {
          await refreshStore();
          showToast('تمت استعادة النسخة الاحتياطية الكاملة للنظام بنجاح');
          return;
        }
        await updateStorePayload(
          {
            settings: candidate.settings,
            categories: candidate.categories,
            products: candidate.products,
            shippingRates: candidate.shippingRates || storeData.shippingRates || [],
            coupons: candidate.coupons || storeData.coupons || [],
          },
          'تمت استعادة النسخة الاحتياطية للنظام بنجاح'
        );
      } catch {
        showToast('تعذر قراءة ملف JSON');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E8E0D5] space-y-4">
        <div className="border-b border-[#E8E0D5] pb-3">
          <h3 className="text-base font-bold text-[#231710]">
            النسخ الاحتياطي واستعادة قاعدة البيانات
          </h3>
          <p className="text-xs text-[#6B5644] mt-0.5 leading-relaxed">
            تحميل نسخة احتياطية شاملة لكافة المنتجات والأقسام والطلبات والإعدادات أو استعادتها في أي وقت.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleExportBackupJson}
            className="w-full bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>تحميل نسخة احتياطية كاملة</span>
          </button>

          <label className="w-full bg-white hover:bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] text-xs font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer">
            <Upload className="w-4 h-4 text-[#6B5644]" />
            <span>استيراد واستعادة نسخة احتياطية</span>
            <input type="file" accept=".json,application/json" onChange={handleImportBackupJson} className="hidden" />
          </label>
        </div>
      </div>

      {currentRole === 'super_admin' && (
        <PreLaunchResetSafeguard
          adminToken={adminToken}
          isSuperAdmin={true}
          onResetComplete={() => {
            refreshStore({ force: true });
          }}
        />
      )}

      {currentRole === 'super_admin' && <DesktopBackupKeyCard adminToken={adminToken} />}

      <AuditLogsViewer adminToken={adminToken} initialLogs={storeData?.auditLogs || []} />
    </div>
  );
}
