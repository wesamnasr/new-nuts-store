import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDbAsync } from '@/lib/db';
import { getOgSafeImageUrl, getSafeImageUrl } from '@/lib/defaults';
import { getResolvedProductWeights } from '@/lib/pricing';
import { resolveProductBySlug, getRelatedProducts } from '@/lib/slugs';
import { SITE_URL, toAbsoluteUrl } from '@/lib/seo';
import { safeJsonLdStringify } from '@/lib/security';
import ProductDetailClient from '@/components/product/ProductDetailClient';

interface ProductPageProps {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export const dynamicParams = true;
export const revalidate = 60;

/**
 * Generate Static Params for build-time pre-rendering on the single canonical /product/[slug] route
 */
export async function generateStaticParams() {
  const db = await getDbAsync();
  const products = (db.products || []).filter((p) => p && p.showOnline !== false);
  return products.map((p) => ({
    slug: p.slug || p.id,
  }));
}

/**
 * Dynamic SEO Metadata Generation
 */
export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const db = await getDbAsync();
  const storeName = db.settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const currency = db.settings?.currencySymbol || 'ج.م';
  const product = resolveProductBySlug(slug, db);

  if (!product) {
    return {
      title: `المنتج غير موجود | ${storeName}`,
      description: `عذراً، المنتج الذي تبحث عنه غير متوفر حالياً في ${storeName}.`,
      robots: { index: false, follow: true },
    };
  }

