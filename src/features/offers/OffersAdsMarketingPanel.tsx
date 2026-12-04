'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Megaphone,
  Printer,
  QrCode,
  Receipt,
  Save,
  Search,
} from 'lucide-react';
import type { Product, StoreSettings } from '@/types/store';
import { useStore } from '@/context/StoreContext';
import { getResolvedReceiptConfig } from '@/lib/defaults';
import { preventEnterFormSubmit } from '@/lib/form-guards';
import ProductAdStudioEditor from '@/modules/catalog/ProductAdStudioEditor';

interface OffersAdsMarketingPanelProps {
  settings: StoreSettings;
  products: Product[];
  canMutate: boolean;
  saving: boolean;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
}

export default function OffersAdsMarketingPanel({
  settings,
  products,
  canMutate,
  saving,
  updateStorePayload,
}: OffersAdsMarketingPanelProps) {
  const { pixelEvents } = useStore();

  // 1. Product Ad Studio Selection & Draft
  const [prodSearch, setProdSearch] = useState('');
  const [selectedProdId, setSelectedProdId] = useState<string>(() => products[0]?.id || '');
  const [adDraft, setAdDraft] = useState<Product | null>(() => products[0] || null);

  const configuredAdProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          Boolean(p.videoUrl) ||
          Boolean(p.adHeadline) ||
          (p.adHighlights && p.adHighlights.length > 0) ||
          (p.proofImages && p.proofImages.length > 0)
      ),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.slug || '').toLowerCase().includes(q)
    );
  }, [products, prodSearch]);

  const handleSelectAdProduct = (prodId: string) => {
    setSelectedProdId(prodId);
    const found = products.find((p) => p.id === prodId) || null;
    setAdDraft(found ? { ...found } : null);
  };

  useEffect(() => {
    if (!selectedProdId && products.length > 0) {
      setSelectedProdId(products[0].id);
      setAdDraft({ ...products[0] });
    }
  }, [products, selectedProdId]);

  const handleSaveProductAd = async () => {
    if (!adDraft || !canMutate) return;
    const nextProducts = products.map((p) => (p.id === adDraft.id ? adDraft : p));
    await updateStorePayload(
      { products: nextProducts },
      `تم حفظ إعدادات الإعلان الممول لـ «${adDraft.name}» بنجاح`
    );
  };

  // 2. Pixels & Receipt Promo Line State
  const resolvedReceipt = useMemo(() => getResolvedReceiptConfig(settings), [settings]);
  const [metaPixel, setMetaPixel] = useState(settings.metaPixelId || '');
  const [metaCapiToken, setMetaCapiToken] = useState(settings.metaCapiAccessToken || '');
  const [metaCapiTestCode, setMetaCapiTestCode] = useState(settings.metaCapiTestEventCode || '');
  const [tiktokPixel, setTiktokPixel] = useState(settings.tiktokPixelId || '');
  const [showPromoLine, setShowPromoLine] = useState<boolean>(resolvedReceipt.showPromoLine);
  const [promoLine, setPromoLine] = useState<string>(resolvedReceipt.promoLine);

  useEffect(() => {
    setMetaPixel(settings.metaPixelId || '');
    setMetaCapiToken(settings.metaCapiAccessToken || '');
    setMetaCapiTestCode(settings.metaCapiTestEventCode || '');
    setTiktokPixel(settings.tiktokPixelId || '');
    setShowPromoLine(resolvedReceipt.showPromoLine);
    setPromoLine(resolvedReceipt.promoLine);
  }, [settings, resolvedReceipt]);

  const handleSavePixelsAndReceiptPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canMutate) return;
    await updateStorePayload(
      {
        settings: {
          ...settings,
          metaPixelId: metaPixel.trim(),
          metaCapiAccessToken: metaCapiToken.trim(),
          metaCapiTestEventCode: metaCapiTestCode.trim(),
          tiktokPixelId: tiktokPixel.trim(),
          receiptConfig: {
            ...resolvedReceipt,
            showPromoLine,
            promoLine: promoLine.trim(),
          },
        },
      },
      'تم حفظ إعدادات بيكسل الإعلانات والسطر الدعائي للفاتورة بنجاح'
    );
  };

  return (
    <div className="space-y-5">
      {/* 1. Product Funded Ads Studio */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-cairo text-sm font-extrabold text-[#231710] flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-[#15803D]" />
              <span>استوديو صفحات الهبوط والإعلانات الممولة للمنتجات</span>
            </h3>
            <p className="text-[11px] text-[#6B5644] mt-0.5">
              اختر أي منتج لتجهيز رابط الإعلان المباشر، فيديو المشهور، العنوان التسويقي، وصور تجارب العملاء.
            </p>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
            منتجات مجهزة للإعلان: {configuredAdProducts.length}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={prodSearch}
              onChange={(e) => setProdSearch(e.target.value)}
              placeholder="ابحث عن منتج لتجهيز إعلانه..."
              className="w-full min-h-[38px] bg-slate-50 border border-slate-300 rounded-xl pr-9 pl-3 py-1.5 text-xs font-medium"
            />
          </div>
          <select
            value={selectedProdId}
            onChange={(e) => handleSelectAdProduct(e.target.value)}
            className="md:col-span-5 min-h-[38px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold"
          >
            {filteredProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {canMutate && (
            <button
              type="button"
              disabled={saving || !adDraft}
              onClick={() => void handleSaveProductAd()}
              className="md:col-span-2 min-h-[38px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-extrabold text-xs px-4 py-2 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>حفظ الإعلان</span>
            </button>
          )}
        </div>

        {configuredAdProducts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#6B5644]">اختيار سريع (مجهزة مسبقاً):</span>
            {configuredAdProducts.slice(0, 8).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectAdProduct(p.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                  selectedProdId === p.id
                    ? 'bg-[#15803D] text-white border-[#15803D]'
                    : 'bg-emerald-50/70 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}

        {adDraft && (
          <ProductAdStudioEditor
            key={adDraft.id}
            product={adDraft}
            onChange={(patch) => setAdDraft((prev) => (prev ? { ...prev, ...patch } : prev))}
          />
        )}
      </div>

      {/* 2. Pixels & Receipt Promotional Line */}
      <form
        onSubmit={handleSavePixelsAndReceiptPromo}
        onKeyDown={preventEnterFormSubmit}
        className="bg-white rounded-2xl border border-[#E8E0D5] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-cairo text-sm font-extrabold text-[#231710] flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-blue-700" />
              <span>بيكسل تتبع الإعلانات (Meta Pixel / CAPI / TikTok) وسطر الفاتورة الدعائي</span>
            </h3>
            <p className="text-[11px] text-[#6B5644] mt-0.5">
              اربط حسابات الإعلانات لقياس التحويلات، وحدّد الرسالة الدعائية المطبوعة أسفل الفاتورة الحرارية.
            </p>
          </div>
          <span className="text-xs text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full tabular-nums">
            أحداث التتبع بالجلسة: {pixelEvents.length}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 tabular-nums">
          <div>
            <label className="text-xs font-extrabold block mb-1">معرّف Meta Pixel (فيسبوك وإنستجرام):</label>
            <input
              type="text"
              dir="ltr"
              value={metaPixel}
              onChange={(e) => setMetaPixel(e.target.value)}
              placeholder="123456789012345"
              className="w-full bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-mono outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-extrabold block mb-1">رمز Meta Conversions API (تتبع السيرفر CAPI):</label>
            <input
              type="password"
              dir="ltr"
              value={metaCapiToken}
              onChange={(e) => setMetaCapiToken(e.target.value)}
              placeholder="EAA..."
              className="w-full bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-mono outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1 text-[#231710]">كود اختبار Meta CAPI (اختياري):</label>
            <input
              type="text"
              dir="ltr"
              value={metaCapiTestCode}
              onChange={(e) => setMetaCapiTestCode(e.target.value)}
              placeholder="TEST12345 (اتركه فارغاً وقت الإعلان)"
              className="w-full bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-mono outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1 text-[#231710]">معرّف بيكسل تيك توك للإعلانات:</label>
            <input
              type="text"
              dir="ltr"
              value={tiktokPixel}
              onChange={(e) => setTiktokPixel(e.target.value)}
              placeholder="CXXXXXXXXXXXX"
              className="w-full bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-mono outline-none"
            />
          </div>
        </div>

        {/* Thermal Receipt Promotional Line */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#231710] flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-[#9A6836]" />
              <span>سطر الرسالة الترويجية أسفل الفاتورة الحرارية</span>
            </span>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={showPromoLine}
                onChange={(e) => setShowPromoLine(e.target.checked)}
                className="w-4 h-4 accent-[#231710]"
              />
              <span>إظهار السطر الترويجي على الإيصال</span>
            </label>
          </div>
          <input
            type="text"
            value={promoLine}
            onChange={(e) => setPromoLine(e.target.value)}
            placeholder="اطلب أونلاين من hafsahnuts.com وخد 5% كاش باك في محفظتك!"
            className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold outline-none"
          />
        </div>

        {canMutate && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ إعدادات التسويق والفاتورة'}</span>
            </button>
          </div>
        )}
      </form>

      {/* 3. Printable Physical Store QR Codes */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-cairo text-sm font-extrabold text-[#231710]">
              لوحات الـ QR الدعائية المعتمدة للفرع والأكياس
            </h3>
            <p className="text-[11px] text-[#6B5644] mt-0.5">
              لجذب عملاء الفرع إلى محفظة VIP ومعمل توليفة البن والطلب الأونلاين.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-[#231710] hover:bg-[#3A271C] text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>طباعة لوحات الـ QR الثلاث</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              title: '١. ستاند رخامة الكاشير',
              subtitle: 'امسح الكود وسجّل رقمك في نادي حفصة VIP وابدأ جمع كاش باك فوراً',
              route: '/vip',
              codeLabel: 'HAFSA-QR-VIP-CLUB',
            },
            {
              title: '٢. بجوار صوامع البن وركن القهوة',
              subtitle: 'صمّم توليفة قهوتك الخاصة على موبايلك أو اطلب من بار القهوة',
              route: '/coffee-blender',
              codeLabel: 'HAFSA-QR-COFFEE-BAR',
            },
            {
              title: '٣. مطبوع على أكياس وبوكسات حفصة',
              subtitle: 'اطلب من البيت ليصلك في بني مزار خلال ٣٠ دقيقة وشحن لكل مصر',
              route: '/',
              codeLabel: 'HAFSA-QR-BAG-OFFICIAL',
            },
          ].map((qr) => (
            <div
              key={qr.codeLabel}
              className="bg-[#FAF6F0] text-[#231710] rounded-2xl p-5 border border-[#E8E0D5] text-center space-y-3"
            >
              <span className="text-[11px] font-bold text-[#9A6836] block">
                {settings.storeName || 'محمصة حفصة للبن والمكسرات'} • {settings.cityName || 'بني مزار'}
              </span>
              <h4 className="font-cairo text-sm font-bold text-[#231710]">{qr.title}</h4>
              <div className="bg-white border border-[#E8E0D5] p-4 rounded-2xl w-32 h-32 mx-auto flex flex-col items-center justify-center">
                <QrCode className="w-16 h-16 text-[#231710]" />
                <span className="text-[10px] font-mono font-bold text-[#231710] mt-1">
                  {qr.codeLabel}
                </span>
              </div>
              <p className="text-[11px] text-[#6B5644] leading-relaxed">{qr.subtitle}</p>
              <div className="text-[11px] font-mono text-[#9A6836] break-all" dir="ltr">
                {`https://hafsahnuts.com${qr.route}`}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
