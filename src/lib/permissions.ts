import {
  AdminPermissionId,
  AdminRole,
  CustomRoleDefinition,
  NonAdminStaffRole,
  RolePermissionsConfig,
  StoreSettings,
  SystemRole,
} from '@/types/store';

export const ROLE_LABELS_AR: Record<SystemRole, string> = {
  super_admin: 'الأدمن (المدير العام)',
  admin: 'الأدمن (المدير العام)',
  supplier: 'مسؤول التوريدات والمخزون (داخلي)',
  cashier: 'الكاشير (نقطة البيع وتجهيز الطلبات)',
  accountant: 'المحاسب (المراجعة المالية والورديات)',
  delivery_rider: 'مندوب التوصيل (البندر ودورات القرى)',
};

export const ALL_DASHBOARD_PERMISSIONS: AdminPermissionId[] = [
  'overview',
  'orders',
  'products',
  'categories',
  'offers',
  'storefront_cms',
  'supply_portal',
  'supply_invoices',
  'accounting_portal',
  'cashier_portal',
  'operations',
  'hr_delivery',
  'settings',
];

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionsConfig = {
  supplier: ['supply_portal', 'supply_invoices', 'categories'],
  accountant: [
    'overview',
    'accounting_portal',
    'orders',
    'supply_invoices',
    'products',
    'operations',
  ],
  cashier: ['cashier_portal', 'orders'],
};

const LEGACY_OFFERS_PERMISSIONS: ReadonlyArray<AdminPermissionId> = [
  'coupons',
  'reviews',
];

const LEGACY_STOREFRONT_PERMISSIONS: ReadonlyArray<AdminPermissionId> = [
  'shipping',
];

export interface DashboardPermissionMeta {
  id: AdminPermissionId;
  label: string;
  description: string;
  badgeCategory: string;
}

export const DASHBOARD_PERMISSION_META: DashboardPermissionMeta[] = [
  {
    id: 'overview',
    label: 'نظرة عامة والإحصائيات',
    description: 'لوحة المؤشرات العامة ومبيعات المتجر وصافي الأرباح والتقارير السريعة',
    badgeCategory: 'الإدارة العامة',
  },
  {
    id: 'orders',
    label: 'الطلبات والعملاء',
    description: 'استعراض ومتابعة طلبات الأونلاين والكاشير وتحديث حالات التجهيز والتوصيل',
    badgeCategory: 'المبيعات والطلبات',
  },
  {
    id: 'products',
    label: 'المنتجات والمخزون',
    description: 'إضافة وتعديل المنتجات وأسعار البيع للجمهور وتوافر الأصناف والباركود',
    badgeCategory: 'المنتجات والمخزون',
  },
  {
    id: 'categories',
    label: 'الأقسام والتصنيفات',
    description: 'إدارة أقسام المتجر وتصنيفات المحمصة وترتيب ظهورها',
    badgeCategory: 'المنتجات والمخزون',
  },
  {
    id: 'offers',
    label: 'العروض والتسويق والولاء والتقييمات',
    description: 'المركز الموحّد لباقات التوفير وحاسبة الأرباح (١٨٪)، تخفيضات المنتجات، الكوبونات، الإعلانات الممولة والبيكسل والـ QR، نادي VIP، وتقييمات العملاء',
    badgeCategory: 'العروض والتسويق',
  },
  {
    id: 'storefront_cms',
    label: 'المتجر الإلكتروني والشحن',
    description: 'إدارة صفحة الهبوط، الهوية والسمات، ظهور المنتجات والأقسام أونلاين، التوصيل المحلي والقرى والدورات، الدفع الأونلاين، وأسعار الشحن للـ ٢٧ محافظة',
    badgeCategory: 'المتجر الإلكتروني',
  },
  {
    id: 'supply_portal',
    label: 'بوابة التوريد والمخزون (المورد)',
    description: 'تحديث أسعار التكلفة بالجملة، التغليف، بلد المنشأ، النواقص، وإرسال دفعات التوريد',
    badgeCategory: 'التوريد والمشتريات',
  },
  {
    id: 'supply_invoices',
    label: 'فواتير التوريد',
    description: 'استعراض سجل فواتير التوريد، إنشاء فواتير توريد جديدة، ومتابعة حالة الاعتماد',
    badgeCategory: 'التوريد والمشتريات',
  },
  {
    id: 'accounting_portal',
    label: 'بوابة المحاسبة والتدقيق المالي (المحاسب)',
    description: 'التقارير المالية الشاملة، أرباح القنوات، مراجعة ورديات الكاشير (Z-Report)، المصروفات، وتصدير Excel',
    badgeCategory: 'المالية والمحاسبة',
  },
  {
    id: 'cashier_portal',
    label: 'نقطة البيع والورديات (الكاشير POS)',
    description: 'شاشة كاشير الفرع التفاعلية، الميزان، البوكسات، توليفة البن، الفواتير الفورية، وإغلاق الوردية',
    badgeCategory: 'نقطة البيع POS',
  },
  {
    id: 'operations',
    label: 'أدوات التشغيل وأسعار الكيلو والمخازن',
    description: 'تحديث أسعار الكيلو والأوزان، المخازن والمكونات والتجهيز، وتصفير العمليات قبل الافتتاح',
    badgeCategory: 'الإدارة والتشغيل',
  },
  {
    id: 'hr_delivery',
    label: 'شركاء التوصيل والموظفين',
    description: 'إدارة شركات ومكاتب التوصيل ونسب العمولات وتكويد الموظفين والرواتب الشهرية',
    badgeCategory: 'الإدارة والتشغيل',
  },
  {
    id: 'settings',
    label: 'إعدادات المتجر والمظهر',
    description: 'تعديل بيانات المتجر، الهوية الرسمية، تصميم الفاتورة، وأرقام الدفع والتواصل',
    badgeCategory: 'الإعدادات والتشغيل',
  },
];

