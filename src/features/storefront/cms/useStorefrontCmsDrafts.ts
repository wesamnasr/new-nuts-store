'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Category,
  Product,
  ShippingRate,
  StorePageContent,
  StoreSettings,
  StoreThemeConfig,
} from '@/types/store';
import {
  formatCategoryName,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getResolvedThemeConfig,
} from '@/lib/defaults';
import type {
  CmsPreviewSection,
  CmsPreviewStoreOverride,
} from '@/features/storefront/cms/preview-protocol';
import {
  buildCmsPreviewPayload,
  computeContentPricingDirty,
  computeLandingDirty,
  computeModifiedCategoryIds,
  computeModifiedProductIds,
  computeThemeDirty,
} from '@/features/storefront/cms/cms-drafts.helpers';
import { useCmsLocalAndCheckoutDrafts } from '@/features/storefront/cms/useCmsLocalAndCheckoutDrafts';

interface UseStorefrontCmsDraftsParams {
  settings: StoreSettings;
  products: Product[];
  categories: Category[];
  shippingRates: ShippingRate[];
  setThemeOverride?: (cfg: StoreThemeConfig | null) => void;
  onUpdateStorePayload: (
    partial: Record<string, unknown>,
    successMessage: string
  ) => Promise<void | boolean>;
}

