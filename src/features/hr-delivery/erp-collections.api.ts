import type {
  CustomExpenseCategory,
  DeliveryCompany,
  DiningHall,
  EmployeeRecord,
  PrepMethodOption,
  ProductAddonOption,
  ProductBomRecipe,
  SupplierRecord,
  Warehouse,
  WarehouseTransfer,
} from '@/types/store';

export interface ErpModulesSnapshot {
  warehouses: Warehouse[];
  warehouseTransfers: WarehouseTransfer[];
  bomRecipes: ProductBomRecipe[];
  prepMethods: PrepMethodOption[];
  productAddons: ProductAddonOption[];
  deliveryCompanies: DeliveryCompany[];
  suppliers: SupplierRecord[];
  employees: EmployeeRecord[];
  diningHalls: DiningHall[];
  expenseCategories: CustomExpenseCategory[];
}

export function getErpAuthHeaders(explicitToken?: string): Record<string, string> {
  if (typeof window === 'undefined') return {};
  ensureFreshDesktopLaunchSession();
  let token =
    (explicitToken || '').trim() ||
    sessionStorage.getItem('admin_token') ||
    localStorage.getItem('admin_token') ||
    '';
  if (!token) {
    try {
      const raw = localStorage.getItem('nuts_admin_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.token) token = parsed.token;
      }
    } catch {}
  }
  return token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {};
}

import {
  ensureFreshDesktopLaunchSession,
  isAppOfflineNow,
  isLikelyOfflineError,
  markNetworkConnectivityState,
  OFFLINE_MIRROR_KEYS,
  readOfflineCache,
  writeOfflineCache,
} from '@/lib/offline-data-cache';
import { enqueueAdminOfflineMutation } from '@/lib/admin-offline-outbox';
import { notifyAdminSessionUnauthorized } from '@/features/admin/admin-offline.helpers';

const EMPTY_ERP_SNAPSHOT: ErpModulesSnapshot = {
  warehouses: [],
  warehouseTransfers: [],
  bomRecipes: [],
  prepMethods: [],
  productAddons: [],
  deliveryCompanies: [],
  suppliers: [],
  employees: [],
  diningHalls: [],
  expenseCategories: [],
};

export async function fetchErpModulesSnapshot(adminToken?: string): Promise<{
  ok: boolean;
  data?: ErpModulesSnapshot;
  fromCache?: boolean;
  error?: string;
}> {
  const loadFromCache = async () => {
    const cached = await readOfflineCache<ErpModulesSnapshot>(OFFLINE_MIRROR_KEYS.ERP_MODULES);
    return { ok: true, data: cached || EMPTY_ERP_SNAPSHOT, fromCache: true };
  };
  if (isAppOfflineNow()) return loadFromCache();
  try {
    const res = await fetch('/api/admin/erp-modules', {
      headers: getErpAuthHeaders(adminToken),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) notifyAdminSessionUnauthorized();
      return { ok: false, error: json.error || 'تعذر تحميل البيانات' };
    }
    markNetworkConnectivityState(true);
    const snapshot: ErpModulesSnapshot = {
      warehouses: json.warehouses || [],
      warehouseTransfers: json.warehouseTransfers || [],
      bomRecipes: json.bomRecipes || [],
      prepMethods: json.prepMethods || [],
      productAddons: json.productAddons || [],
      deliveryCompanies: json.deliveryCompanies || [],
      suppliers: json.suppliers || [],
      employees: json.employees || [],
      diningHalls: json.diningHalls || [],
      expenseCategories: json.expenseCategories || [],
    };
    void writeOfflineCache(OFFLINE_MIRROR_KEYS.ERP_MODULES, snapshot);
    return { ok: true, data: snapshot };
  } catch (e: unknown) {
    if (isLikelyOfflineError(e)) {
      markNetworkConnectivityState(false);
      return loadFromCache();
    }
    return { ok: false, error: e instanceof Error ? e.message : 'خطأ في الاتصال بالخادم' };
  }
}

export async function saveErpCollection<T>(
  collection: keyof ErpModulesSnapshot,
  items: T[],
  adminToken?: string
): Promise<{ ok: boolean; items?: T[]; queuedOffline?: boolean; error?: string }> {
  const queueOfflineSave = async () => {
    enqueueAdminOfflineMutation({
      endpoint: '/api/admin/erp-modules',
      method: 'POST',
      body: { action: 'save_collection', collection, items },
      label: `تحديث ${collection}`,
    });
    const cached = (await readOfflineCache<ErpModulesSnapshot>(OFFLINE_MIRROR_KEYS.ERP_MODULES)) || EMPTY_ERP_SNAPSHOT;
    await writeOfflineCache(OFFLINE_MIRROR_KEYS.ERP_MODULES, { ...cached, [collection]: items });
    return { ok: true, items, queuedOffline: true };
  };
  if (isAppOfflineNow()) return queueOfflineSave();
  try {
    const res = await fetch('/api/admin/erp-modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getErpAuthHeaders(adminToken) },
      credentials: 'same-origin',
      body: JSON.stringify({ action: 'save_collection', collection, items }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) notifyAdminSessionUnauthorized();
      return { ok: false, error: json.error || 'تعذر حفظ البيانات' };
    }
    markNetworkConnectivityState(true);
    const savedItems = (json.items as T[]) ?? items;
    const cached = (await readOfflineCache<ErpModulesSnapshot>(OFFLINE_MIRROR_KEYS.ERP_MODULES)) || EMPTY_ERP_SNAPSHOT;
    void writeOfflineCache(OFFLINE_MIRROR_KEYS.ERP_MODULES, { ...cached, [collection]: savedItems });
    return { ok: true, items: savedItems };
  } catch (e: unknown) {
    if (isLikelyOfflineError(e)) {
      markNetworkConnectivityState(false);
      return queueOfflineSave();
    }
    return { ok: false, error: e instanceof Error ? e.message : 'خطأ في الاتصال بالخادم' };
  }
}
