import type { Metadata, Viewport } from 'next';
import { Cairo, Tajawal } from 'next/font/google';
import './globals.css';
import { StoreProvider } from '@/context/StoreContext';
import ThemeController from '@/components/ThemeController';
import Navbar from '@/components/Navbar';
import CartDrawer from '@/components/CartDrawer';
import FloatingWhatsApp from '@/components/FloatingWhatsApp';
import StickyCartBar from '@/components/StickyCartBar';
import MobileBottomNav from '@/components/MobileBottomNav';
import MarketingPixels from '@/components/MarketingPixels';
import DesktopStatusBar from '@/components/desktop/DesktopStatusBar';
import OfflineStatusBanner from '@/components/OfflineStatusBanner';
import RouteScrollManager from '@/components/RouteScrollManager';
import Footer from '@/components/Footer';
import {
  BRAND_NAME_AR,
  BRAND_NAME_EN,
  SITE_URL,
  STORE_GEO,
  buildRootJsonLdGraph,
  toAbsoluteUrl,
} from '@/lib/seo';
import { safeJsonLdStringify } from '@/lib/security';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['500', '600', '700', '800', '900'],
  variable: '--font-cairo',
  display: 'swap',
});

const tajawal = Tajawal({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '700', '800'],
  variable: '--font-tajawal',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#231710',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default:
      'محمصة حفصة بني مزار | مكسرات حفصة والبن الطازج في بني مزار والمنيا — hafsahnuts.com',
    template: '%s | محمصة حفصة بني مزار — المنيا',
  },
  description:
    'الموقع الرسمي لمحمصة حفصة بني مزار (مكسرات حفصة — حفصة المنيا، أمام مسجد ومجمع الزراعيين بمركز بني مزار). مكسرات فاخرة محمصة يومياً (بندق، فستق، كاجو، لوز، عين جمل)، بن تركي ومحوج وإسبريسو، عسل سدر طبيعي، لب وتسالي وشوكولاتة مستوردة مع توصيل فوري لبني مزار والمنيا ومصر. للطلب والواتساب: 01107677672 — hafsahnuts.com.',
  applicationName: BRAND_NAME_AR,
  authors: [{ name: BRAND_NAME_AR, url: SITE_URL }],
  creator: BRAND_NAME_AR,
  publisher: BRAND_NAME_AR,
  category: 'food & beverages',
  alternates: {
    canonical: SITE_URL,
    languages: {
      'ar-EG': SITE_URL,
      ar: SITE_URL,
      'x-default': SITE_URL,
    },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico?v=2', sizes: 'any' },
      { url: '/icon-48.png?v=2', sizes: '48x48', type: 'image/png' },
      { url: '/icon-96.png?v=2', sizes: '96x96', type: 'image/png' },
      { url: '/icon-144.png?v=2', sizes: '144x144', type: 'image/png' },
      { url: '/icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
      { url: '/images/brand/hafsa-sticker-gold-512.png?v=2', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: ['/favicon.ico?v=2'],
    apple: [
      { url: '/apple-touch-icon.png?v=2', sizes: '180x180', type: 'image/png' },
    ],
  },
  openGraph: {
    title:
      'محمصة حفصة للبن والمكسرات — بني مزار أمام مسجد ومجمع الزراعيين | Hafsa Roastery & Nuts',
    description:
      'أجود المكسرات المحمصة يومياً (بندق، فستق، كاجو، لوز)، بن تركي ومحوج وإسبريسو طازج، عسل نحل طبيعي، شوكولاتة مستوردة وبوكسات السهرة — أمام مسجد ومجمع الزراعيين ببني مزار، المنيا، مع توصيل فوري 30 دقيقة وكاش باك 5%.',
    url: SITE_URL,
    siteName: `${BRAND_NAME_AR} | ${BRAND_NAME_EN}`,
    locale: 'ar_EG',
    alternateLocale: ['en_US'],
    type: 'website',
    images: [
      {
        url: toAbsoluteUrl('/images/brand/hafsa-logo-main.png'),
        width: 800,
        height: 800,
        alt: 'محمصة حفصة للبن والمكسرات — بني مزار أمام مسجد ومجمع الزراعيين | Hafsa Roastery',
      },
      {
        url: toAbsoluteUrl('/images/branch/store-exterior.webp'),
        width: 1200,
        height: 800,
        alt: 'فرع محمصة حفصة أمام مسجد ومجمع الزراعيين — مركز بني مزار، المنيا',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'محمصة حفصة للبن والمكسرات — بني مزار المنيا | Hafsa Roastery & Nuts',
    description:
      'مكسرات فاخرة محمصة يومياً (بندق، فستق، لوز، كاجو)، بن تركي ومحوج، عسل سدر وشوكولاتة مستوردة — أمام مسجد ومجمع الزراعيين ببني مزار مع توصيل لجميع محافظات مصر.',
    images: [toAbsoluteUrl('/images/brand/hafsa-logo-main.png')],
  },
  verification: {
    google: '3yz5vOgCVBCYlz2zHZsdx_qU7mXzcOEUwNsqr37RH-M',
  },
  other: {
    'geo.region': STORE_GEO.regionCode,
    'geo.placename': STORE_GEO.placeName,
    'geo.position': `${STORE_GEO.latitude};${STORE_GEO.longitude}`,
    ICBM: `${STORE_GEO.latitude}, ${STORE_GEO.longitude}`,
  },
};

const rootJsonLdGraph = buildRootJsonLdGraph();

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${cairo.variable} ${tajawal.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(rootJsonLdGraph) }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if (typeof window !== 'undefined') {
                  // Instant zero-flash compact operational scale (-20%) for all ERP/POS staff routes
                  var p = window.location.pathname || '';
                  var isCustomerDisplay = p === '/pos/customer-display' || p.indexOf('/pos/customer-display/') === 0;
                  if (
                    !isCustomerDisplay && (
                      p === '/admin' || p.indexOf('/admin/') === 0 ||
                      p === '/pos' || p.indexOf('/pos/') === 0 ||
                      p === '/cashier' || p.indexOf('/cashier/') === 0 ||
                      p === '/supplier' || p.indexOf('/supplier/') === 0 ||
                      p === '/accountant' || p.indexOf('/accountant/') === 0 ||
                      p === '/rider' || p.indexOf('/rider/') === 0
                    )
                  ) {
                    document.documentElement.setAttribute('data-ops-density', 'compact');
                  } else {
                    document.documentElement.removeAttribute('data-ops-density');
                  }

                  // Intercept raw DOM Event rejections and ChunkLoadError timeouts to recover cleanly
                  window.addEventListener('error', function(event) {
                    var msg = (event && event.message) ? String(event.message) : '';
                    if (msg.indexOf('Loading chunk') !== -1 || msg.indexOf('ChunkLoadError') !== -1) {
                      var lastReload = sessionStorage.getItem('mizan_chunk_reload_ts');
                      var now = Date.now();
                      if (!lastReload || now - Number(lastReload) > 10000) {
                        sessionStorage.setItem('mizan_chunk_reload_ts', String(now));
                        window.location.reload();
                      }
                    }
                  });
                  window.addEventListener('unhandledrejection', function(event) {
                    if (event && event.reason && typeof event.reason === 'object' && ('isTrusted' in event.reason || event.reason instanceof Event)) {
                      event.preventDefault();
                      console.warn('Prevented raw Event unhandled rejection:', event.reason.type || event.reason);
                    }
                  });

                  if ('serviceWorker' in navigator) {
                    var isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
                    if (isDev) {
                      navigator.serviceWorker.getRegistrations().then(function(registrations) {
                        if (!registrations) return;
                        for (var i = 0; i < registrations.length; i++) {
                          try { registrations[i].unregister(); } catch (_) {}
                        }
                      }).catch(function() {});
                      if ('caches' in window) {
                        caches.keys().then(function(names) {
                          if (!names) return;
                          for (var i = 0; i < names.length; i++) {
                            try { caches.delete(names[i]); } catch (_) {}
                          }
                        }).catch(function() {});
                      }
                    } else {
                      window.addEventListener('load', function() {
                        navigator.serviceWorker.register('/sw.js').catch(function() {});
                      });
                    }
                  }
                }
              } catch (_) {}
            `,
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className="font-tajawal min-h-screen flex flex-col antialiased"
      >
        <StoreProvider>
          <RouteScrollManager />
          <MarketingPixels />
          <ThemeController />
          <DesktopStatusBar />
          <OfflineStatusBanner />
          <Navbar />
          <main className="flex-1 min-w-0 w-full">{children}</main>
          <CartDrawer />
          <StickyCartBar />
          <MobileBottomNav />
          <FloatingWhatsApp />
          <Footer />
        </StoreProvider>
      </body>
    </html>
  );
}
