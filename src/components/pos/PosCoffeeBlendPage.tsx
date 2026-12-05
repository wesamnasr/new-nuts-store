'use client';

import React, { useState, useMemo } from 'react';
import {
  Coffee,
  Plus,
  Tag,
  Layers,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  CartItem,
  CoffeeBlendRoastLevel,
  CoffeeBlendSpicingOption,
  CoffeeGrindSize,
  Product,
} from '@/types/store';
import {
  COFFEE_SPICING_SURCHARGE_PER_KG,
} from '@/lib/pricing';
import {
  type PosCoffeeOriginSpec,
  type ReadyCoffeeCardSpec,
  resolvePosCustomCoffeeOrigins,
  resolvePosReadyCoffeeCards,
} from '@/lib/pos-coffee-catalog';
import { getSafeImageUrl } from '@/lib/defaults';
import { StickerPreviewData } from '@/components/SupermarketReceiptModal';

interface PosCoffeeBlendPageProps {
  products: Product[];
  canSeeProfits: boolean;
  onAddPosItem: (item: CartItem) => void;
  onPrintSticker: (sticker: StickerPreviewData) => void;
  showToast: (title: string, subtitle?: string) => void;
}

interface CustomBagItem {
  id: string;
  originId: string;
  name: string;
  grams: number;
  priceEgp: number;
  costEgp: number;
  includesSpicing?: boolean;
}

const ROAST_OPTIONS: Array<{ id: CoffeeBlendRoastLevel; label: string }> = [
  { id: 'light', label: 'فاتح' },
  { id: 'medium', label: 'وسط' },
  { id: 'dark', label: 'غامق' },
];

const SPICING_OPTIONS: Array<{ id: CoffeeBlendSpicingOption; label: string }> = [
  { id: 'plain', label: 'سادة' },
  { id: 'cardamom', label: 'محوج بالحبهان' },
  { id: 'royal_mix', label: 'تحويجة ملكية' },
  { id: 'extra_cardamom', label: 'حبهان مضاعف' },
];

const GRIND_OPTIONS: Array<{ id: CoffeeGrindSize; label: string }> = [
  { id: 'turkish_fine', label: 'ناعم تركي' },
  { id: 'espresso_medium', label: 'اسبريسو' },
  { id: 'french_coarse', label: 'خشن / فرنش' },
  { id: 'whole_bean', label: 'حصى بدون طحن' },
];

const QUICK_WEIGHTS = [
  { grams: 125, label: 'ثمن' },
  { grams: 250, label: 'ربع' },
  { grams: 500, label: 'نصف' },
  { grams: 1000, label: 'كيلو' },
];

