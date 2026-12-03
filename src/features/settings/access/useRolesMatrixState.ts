'use client';

import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AdminPermissionId,
  CustomRoleDefinition,
  NonAdminStaffRole,
  RolePermissionsConfig,
} from '@/types/store';
import {
  ALL_DASHBOARD_PERMISSIONS,
  DASHBOARD_PERMISSION_META,
  DEFAULT_ROLE_PERMISSIONS,
} from '@/lib/permissions';
import {
  BUILTIN_EDITABLE_ROLES,
  CUSTOM_ROLE_COLORS,
  CUSTOM_ROLE_TEMPLATES,
  MatrixColumn,
  PermissionsWorkspaceTab,
} from './access.constants';

interface UseRolesMatrixStateParams {
  activeTab: PermissionsWorkspaceTab;
  rolePermissions: RolePermissionsConfig;
  customRoles: CustomRoleDefinition[];
  onSaveRolesAndPermissions: (
    updatedPermissions: RolePermissionsConfig,
    updatedCustomRoles: CustomRoleDefinition[],
    successMessage?: string
  ) => Promise<void>;
  selectWorkspaceTab: (tabId: PermissionsWorkspaceTab) => void;
  notify: (msg: string, type?: 'success' | 'error') => void;
  onAfterDeleteRole: (deletedRoleId: string) => Promise<void>;
}

