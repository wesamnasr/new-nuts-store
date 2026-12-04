'use client';

import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdminRole, CustomRoleDefinition, StaffAccountPublic } from '@/types/store';
import {
  DbHealthInfo,
  getAdminAuthHeaders,
  StaffStatsSummary,
} from './access.constants';
import {
  isAppOfflineNow,
  isLikelyOfflineError,
  markNetworkConnectivityState,
  OFFLINE_MIRROR_KEYS,
  readOfflineCache,
  writeOfflineCache,
} from '@/lib/offline-data-cache';

interface UseStaffAccountsStateParams {
  adminToken?: string;
  customRolesMap: Map<string, CustomRoleDefinition>;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

export function useStaffAccountsState({
  adminToken,
  customRolesMap,
  onNotify,
}: UseStaffAccountsStateParams) {
  const [staffList, setStaffList] = useState<StaffAccountPublic[]>([]);
  const [dbHealth, setDbHealth] = useState<DbHealthInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [staffSearch, setStaffSearch] = useState<string>('');
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newDisplayName, setNewDisplayName] = useState<string>('');
  const [newUsername, setNewUsername] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [newRoleChoice, setNewRoleChoice] = useState<string>('cashier');
  const [newPhone, setNewPhone] = useState<string>('');
  const [newNotes, setNewNotes] = useState<string>('');

  const [editingAccount, setEditingAccount] = useState<StaffAccountPublic | null>(null);
  const [editDisplayName, setEditDisplayName] = useState<string>('');
  const [editUsername, setEditUsername] = useState<string>('');
  const [editRoleChoice, setEditRoleChoice] = useState<string>('cashier');
  const [editPassword, setEditPassword] = useState<string>('');
  const [editPhone, setEditPhone] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');

  const notify = useCallback(
    (msg: string, type: 'success' | 'error' = 'success') => {
      setFeedback({ msg, type });
      if (onNotify) onNotify(msg, type);
      setTimeout(() => {
        setFeedback((curr) => (curr?.msg === msg ? null : curr));
      }, 4500);
    },
    [onNotify]
  );