export default function PosCoffeeBlendPage({
  products,
  onAddPosItem,
  onPrintSticker,
  showToast,
  coffeeTab: externalCoffeeTab,
  onChangeCoffeeTab,
}: PosCoffeeBlendPageProps & {
  coffeeTab?: 'ready' | 'custom_bag';
  onChangeCoffeeTab?: (tab: 'ready' | 'custom_bag') => void;
}) {
  const [internalCoffeeTab, setInternalCoffeeTab] = useState<'ready' | 'custom_bag'>('ready');
  const coffeeTab = externalCoffeeTab ?? internalCoffeeTab;
  const setCoffeeTab = (tab: 'ready' | 'custom_bag') => {
    setInternalCoffeeTab(tab);
    onChangeCoffeeTab?.(tab);
  };

  // Live DB-backed Coffee Cards & Custom Bag Origins (synced with U-POS scale PLUs 27..33)
  const readyCoffeeCards = useMemo(() => resolvePosReadyCoffeeCards(products), [products]);
  const customCoffeeOrigins = useMemo(() => resolvePosCustomCoffeeOrigins(products), [products]);

  // Shared Roast / Spicing / Grind Toggles (default 'plain' so DB coffee cards match exact scale prices)
  const [roastLevel, setRoastLevel] = useState<CoffeeBlendRoastLevel>('light');
  const [spicing, setSpicing] = useState<CoffeeBlendSpicingOption>('plain');
  const [grindSize, setGrindSize] = useState<CoffeeGrindSize>('turkish_fine');

  // Custom Amount Modal for Ready Coffee Cards
  const [amountModalCard, setAmountModalCard] = useState<ReadyCoffeeCardSpec | null>(null);
  const [targetEgpInput, setTargetEgpInput] = useState<string>('50');
  const parsedTargetEgp = useMemo(() => {
    const clean = targetEgpInput.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,]/g, '.').trim();
    if (!clean) return NaN;
    return Number(clean);
  }, [targetEgpInput]);
  const isTargetEgpValid = Number.isFinite(parsedTargetEgp) && parsedTargetEgp > 0;
  const targetEgp = isTargetEgpValid ? Math.round(parsedTargetEgp * 100) / 100 : 0;

  // Custom Bag State (Add beans by grams or EGP without percentage sliders)
  const [bagItems, setBagItems] = useState<CustomBagItem[]>([]);

  const roastLabel =
    ROAST_OPTIONS.find((r) => r.id === roastLevel)?.label || 'وسط';
  const spicingLabel =
    SPICING_OPTIONS.find((s) => s.id === spicing)?.label || 'سادة';
  const grindLabel =
    GRIND_OPTIONS.find((g) => g.id === grindSize)?.label || 'ناعم تركي';

  const spicingSurchargePerKg =
    COFFEE_SPICING_SURCHARGE_PER_KG[spicing]?.pricePerKg || 0;
  const spicingCostPerKg =
    COFFEE_SPICING_SURCHARGE_PER_KG[spicing]?.costPerKg || 0;

  const coffeeImage = useMemo(() => {
    const p = products.find(
      (item) => item.categoryId === 'cat-coffee-espresso' || item.categoryId === 'cat-coffee'
    );
    return getSafeImageUrl(p?.image || '/images/products/arabic-coffee.webp');
  }, [products]);

  const getCardExtraSpicing = (card: ReadyCoffeeCardSpec) => {
    if (card.isDbProduct && card.includesSpicing) {
      return { pricePerKg: 0, costPerKg: 0 };
    }
    return { pricePerKg: spicingSurchargePerKg, costPerKg: spicingCostPerKg };
  };

  // Add Ready Coffee Card by Weight
  const handleAddReadyCoffeeWeight = (card: ReadyCoffeeCardSpec, grams: number) => {
    const extra = getCardExtraSpicing(card);
    const effectivePricePerKg = card.pricePerKg + extra.pricePerKg;
    const effectiveCostPerKg = card.costPerKg + extra.costPerKg;
    const priceEgp = Math.round((effectivePricePerKg * grams) / 1000);
    const costEgp = Math.round((effectiveCostPerKg * grams) / 100) / 10;

    const weightText =
      grams === 125
        ? 'ثمن كيلو (125 جم)'
        : grams === 250
          ? 'ربع كيلو (250 جم)'
          : grams === 500
            ? 'نصف كيلو (500 جم)'
            : grams === 1000
              ? 'كيلو (1000 جم)'
              : `${grams} جم`;

    const effectiveSpicingText =
      card.isDbProduct && card.includesSpicing ? 'تحويجة الصنف المعتمدة' : spicingLabel;
    const specSummary = `تحميص ${roastLabel} • ${effectiveSpicingText} • ${grindLabel}`;

    onAddPosItem({
      cartItemId: `pos-coffee-${card.id}-${grams}-${roastLevel}-${spicing}-${grindSize}`,
      productId: card.id,
      productName: card.name,
      productImage: getSafeImageUrl(card.image || coffeeImage),
      weightId: `coffee-${grams}`,
      weightLabel: weightText,
      roastOption: specSummary,
      unitPrice: priceEgp,
      quantity: 1,
      rawCostEgp: costEgp,
      customWeightGrams: grams,
      isCoffeeBlend: true,
      coffeeBlendSpec: {
        brazilianPercent: 0,
        indianPercent: 0,
        colombianPercent: 0,
        habashiPercent: 0,
        roastLevel: roastLabel,
        spicing: effectiveSpicingText,
        grindType: grindLabel,
        weightGrams: grams,
        customBlendName: card.name,
        baristaLabel: specSummary,
        extraSpicingPerKg: extra.pricePerKg,
      },
    });
  };

  // Confirm Ready Coffee by EGP Amount
  const handleConfirmAmountModal = () => {
    if (!amountModalCard || !isTargetEgpValid) return;
    const extra = getCardExtraSpicing(amountModalCard);
    const effectivePricePerKg = amountModalCard.pricePerKg + extra.pricePerKg;
    const effectiveCostPerKg = amountModalCard.costPerKg + extra.costPerKg;
    const grams = Math.max(1, Math.round((targetEgp / effectivePricePerKg) * 1000));
    const costEgp = Math.round((effectiveCostPerKg * grams) / 100) / 10;
    const effectiveSpicingText =
      amountModalCard.isDbProduct && amountModalCard.includesSpicing
        ? 'تحويجة الصنف المعتمدة'
        : spicingLabel;
    const specSummary = `تحميص ${roastLabel} • ${effectiveSpicingText} • ${grindLabel}`;

    onAddPosItem({
      cartItemId: `pos-coffee-amt-${amountModalCard.id}-${targetEgp}-${Date.now()}`,
      productId: amountModalCard.id,
      productName: amountModalCard.name,
      productImage: getSafeImageUrl(amountModalCard.image || coffeeImage),
      weightId: `coffee-egp-${targetEgp}`,
      weightLabel: `بـ ${targetEgp} ج.م (${grams} جم)`,
      roastOption: specSummary,
      unitPrice: targetEgp,
      quantity: 1,
      rawCostEgp: costEgp,
      customWeightGrams: grams,
      sellByAmountMode: true,
      isCoffeeBlend: true,
      coffeeBlendSpec: {
        brazilianPercent: 0,
        indianPercent: 0,
        colombianPercent: 0,
        habashiPercent: 0,
        roastLevel: roastLabel,
        spicing: effectiveSpicingText,
        grindType: grindLabel,
        weightGrams: grams,
        customBlendName: amountModalCard.name,
        baristaLabel: specSummary,
        extraSpicingPerKg: extra.pricePerKg,
      },
    });
    setAmountModalCard(null);
  };

  // Add Bean to Custom Bag by Grams
  const handleAddBeanByGrams = (origin: PosCoffeeOriginSpec, grams: number) => {
    const priceEgp = Math.round((origin.pricePerKg * grams) / 1000);
    const costEgp = Math.round((origin.costPerKg * grams) / 100) / 10;

    setBagItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.originId === origin.id);
      if (existingIdx >= 0) {
        const next = [...prev];
        const newGrams = next[existingIdx].grams + grams;
        next[existingIdx] = {
          ...next[existingIdx],
          grams: newGrams,
          priceEgp: Math.round((origin.pricePerKg * newGrams) / 1000),
          costEgp: Math.round((origin.costPerKg * newGrams) / 100) / 10,
        };
        return next;
      }
      return [
        ...prev,
        {
          id: `${origin.id}-${Date.now()}`,
          originId: origin.id,
          name: origin.name,
          grams,
          priceEgp,
          costEgp,
          includesSpicing: origin.includesSpicing,
        },
      ];
    });
  };

  // Add Bean to Custom Bag by EGP Amount
  const handleAddBeanByEgp = (origin: PosCoffeeOriginSpec, amountEgp: number) => {
    const grams = Math.max(20, Math.round((amountEgp / origin.pricePerKg) * 1000));
    handleAddBeanByGrams(origin, grams);
  };

  // Custom Bag Totals
  const bagTotals = useMemo(() => {
    const totalGrams = bagItems.reduce((s, i) => s + i.grams, 0);
    const beansPrice = bagItems.reduce((s, i) => s + i.priceEgp, 0);
    const beansCost = bagItems.reduce((s, i) => s + i.costEgp, 0);
    const allPreSpiced = bagItems.length > 0 && bagItems.every((i) => i.includesSpicing);
    const effectiveSpicingPerKg = allPreSpiced ? 0 : spicingSurchargePerKg;
    const effectiveSpicingCostPerKg = allPreSpiced ? 0 : spicingCostPerKg;
    const spicingPrice = Math.round((effectiveSpicingPerKg * totalGrams) / 1000);
    const spicingCost = Math.round((effectiveSpicingCostPerKg * totalGrams) / 100) / 10;

    return {
      totalGrams,
      effectiveSpicingPerKg,
      finalPriceEgp: beansPrice + spicingPrice,
      finalCostEgp: beansCost + spicingCost,
      recipeText: bagItems.map((i) => `${i.name} (${i.grams} جم)`).join(' + '),
    };
  }, [bagItems, spicingSurchargePerKg, spicingCostPerKg]);

  const handleAddCustomBagToInvoice = () => {
    if (bagItems.length === 0) return;
    const specText = `${bagTotals.recipeText} • تحميص ${roastLabel} • ${spicingLabel} • ${grindLabel}`;
    const bagName = `توليفة بن مخصوصة (${bagTotals.totalGrams} جم)`;

    onAddPosItem({
      cartItemId: `pos-custom-blend-bag-${Date.now()}`,
      productId: 'custom-coffee-blend',
      productName: bagName,
      productImage: coffeeImage,
      weightId: `blend-${bagTotals.totalGrams}`,
      weightLabel: `${bagTotals.totalGrams} جم صافي`,
      roastOption: specText,
      unitPrice: bagTotals.finalPriceEgp,
      quantity: 1,
      rawCostEgp: bagTotals.finalCostEgp,
      customWeightGrams: bagTotals.totalGrams,
      isCoffeeBlend: true,
      coffeeBlendSpec: {
        brazilianPercent: 0,
        indianPercent: 0,
        colombianPercent: 0,
        habashiPercent: 0,
        roastLevel: roastLabel,
        spicing: spicingLabel,
        grindType: grindLabel,
        weightGrams: bagTotals.totalGrams,
        customBlendName: bagName,
        baristaLabel: specText,
        components: bagItems.map((i) => ({
          productId: i.originId,
          productName: i.name,
          grams: i.grams,
        })),
        extraSpicingPerKg: bagTotals.effectiveSpicingPerKg,
      },
    });

    showToast(
      'تمت إضافة كيس التوليفة للفاتورة',
      `${bagTotals.totalGrams} جم • ${bagTotals.finalPriceEgp} ج.م`
    );
    setBagItems([]);
  };

  return (
    <div className="space-y-3 w-full max-w-full min-w-0 overflow-x-hidden">
      {/* =================================================================== */}
      {/* 2 SIMPLE TABS: READY COFFEE VS CUSTOM BLEND BAG                     */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white p-1.5 rounded-xl border border-[#E8E0D5]">
        <button
          type="button"
          onClick={() => setCoffeeTab('ready')}
          className={`min-h-[36px] py-2 px-3 rounded-lg font-cairo font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
            coffeeTab === 'ready'
              ? 'bg-[#231710] text-white'
              : 'bg-[#FAF6F0] text-[#231710] hover:bg-[#F3ECE1]'
          }`}
        >
          <Coffee className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">توليفات وبن جاهز (بضغطة واحدة)</span>
        </button>

        <button
          type="button"
          onClick={() => setCoffeeTab('custom_bag')}
          className={`min-h-[36px] py-2 px-3 rounded-lg font-cairo font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
            coffeeTab === 'custom_bag'
              ? 'bg-[#231710] text-white'
              : 'bg-[#FAF6F0] text-[#231710] hover:bg-[#F3ECE1]'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">خلط توليفة مخصوصة (بالجرام أو الجنيه)</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* COMPACT ROAST / SPICING / GRIND BAR (WRAPPED, NEVER OVERFLOWS)      */}
      {/* =================================================================== */}
      <div className="bg-white rounded-xl p-2.5 border border-[#E8E0D5] space-y-1.5 min-w-0">
        {/* Roast */}
        <div className="flex flex-wrap items-center gap-1 bg-[#FAF6F0] p-1 rounded-lg border border-[#E8E0D5] min-w-0">
          <span className="text-[11px] font-bold text-[#6B5B4E] px-1.5 shrink-0">
            التحميص:
          </span>
          {ROAST_OPTIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRoastLevel(r.id)}
              className={`min-h-[30px] py-1 px-2.5 rounded-md text-[11px] font-cairo font-bold transition cursor-pointer ${
                roastLevel === r.id
                  ? 'bg-[#231710] text-white'
                  : 'text-[#231710] hover:bg-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Spicing */}
        <div className="flex flex-wrap items-center gap-1 bg-[#FAF6F0] p-1 rounded-lg border border-[#E8E0D5] min-w-0">
          <span className="text-[11px] font-bold text-[#6B5B4E] px-1.5 shrink-0">
            التحويجة:
          </span>
          {SPICING_OPTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSpicing(s.id)}
              className={`min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-cairo font-bold transition cursor-pointer ${
                spicing === s.id
                  ? 'bg-[#231710] text-white'
                  : 'text-[#231710] hover:bg-white'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Grind */}
        <div className="flex flex-wrap items-center gap-1 bg-[#FAF6F0] p-1 rounded-lg border border-[#E8E0D5] min-w-0">
          <span className="text-[11px] font-bold text-[#6B5B4E] px-1.5 shrink-0">
            الطحن:
          </span>
          {GRIND_OPTIONS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGrindSize(g.id)}
              className={`min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-cairo font-bold transition cursor-pointer ${
                grindSize === g.id
                  ? 'bg-[#231710] text-white'
                  : 'text-[#231710] hover:bg-white'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: READY COFFEE & BLENDS                                        */}
      {/* =================================================================== */}
      {coffeeTab === 'ready' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
          {readyCoffeeCards.map((card) => {
            const extra = getCardExtraSpicing(card);
            const effectivePricePerKg = card.pricePerKg + extra.pricePerKg;
            return (
              <div
                key={card.id}
                className="bg-white rounded-xl border border-[#E8E0D5] hover:border-[#C5B8A8] p-3 flex flex-col justify-between transition space-y-2 min-w-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1 flex-wrap min-w-0">
                      <span className="bg-[#FAF6F0] text-[#9A6836] border border-[#E8E0D5] text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums shrink-0">
                        {effectivePricePerKg} ج/كجم
                      </span>
                      {typeof card.pluCode === 'number' && (
                        <span className="bg-[#231710] text-[#D4AF37] text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                          زر {card.pluCode}
                        </span>
                      )}
                      {typeof card.stockKg === 'number' && (
                        <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                          {card.stockKg > 0 ? `${Math.round(card.stockKg * 100) / 100} كجم` : 'متاح'}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAmountModalCard(card);
                        setTargetEgpInput('50');
                      }}
                      className="min-h-[30px] bg-[#FAF6F0] hover:bg-[#231710] text-[#231710] hover:text-white border border-[#E8E0D5] px-2.5 py-1 rounded-md text-[11px] font-cairo font-bold transition cursor-pointer shrink-0"
                    >
                      بيع بمبلغ
                    </button>
                  </div>

                  <h3 className="font-cairo font-bold text-sm text-[#231710] leading-snug break-words">
                    {card.name}
                  </h3>
                  <p className="text-[11px] font-medium text-[#6B5B4E] mt-0.5 leading-snug">
                    {card.desc}
                  </p>
                </div>

                {/* 4 Compact 1-Click Weight Buttons */}
                <div className="grid grid-cols-2 gap-1.5">
                  {QUICK_WEIGHTS.map((w) => {
                    const price = Math.round((effectivePricePerKg * w.grams) / 1000);
                    return (
                      <button
                        key={w.grams}
                        type="button"
                        onClick={() => handleAddReadyCoffeeWeight(card, w.grams)}
                        className="min-h-[34px] bg-[#FAF6F0] hover:bg-[#231710] text-[#231710] hover:text-white border border-[#E8E0D5] hover:border-[#231710] rounded-lg py-1.5 px-2 flex items-center justify-between transition cursor-pointer group"
                      >
                        <span className="font-cairo font-bold text-[11px]">{w.label}</span>
                        <span className="font-bold text-[11px] text-[#6B5B4E] group-hover:text-white tabular-nums">
                          {price} ج
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: CUSTOM BLEND BAG BY GRAMS OR EGP                             */}
      {/* =================================================================== */}
      {coffeeTab === 'custom_bag' && (
        <div className="space-y-3 min-w-0">
          {/* Top Tray: Current Custom Coffee Bag */}
          <div className="bg-white rounded-xl p-3 border border-[#E8E0D5] space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="font-cairo font-bold text-sm text-[#231710]">
                  كيس التوليفة الحالي:
                </span>
                <span className="text-[11px] font-medium text-[#6B5B4E]">
                  اضغط على أوزان أو مبالغ البن بالأسفل لإضافتها في نفس الكيس
                </span>
              </div>

              {bagItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBagItems([])}
                  className="text-[11px] font-bold text-[#B83B2B] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>إفراغ الكيس</span>
                </button>
              )}
            </div>

            {bagItems.length === 0 ? (
              <div className="bg-[#FAF6F0] rounded-lg p-3.5 text-center border border-dashed border-[#E8E0D5] text-[11px] font-medium text-[#6B5B4E]">
                الكيس فارغ حالياً — اختر من أصناف البن بالأسفل بالجرام أو بالجنيه لتكوين التوليفة
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {bagItems.map((item) => (
                  <div
                    key={item.id}
                    className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2.5 py-1.5 flex items-center gap-2"
                  >
                    <div>
                      <span className="font-cairo font-bold text-[11px] text-[#231710] block">
                        {item.name}
                      </span>
                      <span className="text-[10px] font-medium text-[#6B5B4E] tabular-nums">
                        {item.grams} جم • {item.priceEgp} ج.م
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setBagItems((prev) => prev.filter((x) => x.id !== item.id))
                      }
                      className="w-5 h-5 rounded-md bg-red-50 hover:bg-red-100 text-[#B83B2B] flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Total & Add Bag Button */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8E0D5]">
              <div className="flex items-center gap-3">
                <div>
                  <span className="text-[10px] font-medium text-[#6B5B4E] block">
                    إجمالي وزن الكيس
                  </span>
                  <span className="font-cairo font-bold text-sm text-[#231710] tabular-nums">
                    {bagTotals.totalGrams} جم
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-medium text-[#6B5B4E] block">
                    إجمالي سعر التوليفة
                  </span>
                  <span className="font-cairo font-extrabold text-lg text-[#231710] tabular-nums">
                    {bagTotals.finalPriceEgp} ج.م
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {bagItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onPrintSticker({
                        title: `توليفة بن مخصوصة (${bagTotals.totalGrams} جم)`,
                        weightLabel: `${bagTotals.totalGrams} جم`,
                        roastOrSpec: `${bagTotals.recipeText} • ${roastLabel} • ${spicingLabel}`,
                        price: bagTotals.finalPriceEgp,
                        barcode: `209900${String(bagTotals.totalGrams).padStart(5, '0')}7`,
                        date: new Date().toLocaleDateString('ar-EG'),
                      })
                    }
                    className="min-h-[36px] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] px-3 py-1.5 rounded-lg font-cairo font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Tag className="w-3.5 h-3.5 text-[#9A6836]" />
                    <span>طباعة استيكر</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAddCustomBagToInvoice}
                  disabled={bagItems.length === 0}
                  className={`min-h-[36px] px-4 py-1.5 rounded-lg font-cairo font-bold text-xs flex items-center gap-1.5 transition cursor-pointer ${
                    bagItems.length > 0
                      ? 'bg-[#231710] hover:bg-[#3A271C] text-white'
                      : 'bg-[#FAF6F0] text-[#6B5B4E] border border-[#E8E0D5] cursor-not-allowed'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>إضافة كيس التوليفة ({bagTotals.finalPriceEgp} ج.م)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Bean Cards to Add into Bag by Grams or EGP */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
            {customCoffeeOrigins.map((origin) => (
              <div
                key={origin.id}
                className="bg-white rounded-xl border border-[#E8E0D5] hover:border-[#C5B8A8] p-3 space-y-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-cairo font-bold text-sm text-[#231710] truncate">
                    {origin.name}
                  </h3>
                  <div className="flex items-center gap-1 shrink-0">
                    {typeof origin.pluCode === 'number' && (
                      <span className="bg-[#231710] text-[#D4AF37] text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums">
                        زر {origin.pluCode}
                      </span>
                    )}
                    <span className="bg-[#FAF6F0] text-[#9A6836] text-[10px] font-bold px-2 py-0.5 rounded-md border border-[#E8E0D5] tabular-nums">
                      {origin.pricePerKg} ج/كجم
                    </span>
                  </div>
                </div>

                {/* Add by Grams */}
                <div className="space-y-1">
                  <span className="text-[10px] font-medium text-[#6B5B4E] block">
                    إضافة بالجرام للكيس:
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {[50, 100, 125, 250].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => handleAddBeanByGrams(origin, g)}
                        className="min-h-[32px] bg-[#FAF6F0] hover:bg-[#231710] text-[#231710] hover:text-white border border-[#E8E0D5] rounded-lg py-1 px-1 text-[11px] font-bold tabular-nums cursor-pointer transition whitespace-nowrap"
                      >
                        +{g} جم
                      </button>
                    ))}
                  </div>
                </div>

                {/* Add by Money EGP */}
                <div className="space-y-1">
                  <span className="text-[10px] font-medium text-[#9A6836] block">
                    إضافة بمبلغ بالجنيه للكيس:
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {[25, 50, 75, 100].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => handleAddBeanByEgp(origin, amt)}
                        className="min-h-[32px] bg-[#FAF6F0] hover:bg-[#231710] text-[#231710] hover:text-white border border-[#E8E0D5] rounded-lg py-1 px-1 text-[11px] font-bold tabular-nums cursor-pointer transition whitespace-nowrap"
                      >
                        +{amt} ج
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ON-DEMAND SELL-BY-AMOUNT MODAL FOR READY COFFEE                     */}
      {/* =================================================================== */}
      {amountModalCard && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 border border-[#E8E0D5] shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-3">
              <h3 className="font-cairo font-bold text-base text-[#231710]">
                بيع بمبلغ: {amountModalCard.name}
              </h3>
              <button
                type="button"
                onClick={() => setAmountModalCard(null)}
                className="w-10 h-10 rounded-xl bg-[#FAF6F0] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={targetEgpInput}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9٠-٩.,٫]/g, '');
                  setTargetEgpInput(cleaned);
                }}
                placeholder="أدخل المبلغ..."
                className={`w-full bg-[#FAF6F0] border rounded-2xl px-4 py-3 text-2xl font-bold text-center text-[#231710] tabular-nums outline-none ${
                  !isTargetEgpValid
                    ? 'border-rose-400 focus:border-rose-600 bg-rose-50/50'
                    : 'border-[#E8E0D5] focus:border-[#231710]'
                }`}
              />
              {!isTargetEgpValid ? (
                <div className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-center">
                  يرجى إدخال مبلغ صحيح أكبر من صفر للمتابعة
                </div>
              ) : targetEgp < 10 ? (
                <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-center">
                  تنبيه: المبلغ المدخل ({targetEgp} ج.م) أقل من 10 ج.م — يمكنك المتابعة إذا كان مقصوداً
                </div>
              ) : null}
              <div className="grid grid-cols-5 gap-1.5">
                {[30, 50, 100, 150, 200].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTargetEgpInput(String(amt))}
                    className={`min-h-[40px] py-2 rounded-xl text-xs font-bold tabular-nums cursor-pointer border transition ${
                      targetEgp === amt
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                    }`}
                  >
                    {amt} ج
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] rounded-2xl p-3.5 flex items-center justify-between">
              <span className="text-xs text-[#6B5B4E] font-medium">الوزن المقابل للمبلغ:</span>
              <span className="font-cairo font-bold text-lg text-[#9A6836] tabular-nums">
                {isTargetEgpValid
                  ? Math.max(
                      1,
                      Math.round(
                        (targetEgp /
                          (amountModalCard.pricePerKg + getCardExtraSpicing(amountModalCard).pricePerKg)) *
                          1000
                      )
                    )
                  : 0}{' '}
                جم
              </span>
            </div>

            <button
              type="button"
              disabled={!isTargetEgpValid}
              onClick={handleConfirmAmountModal}
              className="w-full min-h-[44px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 text-white font-cairo font-bold text-sm py-3.5 rounded-2xl cursor-pointer transition"
            >
              + إضافة للفاتورة ({isTargetEgpValid ? targetEgp : 0} ج.م)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
