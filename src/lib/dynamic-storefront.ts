import type {
  AboutStoreZoneItem,
  DynamicBoxPresetConfig,
  DynamicCoffeeBlenderConfig,
  DynamicCoffeeOriginConfig,
  DynamicCoffeeSpicingExtra,
  HeroReelClipConfig,
  PartitionedBoxSize,
  StoreFaqItem,
  StoreSettings,
} from '@/types/store';
import {
  COFFEE_ORIGINS,
  COFFEE_SPICING_OPTIONS,
  PARTITIONED_BOX_PRESETS,
  type PartitionedBoxPresetConfig,
} from '@/lib/pricing';
import { getCurrencySymbol } from '@/lib/defaults';
import { getFreeShippingThresholdForMethod } from '@/lib/egypt-shipping';

export const DEFAULT_HERO_REEL_CLIPS_DATA: HeroReelClipConfig[] = [
  {
    id: 'nuts',
    label: 'مكسرات محمّصة',
    videoSrc: '/videos/hero/01-nuts.mp4',
    posterSrc: '/images/products/royal-mix.webp',
    durationSec: 4,
  },
  {
    id: 'coffee',
    label: 'بن طازج',
    videoSrc: '/videos/hero/02-coffee.mp4',
    posterSrc: '/images/products/espresso-beans.webp',
    durationSec: 4,
  },
  {
    id: 'honey',
    label: 'عسل طبيعي',
    videoSrc: '/videos/hero/03-honey.mp4',
    posterSrc: '/images/products/sidr-honey.webp',
    durationSec: 4,
  },
  {
    id: 'boxes',
    label: 'بوكسات السهرة',
    videoSrc: '/videos/hero/04-boxes.mp4',
    posterSrc: '/images/products/gift-box.webp',
    durationSec: 4,
  },
];

export const DEFAULT_BRANCH_MEDIA = {
  branchBadgeLabel: 'فرع محمصة حفصة — بني مزار، المنيا',
  exteriorImage: '/images/branch/store-exterior.webp',
  interiorImage: '/images/branch/store-interior.webp',
};

export const DEFAULT_ABOUT_ZONES: AboutStoreZoneItem[] = [
  {
    id: 'zone-1',
    icon: 'Award',
    title: 'بنك المكسرات والتسالي (36 عين)',
    desc: 'أجود تشكيلة من المكسرات واللب والتسالي المحمّصة يومياً بالهواء الساخن عشان توصلك مقرمشة وطازة.',
  },
  {
    id: 'zone-2',
    icon: 'Coffee',
    title: 'ركن القهوة والبار والصوامع الـ 4',
    desc: 'طحن فوري أمام عينك مع مشروبات القهوة التركي والإسبريسو واللاتيه والآيس كوفي طازجة يومياً.',
  },
  {
    id: 'zone-3',
    icon: 'Leaf',
    title: 'خلية النحل والعسل والتمور',
    desc: 'عسل نحل طبيعي بالمكسرات وتمور مجدولة محشوة وتوابل استاند العطار النقية.',
  },
  {
    id: 'zone-4',
    icon: 'Gift',
    title: 'بوكسات السهرة وهدايا المناسبات',
    desc: 'بوكسات مقسمة 4 و6 خانات وكوبايات التسلية السريعة وتغليف هدايا فاخر بنفس اليوم.',
  },
];

export const DEFAULT_COFFEE_SPICING_EXTRA: DynamicCoffeeSpicingExtra = {
  plain: 0,
  light_cardamom: 40,
  special_spiced: 60,
  royal_saffron: 100,
};

export function getDefaultDynamicBoxPresets(): DynamicBoxPresetConfig[] {
  return (['roqan_4', 'family_6', 'vip_6'] as const).map((id) => {
    const p = PARTITIONED_BOX_PRESETS[id];
    return {
      id,
      title: p.title,
      subtitle: p.subtitle,
      badge: p.badge,
      slotsCount: p.slotsCount,
      gramsPerSlot: p.gramsPerSlot,
      basePrice: p.basePrice,
      packagingCost: p.packagingCost,
      minMarginPercent: Math.max(18, p.minMarginPercent),
    };
  });
}

