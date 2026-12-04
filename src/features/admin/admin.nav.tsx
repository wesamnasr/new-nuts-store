'use client';

import React from 'react';
import {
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
    { id: 'categories', group: 'inventory', label: currentRole === 'supplier' ? 'الأقسام والتصنيفات (عرض)' : 'الأقسام والتصنيفات', icon: <Layers className="w-4 h-4" />, roles: ['super_admin', 'admin', 'supplier'] },
    { id: 'operations', group: 'inventory', label: 'أدوات التشغيل والأسعار', icon: <FileText className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'accounting_portal', group: 'accounting', label: 'المحاسبة', icon: <TrendingUp className="w-4 h-4" />, urgentCount: pendingSupplyInvoicesCount > 0 ? pendingSupplyInvoicesCount : undefined, roles: ['super_admin', 'admin', 'accountant', 'supplier'] },
    { id: 'hr_delivery', group: 'management', label: 'شركاء التوصيل والموظفين', icon: <Users className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
    { id: 'permissions', group: 'management', label: 'الحسابات والصلاحيات', icon: <KeyRound className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
    { id: 'settings', group: 'management', label: 'الإعدادات', icon: <Settings className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
  ];
}

export function getRoleHeaderBadge(currentRole: AdminRole, currentCustomRoleName?: string | null) {
  if (currentCustomRoleName) {
    return { label: currentCustomRoleName, cls: 'bg-slate-100 text-slate-800 border-slate-300' };
  }
  if (currentRole === 'supplier') {
    return { label: 'مسؤول التوريدات والمخزون', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (currentRole === 'accountant') {
    return { label: 'المحاسب', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  }
  if (currentRole === 'cashier') {
    return { label: 'الكاشير', cls: 'bg-blue-50 text-blue-800 border-blue-200' };
  }
  if (currentRole === 'delivery_rider') {
    return { label: 'مندوب التوصيل', cls: 'bg-slate-100 text-slate-800 border-slate-300' };
  }
  return { label: 'المدير العام', cls: 'bg-blue-50 text-blue-800 border-blue-200' };
}
