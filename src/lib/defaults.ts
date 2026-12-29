import {
  BorderRadiusStyle,
  CardStyle,
  HeroLayoutStyle,
  NavbarStyle,
  ReceiptConfig,
  ReceiptDividerStyle,
  ReceiptFontSizeMode,
  ReceiptHeaderStyle,
  StoreFeatureFlags,
  StorePageContent,
  StoreSettings,
  StoreThemeConfig,
  StoreThemeId,
} from '@/types/store';

export interface StoreThemePresetMeta {
  id: StoreThemeId;
  name: string;
  subtitle: string;
  description: string;
  badge: string;
  isDark?: boolean;
  swatches: {
    primary: string;
    secondary: string;
    accent: string;
    bg: string;
    card: string;
  };
  defaults: {
    heroLayout: HeroLayoutStyle;
    navbarStyle: NavbarStyle;
    cardStyle: CardStyle;
    borderRadius: BorderRadiusStyle;
  };
}

export const DEFAULT_BRAND_NAME = 'محمصة حفصة للبن والمكسرات';
export const DEFAULT_CITY_NAME = 'بني مزار';
export const DEFAULT_CURRENCY_SYMBOL = 'ج.م';
export const DEFAULT_ORDER_PREFIX = 'HFS';

export const DEFAULT_BANDAR_ZONES = [
  'محيط مسجد الزراعيين والشارع الرئيسي',
  'شرق المحطة وطريق البحر',
  'شارع بورسعيد وشارع الإعدادية بنات',
  'شارع صيدلية مكة وموقف صندفا',
  'شارع الجمهورية ووسط البندر',
  'غرب المحطة وحي السلام والتقسيم الجديد',
];

export const DEFAULT_VILLAGE_ZONES = [
  'القيس',
  'صندفا',
  'بني علي',
  'شلقام',
  'أبشاق',
  'طمبو',
  'الجندية',
  'الحسينية وقرى شرق وغرب المركز',
];

export const DEFAULT_DELIVERY_BATCHES: string[] = [
  'دورة الظهيرة (2:00 ظهراً) — للحجز قبل 1:30 ظهراً',
  'دورة المساء (8:00 مساءً) — للحجز قبل 7:30 مساءً',
];

// Backward-compatible exports pointing to neutral blueprint defaults
export const BANI_MAZAR_BANDAR_ZONES = DEFAULT_BANDAR_ZONES;
export const BANI_MAZAR_VILLAGES = DEFAULT_VILLAGE_ZONES;
export const VILLAGE_DELIVERY_BATCHES = DEFAULT_DELIVERY_BATCHES;

export const DEFAULT_FEATURE_FLAGS: Required<StoreFeatureFlags> = {
  enableCoffeeBlender: true,
  blenderModuleLabel: 'معمل التوليفات',
  enableCustomBoxes: true,
  boxesModuleLabel: 'صمّم بوكسك',
  enableWeightScale: true,
  enableVillageBatches: true,
  enableVipWallet: false,
  enableHallsAndTables: false,
  enableBlindShiftClose: true,
  showCustomerDisplayBtn: true,
  showWhatsappPosChannel: true,
  showGlassBarPosChannel: true,
};

export const DEFAULT_PARTNERS = [
  { id: 'partner-1', name: 'الشريك الأول (إدارة المحمصة)', sharePercent: 25 },
  { id: 'partner-2', name: 'الشريك الثاني (التوريدات والمخزون)', sharePercent: 25 },
  { id: 'partner-3', name: 'الشريك الثالث (المحاسبة والمالية)', sharePercent: 25 },
  { id: 'partner-4', name: 'الشريك الرابع (العروض والتسويق)', sharePercent: 25 },
];

export function getResolvedPartners(
  settings?: StoreSettings | null
): Array<{ id: string; name: string; sharePercent: number }> {
  if (Array.isArray(settings?.partnersList) && settings!.partnersList.length > 0) {
    return settings!.partnersList;
  }
  return DEFAULT_PARTNERS;
}

export function getResolvedManagerPin(settings?: StoreSettings | null): string {
  const clean = (settings?.managerPin || '').trim();
  return clean.length >= 4 ? clean : '1234';
}

export function getResolvedFeatureFlags(
  settings?: StoreSettings | null
): Required<StoreFeatureFlags> {
  const raw = settings?.featureFlags;
  return {
    enableCoffeeBlender: raw?.enableCoffeeBlender ?? DEFAULT_FEATURE_FLAGS.enableCoffeeBlender,
    blenderModuleLabel:
      raw?.blenderModuleLabel?.trim() || DEFAULT_FEATURE_FLAGS.blenderModuleLabel,
    enableCustomBoxes: raw?.enableCustomBoxes ?? DEFAULT_FEATURE_FLAGS.enableCustomBoxes,
    boxesModuleLabel:
      raw?.boxesModuleLabel?.trim() || DEFAULT_FEATURE_FLAGS.boxesModuleLabel,
    enableWeightScale: raw?.enableWeightScale ?? DEFAULT_FEATURE_FLAGS.enableWeightScale,
    enableVillageBatches:
      raw?.enableVillageBatches ?? DEFAULT_FEATURE_FLAGS.enableVillageBatches,
    enableVipWallet:
      raw?.enableVipWallet ??
      settings?.pageContent?.enableVipWallet ??
      DEFAULT_FEATURE_FLAGS.enableVipWallet,
    enableHallsAndTables:
      raw?.enableHallsAndTables ?? DEFAULT_FEATURE_FLAGS.enableHallsAndTables,
    enableBlindShiftClose:
      raw?.enableBlindShiftClose ?? DEFAULT_FEATURE_FLAGS.enableBlindShiftClose,
    showCustomerDisplayBtn:
      raw?.showCustomerDisplayBtn ?? DEFAULT_FEATURE_FLAGS.showCustomerDisplayBtn,
    showWhatsappPosChannel:
      raw?.showWhatsappPosChannel ?? DEFAULT_FEATURE_FLAGS.showWhatsappPosChannel,
    showGlassBarPosChannel:
      raw?.showGlassBarPosChannel ?? DEFAULT_FEATURE_FLAGS.showGlassBarPosChannel,
  };
}

export function getCurrencySymbol(settings?: StoreSettings | null): string {
  return settings?.currencySymbol?.trim() || DEFAULT_CURRENCY_SYMBOL;
}

