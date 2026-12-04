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

export function getErpAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  let token = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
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

export async function fetchErpModulesSnapshot(): Promise<{
  ok: boolean;
  data?: ErpModulesSnapshot;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/erp-modules', {
      headers: getErpAuthHeaders(),
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: json.error || 'تعذر تحميل البيانات' };
    }
    return {
      ok: true,
      data: {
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
      },
    };
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'خطأ في الاتصال بالخادم' };
  }
}

export async function saveErpCollection<T>(
  collection: keyof ErpModulesSnapshot,
  items: T[]
): Promise<{ ok: boolean; items?: T[]; error?: string }> {
  try {
    const res = await fetch('/api/admin/erp-modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getErpAuthHeaders() },
      body: JSON.stringify({ action: 'save_collection', collection, items }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: json.error || 'تعذر حفظ البيانات' };
    }
    return { ok: true, items: (json.items as T[]) ?? items };
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'خطأ في الاتصال بالخادم' };
  }
}
