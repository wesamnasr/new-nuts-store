'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CreditCard,
  ExternalLink,
  Globe,
  LayoutTemplate,
  MapPin,
  Palette,
  ShoppingBag,
} from 'lucide-react';
import type {
  Category,
  Order,
  Product,
  ShippingRate,
  StorePageContent,
  StoreSettings,
  StoreThemeConfig,
} from '@/types/store';
import { useStore } from '@/context/StoreContext';
import { formatCategoryName, getResolvedPageContent } from '@/lib/defaults';
import { buildUrlWithParams, updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import type { AdminTab } from '@/features/admin/admin.constants';
import StorefrontLandingTab from '@/features/storefront/cms/StorefrontLandingTab';
import StorefrontThemeTab from '@/features/storefront/cms/StorefrontThemeTab';
import StorefrontProductsTab from '@/features/storefront/cms/StorefrontProductsTab';
import StorefrontLocalDeliveryTab from '@/features/storefront/cms/StorefrontLocalDeliveryTab';
import StorefrontCheckoutPaymentTab from '@/features/storefront/cms/StorefrontCheckoutPaymentTab';

export type CmsSubTab = 'landing' | 'theme' | 'products' | 'local_delivery' | 'checkout';

const VALID_CMS_SUBTABS: ReadonlyArray<CmsSubTab> = [
  'landing',
  'theme',
  'products',
  'local_delivery',
  'checkout',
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

  const resolvedContent = useMemo(() => getResolvedPageContent(settings), [settings]);
  const [pageDraft, setPageDraft] = useState<StorePageContent>(resolvedContent);
  const [announcementText, setAnnouncementText] = useState(settings.announcementText || '');
  const [showOutOfStock, setShowOutOfStock] = useState(
    settings.storefrontShowOutOfStock !== false
  );
  const [defaultSort, setDefaultSort] = useState<
    'featured' | 'price_asc' | 'price_desc' | 'newest'
  >(settings.storefrontDefaultSort || 'featured');

  const lastSyncedSigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify({
      announcementText: settings.announcementText,
      storefrontShowOutOfStock: settings.storefrontShowOutOfStock,
      storefrontDefaultSort: settings.storefrontDefaultSort,
      pageContent: settings.pageContent,
    });
    if (sig === lastSyncedSigRef.current) return;
    lastSyncedSigRef.current = sig;
    setPageDraft(resolvedContent);
    setAnnouncementText(settings.announcementText || '');
    setShowOutOfStock(settings.storefrontShowOutOfStock !== false);
    setDefaultSort(settings.storefrontDefaultSort || 'featured');
  }, [settings, resolvedContent]);

  const onlineVisibleCount = useMemo(
    () => products.filter((p) => p.showOnline !== false).length,
    [products]
  );

  const handleSaveLanding = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateStorePayload(
      {
        settings: {
          ...settings,
          announcementText,
          pageContent: pageDraft,
        },
      },
      'تم حفظ إعدادات صفحة الهبوط للمتجر الإلكتروني بنجاح'
    );
  };

  const handleSaveStorefrontShopRules = async () => {
    await onUpdateStorePayload(
      {
        settings: {
          ...settings,
          storefrontShowOutOfStock: showOutOfStock,
          storefrontDefaultSort: defaultSort,
        },
      },
      'تم حفظ إعدادات عرض المنتجات في المتجر الإلكتروني'
    );
  };

  const toggleProductOnline = async (prodId: string) => {
    const updated = products.map((p) =>
      p.id === prodId ? { ...p, showOnline: p.showOnline === false ? true : false } : p
    );
    await onUpdateStorePayload({ products: updated }, 'تم تحديث ظهور المنتج على المتجر الأونلاين');
  };

  const bulkToggleProductsOnline = async (productIds: string[], showOnline: boolean) => {
    if (productIds.length === 0) return;
    const idSet = new Set(productIds);
    const updated = products.map((p) => (idSet.has(p.id) ? { ...p, showOnline } : p));
    await onUpdateStorePayload(
      { products: updated },
      showOnline
        ? 'تم إظهار المنتجات المحددة على المتجر الإلكتروني'
        : 'تم إخفاء المنتجات المحددة عن المتجر الإلكتروني'
    );
  };

  const updateProductSlug = async (prodId: string, nextSlug: string) => {
    const clean = nextSlug.trim();
    if (!clean) return;
    const updated = products.map((p) => (p.id === prodId ? { ...p, slug: clean } : p));
    await onUpdateStorePayload({ products: updated }, 'تم تحديث رابط المنتج بالمتجر الإلكتروني');
  };

  const toggleCategoryOnline = async (cat: Category) => {
    const nextOnline = cat.showOnline === false;
    const updated = categories.map((c) =>
      c.id === cat.id ? { ...c, showOnline: nextOnline } : c
    );
    await onUpdateStorePayload(
      { categories: updated },
      nextOnline
        ? `تم إظهار قسم «${formatCategoryName(cat.name)}» على المتجر الإلكتروني`
        : `تم إخفاء قسم «${formatCategoryName(cat.name)}» عن المتجر الإلكتروني`
    );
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
              المنطقة الوحيدة والحصرية للتحكم في كل إعدادات الموقع الإلكتروني: الواجهة، المظهر، ظهور الأصناف والأقسام، التوصيل المحلي، والدفع والشحن.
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
          },
          {
            id: 'theme' as const,
            label: '٢. الهوية والسمات',
            icon: <Palette className="w-4 h-4" />,
          },
          {
            id: 'products' as const,
            label: `٣. المنتجات والأقسام (${onlineVisibleCount}/${products.length} ظاهر)`,
            icon: <ShoppingBag className="w-4 h-4" />,
          },
          {
            id: 'local_delivery' as const,
            label: '٤. التوصيل المحلي والقرى',
            icon: <MapPin className="w-4 h-4" />,
          },
          {
            id: 'checkout' as const,
            label: '٥. الدفع والشحن والمحافظات',
            icon: <CreditCard className="w-4 h-4" />,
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
          </a>
        ))}
      </div>

      {subTab === 'landing' && (
        <StorefrontLandingTab
          pageDraft={pageDraft}
          setPageDraft={setPageDraft}
          announcementText={announcementText}
          setAnnouncementText={setAnnouncementText}
          saving={saving}
          onSubmit={handleSaveLanding}
        />
      )}

      {subTab === 'theme' && (
        <StorefrontThemeTab
          settings={settings}
          saving={saving}
          setThemeOverride={effectiveSetThemeOverride}
          onUpdateStorePayload={onUpdateStorePayload}
        />
      )}

      {subTab === 'products' && (
        <StorefrontProductsTab
          products={products}
          categories={categories}
          showOutOfStock={showOutOfStock}
          setShowOutOfStock={setShowOutOfStock}
          defaultSort={defaultSort}
          setDefaultSort={setDefaultSort}
          saving={saving}
          onSaveRules={() => void handleSaveStorefrontShopRules()}
          onToggleProductOnline={(id) => void toggleProductOnline(id)}
          onBulkToggleProductsOnline={(ids, showOnline) =>
            void bulkToggleProductsOnline(ids, showOnline)
          }
          onUpdateProductSlug={(id, slug) => void updateProductSlug(id, slug)}
          onToggleCategoryOnline={(cat) => void toggleCategoryOnline(cat)}
        />
      )}

      {subTab === 'local_delivery' && (
        <StorefrontLocalDeliveryTab
          settings={settings}
          saving={saving}
          onUpdateStorePayload={onUpdateStorePayload}
        />
      )}

      {subTab === 'checkout' && (
        <StorefrontCheckoutPaymentTab
          settings={settings}
          shippingRates={effectiveShippingRates}
          orders={effectiveOrders}
          pageDraft={pageDraft}
          setPageDraft={setPageDraft}
          saving={saving}
          onUpdateStorePayload={onUpdateStorePayload}
        />
      )}
    </div>
  );
}
