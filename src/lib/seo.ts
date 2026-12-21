import type { Category, Product } from '@/types/store';

export const CANONICAL_HOST = 'hafsahnuts.com';
export const SITE_URL = 'https://hafsahnuts.com';
export const BRAND_NAME_AR = 'محمصة حفصة للبن والمكسرات';
export const BRAND_NAME_EN = 'Hafsa Roastery & Nuts';

export const OFFICIAL_GOOGLE_MAPS_URL = 'https://maps.app.goo.gl/eiz2ZqdBg897rWbz9';
export const OFFICIAL_GOOGLE_MAPS_EMBED_URL =
  'https://www.google.com/maps?q=28.498704,30.808511&hl=ar&z=17&output=embed';
export const OFFICIAL_FACEBOOK_PAGE_URL =
  'https://www.facebook.com/profile.php?id=61594484257737';
export const OFFICIAL_MESSENGER_URL =
  'https://www.facebook.com/messages/t/61594484257737/';

export const STORE_GEO = {
  latitude: 28.498704,
  longitude: 30.808511,
  regionCode: 'EG-MN',
  placeName: 'Bani Mazar, Minya, Egypt',
  streetAddressAr: 'أمام مسجد ومجمع الزراعيين مباشرة — مركز بني مزار',
  localityAr: 'بني مزار',
  regionAr: 'المنيا',
  countryCode: 'EG',
  telephone: '+201107677672',
  googleMapsUrl: OFFICIAL_GOOGLE_MAPS_URL,
  embedMapsUrl: OFFICIAL_GOOGLE_MAPS_EMBED_URL,
} as const;

export function resolveStoreGoogleMapsUrl(configuredUrl?: string | null): string {
  const raw = typeof configuredUrl === 'string' ? configuredUrl.trim() : '';
  if (
    !raw ||
    raw.includes('28.5036,30.8004') ||
    raw.includes('Cairo+Egypt')
  ) {
    return OFFICIAL_GOOGLE_MAPS_URL;
  }
  return raw;
}

export function resolveStoreFacebookUrl(configuredUrl?: string | null): string {
  const raw = typeof configuredUrl === 'string' ? configuredUrl.trim() : '';
  if (!raw || !/^https?:\/\//i.test(raw)) {
    return OFFICIAL_FACEBOOK_PAGE_URL;
  }
  return raw;
}

