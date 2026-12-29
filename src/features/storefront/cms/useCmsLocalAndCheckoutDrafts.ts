'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ShippingRate,
  StoreFeatureFlags,
  StorePageContent,
  StoreSettings,
} from '@/types/store';
import {
  getCityName,
  getResolvedBandarZones,
  getResolvedDeliveryBatches,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getResolvedVillageZones,
} from '@/lib/defaults';
import { parseNonNegNum } from '@/lib/form-guards';
import {
  computeCheckoutDirty,
  computeLocalDeliveryDirty,
  splitNonEmptyLines,
} from '@/features/storefront/cms/cms-drafts.helpers';

interface UseCmsLocalAndCheckoutDraftsParams {
  settings: StoreSettings;
  shippingRates: ShippingRate[];
  resolvedContent: StorePageContent;
  resolvedFlags: StoreFeatureFlags;
  pageDraft: StorePageContent;
  setPageDraft: React.Dispatch<React.SetStateAction<StorePageContent>>;
  onUpdateStorePayload: (
    partial: Record<string, unknown>,
    successMessage: string
  ) => Promise<void | boolean>;
}

export function useCmsLocalAndCheckoutDrafts({
  settings,
  shippingRates,
  resolvedContent,
  resolvedFlags,
  pageDraft,
  setPageDraft,
  onUpdateStorePayload,
}: UseCmsLocalAndCheckoutDraftsParams) {
  // Local delivery drafts
  const [enableVillageBatchesDraft, setEnableVillageBatchesDraft] = useState<boolean>(
    () => resolvedFlags.enableVillageBatches !== false
  );
  const [cityNameDraft, setCityNameDraft] = useState<string>(() => getCityName(settings));
  const [bandarShippingCostDraft, setBandarShippingCostDraft] = useState<string>(() =>
    String(settings.bandarShippingCost ?? 15)
  );
  const [villagesShippingCostDraft, setVillagesShippingCostDraft] = useState<string>(() =>
    String(settings.villagesShippingCost ?? 30)
  );
  const [minOrderVillagesDraft, setMinOrderVillagesDraft] = useState<string>(() =>
    String(settings.minOrderVillages ?? settings.villageMinOrderAmount ?? 250)
  );
  const [bandarZonesText, setBandarZonesText] = useState<string>(() =>
    getResolvedBandarZones(settings).join('\n')
  );
  const [villageZonesText, setVillageZonesText] = useState<string>(() =>
    getResolvedVillageZones(settings).join('\n')
  );
  const [deliveryBatchesText, setDeliveryBatchesText] = useState<string>(() =>
    getResolvedDeliveryBatches(settings).join('\n')
  );

  // Checkout & Shipping drafts
  const [minOnlineOrder, setMinOnlineOrder] = useState<string>(() =>
    String(settings.storefrontMinOnlineOrder ?? 0)
  );
  const [freeShipLocal, setFreeShipLocal] = useState<string>(() =>
    String(settings.freeShippingThreshold ?? 500)
  );
  const [freeShipGov, setFreeShipGov] = useState<string>(() =>
    String(settings.governoratesFreeShippingThreshold ?? 1000)
  );
  const [instapayAddress, setInstapayAddress] = useState<string>(() => settings.instapayAddress || '');
  const [vodafoneCashNumber, setVodafoneCashNumber] = useState<string>(
    () => settings.vodafoneCashNumber || ''
  );
  const [checkoutSuccessNote, setCheckoutSuccessNote] = useState<string>(
    () => settings.storefrontCheckoutSuccessNote || ''
  );
  const [shippingRatesDraft, setShippingRatesDraft] = useState<ShippingRate[]>(shippingRates);

  const localDeliverySigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify({
      enableVillageBatches: resolvedFlags.enableVillageBatches,
      cityName: settings.cityName,
      bandarShippingCost: settings.bandarShippingCost,
      villagesShippingCost: settings.villagesShippingCost,
      minOrderVillages: settings.minOrderVillages,
      villageMinOrderAmount: settings.villageMinOrderAmount,
      bandarZones: settings.bandarZones,
      villageZones: settings.villageZones,
      deliveryBatches: settings.deliveryBatches,
    });
    if (sig === localDeliverySigRef.current) return;
    localDeliverySigRef.current = sig;
    setEnableVillageBatchesDraft(resolvedFlags.enableVillageBatches !== false);
    setCityNameDraft(getCityName(settings));
    setBandarShippingCostDraft(String(settings.bandarShippingCost ?? 15));
    setVillagesShippingCostDraft(String(settings.villagesShippingCost ?? 30));
    setMinOrderVillagesDraft(
      String(settings.minOrderVillages ?? settings.villageMinOrderAmount ?? 250)
    );
    setBandarZonesText(getResolvedBandarZones(settings).join('\n'));
    setVillageZonesText(getResolvedVillageZones(settings).join('\n'));
    setDeliveryBatchesText(getResolvedDeliveryBatches(settings).join('\n'));
  }, [settings, resolvedFlags.enableVillageBatches]);

  const checkoutSigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify({
      storefrontMinOnlineOrder: settings.storefrontMinOnlineOrder,
      freeShippingThreshold: settings.freeShippingThreshold,
      governoratesFreeShippingThreshold: settings.governoratesFreeShippingThreshold,
      instapayAddress: settings.instapayAddress,
      vodafoneCashNumber: settings.vodafoneCashNumber,
      storefrontCheckoutSuccessNote: settings.storefrontCheckoutSuccessNote,
    });
    if (sig === checkoutSigRef.current) return;
    checkoutSigRef.current = sig;
    setMinOnlineOrder(String(settings.storefrontMinOnlineOrder ?? 0));
    setFreeShipLocal(String(settings.freeShippingThreshold ?? 500));
    setFreeShipGov(String(settings.governoratesFreeShippingThreshold ?? 1000));
    setInstapayAddress(settings.instapayAddress || '');
    setVodafoneCashNumber(settings.vodafoneCashNumber || '');
    setCheckoutSuccessNote(settings.storefrontCheckoutSuccessNote || '');
  }, [settings]);

  const ratesSigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify(shippingRates);
    if (sig === ratesSigRef.current) return;
    ratesSigRef.current = sig;
    setShippingRatesDraft(shippingRates);
  }, [shippingRates]);

  const localDeliveryDirty = useMemo(
    () =>
      computeLocalDeliveryDirty({
        enableVillageBatchesDraft,
        resolvedEnableVillageBatches: resolvedFlags.enableVillageBatches !== false,
        cityNameDraft,
        bandarShippingCostDraft,
        villagesShippingCostDraft,
        minOrderVillagesDraft,
        bandarZonesText,
        villageZonesText,
        deliveryBatchesText,
        settings,
      }),
    [
      enableVillageBatchesDraft,
      resolvedFlags.enableVillageBatches,
      cityNameDraft,
      bandarShippingCostDraft,
      villagesShippingCostDraft,
      minOrderVillagesDraft,
      bandarZonesText,
      villageZonesText,
      deliveryBatchesText,
      settings,
    ]
  );

  const checkoutDirty = useMemo(
    () =>
      computeCheckoutDirty({
        pageDraft,
        resolvedContent,
        minOnlineOrder,
        freeShipLocal,
        freeShipGov,
        instapayAddress,
        vodafoneCashNumber,
        checkoutSuccessNote,
        shippingRatesDraft,
        shippingRates,
        settings,
      }),
    [
      pageDraft,
      resolvedContent,
      minOnlineOrder,
      freeShipLocal,
      freeShipGov,
      instapayAddress,
      vodafoneCashNumber,
      checkoutSuccessNote,
      shippingRatesDraft,
      shippingRates,
      settings,
    ]
  );

  const resetLocalDeliveryDraft = useCallback(() => {
    setEnableVillageBatchesDraft(resolvedFlags.enableVillageBatches !== false);
    setCityNameDraft(getCityName(settings));
    setBandarShippingCostDraft(String(settings.bandarShippingCost ?? 15));
    setVillagesShippingCostDraft(String(settings.villagesShippingCost ?? 30));
    setMinOrderVillagesDraft(
      String(settings.minOrderVillages ?? settings.villageMinOrderAmount ?? 250)
    );
    setBandarZonesText(getResolvedBandarZones(settings).join('\n'));
    setVillageZonesText(getResolvedVillageZones(settings).join('\n'));
    setDeliveryBatchesText(getResolvedDeliveryBatches(settings).join('\n'));
  }, [settings, resolvedFlags.enableVillageBatches]);

  const resetCheckoutDraft = useCallback(() => {
    setPageDraft((prev) => ({
      ...prev,
      checkoutPageTitle: resolvedContent.checkoutPageTitle,
      checkoutPageDesc: resolvedContent.checkoutPageDesc,
      enableCod: resolvedContent.enableCod,
      enableInstapay: resolvedContent.enableInstapay,
      enableVodafoneCash: resolvedContent.enableVodafoneCash,
      enableVipWallet: resolvedContent.enableVipWallet,
    }));
    setMinOnlineOrder(String(settings.storefrontMinOnlineOrder ?? 0));
    setFreeShipLocal(String(settings.freeShippingThreshold ?? 500));
    setFreeShipGov(String(settings.governoratesFreeShippingThreshold ?? 1000));
    setInstapayAddress(settings.instapayAddress || '');
    setVodafoneCashNumber(settings.vodafoneCashNumber || '');
    setCheckoutSuccessNote(settings.storefrontCheckoutSuccessNote || '');
    setShippingRatesDraft(shippingRates);
  }, [setPageDraft, resolvedContent, settings, shippingRates]);

  const saveLocalDelivery = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const bandarShippingCost = parseNonNegNum(
        bandarShippingCostDraft,
        settings.bandarShippingCost ?? 15,
        { emptyAsZero: true }
      );
      const villagesShippingCost = parseNonNegNum(
        villagesShippingCostDraft,
        settings.villagesShippingCost ?? 30,
        { emptyAsZero: true }
      );
      const minOrderVillages = parseNonNegNum(
        minOrderVillagesDraft,
        settings.minOrderVillages ?? settings.villageMinOrderAmount ?? 250,
        { emptyAsZero: true }
      );
      await onUpdateStorePayload(
        {
          settings: {
            ...settings,
            featureFlags: {
              ...getResolvedFeatureFlags(settings),
              enableVillageBatches: enableVillageBatchesDraft,
            },
            cityName: cityNameDraft.trim() || 'الفرع الرئيسي',
            bandarShippingCost,
            villagesShippingCost,
            minOrderVillages,
            villageMinOrderAmount: minOrderVillages,
            bandarZones: splitNonEmptyLines(bandarZonesText),
            villageZones: splitNonEmptyLines(villageZonesText),
            deliveryBatches: splitNonEmptyLines(deliveryBatchesText),
          },
        },
        'تم حفظ ونشر إعدادات التوصيل المحلي والقرى على المتجر اللايف بنجاح'
      );
    },
    [
      bandarShippingCostDraft,
      villagesShippingCostDraft,
      minOrderVillagesDraft,
      settings,
      enableVillageBatchesDraft,
      cityNameDraft,
      bandarZonesText,
      villageZonesText,
      deliveryBatchesText,
      onUpdateStorePayload,
    ]
  );

  const saveCheckoutPayment = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const baseContent = getResolvedPageContent(settings);
      const ratesChanged = JSON.stringify(shippingRatesDraft) !== JSON.stringify(shippingRates);
      const payload: Record<string, unknown> = {
        settings: {
          ...settings,
          storefrontMinOnlineOrder: parseNonNegNum(
            minOnlineOrder,
            settings.storefrontMinOnlineOrder ?? 0,
            { emptyAsZero: true }
          ),
          freeShippingThreshold: parseNonNegNum(
            freeShipLocal,
            settings.freeShippingThreshold ?? 500,
            { emptyAsZero: true }
          ),
          governoratesFreeShippingThreshold: parseNonNegNum(
            freeShipGov,
            settings.governoratesFreeShippingThreshold ?? 1000,
            { emptyAsZero: true }
          ),
          instapayAddress: instapayAddress.trim(),
          vodafoneCashNumber: vodafoneCashNumber.trim(),
          storefrontCheckoutSuccessNote: checkoutSuccessNote.trim(),
          pageContent: {
            ...baseContent,
            checkoutPageTitle: pageDraft.checkoutPageTitle,
            checkoutPageDesc: pageDraft.checkoutPageDesc,
            enableCod: pageDraft.enableCod,
            enableInstapay: pageDraft.enableInstapay,
            enableVodafoneCash: pageDraft.enableVodafoneCash,
            enableVipWallet: pageDraft.enableVipWallet,
          },
        },
      };
      if (ratesChanged) payload.shippingRates = shippingRatesDraft;
      await onUpdateStorePayload(
        payload,
        'تم حفظ ونشر إعدادات الدفع الأونلاين وحدود الشحن المجاني بنجاح'
      );
    },
    [
      settings,
      minOnlineOrder,
      freeShipLocal,
      freeShipGov,
      instapayAddress,
      vodafoneCashNumber,
      checkoutSuccessNote,
      pageDraft,
      shippingRatesDraft,
      shippingRates,
      onUpdateStorePayload,
    ]
  );

  return {
    enableVillageBatchesDraft,
    setEnableVillageBatchesDraft,
    cityNameDraft,
    setCityNameDraft,
    bandarShippingCostDraft,
    setBandarShippingCostDraft,
    villagesShippingCostDraft,
    setVillagesShippingCostDraft,
    minOrderVillagesDraft,
    setMinOrderVillagesDraft,
    bandarZonesText,
    setBandarZonesText,
    villageZonesText,
    setVillageZonesText,
    deliveryBatchesText,
    setDeliveryBatchesText,
    localDeliveryDirty,
    resetLocalDeliveryDraft,
    saveLocalDelivery,
    minOnlineOrder,
    setMinOnlineOrder,
    freeShipLocal,
    setFreeShipLocal,
    freeShipGov,
    setFreeShipGov,
    instapayAddress,
    setInstapayAddress,
    vodafoneCashNumber,
    setVodafoneCashNumber,
    checkoutSuccessNote,
    setCheckoutSuccessNote,
    shippingRatesDraft,
    setShippingRatesDraft,
    checkoutDirty,
    resetCheckoutDraft,
    saveCheckoutPayment,
  };
}
