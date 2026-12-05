'use client';

import React, { useMemo } from 'react';
import { Award, Coffee, Gift, Leaf, ShieldCheck, Video } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { calculateCoffeeBlendPrice } from '@/lib/pricing';
import { getCurrencySymbol } from '@/lib/defaults';
import {
  getResolvedAboutZones,
  getResolvedCoffeeOrigins,
  getResolvedCoffeeSpicingExtra,
  getResolvedHeroReelClips,
} from '@/lib/dynamic-storefront';
import SpecialOffersAndBoxesSection from '@/components/home/SpecialOffersAndBoxesSection';
import StoreBranchAndVipSection from '@/components/home/StoreBranchAndVipSection';
import ZainLandingSections from '@/modules/storefront/ZainLandingSections';

function renderZoneIcon(name: string) {
  if (name === 'Coffee') return Coffee;
  if (name === 'Leaf') return Leaf;
  if (name === 'Gift') return Gift;
  return Award;
}

export default function ContentPricingSectionPreview() {
  const { storeData } = useStore();
  const settings = storeData?.settings;
  const currency = getCurrencySymbol(settings);
  const products = storeData?.products || [];
  const promotions = (storeData?.promotions || []).filter((p) => p.active !== false);

  const heroClips = useMemo(() => getResolvedHeroReelClips(settings), [settings]);
  const origins = useMemo(() => getResolvedCoffeeOrigins(settings), [settings]);
  const spicingExtra = useMemo(() => getResolvedCoffeeSpicingExtra(settings), [settings]);
  const aboutZones = useMemo(() => getResolvedAboutZones(settings), [settings]);
  const trustFeatures = settings?.pageContent?.trustFeatures || [];

  const sampleRoyalBlend = useMemo(
    () =>
      calculateCoffeeBlendPrice(
        {
          brazilianPercent: 50,
          colombianPercent: 30,
          habashiPercent: 0,
          indianPercent: 20,
          roastLevel: 'وسط (مضبوط)',
          spicing: 'محوج مخصوص بحبهان وزر ورد',
          grindType: 'ماكينة تركي ناعم',
          weightGrams: 250,
        },
        { origins, spicingExtra }
      ),
    [origins, spicingExtra]
  );

  return (
    <div className="bg-[#FAF6F0] text-[#231710] space-y-8 py-6 pb-16">
      {/* 1. Trust Strip & Hero Clips Live Summary */}
      <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4">
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-2xl p-4 space-y-3 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-cairo font-black text-sm text-[#231710]">
              <ShieldCheck className="w-4 h-4 text-[#2F5D46]" />
              <span>بطاقات الضمان ومقاطع الهيرو الحية</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {heroClips.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1 bg-[#F3ECE1] border border-[#E6DDD0] text-[#231710] px-2.5 py-1 rounded-full text-[11px] font-bold"
                >
                  <Video className="w-3 h-3 text-[#9A6836]" />
                  <span>{c.label}</span>
                </span>
              ))}
            </div>
          </div>

          {trustFeatures.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {trustFeatures.slice(0, 4).map((tf) => (
                <div
                  key={tf.id}
                  className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-xl px-3 py-2 text-xs font-cairo font-extrabold text-[#231710]"
                >
                  {tf.title}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 2. Dynamic Partitioned Gift Boxes */}
      <SpecialOffersAndBoxesSection promotions={promotions} products={products} />

      {/* 3. Dynamic Coffee Blender Origins & Live Blend Calculation */}
      <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-2xl p-5 space-y-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Coffee className="w-5 h-5 text-[#9A6836]" />
              <h2 className="font-cairo text-lg font-black text-[#231710]">
                معمل توليفات البن (أسعار الكيلو والتحويج المباشرة)
              </h2>
            </div>
            <span className="bg-[#D4AF37] text-[#231710] px-3 py-1 rounded-full font-cairo font-black text-xs tabular-nums">
              ربع كيلو توليفة ملكية: {sampleRoyalBlend.totalPrice} {currency} ({sampleRoyalBlend.kiloRate}{' '}
              {currency}/كجم)
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            {origins.map((o) => (
              <div key={o.id} className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-xl p-3 space-y-1">
                <div className="font-cairo font-extrabold text-xs text-[#231710]">{o.name}</div>
                <div className="text-sm font-black text-[#9A6836]">
                  {o.pricePerKg} {currency} / كجم
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Branch Images & About Pillars */}
      <StoreBranchAndVipSection />

      <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {aboutZones.map((zone) => {
            const IconComp = renderZoneIcon(zone.icon);
            return (
              <div
                key={zone.id}
                className="bg-[#FFFDF9] border border-[#E6DDD0] rounded-2xl p-3.5 flex items-center gap-2.5"
              >
                <span className="w-8 h-8 rounded-lg bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
                  <IconComp className="w-4 h-4" />
                </span>
                <span className="font-cairo text-xs font-extrabold text-[#231710]">
                  {zone.title}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Live Dynamic FAQ Accordion */}
      <ZainLandingSections products={products} />
    </div>
  );
}