export function toAbsoluteUrl(pathOrUrl?: string | null): string {
  const raw = typeof pathOrUrl === 'string' ? pathOrUrl.trim() : '';
  if (!raw) return SITE_URL;
  if (/^https?:\/\//i.test(raw)) return raw;
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  return `${SITE_URL}${normalized}`;
}

export const CORE_SEO_KEYWORDS: string[] = [
  // Clean Brand & Local Roastery Keywords (Arabic & English)
  'محمصة حفصة',
  'محمصة حفصة للبن والمكسرات',
  'حفصة بني مزار',
  'بني مزار حفصة',
  'حفصة المنيا',
  'محمصة حفصة المنيا',
  'محمصة حفصة بني مزار',
  'مكسرات حفصة',
  'حفصة للمكسرات',
  'مكسرات حفصة بني مزار',
  'مكسرات حفصة المنيا',
  'حفصة للبن',
  'بن حفصة',
  'بن حفصة بني مزار',
  'قهوة حفصة بني مزار',
  'عسل حفصة بني مزار',
  'تسالي حفصة بني مزار',
  'Hafsa Roastery',
  'Hafsa Nuts',
  'Hafsa Bani Mazar',
  'Hafsa Minya',
  'Hafsa Nuts Bani Mazar',
  'Hafsa Coffee and Nuts',
  'hafsahnuts.com',

  // Local Geographic Terms (Arabic & English)
  'بني مزار',
  'مركز بني مزار',
  'بندر بني مزار',
  'المنيا',
  'محافظة المنيا',
  'مجمع الزراعيين بني مزار',
  'أمام مجمع الزراعيين',
  'مسجد الزراعيين بني مزار',
  'أمام مسجد الزراعيين بني مزار',
  'شرق المحطة بني مزار',
  'أفضل محمصة في بني مزار',
  'محمصة بني مزار',
  'مكسرات بني مزار',
  'محل مكسرات بني مزار',
  'محمصة مكسرات بني مزار',
  'محمصة بن بني مزار',
  'مكسرات المنيا',
  'محمصة مكسرات المنيا',
  'توصيل مكسرات بني مزار',
  'توصيل قرى بني مزار',
  'القيس بني مزار',
  'صندفا بني مزار',
  'بني علي بني مزار',
  'شلقام بني مزار',
  'أبشاق بني مزار',
  'طمبو بني مزار',
  'Bani Mazar',
  'Minya Egypt',
  'Bani Mazar nuts roastery',
  'Al Ziraayeen Complex Bani Mazar',

  // Core Products (Arabic)
  'مكسرات',
  'مكسرات فاخرة',
  'مكسرات محمصة طازجة',
  'بندق',
  'بندق محمص',
  'بندق مقشر',
  'بندق تركي',
  'فستق',
  'فستق جامبو',
  'فستق أمريكي',
  'كاجو',
  'كاجو محمص',
  'لوز',
  'لوز محمص',
  'عين جمل',
  'بن',
  'بن تركي',
  'بن محوج',
  'قهوة محوجة',
  'قهوة عربية',
  'بن إسبريسو',
  'عسل نحل طبيعي',
  'عسل سدر',
  'لب سوبر',
  'لب مقشر',
  'لب قرع',
  'فول سوداني وفلسطيني',
  'تسالي ومقرمشات',
  'شوكولاتة مستوردة',
  'شوكولاتة بالبندق',
  'كاندي وجيلي مستورد',
  'بوكس مكسرات',
  'بوكس السهرة',
  'مكسرات أونلاين مصر',
  'أسعار المكسرات في مصر',

  // Core Products (English)
  'roasted nuts Egypt',
  'hazelnuts Egypt',
  'Turkish hazelnuts',
  'roasted pistachios',
  'cashews Egypt',
  'roasted almonds',
  'walnuts Egypt',
  'Turkish coffee Egypt',
  'Arabic coffee',
  'espresso beans',
  'fresh coffee roastery Egypt',
  'natural Sidr honey Egypt',
  'imported chocolates Egypt',
  'nuts gift box Egypt',
  'online nuts store Egypt',
];

const PRODUCT_EN_SYNONYMS: Array<{ pattern: RegExp; keywords: string[] }> = [
  {
    pattern: /بندق|hazelnut/i,
    keywords: ['بندق', 'بندق مقشر', 'بندق محمص', 'hazelnuts', 'Turkish hazelnuts', 'roasted hazelnuts Egypt'],
  },
  {
    pattern: /فستق|pistachio/i,
    keywords: ['فستق', 'فستق جامبو', 'فستق محمص', 'pistachio', 'roasted pistachios Egypt'],
  },
  {
    pattern: /لوز|almond/i,
    keywords: ['لوز', 'لوز جامبو', 'لوز محمص', 'almonds', 'roasted almonds Egypt'],
  },
  {
    pattern: /كاجو|cashew/i,
    keywords: ['كاجو', 'كاجو جامبو', 'cashews', 'roasted cashews Egypt'],
  },
  {
    pattern: /عين جمل|جوز|walnut/i,
    keywords: ['عين جمل', 'جوز الهند', 'walnuts', 'walnuts Egypt'],
  },
  {
    pattern: /بن|قهوة|إسبريسو|coffee|espresso/i,
    keywords: ['بن', 'بن تركي', 'بن محوج', 'قهوة طازجة', 'Turkish coffee', 'Arabic coffee', 'coffee roastery Egypt'],
  },
  {
    pattern: /عسل|سدر|موالح|برسيم|حبة البركة|honey/i,
    keywords: ['عسل نحل طبيعي', 'عسل سدر', 'عسل حفصة', 'natural honey Egypt', 'Sidr honey'],
  },
  {
    pattern: /لب|قرع|سوري|فول|سوداني|ذرة|حمص|قضامة|مقرمش|تسالي/i,
    keywords: ['لب وتسالي', 'مقرمشات محمصة', 'لب سوبر', 'لب قرع', 'فول فلسطيني', 'roasted seeds Egypt', 'savory snacks'],
  },
  {
    pattern: /شيكولاتة|شوكولاتة|جيلي|كاندي|مارشميلو|موتشي|ملبس|بروتين|choco|gummy|mochi/i,
    keywords: ['شوكولاتة مستوردة', 'كاندي وجيلي', 'حلويات مستوردة بني مزار', 'imported chocolate Egypt', 'gummy candy'],
  },
  {
    pattern: /زبيب|تمر|مشمش|مجفف|raisin|dates/i,
    keywords: ['فواكه مجففة', 'زبيب ذهبي', 'تمور فاخرة', 'dried fruits Egypt'],
  },
];

export function buildProductSeoKeywords(
  product: Product,
  category?: Category
): string[] {
  const haystack = `${product.name} ${product.subtitle || ''} ${product.subCategory || ''} ${category?.name || ''}`;
  const set = new Set<string>([
    product.name,
    BRAND_NAME_AR,
    'محمصة حفصة بني مزار',
    'مجمع الزراعيين بني مزار',
    'بني مزار المنيا',
    BRAND_NAME_EN,
    'Hafsa Nuts',
    'Bani Mazar',
    'Minya Egypt',
  ]);

  if (product.subCategory) set.add(product.subCategory);
  if (category?.name) set.add(category.name);

  for (const group of PRODUCT_EN_SYNONYMS) {
    if (group.pattern.test(haystack)) {
      for (const kw of group.keywords) set.add(kw);
    }
  }

  return Array.from(set);
}

export function buildRootJsonLdGraph() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['Store', 'LocalBusiness'],
        '@id': `${SITE_URL}/#store`,
        name: `${BRAND_NAME_AR} — بني مزار`,
        alternateName: [
          'محمصة حفصة',
          'حفصة بني مزار',
          'بني مزار حفصة',
          'حفصة المنيا',
          'مكسرات حفصة',
          'حفصة للمكسرات',
          'محمصة حفصة بني مزار',
          'مكسرات حفصة بني مزار',
          'محمصة حفصة المنيا',
          'محمصة حفصة أمام مسجد ومجمع الزراعيين',
          'Hafsa Roastery',
          'Hafsa Nuts',
          'Hafsa Bani Mazar',
          'Hafsa Minya',
          'Hafsa Roastery & Nuts Bani Mazar',
        ],
        url: SITE_URL,
        logo: toAbsoluteUrl('/images/brand/hafsa-sticker-gold-512.png'),
        image: [
          toAbsoluteUrl('/images/brand/hafsa-logo-main.png'),
          toAbsoluteUrl('/images/branch/store-exterior.webp'),
          toAbsoluteUrl('/images/branch/store-interior.webp'),
        ],
        description:
          'محمصة حفصة للبن والمكسرات في قلب مركز بني مزار بمحافظة المنيا (أمام مسجد ومجمع الزراعيين مباشرة): مكسرات فاخرة محمصة يومياً (بندق، فستق، كاجو، لوز، عين جمل)، بن تركي ومحوج وإسبريسو بطحن فوري، عسل نحل طبيعي، لب وتسالي، شوكولاتة وكاندي مستورد، وبوكسات السهرة والهدايا مع توصيل سريع داخل بني مزار وقرى المركز وشحن لجميع محافظات مصر.',
        telephone: STORE_GEO.telephone,
        priceRange: '$$',
        currenciesAccepted: 'EGP',
        paymentAccepted: 'Cash, Vodafone Cash, InstaPay',
        hasMap: STORE_GEO.googleMapsUrl,
        sameAs: [STORE_GEO.googleMapsUrl, OFFICIAL_FACEBOOK_PAGE_URL],
        address: {
          '@type': 'PostalAddress',
          streetAddress: STORE_GEO.streetAddressAr,
          addressLocality: STORE_GEO.localityAr,
          addressRegion: STORE_GEO.regionAr,
          addressCountry: STORE_GEO.countryCode,
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: STORE_GEO.latitude,
          longitude: STORE_GEO.longitude,
        },
        areaServed: [
          { '@type': 'City', name: 'بني مزار' },
          { '@type': 'Place', name: 'مجمع الزراعيين — بني مزار' },
          { '@type': 'Place', name: 'مسجد الزراعيين — بني مزار' },
          { '@type': 'AdministrativeArea', name: 'محافظة المنيا' },
          { '@type': 'Place', name: 'القيس — بني مزار' },
          { '@type': 'Place', name: 'صندفا — بني مزار' },
          { '@type': 'Place', name: 'بني علي — بني مزار' },
          { '@type': 'Place', name: 'شلقام — بني مزار' },
          { '@type': 'Place', name: 'أبشاق — بني مزار' },
          { '@type': 'Place', name: 'طمبو — بني مزار' },
          { '@type': 'Country', name: 'Egypt' },
        ],
        openingHoursSpecification: [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: [
              'Monday',
              'Tuesday',
              'Wednesday',
              'Thursday',
              'Friday',
              'Saturday',
              'Sunday',
            ],
            opens: '09:00',
            closes: '02:00',
          },
        ],
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'كتالوج محمصة حفصة للبن والمكسرات',
          itemListElement: [
            {
              '@type': 'OfferCatalog',
              name: 'بنك المكسرات الفاخرة (بندق، فستق، كاجو، لوز، عين جمل)',
              url: `${SITE_URL}/shop?cat=cat-luxury-nuts`,
            },
            {
              '@type': 'OfferCatalog',
              name: 'معمل وتوليفات البن والقهوة الطازجة (تركي، محوج، إسبريسو، عربي)',
              url: `${SITE_URL}/coffee-blender`,
            },
            {
              '@type': 'OfferCatalog',
              name: 'محمصة اللب والتسالي والمقرمشات',
              url: `${SITE_URL}/shop?cat=cat-snacks`,
            },
            {
              '@type': 'OfferCatalog',
              name: 'خلية العسل الطبيعي والمجففات',
              url: `${SITE_URL}/shop?cat=cat-honey-spices`,
            },
            {
              '@type': 'OfferCatalog',
              name: 'استاند الشوكولاتات المستوردة والكاندي والجيلي',
              url: `${SITE_URL}/shop?cat=cat-choco-candy`,
            },
            {
              '@type': 'OfferCatalog',
              name: 'صمّم بوكس المكسرات والتسالي والهدايا',
              url: `${SITE_URL}/build-box`,
            },
          ],
        },
        knowsAbout: [
          'مكسرات محمصة',
          'بندق تركي مقشر',
          'فستق جامبو',
          'لوز وكاجو',
          'بن تركي ومحوج',
          'عسل سدر طبيعي',
          'شوكولاتة مستوردة',
          'Roasted Nuts',
          'Hazelnuts',
          'Specialty Coffee Roastery',
        ],
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: `${BRAND_NAME_AR} | ${BRAND_NAME_EN}`,
        alternateName: [
          'Hafsa Nuts',
          'حفصة بني مزار',
          'بني مزار حفصة',
          'حفصة المنيا',
          'مكسرات حفصة',
          'محمصة حفصة بني مزار',
        ],
        inLanguage: ['ar-EG', 'en'],
        publisher: { '@id': `${SITE_URL}/#store` },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_URL}/shop?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'FAQPage',
        '@id': `${SITE_URL}/#faq`,
        mainEntity: [
          {
            '@type': 'Question',
            name: 'أين تقع محمصة حفصة بني مزار (مكسرات حفصة المنيا) وما هو رقم التواصل الرسمي؟',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'تقع محمصة حفصة للبن والمكسرات (مكسرات حفصة — بني مزار، المنيا) في قلب مركز بني مزار بمحافظة المنيا، أمام مسجد ومجمع الزراعيين مباشرة. الفرع مفتوح يومياً من ٩ صباحاً حتى ٢ بعد منتصف الليل، والرقم الرسمي للطلبات وخدمة العملاء والواتساب هو 01107677672، والموقع الرسمي الوحيد للطلب أونلاين هو https://hafsahnuts.com.',
            },
          },
          {
            '@type': 'Question',
            name: 'ما هي أبرز المنتجات المتوفرة في محمصة حفصة بني مزار؟',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'توفر محمصة حفصة المكسرات الفاخرة المحمصة يومياً (البندق المقشر، الفستق الجامبو، اللوز، الكاجو، وعين الجمل)، والبن التركي والمحوج والإسبريسو بالطحن الفوري، واللب والتسالي والفول الفلسطيني، وعسل النحل الطبيعي (سدر وموالح وحبة البركة)، والشوكولاتات والكاندي المستورد، وبوكسات السهرة والهدايا.',
            },
          },
          {
            '@type': 'Question',
            name: 'هل توفر محمصة حفصة توصيل داخل بني مزار وقرى المركز ومحافظات مصر؟',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'نعم، نوفر توصيلاً فورياً خلال ٣٠ دقيقة داخل بندر بني مزار، ودورتين يومياً لقرى المركز (القيس، صندفا، بني علي، شلقام، أبشاق، طمبو)، بالإضافة إلى الشحن السريع لجميع محافظات مصر مع الدفع عند الاستلام أو فودافون كاش وإنستا باي.',
            },
          },
          {
            '@type': 'Question',
            name: 'What does Hafsa Roastery (Hafsa Nuts) in Bani Mazar, Minya offer?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Hafsa Roastery & Nuts (hafsahnuts.com), located directly opposite Al-Ziraayeen Mosque & Complex in Bani Mazar, Minya, Egypt, offers freshly roasted luxury nuts (hazelnuts, pistachios, almonds, cashews), freshly ground Turkish & Arabic coffee blends, pure Sidr & citrus honey, savory seeds, imported chocolates, and custom gift boxes with fast delivery across Bani Mazar, Minya, and all Egyptian governorates.',
            },
          },
        ],
      },
    ],
  };
}
