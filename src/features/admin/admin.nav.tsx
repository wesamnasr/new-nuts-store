'use client';

import React from 'react';
import {
  ClipboardList,
  FileText,
  Globe,
  KeyRound,
  Layers,
  LayoutDashboard,
  Package,
  Scale,
  Settings,
  ShoppingBag,
  Tag,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { AdminRole } from '@/types/store';
import type { AdminNavItem } from './AdminShellLayout';

export function buildAdminNavItems(params: {
  currentRole: AdminRole;
  activeOrdersCount: number;
  pendingSupplyInvoicesCount: number;
}): AdminNavItem[] {
  const { currentRole, activeOrdersCount, pendingSupplyInvoicesCount } = params;
  return [
    { id: 'overview', group: 'sales', label: currentRole === 'accountant' ? 'الدخل اليومي والملخص المالي' : 'النظرة العامة', icon: <LayoutDashboard className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'orders', group: 'sales', label: currentRole === 'accountant' ? 'فواتير المبيعات والكاشير' : currentRole === 'cashier' ? 'تجهيز طلبات الأونلاين' : 'الطلبات والفواتير', icon: <Package className="w-4 h-4" />, urgentCount: activeOrdersCount > 0 ? activeOrdersCount : undefined, roles: ['super_admin', 'admin', 'accountant', 'cashier'] },
    { id: 'cashier_portal', group: 'sales', label: 'نقطة البيع (الكاشير)', icon: <Scale className="w-4 h-4" />, roles: ['super_admin', 'admin', 'cashier'] },
    { id: 'offers', group: 'sales', label: 'العروض', icon: <Tag className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
    { id: 'storefront_cms', group: 'sales', label: 'المتجر الإلكتروني', icon: <Globe className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
    { id: 'products', group: 'inventory', label: currentRole === 'accountant' ? 'الأصناف والتكاليف والأسعار' : 'المنتجات والأسعار', icon: <ShoppingBag className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'supply_invoices', group: 'inventory', label: 'فواتير التوريد والمشتريات', icon: <ClipboardList className="w-4 h-4" />, urgentCount: pendingSupplyInvoicesCount > 0 ? pendingSupplyInvoicesCount : undefined, roles: ['super_admin', 'admin', 'supplier', 'accountant'] },
    { id: 'categories', group: 'inventory', label: currentRole === 'supplier' ? 'الأقسام والتصنيفات (عرض)' : 'الأقسام والتصنيفات', icon: <Layers className="w-4 h-4" />, roles: ['super_admin', 'admin', 'supplier'] },
    { id: 'operations', group: 'inventory', label: 'أدوات التشغيل والأسعار', icon: <FileText className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'accounting_portal', group: 'accounting', label: 'المحاسبة', icon: <TrendingUp className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'hr_delivery', group: 'management', label: 'شركاء التوصيل والموظفين', icon: <Users className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
    { id: 'permissions', group: 'management', label: 'الحسابات والصلاحيات', icon: <KeyRound className="w-4 h-4" />, roles: ['super_admin'] },
    { id: 'settings', group: 'management', label: 'الإعدادات', icon: <Settings className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
  ];
}

const GENERIC_SEED_DISPLAY_NAMES = new Set([
  'المدير العام',
  'مدير النظام',
  'إدارة المتجر',
  'إدارة المتجر (المدير العام)',
  'إدارة إدارة المتجر (المدير العام)',
  'المحاسب',
  'الكاشير',
  'المورد',
  'مندوب التوصيل',
]);

export function formatLoggedUserHeaderLabel(
  username?: string | null,
  displayName?: string | null,
  fallbackRoleLabel = 'مستخدم النظام'
): string {
  const cleanUser = String(username || '').trim();
  const rawDisplay = String(displayName || '')
    .trim()
    .split(/\s+/)
    .filter((w, i, arr) => i === 0 || w !== arr[i - 1])
    .join(' ');
  const isCustomDisplay =
    Boolean(rawDisplay) &&
    !GENERIC_SEED_DISPLAY_NAMES.has(rawDisplay) &&
    rawDisplay.toLowerCase() !== cleanUser.toLowerCase();

  if (isCustomDisplay) return rawDisplay;
  if (rawDisplay && !GENERIC_SEED_DISPLAY_NAMES.has(rawDisplay)) return rawDisplay;
  if (cleanUser) return cleanUser;
  if (rawDisplay) return rawDisplay;
  return fallbackRoleLabel;
}

export function getRoleHeaderBadge(
  currentRole: AdminRole,
  currentCustomRoleName?: string | null,
  currentUsername?: string | null,
  currentDisplayName?: string | null
) {
  let roleLabel = 'مدير عام وأدمن';
  let cls = 'bg-[#231710] text-[#FAF6F0] border-[#231710]';
  if (currentCustomRoleName) {
    roleLabel = currentCustomRoleName;
    cls = 'bg-slate-100 text-slate-800 border-slate-300';
  } else if (currentRole === 'admin') {
    roleLabel = 'مدير عام';
    cls = 'bg-blue-50 text-blue-900 border-blue-200';
  } else if (currentRole === 'supplier') {
    roleLabel = 'مسؤول التوريدات والمخزون';
    cls = 'bg-amber-50 text-amber-800 border-amber-200';
  } else if (currentRole === 'accountant') {
    roleLabel = 'المحاسب';
    cls = 'bg-emerald-50 text-emerald-800 border-emerald-200';
  } else if (currentRole === 'cashier') {
    roleLabel = 'كاشير';
    cls = 'bg-blue-50 text-blue-800 border-blue-200';
  } else if (currentRole === 'delivery_rider') {
    roleLabel = 'مندوب التوصيل';
    cls = 'bg-slate-100 text-slate-800 border-slate-300';
  }

  return {
    label: formatLoggedUserHeaderLabel(currentUsername, currentDisplayName, roleLabel),
    roleLabel,
    cls,
  };
}
