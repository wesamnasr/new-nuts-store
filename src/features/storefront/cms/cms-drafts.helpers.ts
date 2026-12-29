import type {
  Category,
  Product,
  ShippingRate,
  StoreFeatureFlags,
  StorePageContent,
  StoreSettings,
  StoreThemeConfig,
} from '@/types/store';
import {
  getCityName,
  getResolvedBandarZones,
  getResolvedDeliveryBatches,
  getResolvedVillageZones,
} from '@/lib/defaults';
import { parseNonNegNum } from '@/lib/form-guards';
import type { CmsPreviewStoreOverride } from '@/features/storefront/cms/preview-protocol';

export function splitNonEmptyLines(text: string): string[] {
  return text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function computeLandingDirty(
  announcementText: string,
  settings: StoreSettings,
  pageDraft: StorePageContent,
  resolvedContent: StorePageContent
): boolean {
  if ((announcementText || '') !== (settings.announcementText || '')) return true;
  return (
    pageDraft.showAnnouncementBar !== resolvedContent.showAnnouncementBar ||
    pageDraft.heroTitlePrefix !== resolvedContent.heroTitlePrefix ||
    pageDraft.heroTitleHighlight !== resolvedContent.heroTitleHighlight ||
    pageDraft.heroTitleSuffix !== resolvedContent.heroTitleSuffix ||
    pageDraft.heroDescription !== resolvedContent.heroDescription ||
    pageDraft.heroPrimaryCtaText !== resolvedContent.heroPrimaryCtaText ||
    (pageDraft.heroPrimaryCtaUrl || '') !== (resolvedContent.heroPrimaryCtaUrl || '') ||
    pageDraft.heroImage !== resolvedContent.heroImage ||
    (pageDraft.showFlashDealsSection !== false) !== (resolvedContent.showFlashDealsSection !== false) ||
    (pageDraft.showCustomBoxBanner !== false) !== (resolvedContent.showCustomBoxBanner !== false) ||
    (pageDraft.showMixedBoxesSection !== false) !== (resolvedContent.showMixedBoxesSection !== false) ||
    (pageDraft.showCoffeeBlenderBanner !== false) !== (resolvedContent.showCoffeeBlenderBanner !== false) ||
    (pageDraft.showCouponsSection !== false) !== (resolvedContent.showCouponsSection !== false) ||
    (pageDraft.showTrustSection !== false) !== (resolvedContent.showTrustSection !== false) ||
    (pageDraft.showFloatingWhatsapp !== false) !== (resolvedContent.showFloatingWhatsapp !== false)
  );
}

export function computeThemeDirty(
  themeDraft: StoreThemeConfig,
  resolvedTheme: StoreThemeConfig
): boolean {
  return (
    themeDraft.themeId !== resolvedTheme.themeId ||
    themeDraft.borderRadius !== resolvedTheme.borderRadius ||
    themeDraft.heroLayout !== resolvedTheme.heroLayout ||
    themeDraft.navbarStyle !== resolvedTheme.navbarStyle ||
    themeDraft.cardStyle !== resolvedTheme.cardStyle
  );
}

export function computeModifiedProductIds(
  products: Product[],
  productsDraft: Product[]
): Set<string> {
  const liveMap = new Map(products.map((p) => [p.id, p]));
  const changed = new Set<string>();
  for (const draft of productsDraft) {
    const live = liveMap.get(draft.id);
    if (!live) continue;
    if ((draft.showOnline !== false) !== (live.showOnline !== false) || draft.slug !== live.slug) {
      changed.add(draft.id);
    }
  }
  return changed;
}

export function computeModifiedCategoryIds(
  categories: Category[],
  categoriesDraft: Category[]
): Set<string> {
  const liveMap = new Map(categories.map((c) => [c.id, c]));
  const changed = new Set<string>();
  for (const draft of categoriesDraft) {
    const live = liveMap.get(draft.id);
    if (!live) continue;
    if ((draft.showOnline !== false) !== (live.showOnline !== false)) {
      changed.add(draft.id);
    }
  }
  return changed;
}

export function computeLocalDeliveryDirty(params: {
  enableVillageBatchesDraft: boolean;
  resolvedEnableVillageBatches: boolean;
  cityNameDraft: string;
  bandarShippingCostDraft: string;
  villagesShippingCostDraft: string;
  minOrderVillagesDraft: string;
  bandarZonesText: string;
  villageZonesText: string;
  deliveryBatchesText: string;
  settings: StoreSettings;
}): boolean {
  const { settings } = params;
  return (
    params.enableVillageBatchesDraft !== params.resolvedEnableVillageBatches ||
    params.cityNameDraft !== getCityName(settings) ||
    params.bandarShippingCostDraft !== String(settings.bandarShippingCost ?? 15) ||
    params.villagesShippingCostDraft !== String(settings.villagesShippingCost ?? 30) ||
    params.minOrderVillagesDraft !==
      String(settings.minOrderVillages ?? settings.villageMinOrderAmount ?? 250) ||
    params.bandarZonesText !== getResolvedBandarZones(settings).join('\n') ||
    params.villageZonesText !== getResolvedVillageZones(settings).join('\n') ||
    params.deliveryBatchesText !== getResolvedDeliveryBatches(settings).join('\n')
  );
}

export function computeContentPricingDirty(
  pageDraft: StorePageContent,
  resolvedContent: StorePageContent
): boolean {
  return (
    JSON.stringify(pageDraft.partitionedBoxPresets || null) !==
      JSON.stringify(resolvedContent.partitionedBoxPresets || null) ||
    JSON.stringify(pageDraft.coffeeBlenderConfig || null) !==
      JSON.stringify(resolvedContent.coffeeBlenderConfig || null) ||
    JSON.stringify(pageDraft.heroReelClips || null) !==
      JSON.stringify(resolvedContent.heroReelClips || null) ||
    JSON.stringify(pageDraft.trustFeatures || null) !==
      JSON.stringify(resolvedContent.trustFeatures || null) ||
    JSON.stringify(pageDraft.faqItems || null) !==
      JSON.stringify(resolvedContent.faqItems || null) ||
    (pageDraft.branchBadgeLabel || '') !== (resolvedContent.branchBadgeLabel || '') ||
    (pageDraft.branchExteriorImage || '') !== (resolvedContent.branchExteriorImage || '') ||
    (pageDraft.branchInteriorImage || '') !== (resolvedContent.branchInteriorImage || '') ||
    JSON.stringify(pageDraft.aboutZones || null) !==
      JSON.stringify(resolvedContent.aboutZones || null)
  );
}

export function computeCheckoutDirty(params: {
  pageDraft: StorePageContent;
  resolvedContent: StorePageContent;
  minOnlineOrder: string;
  freeShipLocal: string;
  freeShipGov: string;
  instapayAddress: string;
  vodafoneCashNumber: string;
  checkoutSuccessNote: string;
  shippingRatesDraft: ShippingRate[];
  shippingRates: ShippingRate[];
  settings: StoreSettings;
}): boolean {
  const { pageDraft, resolvedContent, settings } = params;
  return (
    pageDraft.checkoutPageTitle !== resolvedContent.checkoutPageTitle ||
    pageDraft.checkoutPageDesc !== resolvedContent.checkoutPageDesc ||
    (pageDraft.enableCod !== false) !== (resolvedContent.enableCod !== false) ||
    (pageDraft.enableInstapay !== false) !== (resolvedContent.enableInstapay !== false) ||
    (pageDraft.enableVodafoneCash !== false) !== (resolvedContent.enableVodafoneCash !== false) ||
    (pageDraft.enableVipWallet !== false) !== (resolvedContent.enableVipWallet !== false) ||
    params.minOnlineOrder !== String(settings.storefrontMinOnlineOrder ?? 0) ||
    params.freeShipLocal !== String(settings.freeShippingThreshold ?? 500) ||
    params.freeShipGov !== String(settings.governoratesFreeShippingThreshold ?? 1000) ||
    params.instapayAddress !== (settings.instapayAddress || '') ||
    params.vodafoneCashNumber !== (settings.vodafoneCashNumber || '') ||
    params.checkoutSuccessNote !== (settings.storefrontCheckoutSuccessNote || '') ||
    JSON.stringify(params.shippingRatesDraft) !== JSON.stringify(params.shippingRates)
  );
}

export function buildCmsPreviewPayload(params: {
  settings: StoreSettings;
  resolvedFlags: StoreFeatureFlags;
  announcementText: string;
  pageDraft: StorePageContent;
  themeDraft: StoreThemeConfig;
  showOutOfStock: boolean;
  defaultSort: 'featured' | 'price_asc' | 'price_desc' | 'newest';
  enableVillageBatchesDraft: boolean;
  cityNameDraft: string;
  bandarShippingCostDraft: string;
  villagesShippingCostDraft: string;
  minOrderVillagesDraft: string;
  bandarZonesText: string;
  villageZonesText: string;
  deliveryBatchesText: string;
  minOnlineOrder: string;
  freeShipLocal: string;
  freeShipGov: string;
  instapayAddress: string;
  vodafoneCashNumber: string;
  checkoutSuccessNote: string;
  productsDraft: Product[];
  categoriesDraft: Category[];
  shippingRatesDraft: ShippingRate[];
}): CmsPreviewStoreOverride {
  const { settings } = params;
  const bandarShippingCost = parseNonNegNum(
    params.bandarShippingCostDraft,
    settings.bandarShippingCost ?? 15,
    { emptyAsZero: true }
  );
  const villagesShippingCost = parseNonNegNum(
    params.villagesShippingCostDraft,
    settings.villagesShippingCost ?? 30,
    { emptyAsZero: true }
  );
  const minOrderVillages = parseNonNegNum(
    params.minOrderVillagesDraft,
    settings.minOrderVillages ?? settings.villageMinOrderAmount ?? 250,
    { emptyAsZero: true }
  );

  const parsedBandarZones = splitNonEmptyLines(params.bandarZonesText);
  const parsedVillageZones = splitNonEmptyLines(params.villageZonesText);
  const parsedDeliveryBatches = splitNonEmptyLines(params.deliveryBatchesText);

  return {
    settings: {
      ...settings,
      announcementText: params.announcementText,
      pageContent: params.pageDraft,
      themeConfig: params.themeDraft,
      storefrontShowOutOfStock: params.showOutOfStock,
      storefrontDefaultSort: params.defaultSort,
      featureFlags: {
        ...params.resolvedFlags,
        enableVillageBatches: params.enableVillageBatchesDraft,
      },
      cityName: params.cityNameDraft.trim() || 'الفرع الرئيسي',
      bandarShippingCost,
      villagesShippingCost,
      minOrderVillages,
      villageMinOrderAmount: minOrderVillages,
      bandarZones: parsedBandarZones.length > 0 ? parsedBandarZones : settings.bandarZones,
      villageZones: parsedVillageZones.length > 0 ? parsedVillageZones : settings.villageZones,
      deliveryBatches:
        parsedDeliveryBatches.length > 0 ? parsedDeliveryBatches : settings.deliveryBatches,
      storefrontMinOnlineOrder: parseNonNegNum(
        params.minOnlineOrder,
        settings.storefrontMinOnlineOrder ?? 0,
        { emptyAsZero: true }
      ),
      freeShippingThreshold: parseNonNegNum(
        params.freeShipLocal,
        settings.freeShippingThreshold ?? 500,
        { emptyAsZero: true }
      ),
      governoratesFreeShippingThreshold: parseNonNegNum(
        params.freeShipGov,
        settings.governoratesFreeShippingThreshold ?? 1000,
        { emptyAsZero: true }
      ),
      instapayAddress: params.instapayAddress.trim(),
      vodafoneCashNumber: params.vodafoneCashNumber.trim(),
      storefrontCheckoutSuccessNote: params.checkoutSuccessNote.trim(),
    },
    themeConfig: params.themeDraft,
    products: params.productsDraft,
    categories: params.categoriesDraft,
    shippingRates: params.shippingRatesDraft,
  };
}
