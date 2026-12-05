'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CreditCard,
  ExternalLink,
  Globe,
  LayoutTemplate,
  MapPin,
  Palette,
  ShoppingBag,
  Sliders,
} from 'lucide-react';
import type {
  Category,
  Order,
  Product,
  ShippingRate,
  StoreSettings,
  StoreThemeConfig,
} from '@/types/store';
import { useStore } from '@/context/StoreContext';
import { buildUrlWithParams, updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import type { AdminTab } from '@/features/admin/admin.constants';
import StorefrontLandingTab from '@/features/storefront/cms/StorefrontLandingTab';
import StorefrontThemeTab from '@/features/storefront/cms/StorefrontThemeTab';
import StorefrontProductsTab from '@/features/storefront/cms/StorefrontProductsTab';
import StorefrontLocalDeliveryTab from '@/features/storefront/cms/StorefrontLocalDeliveryTab';
import StorefrontCheckoutPaymentTab from '@/features/storefront/cms/StorefrontCheckoutPaymentTab';
import StorefrontDynamicContentTab from '@/features/storefront/cms/StorefrontDynamicContentTab';
import StorefrontLivePreviewPane from '@/features/storefront/cms/StorefrontLivePreviewPane';
import { useStorefrontCmsDrafts } from '@/features/storefront/cms/useStorefrontCmsDrafts';

export type CmsSubTab =
  | 'landing'
  | 'theme'
  | 'products'
  | 'local_delivery'
  | 'checkout'
  | 'content_pricing';

const VALID_CMS_SUBTABS: ReadonlyArray<CmsSubTab> = [
  'landing',
  'theme',
  'products',
  'local_delivery',
  'checkout',
  'content_pricing',
];

function resolveCmsSubTab(
  activeTab: AdminTab | undefined,
  urlSubtab: string | null,
  fallback: CmsSubTab
): CmsSubTab {
  if (urlSubtab === 'shipping') return 'checkout';
  if (urlSubtab && VALID_CMS_SUBTABS.includes(urlSubtab as CmsSubTab)) {
    return urlSubtab as CmsSubTab;
  }
  if (activeTab === 'shipping') return 'checkout';
  return fallback;
}

interface StorefrontCmsWorkspaceProps {
  activeTab?: AdminTab;
  settings: StoreSettings;
  products: Product[];
  categories: Category[];
  shippingRates?: ShippingRate[];
  orders?: Order[];
  initialSubTab?: CmsSubTab;
  setThemeOverride?: (cfg: StoreThemeConfig | null) => void;
  saving?: boolean;
  onUpdateStorePayload: (
    partial: Record<string, unknown>,
    successMessage: string
  ) => Promise<void | boolean>;
}

export default function StorefrontCmsWorkspace({
  activeTab,
  settings,
  products,
  categories,
  shippingRates: shippingRatesProp,
  orders: ordersProp,
  initialSubTab = 'landing',
  setThemeOverride: setThemeOverrideProp,
  saving = false,
  onUpdateStorePayload,
}: StorefrontCmsWorkspaceProps) {
  const { storeData, setThemeOverride: ctxSetThemeOverride } = useStore();
  const effectiveShippingRates = shippingRatesProp ?? storeData?.shippingRates ?? [];
  const effectiveOrders = ordersProp ?? storeData?.orders ?? [];
  const effectiveSetThemeOverride = setThemeOverrideProp ?? ctxSetThemeOverride;

  const [subTab, setSubTab] = useState<CmsSubTab>(() =>
    resolveCmsSubTab(activeTab, null, initialSubTab)
  );
  const [shippingResetSignal, setShippingResetSignal] = useState(0);

  useBrowserUrlSync((params) => {
    setSubTab(resolveCmsSubTab(activeTab, params.get('subtab'), initialSubTab));
  });

  const handleSelectSubTab = (next: CmsSubTab) => {
    setSubTab(next);
    updateUrlQueryParams({
      tab: 'storefront_cms',
      subtab: next === 'landing' ? null : next,
    });
  };

  const drafts = useStorefrontCmsDrafts({
    settings,
    products,
    categories,
    shippingRates: effectiveShippingRates,
    setThemeOverride: effectiveSetThemeOverride,
    onUpdateStorePayload,
  });

  const onlineVisibleCount = useMemo(
    () => drafts.productsDraft.filter((p) => p.showOnline !== false).length,
    [drafts.productsDraft]
  );

  const handleResetActiveTab = () => {
    drafts.resetTab(subTab);
    if (subTab === 'checkout') {
      setShippingResetSignal((n) => n + 1);
    }
  };

  const handleSaveActiveTab = async () => {
    switch (subTab) {
      case 'landing':
        await drafts.saveLanding();
        break;
      case 'theme':
        await drafts.saveTheme();
        break;
      case 'products':
        await drafts.saveProductsAndRules();
        break;
      case 'local_delivery':
        await drafts.saveLocalDelivery();
        break;
      case 'checkout':
        await drafts.saveCheckoutPayment();
        break;
      case 'content_pricing':
        await drafts.saveContentPricing();
        break;
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-cairo font-extrabold text-base text-slate-900">
              المتجر الإلكتروني (الهبوط • الهوية والثيمات • المنتجات والأقسام • التوصيل • الدفع والشحن)
            </h2>
            <p className="text-xs text-slate-500">
              المنطقة الوحيدة والحصرية للتحكم في كل إعدادات الموقع الإلكتروني: الواجهة، المظهر، ظهور الأصناف والأقسام، التوصيل المحلي، والدفع والشحن مع معاينة حية قبل النشر.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            target="_blank"
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>معاينة المتجر الآن</span>
          </Link>
        </div>
      </div>

      {/* 5 Organized Sub-Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
        {([
          {
            id: 'landing' as const,
            label: '١. صفحة الهبوط (الرئيسية)',
            icon: <LayoutTemplate className="w-4 h-4" />,
            dirty: drafts.landingDirty,
          },
          {
            id: 'theme' as const,
            label: '٢. الهوية والسمات',
            icon: <Palette className="w-4 h-4" />,
            dirty: drafts.themeDirty,
          },
          {
            id: 'products' as const,
            label: `٣. المنتجات والأقسام (${onlineVisibleCount}/${drafts.productsDraft.length} ظاهر)`,
            icon: <ShoppingBag className="w-4 h-4" />,
            dirty: drafts.productsDirty,
          },
          {
            id: 'local_delivery' as const,
            label: '٤. التوصيل المحلي والقرى',
            icon: <MapPin className="w-4 h-4" />,
            dirty: drafts.localDeliveryDirty,
          },
          {
            id: 'checkout' as const,
            label: '٥. الدفع والشحن والمحافظات',
            icon: <CreditCard className="w-4 h-4" />,
            dirty: drafts.checkoutDirty,
          },
          {
            id: 'content_pricing' as const,
            label: '٦. البوكسات والبن والأسئلة والفرع',
            icon: <Sliders className="w-4 h-4" />,
            dirty: drafts.contentPricingDirty,
          },
        ] as const).map((tab) => (
          <a
            key={tab.id}
            href={buildUrlWithParams('/admin', {
              tab: 'storefront_cms',
              subtab: tab.id === 'landing' ? null : tab.id,
            })}
            onClick={(e) => {
              e.preventDefault();
              handleSelectSubTab(tab.id);
            }}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              subTab === tab.id
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.dirty && (
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  subTab === tab.id ? 'bg-amber-300' : 'bg-amber-500'
                }`}
                title="تعديلات مسودة غير محفوظة"
              />
            )}
          </a>
        ))}
      </div>

      {/* Split-Screen Studio: Section Controls (Right) + Live Miniature Preview (Left) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 min-w-0 space-y-4">
          {subTab === 'landing' && (
            <StorefrontLandingTab
              pageDraft={drafts.pageDraft}
              setPageDraft={drafts.setPageDraft}
              announcementText={drafts.announcementText}
              setAnnouncementText={drafts.setAnnouncementText}
              isDirty={drafts.landingDirty}
              onReset={drafts.resetLandingDraft}
              saving={saving}
              onSubmit={drafts.saveLanding}
            />
          )}

          {subTab === 'theme' && (
            <StorefrontThemeTab
              settings={settings}
              themeDraft={drafts.themeDraft}
              setThemeDraft={drafts.setThemeDraft}
              isDirty={drafts.themeDirty}
              saving={saving}
              onSave={() => void drafts.saveTheme()}
              onReset={drafts.resetThemeDraft}
            />
          )}

          {subTab === 'products' && (
            <StorefrontProductsTab
              products={drafts.productsDraft}
              categories={drafts.categoriesDraft}
              showOutOfStock={drafts.showOutOfStock}
              setShowOutOfStock={drafts.setShowOutOfStock}
              defaultSort={drafts.defaultSort}
              setDefaultSort={drafts.setDefaultSort}
              modifiedProductIds={drafts.modifiedProductIds}
              modifiedCategoryIds={drafts.modifiedCategoryIds}
              isDirty={drafts.productsDirty}
              dirtyCount={drafts.productsDirtyCount}
              saving={saving}
              onSaveAll={() => void drafts.saveProductsAndRules()}
              onResetDraft={drafts.resetProductsDraft}
              onToggleProductOnline={drafts.toggleProductOnlineDraft}
              onBulkToggleProductsOnline={drafts.bulkToggleProductsOnlineDraft}
              onUpdateProductSlug={drafts.updateProductSlugDraft}
              onToggleCategoryOnline={drafts.toggleCategoryOnlineDraft}
            />
          )}

          {subTab === 'local_delivery' && (
            <StorefrontLocalDeliveryTab
              settings={settings}
              enableVillageBatchesDraft={drafts.enableVillageBatchesDraft}
              setEnableVillageBatchesDraft={drafts.setEnableVillageBatchesDraft}
              cityNameDraft={drafts.cityNameDraft}
              setCityNameDraft={drafts.setCityNameDraft}
              bandarShippingCostDraft={drafts.bandarShippingCostDraft}
              setBandarShippingCostDraft={drafts.setBandarShippingCostDraft}
              villagesShippingCostDraft={drafts.villagesShippingCostDraft}
              setVillagesShippingCostDraft={drafts.setVillagesShippingCostDraft}
              minOrderVillagesDraft={drafts.minOrderVillagesDraft}
              setMinOrderVillagesDraft={drafts.setMinOrderVillagesDraft}
              bandarZonesText={drafts.bandarZonesText}
              setBandarZonesText={drafts.setBandarZonesText}
              villageZonesText={drafts.villageZonesText}
              setVillageZonesText={drafts.setVillageZonesText}
              deliveryBatchesText={drafts.deliveryBatchesText}
              setDeliveryBatchesText={drafts.setDeliveryBatchesText}
              isDirty={drafts.localDeliveryDirty}
              onReset={drafts.resetLocalDeliveryDraft}
              saving={saving}
              onSubmit={drafts.saveLocalDelivery}
            />
          )}

          {subTab === 'checkout' && (
            <StorefrontCheckoutPaymentTab
              settings={settings}
              shippingRates={effectiveShippingRates}
              orders={effectiveOrders}
              pageDraft={drafts.pageDraft}
              setPageDraft={drafts.setPageDraft}
              minOnlineOrder={drafts.minOnlineOrder}
              setMinOnlineOrder={drafts.setMinOnlineOrder}
              freeShipLocal={drafts.freeShipLocal}
              setFreeShipLocal={drafts.setFreeShipLocal}
              freeShipGov={drafts.freeShipGov}
              setFreeShipGov={drafts.setFreeShipGov}
              instapayAddress={drafts.instapayAddress}
              setInstapayAddress={drafts.setInstapayAddress}
              vodafoneCashNumber={drafts.vodafoneCashNumber}
              setVodafoneCashNumber={drafts.setVodafoneCashNumber}
              checkoutSuccessNote={drafts.checkoutSuccessNote}
              setCheckoutSuccessNote={drafts.setCheckoutSuccessNote}
              onDraftShippingRatesChange={drafts.setShippingRatesDraft}
              shippingResetSignal={shippingResetSignal}
              isDirty={drafts.checkoutDirty}
              onReset={handleResetActiveTab}
              saving={saving}
              onSubmit={drafts.saveCheckoutPayment}
              onUpdateStorePayload={onUpdateStorePayload}
            />
          )}

          {subTab === 'content_pricing' && (
            <StorefrontDynamicContentTab
              settings={settings}
              pageDraft={drafts.pageDraft}
              setPageDraft={drafts.setPageDraft}
              isDirty={drafts.contentPricingDirty}
              onReset={drafts.resetContentPricingDraft}
              saving={saving}
              onSubmit={drafts.saveContentPricing}
            />
          )}
        </div>

        <div className="xl:col-span-5 xl:sticky xl:top-4 min-w-0">
          <StorefrontLivePreviewPane
            section={subTab}
            payload={drafts.previewPayload}
            isDirty={drafts.isTabDirty(subTab)}
            saving={saving}
            onResetDraft={handleResetActiveTab}
            onSaveDraft={() => void handleSaveActiveTab()}
          />
        </div>
      </div>
    </div>
  );
}
