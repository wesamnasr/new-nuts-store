/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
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
  // Native Next.js redirection for legacy /products/:slug & old WooCommerce URLs to canonical routes
  async redirects() {
    return [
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
        source: '/cart',
        destination: '/shop',
        permanent: true,
      },
      {
        source: '/accountant',
        destination: '/admin',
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
