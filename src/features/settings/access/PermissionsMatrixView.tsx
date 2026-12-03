'use client';

import React from 'react';
import {
  CheckCircle2,
  Crown,
  LayoutDashboard,
  Lock,
  Plus,
  Unlock,
} from 'lucide-react';
import type {
  AdminPermissionId,
  CustomRoleDefinition,
  NonAdminStaffRole,
  RolePermissionsConfig,
} from '@/types/store';
import { ALL_DASHBOARD_PERMISSIONS, DASHBOARD_PERMISSION_META } from '@/lib/permissions';
import {
  BUILTIN_EDITABLE_ROLES,
  CUSTOM_ROLE_COLORS,
  MatrixColumn,
  PermissionsWorkspaceTab,
  StaffStatsSummary,
} from './access.constants';

interface PermissionsMatrixViewProps {
  localConfig: RolePermissionsConfig;
  localCustomRoles: CustomRoleDefinition[];
  activeBuiltInMatrixRole: 'all' | NonAdminStaffRole | null;
  activeCustomRole: CustomRoleDefinition | null;
  staffStats: StaffStatsSummary;
  matrixColumns: MatrixColumn[];
  filteredPermissions: typeof DASHBOARD_PERMISSION_META;
  hasUnsavedChanges: boolean;
  isSavingPermissions: boolean;
  selectWorkspaceTab: (tabId: PermissionsWorkspaceTab) => void;
  onOpenCreateRoleModal: () => void;
  onGrantAllBuiltIn: (role: NonAdminStaffRole) => void;
  onResetBuiltInToDefault: (role: NonAdminStaffRole) => void;
  onGrantAllCustom: (customId: string) => void;
  onClearAllCustom: (customId: string) => void;
  onToggleBuiltInPermission: (role: NonAdminStaffRole, permId: AdminPermissionId) => void;
  onToggleCustomRolePermission: (customId: string, permId: AdminPermissionId) => void;
  onRevertUnsavedMatrix: () => void;
  onSaveAllMatrix: () => void;
}

