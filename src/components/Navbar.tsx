'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ShoppingBag,
  Menu,
  X,
  Search,
  User,
  Wallet,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { useIsProductLanding } from '@/lib/ad-mode';
import {
  formatCategoryName,
  getCurrencySymbol,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getSafeImageUrl,
  stripUiEmojis,
} from '@/lib/defaults';
import { matchesArabicQuery } from '@/lib/arabic-search';
import { sortCategoriesForStorefront } from '@/lib/storefront-order';
import { formatWhatsAppPhone } from '@/lib/validation';
import { useBrowserUrlSync } from '@/lib/url-sync';

export default function Navbar() {
  const {
    storeData,
    themeConfig,
    cartCount,
    cartSubtotal,
    setIsCartOpen,
    activeVipMember,
    trackPixelEvent,
  } = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const isProductLanding = useIsProductLanding();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [activeCatParam, setActiveCatParam] = useState<string | null>(null);
  const topBarsRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useBrowserUrlSync((params) => {
    setActiveCatParam(params.get('cat') || params.get('category'));
  });

  const isStaffRoute =
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/pos') ||
    pathname?.startsWith('/cashier') ||
    pathname?.startsWith('/supplier') ||
    pathname?.startsWith('/accountant') ||
    pathname?.startsWith('/rider');

  const settings = storeData?.settings;
  const pageContent = getResolvedPageContent(settings);
  const featureFlags = getResolvedFeatureFlags(settings);
  const currency = getCurrencySymbol(settings);
  const freeShippingThreshold = settings?.freeShippingThreshold || 300;
  const customAnnouncement = stripUiEmojis(settings?.announcementText || '').trim();
  const cleanAnnouncement =
    customAnnouncement ||
    stripUiEmojis(
      `تحميص يومي طازج في بني مزار • توصيل ٣٠ دقيقة للبندر ودورتين للقرى • شحن مجاني فوق ${freeShippingThreshold} ${currency}`
    );
  const showAnnouncement = Boolean(
    pageContent.showAnnouncementBar &&
      cleanAnnouncement &&
      !announcementDismissed
  );

  const hiddenCategoryIds = useMemo(
    () =>
      new Set(
        (storeData?.categories || [])
          .filter((c) => c.showOnline === false)
          .map((c) => c.id)
      ),
    [storeData?.categories]
  );

  const onlineCategories = useMemo(() => {
    const visibleCats = sortCategoriesForStorefront(
      (storeData?.categories || []).filter((c) => c.showOnline !== false)
    );
    const onlineProds = (storeData?.products || []).filter(
      (p) => p.showOnline !== false && !hiddenCategoryIds.has(p.categoryId)
    );
    if (onlineProds.length === 0) return visibleCats;
    return visibleCats.filter((c) => onlineProds.some((p) => p.categoryId === c.id));
  }, [storeData?.categories, storeData?.products, hiddenCategoryIds]);

  const liveSearchMatches = useMemo(() => {
    if (searchInput.trim().length < 2 || !storeData?.products?.length) return [];
    return storeData.products
      .filter((p) => {
        if (p.showOnline === false || hiddenCategoryIds.has(p.categoryId)) return false;
        return matchesArabicQuery(
          searchInput,
          p.name,
          p.subtitle,
          p.description,
          p.subCategory,
          p.slug
        );
      })
      .slice(0, 6);
  }, [searchInput, storeData?.products, hiddenCategoryIds]);

  useEffect(() => {
    if (isStaffRoute || !topBarsRef.current) return;
    const el = topBarsRef.current;
    const syncHeight = () => {
      document.documentElement.style.setProperty(
        '--navbar-height',
        `${el.offsetHeight}px`
      );
    };
    syncHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [isStaffRoute, showAnnouncement, cleanAnnouncement, searchOpen, isProductLanding]);

  useEffect(() => {
    if (searchOpen) {
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 80);
      return () => window.clearTimeout(timer);
    }
  }, [searchOpen]);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  if (isStaffRoute) {
    return null;
  }

  const storeName = stripUiEmojis(
    settings?.storeName || 'محمصة حفصة للبن والمكسرات'
  );

  // Clean focused header on product pages with quick shop return + cart access
  if (isProductLanding) {
    return (
      <header className="sticky top-0 z-40 print:hidden bg-[#FAF6F0]/95 backdrop-blur-md border-b border-[#E6DDD0] shadow-subtle">
        <div
          ref={topBarsRef}
          className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-[58px] sm:h-[64px] flex items-center justify-between gap-2"
        >
          <Link href="/" className="inline-flex items-center gap-2.5 shrink-0 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full ring-1 ring-[#D4AF37]/60 bg-[#FFFDF9] shadow-subtle overflow-hidden flex items-center justify-center shrink-0">
              <img
                src="/images/brand/hafsa-sticker-gold.webp"
                alt={storeName}
                width={40}
                height={40}
                className="w-full h-full object-contain"
              />
            </span>
            <span className="font-cairo text-sm sm:text-base font-black text-[#231710] truncate">
              {storeName}
            </span>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-cairo font-extrabold text-[#2F5D46] bg-[#EEF5F0] border border-[#D4E8DA] px-3 py-1.5 rounded-full whitespace-nowrap">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>شحن لكل مصر • دفع عند الاستلام</span>
            </span>

            <Link
              href="/shop"
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-[#FFFDF9] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] font-cairo text-xs font-bold transition"
            >
              <Store className="w-4 h-4 text-[#9A6836]" />
              <span className="hidden sm:inline">المتجر</span>
            </Link>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-control bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] font-cairo text-xs font-extrabold transition cursor-pointer shadow-subtle"
              aria-label="سلة المشتريات"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-black min-w-[20px] h-[20px] px-1 rounded-full bg-[#D4AF37] text-[#231710] flex items-center justify-center leading-none tabular-nums">
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </header>
    );
  }

  const whatsappNumber = formatWhatsAppPhone(settings?.whatsappNumber);
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    `مرحباً ${storeName} (بني مزار)، أود الاستفسار عن الطلبات والمنتجات المتاحة.`
  )}`;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      router.push(`/shop?q=${encodeURIComponent(searchInput.trim())}`);
    } else {
      router.push('/shop');
    }
    setSearchOpen(false);
    setMobileMenuOpen(false);
  };

  const isDarkNavbar = themeConfig?.navbarStyle === 'dark_royal';

  const featuredNavCategory =
    onlineCategories.find(
      (c) =>
        c.id.includes('coffee') ||
        c.name.includes('بن') ||
        c.name.includes('قهوة')
    ) || onlineCategories[0];

  const desktopNavLinks: Array<{
    href: string;
    label: string;
    catId?: string;
    enabled: boolean;
  }> = [
    { href: '/', label: 'الرئيسية', enabled: true },
    { href: '/shop', label: 'المتجر', enabled: true },
    ...(featuredNavCategory
      ? [
          {
            href: `/shop?cat=${featuredNavCategory.id}`,
            label: formatCategoryName(featuredNavCategory.name),
            catId: featuredNavCategory.id,
            enabled: true,
          },
        ]
      : []),
    {
      href: '/build-box',
      label: featureFlags.boxesModuleLabel || 'صمّم بوكسك',
      enabled: featureFlags.enableCustomBoxes,
    },
    {
      href: '/coffee-blender',
      label: featureFlags.blenderModuleLabel || 'توليفة البن',
      enabled: featureFlags.enableCoffeeBlender,
    },
    {
      href: '/#special-offers',
      label: 'العروض',
      enabled: true,
    },
  ].filter((item) => item.enabled);

  const mobileDrawerLinks: Array<{
    href: string;
    label: string;
    enabled: boolean;
  }> = [
    { href: '/', label: 'الرئيسية', enabled: true },
    { href: '/shop', label: 'المتجر وجميع الأصناف', enabled: true },
    { href: '/#special-offers', label: 'العروض والخصومات', enabled: true },
    ...onlineCategories.slice(0, 6).map((cat) => ({
      href: `/shop?cat=${cat.id}`,
      label: formatCategoryName(cat.name),
      enabled: true,
    })),
    {
      href: '/build-box',
      label: featureFlags.boxesModuleLabel || 'صمّم بوكسك',
      enabled: featureFlags.enableCustomBoxes,
    },
    {
      href: '/coffee-blender',
      label: featureFlags.blenderModuleLabel || 'معمل توليفة البن',
      enabled: featureFlags.enableCoffeeBlender,
    },
    { href: '/track', label: 'تتبع حالة الطلب', enabled: true },
    { href: '/about', label: 'عنوان الفرع والتواصل', enabled: true },
  ].filter((item) => item.enabled);

  const checkNavActive = (item: { href: string; catId?: string }) => {
    if (item.href === '/') return pathname === '/';
    if (item.href.startsWith('/#')) return false;
    if (item.catId) {
      return pathname === '/shop' && activeCatParam === item.catId;
    }
    if (item.href === '/shop') {
      return pathname === '/shop' && (!activeCatParam || activeCatParam === 'all');
    }
    return pathname?.startsWith(item.href);
  };

  return (
    <header className="sticky top-0 z-40 print:hidden">
      <div ref={topBarsRef}>
        {/* 1. Calm Luxury Single-Line Announcement Strip (Desktop only — zero edge clipping) */}
        {showAnnouncement && (
          <div className="hidden lg:flex bg-[#231710] text-[#FAF6F0] border-b border-white/10 text-xs h-9 px-6 items-center justify-between gap-4">
            <span className="w-8 shrink-0" aria-hidden="true" />
            <div className="flex-1 flex items-center justify-center overflow-hidden">
              <p className="font-cairo font-semibold text-xs text-[#FAF6F0]/95 inline-flex items-center gap-2 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
                <span className="truncate">
                  {cleanAnnouncement}
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAnnouncementDismissed(true)}
              className="w-8 h-8 flex items-center justify-center text-[#FAF6F0]/70 hover:text-white rounded-lg transition shrink-0 cursor-pointer"
              aria-label="إغلاق شريط الإعلان"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 2. Harmonious Translucent Ivory / Roasted Espresso Header */}
        <div
          className={`transition-colors duration-300 backdrop-blur-md ${
            isDarkNavbar
              ? 'bg-[#231710]/95 text-[#FAF6F0] border-b border-white/10 shadow-sm'
              : 'bg-[#FAF6F0]/95 text-[#231710] border-b border-[#E6DDD0] shadow-subtle'
          }`}
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 min-h-[60px] lg:min-h-[74px] py-2 flex items-center justify-between gap-2 sm:gap-4">
            {/* Mobile Menu Trigger (44×44px) */}
            <div className="flex lg:hidden items-center justify-start">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-control transition cursor-pointer ${
                  isDarkNavbar
                    ? 'text-[#FAF6F0] hover:bg-white/10'
                    : 'text-[#231710] hover:bg-[#F3ECE1]'
                }`}
                aria-label="القائمة"
                aria-expanded={mobileMenuOpen}
              >
                {mobileMenuOpen ? (
                  <X className="w-5 h-5" />
                ) : (
                  <Menu className="w-5 h-5" />
                )}
              </button>
            </div>

            {/* Brand Emblem & Store Name (clean single title, zero explanatory subtitle, never awkwardly clipped) */}
            <Link
              href="/"
              className="inline-flex items-center gap-2 sm:gap-2.5 group py-0.5 flex-1 lg:flex-initial min-w-0 lg:max-w-[320px] xl:max-w-[360px]"
            >
              <span
                className={`w-8 h-8 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-full flex items-center justify-center transition-transform duration-300 group-hover:scale-105 shrink-0 overflow-hidden ${
                  isDarkNavbar
                    ? 'ring-2 ring-[#D4AF37]/60 bg-[#231710]'
                    : 'ring-1 ring-[#D4AF37]/60 bg-[#FFFDF9] shadow-subtle'
                }`}
              >
                <img
                  src="/images/brand/hafsa-sticker-gold.webp"
                  alt={storeName}
                  width={44}
                  height={44}
                  className="w-full h-full object-contain"
                />
              </span>
              <span
                className={`font-cairo text-sm sm:text-base lg:text-[17px] font-black tracking-tight leading-tight ${
                  isDarkNavbar ? 'text-[#FAF6F0]' : 'text-[#231710]'
                }`}
              >
                {storeName}
              </span>
            </Link>

            {/* Clean Single-Line Desktop Navigation */}
            <nav
              aria-label="التنقل الرئيسي"
              className="hidden lg:flex items-center justify-center gap-1 xl:gap-1.5 shrink-0"
            >
              {desktopNavLinks.map((item) => {
                const isActive = checkNavActive(item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`min-h-[40px] inline-flex items-center px-3 xl:px-3.5 py-2 rounded-control text-[13px] xl:text-sm font-cairo whitespace-nowrap transition-all duration-200 ${
                      isDarkNavbar
                        ? isActive
                          ? 'bg-white/15 text-[#D4AF37] font-extrabold'
                          : 'text-[#FAF6F0]/90 hover:text-[#D4AF37] hover:bg-white/10 font-bold'
                        : isActive
                          ? 'bg-[#231710] text-[#FAF6F0] font-extrabold shadow-subtle'
                          : 'text-[#5C493C] hover:text-[#231710] hover:bg-[#F3ECE1] font-bold'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {/* Left Zone: Search + Account/VIP + Cart (All >= 44px on mobile) */}
            <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-control transition cursor-pointer ${
                  isDarkNavbar
                    ? 'text-[#FAF6F0] hover:bg-white/10'
                    : searchOpen
                      ? 'bg-[#F3ECE1] text-[#231710]'
                      : 'text-[#5C493C] hover:text-[#231710] hover:bg-[#F3ECE1]/80'
                }`}
                aria-label="البحث في المتجر"
                title="البحث في المتجر"
              >
                <Search className="w-5 h-5" />
              </button>

              {featureFlags.enableVipWallet && pageContent.enableVipWallet !== false ? (
                <Link
                  href="/vip"
                  className={`hidden sm:inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-control text-xs font-cairo font-bold transition tabular-nums ${
                    isDarkNavbar
                      ? 'bg-white/10 hover:bg-white/20 text-[#FAF6F0]'
                      : 'bg-[#FFFDF9] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0]'
                  }`}
                  title="حساب ومكافآت VIP"
                >
                  <Wallet className="w-4 h-4 text-[#9A6836]" />
                  {activeVipMember ? (
                    <span>
                      {activeVipMember.pointsBalance} {currency}
                    </span>
                  ) : (
                    <span className="hidden xl:inline">محفظة VIP</span>
                  )}
                </Link>
              ) : (
                <Link
                  href="/track"
                  rel="nofollow"
                  className={`hidden sm:inline-flex items-center justify-center min-h-[44px] min-w-[44px] p-2 rounded-control transition ${
                    isDarkNavbar
                      ? 'text-[#FAF6F0] hover:bg-white/10'
                      : 'text-[#5C493C] hover:text-[#231710] hover:bg-[#F3ECE1]'
                  }`}
                  title="تتبع الطلب"
                >
                  <User className="w-5 h-5" />
                </Link>
              )}

              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className={`relative inline-flex items-center justify-center gap-2 min-h-[44px] px-3 sm:px-4 py-2 rounded-control font-cairo text-xs sm:text-[13px] font-extrabold transition-all duration-200 active:scale-[0.98] cursor-pointer shadow-subtle ${
                  isDarkNavbar
                    ? 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
                    : 'bg-[#231710] hover:bg-[#362419] text-[#FAF6F0]'
                }`}
                aria-label="سلة المشتريات"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span
                  className={`text-[11px] font-black min-w-[20px] h-[20px] px-1 rounded-full flex items-center justify-center leading-none tabular-nums ${
                    isDarkNavbar
                      ? 'bg-[#231710] text-[#FAF6F0]'
                      : 'bg-[#D4AF37] text-[#231710]'
                  }`}
                >
                  {cartCount}
                </span>
                <span className="hidden md:inline tabular-nums">
                  {cartSubtotal > 0 ? `${cartSubtotal} ${currency}` : 'السلة'}
                </span>
              </button>
            </div>
          </div>

          {/* Expandable Instant Search Bar */}
          {searchOpen && (
            <div
              className={`storefront-dropdown-enter border-t px-4 py-3 ${
                isDarkNavbar
                  ? 'border-white/10 bg-[#1B120C]'
                  : 'border-[#E6DDD0] bg-[#FFFDF9]/95'
              }`}
            >
              <form
                onSubmit={handleSearchSubmit}
                className="max-w-2xl mx-auto flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="ابحث عن فستق، كاجو، لوز، تمور، قهوة، بوكسات..."
                    aria-label="ابحث عن منتج"
                    className="w-full min-h-[46px] bg-[#FAF6F0] text-[#231710] placeholder-[#7A6859] border border-[#E6DDD0] focus:border-[#C88A4B] focus:bg-white rounded-control py-2.5 pr-10 pl-3 text-sm font-medium focus:outline-none transition"
                  />
                  <Search className="w-4 h-4 text-[#9A6836] absolute right-3.5 top-3.5 pointer-events-none" />
                </div>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2.5 rounded-control bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-sm transition cursor-pointer shrink-0"
                >
                  بحث
                </button>
              </form>

              {/* Live Instant Product Results Preview */}
              {searchInput.trim().length >= 2 && (
                <div className="max-w-2xl mx-auto mt-2.5 rounded-card border border-[#E6DDD0] bg-[#FFFDF9] shadow-card overflow-hidden">
                  {liveSearchMatches.length > 0 ? (
                    <div className="divide-y divide-[#EFE7DB]">
                      {liveSearchMatches.map((prod) => {
                        const lowestPrice =
                          prod.weights?.length
                            ? Math.min(...prod.weights.map((w) => w.price))
                            : typeof prod.unitPrice === 'number' && prod.unitPrice > 0
                              ? prod.unitPrice
                              : 0;
                        return (
                          <Link
                            key={prod.id}
                            href={`/product/${prod.slug || prod.id}`}
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchInput('');
                            }}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[#FAF6F0] transition-colors text-right"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={getSafeImageUrl(prod.image)}
                                alt={prod.name}
                                className="w-11 h-11 rounded-lg object-cover border border-[#E6DDD0] bg-[#F3ECE1] shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-cairo font-extrabold text-xs sm:text-sm text-[#231710] truncate">
                                  {prod.name}
                                </div>
                                {prod.weights?.[0]?.label && (
                                  <div className="text-[11px] text-[#5C493C] truncate">
                                    يبدأ من {prod.weights[0].label}
                                  </div>
                                )}
                              </div>
                            </div>
                            {lowestPrice > 0 && (
                              <span className="font-cairo font-black text-xs sm:text-sm text-[#9A6836] whitespace-nowrap tabular-nums shrink-0">
                                {lowestPrice} {currency}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          router.push(`/shop?q=${encodeURIComponent(searchInput.trim())}`);
                          setSearchOpen(false);
                        }}
                        className="w-full py-2.5 text-center text-xs font-cairo font-extrabold text-[#231710] bg-[#FAF6F0] hover:bg-[#F3ECE1] transition cursor-pointer"
                      >
                        عرض كل النتائج لـ «{searchInput.trim()}» في المتجر
                      </button>
                    </div>
                  ) : (
                    <div className="px-4 py-3 text-xs text-[#5C493C] text-center">
                      لا توجد أصناف مطابقة لـ «{searchInput.trim()}» — جرّب كلمة أخرى مثل فستق، بندق، بن، عسل.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Slide-Down Drawer Menu (z-50 cleanly above bottom nav) */}
      {mobileMenuOpen && (
        <div className="storefront-dropdown-enter lg:hidden relative z-50 border-b border-[#E6DDD0] bg-[#FAF6F0] px-4 pt-3 pb-6 space-y-3 shadow-elevated max-h-[80vh] overflow-y-auto">
          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ابحث عن منتج أو قسم..."
              aria-label="ابحث عن منتج أو قسم"
              className="w-full min-h-[46px] bg-white border border-[#E6DDD0] rounded-control py-2.5 pr-10 pl-3 text-sm text-[#231710] focus:outline-none focus:border-[#C88A4B] transition"
            />
            <Search className="w-4 h-4 text-[#9A6836] absolute right-3.5 top-3.5" />
          </form>

          <div className="divide-y divide-[#EFE7DB] bg-[#FFFDF9] rounded-card border border-[#E6DDD0] px-4">
            {mobileDrawerLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between min-h-[48px] py-2 text-sm font-cairo font-bold text-[#231710] hover:text-[#9A6836] transition"
              >
                <span>{link.label}</span>
              </Link>
            ))}
          </div>

          <div className="pt-1">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackPixelEvent('Contact', {
                  source: 'navbar_mobile_whatsapp',
                  page: pathname || '/',
                })
              }
              className="w-full min-h-[48px] py-2.5 px-4 rounded-control bg-[#2F5D46] hover:bg-[#274E3A] text-white text-sm font-cairo font-extrabold flex items-center justify-center gap-2 transition"
            >
              <span>تواصل مباشر عبر واتساب</span>
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
