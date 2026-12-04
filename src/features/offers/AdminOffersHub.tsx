'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Crown,
  ExternalLink,
  Flame,
  Megaphone,
  Percent,
  Star,
  Tag,
} from 'lucide-react';
import type {
  Category,
  Coupon,
  DatabaseSchema,
  Product,
  StoreSettings,
} from '@/types/store';
import type { AdminTab } from '@/features/admin/admin.constants';
import { buildUrlWithParams, updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import AdminCouponsTab from '@/features/settings/AdminCouponsTab';
import AdminReviewsTab from '@/features/catalog/AdminReviewsTab';
import {
  OFFERS_SUBTABS_META,
  resolveInitialOffersSubTab,
  type OffersSubTab,
} from './offers.constants';
import OffersBundlesPanel from './OffersBundlesPanel';
import OffersProductDiscountsPanel from './OffersProductDiscountsPanel';
import OffersAdsMarketingPanel from './OffersAdsMarketingPanel';
import OffersVipClubPanel from './OffersVipClubPanel';

interface AdminOffersHubProps {
  activeTab: AdminTab;
  storeData: DatabaseSchema;
  settings: StoreSettings;
  products: Product[];
  categories: Category[];
  coupons: Coupon[];
  currencySymbol: string;
  canMutate: boolean;
  saving: boolean;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

const SUBTAB_ICONS: Record<OffersSubTab, React.ReactNode> = {
  bundles: <Flame className="w-3.5 h-3.5" />,
  discounts: <Percent className="w-3.5 h-3.5" />,
  coupons: <Tag className="w-3.5 h-3.5" />,
  ads_marketing: <Megaphone className="w-3.5 h-3.5" />,
  vip: <Crown className="w-3.5 h-3.5" />,
  reviews: <Star className="w-3.5 h-3.5" />,
};

export default function AdminOffersHub({
  activeTab,
  storeData,
  settings,
  products,
  categories,
  coupons,
  currencySymbol,
  canMutate,
  saving,
  updateStorePayload,
  showToast,
}: AdminOffersHubProps) {
  const [subTab, setSubTab] = useState<OffersSubTab>(() =>
    resolveInitialOffersSubTab(activeTab, null)
  );

  useBrowserUrlSync((params) => {
    const urlSub = params.get('subtab');
    setSubTab(resolveInitialOffersSubTab(activeTab, urlSub));
  });

  const promotions = useMemo(
    () => storeData.promotions || storeData.flashPromotions || [],
    [storeData.promotions, storeData.flashPromotions]
  );
  const vipMembers = storeData.vipMembers || [];

  const activePromosCount = useMemo(
    () => promotions.filter((p) => p.active !== false).length,
    [promotions]
  );
  const activeCouponsCount = useMemo(
    () => coupons.filter((c) => c.active).length,
    [coupons]
  );
  const discountedProductsCount = useMemo(
    () =>
      products.filter((p) =>
        (p.weights || []).some((w) => Boolean(w.originalPrice && w.originalPrice > w.price))
      ).length,
    [products]
  );
  const totalReviewsCount = useMemo(
    () => products.reduce((sum, p) => sum + (Array.isArray(p.reviews) ? p.reviews.length : 0), 0),
    [products]
  );

  const subTabCounts: Partial<Record<OffersSubTab, number>> = {
    bundles: activePromosCount,
    discounts: discountedProductsCount,
    coupons: activeCouponsCount,
    vip: vipMembers.length,
    reviews: totalReviewsCount,
  };

  const handleSelectSubTab = (next: OffersSubTab) => {
    setSubTab(next);
    updateUrlQueryParams({
      tab: 'offers',
      subtab: next === 'bundles' ? null : next,
    });
  };

  const activeMeta = OFFERS_SUBTABS_META.find((t) => t.id === subTab) || OFFERS_SUBTABS_META[0];

  return (
    <div className="space-y-4">
      {/* Unified Offers Executive Header */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] text-[#9A6836] border border-[#E8E0D5] flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-cairo font-extrabold text-base sm:text-lg text-[#231710] truncate">
              مركز العروض والدعاية والولاء
            </h2>
            <p className="text-xs text-[#6B5644] mt-0.5">{activeMeta.shortDesc}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            target="_blank"
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>معاينة المتجر الآن</span>
          </Link>
        </div>
      </div>

      {/* Horizontal Sub-Tabs Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-2 flex flex-wrap items-center gap-1.5 shadow-xs">
        {OFFERS_SUBTABS_META.map((tab) => {
          const isActive = subTab === tab.id;
          const count = subTabCounts[tab.id];
          return (
            <a
              key={tab.id}
              href={buildUrlWithParams('/admin', {
                tab: 'offers',
                subtab: tab.id === 'bundles' ? null : tab.id,
              })}
              onClick={(e) => {
                e.preventDefault();
                handleSelectSubTab(tab.id);
              }}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                isActive
                  ? 'bg-[#231710] text-white shadow-xs'
                  : 'text-[#6B5644] hover:text-[#231710] hover:bg-[#FAF6F0]'
              }`}
            >
              {SUBTAB_ICONS[tab.id]}
              <span>{tab.label}</span>
              {typeof count === 'number' && count > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold tabular-nums ${
                    isActive
                      ? 'bg-[#D4AF37] text-[#231710]'
                      : 'bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5]'
                  }`}
                >
                  {count}
                </span>
              )}
            </a>
          );
        })}
      </div>

      {/* Active Sub-Tab Body */}
      {subTab === 'bundles' && (
        <OffersBundlesPanel
          promotions={promotions}
          products={products}
          currency={currencySymbol}
          canMutate={canMutate}
          updateStorePayload={updateStorePayload}
          showToast={showToast}
        />
      )}

      {subTab === 'discounts' && (
        <OffersProductDiscountsPanel
          products={products}
          categories={categories}
          currency={currencySymbol}
          canMutate={canMutate}
          saving={saving}
          updateStorePayload={updateStorePayload}
        />
      )}

      {subTab === 'coupons' && (
        <AdminCouponsTab
          coupons={coupons}
          isFullAdmin={canMutate}
          updateStorePayload={updateStorePayload}
        />
      )}

      {subTab === 'ads_marketing' && (
        <OffersAdsMarketingPanel
          settings={settings}
          products={products}
          canMutate={canMutate}
          saving={saving}
          updateStorePayload={updateStorePayload}
        />
      )}

      {subTab === 'vip' && (
        <OffersVipClubPanel
          vipMembers={vipMembers}
          settings={settings}
          currency={currencySymbol}
        />
      )}

      {subTab === 'reviews' && (
        <AdminReviewsTab
          products={products}
          updateStorePayload={updateStorePayload}
        />
      )}
    </div>
  );
}