export function normalizeClientAdminRole(
  role?: string | null
): 'super_admin' | 'supplier' | 'cashier' | 'accountant' | 'delivery_rider' {
  if (!role || role === 'admin' || role === 'super_admin') {
    return 'super_admin';
  }
  if (role === 'supplier') return 'supplier';
  if (role === 'cashier') return 'cashier';
  if (role === 'accountant') return 'accountant';
  if (role === 'delivery_rider') return 'delivery_rider';
  return 'super_admin';
}

export function getResolvedRolePermissions(
  settings?: StoreSettings | null
): RolePermissionsConfig {
  const raw = settings?.rolePermissions;
  const sanitizeList = (
    list: unknown,
    fallback: AdminPermissionId[]
  ): AdminPermissionId[] => {
    if (!Array.isArray(list)) return [...fallback];
    const valid = list.filter(
      (item): item is AdminPermissionId =>
        typeof item === 'string' &&
        ALL_DASHBOARD_PERMISSIONS.includes(item as AdminPermissionId)
    );
    return Array.from(new Set(valid));
  };

  const rawAccountant = sanitizeList(raw?.accountant, DEFAULT_ROLE_PERMISSIONS.accountant);
  const isLegacyThreeTabAccountant =
    rawAccountant.length <= 3 &&
    rawAccountant.every((p) =>
      ['accounting_portal', 'orders', 'supply_invoices'].includes(p)
    );

  return {
    supplier: sanitizeList(raw?.supplier, DEFAULT_ROLE_PERMISSIONS.supplier),
    accountant: isLegacyThreeTabAccountant
      ? [...DEFAULT_ROLE_PERMISSIONS.accountant]
      : rawAccountant.length > 0
        ? rawAccountant
        : [...DEFAULT_ROLE_PERMISSIONS.accountant],
    cashier: sanitizeList(raw?.cashier, DEFAULT_ROLE_PERMISSIONS.cashier),
  };
}

