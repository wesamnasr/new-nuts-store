'use client';

import React from 'react';
import {
  Database,
  KeyRound,
  PanelRightClose,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type { CustomRoleDefinition, RolePermissionsConfig } from '@/types/store';
import { ALL_DASHBOARD_PERMISSIONS } from '@/lib/permissions';
import { buildUrlWithParams } from '@/lib/url-sync';
import {
  BUILTIN_EDITABLE_ROLES,
  CUSTOM_ROLE_COLORS,
  DbHealthInfo,
  PermissionsWorkspaceTab,
} from './access.constants';

interface AccessDirectorySidebarProps {
  activeTab: PermissionsWorkspaceTab;
  staffCount: number;
  localConfig: RolePermissionsConfig;
  localCustomRoles: CustomRoleDefinition[];
  dbHealth: DbHealthInfo | null;
  selectWorkspaceTab: (tabId: PermissionsWorkspaceTab) => void;
  onCloseDirectory: () => void;
  onOpenCreateRoleModal: () => void;
  onOpenCreateStaffModal: () => void;
  onRequestDeleteRole: (role: CustomRoleDefinition) => void;
}

export default function AccessDirectorySidebar({
  activeTab,
  staffCount,
  localConfig,
  localCustomRoles,
  dbHealth,
  selectWorkspaceTab,
  onCloseDirectory,
  onOpenCreateRoleModal,
  onOpenCreateStaffModal,
  onRequestDeleteRole,
}: AccessDirectorySidebarProps) {
  return (
    <aside className="w-full lg:w-[225px] xl:w-[235px] shrink-0 lg:sticky lg:top-16 lg:self-start lg:h-[calc(100vh-84px)] lg:max-h-[calc(100vh-84px)] overflow-hidden lg:rounded-r-2xl bg-[#FAF6F0]/80 border-b lg:border-b-0 lg:border-l border-[#E8E0D5] flex flex-col justify-between">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="shrink-0 px-3.5 py-2.5 border-b border-[#E8E0D5] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound className="w-4 h-4 text-[#9A6836] shrink-0" />
            <span className="text-xs font-black text-[#231710] truncate">الأمان والصلاحيات</span>
          </div>
          <button
            type="button"
            onClick={onCloseDirectory}
            title="طي القائمة لتوسيع الجدول"
            className="p-1.5 rounded-lg text-[#6B5A4E] hover:text-[#231710] hover:bg-white border border-transparent hover:border-[#E8E0D5] transition cursor-pointer"
          >
            <PanelRightClose className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 min-h-0 p-2.5 space-y-3 overflow-y-auto">
          {/* GROUP 1: STAFF ACCOUNTS */}
          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[11px] font-black text-[#8A735E]">
              طاقم العمل والحسابات
            </div>
            <a
              href={buildUrlWithParams('/admin', { tab: 'permissions', subtab: null })}
              onClick={(e) => {
                e.preventDefault();
                selectWorkspaceTab('staff');
              }}
              className={`min-h-[34px] w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                activeTab === 'staff'
                  ? 'bg-[#231710] text-white font-bold shadow-subtle'
                  : 'text-[#231710] hover:bg-white font-medium'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Users
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeTab === 'staff' ? 'text-[#D4AF37]' : 'text-[#8A735E]'
                  }`}
                />
                <span className="truncate">دليل حسابات الموظفين</span>
              </span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0 ${
                  activeTab === 'staff'
                    ? 'bg-white/15 text-white'
                    : 'bg-white text-[#6B5A4E] border border-[#E8E0D5]'
                }`}
              >
                {staffCount}
              </span>
            </a>
          </div>

          {/* GROUP 2: DYNAMIC PERMISSIONS MATRIX & ROLES */}
          <div className="space-y-0.5">
            <div className="px-2 py-1 flex items-center justify-between gap-1">
              <span className="text-[11px] font-black text-[#8A735E]">
                مصفوفة الصلاحيات والأدوار
              </span>
              <button
                type="button"
                onClick={onOpenCreateRoleModal}
                title="إنشاء دور وظيفي جديد بصلاحيات مخصصة"
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white hover:bg-[#231710] text-[#9A6836] hover:text-white border border-[#E8E0D5] text-[10px] font-black transition cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>دور جديد</span>
              </button>
            </div>

            <a
              href={buildUrlWithParams('/admin', { tab: 'permissions', subtab: 'matrix_all' })}
              onClick={(e) => {
                e.preventDefault();
                selectWorkspaceTab('matrix_all');
              }}
              className={`min-h-[34px] w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                activeTab === 'matrix_all'
                  ? 'bg-[#231710] text-white font-bold shadow-subtle'
                  : 'text-[#231710] hover:bg-white font-medium'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <ShieldCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeTab === 'matrix_all' ? 'text-[#D4AF37]' : 'text-[#8A735E]'
                  }`}
                />
                <span className="truncate">مصفوفة كل الأدوار</span>
              </span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0 ${
                  activeTab === 'matrix_all'
                    ? 'bg-white/15 text-white'
                    : 'bg-white text-[#6B5A4E] border border-[#E8E0D5]'
                }`}
              >
                {ALL_DASHBOARD_PERMISSIONS.length}
              </span>
            </a>

            {BUILTIN_EDITABLE_ROLES.map((r) => {
              const Icon = r.icon;
              const tabId = `matrix_${r.id}` as PermissionsWorkspaceTab;
              const isActive = activeTab === tabId;
              const count = (localConfig[r.id] || []).length;
              return (
                <a
                  key={r.id}
                  href={buildUrlWithParams('/admin', { tab: 'permissions', subtab: tabId })}
                  onClick={(e) => {
                    e.preventDefault();
                    selectWorkspaceTab(tabId);
                  }}
                  className={`min-h-[34px] w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                    isActive
                      ? 'bg-[#231710] text-white font-bold shadow-subtle'
                      : 'text-[#231710] hover:bg-white font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-[#D4AF37]' : 'text-[#8A735E]'
                      }`}
                    />
                    <span className="truncate">صلاحيات {r.title}</span>
                  </span>
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0 ${
                      isActive
                        ? 'bg-white/15 text-white'
                        : 'bg-white text-[#6B5A4E] border border-[#E8E0D5]'
                    }`}
                  >
                    {count}/{ALL_DASHBOARD_PERMISSIONS.length}
                  </span>
                </a>
              );
            })}

            {localCustomRoles.length > 0 && (
              <div className="pt-1.5 mt-1.5 border-t border-[#E8E0D5]/80 space-y-0.5">
                <div className="px-2 py-0.5 text-[10px] font-bold text-[#9A6836]">
                  أدوار مخصصة ({localCustomRoles.length})
                </div>
                {localCustomRoles.map((cr) => {
                  const tabId = `custom:${cr.id}` as PermissionsWorkspaceTab;
                  const isActive = activeTab === tabId;
                  const col = CUSTOM_ROLE_COLORS[cr.color || 'purple'];
                  return (
                    <div
                      key={cr.id}
                      className={`group min-h-[34px] w-full flex items-center justify-between gap-1 px-2 py-1 rounded-xl text-xs transition ${
                        isActive
                          ? 'bg-[#231710] text-white font-bold shadow-subtle'
                          : 'text-[#231710] hover:bg-white font-medium'
                      }`}
                    >
                      <a
                        href={buildUrlWithParams('/admin', { tab: 'permissions', subtab: tabId })}
                        onClick={(e) => {
                          e.preventDefault();
                          selectWorkspaceTab(tabId);
                        }}
                        className="flex-1 flex items-center gap-2 min-w-0 py-0.5 cursor-pointer"
                      >
                        <span className={`w-2 h-2 rounded-full shrink-0 ${col.dotClass}`} />
                        <span className="truncate">{cr.name}</span>
                      </a>
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold tabular-nums ${
                            isActive
                              ? 'bg-white/15 text-white'
                              : 'bg-white text-[#6B5A4E] border border-[#E8E0D5]'
                          }`}
                        >
                          {cr.permissions.length}/{ALL_DASHBOARD_PERMISSIONS.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteRole(cr)}
                          title={`حذف الدور المخصص «${cr.name}»`}
                          className={`p-1 rounded-md opacity-70 group-hover:opacity-100 transition cursor-pointer ${
                            isActive
                              ? 'text-rose-300 hover:bg-white/15'
                              : 'text-rose-600 hover:bg-rose-50'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* GROUP 3: SYSTEM & DB HEALTH */}
          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[11px] font-black text-[#8A735E]">البنية والأمان</div>
            <a
              href={buildUrlWithParams('/admin', { tab: 'permissions', subtab: 'system_health' })}
              onClick={(e) => {
                e.preventDefault();
                selectWorkspaceTab('system_health');
              }}
              className={`min-h-[34px] w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                activeTab === 'system_health'
                  ? 'bg-[#231710] text-white font-bold shadow-subtle'
                  : 'text-[#231710] hover:bg-white font-medium'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Database
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeTab === 'system_health' ? 'text-[#D4AF37]' : 'text-[#8A735E]'
                  }`}
                />
                <span className="truncate">قاعدة البيانات والمزامنة</span>
              </span>
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  dbHealth?.connected === false ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
              />
            </a>
          </div>
        </nav>
      </div>

      <div className="shrink-0 p-2.5 border-t border-[#E8E0D5] bg-[#FAF6F0] space-y-1.5">
        <button
          type="button"
          onClick={onOpenCreateStaffModal}
          className="w-full min-h-[34px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white font-bold text-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>إضافة حساب موظف</span>
        </button>
        <button
          type="button"
          onClick={onOpenCreateRoleModal}
          className="w-full min-h-[34px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#F2EAE0] text-[#231710] border border-[#E8E0D5] font-bold text-xs transition cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#9A6836] shrink-0" />
          <span>إنشاء دور وظيفي جديد</span>
        </button>
      </div>
    </aside>
  );
}
