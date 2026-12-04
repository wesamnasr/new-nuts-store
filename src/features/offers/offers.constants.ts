/**
 * Shared Sub-Tab Constants & Helpers for the Unified Offers Hub
 * (`src/features/offers/offers.constants.ts`)
 */

import type { AdminTab } from '@/features/admin/admin.constants';

export type OffersSubTab =
  | 'bundles'
  | 'discounts'
  | 'coupons'
  | 'ads_marketing'
  | 'vip'
  | 'reviews';

export const VALID_OFFERS_SUBTABS: ReadonlyArray<OffersSubTab> = [
  'bundles',
  'discounts',
  'coupons',
  'ads_marketing',
  'vip',
  'reviews',
];

export interface OffersSubTabMeta {
  id: OffersSubTab;
  label: string;
  shortDesc: string;
}

export const OFFERS_SUBTABS_META: ReadonlyArray<OffersSubTabMeta> = [
  {
    id: 'bundles',
    label: 'باقات التوفير والعروض',
    shortDesc: 'حاسبة العروض والأرباح (حماية ١٨٪) من منتجات المخزون',
  },
  {
    id: 'discounts',
    label: 'تخفيضات المنتجات',
    shortDesc: 'أسعار قبل وبعد الخصم، الشارات، والتمييز بالرئيسية',
  },
  {
    id: 'coupons',
    label: 'كوبونات الخصم',
    shortDesc: 'أكواد الخصم الترويجية وحدود الاستخدام والصلاحية',
  },
  {
    id: 'ads_marketing',
    label: 'الإعلانات والبيكسل والـ QR',
    shortDesc: 'صفحات الهبوط الممولة، بيكسل فيسبوك وتيك توك، لوحات QR، وسطر الفاتورة',
  },
  {
    id: 'vip',
    label: 'أعضاء نادي VIP',
    shortDesc: 'برنامج الولاء ومحافظ الكاش باك للعملاء',
  },
  {
    id: 'reviews',
    label: 'تقييمات العملاء',
    shortDesc: 'إدارة ومراجعة آراء وتجارب المشترين',
  },
];

export function resolveInitialOffersSubTab(
  activeTab: AdminTab,
  urlSubtab: string | null
): OffersSubTab {
  if (urlSubtab && VALID_OFFERS_SUBTABS.includes(urlSubtab as OffersSubTab)) {
    return urlSubtab as OffersSubTab;
  }
  if (activeTab === 'coupons') return 'coupons';
  if (activeTab === 'reviews') return 'reviews';
  return 'bundles';
}