export function getOrderPrefix(settings?: StoreSettings | null): string {
  const clean = (settings?.orderPrefix || DEFAULT_ORDER_PREFIX)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return clean || DEFAULT_ORDER_PREFIX;
}

export function getCityName(settings?: StoreSettings | null): string {
  return settings?.cityName?.trim() || DEFAULT_CITY_NAME;
}

function normalizeZoneOrBatchItem(item: unknown): string {
  if (typeof item === 'string') return item.trim();
  if (item && typeof item === 'object') {
    const rec = item as Record<string, unknown>;
    const lbl = typeof rec.label === 'string' ? rec.label.trim() : '';
    const note = typeof rec.cutoffNote === 'string' ? rec.cutoffNote.trim() : '';
    if (lbl && note && note !== lbl) return `${lbl} — ${note}`;
    if (lbl) return lbl;
    if (typeof rec.name === 'string') return rec.name.trim();
  }
  return '';
}

export function getResolvedBandarZones(settings?: StoreSettings | null): string[] {
  if (Array.isArray(settings?.bandarZones) && settings!.bandarZones.length > 0) {
    const cleaned = settings!.bandarZones.map(normalizeZoneOrBatchItem).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }
  return DEFAULT_BANDAR_ZONES;
}

export function getResolvedVillageZones(settings?: StoreSettings | null): string[] {
  if (Array.isArray(settings?.villageZones) && settings!.villageZones.length > 0) {
    const cleaned = settings!.villageZones.map(normalizeZoneOrBatchItem).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }
  return DEFAULT_VILLAGE_ZONES;
}

export function getResolvedDeliveryBatches(settings?: StoreSettings | null): string[] {
  if (Array.isArray(settings?.deliveryBatches) && settings!.deliveryBatches.length > 0) {
    const cleaned = settings!.deliveryBatches.map(normalizeZoneOrBatchItem).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }
  return DEFAULT_DELIVERY_BATCHES;
}

export const STORE_THEMES: StoreThemePresetMeta[] = [
  {
    id: 'default_blue',
    name: 'التصميم الافتراضي العام (أزرق هادئ وشامل)',
    subtitle: 'أبيض ثلجي مريح (#F4F8FD) • كحلي واضح (#0F172A) • أزرق متوازن (#2563EB)',
    description:
      'تصميم عام وشامل ومريح للعين يناسب جميع الأنشطة التجارية بنفس قواعد التخطيط الافتراضي.',
    badge: 'الافتراضي العام',
    isDark: false,
    swatches: {
      primary: '#0F172A',
      secondary: '#2563EB',
      accent: '#1D4ED8',
      bg: '#F4F8FD',
      card: '#FFFFFF',
    },
    defaults: {
      heroLayout: 'split',
      navbarStyle: 'classic',
      cardStyle: 'classic',
      borderRadius: 'rounded',
    },
  },
  {
    id: 'hafsa_gold',
    name: 'تصميم محمصة حفصة المخصص (بيج وذهبي هادئ)',
    subtitle: 'بيج دافئ هادئ (#FAF6F0) • بني إسبريسو (#231710) • ذهبي هادئ (#C88A4B / #D4AF37)',
    description:
      'تصميم مخصص لمحمصة حفصة بألوان بيج وذهبي هادئة وفخمة بنفس قواعد التصميم الافتراضي المريح للعين.',
    badge: 'مخصص لحفصة',
    isDark: false,
    swatches: {
      primary: '#231710',
      secondary: '#C88A4B',
      accent: '#D4AF37',
      bg: '#FAF6F0',
      card: '#FFFDF9',
    },
    defaults: {
      heroLayout: 'split',
      navbarStyle: 'classic',
      cardStyle: 'classic',
      borderRadius: 'rounded',
    },
  },
  {
    id: 'dark_contrast',
    name: 'التصميم الغامق عالي التباين (ليلي مريح)',
    subtitle: 'داكن عميق (#0A0D14) • نص أبيض ناصع (#FFFFFF) • ذهبي مشرق (#FACC15)',
    description:
      'وضع ليلي بتباين عالٍ جداً لوضوح قراءة ممتاز وراحة للعين بنفس قواعد التصميم الافتراضي.',
    badge: 'غامق عالي التباين',
    isDark: true,
    swatches: {
      primary: '#0A0D14',
      secondary: '#E2E8F0',
      accent: '#FACC15',
      bg: '#0A0D14',
      card: '#141925',
    },
    defaults: {
      heroLayout: 'split',
      navbarStyle: 'dark_royal',
      cardStyle: 'classic',
      borderRadius: 'rounded',
    },
  },
];

export const DEFAULT_THEME_CONFIG: StoreThemeConfig = {
  themeId: 'hafsa_gold',
  heroLayout: 'split',
  navbarStyle: 'classic',
  cardStyle: 'classic',
  borderRadius: 'rounded',
  showThemeSwitcher: true,
};

export function getResolvedThemeConfig(settings?: StoreSettings | null): StoreThemeConfig {
  const raw = settings?.themeConfig;
  if (!raw) {
    return { ...DEFAULT_THEME_CONFIG };
  }
  const legacyMap: Partial<Record<StoreThemeId, StoreThemeId>> = {
    royal_roastery: 'hafsa_gold',
    levant_heritage: 'hafsa_gold',
    modern_minimal: 'default_blue',
    midnight_obsidian: 'dark_contrast',
    emerald_palace: 'dark_contrast',
    saffron_velvet: 'dark_contrast',
  };
  const mappedId = legacyMap[raw.themeId] || raw.themeId;
  const validIds = new Set<StoreThemeId>(STORE_THEMES.map((t) => t.id));
  const themeId: StoreThemeId = validIds.has(mappedId)
    ? mappedId
    : DEFAULT_THEME_CONFIG.themeId;

  return {
    themeId,
    heroLayout: raw.heroLayout || DEFAULT_THEME_CONFIG.heroLayout,
    navbarStyle: raw.navbarStyle || DEFAULT_THEME_CONFIG.navbarStyle,
    cardStyle: raw.cardStyle || DEFAULT_THEME_CONFIG.cardStyle,
    borderRadius: raw.borderRadius || DEFAULT_THEME_CONFIG.borderRadius,
    showThemeSwitcher:
      typeof raw.showThemeSwitcher === 'boolean'
        ? raw.showThemeSwitcher
        : DEFAULT_THEME_CONFIG.showThemeSwitcher,
  };
}

