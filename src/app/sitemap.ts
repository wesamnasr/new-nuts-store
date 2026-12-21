import type { MetadataRoute } from 'next';
import { initialDatabase } from '@/lib/db';
import { queryStorefrontDirect } from '@/lib/relational-queries';
import { getSafeImageUrl } from '@/lib/defaults';
import { SITE_URL, toAbsoluteUrl } from '@/lib/seo';

export const revalidate = 21600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  let db = initialDatabase;
  try {
    db = await queryStorefrontDirect();
  } catch {
    db = initialDatabase;
  }

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
      images: [
        toAbsoluteUrl('/images/brand/hafsa-logo-main.png'),
        toAbsoluteUrl('/images/branch/store-exterior.webp'),
      ],
    },
    {
      url: `${SITE_URL}/shop`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.95,
    },
    {
      url: `${SITE_URL}/build-box`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${SITE_URL}/coffee-blender`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${SITE_URL}/about`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.8,
      images: [
        toAbsoluteUrl('/images/branch/store-exterior.webp'),
        toAbsoluteUrl('/images/branch/store-interior.webp'),
      ],
    },
    {
      url: `${SITE_URL}/vip`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/return-policy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/privacy-policy`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
  ];

  const seenSlugs = new Set<string>();
  const productEntries: MetadataRoute.Sitemap = (db.products || [])
    .filter((p) => p && p.showOnline !== false)
    .reduce<MetadataRoute.Sitemap>((acc, prod) => {
      const slug = (prod.slug || prod.id || '').trim();
      if (!slug || seenSlugs.has(slug)) return acc;
      seenSlugs.add(slug);

      const imageSet = new Set<string>();
      if (prod.image) imageSet.add(toAbsoluteUrl(getSafeImageUrl(prod.image)));
      for (const extra of prod.gallery || []) {
        if (extra) imageSet.add(toAbsoluteUrl(getSafeImageUrl(extra)));
      }

      acc.push({
        url: `${SITE_URL}/product/${encodeURIComponent(slug)}`,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.8,
        images: imageSet.size > 0 ? Array.from(imageSet) : undefined,
      });
      return acc;
    }, []);

  return [...staticEntries, ...productEntries];
}
