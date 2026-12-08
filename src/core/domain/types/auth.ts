export type StaffRole = 'super_admin' | 'admin' | 'supplier' | 'cashier' | 'accountant' | 'delivery_rider';

export type AdminPermissionId =
  | 'overview'
  | 'orders'
  | 'products'
  | 'categories'
  | 'offers'
  | 'storefront_cms'
  | 'supply_portal'
  | 'supply_invoices'
  | 'accounting_portal'
  | 'cashier_portal'
  | 'operations'
  | 'hr_delivery'
  | 'shipping'
  | 'coupons'
  | 'reviews'
  | 'settings';

export type NonAdminStaffRole = 'supplier' | 'accountant' | 'cashier';

export type RolePermissionsConfig = Record<NonAdminStaffRole, AdminPermissionId[]>;

export interface CustomRoleDefinition {
  id: string;
  name: string;
  description?: string;
  baseRole: NonAdminStaffRole;
  permissions: AdminPermissionId[];
  color?: 'amber' | 'emerald' | 'sky' | 'purple' | 'rose' | 'stone';
  createdAt?: string;
}

export type AdminRole =
  | 'super_admin'
  | 'admin'
  | 'supplier'
  | 'cashier'
  | 'accountant'
  | 'delivery_rider';

export type SystemRole = AdminRole;

export interface StaffAccount {
  id: string;
  username: string;
  email?: string;
  passwordHash: string;
  role: AdminRole;
  customRoleId?: string;
  displayName: string;
  phone?: string;
  active: boolean;
  isPrimary?: boolean;
  isImmutableSuperAdmin?: boolean;
  requiresPasswordChange?: boolean;
  notes?: string;
  settingsFingerprint?: string;
  createdAt: string;
  updatedAt?: string;
  lastLoginAt?: string;
}

export type StaffAccountPublic = Omit<StaffAccount, 'passwordHash' | 'settingsFingerprint'>;

export interface AdminAuthSession {
  token: string;
  expiresAt: number;
  role?: AdminRole;
  username?: string;
  staffId?: string;
  displayName?: string;
}