export const DEFAULT_PAGE_CONTENT: StorePageContent = {
  // Header & Announcement Bar
  showAnnouncementBar: true,
  headerSubtitle: 'بني مزار — أمام مسجد الزراعيين • تحميص يومي طازج',
  logoEmoji: '',

  // Landing Page: Hero Section
  heroBadge: 'محمصة حفصة — بني مزار • تحميص يومي طازة',
  heroTitlePrefix: 'مكسرات وبن محمّص طازة يومياً',
  heroTitleHighlight: 'في بني مزار',
  heroTitleSuffix: '',
  heroDescription:
    'فستق ولوز وتسالي وبن مطحون وعسل طبيعي — توصيل ٣٠ دقيقة للبندر ودورتين للقرى والدفع عند الاستلام.',
  heroImage: '/images/products/royal-mix.webp',
  heroPrimaryCtaText: 'اطلب الآن',
  heroSecondaryCtaText: 'اختر توليفتك',
  heroBoxesCtaText: 'تصفح المتجر',
  heroFeaturedProductId: 'prod-hf-h1',
  heroFeaturedBadge: 'الأكثر طلباً في بني مزار',
  heroFeaturedTitle: 'عسل سدر جبلي ملكي مختوم — محمصة حفصة',
  heroFeaturedSubtitle: 'برطمان 500 جم صافي بشريط الضمان — 530 ج.م',
  heroStats: [
    { value: '30 دقيقة', label: 'توصيل فوري لبندر بني مزار' },
    { value: '27 محافظة', label: 'شحن سريع لكل مصر' },
    { value: '100%', label: 'تحميص وتعبئة يومية طازجة' },
  ],

  // Landing Page: Custom Box Banner
  showCustomBoxBanner: true,
  customBoxBannerBadge: 'استوديو حفصة للبوكسات',
  customBoxBannerTitle: 'صمّم بوكس السهرة واللمة على ذوقك',
  customBoxBannerDesc:
    'اختر حجم البوكس (4 أو 6 خانات) واملأ كل خانة بأصنافك المفضلة من المكسرات والتسالي والكاندي بسعر محسوب لحظياً.',
  customBoxBannerPills: [
    'بوكس روقان 4 خانات (125 ج.م)',
    'بوكس العيلة 6 خانات (250 ج.م)',
    'بوكس هدايا VIP (450 ج.م)',
  ],
  customBoxBannerCta: 'ابدأ تصميم بوكسك الآن',

  // Landing Page: Mixed Boxes Section
  showMixedBoxesSection: true,
  mixedBoxesBadge: 'الأكثر مبيعاً',
  mixedBoxesTitle: 'بوكسات السهرة واللمة المقسمة',
  mixedBoxesDesc: '',
  mixedBoxesGiftNote: 'تغليف محكم يحفظ القرمشة — شحن مجاني فوق 500 ج.م لبني مزار وفوق 1000 ج.م للمحافظات',

  // Landing Page: Coupons Banner
  showCouponsSection: false,
  couponsBannerBadge: 'عروض حفصة الخاطفة',
  couponsBannerTitle: 'عروض وباقات التوفير الأسبوعية',

  // Landing Page: Why Choose Us (4 Trust Features)
  showTrustSection: true,
  trustSectionSubheading: 'لماذا محمصة حفصة ببني مزار؟',
  trustSectionTitle: 'حفصة.. طزاجة تُرى ورائحة لا تُنسى',
  trustFeatures: [
    {
      id: 'tf-1',
      icon: 'Flame',
      title: 'تحميص وتعبئة يومية 100%',
      description: 'مكسرات وبن يُحمّص ويُطحن طازجاً أمام عينك كل يوم بتغليف حراري يحفظ القرمشة.',
    },
    {
      id: 'tf-2',
      icon: 'Zap',
      title: 'توصيل 30 دقيقة للبندر ودورتين للقرى',
      description: 'توصيل فوري لبندر بني مزار ودورية حفصة اليومية للقرى الكبرى (2 ظهراً و8 مساءً).',
    },
    {
      id: 'tf-3',
      icon: 'ShieldCheck',
      title: 'معاينة قبل الدفع',
      description: 'تقدر تعاين طلبك وتتأكد من الجودة قبل الدفع للمندوب.',
    },
    {
      id: 'tf-4',
      icon: 'Scale',
      title: 'دقة ميزان باركود إلكتروني',
      description: 'وزن دقيق بالجرام (ثمن، ربع، نصف، كيلو) أو بالقطعة والكوب بنفس سعر المحل.',
    },
  ],

  // Custom Box Builder Page (/build-box & /custom-box)
  customBoxPageBadge: 'استوديو بوكسات حفصة',
  customBoxPageTitle: 'صمّم بوكس السهرة المقسم بنفسك',
  customBoxPageDesc: '',

  // Track Order Page (/track & /track-order)
  trackOrderPageBadge: 'متابعة طلبات محمصة حفصة',
  trackOrderPageTitle: 'تتبع حالة طلبك لحظياً',
  trackOrderPageDesc: '',

  // Checkout & Payment Methods (/checkout)
  checkoutPageTitle: 'إتمام الطلب السريع — محمصة حفصة',
  checkoutPageDesc: '',
  enableCod: true,
  enableInstapay: true,
  enableVodafoneCash: true,
  enableVipWallet: false,

  // Footer & Floating WhatsApp
  footerDescription:
    'محمصة حفصة للبن والمكسرات بمركز بني مزار (أمام مسجد الزراعيين مباشرة) — طزاجة يومية، ركن قهوة وإسبريسو، وتوصيل سريع للبندر والقرى.',
  footerFeatures: [
    {
      id: 'ff-1',
      icon: 'Sparkles',
      title: 'تحميص وطحن فوري أمامك',
      description: 'أجود بن ومكسرات بتتجهز وتتقفل طازة وقت طلبك.',
    },
    {
      id: 'ff-2',
      icon: 'ShieldCheck',
      title: 'معاينة قبل الدفع',
      description: 'دفع عند الاستلام أو تحويل إلكتروني بضمان الجودة والطزاجة.',
    },
    {
      id: 'ff-3',
      icon: 'Truck',
      title: 'توصيل بني مزار والقرى',
      description: '30 دقيقة داخل البندر ودورتين يومياً للقرى الكبرى.',
    },
  ],
  showFloatingWhatsapp: true,
  floatingWhatsappText: 'اطلب عبر واتساب حفصة',
  floatingWhatsappMessage: 'مرحباً محمصة حفصة (بني مزار)، أرغب في الاستفسار أو الطلب السريع.',
};

