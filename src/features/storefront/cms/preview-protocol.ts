import type {
  Category,
  Product,
  ShippingRate,
  StoreSettings,
  StoreThemeConfig,
} from '@/types/store';

export type CmsPreviewSection =
  | 'landing'
  | 'theme'
  | 'products'
  | 'local_delivery'
  | 'checkout'
  | 'content_pricing';

export const CMS_PREVIEW_READY_EVENT = 'HAFSA_CMS_PREVIEW_READY';
export const CMS_PREVIEW_STATE_EVENT = 'HAFSA_CMS_PREVIEW_STATE';

export interface CmsPreviewStoreOverride {
  settings: StoreSettings;
  themeConfig: StoreThemeConfig;
  products: Product[];
  categories: Category[];
  shippingRates: ShippingRate[];
}

export type CmsPreviewMessage =
  | { type: typeof CMS_PREVIEW_READY_EVENT }
  | {
      type: typeof CMS_PREVIEW_STATE_EVENT;
      section: CmsPreviewSection;
      payload: CmsPreviewStoreOverride;
    };
