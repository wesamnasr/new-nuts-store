import type React from 'react';
import { Calculator, Store, Truck } from 'lucide-react';
import type {
  AdminPermissionId,
  AdminRole,
  CustomRoleDefinition,
  NonAdminStaffRole,
  RolePermissionsConfig,
} from '@/types/store';

export interface DbHealthInfo {
  engine:
    | 'neon_postgres'
    | 'supabase_postgres'
    | 'standard_postgres'
    | 'sqlite_local_wal'
    | 'local_seed_dev'
    | 'local_json';
  connected: boolean;
  version?: number;
  tables: string[];
  counts?: Record<string, number>;
}

export type PermissionsWorkspaceTab =
  | 'staff'
  | 'matrix_all'
  | 'matrix_accountant'
  | 'matrix_cashier'
  | 'matrix_supplier'
  | 'system_health'
  | `custom:${string}`;

export interface AccountsAndPermissionsWorkspaceProps {
  adminToken?: string;
  rolePermissions: RolePermissionsConfig;
  customRoles: CustomRoleDefinition[];
  isSavingPermissions: boolean;
  onSaveRolesAndPermissions: (
    updatedPermissions: RolePermissionsConfig,
    updatedCustomRoles: CustomRoleDefinition[],
    successMessage?: string
  ) => Promise<void>;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

export interface MatrixColumn {
  key: string;
  kind: 'builtin' | 'custom';
  id: string;
  title: string;
  permissions: AdminPermissionId[];
  badgeClass?: string;
}

export interface StaffStatsSummary {
  activeCount: number;
  inactiveCount: number;
  primaryCount: number;
  roleCounts: Record<string, number>;
  customCounts: Record<string, number>;
}

export const CUSTOM_ROLE_COLORS: Record<
  NonNullable<CustomRoleDefinition['color']>,
  { label: string; badgeClass: string; dotClass: string }
> = {
  amber: {
    label: 'ذهبي دافئ',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  emerald: {
    label: 'أخضر زمردي',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  sky: {
    label: 'أزرق سماوي',
    badgeClass: 'bg-sky-50 text-sky-900 border-sky-200',
    dotClass: 'bg-sky-500',
  },
  purple: {
    label: 'بنفسجي ملكي',
    badgeClass: 'bg-purple-50 text-purple-900 border-purple-200',
    dotClass: 'bg-purple-500',
  },
  rose: {
    label: 'وردي قرمزي',
    badgeClass: 'bg-rose-50 text-rose-900 border-rose-200',
    dotClass: 'bg-rose-500',
  },
  stone: {
    label: 'رمادي رسمي',
    badgeClass: 'bg-[#FAF6F0] text-[#4A3728] border-[#E8E0D5]',
    dotClass: 'bg-[#8A735E]',
  },
};

export const ROLE_META: Record<
  AdminRole,
  { label: string; shortLabel: string; badgeClass: string; portalLabel: string }
> = {
  super_admin: {
    label: 'مدير عام وأدمن',
    shortLabel: 'الأدمن',
    badgeClass: 'bg-[#231710] text-[#FAF6F0] border-[#231710]',
    portalLabel: 'صلاحية كاملة + إدارة الحسابات والصلاحيات',
  },
  admin: {
    label: 'مدير عام',
    shortLabel: 'مدير عام',
    badgeClass: 'bg-blue-50 text-blue-900 border-blue-200',
    portalLabel: 'لوحة الإدارة الكاملة (بدون إدارة الحسابات)',
  },
  accountant: {
    label: 'المحاسب المالي',
    shortLabel: 'المحاسب',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    portalLabel: 'التقارير والمراجعة المالية',
  },
  cashier: {
    label: 'كاشير الفرع',
    shortLabel: 'الكاشير',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    portalLabel: 'نقطة البيع والكاشير',
  },
  supplier: {
    label: 'المورد والخامات',
    shortLabel: 'المورد',
    badgeClass: 'bg-sky-50 text-sky-900 border-sky-200',
    portalLabel: 'بوابة التوريد والمخزون',
  },
  delivery_rider: {
    label: 'مندوب التوصيل',
    shortLabel: 'المندوب',
    badgeClass: 'bg-[#FAF6F0] text-[#4A3728] border-[#E8E0D5]',
    portalLabel: 'بوابة مناديب التوصيل',
  },
};

export const BUILTIN_EDITABLE_ROLES: {
  id: NonAdminStaffRole;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'accountant',
    title: 'المحاسب',
    subtitle: 'التقارير المالية، الأرباح، الورديات، والمصروفات',
    icon: Calculator,
  },
  {
    id: 'cashier',
    title: 'الكاشير',
    subtitle: 'نقطة البيع، الفواتير الفورية، وتجهيز الطلبات',
    icon: Store,
  },
  {
    id: 'supplier',
    title: 'المورد',
    subtitle: 'التوريد، أسعار الجملة، النواقص، وفواتير الشراء',
    icon: Truck,
  },
];

export const CUSTOM_ROLE_TEMPLATES: Array<{
  id: string;
  name: string;
  description: string;
  baseRole: NonAdminStaffRole;
  color: NonNullable<CustomRoleDefinition['color']>;
  permissions: AdminPermissionId[];
}> = [
  {
    id: 'branch_supervisor',
    name: 'مشرف فرع',
    description: 'إدارة الطلبات والكاشير والورديات والمنتجات بدون الإعدادات الحساسة',
    baseRole: 'accountant',
    color: 'purple',
    permissions: ['overview', 'orders', 'cashier_portal', 'products', 'operations'],
  },
  {
    id: 'warehouse_keeper',
    name: 'مدير مخزن وجرد',
    description: 'إدارة الأصناف والأقسام وفواتير التوريد وحركة المخزون',
    baseRole: 'supplier',
    color: 'sky',
    permissions: ['products', 'categories', 'supply_portal', 'supply_invoices', 'operations'],
  },
  {
    id: 'marketing_orders',
    name: 'مسؤول العروض والتسويق والمتجر',
    description: 'إدارة العروض والباقات والكوبونات والإعلانات وإدارة المتجر الإلكتروني والشحن وتقييمات العملاء',
    baseRole: 'accountant',
    color: 'emerald',
    permissions: ['overview', 'orders', 'offers', 'storefront_cms'],
  },
];

import { ensureFreshDesktopLaunchSession } from '@/lib/offline-data-cache';
import { notifyAdminSessionUnauthorized } from '@/features/admin/admin-offline.helpers';

export function getAdminAuthHeaders(overrideToken?: string): Record<string, string> {
  if (typeof window !== 'undefined') {
    ensureFreshDesktopLaunchSession();
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (overrideToken) {
    headers['Authorization'] = `Bearer ${overrideToken}`;
    headers['x-admin-token'] = overrideToken;
    return headers;
  }
  if (typeof window === 'undefined') return headers;
  try {
    let token = '';
    const raw =
      localStorage.getItem('nuts_admin_session') ||
      localStorage.getItem('hafsa_admin_session_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.token) token = parsed.token;
    }
    if (!token) {
      token = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['x-admin-token'] = token;
    }
  } catch {}
  return headers;
}

export { notifyAdminSessionUnauthorized };