export default function PermissionsMatrixView({
  localConfig,
  localCustomRoles,
  activeBuiltInMatrixRole,
  activeCustomRole,
  staffStats,
  matrixColumns,
  filteredPermissions,
  hasUnsavedChanges,
  isSavingPermissions,
  selectWorkspaceTab,
  onOpenCreateRoleModal,
  onGrantAllBuiltIn,
  onResetBuiltInToDefault,
  onGrantAllCustom,
  onClearAllCustom,
  onToggleBuiltInPermission,
  onToggleCustomRolePermission,
  onRevertUnsavedMatrix,
  onSaveAllMatrix,
}: PermissionsMatrixViewProps) {
  return (
    <div className="space-y-4">
      {/* Dynamic Role Summary Strip */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5 tabular-nums">
        <div className="rounded-xl border border-[#E8E0D5] bg-[#FAF6F0]/55 p-3 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#231710]">
            <span className="inline-flex items-center gap-1">
              <Crown className="w-3.5 h-3.5 text-[#9A6836]" />
              المدير العام
            </span>
            <span className="text-emerald-700">
              {ALL_DASHBOARD_PERMISSIONS.length}/{ALL_DASHBOARD_PERMISSIONS.length}
            </span>
          </div>
          <span className="text-[11px] text-[#6B5A4E] block">صلاحية كاملة دائمة</span>
        </div>

        {BUILTIN_EDITABLE_ROLES.map((r) => {
          const Icon = r.icon;
          const count = (localConfig[r.id] || []).length;
          const isFocused = activeBuiltInMatrixRole === r.id;
          return (
            <div
              key={r.id}
              className={`rounded-xl border p-3 space-y-1.5 ${
                isFocused ? 'border-[#231710] bg-[#FAF6F0]' : 'border-[#E8E0D5] bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold text-[#231710]">
                <button
                  type="button"
                  onClick={() => selectWorkspaceTab(`matrix_${r.id}` as PermissionsWorkspaceTab)}
                  className="inline-flex items-center gap-1 hover:text-[#9A6836] cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 text-[#9A6836]" />
                  <span>{r.title}</span>
                </button>
                <span className="font-black">
                  {count}/{ALL_DASHBOARD_PERMISSIONS.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onGrantAllBuiltIn(r.id)}
                  className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                >
                  منح الكل
                </button>
                <button
                  type="button"
                  onClick={() => onResetBuiltInToDefault(r.id)}
                  className="px-2 py-0.5 rounded-md bg-[#FAF6F0] hover:bg-[#F2ECE2] text-[#4A3728] border border-[#E8E0D5] text-[10px] font-bold cursor-pointer"
                >
                  افتراضي
                </button>
              </div>
            </div>
          );
        })}

        {localCustomRoles.map((cr) => {
          const col = CUSTOM_ROLE_COLORS[cr.color || 'purple'];
          const isFocused = activeCustomRole?.id === cr.id;
          const membersCount = staffStats.customCounts[cr.id] || 0;
          return (
            <div
              key={cr.id}
              className={`rounded-xl border p-3 space-y-1.5 ${
                isFocused ? 'border-[#231710] bg-[#FAF6F0]' : 'border-[#E8E0D5] bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-[#231710]">
                <button
                  type="button"
                  onClick={() => selectWorkspaceTab(`custom:${cr.id}`)}
                  className="inline-flex items-center gap-1.5 hover:text-[#9A6836] min-w-0 cursor-pointer"
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${col.dotClass}`} />
                  <span className="truncate">{cr.name}</span>
                </button>
                <span className="font-black shrink-0">
                  {cr.permissions.length}/{ALL_DASHBOARD_PERMISSIONS.length}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onGrantAllCustom(cr.id)}
                    className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                  >
                    منح الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => onClearAllCustom(cr.id)}
                    className="px-2 py-0.5 rounded-md bg-[#FAF6F0] hover:bg-rose-50 text-[#6B5A4E] hover:text-rose-700 border border-[#E8E0D5] text-[10px] font-bold cursor-pointer"
                  >
                    تفريغ
                  </button>
                </div>
                <span className="text-[10px] text-[#8A735E]">{membersCount} عضو</span>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onOpenCreateRoleModal}
          className="rounded-xl border border-dashed border-[#C88A4B]/70 bg-[#FAF6F0]/45 hover:bg-[#FAF6F0] p-3 flex flex-col items-center justify-center gap-1 text-xs font-bold text-[#9A6836] transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة دور وظيفي جديد</span>
        </button>
      </div>

      {/* Clean Interactive Permissions Matrix Table */}
      <div className="ds-table-wrap">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr>
                <th>الصفحة / الصلاحية والوصف</th>
                <th>التصنيف</th>
                <th className="!text-center">المدير العام</th>
                {matrixColumns.map((col) => (
                  <th key={col.key} className="!text-center">
                    <span
                      className={
                        col.kind === 'custom' && col.badgeClass
                          ? `inline-block px-2 py-0.5 rounded-md border ${col.badgeClass}`
                          : ''
                      }
                    >
                      {col.title}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredPermissions.map((perm) => (
                <tr key={perm.id}>
                  <td>
                    <div className="flex items-start gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-[#FAF6F0] border border-[#E8E0D5] flex items-center justify-center shrink-0 mt-0.5">
                        <LayoutDashboard className="w-3.5 h-3.5 text-[#9A6836]" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-[#231710]">{perm.label}</div>
                        <div className="text-[11px] text-[#6B5A4E] line-clamp-1">
                          {perm.description}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td>
                    <span className="px-2 py-0.5 rounded-md bg-[#FAF6F0] text-[#4A3728] border border-[#E8E0D5] text-[11px] font-bold whitespace-nowrap">
                      {perm.badgeCategory}
                    </span>
                  </td>

                  <td className="text-center">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] text-[11px] font-bold">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      <span>دائماً</span>
                    </span>
                  </td>

                  {matrixColumns.map((col) => {
                    const isGranted = col.permissions.includes(perm.id);
                    return (
                      <td key={col.key} className="text-center">
                        <button
                          type="button"
                          onClick={() =>
                            col.kind === 'builtin'
                              ? onToggleBuiltInPermission(col.id as NonAdminStaffRole, perm.id)
                              : onToggleCustomRolePermission(col.id, perm.id)
                          }
                          className={`min-h-[30px] inline-flex items-center justify-center gap-1 px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                            isGranted
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-[#FAF6F0] text-[#6B5A4E] border-[#E8E0D5] hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                          }`}
                        >
                          {isGranted ? (
                            <>
                              <Unlock className="w-3 h-3 text-emerald-600" />
                              <span>مفعّلة</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3 text-[#8A735E]" />
                              <span>محجوبة</span>
                            </>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Clean Inline Unsaved Changes Bar */}
      {hasUnsavedChanges && (
        <div className="rounded-2xl bg-[#FAF6F0] border-2 border-[#D4AF37]/70 text-[#231710] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <span className="text-xs font-extrabold">
            يوجد تعديلات غير محفوظة في مصفوفة الأدوار والصلاحيات — اضغط «حفظ» للتطبيق الفوري
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSavingPermissions}
              onClick={onRevertUnsavedMatrix}
              className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#EFE6D8] border border-[#E8E0D5] text-[#231710] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              تراجع
            </button>
            <button
              type="button"
              disabled={isSavingPermissions}
              onClick={onSaveAllMatrix}
              className="px-5 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-[#FAF6F0] text-xs font-black cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            >
              {isSavingPermissions ? 'جاري الحفظ...' : 'حفظ وتطبيق الآن'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