export function getResolvedPartitionedBoxPresets(
  settings?: StoreSettings | null
): Record<PartitionedBoxSize, PartitionedBoxPresetConfig> {
  const customList = settings?.pageContent?.partitionedBoxPresets;
  const customMap = new Map((customList || []).map((item) => [item.id, item]));

  const buildPreset = (id: PartitionedBoxSize): PartitionedBoxPresetConfig => {
    const base = PARTITIONED_BOX_PRESETS[id];
    const override = customMap.get(id);
    if (!override) return base;
    const slotsCount = override.slotsCount === 6 ? 6 : override.slotsCount === 4 ? 4 : base.slotsCount;
    const gramsPerSlot = Math.max(25, Math.round(Number(override.gramsPerSlot) || base.gramsPerSlot));
    const totalWeightGrams = slotsCount * gramsPerSlot;
    return {
      ...base,
      title: override.title?.trim() || base.title,
      name: override.title?.trim() || base.name,
      subtitle: override.subtitle?.trim() || base.subtitle,
      badge: override.badge?.trim() || base.badge,
      slotsCount,
      slotWeightGrams: gramsPerSlot,
      gramsPerSlot,
      totalWeightGrams,
      approximateTotalGrams: totalWeightGrams,
      basePrice: Math.max(0, Number(override.basePrice) || base.basePrice),
      packagingCost: Math.max(0, Number(override.packagingCost) ?? base.packagingCost),
      minMarginPercent: Math.max(18, Number(override.minMarginPercent) || base.minMarginPercent),
    };
  };

  return {
    roqan_4: buildPreset('roqan_4'),
    family_6: buildPreset('family_6'),
    vip_6: buildPreset('vip_6'),
  };
}

export function getDefaultCoffeeBlenderConfig(): DynamicCoffeeBlenderConfig {
  return {
    origins: COFFEE_ORIGINS.map((o) => ({
      id: o.id as DynamicCoffeeOriginConfig['id'],
      name: o.name,
      notes: o.notes,
      badge: o.badge,
      pricePerKg: o.pricePerKg,
      costPerKg: o.costPerKg,
    })),
    spicingExtra: { ...DEFAULT_COFFEE_SPICING_EXTRA },
  };
}

export function getResolvedCoffeeOrigins(
  settings?: StoreSettings | null
): DynamicCoffeeOriginConfig[] {
  const customOrigins = settings?.pageContent?.coffeeBlenderConfig?.origins;
  const customMap = new Map((customOrigins || []).map((o) => [o.id, o]));
  return COFFEE_ORIGINS.map((base) => {
    const id = base.id as DynamicCoffeeOriginConfig['id'];
    const override = customMap.get(id);
    if (!override) {
      return {
        id,
        name: base.name,
        notes: base.notes,
        badge: base.badge,
        pricePerKg: base.pricePerKg,
        costPerKg: base.costPerKg,
      };
    }
    return {
      id,
      name: override.name?.trim() || base.name,
      notes: override.notes?.trim() || base.notes,
      badge: override.badge?.trim() || base.badge,
      pricePerKg: Math.max(0, Number(override.pricePerKg) || base.pricePerKg),
      costPerKg: Math.max(0, Number(override.costPerKg) || base.costPerKg),
    };
  });
}

export function getResolvedCoffeeSpicingExtra(
  settings?: StoreSettings | null
): DynamicCoffeeSpicingExtra {
  const raw = settings?.pageContent?.coffeeBlenderConfig?.spicingExtra;
  return {
    plain: Math.max(0, Number(raw?.plain ?? DEFAULT_COFFEE_SPICING_EXTRA.plain)),
    light_cardamom: Math.max(
      0,
      Number(raw?.light_cardamom ?? DEFAULT_COFFEE_SPICING_EXTRA.light_cardamom)
    ),
    special_spiced: Math.max(
      0,
      Number(raw?.special_spiced ?? DEFAULT_COFFEE_SPICING_EXTRA.special_spiced)
    ),
    royal_saffron: Math.max(
      0,
      Number(raw?.royal_saffron ?? DEFAULT_COFFEE_SPICING_EXTRA.royal_saffron)
    ),
  };
}

export function getResolvedCoffeeSpicingOptions(settings?: StoreSettings | null) {
  const extraMap = getResolvedCoffeeSpicingExtra(settings);
  return COFFEE_SPICING_OPTIONS.map((opt) => ({
    ...opt,
    extraPerKg:
      opt.id in extraMap
        ? extraMap[opt.id as keyof DynamicCoffeeSpicingExtra]
        : opt.extraPerKg,
  }));
}