export function useStorefrontCmsDrafts({
  settings,
  products,
  categories,
  shippingRates,
  setThemeOverride,
  onUpdateStorePayload,
}: UseStorefrontCmsDraftsParams) {
  const resolvedContent = useMemo(() => getResolvedPageContent(settings), [settings]);
  const resolvedTheme = useMemo(() => getResolvedThemeConfig(settings), [settings]);
  const resolvedFlags = useMemo(() => getResolvedFeatureFlags(settings), [settings]);

  // 1. Landing + Checkout shared pageContent draft
  const [pageDraft, setPageDraft] = useState<StorePageContent>(resolvedContent);
  const [announcementText, setAnnouncementText] = useState<string>(settings.announcementText || '');

  // 2. Theme draft
  const [themeDraft, setThemeDraft] = useState<StoreThemeConfig>(resolvedTheme);

  // 3. Products & Categories drafts
  const [productsDraft, setProductsDraft] = useState<Product[]>(products);
  const [categoriesDraft, setCategoriesDraft] = useState<Category[]>(categories);
  const [showOutOfStock, setShowOutOfStock] = useState<boolean>(
    settings.storefrontShowOutOfStock !== false
  );
  const [defaultSort, setDefaultSort] = useState<'featured' | 'price_asc' | 'price_desc' | 'newest'>(
    settings.storefrontDefaultSort || 'featured'
  );

  // 4 & 5. Local Delivery + Checkout & Shipping drafts
  const logistics = useCmsLocalAndCheckoutDrafts({
    settings,
    shippingRates,
    resolvedContent,
    resolvedFlags,
    pageDraft,
    setPageDraft,
    onUpdateStorePayload,
  });

  // Sync from incoming server props only when server snapshot actually changes
  const landingSigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify({
      announcementText: settings.announcementText || '',
      pageContent: settings.pageContent || null,
    });
    if (sig === landingSigRef.current) return;
    landingSigRef.current = sig;
    setPageDraft(resolvedContent);
    setAnnouncementText(settings.announcementText || '');
  }, [settings.announcementText, settings.pageContent, resolvedContent]);

  const themeSigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify(settings.themeConfig || null);
    if (sig === themeSigRef.current) return;
    themeSigRef.current = sig;
    setThemeDraft(resolvedTheme);
  }, [settings.themeConfig, resolvedTheme]);

  const productsSigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify({
      products: products.map((p) => ({ id: p.id, showOnline: p.showOnline, slug: p.slug })),
      categories: categories.map((c) => ({ id: c.id, showOnline: c.showOnline })),
      storefrontShowOutOfStock: settings.storefrontShowOutOfStock,
      storefrontDefaultSort: settings.storefrontDefaultSort,
    });
    if (sig === productsSigRef.current) return;
    productsSigRef.current = sig;
    setProductsDraft(products);
    setCategoriesDraft(categories);
    setShowOutOfStock(settings.storefrontShowOutOfStock !== false);
    setDefaultSort(settings.storefrontDefaultSort || 'featured');
  }, [products, categories, settings.storefrontShowOutOfStock, settings.storefrontDefaultSort]);

  const landingDirty = useMemo(
    () => computeLandingDirty(announcementText, settings, pageDraft, resolvedContent),
    [announcementText, settings, pageDraft, resolvedContent]
  );

  const contentPricingDirty = useMemo(
    () => computeContentPricingDirty(pageDraft, resolvedContent),
    [pageDraft, resolvedContent]
  );

  const themeDirty = useMemo(
    () => computeThemeDirty(themeDraft, resolvedTheme),
    [themeDraft, resolvedTheme]
  );

  const modifiedProductIds = useMemo(
    () => computeModifiedProductIds(products, productsDraft),
    [products, productsDraft]
  );

  const modifiedCategoryIds = useMemo(
    () => computeModifiedCategoryIds(categories, categoriesDraft),
    [categories, categoriesDraft]
  );

  const rulesDirty = useMemo(
    () =>
      showOutOfStock !== (settings.storefrontShowOutOfStock !== false) ||
      defaultSort !== (settings.storefrontDefaultSort || 'featured'),
    [showOutOfStock, defaultSort, settings.storefrontShowOutOfStock, settings.storefrontDefaultSort]
  );

  const productsDirtyCount =
    modifiedProductIds.size + modifiedCategoryIds.size + (rulesDirty ? 1 : 0);
  const productsDirty = productsDirtyCount > 0;

  const previewPayload = useMemo<CmsPreviewStoreOverride>(
    () =>
      buildCmsPreviewPayload({
        settings,
        resolvedFlags,
        announcementText,
        pageDraft,
        themeDraft,
        showOutOfStock,
        defaultSort,
        enableVillageBatchesDraft: logistics.enableVillageBatchesDraft,
        cityNameDraft: logistics.cityNameDraft,
        bandarShippingCostDraft: logistics.bandarShippingCostDraft,
        villagesShippingCostDraft: logistics.villagesShippingCostDraft,
        minOrderVillagesDraft: logistics.minOrderVillagesDraft,
        bandarZonesText: logistics.bandarZonesText,
        villageZonesText: logistics.villageZonesText,
        deliveryBatchesText: logistics.deliveryBatchesText,
        minOnlineOrder: logistics.minOnlineOrder,
        freeShipLocal: logistics.freeShipLocal,
        freeShipGov: logistics.freeShipGov,
        instapayAddress: logistics.instapayAddress,
        vodafoneCashNumber: logistics.vodafoneCashNumber,
        checkoutSuccessNote: logistics.checkoutSuccessNote,
        productsDraft,
        categoriesDraft,
        shippingRatesDraft: logistics.shippingRatesDraft,
      }),
    [
      settings,
      resolvedFlags,
      announcementText,
      pageDraft,
      themeDraft,
      showOutOfStock,
      defaultSort,
      logistics.enableVillageBatchesDraft,
      logistics.cityNameDraft,
      logistics.bandarShippingCostDraft,
      logistics.villagesShippingCostDraft,
      logistics.minOrderVillagesDraft,
      logistics.bandarZonesText,
      logistics.villageZonesText,
      logistics.deliveryBatchesText,
      logistics.minOnlineOrder,
      logistics.freeShipLocal,
      logistics.freeShipGov,
      logistics.instapayAddress,
      logistics.vodafoneCashNumber,
      logistics.checkoutSuccessNote,
      productsDraft,
      categoriesDraft,
      logistics.shippingRatesDraft,
    ]
  );

  const toggleProductOnlineDraft = useCallback((prodId: string) => {
    setProductsDraft((prev) =>
      prev.map((p) => (p.id === prodId ? { ...p, showOnline: p.showOnline === false } : p))
    );
  }, []);

  const bulkToggleProductsOnlineDraft = useCallback((productIds: string[], showOnline: boolean) => {
    if (productIds.length === 0) return;
    const idSet = new Set(productIds);
    setProductsDraft((prev) => prev.map((p) => (idSet.has(p.id) ? { ...p, showOnline } : p)));
  }, []);

  const updateProductSlugDraft = useCallback((prodId: string, nextSlug: string) => {
    const clean = nextSlug.trim();
    if (!clean) return;
    setProductsDraft((prev) => prev.map((p) => (p.id === prodId ? { ...p, slug: clean } : p)));
  }, []);

  const toggleCategoryOnlineDraft = useCallback((cat: Category) => {
    const nextOnline = cat.showOnline === false;
    setCategoriesDraft((prev) =>
      prev.map((c) => (c.id === cat.id ? { ...c, showOnline: nextOnline } : c))
    );
  }, []);

  const resetLandingDraft = useCallback(() => {
    setPageDraft((prev) => ({
      ...prev,
      showAnnouncementBar: resolvedContent.showAnnouncementBar,
      heroTitlePrefix: resolvedContent.heroTitlePrefix,
      heroTitleHighlight: resolvedContent.heroTitleHighlight,
      heroTitleSuffix: resolvedContent.heroTitleSuffix,
      heroDescription: resolvedContent.heroDescription,
      heroPrimaryCtaText: resolvedContent.heroPrimaryCtaText,
      heroPrimaryCtaUrl: resolvedContent.heroPrimaryCtaUrl,
      heroImage: resolvedContent.heroImage,
      showFlashDealsSection: resolvedContent.showFlashDealsSection,
      showCustomBoxBanner: resolvedContent.showCustomBoxBanner,
      showMixedBoxesSection: resolvedContent.showMixedBoxesSection,
      showCoffeeBlenderBanner: resolvedContent.showCoffeeBlenderBanner,
      showCouponsSection: resolvedContent.showCouponsSection,
      showTrustSection: resolvedContent.showTrustSection,
      showFloatingWhatsapp: resolvedContent.showFloatingWhatsapp,
    }));
    setAnnouncementText(settings.announcementText || '');
  }, [resolvedContent, settings.announcementText]);

  const resetThemeDraft = useCallback(() => setThemeDraft(resolvedTheme), [resolvedTheme]);

  const resetContentPricingDraft = useCallback(() => {
    setPageDraft((prev) => ({
      ...prev,
      partitionedBoxPresets: resolvedContent.partitionedBoxPresets,
      coffeeBlenderConfig: resolvedContent.coffeeBlenderConfig,
      heroReelClips: resolvedContent.heroReelClips,
      trustFeatures: resolvedContent.trustFeatures,
      faqItems: resolvedContent.faqItems,
      branchBadgeLabel: resolvedContent.branchBadgeLabel,
      branchExteriorImage: resolvedContent.branchExteriorImage,
      branchInteriorImage: resolvedContent.branchInteriorImage,
      aboutZones: resolvedContent.aboutZones,
    }));
  }, [resolvedContent]);

  const resetProductsDraft = useCallback(() => {
    setProductsDraft(products);
    setCategoriesDraft(categories);
    setShowOutOfStock(settings.storefrontShowOutOfStock !== false);
    setDefaultSort(settings.storefrontDefaultSort || 'featured');
  }, [products, categories, settings.storefrontShowOutOfStock, settings.storefrontDefaultSort]);

  const saveLanding = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const baseContent = getResolvedPageContent(settings);
      await onUpdateStorePayload(
        {
          settings: {
            ...settings,
            announcementText,
            pageContent: {
              ...baseContent,
              showAnnouncementBar: pageDraft.showAnnouncementBar,
              heroTitlePrefix: pageDraft.heroTitlePrefix,
              heroTitleHighlight: pageDraft.heroTitleHighlight,
              heroTitleSuffix: pageDraft.heroTitleSuffix,
              heroDescription: pageDraft.heroDescription,
              heroPrimaryCtaText: pageDraft.heroPrimaryCtaText,
              heroPrimaryCtaUrl: pageDraft.heroPrimaryCtaUrl,
              heroImage: pageDraft.heroImage,
              showFlashDealsSection: pageDraft.showFlashDealsSection,
              showCustomBoxBanner: pageDraft.showCustomBoxBanner,
              showMixedBoxesSection: pageDraft.showMixedBoxesSection,
              showCoffeeBlenderBanner: pageDraft.showCoffeeBlenderBanner,
              showCouponsSection: pageDraft.showCouponsSection,
              showTrustSection: pageDraft.showTrustSection,
              showFloatingWhatsapp: pageDraft.showFloatingWhatsapp,
            },
          },
        },
        'تم حفظ ونشر إعدادات صفحة الهبوط على المتجر اللايف بنجاح'
      );
    },
    [settings, announcementText, pageDraft, onUpdateStorePayload]
  );

  const saveTheme = useCallback(async () => {
    const res = await onUpdateStorePayload(
      { settings: { ...settings, themeConfig: themeDraft } },
      'تم حفظ ونشر الهوية والثيم على كامل المتجر الإلكتروني بنجاح'
    );
    if (res !== false) setThemeOverride?.(themeDraft);
  }, [settings, themeDraft, setThemeOverride, onUpdateStorePayload]);

  const saveContentPricing = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const baseContent = getResolvedPageContent(settings);
      await onUpdateStorePayload(
        {
          settings: {
            ...settings,
            pageContent: {
              ...baseContent,
              partitionedBoxPresets: pageDraft.partitionedBoxPresets,
              coffeeBlenderConfig: pageDraft.coffeeBlenderConfig,
              heroReelClips: pageDraft.heroReelClips,
              trustFeatures: pageDraft.trustFeatures,
              faqItems: pageDraft.faqItems,
              branchBadgeLabel: pageDraft.branchBadgeLabel,
              branchExteriorImage: pageDraft.branchExteriorImage,
              branchInteriorImage: pageDraft.branchInteriorImage,
              aboutZones: pageDraft.aboutZones,
            },
          },
        },
        'تم حفظ ونشر أسعار البوكسات والبن والأسئلة الشائعة وصور الفرع على اللايف بنجاح'
      );
    },
    [settings, pageDraft, onUpdateStorePayload]
  );

  const saveProductsAndRules = useCallback(async () => {
    const payload: Record<string, unknown> = {};
    if (rulesDirty) {
      payload.settings = {
        ...settings,
        storefrontShowOutOfStock: showOutOfStock,
        storefrontDefaultSort: defaultSort,
      };
    }
    if (modifiedProductIds.size > 0) payload.products = productsDraft;
    if (modifiedCategoryIds.size > 0) payload.categories = categoriesDraft;
    if (Object.keys(payload).length === 0) return;

    const firstModCat = categoriesDraft.find((c) => modifiedCategoryIds.has(c.id));
    const msg =
      modifiedCategoryIds.size === 1 && modifiedProductIds.size === 0 && !rulesDirty && firstModCat
        ? firstModCat.showOnline !== false
          ? `تم حفظ ونشر إظهار قسم «${formatCategoryName(firstModCat.name)}»`
          : `تم حفظ ونشر إخفاء قسم «${formatCategoryName(firstModCat.name)}»`
        : 'تم حفظ ونشر تعديلات المنتجات والأقسام على المتجر الإلكتروني بنجاح';
    await onUpdateStorePayload(payload, msg);
  }, [
    rulesDirty,
    settings,
    showOutOfStock,
    defaultSort,
    modifiedProductIds.size,
    productsDraft,
    modifiedCategoryIds,
    categoriesDraft,
    onUpdateStorePayload,
  ]);

  const isTabDirty = useCallback(
    (tab: CmsPreviewSection): boolean => {
      if (tab === 'landing') return landingDirty;
      if (tab === 'theme') return themeDirty;
      if (tab === 'products') return productsDirty;
      if (tab === 'local_delivery') return logistics.localDeliveryDirty;
      if (tab === 'content_pricing') return contentPricingDirty;
      return logistics.checkoutDirty;
    },
    [
      landingDirty,
      themeDirty,
      productsDirty,
      logistics.localDeliveryDirty,
      contentPricingDirty,
      logistics.checkoutDirty,
    ]
  );

  const resetTab = useCallback(
    (tab: CmsPreviewSection) => {
      if (tab === 'landing') resetLandingDraft();
      else if (tab === 'theme') resetThemeDraft();
      else if (tab === 'products') resetProductsDraft();
      else if (tab === 'local_delivery') logistics.resetLocalDeliveryDraft();
      else if (tab === 'content_pricing') resetContentPricingDraft();
      else logistics.resetCheckoutDraft();
    },
    [
      resetLandingDraft,
      resetThemeDraft,
      resetProductsDraft,
      logistics.resetLocalDeliveryDraft,
      resetContentPricingDraft,
      logistics.resetCheckoutDraft,
    ]
  );

  return {
    pageDraft,
    setPageDraft,
    announcementText,
    setAnnouncementText,
    landingDirty,
    resetLandingDraft,
    saveLanding,
    themeDraft,
    setThemeDraft,
    themeDirty,
    resetThemeDraft,
    saveTheme,
    productsDraft,
    categoriesDraft,
    showOutOfStock,
    setShowOutOfStock,
    defaultSort,
    setDefaultSort,
    modifiedProductIds,
    modifiedCategoryIds,
    productsDirtyCount,
    productsDirty,
    toggleProductOnlineDraft,
    bulkToggleProductsOnlineDraft,
    updateProductSlugDraft,
    toggleCategoryOnlineDraft,
    resetProductsDraft,
    saveProductsAndRules,
    ...logistics,
    contentPricingDirty,
    resetContentPricingDraft,
    saveContentPricing,
    previewPayload,
    isTabDirty,
    resetTab,
  };
}