export const DEFAULT_PRODUCT_IMAGE = '/images/products/royal-mix.webp';

export const WEBP_ENHANCED_LOCAL_IMAGES: Record<string, string> = {
  '/images/branch/store-exterior.jpg': '/images/branch/store-exterior.webp',
  '/images/branch/store-interior.jpg': '/images/branch/store-interior.webp',
  '/images/products/almond.jpg': '/images/products/almond.webp',
  '/images/products/apricots-prunes.jpg': '/images/products/apricots-prunes.webp',
  '/images/products/arabic-coffee.jpg': '/images/products/arabic-coffee.webp',
  '/images/products/cashew.jpg': '/images/products/cashew.webp',
  '/images/products/choco-candy.jpg': '/images/products/choco-candy.webp',
  '/images/products/energy-mix.jpg': '/images/products/energy-mix.webp',
  '/images/products/espresso-beans.jpg': '/images/products/espresso-beans.webp',
  '/images/products/gift-box.jpg': '/images/products/gift-box.webp',
  '/images/products/hazelnut.jpg': '/images/products/hazelnut.webp',
  '/images/products/peeled-hazelnut.jpg': '/images/products/peeled-hazelnut.webp',
  '/images/products/pistachio.jpg': '/images/products/pistachio.webp',
  '/images/products/quick-cup.jpg': '/images/products/quick-cup.webp',
  '/images/products/quick-cups.jpg': '/images/products/quick-cups.webp',
  '/images/products/royal-mix.jpg': '/images/products/royal-mix.webp',
  '/images/products/savory-snacks.jpg': '/images/products/savory-snacks.webp',
  '/images/products/sidr-honey.jpg': '/images/products/sidr-honey.webp',
  '/images/products/stuffed-dates.jpg': '/images/products/stuffed-dates.webp',
  '/images/products/walnut.jpg': '/images/products/walnut.webp',
  '/images/products/supplied/honey_01_sidr_500g.png': '/images/products/supplied/honey_01_sidr_500g.webp',
  '/images/products/supplied/honey_02_citrus_golden_500g.png': '/images/products/supplied/honey_02_citrus_golden_500g.webp',
  '/images/products/supplied/honey_03_black_seed_1kg.png': '/images/products/supplied/honey_03_black_seed_1kg.webp',
  '/images/products/supplied/honey_04_clover_amber_1kg.png': '/images/products/supplied/honey_04_clover_amber_1kg.webp',
  '/images/products/supplied/honey_05_clover_amber_500g.png': '/images/products/supplied/honey_05_clover_amber_500g.webp',
  '/images/products/supplied/honey_06_black_seed_500g.png': '/images/products/supplied/honey_06_black_seed_500g.webp',
  '/images/products/supplied/honey_07_collection_4jars.png': '/images/products/supplied/honey_07_collection_4jars.webp',
  '/images/brand/hafsa-logo-main.png': '/images/brand/hafsa-logo-main.webp',
  '/images/brand/hafsa-sticker-gold.png': '/images/brand/hafsa-sticker-gold.webp',
};

export function getSafeImageUrl(url?: string | null, fallback: string = DEFAULT_PRODUCT_IMAGE): string {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  const isValidUrl =
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/');
  const resolved = isValidUrl ? trimmed : fallback;
  return WEBP_ENHANCED_LOCAL_IMAGES[resolved] || resolved;
}

const LEGACY_CATEGORY_IMAGE_UPGRADES: Record<string, { from: string[]; to: string }> = {
  'cat-coffee-espresso': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/espresso-beans.webp',
  },
  'cat-quick-cups': {
    from: ['/images/products/energy-mix.webp', '/images/products/energy-mix.jpg'],
    to: '/images/products/quick-cups.webp',
  },
  'cat-choco-candy': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/choco-candy.webp',
  },
  'cat-honey-spices': {
    from: ['/images/products/stuffed-dates.webp', '/images/products/stuffed-dates.jpg'],
    to: '/images/products/sidr-honey.webp',
  },
  'cat-mixed-boxes': {
    from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'],
    to: '/images/products/gift-box.webp',
  },
};

