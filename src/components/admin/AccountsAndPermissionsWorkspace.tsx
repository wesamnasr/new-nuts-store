'use client';

import React, { useMemo, useRef, useState } from 'react';
import { updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import {
  AccountsAndPermissionsWorkspaceProps,
  BUILTIN_EDITABLE_ROLES,
  PermissionsWorkspaceTab,
  ROLE_META,
} from '@/features/settings/access/access.constants';
import { useRolesMatrixState } from '@/features/settings/access/useRolesMatrixState';
import { useStaffAccountsState } from '@/features/settings/access/useStaffAccountsState';
import AccessDirectorySidebar from '@/features/settings/access/AccessDirectorySidebar';
import AccessHeaderAndFilters from '@/features/settings/access/AccessHeaderAndFilters';
import StaffAccountsView from '@/features/settings/access/StaffAccountsView';
import PermissionsMatrixView from '@/features/settings/access/PermissionsMatrixView';
import SystemHealthView from '@/features/settings/access/SystemHealthView';
import CustomRoleModals from '@/features/settings/access/CustomRoleModals';
import StaffAccountModals from '@/features/settings/access/StaffAccountModals';

export default function AccountsAndPermissionsWorkspace({
  adminToken,
  rolePermissions,
  customRoles,
  isSavingPermissions,
  onSaveRolesAndPermissions,
  onNotify,
}: AccountsAndPermissionsWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<PermissionsWorkspaceTab>('staff');
  const [directoryOpen, setDirectoryOpen] = useState<boolean>(false);

  useBrowserUrlSync((params) => {
    const sub = params.get('subtab');
    if (
      sub === 'staff' ||
      sub === 'matrix_all' ||
      sub === 'matrix_accountant' ||
      sub === 'matrix_cashier' ||
      sub === 'matrix_supplier' ||
      sub === 'system_health'
    ) {
      setActiveTab(sub);
    } else if (sub && sub.startsWith('custom:')) {
      setActiveTab(sub as PermissionsWorkspaceTab);
    } else if (sub === 'accountant' || sub === 'cashier' || sub === 'supplier') {
      setActiveTab(`matrix_${sub}` as PermissionsWorkspaceTab);
    } else if (!sub) {
      setActiveTab('staff');
    }
  });

  const selectWorkspaceTab = (tabId: PermissionsWorkspaceTab) => {
    setActiveTab(tabId);
    updateUrlQueryParams({
      tab: 'permissions',
      subtab: tabId === 'staff' ? null : tabId,
    });
  };

  const notifyRef = useRef<(msg: string, type?: 'success' | 'error') => void>(() => {});
  const afterDeleteRoleRef = useRef<(deletedRoleId: string) => Promise<void>>(async () => {});

  const roles = useRolesMatrixState({
    activeTab,
    rolePermissions,
    customRoles,
    onSaveRolesAndPermissions,
    selectWorkspaceTab,
    notify: (msg, type) => notifyRef.current(msg, type),
    onAfterDeleteRole: (deletedId) => afterDeleteRoleRef.current(deletedId),
  });

  const staff = useStaffAccountsState({
    adminToken,
    customRolesMap: roles.customRolesMap,
    onNotify,
  });

  notifyRef.current = staff.notify;
  afterDeleteRoleRef.current = async (deletedRoleId: string) => {
    if (staff.roleFilter === `custom:${deletedRoleId}`) {
      staff.setRoleFilter('all');
    }
    await staff.loadStaffAndHealth();
  };

  const currentHeaderInfo = useMemo(() => {
    if (activeTab === 'staff') {
      return {
        title: 'دليل حسابات الموظفين والأدوار',
        description:
          'إضافة وحذف أعضاء الفريق، إسناد الأدوار الأساسية أو المخصصة، وتدوير كلمات المرور والإيقاف الفوري',
      };
    }
    if (activeTab === 'system_health') {
      return {
        title: 'حالة قاعدة البيانات والمزامنة العلائقية',
        description: 'فحص محرك التخزين وجداول النظام وسجلات الأمان والتشفير',
      };
    }
    if (roles.activeCustomRole) {
      const assignedCount = staff.staffStats.customCounts[roles.activeCustomRole.id] || 0;
      return {
        title: `صلاحيات الدور المخصص: ${roles.activeCustomRole.name}`,
        description:
          roles.activeCustomRole.description ||
          `دور مخصص (${assignedCount} عضو مرتبط) • المستوى الأساسي: ${ROLE_META[roles.activeCustomRole.baseRole].label}`,
      };
    }
    if (activeTab === 'matrix_accountant') {
      return {
        title: 'تخصيص صلاحيات دور المحاسب المالي',
        description: 'تحديد الصفحات المسموحة لحسابات المحاسبة والتدقيق المالي',
      };
    }
    if (activeTab === 'matrix_cashier') {
      return {
        title: 'تخصيص صلاحيات دور الكاشير',
        description: 'تحديد الصفحات المسموحة لحسابات نقطة البيع وتجهيز الطلبات',
      };
    }
    if (activeTab === 'matrix_supplier') {
      return {
        title: 'تخصيص صلاحيات دور المورد',
        description: 'تحديد الصفحات المسموحة لحسابات التوريد والمشتريات والمخزون',
      };
    }
    return {
      title: 'مصفوفة الصلاحيات الشاملة لكل الأدوار',
      description: `مقارنة وتعديل صلاحيات الأدوار الأساسية والأدوار المخصصة (${BUILTIN_EDITABLE_ROLES.length + roles.localCustomRoles.length} دور قابل للتخصيص)`,
    };
  }, [activeTab, roles.activeCustomRole, staff.staffStats.customCounts, roles.localCustomRoles.length]);

  return (
    <div className="animate-fade-in" dir="rtl">
      <section className="bg-white rounded-2xl border border-[#E8E0D5] overflow-x-clip flex flex-col lg:flex-row lg:items-start min-h-[calc(100vh-110px)]">
        {directoryOpen && (
          <AccessDirectorySidebar
            activeTab={activeTab}
            staffCount={staff.staffList.length}
            localConfig={roles.localConfig}
            localCustomRoles={roles.localCustomRoles}
            dbHealth={staff.dbHealth}
            selectWorkspaceTab={selectWorkspaceTab}
            onCloseDirectory={() => setDirectoryOpen(false)}
            onOpenCreateRoleModal={roles.openCreateRoleModal}
            onOpenCreateStaffModal={() => {
              selectWorkspaceTab('staff');
              staff.setShowCreateModal(true);
            }}
            onRequestDeleteRole={roles.setConfirmDeleteRole}
          />
        )}

        <div className="flex-1 min-w-0 w-full bg-white flex flex-col lg:rounded-l-2xl">
          <AccessHeaderAndFilters
            activeTab={activeTab}
            directoryOpen={directoryOpen}
            setDirectoryOpen={setDirectoryOpen}
            staffCount={staff.staffList.length}
            localCustomRoles={roles.localCustomRoles}
            selectWorkspaceTab={selectWorkspaceTab}
            currentHeaderInfo={currentHeaderInfo}
            isMatrixView={roles.isMatrixView}
            hasUnsavedChanges={roles.hasUnsavedChanges}
            isSavingPermissions={isSavingPermissions}
            loading={staff.loading}
            activeCustomRole={roles.activeCustomRole}
            activeBuiltInMatrixRole={roles.activeBuiltInMatrixRole}
            feedback={staff.feedback}
            setFeedback={staff.setFeedback}
            staffSearch={staff.staffSearch}
            setStaffSearch={staff.setStaffSearch}
            roleFilter={staff.roleFilter}
            setRoleFilter={staff.setRoleFilter}
            statusFilter={staff.statusFilter}
            setStatusFilter={staff.setStatusFilter}
            staffStats={staff.staffStats}
            permSearch={roles.permSearch}
            setPermSearch={roles.setPermSearch}
            onOpenCreateRoleModal={roles.openCreateRoleModal}
            onOpenEditRoleModal={roles.openEditRoleModal}
            onRequestDeleteRole={roles.setConfirmDeleteRole}
            onOpenCreateStaffModal={() => staff.setShowCreateModal(true)}
            onLoadStaffAndHealth={staff.loadStaffAndHealth}
            onResetBuiltInToDefault={roles.resetBuiltInToDefault}
            onResetAllBuiltInToDefault={roles.resetAllBuiltInToDefault}
            onSaveAllMatrix={roles.handleSaveAllMatrix}
          />

          <div className="flex-1 min-w-0 p-4 sm:p-5 bg-white space-y-4">
            {activeTab === 'staff' && (
              <StaffAccountsView
                staffCount={staff.staffList.length}
                staffStats={staff.staffStats}
                localCustomRolesCount={roles.localCustomRoles.length}
                loading={staff.loading}
                submitting={staff.submitting}
                filteredStaff={staff.filteredStaff}
                customRolesMap={roles.customRolesMap}
                selectWorkspaceTab={selectWorkspaceTab}
                onOpenEditModal={staff.openEditModal}
                onToggleActive={staff.handleToggleActive}
                onDeleteStaff={staff.handleDeleteStaff}
              />
            )}

            {roles.isMatrixView && (
              <PermissionsMatrixView
                localConfig={roles.localConfig}
                localCustomRoles={roles.localCustomRoles}
                activeBuiltInMatrixRole={roles.activeBuiltInMatrixRole}
                activeCustomRole={roles.activeCustomRole}
                staffStats={staff.staffStats}
                matrixColumns={roles.matrixColumns}
                filteredPermissions={roles.filteredPermissions}
                hasUnsavedChanges={roles.hasUnsavedChanges}
                isSavingPermissions={isSavingPermissions}
                selectWorkspaceTab={selectWorkspaceTab}
                onOpenCreateRoleModal={roles.openCreateRoleModal}
                onGrantAllBuiltIn={roles.grantAllBuiltIn}
                onResetBuiltInToDefault={roles.resetBuiltInToDefault}
                onGrantAllCustom={roles.grantAllCustom}
                onClearAllCustom={roles.clearAllCustom}
                onToggleBuiltInPermission={roles.toggleBuiltInPermission}
                onToggleCustomRolePermission={roles.toggleCustomRolePermission}
                onRevertUnsavedMatrix={roles.revertUnsavedMatrix}
                onSaveAllMatrix={roles.handleSaveAllMatrix}
              />
            )}

            {activeTab === 'system_health' && (
              <SystemHealthView dbHealth={staff.dbHealth} staffCount={staff.staffList.length} />
            )}
          </div>
        </div>
      </section>

      <CustomRoleModals
        showRoleModal={roles.showRoleModal}
        setShowRoleModal={roles.setShowRoleModal}
        editingCustomRoleId={roles.editingCustomRoleId}
        roleFormName={roles.roleFormName}
        setRoleFormName={roles.setRoleFormName}
        roleFormDesc={roles.roleFormDesc}
        setRoleFormDesc={roles.setRoleFormDesc}
        roleFormBase={roles.roleFormBase}
        setRoleFormBase={roles.setRoleFormBase}
        roleFormColor={roles.roleFormColor}
        setRoleFormColor={roles.setRoleFormColor}
        roleFormPerms={roles.roleFormPerms}
        setRoleFormPerms={roles.setRoleFormPerms}
        isSavingPermissions={isSavingPermissions}
        onApplyTemplate={roles.applyRoleTemplate}
        onSaveCustomRoleModal={roles.handleSaveCustomRoleModal}
        confirmDeleteRole={roles.confirmDeleteRole}
        setConfirmDeleteRole={roles.setConfirmDeleteRole}
        staffStats={staff.staffStats}
        onConfirmDeleteCustomRole={roles.handleConfirmDeleteCustomRole}
      />

      <StaffAccountModals
        localCustomRoles={roles.localCustomRoles}
        submitting={staff.submitting}
        showCreateModal={staff.showCreateModal}
        setShowCreateModal={staff.setShowCreateModal}
        newDisplayName={staff.newDisplayName}
        setNewDisplayName={staff.setNewDisplayName}
        newRoleChoice={staff.newRoleChoice}
        setNewRoleChoice={staff.setNewRoleChoice}
        newUsername={staff.newUsername}
        setNewUsername={staff.setNewUsername}
        newEmail={staff.newEmail}
        setNewEmail={staff.setNewEmail}
        newPassword={staff.newPassword}
        setNewPassword={staff.setNewPassword}
        newPhone={staff.newPhone}
        setNewPhone={staff.setNewPhone}
        newNotes={staff.newNotes}
        setNewNotes={staff.setNewNotes}
        onCreateStaff={staff.handleCreateStaff}
        editingAccount={staff.editingAccount}
        setEditingAccount={staff.setEditingAccount}
        editDisplayName={staff.editDisplayName}
        setEditDisplayName={staff.setEditDisplayName}
        editUsername={staff.editUsername}
        setEditUsername={staff.setEditUsername}
        editEmail={staff.editEmail}
        setEditEmail={staff.setEditEmail}
        editRoleChoice={staff.editRoleChoice}
        setEditRoleChoice={staff.setEditRoleChoice}
        editPassword={staff.editPassword}
        setEditPassword={staff.setEditPassword}
        editPhone={staff.editPhone}
        setEditPhone={staff.setEditPhone}
        editNotes={staff.editNotes}
        setEditNotes={staff.setEditNotes}
        onSaveEdit={staff.handleSaveEdit}
      />
    </div>
  );
}
