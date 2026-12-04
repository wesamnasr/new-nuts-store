'use client';

import React, { useState, useMemo } from 'react';
import {
  Gift,
  Plus,
  Layers,
  RotateCcw,
  X,
  Check,
} from 'lucide-react';
import {
  CartItem,
  PartitionedBoxTierId,
  Product,
  Promotion,
} from '@/types/store';
import {
  PARTITIONED_BOX_TIERS,
  calculatePartitionedBoxValuation,
  isUnitProduct,
} from '@/lib/pricing';
import { getSafeImageUrl, stripUiEmojis } from '@/lib/defaults';
import { StickerPreviewData } from '@/components/SupermarketReceiptModal';

interface PosBoxesPageProps {
  products: Product[];
  promotions: Promotion[];
  canSeeProfits: boolean;
  onAddPosItem: (item: CartItem) => void;
  onPrintSticker: (sticker: StickerPreviewData) => void;
  showToast: (title: string, subtitle?: string) => void;
  boxTab?: 'ready' | 'touch_builder';
  onChangeBoxTab?: (tab: 'ready' | 'touch_builder') => void;
}

interface ReadyPresetBox {
  id: string;
  name: string;
  tierId: PartitionedBoxTierId;
  badge: string;
  slotIds: string[];
}

export default function PosBoxesPage({
  products,
  promotions,
  onAddPosItem,
  showToast,
  boxTab: externalBoxTab,
  onChangeBoxTab,
}: PosBoxesPageProps) {
  const [internalBoxTab, setInternalBoxTab] = useState<'ready' | 'touch_builder'>('ready');
  const boxTab = externalBoxTab ?? internalBoxTab;
  const setBoxTab = (tab: 'ready' | 'touch_builder') => {
    setInternalBoxTab(tab);
    onChangeBoxTab?.(tab);
  };

  // Touch-to-Fill Box Builder State
  const [selectedTierId, setSelectedTierId] = useState<PartitionedBoxTierId>('roqan_4');
  const [slotProducts, setSlotProducts] = useState<Array<Product | null>>([
    null,
    null,
    null,
    null,
  ]);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number>(0);

  const activeTier = useMemo(
    () =>
      PARTITIONED_BOX_TIERS.find((t) => t.id === selectedTierId) ||
      PARTITIONED_BOX_TIERS[0],
    [selectedTierId]
  );

  // Switch Box Size (4 slots vs 6 slots)
  const handleSelectTier = (tierId: PartitionedBoxTierId) => {
    const tier =
      PARTITIONED_BOX_TIERS.find((t) => t.id === tierId) || PARTITIONED_BOX_TIERS[0];
    setSelectedTierId(tierId);
    const nextSlots: Array<Product | null> = Array.from(
      { length: tier.slotsCount },
      (_, idx) => slotProducts[idx] || null
    );
    setSlotProducts(nextSlots);
    const firstEmpty = nextSlots.findIndex((s) => s === null);
    setActiveSlotIndex(firstEmpty >= 0 ? firstEmpty : 0);
  };

  // Tap a product card -> immediately fills the active/next empty slot
  const handleTapProductForSlot = (prod: Product) => {
    const next = [...slotProducts];
    const targetIdx =
      next[activeSlotIndex] === null
        ? activeSlotIndex
        : next.findIndex((s) => s === null);

    const idxToFill = targetIdx >= 0 ? targetIdx : activeSlotIndex;
    next[idxToFill] = prod;
    setSlotProducts(next);

    const nextEmpty = next.findIndex((s, i) => s === null && i > idxToFill);
    const anyEmpty = next.findIndex((s) => s === null);
    if (nextEmpty >= 0) {
      setActiveSlotIndex(nextEmpty);
    } else if (anyEmpty >= 0) {
      setActiveSlotIndex(anyEmpty);
    } else {
      setActiveSlotIndex((idxToFill + 1) % activeTier.slotsCount);
    }
  };

  const handleClearSlot = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = [...slotProducts];
    next[idx] = null;
    setSlotProducts(next);
    setActiveSlotIndex(idx);
  };

  const handleClearAllSlots = () => {
    setSlotProducts(Array.from({ length: activeTier.slotsCount }, () => null));
    setActiveSlotIndex(0);
  };

  // Calculate Touch Box Valuation for filled slots
  const filledCount = slotProducts.filter(Boolean).length;
  const isBoxComplete = filledCount === activeTier.slotsCount;

  const touchBoxValuation = useMemo(() => {
    const resolvedProds = slotProducts.map((p) => p || products[0]).filter(Boolean);
    const slotsInput = resolvedProds.map((p, idx) => ({
      slotNumber: idx + 1,
      product: p,
      roastOption: p.roastOptions?.[0] || 'محمص مملح',
    }));
    return calculatePartitionedBoxValuation(activeTier, slotsInput);
  }, [activeTier, slotProducts, products]);

  const handleAddTouchBoxToInvoice = () => {
    if (!isBoxComplete) {
      showToast(
        'أكمل خانات البوكس أولاً',
        `متبقي ${activeTier.slotsCount - filledCount} خانة فارغة — اضغط على الأصناف لملئها`
      );
      return;
    }

    onAddPosItem({
      cartItemId: `pos-touchbox-${activeTier.id}-${Date.now()}`,
      productId: `box-${activeTier.id}`,
      productName: activeTier.name.includes('خانات')
        ? activeTier.name
        : `${activeTier.name} (${activeTier.slotsCount} خانات)`,
      productImage: getSafeImageUrl(slotProducts[0]?.image),
      weightId: activeTier.id,
      weightLabel: `${activeTier.totalGrams} جم (${activeTier.slotsCount} خانات)`,
      roastOption: slotProducts.map((p) => p?.name).join(' + '),
      unitPrice: touchBoxValuation.finalBoxPriceEgp,
      quantity: 1,
      rawCostEgp: touchBoxValuation.totalRawCostEgp,
      customWeightGrams: activeTier.totalGrams,
      isPartitionedBox: true,
      partitionedBoxSize: activeTier.id,
      partitionedBoxTierId: activeTier.id,
      partitionedSlots: touchBoxValuation.slots,
    });

    showToast(
      `تمت إضافة "${activeTier.name}" للفاتورة`,
      `${touchBoxValuation.finalBoxPriceEgp} ج.م`
    );
    handleClearAllSlots();
  };

  // Ready 1-Click Boxes Catalog
  const readyBoxes: ReadyPresetBox[] = useMemo(() => {
    const p = (idx: number) => products[idx]?.id || products[0]?.id || '';
    const tierGrams = (tierId: PartitionedBoxTierId) =>
      PARTITIONED_BOX_TIERS.find((t) => t.id === tierId)?.totalGrams || 440;
    return [
      {
        id: 'ready-roqan-4',
        name: 'بوكس الروقان الجاهز (4 خانات)',
        tierId: 'roqan_4',
        badge: `${tierGrams('roqan_4')} جم`,
        slotIds: [p(2), p(5), p(6), p(10)],
      },
      {
        id: 'ready-sahra-4',
        name: 'بوكس السهرة والتسالي (4 خانات)',
        tierId: 'roqan_4',
        badge: `${tierGrams('roqan_4')} جم`,
        slotIds: [p(5), p(6), p(7), p(8)],
      },
      {
        id: 'ready-family-6',
        name: 'بوكس لمة العيلة (6 خانات)',
        tierId: 'family_6',
        badge: `${tierGrams('family_6')} جم`,
        slotIds: [p(0), p(1), p(2), p(3), p(5), p(12)],
      },
      {
        id: 'ready-vip-6',
        name: 'بوكس الملوك VIP الفاخر (6 خانات)',
        tierId: 'vip_6',
        badge: `${tierGrams('vip_6')} جم`,
        slotIds: [p(0), p(1), p(2), p(3), p(4), p(12)],
      },
    ];
  }, [products]);

  const handleAddReadyBox = (preset: ReadyPresetBox) => {
    const tier =
      PARTITIONED_BOX_TIERS.find((t) => t.id === preset.tierId) ||
      PARTITIONED_BOX_TIERS[0];
    const slotsInput = preset.slotIds.map((pid, idx) => {
      const prod =
        products.find((p) => p.id === pid) || products[idx % products.length];
      return {
        slotNumber: idx + 1,
        product: prod,
        roastOption: prod?.roastOptions?.[0] || 'محمص مملح',
      };
    });
    const val = calculatePartitionedBoxValuation(tier, slotsInput);
    onAddPosItem({
      cartItemId: `pos-ready-box-${preset.id}-${Date.now()}`,
      productId: preset.id,
      productName: preset.name,
      productImage: getSafeImageUrl(slotsInput[0]?.product?.image),
      weightId: tier.id,
      weightLabel: `${tier.totalGrams} جم (${tier.slotsCount} خانات)`,
      roastOption: val.slots.map((s) => s.productName).join(' + '),
      unitPrice: val.finalBoxPriceEgp,
      quantity: 1,
      rawCostEgp: val.totalRawCostEgp,
      customWeightGrams: tier.totalGrams,
      isPartitionedBox: true,
      partitionedBoxSize: tier.id,
      partitionedBoxTierId: tier.id,
      partitionedSlots: val.slots,
    });
  };

  const handleAddPromoBox = (promo: Promotion) => {
    const effectivePrice = promo.discountedPrice ?? promo.promoPrice ?? 0;
    onAddPosItem({
      cartItemId: `pos-promo-${promo.id}`,
      productId: `flash-promo-${promo.id}`,
      isFlashPromo: true,
      flashPromoId: promo.id,
      productName: stripUiEmojis(promo.title),
      productImage: getSafeImageUrl(promo.image),
      weightId: 'promo-box',
      weightLabel: stripUiEmojis(promo.badgeText || 'بوكس عرض جاهز'),
      roastOption: stripUiEmojis(promo.subtitle),
      unitPrice: effectivePrice,
      quantity: 1,
      rawCostEgp: promo.totalRawCost ?? Math.round(effectivePrice * 0.72),
    });
  };

  return (
    <div className="space-y-3 w-full max-w-full min-w-0 overflow-x-hidden">
      {/* =================================================================== */}
      {/* 2 SIMPLE MODE TABS: READY BOXES VS TOUCH-TO-FILL BOX BUILDER        */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white p-1.5 rounded-xl border border-[#E8E0D5]">
        <button
          type="button"
          onClick={() => setBoxTab('ready')}
          className={`min-h-[36px] py-2 px-3 rounded-lg font-cairo font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
            boxTab === 'ready'
              ? 'bg-[#231710] text-white'
              : 'bg-[#FAF6F0] text-[#231710] hover:bg-[#F3ECE1]'
          }`}
        >
          <Gift className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">البوكسات الجاهزة (بضغطة واحدة)</span>
        </button>

        <button
          type="button"
          onClick={() => setBoxTab('touch_builder')}
          className={`min-h-[36px] py-2 px-3 rounded-lg font-cairo font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
            boxTab === 'touch_builder'
              ? 'bg-[#231710] text-white'
              : 'bg-[#FAF6F0] text-[#231710] hover:bg-[#F3ECE1]'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">تكوين بوكس مخصوص باللمس</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: READY 1-CLICK BOXES                                          */}
      {/* =================================================================== */}
      {boxTab === 'ready' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
          {readyBoxes.map((preset) => {
            const tier =
              PARTITIONED_BOX_TIERS.find((t) => t.id === preset.tierId) ||
              PARTITIONED_BOX_TIERS[0];
            const slotsInput = preset.slotIds.map((pid, idx) => {
              const prod =
                products.find((p) => p.id === pid) ||
                products[idx % Math.max(1, products.length)];
              return {
                slotNumber: idx + 1,
                product: prod,
                roastOption: prod?.roastOptions?.[0] || 'محمص مملح',
              };
            });
            const val = calculatePartitionedBoxValuation(tier, slotsInput);

            return (
              <div
                key={preset.id}
                className="bg-white rounded-xl border border-[#E8E0D5] hover:border-[#C5B8A8] p-3 flex flex-col justify-between transition space-y-2 min-w-0"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="bg-[#FAF6F0] border border-[#E8E0D5] text-[#6B5B4E] text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0">
                      {preset.badge}
                    </span>
                    <span className="font-cairo font-extrabold text-base text-[#231710] tabular-nums shrink-0">
                      {val.finalBoxPriceEgp} ج.م
                    </span>
                  </div>

                  <h3 className="font-cairo font-bold text-sm text-[#231710] leading-snug break-words">
                    {preset.name}
                  </h3>

                  {/* Simple Pills of Contents */}
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {val.slots.map((s) => (
                      <span
                        key={s.slotNumber}
                        className="bg-[#FAF6F0] text-[#6B5B4E] text-[10px] font-medium px-1.5 py-0.5 rounded border border-[#E8E0D5]"
                      >
                        {s.productName}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleAddReadyBox(preset)}
                  className="w-full min-h-[36px] bg-[#231710] hover:bg-[#3A271C] text-white font-cairo font-bold text-xs py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>إضافة للفاتورة ({val.finalBoxPriceEgp} ج.م)</span>
                </button>
              </div>
            );
          })}

          {promotions
            .filter((p) => p.active)
            .map((promo) => (
              <div
                key={promo.id}
                className="bg-white rounded-xl border border-[#E8E0D5] hover:border-[#C5B8A8] p-3 flex flex-col justify-between transition space-y-2 min-w-0"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="bg-[#FAF6F0] border border-[#E8E0D5] text-[#9A6836] text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0">
                      عرض جاهز
                    </span>
                    <span className="font-cairo font-extrabold text-base text-[#231710] tabular-nums shrink-0">
                      {promo.discountedPrice ?? promo.promoPrice} ج.م
                    </span>
                  </div>

                  <h3 className="font-cairo font-bold text-sm text-[#231710] leading-snug break-words">
                    {stripUiEmojis(promo.title)}
                  </h3>
                  <p className="text-[11px] font-medium text-[#6B5B4E] line-clamp-2">
                    {stripUiEmojis(promo.subtitle)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleAddPromoBox(promo)}
                  className="w-full min-h-[36px] bg-[#231710] hover:bg-[#3A271C] text-white font-cairo font-bold text-xs py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>إضافة للفاتورة ({promo.discountedPrice ?? promo.promoPrice} ج.م)</span>
                </button>
              </div>
            ))}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: TOUCH-TO-FILL CUSTOM BOX                                     */}
      {/* =================================================================== */}
      {boxTab === 'touch_builder' && (
        <div className="space-y-3 min-w-0">
          {/* Step 1: Pick Box Size (3 Clean Buttons) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
            {PARTITIONED_BOX_TIERS.map((tier) => {
              const isSelected = selectedTierId === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => handleSelectTier(tier.id)}
                  className={`p-2.5 rounded-xl border text-right transition cursor-pointer flex items-center justify-between gap-2 min-w-0 ${
                    isSelected
                      ? 'bg-[#231710] text-white border-[#231710]'
                      : 'bg-white text-[#231710] border-[#E8E0D5] hover:border-[#C5B8A8]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-cairo font-bold text-xs leading-snug">{tier.name}</div>
                    <div className="text-[10px] opacity-80">
                      {tier.slotsCount} خانات × {tier.gramsPerSlot} جم = {tier.totalGrams} جم
                    </div>
                  </div>
                  <span className="font-cairo font-bold text-[10px] px-2 py-0.5 rounded-lg bg-black/10 tabular-nums shrink-0">
                    {tier.slotsCount} خانات
                  </span>
                </button>
              );
            })}
          </div>

          {/* Step 2: Visual Box Slots Tray + Instant Add Button */}
          <div className="bg-white rounded-xl p-3 border border-[#E8E0D5] space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="font-cairo font-bold text-xs text-[#231710]">
                  خانات البوكس ({filledCount} من {activeTier.slotsCount}):
                </span>
                <span className="text-[11px] font-medium text-[#6B5B4E]">
                  اضغط على أي صنف بالأسفل لملء الخانة المحددة
                </span>
              </div>

              {filledCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllSlots}
                  className="text-[11px] font-bold text-[#B83B2B] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>إفراغ الخانات</span>
                </button>
              )}
            </div>

            {/* Visual Slots Grid (4 or 6 Slots — safely fits inside narrow POS split pane) */}
            <div
              className={`grid gap-2 min-w-0 ${
                activeTier.slotsCount === 4
                  ? 'grid-cols-2 sm:grid-cols-4'
                  : 'grid-cols-2 sm:grid-cols-3'
              }`}
            >
              {slotProducts.map((slotProd, idx) => {
                const isTarget = activeSlotIndex === idx;
                return (
                  <div
                    key={idx}
                    onClick={() => setActiveSlotIndex(idx)}
                    className={`relative rounded-xl p-2 border transition cursor-pointer flex flex-col items-center justify-center text-center min-h-[76px] min-w-0 ${
                      slotProd
                        ? 'bg-[#FAF6F0] border-[#231710]'
                        : isTarget
                          ? 'bg-[#FAF6F0] border-[#9A6836] border-dashed'
                          : 'bg-[#FAF6F0]/50 border-[#E8E0D5] border-dashed'
                    }`}
                  >
                    <span className="absolute top-1 right-1.5 text-[10px] font-bold text-[#6B5B4E]">
                      #{idx + 1}
                    </span>

                    {slotProd ? (
                      <>
                        <button
                          type="button"
                          onClick={(e) => handleClearSlot(idx, e)}
                          className="absolute top-1 left-1 w-4 h-4 rounded-full bg-red-50 hover:bg-red-100 text-[#B83B2B] flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                        <img
                          src={getSafeImageUrl(slotProd.image)}
                          alt={slotProd.name}
                          className="w-8 h-8 rounded-md object-cover mb-1"
                        />
                        <span className="font-cairo font-bold text-[11px] text-[#231710] leading-tight break-words w-full line-clamp-2">
                          {slotProd.name}
                        </span>
                        <span className="text-[10px] font-medium text-[#6B5B4E] tabular-nums">
                          {activeTier.gramsPerSlot} جم
                        </span>
                      </>
                    ) : (
                      <div className="text-[11px] font-medium text-[#6B5B4E] py-1">
                        {isTarget ? 'اختر صنفاً' : 'خانة فارغة'}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom Action Bar of Box Tray */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8E0D5]">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-[#6B5B4E]">سعر البوكس:</span>
                <span className="font-cairo font-extrabold text-lg text-[#231710] tabular-nums">
                  {filledCount > 0 ? touchBoxValuation.finalBoxPriceEgp : activeTier.basePriceEgp}{' '}
                  ج.م
                </span>
              </div>

              <button
                type="button"
                onClick={handleAddTouchBoxToInvoice}
                disabled={!isBoxComplete}
                className={`min-h-[36px] px-4 py-2 rounded-lg font-cairo font-bold text-xs flex items-center gap-1.5 transition cursor-pointer ${
                  isBoxComplete
                    ? 'bg-[#231710] hover:bg-[#3A271C] text-white'
                    : 'bg-[#FAF6F0] text-[#6B5B4E] border border-[#E8E0D5] cursor-not-allowed'
                }`}
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isBoxComplete
                    ? `إضافة البوكس للفاتورة (${touchBoxValuation.finalBoxPriceEgp} ج.م)`
                    : `اختر ${activeTier.slotsCount - filledCount} أصناف متبقية`}
                </span>
              </button>
            </div>
          </div>

          {/* Step 3: Simple Touch Product Cards Grid to Fill Slots (Weight products only) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 min-w-0">
            {products.filter((p) => !isUnitProduct(p)).map((prod) => {
              const slotCost = Math.round(
                ((prod.pricePerKg || 400) * activeTier.gramsPerSlot) / 1000
              );
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleTapProductForSlot(prod)}
                  className="min-h-[40px] bg-white hover:bg-[#FAF6F0] border border-[#E8E0D5] hover:border-[#C5B8A8] rounded-xl p-2 text-right transition cursor-pointer flex items-center gap-2 min-w-0"
                >
                  <img
                    src={getSafeImageUrl(prod.image)}
                    alt={prod.name}
                    className="w-9 h-9 rounded-lg object-cover shrink-0 bg-[#FAF6F0]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-cairo font-bold text-[11px] text-[#231710] leading-tight break-words line-clamp-2">
                      {prod.name}
                    </div>
                    <div className="text-[10px] font-bold text-[#9A6836] tabular-nums mt-0.5">
                      + خانة ({slotCost} ج)
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
