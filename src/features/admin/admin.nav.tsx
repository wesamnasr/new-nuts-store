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
  Star,
  Tag,
  TrendingUp,
  Truck,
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
    { id: 'coupons', group: 'sales', label: currentRole === 'accountant' ? 'الكوبونات والخصومات' : 'الكوبونات والعروض', icon: <Tag className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'products', group: 'inventory', label: currentRole === 'accountant' ? 'الأصناف والتكاليف والأسعار' : 'المنتجات والأسعار', icon: <ShoppingBag className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'categories', group: 'inventory', label: currentRole === 'supplier' ? 'الأقسام والتصنيفات (عرض)' : 'الأقسام والتصنيفات', icon: <Layers className="w-4 h-4" />, roles: ['super_admin', 'admin', 'supplier'] },
    { id: 'supply_invoices', group: 'inventory', label: currentRole === 'accountant' ? 'فواتير الشراء والتوريد' : 'فواتير التوريد', icon: <ClipboardList className="w-4 h-4" />, urgentCount: pendingSupplyInvoicesCount > 0 ? pendingSupplyInvoicesCount : undefined, roles: ['super_admin', 'admin', 'accountant', 'supplier'] },
    { id: 'operations', group: 'inventory', label: currentRole === 'accountant' ? 'الورديات والمصروفات والـ VIP' : 'أدوات التشغيل والورديات', icon: <FileText className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'accounting_portal', group: 'accounting', label: currentRole === 'accountant' ? 'التقارير المالية الشاملة' : 'التقارير والمراجعة المالية', icon: <TrendingUp className="w-4 h-4" />, roles: ['super_admin', 'admin', 'accountant'] },
    { id: 'storefront_cms', group: 'management', label: 'إدارة المتجر الإلكتروني', icon: <Globe className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
    { id: 'shipping', group: 'management', label: 'الشحن والمناطق', icon: <Truck className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
    { id: 'reviews', group: 'management', label: 'تقييمات العملاء', icon: <Star className="w-4 h-4" />, roles: ['super_admin', 'admin'] },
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