export function useRolesMatrixState({
  activeTab,
  rolePermissions,
  customRoles,
  onSaveRolesAndPermissions,
  selectWorkspaceTab,
  notify,
  onAfterDeleteRole,
}: UseRolesMatrixStateParams) {
  const [localConfig, setLocalConfig] = useState<RolePermissionsConfig>(rolePermissions);
  const [localCustomRoles, setLocalCustomRoles] = useState<CustomRoleDefinition[]>(customRoles);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [permSearch, setPermSearch] = useState<string>('');

  const [showRoleModal, setShowRoleModal] = useState<boolean>(false);
  const [editingCustomRoleId, setEditingCustomRoleId] = useState<string | null>(null);
  const [roleFormName, setRoleFormName] = useState<string>('');
  const [roleFormDesc, setRoleFormDesc] = useState<string>('');
  const [roleFormBase, setRoleFormBase] = useState<NonAdminStaffRole>('accountant');
  const [roleFormColor, setRoleFormColor] =
    useState<NonNullable<CustomRoleDefinition['color']>>('purple');
  const [roleFormPerms, setRoleFormPerms] = useState<AdminPermissionId[]>([
    'overview',
    'orders',
    'products',
  ]);
  const [confirmDeleteRole, setConfirmDeleteRole] = useState<CustomRoleDefinition | null>(null);

  useEffect(() => {
    setLocalConfig(rolePermissions);
    setLocalCustomRoles(customRoles);
    setHasUnsavedChanges(false);
  }, [rolePermissions, customRoles]);

  const customRolesMap = useMemo(() => {
    const m = new Map<string, CustomRoleDefinition>();
    for (const r of localCustomRoles) m.set(r.id, r);
    return m;
  }, [localCustomRoles]);

  const openCreateRoleModal = () => {
    setEditingCustomRoleId(null);
    setRoleFormName('');
    setRoleFormDesc('');
    setRoleFormBase('accountant');
    setRoleFormColor('purple');
    setRoleFormPerms(['overview', 'orders', 'products']);
    setShowRoleModal(true);
  };

  const openEditRoleModal = (role: CustomRoleDefinition) => {
    setEditingCustomRoleId(role.id);
    setRoleFormName(role.name);
    setRoleFormDesc(role.description || '');
    setRoleFormBase(role.baseRole);
    setRoleFormColor(role.color || 'purple');
    setRoleFormPerms([...role.permissions]);
    setShowRoleModal(true);
  };

  const applyRoleTemplate = (tpl: (typeof CUSTOM_ROLE_TEMPLATES)[number]) => {
    setRoleFormName(tpl.name);
    setRoleFormDesc(tpl.description);
    setRoleFormBase(tpl.baseRole);
    setRoleFormColor(tpl.color);
    setRoleFormPerms([...tpl.permissions]);
  };

  const handleSaveCustomRoleModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = roleFormName.trim();
    if (cleanName.length < 2) {
      notify('يرجى إدخال اسم الدور الوظيفي (حرفان على الأقل)', 'error');
      return;
    }

    let nextCustomRoles: CustomRoleDefinition[];
    let targetRoleId: string;

    if (editingCustomRoleId) {
      targetRoleId = editingCustomRoleId;
      nextCustomRoles = localCustomRoles.map((r) =>
        r.id === editingCustomRoleId
          ? {
              ...r,
              name: cleanName,
              description: roleFormDesc.trim() || undefined,
              baseRole: roleFormBase,
              color: roleFormColor,
              permissions: [...roleFormPerms],
            }
          : r
      );
    } else {
      targetRoleId = `role-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const created: CustomRoleDefinition = {
        id: targetRoleId,
        name: cleanName,
        description: roleFormDesc.trim() || undefined,
        baseRole: roleFormBase,
        color: roleFormColor,
        permissions: [...roleFormPerms],
        createdAt: new Date().toISOString(),
      };
      nextCustomRoles = [...localCustomRoles, created];
    }

    setLocalCustomRoles(nextCustomRoles);
    setShowRoleModal(false);
    await onSaveRolesAndPermissions(
      localConfig,
      nextCustomRoles,
      editingCustomRoleId
        ? `تم تحديث الدور الوظيفي «${cleanName}» بنجاح`
        : `تم إنشاء الدور الوظيفي الجديد «${cleanName}» وإضافته للمصفوفة`
    );
    setHasUnsavedChanges(false);
    selectWorkspaceTab(`custom:${targetRoleId}`);
  };

  const handleConfirmDeleteCustomRole = async () => {
    if (!confirmDeleteRole) return;
    const deleted = confirmDeleteRole;
    const nextCustomRoles = localCustomRoles.filter((r) => r.id !== deleted.id);
    setLocalCustomRoles(nextCustomRoles);
    setConfirmDeleteRole(null);

    await onSaveRolesAndPermissions(
      localConfig,
      nextCustomRoles,
      `تم حذف الدور الوظيفي «${deleted.name}» وتحديث حسابات الأعضاء المرتبطة به`
    );
    setHasUnsavedChanges(false);
    if (activeTab === `custom:${deleted.id}`) {
      selectWorkspaceTab('matrix_all');
    }
    await onAfterDeleteRole(deleted.id);
  };

  const toggleBuiltInPermission = (role: NonAdminStaffRole, permId: AdminPermissionId) => {
    setLocalConfig((prev) => {
      const currentList = prev[role] || [];
      const exists = currentList.includes(permId);
      const nextList = exists
        ? currentList.filter((p) => p !== permId)
        : [...currentList, permId];
      return { ...prev, [role]: nextList };
    });
    setHasUnsavedChanges(true);
  };

  const toggleCustomRolePermission = (customId: string, permId: AdminPermissionId) => {
    setLocalCustomRoles((prev) =>
      prev.map((r) => {
        if (r.id !== customId) return r;
        const exists = r.permissions.includes(permId);
        return {
          ...r,
          permissions: exists
            ? r.permissions.filter((p) => p !== permId)
            : [...r.permissions, permId],
        };
      })
    );
    setHasUnsavedChanges(true);
  };

  const grantAllBuiltIn = (role: NonAdminStaffRole) => {
    setLocalConfig((prev) => ({ ...prev, [role]: [...ALL_DASHBOARD_PERMISSIONS] }));
    setHasUnsavedChanges(true);
  };

  const resetBuiltInToDefault = (role: NonAdminStaffRole) => {
    setLocalConfig((prev) => ({ ...prev, [role]: [...DEFAULT_ROLE_PERMISSIONS[role]] }));
    setHasUnsavedChanges(true);
  };

  const grantAllCustom = (customId: string) => {
    setLocalCustomRoles((prev) =>
      prev.map((r) =>
        r.id === customId ? { ...r, permissions: [...ALL_DASHBOARD_PERMISSIONS] } : r
      )
    );
    setHasUnsavedChanges(true);
  };

  const clearAllCustom = (customId: string) => {
    setLocalCustomRoles((prev) => prev.map((r) => (r.id === customId ? { ...r, permissions: [] } : r)));
    setHasUnsavedChanges(true);
  };

  const resetAllBuiltInToDefault = () => {
    setLocalConfig({
      supplier: [...DEFAULT_ROLE_PERMISSIONS.supplier],
      accountant: [...DEFAULT_ROLE_PERMISSIONS.accountant],
      cashier: [...DEFAULT_ROLE_PERMISSIONS.cashier],
    });
    setHasUnsavedChanges(true);
  };

  const revertUnsavedMatrix = () => {
    setLocalConfig(rolePermissions);
    setLocalCustomRoles(customRoles);
    setHasUnsavedChanges(false);
  };

  const handleSaveAllMatrix = async () => {
    await onSaveRolesAndPermissions(
      localConfig,
      localCustomRoles,
      'تم حفظ وتطبيق مصفوفة الصلاحيات والأدوار بنجاح'
    );
    setHasUnsavedChanges(false);
  };

  const isCustomRoleTab = activeTab.startsWith('custom:');
  const activeCustomRole = isCustomRoleTab
    ? localCustomRoles.find((r) => r.id === activeTab.slice('custom:'.length)) || null
    : null;
  const isMatrixView = activeTab.startsWith('matrix_') || Boolean(activeCustomRole);

  const activeBuiltInMatrixRole: 'all' | NonAdminStaffRole | null =
    activeTab === 'matrix_all'
      ? 'all'
      : activeTab === 'matrix_accountant'
        ? 'accountant'
        : activeTab === 'matrix_cashier'
          ? 'cashier'
          : activeTab === 'matrix_supplier'
            ? 'supplier'
            : null;

  const matrixColumns: MatrixColumn[] = useMemo(() => {
    if (activeCustomRole) {
      const colStyle = CUSTOM_ROLE_COLORS[activeCustomRole.color || 'purple'];
      return [
        {
          key: `custom:${activeCustomRole.id}`,
          kind: 'custom',
          id: activeCustomRole.id,
          title: activeCustomRole.name,
          permissions: activeCustomRole.permissions,
          badgeClass: colStyle.badgeClass,
        },
      ];
    }
    if (activeBuiltInMatrixRole && activeBuiltInMatrixRole !== 'all') {
      const meta = BUILTIN_EDITABLE_ROLES.find((r) => r.id === activeBuiltInMatrixRole)!;
      return [
        {
          key: meta.id,
          kind: 'builtin',
          id: meta.id,
          title: meta.title,
          permissions: localConfig[meta.id] || [],
        },
      ];
    }
    return [
      ...BUILTIN_EDITABLE_ROLES.map((r) => ({
        key: r.id,
        kind: 'builtin' as const,
        id: r.id,
        title: r.title,
        permissions: localConfig[r.id] || [],
      })),
      ...localCustomRoles.map((cr) => ({
        key: `custom:${cr.id}`,
        kind: 'custom' as const,
        id: cr.id,
        title: cr.name,
        permissions: cr.permissions,
        badgeClass: CUSTOM_ROLE_COLORS[cr.color || 'purple'].badgeClass,
      })),
    ];
  }, [activeCustomRole, activeBuiltInMatrixRole, localConfig, localCustomRoles]);

  const filteredPermissions = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return DASHBOARD_PERMISSION_META;
    return DASHBOARD_PERMISSION_META.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.badgeCategory.toLowerCase().includes(q)
    );
  }, [permSearch]);

  return {
    localConfig,
    localCustomRoles,
    customRolesMap,
    hasUnsavedChanges,
    permSearch,
    setPermSearch,
    showRoleModal,
    setShowRoleModal,
    editingCustomRoleId,
    roleFormName,
    setRoleFormName,
    roleFormDesc,
    setRoleFormDesc,
    roleFormBase,
    setRoleFormBase,
    roleFormColor,
    setRoleFormColor,
    roleFormPerms,
    setRoleFormPerms,
    confirmDeleteRole,
    setConfirmDeleteRole,
    openCreateRoleModal,
    openEditRoleModal,
    applyRoleTemplate,
    handleSaveCustomRoleModal,
    handleConfirmDeleteCustomRole,
    toggleBuiltInPermission,
    toggleCustomRolePermission,
    grantAllBuiltIn,
    resetBuiltInToDefault,
    grantAllCustom,
    clearAllCustom,
    resetAllBuiltInToDefault,
    revertUnsavedMatrix,
    handleSaveAllMatrix,
    activeCustomRole,
    isMatrixView,
    activeBuiltInMatrixRole,
    matrixColumns,
    filteredPermissions,
  };
}
