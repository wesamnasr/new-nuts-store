'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  LayoutTemplate,
  Save,
  Search,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { Category, Product, StorePageContent, StoreSettings } from '@/types/store';
import { getResolvedPageContent, getSafeImageUrl } from '@/lib/defaults';
import { productMatchesBarcodeQuery } from '@/lib/pricing';

interface StorefrontCmsWorkspaceProps {
  settings: StoreSettings;
  products: Product[];
  categories: Category[];
  saving?: boolean;
  onUpdateStorePayload: (
    partial: Record<string, unknown>,
    successMessage: string
  ) => Promise<void | boolean>;
}

type CmsSubTab = 'landing' | 'products' | 'checkout';

export default function StorefrontCmsWorkspace({
  settings,
  products,
  categories,
  saving = false,
  onUpdateStorePayload,
}: StorefrontCmsWorkspaceProps) {
  const [subTab, setSubTab] = useState<CmsSubTab>('landing');
  const [prodSearch, setProdSearch] = useState('');
  const [prodCatFilter, setProdCatFilter] = useState('all');

  const resolvedContent = useMemo(() => getResolvedPageContent(settings), [settings]);
  const [pageDraft, setPageDraft] = useState<StorePageContent>(resolvedContent);
  const [announcementText, setAnnouncementText] = useState(settings.announcementText || '');
  const [allowOutOfStockSale, setAllowOutOfStockSale] = useState(
    Boolean(settings.allowOutOfStockSale)
  );
  const [showOutOfStock, setShowOutOfStock] = useState(
    settings.storefrontShowOutOfStock !== false
  );
  const [defaultSort, setDefaultSort] = useState<
    'featured' | 'price_asc' | 'price_desc' | 'newest'
  >(settings.storefrontDefaultSort || 'featured');
  const [minOnlineOrder, setMinOnlineOrder] = useState<number>(
    settings.storefrontMinOnlineOrder ?? 0
  );
  const [freeShipLocal, setFreeShipLocal] = useState<number>(
    settings.freeShippingThreshold ?? 500
  );
  const [freeShipGov, setFreeShipGov] = useState<number>(
    settings.governoratesFreeShippingThreshold ?? 650
  );
  const [checkoutSuccessNote, setCheckoutSuccessNote] = useState<string>(
    settings.storefrontCheckoutSuccessNote || ''
  );

  const lastSyncedSigRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify({
      announcementText: settings.announcementText,
      allowOutOfStockSale: settings.allowOutOfStockSale,
      storefrontShowOutOfStock: settings.storefrontShowOutOfStock,
      storefrontDefaultSort: settings.storefrontDefaultSort,
      storefrontMinOnlineOrder: settings.storefrontMinOnlineOrder,
      freeShippingThreshold: settings.freeShippingThreshold,
      governoratesFreeShippingThreshold: settings.governoratesFreeShippingThreshold,
      storefrontCheckoutSuccessNote: settings.storefrontCheckoutSuccessNote,
      pageContent: settings.pageContent,
    });
    if (sig === lastSyncedSigRef.current) return;
    lastSyncedSigRef.current = sig;
    setPageDraft(resolvedContent);
    setAnnouncementText(settings.announcementText || '');
    setAllowOutOfStockSale(Boolean(settings.allowOutOfStockSale));
    setShowOutOfStock(settings.storefrontShowOutOfStock !== false);
    setDefaultSort(settings.storefrontDefaultSort || 'featured');
    setMinOnlineOrder(settings.storefrontMinOnlineOrder ?? 0);
    setFreeShipLocal(settings.freeShippingThreshold ?? 500);
    setFreeShipGov(settings.governoratesFreeShippingThreshold ?? 650);
    setCheckoutSuccessNote(settings.storefrontCheckoutSuccessNote || '');
  }, [settings, resolvedContent]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodCatFilter !== 'all' && p.categoryId !== prodCatFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.subtitle || '').toLowerCase().includes(q) ||
        productMatchesBarcodeQuery(p, prodSearch)
      );
    });
  }, [products, prodSearch, prodCatFilter]);

  const onlineVisibleCount = useMemo(
    () => products.filter((p) => p.showOnline !== false).length,
    [products]
  );

  const handleSaveLanding = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateStorePayload(
      {
        settings: {
          ...settings,
          announcementText,
          pageContent: pageDraft,
        },
      },
      'تم حفظ إعدادات صفحة الهبوط للمتجر الإلكتروني بنجاح'
    );
  };

  const handleSaveStorefrontShopRules = async () => {
    await onUpdateStorePayload(
      {
        settings: {
          ...settings,
          allowOutOfStockSale,
          storefrontShowOutOfStock: showOutOfStock,
          storefrontDefaultSort: defaultSort,
        },
      },
      'تم حفظ إعدادات عرض المنتجات في المتجر الإلكتروني'
    );
  };

  const handleSaveCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateStorePayload(
      {
        settings: {
          ...settings,
          freeShippingThreshold: Math.max(0, Number(freeShipLocal) || 0),
          governoratesFreeShippingThreshold: Math.max(0, Number(freeShipGov) || 0),
          storefrontMinOnlineOrder: Math.max(0, Number(minOnlineOrder) || 0),
          storefrontCheckoutSuccessNote: checkoutSuccessNote.trim(),
          pageContent: pageDraft,
        },
      },
      'تم حفظ إعدادات صفحة إتمام الطلب والدفع الأونلاين بنجاح'
    );
  };

  const toggleProductOnline = async (prodId: string) => {
    const updated = products.map((p) =>
      p.id === prodId ? { ...p, showOnline: p.showOnline === false ? true : false } : p
    );
    await onUpdateStorePayload({ products: updated }, 'تم تحديث ظهور المنتج على المتجر الأونلاين');
  };

  const toggleProductFeatured = async (prodId: string) => {
    const updated = products.map((p) =>
      p.id === prodId ? { ...p, featured: !p.featured } : p
    );
    await onUpdateStorePayload({ products: updated }, 'تم تحديث تمييز المنتج بالصفحة الرئيسية');
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-cairo font-extrabold text-base text-slate-900">
              إدارة المتجر الإلكتروني (صفحة الهبوط • المنتجات • إتمام الطلب)
            </h2>
            <p className="text-xs text-slate-500">
              تحكم كامل ومباشر في كل ما يراه العميل على الموقع الإلكتروني من مكان واحد.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            target="_blank"
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>معاينة المتجر الآن</span>
          </Link>
        </div>
      </div>

      {/* 3 Sub-Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
        {[
          {
            id: 'landing' as const,
            label: '١. صفحة الهبوط (الرئيسية)',
            icon: <LayoutTemplate className="w-4 h-4" />,
          },
          {
            id: 'products' as const,
            label: `٢. صفحة المنتجات (${onlineVisibleCount}/${products.length} ظاهر)`,
            icon: <ShoppingBag className="w-4 h-4" />,
          },
          {
            id: 'checkout' as const,
            label: '٣. صفحة إتمام الطلب والدفع',
            icon: <CreditCard className="w-4 h-4" />,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              subTab === tab.id
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: LANDING PAGE */}
      {subTab === 'landing' && (
        <form
          onSubmit={handleSaveLanding}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5"
        >
          <div className="space-y-3">
            <h3 className="font-cairo font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">
              شريط الإعلان العلوي والواجهة الرئيسية (Hero)
            </h3>

            <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <span className="text-xs font-bold text-slate-800">إظهار شريط الإعلان العلوي المتحرك</span>
              <input
                type="checkbox"
                checked={pageDraft.showAnnouncementBar}
                onChange={(e) =>
                  setPageDraft({ ...pageDraft, showAnnouncementBar: e.target.checked })
                }
                className="w-4 h-4 accent-blue-700"
              />
            </label>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                نص شريط الإعلان العلوي
              </label>
              <input
                type="text"
                value={announcementText}
                onChange={(e) => setAnnouncementText(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">بداية العنوان الرئيسي</label>
                <input
                  type="text"
                  value={pageDraft.heroTitlePrefix}
                  onChange={(e) =>
                    setPageDraft({ ...pageDraft, heroTitlePrefix: e.target.value })
                  }
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">الكلمة المميزة في العنوان</label>
                <input
                  type="text"
                  value={pageDraft.heroTitleHighlight}
                  onChange={(e) =>
                    setPageDraft({ ...pageDraft, heroTitleHighlight: e.target.value })
                  }
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">تكملة العنوان</label>
                <input
                  type="text"
                  value={pageDraft.heroTitleSuffix}
                  onChange={(e) =>
                    setPageDraft({ ...pageDraft, heroTitleSuffix: e.target.value })
                  }
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                الوصف التسويقي تحت العنوان الرئيسي
              </label>
              <textarea
                rows={2}
                value={pageDraft.heroDescription}
                onChange={(e) =>
                  setPageDraft({ ...pageDraft, heroDescription: e.target.value })
                }
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">نص الزر الرئيسي (CTA)</label>
                <input
                  type="text"
                  value={pageDraft.heroPrimaryCtaText}
                  onChange={(e) =>
                    setPageDraft({ ...pageDraft, heroPrimaryCtaText: e.target.value })
                  }
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">رابط صورة البانر الرئيسي</label>
                <input
                  type="text"
                  dir="ltr"
                  value={pageDraft.heroImage}
                  onChange={(e) => setPageDraft({ ...pageDraft, heroImage: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Section Visibility Switches */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <h3 className="font-cairo font-bold text-sm text-slate-900">
              الأقسام الظاهرة والمخفية في صفحة الهبوط
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {[
                { key: 'showFlashDealsSection' as const, label: 'قسم العروض الخاطفة والخصومات' },
                { key: 'showCustomBoxBanner' as const, label: 'بانر صمّم بوكسك المخصص' },
                { key: 'showMixedBoxesSection' as const, label: 'قسم البوكسات الجاهزة والهدايا' },
                { key: 'showCoffeeBlenderBanner' as const, label: 'بانر معمل توليفات البن' },
                { key: 'showCouponsSection' as const, label: 'قسم كوبونات الخصم' },
                { key: 'showTrustSection' as const, label: 'قسم لماذا تختارنا وضمان الجودة' },
                { key: 'showFloatingWhatsapp' as const, label: 'زر الواتساب العائم للعملاء' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
                >
                  <span className="text-xs font-bold text-slate-800">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={pageDraft[item.key] !== false}
                    onChange={(e) =>
                      setPageDraft({ ...pageDraft, [item.key]: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-700 shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ إعدادات صفحة الهبوط'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: STOREFRONT PRODUCTS */}
      {subTab === 'products' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h3 className="font-cairo font-bold text-sm text-slate-900">
              قواعد عرض المنتجات والطلب على المتجر الإلكتروني
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">السماح بالبيع بدون توفر كمية</div>
                  <div className="text-[11px] text-slate-500">يسمح بالطلب أونلاين والكاشير حتى لو الرصيد صفر</div>
                </div>
                <input
                  type="checkbox"
                  checked={allowOutOfStockSale}
                  onChange={(e) => setAllowOutOfStockSale(e.target.checked)}
                  className="w-4 h-4 accent-blue-700 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">إظهار الأصناف النافدة في المتجر</div>
                  <div className="text-[11px] text-slate-500">إبقاؤها ظاهرة مع شارة «نفد المخزون» بدلاً من إخفائها</div>
                </div>
                <input
                  type="checkbox"
                  checked={showOutOfStock}
                  onChange={(e) => setShowOutOfStock(e.target.checked)}
                  className="w-4 h-4 accent-blue-700 shrink-0"
                />
              </label>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  الترتيب الافتراضي للمنتجات بالمتجر
                </label>
                <select
                  value={defaultSort}
                  onChange={(e) =>
                    setDefaultSort(
                      e.target.value as 'featured' | 'price_asc' | 'price_desc' | 'newest'
                    )
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="featured">الأكثر مبيعاً والمميزة أولاً</option>
                  <option value="price_asc">السعر: من الأقل للأعلى</option>
                  <option value="price_desc">السعر: من الأعلى للأقل</option>
                  <option value="newest">الأحدث إضافة</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveStorefrontShopRules}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ قواعد عرض المنتجات</span>
              </button>
            </div>
          </div>

          {/* Quick Online Visibility Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="ابحث عن منتج لإظهاره أو إخفائه أو تمييزه بالمتجر..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pr-9 pl-3 py-2 text-xs font-medium outline-none focus:border-blue-600"
                />
              </div>
              <select
                value={prodCatFilter}
                onChange={(e) => setProdCatFilter(e.target.value)}
                className="min-h-[38px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold"
              >
                <option value="all">كل الأقسام ({products.length})</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {filteredProducts.map((p) => {
                const visible = p.showOnline !== false;
                return (
                  <div
                    key={p.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={getSafeImageUrl(p.image)}
                        alt={p.name}
                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{p.name}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          السعر: {p.pricePerKg || p.weights?.[0]?.price || 0} ج.م • المخزون:{' '}
                          {p.stockKg ?? 0}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleProductOnline(p.id)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer transition ${
                          visible
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{visible ? 'ظاهر أونلاين' : 'مخفي أونلاين'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleProductFeatured(p.id)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border cursor-pointer transition ${
                          p.featured
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${p.featured ? 'fill-amber-500 text-amber-500' : ''}`} />
                        <span>{p.featured ? 'مميز بالرئيسية' : 'تمييز'}</span>
                      </button>

                      <Link
                        href={`/product/${p.slug}`}
                        target="_blank"
                        className="p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200"
                        title="فتح صفحة المنتج"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CHECKOUT & ONLINE PAYMENTS */}
      {subTab === 'checkout' && (
        <form
          onSubmit={handleSaveCheckout}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                عنوان صفحة إتمام الطلب
              </label>
              <input
                type="text"
                value={pageDraft.checkoutPageTitle}
                onChange={(e) =>
                  setPageDraft({ ...pageDraft, checkoutPageTitle: e.target.value })
                }
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                وصف صفحة إتمام الطلب
              </label>
              <input
                type="text"
                value={pageDraft.checkoutPageDesc}
                onChange={(e) =>
                  setPageDraft({ ...pageDraft, checkoutPageDesc: e.target.value })
                }
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <h3 className="font-cairo font-bold text-sm text-slate-900">
              وسائل الدفع المفعّلة للعملاء أونلاين
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[
                { key: 'enableCod' as const, label: 'الدفع نقداً عند الاستلام' },
                { key: 'enableInstapay' as const, label: 'التحويل عبر إنستا باي' },
                { key: 'enableVodafoneCash' as const, label: 'محفظة فودافون كاش' },
                { key: 'enableVipWallet' as const, label: 'الدفع من محفظة VIP' },
              ].map((pm) => (
                <label
                  key={pm.key}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
                >
                  <span className="text-xs font-bold text-slate-800">{pm.label}</span>
                  <input
                    type="checkbox"
                    checked={pageDraft[pm.key] !== false}
                    onChange={(e) =>
                      setPageDraft({ ...pageDraft, [pm.key]: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-700"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                الحد الأدنى للطلب الأونلاين (ج.م — 0 بدون حد)
              </label>
              <input
                type="number"
                min={0}
                value={minOnlineOrder}
                onChange={(e) => setMinOnlineOrder(Number(e.target.value) || 0)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                حد الشحن المجاني داخل المدينة (ج.م)
              </label>
              <input
                type="number"
                min={0}
                value={freeShipLocal}
                onChange={(e) => setFreeShipLocal(Number(e.target.value) || 0)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                حد الشحن المجاني للمحافظات (ج.م)
              </label>
              <input
                type="number"
                min={0}
                value={freeShipGov}
                onChange={(e) => setFreeShipGov(Number(e.target.value) || 0)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              رسالة تأكيد إضافية تظهر للعميل بعد إتمام الطلب
            </label>
            <textarea
              rows={2}
              value={checkoutSuccessNote}
              onChange={(e) => setCheckoutSuccessNote(e.target.value)}
              placeholder="مثال: سنتواصل معك هاتفياً خلال ١٥ دقيقة لتأكيد موعد التوصيل..."
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ إعدادات صفحة إتمام الطلب'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