export function getResolvedHeroReelClips(
  settings?: StoreSettings | null
): HeroReelClipConfig[] {
  const custom = settings?.pageContent?.heroReelClips;
  if (!Array.isArray(custom) || custom.length === 0) {
    return DEFAULT_HERO_REEL_CLIPS_DATA;
  }
  return custom.map((clip, idx) => {
    const fallback = DEFAULT_HERO_REEL_CLIPS_DATA[idx % DEFAULT_HERO_REEL_CLIPS_DATA.length];
    return {
      id: clip.id || fallback.id,
      label: clip.label?.trim() || fallback.label,
      videoSrc: clip.videoSrc?.trim() || fallback.videoSrc,
      posterSrc: clip.posterSrc?.trim() || fallback.posterSrc,
      durationSec: Math.max(2, Number(clip.durationSec) || fallback.durationSec),
    };
  });
}

export function getDefaultFaqItems(settings?: StoreSettings | null): StoreFaqItem[] {
  const currency = getCurrencySymbol(settings);
  const localFree = getFreeShippingThresholdForMethod('bandar_fast', settings);
  const govFree = getFreeShippingThresholdForMethod('governorate_shipping', settings);
  return [
    {
      id: 'faq-1',
      question: 'المكسرات والبن هيوصلوني طازة ومقرمشين؟',
      answer:
        'أكيد، في محمصة حفصة بنحمص ونعبّي طلبك طازج يومياً في أكياس محكمة الغلق حرارياً تحفظ القرمشة والريحة طول رحلة الشحن لحد باب بيتك.',
    },
    {
      id: 'faq-2',
      question: 'إزاي الشحن لكل محافظات مصر وبني مزار شغال؟',
      answer:
        'عندنا مخزنين (مخزن ٦ أكتوبر للقاهرة الكبرى والوجه البحري، ومخزن بني مزار للمنيا والصعيد)؛ القاهرة والجيزة والمنيا خلال ٢٤ ساعة وباقي المحافظات من يوم ليومين عمل، وكمان في بني مزار توصيل فوري خلال ٣٠–٤٥ دقيقة ودورية يومية للقرى.',
    },
    {
      id: 'faq-3',
      question: 'أقدر أعاين الطلب قبل ما أدفع للمندوب؟',
      answer:
        'طبعاً! الدفع عند الاستلام متاح لكل محافظات مصر، ومش هتدفع مليم غير لما تستلم وتعاين طلبك بنفسك، كما يتاح الدفع عبر فودافون كاش وإنستا باي.',
    },
    {
      id: 'faq-4',
      question:
        settings?.featureFlags?.enableVipWallet && settings?.pageContent?.enableVipWallet !== false
          ? 'إمتى باخد شحن مجاني أو كاش باك VIP؟'
          : 'إمتى باخد شحن مجاني؟',
      answer:
        settings?.featureFlags?.enableVipWallet && settings?.pageContent?.enableVipWallet !== false
          ? `بتحصل على شحن مجاني تلقائياً داخل بني مزار للطلبات فوق ${localFree} ${currency} ولكل المحافظات للطلبات فوق ${govFree} ${currency}، وكمان ٥٪ كاش باك في محفظة VIP برقم موبايلك.`
          : `بتحصل على شحن مجاني تلقائياً داخل بني مزار للطلبات فوق ${localFree} ${currency} ولكل المحافظات للطلبات فوق ${govFree} ${currency}.`,
    },
  ];
}

export function getResolvedFaqItems(settings?: StoreSettings | null): StoreFaqItem[] {
  const custom = settings?.pageContent?.faqItems;
  if (Array.isArray(custom) && custom.length > 0) {
    const cleaned = custom.filter((f) => f.question?.trim() && f.answer?.trim());
    if (cleaned.length > 0) return cleaned;
  }
  return getDefaultFaqItems(settings);
}

export function getResolvedBranchMedia(settings?: StoreSettings | null) {
  const pc = settings?.pageContent;
  return {
    branchBadgeLabel: pc?.branchBadgeLabel?.trim() || DEFAULT_BRANCH_MEDIA.branchBadgeLabel,
    exteriorImage: pc?.branchExteriorImage?.trim() || DEFAULT_BRANCH_MEDIA.exteriorImage,
    interiorImage: pc?.branchInteriorImage?.trim() || DEFAULT_BRANCH_MEDIA.interiorImage,
  };
}

export function getResolvedAboutZones(
  settings?: StoreSettings | null
): AboutStoreZoneItem[] {
  const custom = settings?.pageContent?.aboutZones;
  if (!Array.isArray(custom) || custom.length === 0) {
    return DEFAULT_ABOUT_ZONES;
  }
  return custom.map((z, idx) => {
    const fb = DEFAULT_ABOUT_ZONES[idx % DEFAULT_ABOUT_ZONES.length];
    return {
      id: z.id || fb.id,
      icon: z.icon || fb.icon,
      title: z.title?.trim() || fb.title,
      desc: z.desc?.trim() || fb.desc,
    };
  });
}
