'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Gift,
  Layers,
  Check,
  Trash2,
  ShoppingBag,
  Award,
  Info,
  Wand2,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import {
  PARTITIONED_BOX_PRESETS,
  calculatePartitionedBox,
  buildDefaultPartitionedBoxSlots,
  isUnitProduct,
} from '@/lib/pricing';
import { getResolvedPartitionedBoxPresets } from '@/lib/dynamic-storefront';
import {
  BoxSlotSelection,
  PartitionedBoxSize,
  Product,
  RoastOption,
} from '@/types/store';
import { getSafeImageUrl } from '@/lib/defaults';
import { updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import CustomMixBoxStudio from '@/components/boxes/CustomMixBoxStudio';

function BuildBoxStudioContent() {
  const { storeData, addPartitionedBoxToCart, setIsCartOpen } = useStore();
  const searchParams = useSearchParams();

  const initialSizeRaw = searchParams.get('size');
  const initialTabParam = searchParams.get('tab') || searchParams.get('mode');

  const [activeMode, setActiveMode] = useState<'mix' | 'partitioned'>(() => {
    if (initialTabParam === 'mix' || (initialSizeRaw && ['500', '1000', '2000'].includes(initialSizeRaw))) {
      return 'mix';
    }
    return 'partitioned';
  });

  const customMixInitialCapacity = useMemo(() => {
    if (initialSizeRaw === '500') return 500;
    if (initialSizeRaw === '2000') return 2000;
    return 1000;
  }, [initialSizeRaw]);

  const initialSizeParam = searchParams.get('size') as PartitionedBoxSize | null;
  const [boxSize, setBoxSize] = useState<PartitionedBoxSize>(
    initialSizeParam && PARTITIONED_BOX_PRESETS[initialSizeParam]
      ? initialSizeParam
      : 'roqan_4'
  );

  const boxPresets = useMemo(
    () => getResolvedPartitionedBoxPresets(storeData?.settings),
    [storeData?.settings]
  );
  const preset = boxPresets[boxSize];
  const [slots, setSlots] = useState<Array<BoxSlotSelection | null>>([
    null,
    null,
    null,
    null,
  ]);
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [justAdded, setJustAdded] = useState(false);
  const [highlightedEmptySlotIdx, setHighlightedEmptySlotIdx] = useState<number | null>(null);
  const [giftNote, setGiftNote] = useState<string>('');

  useBrowserUrlSync((params) => {
    const tab = params.get('tab') || params.get('mode');
    const szRaw = params.get('size');
    if (tab === 'partitioned' || (szRaw && ['roqan_4', 'family_6', 'vip_6'].includes(szRaw))) {
      setActiveMode('partitioned');
    } else if (tab === 'mix' || (szRaw && ['500', '1000', '2000'].includes(szRaw))) {
      setActiveMode('mix');
    }

    const sz = params.get('size') as PartitionedBoxSize | null;
    if (sz && PARTITIONED_BOX_PRESETS[sz]) {
      setBoxSize(sz);
    }
    const cat = params.get('cat');
    if (cat && ['all', 'seeds', 'luxury', 'sweets'].includes(cat)) {
      setCategoryFilter(cat);
    } else {
      setCategoryFilter('all');
    }
    const slotParam = params.get('slot');
    if (slotParam) {
      const idx = Number(slotParam) - 1;
      if (!Number.isNaN(idx) && idx >= 0) {
        setActiveSlotIdx(idx);
      }
    }
  });

  const products = useMemo(() => {
    const hiddenCatIds = new Set(
      (storeData?.categories || [])
        .filter((c) => c.showOnline === false)
        .map((c) => c.id)
    );
    const all = storeData?.products || [];
    return all.filter(
      (p) =>
        p.showOnline !== false &&
        !hiddenCatIds.has(p.categoryId) &&
        !isUnitProduct(p) &&
        ![
          'cat-coffee',
          'cat-coffee-espresso',
          'cat-coffee-bar',
          'cat-mixed-boxes',
          'cat-partitioned-boxes',
          'cat-quick-cups',
          'cat-honey-spices',
        ].includes(p.categoryId)
    );
  }, [storeData?.products, storeData?.categories]);

  useEffect(() => {
    const targetCount = boxPresets[boxSize].slotsCount;
    setSlots((prev) => {
      const next = Array.from({ length: targetCount }, (_, i) => {
        const existing = prev[i];
        if (!existing) return null;
        return {
          ...existing,
          slotIndex: i + 1,
          slotGrams: boxPresets[boxSize].gramsPerSlot,
        };
      });
      return next;
    });
    setActiveSlotIdx(0);
  }, [boxSize, boxPresets]);

  const filteredProducts = useMemo(() => {
    if (categoryFilter === 'all') return products;
    if (categoryFilter === 'seeds') {
      return products.filter((p) =>
        ['cat-snacks', 'cat-seeds-crackers'].includes(p.categoryId)
      );
    }
    if (categoryFilter === 'luxury') {
      return products.filter((p) => p.categoryId === 'cat-luxury-nuts');
    }
    if (categoryFilter === 'sweets') {
      return products.filter((p) =>
        ['cat-choco-candy', 'cat-candy-jelly', 'cat-honey-spices', 'cat-dates-yameesh', 'cat-sweets-savory'].includes(
          p.categoryId
        )
      );
    }
    return products;
  }, [products, categoryFilter]);

  const assignProductToSlot = (product: Product, targetIdx?: number) => {
    const idxToFill =
      typeof targetIdx === 'number'
        ? targetIdx
        : slots.findIndex((s) => s === null) !== -1
          ? slots.findIndex((s) => s === null)
          : activeSlotIdx;

    const pricePerKg =
      product.pricePerKg ||
      product.weights.find((w) => (w.weightGrams || w.grams) === 1000)?.price ||
      350;
    const costPerKg = product.costPerKg || Math.round(pricePerKg * 0.68);
    const isSuperVipItem = Boolean(
      product.isSuperVipItem ||
        pricePerKg >= 750 ||
        product.name.includes('فستق') ||
        product.name.includes('كاجو') ||
        product.name.includes('بندق') ||
        product.name.includes('عين جمل')
    );

    const newSlot: BoxSlotSelection = {
      slotIndex: idxToFill + 1,
      productId: product.id,
      productName: product.name,
      productImage: getSafeImageUrl(product.image),
      roastOption: product.roastOptions?.[0] || 'محمص مملح',
      slotGrams: preset.gramsPerSlot,
      pricePerKg,
      costPerKg,
      isSuperVipItem,
    };

    setSlots((prev) => {
      const updated = [...prev];
      updated[idxToFill] = newSlot;
      const nextEmpty = updated.findIndex((s) => s === null);
      if (nextEmpty !== -1) {
        setActiveSlotIdx(nextEmpty);
      } else {
        setActiveSlotIdx((idxToFill + 1) % preset.slotsCount);
      }
      return updated;
    });
  };

  const updateSlotRoast = (slotIdx: number, roast: RoastOption) => {
    setSlots((prev) => {
      const updated = [...prev];
      if (updated[slotIdx]) {
        updated[slotIdx] = { ...updated[slotIdx]!, roastOption: roast };
      }
      return updated;
    });
  };

  const clearSlot = (slotIdx: number) => {
    setSlots((prev) => {
      const updated = [...prev];
      updated[slotIdx] = null;
      return updated;
    });
    setActiveSlotIdx(slotIdx);
  };

  const handleAutoFillPreset = () => {
    if (products.length === 0) return;
    setSlots(buildDefaultPartitionedBoxSlots(boxSize, products));
  };

  const filledSlots = useMemo(
    () => slots.filter((s): s is BoxSlotSelection => s !== null),
    [slots]
  );

  const pricingCalc = useMemo(
    () => calculatePartitionedBox(boxSize, filledSlots, preset),
    [boxSize, filledSlots, preset]
  );

  const promptNextEmptySlot = () => {
    const firstEmpty = slots.findIndex((s) => s === null);
    if (firstEmpty !== -1) {
      setActiveSlotIdx(firstEmpty);
      setHighlightedEmptySlotIdx(firstEmpty);
      updateUrlQueryParams({ slot: firstEmpty + 1 });
      setTimeout(() => setHighlightedEmptySlotIdx(null), 3500);
    }
  };

  const handleAddBoxToCart = () => {
    if (!pricingCalc.isValid) {
      promptNextEmptySlot();
      return;
    }
    setHighlightedEmptySlotIdx(null);
    const trimmedGift = giftNote.trim();
    const slotsToSave = trimmedGift
      ? filledSlots.map((s, idx) =>
          idx === 0
            ? { ...s, roastOption: `${s.roastOption} • كارت إهداء: ${trimmedGift}` as RoastOption }
            : s
        )
      : filledSlots;
    addPartitionedBoxToCart(boxSize, slotsToSave, pricingCalc.finalPrice, 1);
    setJustAdded(true);
    setTimeout(() => {
      setJustAdded(false);
      setIsCartOpen(true);
    }, 600);
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-28 lg:pb-16">
      {/* Compact Header + Separate Action & Steps */}
      <div className="bg-white border-b border-[#E8E0D5] py-3 sm:py-6 px-3 sm:px-4">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-cairo text-lg sm:text-2xl font-bold text-[#231710]">
              صمّم علبتك وبوكس السهرة
            </h1>
            {activeMode === 'partitioned' && (
              <button
                type="button"
                onClick={handleAutoFillPreset}
                className="lg:hidden min-h-[34px] bg-[#FAF6F0] hover:bg-[#F4EFE6] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer transition shrink-0"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#9A6836]" />
                <span>تعبئة تلقائية</span>
              </button>
            )}
          </div>

          <div className="hidden sm:flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710]">
              <span className="w-5 h-5 rounded-full bg-[#231710] text-white text-[11px] flex items-center justify-center">1</span>
              <span>حجم العلبة</span>
            </span>
            <span className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710]">
              <span className="w-5 h-5 rounded-full bg-[#231710] text-white text-[11px] flex items-center justify-center">2</span>
              <span>اختيار الأصناف</span>
            </span>
            <span className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710]">
              <span className="w-5 h-5 rounded-full bg-[#231710] text-white text-[11px] flex items-center justify-center">3</span>
              <span>المراجعة والإضافة</span>
            </span>

            {activeMode === 'partitioned' && (
              <button
                type="button"
                onClick={handleAutoFillPreset}
                className="min-h-[40px] bg-[#FAF6F0] hover:bg-[#F4EFE6] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-2 cursor-pointer transition"
              >
                <Wand2 className="w-4 h-4 text-[#9A6836]" />
                <span>تعبئة تلقائية متوازنة</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-3 sm:pt-5 space-y-3.5 sm:space-y-6">
        {/* Dual-Mode Segmented Control */}
        <div className="flex p-1 bg-white rounded-xl border border-[#E8E0D5] max-w-xl mx-auto">
          <button
            type="button"
            onClick={() => {
              setActiveMode('mix');
              updateUrlQueryParams({ tab: 'mix', size: '1000' });
            }}
            className={`min-h-[36px] sm:min-h-[44px] flex-1 py-1.5 sm:py-2.5 px-2.5 sm:px-3 rounded-lg font-cairo font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeMode === 'mix'
                ? 'bg-[#231710] text-white'
                : 'text-[#6E5D4F] hover:text-[#231710]'
            }`}
          >
            <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>علبة مخصصة بالوزن</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMode('partitioned');
              updateUrlQueryParams({ tab: 'partitioned', size: 'roqan_4' });
            }}
            className={`min-h-[36px] sm:min-h-[44px] flex-1 py-1.5 sm:py-2.5 px-2.5 sm:px-3 rounded-lg font-cairo font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeMode === 'partitioned'
                ? 'bg-[#231710] text-white'
                : 'text-[#6E5D4F] hover:text-[#231710]'
            }`}
          >
            <Gift className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>بوكس السهرة المقسم</span>
          </button>
        </div>

        {activeMode === 'mix' ? (
          <CustomMixBoxStudio initialCapacity={customMixInitialCapacity} />
        ) : (
          <div className="space-y-3.5 sm:space-y-6">
            {/* Step 1: Select Box Size (Compact 3-Col Mobile Pills / Rich Desktop Cards) */}
            <div className="space-y-2 sm:space-y-3">
              <h2 className="font-cairo text-sm sm:text-base font-bold text-[#231710] flex items-center gap-1.5 sm:gap-2">
                <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#231710] text-white text-xs flex items-center justify-center font-bold">
                  1
                </span>
                <span>اختر حجم البوكس المقسم</span>
              </h2>

              <div className="grid grid-cols-3 gap-1.5 sm:gap-3.5">
                {(['roqan_4', 'family_6', 'vip_6'] as PartitionedBoxSize[]).map((sizeKey) => {
                  const p = boxPresets[sizeKey];
                  const isSelected = boxSize === sizeKey;
                  return (
                    <button
                      key={sizeKey}
                      type="button"
                      onClick={() => {
                        setBoxSize(sizeKey);
                        updateUrlQueryParams({ size: sizeKey, slot: null });
                      }}
                      className={`text-right p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 ${
                        isSelected
                          ? 'bg-[#231710] text-white border-[#231710]'
                          : 'bg-white text-[#231710] border-[#E8E0D5] hover:border-[#9A6836]'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <span className="font-cairo text-xs sm:text-base font-bold block leading-tight">
                          {p.title}
                        </span>
                        <span
                          className={`text-[11px] sm:text-xs block ${
                            isSelected ? 'text-white/75' : 'text-[#6E5D4F]'
                          }`}
                        >
                          {p.slotsCount} خانات
                        </span>
                      </div>
                      <div className="sm:text-left shrink-0 tabular-nums">
                        <span
                          className={`font-cairo text-sm sm:text-lg font-bold block ${
                            isSelected ? 'text-[#F4D393] sm:text-white' : 'text-[#231710]'
                          }`}
                        >
                          {p.basePrice} ج.م
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sticky Progress & Summary Bar for Partitioned Mode */}
            <div
              style={{ top: 'var(--navbar-height, 56px)' }}
              className="sticky z-20 bg-white/95 backdrop-blur-md rounded-xl sm:rounded-2xl border border-[#E8E0D5] p-2.5 sm:p-4 flex items-center justify-between gap-2 sm:gap-3 shadow-sm"
            >
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <span className="font-cairo font-bold text-xs sm:text-sm text-[#231710] truncate">
                  {filledSlots.length} / {preset.slotsCount} خانات
                </span>
                <span className="text-xs font-bold px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] tabular-nums shrink-0">
                  {pricingCalc.finalPrice} ج.م
                </span>
              </div>
              <button
                type="button"
                onClick={handleAddBoxToCart}
                className={`min-h-[36px] sm:min-h-[46px] px-3.5 sm:px-5 py-1.5 sm:py-2.5 rounded-control font-cairo font-black text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 transition cursor-pointer shadow-subtle shrink-0 ${
                  !pricingCalc.isValid
                    ? 'bg-[#D4AF37]/30 hover:bg-[#D4AF37]/45 text-[#231710] border border-[#C88A4B]'
                    : justAdded
                      ? 'bg-[#2F5D46] text-white'
                      : 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>
                  {justAdded
                    ? 'تمت الإضافة'
                    : pricingCalc.isValid
                      ? 'أضف للسلة'
                      : `متبقي ${preset.slotsCount - filledSlots.length}`}
                </span>
              </button>
            </div>

            {/* Main Studio Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-6 items-start">
              {/* Right Column: Visual Compartmentalized Box */}
              <div className="lg:col-span-5 lg:sticky lg:top-24 bg-white rounded-xl sm:rounded-2xl p-3 sm:p-5 border border-[#E8E0D5] space-y-2.5 sm:space-y-4">
                <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2 sm:pb-3">
                  <h3 className="font-cairo text-sm sm:text-base font-bold text-[#231710]">
                    معاينة {preset.title}
                  </h3>
                  <span className="bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs sm:text-sm px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-xl tabular-nums">
                    {pricingCalc.finalPrice} ج.م
                  </span>
                </div>

                {/* Visual Slots Container */}
                <div
                  className={`grid ${
                    preset.slotsCount === 4 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
                  } gap-1.5 sm:gap-2.5 bg-[#FAF6F0] p-2 sm:p-3 rounded-xl border border-[#E8E0D5]`}
                >
                  {slots.map((slot, idx) => {
                    const isActive = activeSlotIdx === idx;
                    const isWarmPrompted = !slot && highlightedEmptySlotIdx === idx;
                    return (
                      <div
                        key={idx}
                        onClick={() => {
                          setActiveSlotIdx(idx);
                          setHighlightedEmptySlotIdx(null);
                          updateUrlQueryParams({ slot: idx + 1 });
                        }}
                        className={`rounded-xl p-2 sm:p-2.5 border transition cursor-pointer flex flex-col justify-between min-h-[82px] sm:min-h-[125px] ${
                          slot
                            ? isActive
                              ? 'bg-white border-[#231710]'
                              : 'bg-white border-[#E8E0D5]'
                            : isWarmPrompted
                              ? 'bg-amber-50 border-[#C88A4B] ring-2 ring-[#D4AF37] animate-pulse'
                              : isActive
                                ? 'bg-white border-dashed border-[#9A6836]'
                                : 'bg-[#FAF6F0] border-dashed border-[#D6C9B8]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span
                            className={`px-1.5 sm:px-2 py-0.5 rounded-md tabular-nums ${
                              isActive
                                ? 'bg-[#231710] text-white'
                                : 'bg-[#FAF6F0] text-[#6E5D4F] border border-[#E8E0D5]'
                            }`}
                          >
                            خانة #{idx + 1}
                          </span>
                          {slot ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                clearSlot(idx);
                              }}
                              className="text-[#B83B2B] hover:opacity-75 p-0.5 cursor-pointer"
                              title="تفريغ الخانة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-[#9A6836]">{preset.gramsPerSlot} جم</span>
                          )}
                        </div>

                        {slot ? (
                          <div className="space-y-1 sm:space-y-1.5 mt-1">
                            <div className="flex items-center gap-1.5">
                              <img
                                src={getSafeImageUrl(slot.productImage)}
                                alt={slot.productName}
                                loading="lazy"
                                decoding="async"
                                className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg object-cover border border-[#E8E0D5] shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#231710] line-clamp-1">
                                  {slot.productName}
                                </div>
                                {slot.isSuperVipItem && (
                                  <span className="text-[10px] sm:text-[11px] text-[#9A6836] font-medium flex items-center gap-0.5">
                                    <Award className="w-3 h-3" /> فاخر
                                  </span>
                                )}
                              </div>
                            </div>

                            <select
                              value={slot.roastOption}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateSlotRoast(idx, e.target.value as RoastOption)
                              }
                              className="w-full min-h-[30px] sm:min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-1.5 sm:px-2 py-0.5 sm:py-1 text-[11px] font-medium text-[#231710]"
                            >
                              <option value="محمص مملح">محمص مملح</option>
                              <option value="محمص بدون ملح">محمص بدون ملح</option>
                              <option value="سبايسي متبل">سبايسي متبل</option>
                              <option value="مدخن بالجبنة">مدخن بالجبنة</option>
                              <option value="نيء طبيعي">نيء طبيعي</option>
                            </select>
                          </div>
                        ) : (
                          <div className="text-center my-auto py-1.5 sm:py-3">
                            <span
                              className={`text-xs block ${
                                isWarmPrompted
                                  ? 'font-bold text-[#9A6836]'
                                  : 'font-medium text-[#6E5D4F]'
                              }`}
                            >
                              {isWarmPrompted
                                ? 'اختر صنفاً'
                                : isActive
                                  ? 'اختر من القائمة'
                                  : 'اضغط للتحديد'}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Pricing & Margin Protection Info */}
                {pricingCalc.vipExtraSurcharge > 0 && (
                  <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-2.5 sm:p-3 text-xs text-[#231710] flex items-start gap-2">
                    <Info className="w-4 h-4 text-[#9A6836] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">فرق الأصناف الفاخرة:</span>{' '}
                      <strong className="text-[#9A6836]">+{pricingCalc.vipExtraSurcharge} ج.م</strong>
                    </div>
                  </div>
                )}

                {/* Optional Personal Gift Note Card */}
                <div className="bg-[#FAF6F0] border border-[#E6DDD0] rounded-xl p-2.5 sm:p-3 space-y-1.5 sm:space-y-2">
                  <label className="text-xs font-cairo font-extrabold text-[#231710] flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5 text-[#9A6836]" />
                    <span>كارت إهداء شخصي (اختياري)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={giftNote}
                    onChange={(e) => setGiftNote(e.target.value)}
                    placeholder="مثال: كل سنة وأنت طيب.. سهرة سعيدة!"
                    className="w-full min-h-[36px] sm:min-h-[40px] bg-white border border-[#E6DDD0] focus:border-[#C88A4B] rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 text-xs text-[#231710] outline-none"
                  />
                  {giftNote.trim() && (
                    <div className="bg-[#231710] text-[#FAF6F0] rounded-lg px-3 py-1.5 border border-[#D4AF37]/50 text-center">
                      <p className="font-cairo text-xs font-bold">«{giftNote.trim()}»</p>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleAddBoxToCart}
                  className={`w-full min-h-[42px] sm:min-h-[52px] py-2.5 sm:py-3.5 px-4 rounded-xl font-cairo font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-subtle ${
                    !pricingCalc.isValid
                      ? 'bg-[#D4AF37]/30 hover:bg-[#D4AF37]/45 text-[#231710] border border-[#C88A4B]'
                      : justAdded
                        ? 'bg-[#2F5D46] text-white'
                        : 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
                  }`}
                >
                  {justAdded ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>تمت إضافة البوكس للسلة</span>
                    </>
                  ) : !pricingCalc.isValid ? (
                    <span>
                      أكمل باقي الخانات ({preset.slotsCount - filledSlots.length} متبقية)
                    </span>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" />
                      <span>
                        أضف {preset.title} للسلة ({pricingCalc.finalPrice} ج.م)
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Left Column: Nuts & Snacks Picker */}
              <div className="lg:col-span-7 space-y-2.5 sm:space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border border-[#E8E0D5]">
                  <h3 className="font-cairo text-xs sm:text-sm font-bold text-[#231710]">
                    2. اختر صنفاً للخانة النشطة (#{activeSlotIdx + 1})
                  </h3>
                  <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                    {[
                      { id: 'all', label: 'الكل' },
                      { id: 'seeds', label: 'لب ومقرمشات' },
                      { id: 'luxury', label: 'مكسرات فاخرة' },
                      { id: 'sweets', label: 'شوكولاتة وكاندي' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setCategoryFilter(f.id);
                          updateUrlQueryParams({ cat: f.id === 'all' ? null : f.id });
                        }}
                        className={`min-h-[30px] sm:min-h-[40px] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                          categoryFilter === f.id
                            ? 'bg-[#231710] text-white'
                            : 'bg-[#FAF6F0] text-[#6E5D4F] hover:text-[#231710]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                  {filteredProducts.map((product) => {
                    const pricePerKg =
                      product.pricePerKg ||
                      product.weights.find((w) => (w.weightGrams || w.grams) === 1000)?.price ||
                      350;
                    const isVip = Boolean(
                      product.isSuperVipItem ||
                        pricePerKg >= 750 ||
                        product.name.includes('فستق') ||
                        product.name.includes('كاجو') ||
                        product.name.includes('بندق')
                    );
                    const selectedInCount = filledSlots.filter(
                      (s) => s.productId === product.id
                    ).length;

                    return (
                      <div
                        key={product.id}
                        onClick={() => assignProductToSlot(product)}
                        className={`bg-white rounded-xl sm:rounded-2xl p-2 sm:p-3 border transition cursor-pointer flex flex-col justify-between gap-1.5 sm:gap-2 ${
                          selectedInCount > 0
                            ? 'border-[#231710]'
                            : 'border-[#E8E0D5] hover:border-[#9A6836]'
                        }`}
                      >
                        <div className="relative aspect-[4/3] rounded-lg sm:rounded-xl overflow-hidden bg-[#FAF6F0]">
                          <img
                            src={getSafeImageUrl(product.image)}
                            alt={product.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                          {isVip && (
                            <span className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 bg-white/95 text-[#9A6836] border border-[#E8E0D5] text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-md">
                              فاخر
                            </span>
                          )}
                          {selectedInCount > 0 && (
                            <span className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 bg-[#3B6E4C] text-white text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-md">
                              ({selectedInCount})
                            </span>
                          )}
                        </div>

                        <h4 className="font-cairo text-xs sm:text-sm font-bold text-[#231710] line-clamp-1">
                          {product.name}
                        </h4>

                        <button
                          type="button"
                          className="w-full min-h-[30px] sm:min-h-[40px] py-1 sm:py-2 rounded-lg bg-[#FAF6F0] hover:bg-[#231710] text-[#231710] hover:text-white border border-[#E8E0D5] hover:border-[#231710] text-xs font-bold transition cursor-pointer"
                        >
                          + خانة #{activeSlotIdx + 1}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function BuildBoxPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center bg-[#FAF6F0]">
          <p className="font-cairo text-sm font-bold text-[#231710]">
            جاري تجهيز استوديو بوكس السهرة...
          </p>
        </div>
      }
    >
      <BuildBoxStudioContent />
    </Suspense>
  );
}