export function getResolvedCustomRoles(
  settings?: StoreSettings | null
): CustomRoleDefinition[] {
  const raw = settings?.customRoles;
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: CustomRoleDefinition[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const baseRole: NonAdminStaffRole =
      item.baseRole === 'cashier' || item.baseRole === 'supplier' || item.baseRole === 'accountant'
        ? item.baseRole
        : 'accountant';
    const perms = Array.isArray(item.permissions)
      ? Array.from(
          new Set(
            item.permissions.filter(
              (p): p is AdminPermissionId =>
                typeof p === 'string' &&
                ALL_DASHBOARD_PERMISSIONS.includes(p as AdminPermissionId)
            )
          )
        )
      : [];
    result.push({
      id,
      name,
      description: typeof item.description === 'string' ? item.description.trim() : undefined,
      baseRole,
      permissions: perms,
      color: item.color || 'amber',
      createdAt: item.createdAt,
    });
  }
  return result;
}

export function hasRolePermission(
  role: AdminRole | string | null | undefined,
  permission: AdminPermissionId,
  settings?: StoreSettings | null,
  customRoleId?: string | null
): boolean {
  const normalized = normalizeClientAdminRole(role);
  if (normalized === 'super_admin' && !customRoleId) {
    return true;
  }
  const isLegacyOfferPerm = LEGACY_OFFERS_PERMISSIONS.includes(permission);
  const isLegacyStorefrontPerm = LEGACY_STOREFRONT_PERMISSIONS.includes(permission);
  if (customRoleId) {
    const custom = getResolvedCustomRoles(settings).find((r) => r.id === customRoleId);
    if (custom) {
      if (custom.permissions.includes(permission)) return true;
      if (isLegacyOfferPerm && custom.permissions.includes('offers')) return true;
      if (isLegacyStorefrontPerm && custom.permissions.includes('storefront_cms')) return true;
      const rawCustom = settings?.customRoles?.find((r) => r.id === customRoleId);
      if (
        (isLegacyOfferPerm || isLegacyStorefrontPerm) &&
        Array.isArray(rawCustom?.permissions) &&
        rawCustom.permissions.includes(permission)
      ) {
        return true;
      }
      return false;
    }
  }
  const resolved = getResolvedRolePermissions(settings);
  if (
    normalized === 'supplier' ||
    normalized === 'accountant' ||
    normalized === 'cashier'
  ) {
    if (resolved[normalized].includes(permission)) return true;
    if (isLegacyOfferPerm && resolved[normalized].includes('offers')) return true;
    if (isLegacyStorefrontPerm && resolved[normalized].includes('storefront_cms')) return true;
    const rawRolePerms = settings?.rolePermissions?.[normalized];
    if (
      (isLegacyOfferPerm || isLegacyStorefrontPerm) &&
      Array.isArray(rawRolePerms) &&
      rawRolePerms.includes(permission)
    ) {
      return true;
    }
    return false;
  }
  return false;
}

export function getAllowedRolesForPermission(
  permission: AdminPermissionId,
  settings?: StoreSettings | null
): AdminRole[] {
  const allowed: AdminRole[] = ['super_admin', 'admin'];
  const nonAdminRoles: NonAdminStaffRole[] = ['supplier', 'accountant', 'cashier'];
  for (const r of nonAdminRoles) {
    if (hasRolePermission(r, permission, settings)) {
      allowed.push(r);
    }
  }
  return allowed;
}

export function getEffectiveRolePermissions(
  role: AdminRole | string | null | undefined,
  settings?: StoreSettings | null,
  customRoleId?: string | null
): AdminPermissionId[] {
  const normalized = normalizeClientAdminRole(role);
  if (normalized === 'super_admin' && !customRoleId) {
    return [...ALL_DASHBOARD_PERMISSIONS];
  }
  if (customRoleId) {
    const custom = getResolvedCustomRoles(settings).find((r) => r.id === customRoleId);
    if (custom) {
      return [...custom.permissions];
    }
  }
  const resolved = getResolvedRolePermissions(settings);
  if (
    normalized === 'supplier' ||
    normalized === 'accountant' ||
    normalized === 'cashier'
  ) {
    return resolved[normalized];
  }
  return [];
}