  const title = `${product.name} | ${storeName} — بني مزار`;
  const resolvedMetaWeights = getResolvedProductWeights(product);
  const minPrice = Math.min(...resolvedMetaWeights.map((w) => w.price));
  const canonicalUrl = `${SITE_URL}/product/${product.slug || product.id}`;
  const description = `${product.name} - ${product.subtitle}. ${product.description.slice(
    0,
    120
  )}... السعر يبدأ من ${minPrice} ${currency} • محمصة حفصة بني مزار (أمام مسجد ومجمع الزراعيين، المنيا) — توصيل فوري وشحن لجميع محافظات مصر.`;
  const heroImageUrl = toAbsoluteUrl(getOgSafeImageUrl(product.image));

  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    ...(product.showOnline === false
      ? { robots: { index: false, follow: true } }
      : {}),
    openGraph: {
      title,
      description,
      type: 'website',
      locale: 'ar_EG',
      siteName: `${storeName} | Hafsa Roastery`,
      url: canonicalUrl,
      images: [
        {
          url: heroImageUrl,
          width: 1200,
          height: 630,
          alt: `${product.name} — ${storeName} بني مزار`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [heroImageUrl],
    },
    other: {
      'product:price:amount': String(minPrice),
      'product:price:currency': 'EGP',
      'product:availability': product.inStock ? 'in stock' : 'out of stock',
      'product:condition': 'new',
      'product:brand': storeName,
      'product:retailer_item_id': product.id,
    },
  };
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const db = await getDbAsync();
  const product = resolveProductBySlug(slug, db);

  if (!product) {
    notFound();
  }

  const category = db.categories.find((c) => c.id === product.categoryId);
  const relatedProducts = getRelatedProducts(product, 4, db);
  const resolvedOfferWeights = getResolvedProductWeights(product);
  const minPrice = Math.min(...resolvedOfferWeights.map((w) => w.price));
  const maxPrice = Math.max(...resolvedOfferWeights.map((w) => w.price));
  const writtenReviews = Array.isArray(product.reviews) ? product.reviews : [];
  const computedReviewAvg =
    writtenReviews.length > 0
      ? Math.round(
          (writtenReviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0) /
            writtenReviews.length) *
            10
        ) / 10
      : product.rating;
  const productUrl = `${SITE_URL}/product/${product.slug || product.id}`;
  const productImages = [
    toAbsoluteUrl(getSafeImageUrl(product.image)),
    ...(product.gallery || []).map((u) => toAbsoluteUrl(getSafeImageUrl(u))),
  ];
  const availabilityUrl = product.inStock
    ? 'https://schema.org/InStock'
    : 'https://schema.org/OutOfStock';
  const sellerObj = {
    '@type': 'Organization',
    name: db.settings?.storeName || 'محمصة حفصة للبن والمكسرات',
    url: SITE_URL,
  };
  const shippingDetailsObj = {
    '@type': 'OfferShippingDetails',
    shippingRate: {
      '@type': 'MonetaryAmount',
      value: 15,
      currency: 'EGP',
    },
    shippingDestination: {
      '@type': 'DefinedRegion',
      addressCountry: 'EG',
    },
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: {
        '@type': 'QuantitativeValue',
        minValue: 0,
        maxValue: 1,
        unitCode: 'DAY',
      },
      transitTime: {
        '@type': 'QuantitativeValue',
        minValue: 0,
        maxValue: 3,
        unitCode: 'DAY',
      },
    },
  };
  const returnPolicyObj = {
    '@type': 'MerchantReturnPolicy',
    url: `${SITE_URL}/return-policy`,
    applicableCountry: 'EG',
    returnPolicyCategory:
      'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: 1,
    returnMethod: 'https://schema.org/ReturnInStore',
    returnFees: 'https://schema.org/FreeReturn',
  };

  const buildSingleOffer = (price: number, label?: string) => ({
    '@type': 'Offer',
    ...(label ? { name: `${product.name} — ${label}` } : {}),
    url: productUrl,
    priceCurrency: 'EGP',
    price,
    priceValidUntil: '2027-12-31',
    itemCondition: 'https://schema.org/NewCondition',
    availability: availabilityUrl,
    shippingDetails: shippingDetailsObj,
    hasMerchantReturnPolicy: returnPolicyObj,
    seller: sellerObj,
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        '@id': `${productUrl}#product`,
        name: product.name,
        image: productImages,
        description: product.description,
        sku: product.id,
        mpn: product.id,
        brand: {
          '@type': 'Brand',
          name: db.settings?.storeName || 'محمصة حفصة للبن والمكسرات',
        },
        offers:
          resolvedOfferWeights.length > 1
            ? {
                '@type': 'AggregateOffer',
                url: productUrl,
                priceCurrency: 'EGP',
                lowPrice: minPrice,
                highPrice: maxPrice,
                offerCount: resolvedOfferWeights.length,
                availability: availabilityUrl,
                offers: resolvedOfferWeights.map((w) =>
                  buildSingleOffer(w.price, w.label)
                ),
              }
            : buildSingleOffer(minPrice),
        ...(writtenReviews.length > 0
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: computedReviewAvg,
                reviewCount: writtenReviews.length,
                bestRating: 5,
                worstRating: 1,
              },
              review: writtenReviews.slice(0, 5).map((r) => ({
                '@type': 'Review',
                author: {
                  '@type': 'Person',
                  name: r.customerName,
                },
                datePublished:
                  typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(r.date)
                    ? r.date.slice(0, 10)
                    : '2026-11-29',
                reviewRating: {
                  '@type': 'Rating',
                  ratingValue: r.rating,
                  bestRating: 5,
                  worstRating: 1,
                },
                reviewBody: r.comment,
              })),
            }
          : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'الرئيسية — محمصة حفصة',
            item: SITE_URL,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'المتجر',
            item: `${SITE_URL}/shop`,
          },
          ...(category
            ? [
                {
                  '@type': 'ListItem',
                  position: 3,
                  name: category.name,
                  item: `${SITE_URL}/shop?cat=${encodeURIComponent(category.id)}`,
                },
              ]
            : []),
          {
            '@type': 'ListItem',
            position: category ? 4 : 3,
            name: product.name,
            item: productUrl,
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(jsonLd) }}
      />
      <ProductDetailClient
        initialProduct={product}
        category={category}
        relatedProducts={relatedProducts}
      />
    </>
  );
}
