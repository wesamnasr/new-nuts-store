'use client';

import React, { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import DesktopBackupKeyCard from '@/components/admin/DesktopBackupKeyCard';
import AuditLogsViewer from '@/components/admin/AuditLogsViewer';
import PreLaunchResetSafeguard from '@/components/admin/PreLaunchResetSafeguard';
import type { AdminRole, DatabaseSchema } from '@/types/store';

interface SettingsBackupPanelProps {
  storeData: DatabaseSchema;
  adminToken: string;
  currentRole: AdminRole;
  isFullAdmin: boolean;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function SettingsBackupPanel({
  storeData,
  adminToken,
  currentRole,
  isFullAdmin,
  refreshStore,
  showToast,
}: SettingsBackupPanelProps) {
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const canManageSensitiveBackup =
    isFullAdmin || currentRole === 'super_admin' || currentRole === 'admin';

  const handleExportBackupJson = async () => {
    if (exporting) return;
    setExporting(true);
    const dateStr = new Date().toISOString().split('T')[0];
    try {
      const headers: Record<string, string> = {};
      if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
      let jsonText = '';
      try {
        const res = await fetch('/api/admin/backup', {
          headers,
          credentials: 'include',
          cache: 'no-store',
        });
        if (res.ok) {
          jsonText = await res.text();
        }
      } catch {
        // Fallback to client snapshot below
      }
      if (!jsonText) {
        jsonText = JSON.stringify(storeData, null, 2);
      }

      const desktopApi = (
        window as unknown as {
          mizanDesktop?: {
            isDesktop?: boolean;
            saveLocalBackup?: (
              json: string
            ) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string }>;
          };
        }
      ).mizanDesktop;

      if (desktopApi?.isDesktop && typeof desktopApi.saveLocalBackup === 'function') {
        const saved = await desktopApi.saveLocalBackup(jsonText);
        if (saved?.canceled) return;
        if (saved?.ok) {
          showToast(`تم حفظ النسخة الاحتياطية الكاملة في: ${saved.filePath || 'الجهاز'}`);
          return;
        }
      }

      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `hafsa-roastery-backup-${dateStr}.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast('تم تحميل النسخة الاحتياطية الكاملة والشاملة للنظام');
    } catch {
      showToast('تعذر تحميل النسخة الاحتياطية، يرجى المحاولة مرة أخرى', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImportBackupJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      setImporting(true);
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        const candidate = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
        if (!candidate.products || !candidate.categories || !candidate.settings) {
          showToast('ملف النسخة الاحتياطية غير صالح (ينقصه المنتجات أو الأقسام أو الإعدادات)', 'error');
          return;
        }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
        const res = await fetch('/api/admin/backup', {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify(parsed),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data?.error || 'تعذر استعادة النسخة الاحتياطية من الخادم', 'error');
          return;
        }
        await refreshStore({ force: true });
        showToast(data?.message || 'تمت استعادة النسخة الاحتياطية الكاملة للنظام بنجاح');
      } catch {
        showToast('تعذر قراءة ملف JSON — تأكد من اختيار ملف نسخة احتياطية سليم', 'error');
      } finally {
        setImporting(false);
        inputEl.value = '';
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
            disabled={exporting}
            onClick={() => void handleExportBackupJson()}
            className="w-full bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white text-xs font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'جاري تجهيز النسخة الاحتياطية...' : 'تحميل نسخة احتياطية كاملة'}</span>
          </button>

          <label
            className={`w-full bg-white hover:bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] text-xs font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer ${
              importing ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            <Upload className="w-4 h-4 text-[#6B5644]" />
            <span>{importing ? 'جاري الاستعادة...' : 'استيراد واستعادة نسخة احتياطية'}</span>
            <input
              type="file"
              accept=".json,application/json"
              disabled={importing}
              onChange={handleImportBackupJson}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {canManageSensitiveBackup && (
        <PreLaunchResetSafeguard
          adminToken={adminToken}
          isSuperAdmin={true}
          onResetComplete={() => {
            refreshStore({ force: true });
          }}
        />
      )}

      {canManageSensitiveBackup && <DesktopBackupKeyCard adminToken={adminToken} />}

      <AuditLogsViewer adminToken={adminToken} initialLogs={storeData?.auditLogs || []} />
    </div>
  );
}
