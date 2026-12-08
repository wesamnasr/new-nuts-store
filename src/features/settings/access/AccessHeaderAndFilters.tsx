'use client';

import React from 'react';
import {
  CheckCircle2,
  Edit3,
  PanelRightOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { CustomRoleDefinition, NonAdminStaffRole } from '@/types/store';
import {
  BUILTIN_EDITABLE_ROLES,
  PermissionsWorkspaceTab,
  StaffStatsSummary,
} from './access.constants';

interface AccessHeaderAndFiltersProps {
  activeTab: PermissionsWorkspaceTab;
  directoryOpen: boolean;
  setDirectoryOpen: (open: boolean) => void;
  staffCount: number;
  localCustomRoles: CustomRoleDefinition[];
  selectWorkspaceTab: (tabId: PermissionsWorkspaceTab) => void;
  currentHeaderInfo: { title: string; description: string };
  isMatrixView: boolean;
  hasUnsavedChanges: boolean;
  isSavingPermissions: boolean;
  loading: boolean;
  activeCustomRole: CustomRoleDefinition | null;
  activeBuiltInMatrixRole: 'all' | NonAdminStaffRole | null;
  feedback: { msg: string; type: 'success' | 'error' } | null;
  setFeedback: (fb: { msg: string; type: 'success' | 'error' } | null) => void;
  staffSearch: string;
  setStaffSearch: (val: string) => void;
  roleFilter: string;
  setRoleFilter: (val: string) => void;
  statusFilter: 'all' | 'active' | 'inactive';
  setStatusFilter: (val: 'all' | 'active' | 'inactive') => void;
  staffStats: StaffStatsSummary;
  permSearch: string;
  setPermSearch: (val: string) => void;
  onOpenCreateRoleModal: () => void;
  onOpenEditRoleModal: (role: CustomRoleDefinition) => void;
  onRequestDeleteRole: (role: CustomRoleDefinition) => void;
  onOpenCreateStaffModal: () => void;
  onLoadStaffAndHealth: () => void;
  onResetBuiltInToDefault: (role: NonAdminStaffRole) => void;
  onResetAllBuiltInToDefault: () => void;
  onSaveAllMatrix: () => void;
}

export default function AccessHeaderAndFilters({
  activeTab,
  directoryOpen,
  setDirectoryOpen,
  staffCount,
  localCustomRoles,
  selectWorkspaceTab,
  currentHeaderInfo,
  isMatrixView,
  hasUnsavedChanges,
  isSavingPermissions,
  loading,
  activeCustomRole,
  activeBuiltInMatrixRole,
  feedback,
  setFeedback,
  staffSearch,
  setStaffSearch,
  roleFilter,
  setRoleFilter,
  statusFilter,
  setStatusFilter,
  staffStats,
  permSearch,
  setPermSearch,
  onOpenCreateRoleModal,
  onOpenEditRoleModal,
  onRequestDeleteRole,
  onOpenCreateStaffModal,
  onLoadStaffAndHealth,
  onResetBuiltInToDefault,
  onResetAllBuiltInToDefault,
  onSaveAllMatrix,
}: AccessHeaderAndFiltersProps) {
  return (
    <>
      {/* HORIZONTAL PERMISSIONS & STAFF QUICK SWITCHER */}
      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {[
          { id: 'staff' as PermissionsWorkspaceTab, label: `حسابات الموظفين (${staffCount})` },
          { id: 'matrix_all' as PermissionsWorkspaceTab, label: 'مصفوفة الصلاحيات الشاملة' },
          ...BUILTIN_EDITABLE_ROLES.map((r) => ({
            id: `matrix_${r.id}` as PermissionsWorkspaceTab,
            label: `صلاحيات ${r.title}`,
          })),
          ...localCustomRoles.map((cr) => ({
            id: `custom:${cr.id}` as PermissionsWorkspaceTab,
            label: cr.name,
          })),
          { id: 'system_health' as PermissionsWorkspaceTab, label: 'قاعدة البيانات والمزامنة' },
        ].map((tabItem) => {
          const isActive = activeTab === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => selectWorkspaceTab(tabItem.id)}
              className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs whitespace-nowrap shrink-0 transition cursor-pointer border ${
                isActive
                  ? 'bg-blue-700 text-white border-blue-700 font-extrabold shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900 font-semibold'
              }`}
            >
              <span>{tabItem.label}</span>
            </button>
          );
        })}
      </div>

      {/* SINGLE SLIM CONTEXTUAL COMMAND BAR */}
      <header className="px-4 py-2.5 bg-white border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {!directoryOpen && (
            <button
              type="button"
              onClick={() => setDirectoryOpen(true)}
              title="إظهار فهرس الأمان والصلاحيات"
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer shrink-0"
            >
              <PanelRightOpen className="w-3.5 h-3.5 text-[#9A6836]" />
              <span>الفهرس</span>
            </button>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-[#231710] truncate">
                {currentHeaderInfo.title}
              </h2>
              {isMatrixView && hasUnsavedChanges && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                  تعديلات غير محفوظة
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#6B5A4E] truncate hidden sm:block">
              {currentHeaderInfo.description}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeTab === 'staff' && (
            <>
              <button
                type="button"
                onClick={onOpenCreateRoleModal}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#9A6836]" />
                <span>دور وظيفي جديد</span>
              </button>
              <button
                type="button"
                onClick={onLoadStaffAndHealth}
                disabled={loading}
                title="تحديث قائمة الحسابات"
                className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#9A6836] ${loading ? 'animate-spin' : ''}`}
                />
              </button>
              <button
                type="button"
                onClick={onOpenCreateStaffModal}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>موظف جديد</span>
              </button>
            </>
          )}

          {isMatrixView && (
            <>
              {activeCustomRole ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenEditRoleModal(activeCustomRole)}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#9A6836]" />
                    <span>تعديل بيانات الدور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteRole(activeCustomRole)}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold text-rose-700 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف الدور</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onOpenCreateRoleModal}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#9A6836]" />
                    <span>دور جديد</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      activeBuiltInMatrixRole && activeBuiltInMatrixRole !== 'all'
                        ? onResetBuiltInToDefault(activeBuiltInMatrixRole)
                        : onResetAllBuiltInToDefault()
                    }
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-xs font-bold text-[#231710] transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#6B5A4E]" />
                    <span>استعادة الافتراضي</span>
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={isSavingPermissions}
                onClick={onSaveAllMatrix}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isSavingPermissions
                    ? 'جاري الحفظ...'
                    : hasUnsavedChanges
                      ? 'حفظ التعديلات *'
                      : 'حفظ الصلاحيات'}
                </span>
              </button>
            </>
          )}

          {activeTab === 'system_health' && (
            <button
              type="button"
              onClick={onLoadStaffAndHealth}
              disabled={loading}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث الفحص</span>
            </button>
          )}
        </div>
      </header>

      {/* INLINE FEEDBACK BAR */}
      {feedback && (
        <div
          className={`px-4 py-2 border-b flex items-center justify-between gap-2 text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* CONTEXTUAL FILTER BAR (STAFF VIEW) */}
      {activeTab === 'staff' && (
        <div className="px-4 py-2 bg-[#FAF6F0]/55 border-b border-[#E8E0D5] flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#8A735E] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              placeholder="بحث باسم الموظف، اسم المستخدم، الدور، الهاتف، أو الملاحظات..."
              className="w-full min-h-[34px] ps-8 pe-3 py-1 rounded-lg border border-[#E8E0D5] bg-white text-xs font-medium text-[#231710] placeholder:text-[#8A735E] focus:outline-none focus:border-[#231710]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: 'all', label: `الكل (${staffStats.roleCounts.all || 0})` },
              { id: 'super_admin', label: `الأدمن (${staffStats.roleCounts.super_admin || 0})` },
              { id: 'admin', label: `مدير عام (${staffStats.roleCounts.admin || 0})` },
              { id: 'cashier', label: `الكاشير (${staffStats.roleCounts.cashier || 0})` },
              { id: 'accountant', label: `المحاسب (${staffStats.roleCounts.accountant || 0})` },
              { id: 'supplier', label: `المورد (${staffStats.roleCounts.supplier || 0})` },
              {
                id: 'delivery_rider',
                label: `المندوب (${staffStats.roleCounts.delivery_rider || 0})`,
              },
              ...localCustomRoles.map((cr) => ({
                id: `custom:${cr.id}`,
                label: `${cr.name} (${staffStats.customCounts[cr.id] || 0})`,
              })),
            ].map((rTab) => (
              <button
                key={rTab.id}
                type="button"
                onClick={() => setRoleFilter(rTab.id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer tabular-nums ${
                  roleFilter === rTab.id
                    ? 'bg-[#231710] text-white'
                    : 'bg-white text-[#6B5A4E] border border-[#E8E0D5] hover:text-[#231710]'
                }`}
              >
                {rTab.label}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="min-h-[34px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          >
            <option value="all">كل الحالات</option>
            <option value="active">نشط فقط</option>
            <option value="inactive">موقوف فقط</option>
          </select>
        </div>
      )}

      {/* CONTEXTUAL FILTER BAR (MATRIX VIEW) */}
      {isMatrixView && (
        <div className="px-4 py-2 bg-[#FAF6F0]/55 border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-3.5 h-3.5 text-[#8A735E] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={permSearch}
              onChange={(e) => setPermSearch(e.target.value)}
              placeholder="ابحث باسم الصفحة أو الصلاحية أو التصنيف..."
              className="w-full min-h-[34px] ps-8 pe-3 py-1 rounded-lg border border-[#E8E0D5] bg-white text-xs font-medium text-[#231710] placeholder:text-[#8A735E] focus:outline-none focus:border-[#231710]"
            />
          </div>

          <span className="text-[11px] font-medium text-[#6B5A4E]">
            اضغط على أي صلاحية لمنحها أو حجبها ثم اضغط «حفظ الصلاحيات» لتطبيقها فوراً
          </span>
        </div>
      )}
    </>
  );
}
