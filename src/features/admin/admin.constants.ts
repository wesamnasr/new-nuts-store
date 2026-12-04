/**
 * Shared Admin Dashboard Types, Constants & Image Helpers
 * (`src/features/admin/admin.constants.ts`)
 */

import type { AdminRole, OrderStatus, RoastOption } from '@/types/store';

export const LOCAL_PRODUCT_IMAGES: Array<{ url: string; label: string }> = [
  { url: '/images/products/pistachio.jpg', label: 'فستق' },
  { url: '/images/products/cashew.jpg', label: 'كاجو' },
  { url: '/images/products/almond.jpg', label: 'لوز' },
  { url: '/images/products/hazelnut.jpg', label: 'بندق' },
  { url: '/images/products/walnut.jpg', label: 'عين جمل' },
  { url: '/images/products/royal-mix.jpg', label: 'مشكل ملكي' },
  { url: '/images/products/energy-mix.jpg', label: 'ميكس طاقة' },
  { url: '/images/products/stuffed-dates.jpg', label: 'تمور محشوة' },
  { url: '/images/products/apricots-prunes.jpg', label: 'فواكه مجففة' },
  { url: '/images/products/savory-snacks.jpg', label: 'مقرمشات' },
];

export function readAndCompressImageFile(file: File, onDone: (dataUrl: string) => void) {
  const reader = new FileReader();
  reader.onload = (ev) => {
    const src = String(ev.target?.result || '');
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const maxDim = 560;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        const webpDataUrl = canvas.toDataURL('image/webp', 0.78);
        if (webpDataUrl.startsWith('data:image/webp')) {
          onDone(webpDataUrl);
        } else {
          onDone(canvas.toDataURL('image/jpeg', 0.78));
        }
      } else {
        onDone(src);
      }
    };
    img.onerror = () => onDone(src);
    img.src = src;
  };
  reader.readAsDataURL(file);
}

export type AdminTab =
  | 'overview'
  | 'orders'
  | 'products'
  | 'categories'
  | 'offers'
  | 'storefront_cms'
  | 'supply_invoices'
  | 'supply_portal'
  | 'accounting_portal'
  | 'cashier_portal'
  | 'operations'
  | 'hr_delivery'
  | 'shipping'
  | 'coupons'
  | 'reviews'
  | 'permissions'
  | 'settings';

export const ALL_ADMIN_TABS: AdminTab[] = [
  'overview',
  'orders',
  'products',
  'categories',
  'offers',
  'storefront_cms',
  'supply_invoices',
  'supply_portal',
  'accounting_portal',
  'cashier_portal',
  'operations',
  'hr_delivery',
  'shipping',
  'coupons',
  'reviews',
  'permissions',
  'settings',
];

export const LEGACY_OFFERS_TABS: AdminTab[] = [
  'coupons',
  'reviews',
];

export const LEGACY_STOREFRONT_TABS: AdminTab[] = [
  'shipping',
];

export function getDefaultTabForRole(role: AdminRole): AdminTab {
  if (role === 'supplier') return 'supply_invoices';
  if (role === 'accountant') return 'overview';
  if (role === 'cashier') return 'cashier_portal';
  return 'overview';
}

export function getRequestedTabFromUrl(): AdminTab | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const qTab = params.get('tab') as AdminTab | null;
  if (qTab && ALL_ADMIN_TABS.includes(qTab)) return qTab;
  const parts = window.location.pathname.split('/').filter(Boolean);
  if (parts[0] === 'admin' && parts[1] && ALL_ADMIN_TABS.includes(parts[1] as AdminTab)) {
    return parts[1] as AdminTab;
  }
  if (parts[0] === 'accountant') {
    return 'accounting_portal';
  }
  if (parts[0] === 'supplier') {
    return 'supply_portal';
  }
  return null;
}

export const ALL_ROAST_OPTIONS: RoastOption[] = [
  'محمص مملح',
  'محمص بدون ملح',
  'نيء طبيعي',
  'مدخن بالتوابل',
  'تشكيلة فاخرة',
];

export const CANONICAL_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'roasting_packing',
  'shipped',
  'delivered',
  'cancelled',
];

export const STATUS_LABELS: Record<string, { label: string; badgeClass: string; dotClass: string }> = {
  pending: {
    label: 'قيد المراجعة',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  confirmed: {
    label: 'تم التأكيد',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    dotClass: 'bg-blue-500',
  },
  roasting_packing: {
    label: 'جاري التحميص والتغليف',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-600',
  },
  preparing: {
    label: 'جاري التحميص والتجهيز',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-600',
  },
  shipped: {
    label: 'خرج مع المندوب',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    dotClass: 'bg-blue-600',
  },
  delivered: {
    label: 'تم التسليم',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
  },
  cancelled: {
    label: 'ملغي',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    dotClass: 'bg-red-500',
  },
};

const DEFAULT_STATUS_META = {
  label: 'قيد المراجعة',
  badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  dotClass: 'bg-amber-500',
};

export const getOrderStatusMeta = (status?: string) => {
  if (!status) return DEFAULT_STATUS_META;
  return STATUS_LABELS[status] || DEFAULT_STATUS_META;
};
