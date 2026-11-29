import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/shop',
          '/product/',
          '/about',
          '/build-box',
          '/coffee-blender',
          '/vip',
        ],
        disallow: [
          '/admin',
          '/admin/',
          '/pos',
          '/pos/',
          '/cashier',
          '/supplier',
          '/accountant',
          '/rider',
          '/checkout',
          '/track',
          '/track-order',
          '/api/',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
