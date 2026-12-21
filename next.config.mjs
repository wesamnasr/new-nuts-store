/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.HAFSA_DESKTOP_STANDALONE === '1' ? { output: 'standalone' } : {}),
  serverExternalPackages: ['pg', 'pg-native'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'plus.unsplash.com',
      },
    ],
    unoptimized: true,
  },
  // Production HTTP Security Headers (clickjacking, MIME sniffing, HSTS, Referrer, Permissions, CSP)
  async headers() {
    const cspDirectives = [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'self'",
      "form-action 'self' https://www.facebook.com",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://connect.facebook.net https://analytics.tiktok.com https://www.googletagmanager.com https://www.google-analytics.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob: https:",
      "connect-src 'self' https://www.facebook.com https://connect.facebook.net https://analytics.tiktok.com https://mon.tiktokv.com https://business-api.tiktok.com https://www.google-analytics.com https://region1.google-analytics.com https://blob.vercel-storage.com",
      "frame-src 'self' https://www.google.com https://maps.google.com https://www.youtube.com https://www.youtube-nocookie.com https://www.facebook.com https://www.tiktok.com",
      'upgrade-insecure-requests',
    ].join('; ');

    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Content-Security-Policy',
            value: cspDirectives,
          },
        ],
      },
    ];
  },
  // Native Next.js redirection for legacy /products/:slug & old WooCommerce URLs to canonical routes
  async redirects() {
    return [
      {
        source: '/custom-box',
        destination: '/build-box',
        permanent: true,
      },
      {
        source: '/track-order',
        destination: '/track',
        permanent: true,
      },
      {
        source: '/products/:slug',
        destination: '/product/:slug',
        permanent: true,
      },
      {
        source: '/product-category/:path*',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/product-tag/:path*',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/category/:path*',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/my-account/:path*',
        destination: '/vip',
        permanent: true,
      },
      {
        source: '/privacy',
        destination: '/privacy-policy',
        permanent: true,
      },
      {
        source: '/accountant',
        destination: '/admin',
        permanent: false,
      },
      {
        source: '/supplier',
        destination: '/admin?tab=supply_invoices',
        permanent: false,
      },
    ];
  },
  // Optimize output tracing on Windows and exclude non-app metadata
  outputFileTracingExcludes: {
    '*': ['.agents/**/*', 'data/**/*'],
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
    webpackBuildWorker: false,
    cpus: 1,
    workerThreads: false,
  },
  webpack: (config, { isServer }) => {
    if (!isServer && config.output) {
      config.output.chunkLoadTimeout = 180000;
    }
    return config;
  },
};

export default nextConfig;