  const loadStaffAndHealth = useCallback(async () => {
    setLoading(true);
    const loadCachedStaff = async () => {
      const cached = await readOfflineCache<{ staffAccounts?: StaffAccountPublic[]; dbHealth?: DbHealthInfo | null }>(
        OFFLINE_MIRROR_KEYS.STAFF_ACCOUNTS
      );
      if (cached) {
        if (Array.isArray(cached.staffAccounts)) setStaffList(cached.staffAccounts);
        if (cached.dbHealth !== undefined) setDbHealth(cached.dbHealth);
      }
    };
    if (isAppOfflineNow()) {
      await loadCachedStaff();
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/admin/staff', {
        headers: getAdminAuthHeaders(adminToken),
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        markNetworkConnectivityState(true);
        const list = Array.isArray(data.staffAccounts) ? data.staffAccounts : [];
        const health = data.dbHealth || null;
        setStaffList(list);
        setDbHealth(health);
        void writeOfflineCache(OFFLINE_MIRROR_KEYS.STAFF_ACCOUNTS, {
          staffAccounts: list,
          dbHealth: health,
        });
      } else {
        notify(data.error || 'تعذر تحميل حسابات الموظفين', 'error');
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        await loadCachedStaff();
      } else {
        notify('خطأ في الاتصال بالخادم أثناء جلب حسابات الموظفين', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, notify]);

  useEffect(() => {
    loadStaffAndHealth();
  }, [loadStaffAndHealth]);

  const staffStats: StaffStatsSummary = useMemo(() => {
    let activeCount = 0;
    let inactiveCount = 0;
    let primaryCount = 0;
    const roleCounts: Record<string, number> = {
      all: staffList.length,
      super_admin: 0,
      accountant: 0,
      cashier: 0,
      supplier: 0,
      delivery_rider: 0,
    };
    const customCounts: Record<string, number> = {};
    for (const acc of staffList) {
      if (acc.active !== false) activeCount += 1;
      else inactiveCount += 1;
      if (acc.isPrimary) primaryCount += 1;
      if (acc.customRoleId && customRolesMap.has(acc.customRoleId)) {
        customCounts[acc.customRoleId] = (customCounts[acc.customRoleId] || 0) + 1;
      } else {
        const r = acc.role === 'admin' ? 'super_admin' : acc.role;
        roleCounts[r] = (roleCounts[r] || 0) + 1;
      }
    }
    return { activeCount, inactiveCount, primaryCount, roleCounts, customCounts };
  }, [staffList, customRolesMap]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffList.filter((s) => {
      if (roleFilter.startsWith('custom:')) {
        const targetCustomId = roleFilter.slice('custom:'.length);
        if (s.customRoleId !== targetCustomId) return false;
      } else if (roleFilter !== 'all') {
        const normalizedRole = s.role === 'admin' ? 'super_admin' : s.role;
        if (s.customRoleId && customRolesMap.has(s.customRoleId)) return false;
        if (normalizedRole !== roleFilter) return false;
      }
      if (statusFilter === 'active' && s.active === false) return false;
      if (statusFilter === 'inactive' && s.active !== false) return false;
      if (q) {
        const customName = s.customRoleId ? customRolesMap.get(s.customRoleId)?.name || '' : '';
        const hit =
          (s.displayName || '').toLowerCase().includes(q) ||
          (s.username || '').toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (s.notes || '').toLowerCase().includes(q) ||
          customName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [staffList, roleFilter, statusFilter, staffSearch, customRolesMap]);

  const parseRoleChoice = (choice: string): { role: AdminRole; customRoleId: string } => {
    if (choice.startsWith('custom:')) {
      const cid = choice.slice('custom:'.length);
      const matched = customRolesMap.get(cid);
      return { role: matched?.baseRole || 'accountant', customRoleId: cid };
    }
    return { role: choice as AdminRole, customRoleId: '' };
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { role, customRoleId } = parseRoleChoice(newRoleChoice);
      const res = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: getAdminAuthHeaders(adminToken),
        body: JSON.stringify({
          displayName: newDisplayName.trim(),
          username: newUsername.trim(),
          password: newPassword,
          role,
          ...(customRoleId ? { customRoleId } : {}),
          phone: newPhone.trim() || undefined,
          notes: newNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify(data.error || 'تعذر إنشاء حساب الموظف', 'error');
        return;
      }
      notify(`تم إنشاء حساب الموظف «${data.account.displayName}» بنجاح`);
      setNewDisplayName('');
      setNewUsername('');
      setNewPassword('');
      setNewPhone('');
      setNewNotes('');
      setShowCreateModal(false);
      await loadStaffAndHealth();
    } catch {
      notify('حدث خطأ أثناء إنشاء حساب الموظف', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (acc: StaffAccountPublic) => {
    setEditingAccount(acc);
    setEditDisplayName(acc.displayName);
    setEditUsername(acc.username);
    setEditRoleChoice(
      acc.customRoleId && customRolesMap.has(acc.customRoleId)
        ? `custom:${acc.customRoleId}`
        : acc.role === 'admin'
          ? 'super_admin'
          : acc.role
    );
    setEditPassword('');
    setEditPhone(acc.phone || '');
    setEditNotes(acc.notes || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setSubmitting(true);
    try {
      const { role, customRoleId } = parseRoleChoice(editRoleChoice);
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: getAdminAuthHeaders(adminToken),
        body: JSON.stringify({
          id: editingAccount.id,
          displayName: editDisplayName.trim(),
          username: editUsername.trim(),
          role,
          customRoleId,
          password: editPassword.trim() || undefined,
          phone: editPhone.trim(),
          notes: editNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify(data.error || 'تعذر حفظ التعديلات', 'error');
        return;
      }
      if (data.rotatedToken) {
        sessionStorage.setItem('admin_token', data.rotatedToken);
        localStorage.setItem('admin_token', data.rotatedToken);
        try {
          const raw = localStorage.getItem('hafsa_admin_session_v1');
          const parsed = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            'hafsa_admin_session_v1',
            JSON.stringify({
              ...parsed,
              token: data.rotatedToken,
              username: data.account.username,
            })
          );
        } catch {}
      }
      notify(`تم تحديث بيانات حساب «${data.account.displayName}» بنجاح`);
      setEditingAccount(null);
      await loadStaffAndHealth();
    } catch {
      notify('حدث خطأ أثناء حفظ تعديلات الموظف', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (acc: StaffAccountPublic) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: getAdminAuthHeaders(adminToken),
        body: JSON.stringify({ id: acc.id, active: !acc.active }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify(data.error || 'تعذر تحديث حالة الحساب', 'error');
        return;
      }
      notify(
        data.account.active
          ? `تم تفعيل حساب «${acc.displayName}» بنجاح`
          : `تم إيقاف حساب «${acc.displayName}» وإلغاء جلسته النشطة فوراً`
      );
      await loadStaffAndHealth();
    } catch {
      notify('حدث خطأ أثناء تغيير حالة الحساب', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStaff = async (acc: StaffAccountPublic) => {
    if (acc.isPrimary) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/staff?id=${encodeURIComponent(acc.id)}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders(adminToken),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify(data.error || 'تعذر حذف الحساب', 'error');
        return;
      }
      notify(`تم حذف حساب الموظف «${acc.displayName}» نهائياً`);
      await loadStaffAndHealth();
    } catch {
      notify('حدث خطأ أثناء حذف حساب الموظف', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return {
    staffList,
    dbHealth,
    loading,
    submitting,
    roleFilter,
    setRoleFilter,
    statusFilter,
    setStatusFilter,
    staffSearch,
    setStaffSearch,
    feedback,
    setFeedback,
    notify,
    loadStaffAndHealth,
    staffStats,
    filteredStaff,
    showCreateModal,
    setShowCreateModal,
    newDisplayName,
    setNewDisplayName,
    newUsername,
    setNewUsername,
    newPassword,
    setNewPassword,
    newRoleChoice,
    setNewRoleChoice,
    newPhone,
    setNewPhone,
    newNotes,
    setNewNotes,
    editingAccount,
    setEditingAccount,
    editDisplayName,
    setEditDisplayName,
    editUsername,
    setEditUsername,
    editRoleChoice,
    setEditRoleChoice,
    editPassword,
    setEditPassword,
    editPhone,
    setEditPhone,
    editNotes,
    setEditNotes,
    handleCreateStaff,
    openEditModal,
    handleSaveEdit,
    handleToggleActive,
    handleDeleteStaff,
  };
}