const LEGACY_PRODUCT_IMAGE_UPGRADES: Record<string, { from: string[]; to: string }> = {
  'prod-unit-arabic-coffee-tin': {
    from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'],
    to: '/images/products/arabic-coffee.webp',
  },
  'prod-unit-royal-honey-jar': {
    from: ['/images/products/stuffed-dates.webp', '/images/products/stuffed-dates.jpg'],
    to: '/images/products/sidr-honey.webp',
  },
  'prod-hazelnut-1': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/peeled-hazelnut.webp',
  },
  'prod-hafsa-turkish-coffee-1': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/espresso-beans.webp',
  },
  'prod-brazilian-plain-coffee-1': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/espresso-beans.webp',
  },
  'prod-italian-espresso-1': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/espresso-beans.webp',
  },
  'prod-coffee-double-vip': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/espresso-beans.webp',
  },
  'prod-coffee-french-choco': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/espresso-beans.webp',
  },
  'prod-gummy-candy-1': {
    from: ['/images/products/energy-mix.webp', '/images/products/energy-mix.jpg'],
    to: '/images/products/choco-candy.webp',
  },
  'prod-imported-choco-1': {
    from: ['/images/products/stuffed-dates.webp', '/images/products/stuffed-dates.jpg'],
    to: '/images/products/choco-candy.webp',
  },
  'prod-dragee-choco-1': {
    from: ['/images/products/stuffed-dates.webp', '/images/products/stuffed-dates.jpg'],
    to: '/images/products/choco-candy.webp',
  },
  'prod-honey-nuts-jar-1': {
    from: ['/images/products/apricots-prunes.webp', '/images/products/apricots-prunes.jpg'],
    to: '/images/products/sidr-honey.webp',
  },
  'prod-box-roqan-125': {
    from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'],
    to: '/images/products/gift-box.webp',
  },
  'prod-box-family-250': {
    from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'],
    to: '/images/products/gift-box.webp',
  },
  'prod-royal-mix-1': {
    from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'],
    to: '/images/products/gift-box.webp',
  },
  'prod-energy-mix-1': {
    from: ['/images/products/energy-mix.webp', '/images/products/energy-mix.jpg'],
    to: '/images/products/gift-box.webp',
  },
  'prod-box-occasions-gift': {
    from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'],
    to: '/images/products/gift-box.webp',
  },
  'prod-bar-turkish-coffee': {
    from: ['/images/branch/store-interior.webp', '/images/branch/store-interior.jpg'],
    to: '/images/products/arabic-coffee.webp',
  },
  'prod-bar-french-hazelnut': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/arabic-coffee.webp',
  },
  'prod-bar-espresso': {
    from: ['/images/branch/store-interior.webp', '/images/branch/store-interior.jpg'],
    to: '/images/products/espresso-beans.webp',
  },
  'prod-bar-hot-mocha': {
    from: ['/images/products/hazelnut.webp', '/images/products/hazelnut.jpg'],
    to: '/images/products/choco-candy.webp',
  },
  'prod-cup-candy-35': {
    from: ['/images/products/energy-mix.webp', '/images/products/energy-mix.jpg'],
    to: '/images/products/quick-cups.webp',
  },
  'prod-cup-nuts-candy-50': {
    from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'],
    to: '/images/products/quick-cups.webp',
  },
  'prod-cup-vip-jumbo-85': {
    from: ['/images/products/pistachio.webp', '/images/products/pistachio.jpg'],
    to: '/images/products/quick-cups.webp',
  },
  'prod-fridge-cold-drinks': {
    from: ['/images/products/apricots-prunes.webp', '/images/products/apricots-prunes.jpg'],
    to: '/images/products/quick-cups.webp',
  },
  // Real 2026 Product & Piece Studio Photo Upgrades (auto-heals legacy cat-* / placeholder rows in Cloud & Desktop DBs)
  'prod-cof-01': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-01-classic-plain.webp' },
  'prod-cof-02': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-02-classic-spiced.webp' },
  'prod-cof-03': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-03-makhsoos-plain.webp' },
  'prod-cof-04': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-04-makhsoos-spiced.webp' },
  'prod-cof-05': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-05-special-plain.webp' },
  'prod-cof-06': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-06-special-spiced.webp' },
  'prod-cof-07': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-07-hafsa-double.webp' },
  'prod-cof-raw-01': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-raw-01-cardamom.webp' },
  'prod-cof-raw-02': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-raw-02-nutmeg.webp' },
  'prod-cof-raw-03': { from: ['/images/products/arabic-coffee.webp', '/images/products/arabic-coffee.jpg'], to: '/images/products/real-2026/cof-raw-03-rosebuds.webp' },
  'prod-b2-25': { from: ['/images/products/purchase-2026-12/25-date-maamoul.jpg'], to: '/images/products/real-2026/b2-25-wrapped-date-maamoul.webp' },
  'prod-hf-01': { from: ['/images/products/supplied/01_luxury_t3_hazelnut.webp'], to: '/images/products/real-2026/hf-01-luxury-t3-hazelnut.webp' },
  'prod-sup-1796481604235-uos6': { from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/sup-elit-hazelnut.webp' },
  'prod-sup-1796481604238-2ukg': { from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/sup-elit-cream.webp' },
  'prod-sup-1796481604239-kj0j': { from: ['/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/sup-sola-bonbon.webp' },
  'prod-b2-15-smk': { from: ['cat-snacks', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/b2-15-smk-smoked-sunflower.webp' },
  'prod-ez2-01': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-01-megastella-spread-go.webp' },
  'prod-ez2-02': { from: ['cat-snacks', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-02-bingo-chips-jar-70g.webp' },
  'prod-ez2-03': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-03-bafana-marshmallow.webp' },
  'prod-ez2-04': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-04-yupi-sour-balls.webp' },
  'prod-ez2-05': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-05-soo-marshmallow-biscuit.webp' },
  'prod-ez2-06': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-06-yupi-hotdog.webp' },
  'prod-ez2-07': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-07-friesy-marshmallow.webp' },
  'prod-ez2-08': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-08-yupi-cola-32g.webp' },
  'prod-ez2-09': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-09-big-cookies-choco.webp' },
  'prod-ez2-10': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-10-bebeto-gummy-mix.webp' },
  'prod-ez2-11': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-11-kwa-jiji-jelly.webp' },
  'prod-ez2-12': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-12-mario-candy-jelly.webp' },
  'prod-ez2-13': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-13-seven-stick-jelly.webp' },
  'prod-ez2-14': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-14-sweeto-fruit-jelly.webp' },
  'prod-ez2-15': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-15-halfway-wafer-30g.webp' },
  'prod-ez2-16': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-16-laver-romantic-biscuit.webp' },
  'prod-ez2-17': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-17-torta-boom-cake.webp' },
  'prod-ez2-18': { from: ['cat-candy-jelly', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-18-fuffy-filled-marshmallow.webp' },
  'prod-ez2-19': { from: ['cat-coffee-espresso', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-19-teabreak-karak-8sachets.webp' },
  'prod-ez2-20': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-20-vaco-agent-510g.webp' },
  'prod-ez2-21': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-21-vaco-figaro-350g.webp' },
  'prod-ez2-22': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-22-rich-way-giftbox.webp' },
  'prod-ez2-23': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-23-zero-melty-pistachio-70g.webp' },
  'prod-ez2-24': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/ez2-24-moment-dark-hazelnut-90g.webp' },
  'prod-krm-5057': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/krm-5057-round-choco-platter.webp' },
  'prod-krm-5046': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/krm-5046-truffle-box-1250g.webp' },
  'prod-krm-5051': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/krm-5051-kamara-giftbox.webp' },
  'prod-krm-5032': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/krm-5032-rolana-bulk.webp' },
  'prod-krm-5054': { from: ['cat-choco-candy', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/krm-5054-gold-coin-choco.webp' },
  'prod-krm-5034': { from: ['cat-snacks', '/images/products/royal-mix.webp', '/images/products/royal-mix.jpg'], to: '/images/products/real-2026/krm-5034-clear-packaging-bags.webp' },
};

export function upgradeLegacyCategoryImage(categoryId: string, url: string): string {
  const rule = LEGACY_CATEGORY_IMAGE_UPGRADES[categoryId];
  if (rule && rule.from.includes(url)) {
    return rule.to;
  }
  return url;
}

export function upgradeLegacyProductImage(productId: string, url: string): string {
  const rule = LEGACY_PRODUCT_IMAGE_UPGRADES[productId];
  if (rule && rule.from.includes(url)) {
    return rule.to;
  }
  return url;
}

export function getOgSafeImageUrl(url?: string | null, fallback: string = DEFAULT_PRODUCT_IMAGE): string {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed;
  }
  return fallback;
}

export function stripUiEmojis(value?: string | null): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function formatCategoryName(name?: string | null): string {
  if (typeof name !== 'string') return '';
  return stripUiEmojis(name)
    .replace(/\s*\(VIP Nuts\)\s*/gi, '')
    .replace(/^[^\w\u0600-\u06FF]+\s*/, '')
    .trim();
}

export function getResolvedPageContent(settings?: StoreSettings | null): StorePageContent {
  if (!settings?.pageContent) {
    return DEFAULT_PAGE_CONTENT;
  }
  const pc = settings.pageContent;
  return {
    ...DEFAULT_PAGE_CONTENT,
    ...pc,
    heroImage: getSafeImageUrl(pc.heroImage, DEFAULT_PAGE_CONTENT.heroImage),
    heroStats:
      Array.isArray(pc.heroStats) && pc.heroStats.length > 0
        ? pc.heroStats
        : DEFAULT_PAGE_CONTENT.heroStats,
    customBoxBannerPills:
      Array.isArray(pc.customBoxBannerPills) && pc.customBoxBannerPills.length > 0
        ? pc.customBoxBannerPills
        : DEFAULT_PAGE_CONTENT.customBoxBannerPills,
    trustFeatures:
      Array.isArray(pc.trustFeatures) && pc.trustFeatures.length > 0
        ? pc.trustFeatures
        : DEFAULT_PAGE_CONTENT.trustFeatures,
    footerFeatures:
      Array.isArray(pc.footerFeatures) && pc.footerFeatures.length > 0
        ? pc.footerFeatures
        : DEFAULT_PAGE_CONTENT.footerFeatures,
  };
}

export const DEFAULT_RECEIPT_CONFIG: Required<ReceiptConfig> = {
  paperWidthMm: 80,
  headerStyle: 'classic',
  dividerStyle: 'dashed',
  fontSizeMode: 'normal',
  compactHalf: false,

  // Header lines
  showLogo: true,
  logoUrl: '/images/brand/hafsa-logo-icon.png',
  logoSizePx: 48,
  showStoreName: true,
  customStoreName: '',
  showHeaderSubtitle: true,
  headerSubtitle: '',
  showInvoiceTitle: true,
  invoiceTitle: '',
  showAddress: true,
  customAddress: '',
  showPhone: true,
  customPhone: '',

  // Meta lines
  showOrderNumber: true,
  showOrderTime: true,
  showCashierName: false,
  showCustomerInfo: true,
  showCustomerName: true,
  showPaymentMethod: true,
  showCustomerPhone: true,
  showCustomerGovernorate: true,
  showCustomerAddress: true,

  // Items table
  showItemWeight: true,
  showItemDetails: true,
  showQuantityColumn: true,
  showUnitPriceColumn: true,

  // Totals & payment lines
  showItemCount: true,
  showSubtotal: true,
  showDiscount: true,
  showVipRedeemed: true,
  showShippingCost: true,
  totalLabel: 'الإجمالي المطلوب:',
  showPaymentBreakdown: true,
  showCashTenderedAndChange: true,
  showVipCashback: true,
  showTaxDetails: true,

  // Bottom lines
  showReturnPolicy: false,
  returnPolicyText: 'الاستبدال أو الاسترجاع خلال 24 ساعة بأصل الفاتورة وفي نفس حالة الشراء.',
  showBarcode: true,
  showQrCode: true,
  qrCodeUrl: 'https://hafsahnuts.com',
  qrCodeCaption: 'امسح الكود للطلب الأونلاين — hafsahnuts.com',
  showPromoLine: true,
  promoLine: 'اطلب أونلاين من hafsahnuts.com — تحميص يومي طازج لباب بيتك!',
  showFooterMessage: true,
  footerMessage: 'شكراً لتسوقكم معنا • نتشرف بخدمتكم دائماً',
};

export interface ReceiptDesignPreset {
  id: 'compact_half_80' | 'supermarket_classic' | 'boutique_framed' | 'compact_express_58';
  name: string;
  description: string;
  badge: string;
  config: Partial<ReceiptConfig>;
}

export const RECEIPT_DESIGN_PRESETS: ReceiptDesignPreset[] = [
  {
    id: 'compact_half_80',
    name: 'مضغوط اقتصادي — نصف الحجم (80 مم)',
    description:
      'تصميم مضغوط بنصف الطول الحالي بدون فراغات علوية أو سفلية، بشعار مدمج بجانب الاسم وجدول نظيف ومختصر لتوفير الورق.',
    badge: '80 مم • نصف الطول (موصى به)',
    config: {
      paperWidthMm: 80,
      headerStyle: 'minimal',
      dividerStyle: 'dashed',
      fontSizeMode: 'compact',
      compactHalf: true,
      showLogo: true,
      logoSizePx: 34,
      showHeaderSubtitle: false,
      showInvoiceTitle: false,
      showAddress: false,
      showPhone: true,
      showCustomerName: false,
      showCustomerPhone: false,
      showCustomerGovernorate: false,
      showCustomerAddress: false,
      showItemDetails: false,
      showUnitPriceColumn: false,
      showQuantityColumn: true,
      showItemCount: false,
      showSubtotal: false,
      showReturnPolicy: false,
      showBarcode: true,
      showQrCode: false,
      showPromoLine: false,
      showFooterMessage: true,
    },
  },
  {
    id: 'supermarket_classic',
    name: 'سوبرماركت كلاسيكي',
    description: 'رول 80 مم قياسي بشعار المتجر وجدول 4 أعمدة وباركود ورمز QR بدون فراغات زائدة.',
    badge: '80 مم • متوازن',
    config: {
      paperWidthMm: 80,
      headerStyle: 'classic',
      dividerStyle: 'dashed',
      fontSizeMode: 'normal',
      compactHalf: false,
      showLogo: true,
      logoSizePx: 44,
      showInvoiceTitle: false,
      showReturnPolicy: false,
      showUnitPriceColumn: true,
      showQuantityColumn: true,
      showItemDetails: true,
      showBarcode: true,
      showQrCode: true,
    },
  },
  {
    id: 'boutique_framed',
    name: 'إطار فاخر مميز',
    description: 'ترويسة مؤطرة بوضوح مع الشعار وفواصل مزدوجة وخط أكبر وسياسة استبدال واضحة.',
    badge: '80 مم • رسمي',
    config: {
      paperWidthMm: 80,
      headerStyle: 'boxed',
      dividerStyle: 'double',
      fontSizeMode: 'large',
      compactHalf: false,
      showLogo: true,
      logoSizePx: 50,
      showInvoiceTitle: true,
      invoiceTitle: 'فاتورة مبيعات معتمدة',
      showReturnPolicy: true,
      returnPolicyText: 'الاستبدال أو الاسترجاع خلال 24 ساعة بأصل الفاتورة وفي نفس حالة الشراء.',
      showUnitPriceColumn: true,
      showQuantityColumn: true,
      showItemDetails: true,
      showBarcode: true,
      showQrCode: true,
    },
  },
  {
    id: 'compact_express_58',
    name: 'مختصر سريع (58 مم)',
    description: 'مصمم لطابعات 58 مم الضيقة لتوفير الورق بدون عمود سعر الوحدة وبخط مضغوط.',
    badge: '58 مم • اقتصادي',
    config: {
      paperWidthMm: 58,
      headerStyle: 'minimal',
      dividerStyle: 'dashed',
      fontSizeMode: 'compact',
      compactHalf: true,
      showLogo: true,
      logoSizePx: 32,
      showInvoiceTitle: false,
      showReturnPolicy: false,
      showUnitPriceColumn: false,
      showQuantityColumn: true,
      showItemDetails: false,
      showBarcode: true,
      showQrCode: false,
    },
  },
];

export function getResolvedReceiptConfig(
  settings?: StoreSettings | null
): Required<ReceiptConfig> {
  const raw = settings?.receiptConfig;
  const fallbackWidth: 58 | 80 = settings?.thermalPaperWidthMm === 58 ? 58 : 80;
  const paperWidthMm: 58 | 80 =
    raw?.paperWidthMm === 58 || raw?.paperWidthMm === 80
      ? raw.paperWidthMm
      : fallbackWidth;

  const validHeaderStyles: ReceiptHeaderStyle[] = ['classic', 'boxed', 'minimal'];
  const headerStyle: ReceiptHeaderStyle =
    raw?.headerStyle && validHeaderStyles.includes(raw.headerStyle)
      ? raw.headerStyle
      : DEFAULT_RECEIPT_CONFIG.headerStyle;

  const validDividerStyles: ReceiptDividerStyle[] = ['dashed', 'solid', 'double'];
  const dividerStyle: ReceiptDividerStyle =
    raw?.dividerStyle && validDividerStyles.includes(raw.dividerStyle)
      ? raw.dividerStyle
      : DEFAULT_RECEIPT_CONFIG.dividerStyle;

  const validFontModes: ReceiptFontSizeMode[] = ['compact', 'normal', 'large'];
  const fontSizeMode: ReceiptFontSizeMode =
    raw?.fontSizeMode && validFontModes.includes(raw.fontSizeMode)
      ? raw.fontSizeMode
      : DEFAULT_RECEIPT_CONFIG.fontSizeMode;

  const parsedLogoSize = Number(raw?.logoSizePx);
  const logoSizePx =
    Number.isFinite(parsedLogoSize) && parsedLogoSize >= 28 && parsedLogoSize <= 84
      ? Math.round(parsedLogoSize)
      : DEFAULT_RECEIPT_CONFIG.logoSizePx;

  const legacyCustomerInfo =
    typeof raw?.showCustomerInfo === 'boolean'
      ? raw.showCustomerInfo
      : DEFAULT_RECEIPT_CONFIG.showCustomerInfo;

  const resolvedReturnPolicyText =
    typeof raw?.returnPolicyText === 'string'
      ? raw.returnPolicyText
      : DEFAULT_RECEIPT_CONFIG.returnPolicyText;

  return {
    paperWidthMm,
    headerStyle,
    dividerStyle,
    fontSizeMode,
    compactHalf:
      typeof raw?.compactHalf === 'boolean' ? raw.compactHalf : DEFAULT_RECEIPT_CONFIG.compactHalf,
    showLogo: typeof raw?.showLogo === 'boolean' ? raw.showLogo : DEFAULT_RECEIPT_CONFIG.showLogo,
    logoUrl:
      typeof raw?.logoUrl === 'string' && raw.logoUrl.trim()
        ? raw.logoUrl.trim()
        : DEFAULT_RECEIPT_CONFIG.logoUrl,
    logoSizePx,
    showStoreName:
      typeof raw?.showStoreName === 'boolean'
        ? raw.showStoreName
        : DEFAULT_RECEIPT_CONFIG.showStoreName,
    customStoreName:
      typeof raw?.customStoreName === 'string'
        ? raw.customStoreName
        : DEFAULT_RECEIPT_CONFIG.customStoreName,
    showHeaderSubtitle:
      typeof raw?.showHeaderSubtitle === 'boolean'
        ? raw.showHeaderSubtitle
        : DEFAULT_RECEIPT_CONFIG.showHeaderSubtitle,
    headerSubtitle:
      typeof raw?.headerSubtitle === 'string'
        ? raw.headerSubtitle
        : DEFAULT_RECEIPT_CONFIG.headerSubtitle,
    showInvoiceTitle:
      typeof raw?.showInvoiceTitle === 'boolean'
        ? raw.showInvoiceTitle
        : DEFAULT_RECEIPT_CONFIG.showInvoiceTitle,
    invoiceTitle:
      typeof raw?.invoiceTitle === 'string'
        ? raw.invoiceTitle
        : DEFAULT_RECEIPT_CONFIG.invoiceTitle,
    showAddress:
      typeof raw?.showAddress === 'boolean' ? raw.showAddress : DEFAULT_RECEIPT_CONFIG.showAddress,
    customAddress:
      typeof raw?.customAddress === 'string'
        ? raw.customAddress
        : DEFAULT_RECEIPT_CONFIG.customAddress,
    showPhone:
      typeof raw?.showPhone === 'boolean' ? raw.showPhone : DEFAULT_RECEIPT_CONFIG.showPhone,
    customPhone:
      typeof raw?.customPhone === 'string'
        ? raw.customPhone
        : DEFAULT_RECEIPT_CONFIG.customPhone,
    showOrderNumber:
      typeof raw?.showOrderNumber === 'boolean'
        ? raw.showOrderNumber
        : DEFAULT_RECEIPT_CONFIG.showOrderNumber,
    showOrderTime:
      typeof raw?.showOrderTime === 'boolean'
        ? raw.showOrderTime
        : DEFAULT_RECEIPT_CONFIG.showOrderTime,
    showCashierName:
      typeof raw?.showCashierName === 'boolean'
        ? raw.showCashierName
        : DEFAULT_RECEIPT_CONFIG.showCashierName,
    showCustomerInfo: legacyCustomerInfo,
    showCustomerName:
      typeof raw?.showCustomerName === 'boolean' ? raw.showCustomerName : legacyCustomerInfo,
    showPaymentMethod:
      typeof raw?.showPaymentMethod === 'boolean'
        ? raw.showPaymentMethod
        : DEFAULT_RECEIPT_CONFIG.showPaymentMethod,
    showCustomerPhone:
      typeof raw?.showCustomerPhone === 'boolean' ? raw.showCustomerPhone : legacyCustomerInfo,
    showCustomerGovernorate:
      typeof raw?.showCustomerGovernorate === 'boolean'
        ? raw.showCustomerGovernorate
        : legacyCustomerInfo,
    showCustomerAddress:
      typeof raw?.showCustomerAddress === 'boolean' ? raw.showCustomerAddress : legacyCustomerInfo,
    showItemWeight:
      typeof raw?.showItemWeight === 'boolean'
        ? raw.showItemWeight
        : DEFAULT_RECEIPT_CONFIG.showItemWeight,
    showItemDetails:
      typeof raw?.showItemDetails === 'boolean'
        ? raw.showItemDetails
        : DEFAULT_RECEIPT_CONFIG.showItemDetails,
    showQuantityColumn:
      typeof raw?.showQuantityColumn === 'boolean'
        ? raw.showQuantityColumn
        : DEFAULT_RECEIPT_CONFIG.showQuantityColumn,
    showUnitPriceColumn:
      typeof raw?.showUnitPriceColumn === 'boolean'
        ? raw.showUnitPriceColumn
        : DEFAULT_RECEIPT_CONFIG.showUnitPriceColumn,
    showItemCount:
      typeof raw?.showItemCount === 'boolean'
        ? raw.showItemCount
        : DEFAULT_RECEIPT_CONFIG.showItemCount,
    showSubtotal:
      typeof raw?.showSubtotal === 'boolean'
        ? raw.showSubtotal
        : DEFAULT_RECEIPT_CONFIG.showSubtotal,
    showDiscount:
      typeof raw?.showDiscount === 'boolean'
        ? raw.showDiscount
        : DEFAULT_RECEIPT_CONFIG.showDiscount,
    showVipRedeemed:
      typeof raw?.showVipRedeemed === 'boolean'
        ? raw.showVipRedeemed
        : DEFAULT_RECEIPT_CONFIG.showVipRedeemed,
    showShippingCost:
      typeof raw?.showShippingCost === 'boolean'
        ? raw.showShippingCost
        : DEFAULT_RECEIPT_CONFIG.showShippingCost,
    totalLabel:
      typeof raw?.totalLabel === 'string' && raw.totalLabel.trim()
        ? raw.totalLabel
        : DEFAULT_RECEIPT_CONFIG.totalLabel,
    showPaymentBreakdown:
      typeof raw?.showPaymentBreakdown === 'boolean'
        ? raw.showPaymentBreakdown
        : DEFAULT_RECEIPT_CONFIG.showPaymentBreakdown,
    showCashTenderedAndChange:
      typeof raw?.showCashTenderedAndChange === 'boolean'
        ? raw.showCashTenderedAndChange
        : DEFAULT_RECEIPT_CONFIG.showCashTenderedAndChange,
    showVipCashback:
      typeof raw?.showVipCashback === 'boolean'
        ? raw.showVipCashback
        : DEFAULT_RECEIPT_CONFIG.showVipCashback,
    showTaxDetails:
      typeof raw?.showTaxDetails === 'boolean'
        ? raw.showTaxDetails
        : DEFAULT_RECEIPT_CONFIG.showTaxDetails,
    showReturnPolicy:
      typeof raw?.showReturnPolicy === 'boolean'
        ? raw.showReturnPolicy
        : Boolean(raw?.returnPolicyText && raw.returnPolicyText.trim()),
    returnPolicyText: resolvedReturnPolicyText,
    showBarcode:
      typeof raw?.showBarcode === 'boolean' ? raw.showBarcode : DEFAULT_RECEIPT_CONFIG.showBarcode,
    showQrCode:
      typeof raw?.showQrCode === 'boolean' ? raw.showQrCode : DEFAULT_RECEIPT_CONFIG.showQrCode,
    qrCodeUrl:
      typeof raw?.qrCodeUrl === 'string' ? raw.qrCodeUrl : DEFAULT_RECEIPT_CONFIG.qrCodeUrl,
    qrCodeCaption:
      typeof raw?.qrCodeCaption === 'string'
        ? raw.qrCodeCaption
        : DEFAULT_RECEIPT_CONFIG.qrCodeCaption,
    showPromoLine:
      typeof raw?.showPromoLine === 'boolean'
        ? raw.showPromoLine
        : DEFAULT_RECEIPT_CONFIG.showPromoLine,
    promoLine:
      typeof raw?.promoLine === 'string' ? raw.promoLine : DEFAULT_RECEIPT_CONFIG.promoLine,
    showFooterMessage:
      typeof raw?.showFooterMessage === 'boolean'
        ? raw.showFooterMessage
        : DEFAULT_RECEIPT_CONFIG.showFooterMessage,
    footerMessage:
      typeof raw?.footerMessage === 'string'
        ? raw.footerMessage
        : DEFAULT_RECEIPT_CONFIG.footerMessage,
  };
}
