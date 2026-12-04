'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Save, X } from 'lucide-react';
import type { FlashPromotion, FlashPromotionItem, Product } from '@/types/store';
import { calculatePromoProfitSafety } from '@/lib/pricing';
import { getSafeImageUrl, stripUiEmojis } from '@/lib/defaults';
import { preventEnterFormSubmit } from '@/lib/form-guards';
import ImageUploadDropzone from '@/components/admin/ImageUploadDropzone';
import { LOCAL_PRODUCT_IMAGES } from '@/features/admin/admin.constants';
import OffersBundleItemsPicker from './OffersBundleItemsPicker';

export interface OffersBundleFormProps {
  products: Product[];
  currency: string;
  canMutate: boolean;
  editingPromo: FlashPromotion | null;
  onCancelEdit: () => void;
  onSavePromo: (promo: FlashPromotion, isEdit: boolean) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

function defaultEndsAtDate(existing?: string): string {
  if (existing) {
    const parsed = new Date(existing);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

export default function OffersBundleForm({
  products,
  currency,
  canMutate,
  editingPromo,
  onCancelEdit,
  onSavePromo,
  showToast,
}: OffersBundleFormProps) {
  const [title, setTitle] = useState(editingPromo?.title || '');
  const [subtitle, setSubtitle] = useState(editingPromo?.subtitle || '');
  const [badgeText, setBadgeText] = useState(editingPromo?.badgeText || editingPromo?.badge || '');
  const [items, setItems] = useState<FlashPromotionItem[]>(editingPromo?.items || []);
  const [packagingCost, setPackagingCost] = useState<number>(editingPromo?.packagingCost ?? 0);
  const [manualCost, setManualCost] = useState<number>(
    editingPromo?.totalRawCost ?? editingPromo?.costPrice ?? 0
  );
  const [manualRetail, setManualRetail] = useState<number>(
    editingPromo?.originalRetailPrice ?? editingPromo?.originalPrice ?? 0
  );
  const [promoPrice, setPromoPrice] = useState<number>(editingPromo?.promoPrice ?? 0);
  const [endsAtDate, setEndsAtDate] = useState<string>(defaultEndsAtDate(editingPromo?.endsAt));
  const [isVipOnly, setIsVipOnly] = useState<boolean>(Boolean(editingPromo?.isVipOnly));
  const [active, setActive] = useState<boolean>(editingPromo ? editingPromo.active !== false : true);
  const [image, setImage] = useState<string>(editingPromo?.image || '/images/products/royal-mix.jpg');
  const bundleSummaryOverride = editingPromo?.bundleItemsSummary || '';

  const hasCatalogItems = items.length > 0;
  const computedItemsCost = useMemo(
    () => items.reduce((sum, it) => sum + (Number(it.unitCost) || 0) * (it.quantity || 1), 0),
    [items]
  );
  const computedItemsRetail = useMemo(
    () => items.reduce((sum, it) => sum + (Number(it.unitRetailPrice) || 0) * (it.quantity || 1), 0),
    [items]
  );

  const effectiveTotalCost = hasCatalogItems
    ? Math.round((computedItemsCost + (Number(packagingCost) || 0)) * 100) / 100
    : Math.max(0, Number(manualCost) || 0);

  const effectiveOriginalPrice = hasCatalogItems
    ? Math.round(computedItemsRetail * 100) / 100
    : Math.max(0, Number(manualRetail) || 0);

  const autoSummary = useMemo(() => {
    if (items.length === 0) return bundleSummaryOverride;
    return items
      .map((it) => `${it.quantity > 1 ? `${it.quantity}× ` : ''}${it.productName} (${it.weightLabel})`)
      .join(' + ');
  }, [items, bundleSummaryOverride]);

  const profitSafety = useMemo(
    () => calculatePromoProfitSafety(effectiveOriginalPrice, effectiveTotalCost, promoPrice, 18),
    [effectiveOriginalPrice, effectiveTotalCost, promoPrice]
  );

  const handleAddItem = (nextItem: FlashPromotionItem, productImage?: string) => {
    const nextItems = [...items, nextItem];
    setItems(nextItems);
    if ((!image || image === '/images/products/royal-mix.jpg') && productImage) {
      setImage(productImage);
    }
    const nextRetail = nextItems.reduce((s, it) => s + it.unitRetailPrice * it.quantity, 0);
    const nextCost =
      nextItems.reduce((s, it) => s + it.unitCost * it.quantity, 0) + (Number(packagingCost) || 0);
    if (!editingPromo || promoPrice <= 0) {
      const safeFloor = Math.ceil(nextCost / (1 - 0.18));
      setPromoPrice(Math.max(safeFloor, Math.round(nextRetail * 0.9)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canMutate) return;
    if (!title.trim()) {
      showToast('يرجى إدخال اسم العرض أو الباقة', 'error');
      return;
    }
    if (!profitSafety.isSafe) {
      showToast('لا يمكن حفظ العرض لأن هامش الربح أقل من 18%', 'error');
      return;
    }
    const endsAtIso = endsAtDate
      ? new Date(`${endsAtDate}T23:59:59`).toISOString()
      : new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    const resolvedBadge =
      badgeText.trim() ||
      (profitSafety.discountAmount > 0 ? `وفّر ${profitSafety.discountAmount} ${currency}` : 'باقة توفير');

    const payload: FlashPromotion = {
      id: editingPromo?.id || `promo-${Date.now()}`,
      title: title.trim(),
      subtitle: subtitle.trim() || autoSummary || 'باقة توفير مجمعة طازجة من محمصة حفصة',
      badge: resolvedBadge,
      badgeText: resolvedBadge,
      items: items.length > 0 ? items : undefined,
      bundleItemsSummary: (bundleSummaryOverride.trim() || autoSummary).trim(),
      packagingCost: Math.max(0, Number(packagingCost) || 0),
      originalPrice: effectiveOriginalPrice,
      originalRetailPrice: effectiveOriginalPrice,
      promoPrice: Number(promoPrice),
      discountedPrice: Number(promoPrice),
      costPrice: effectiveTotalCost,
      totalRawCost: effectiveTotalCost,
      netProfitEgp: profitSafety.netProfit,
      profitMarginPercent: profitSafety.profitMarginPercent,
      minSafeMarginPercent: 18,
      isProfitSafe: profitSafety.isSafe,
      endsAt: endsAtIso,
      active,
      isVipOnly,
      image: image.trim() || '/images/products/royal-mix.jpg',
    };

    await onSavePromo(payload, Boolean(editingPromo));
  };

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={preventEnterFormSubmit}
      className="bg-[#FAF6F0] rounded-2xl p-4 sm:p-5 border border-[#E8E0D5] space-y-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#E8E0D5] pb-3">
        <div>
          <h3 className="font-cairo text-sm font-extrabold text-[#231710]">
            {editingPromo
              ? `تعديل العرض: ${stripUiEmojis(editingPromo.title)}`
              : '+ إنشاء باقة توفير / عرض جديد (من المخزون بحماية 18%)'}
          </h3>
          <p className="text-[11px] text-[#6B5644] mt-0.5">
            اختر أصناف وأوزان حقيقية من المخزون ليتم حساب التكلفة وخصم المخزون تلقائياً عند البيع.
          </p>
        </div>
        {editingPromo && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>إلغاء التعديل</span>
          </button>
        )}
      </div>

      <OffersBundleItemsPicker
        products={products}
        items={items}
        currency={currency}
        canMutate={canMutate}
        onAddItem={handleAddItem}
        onRemoveItem={(idx) => setItems((prev) => prev.filter((_, i) => i !== idx))}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-[11px] font-bold block mb-1">اسم العرض / الباقة *</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: عرض السهرة العائلية الخاص"
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold block mb-1">الشارة المختصرة (اختياري)</label>
          <input
            type="text"
            value={badgeText}
            onChange={(e) => setBadgeText(e.target.value)}
            placeholder="مثال: عرض الأسبوع أو وفّر 50 ج.م"
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="text-[11px] font-bold block mb-1">وصف العرض للعميل</label>
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder={autoSummary || 'وصف قصير وجذاب لمحتويات العرض...'}
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
        <div>
          <label className="text-[11px] font-bold block mb-1">
            {hasCatalogItems ? 'تكلفة التغليف (ج.م)' : 'التكلفة الفعلية'}
          </label>
          <input
            type="number"
            min={0}
            step="any"
            value={hasCatalogItems ? packagingCost : manualCost}
            onChange={(e) =>
              hasCatalogItems
                ? setPackagingCost(Math.max(0, Number(e.target.value) || 0))
                : setManualCost(Math.max(0, Number(e.target.value) || 0))
            }
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold block mb-1">السعر الأصلي ({currency})</label>
          <input
            type="number"
            min={0}
            step="any"
            readOnly={hasCatalogItems}
            value={effectiveOriginalPrice}
            onChange={(e) => setManualRetail(Math.max(0, Number(e.target.value) || 0))}
            className={`w-full border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold ${
              hasCatalogItems ? 'bg-slate-100 text-slate-700' : 'bg-white'
            }`}
          />
        </div>
        <div>
          <label className="text-[11px] font-bold block mb-1 text-[#9A6836]">سعر العرض ({currency}) *</label>
          <input
            type="number"
            min={1}
            step="any"
            required
            value={promoPrice}
            onChange={(e) => setPromoPrice(Number(e.target.value) || 0)}
            className="w-full bg-white border-2 border-[#C88A4B] rounded-xl px-3 py-2 text-xs font-extrabold text-[#231710]"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold block mb-1">تاريخ انتهاء العرض</label>
          <input
            type="date"
            value={endsAtDate}
            onChange={(e) => setEndsAtDate(e.target.value)}
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs font-bold"
          />
        </div>
      </div>

      {/* Live 18% Profit Safety Indicator */}
      <div
        className={`p-3 rounded-xl border text-xs space-y-1 tabular-nums ${
          profitSafety.isSafe
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-red-50 border-red-200 text-red-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
          <span className="flex items-center gap-1.5">
            {profitSafety.isSafe ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>
              {profitSafety.isSafe
                ? 'فحص الأرباح آمن (هامش ≥ 18% — مسموح بنشر العرض)'
                : 'مرفوض: العرض يكسر الحد الأدنى لهامش الربح (18%)'}
            </span>
          </span>
          <span>هامش الربح: {profitSafety.profitMarginPercent}%</span>
        </div>
        <div className="text-[11px] font-medium">
          التكلفة الإجمالية: <strong>{effectiveTotalCost} {currency}</strong> • صافي الربح:{' '}
          <strong>{profitSafety.netProfit} {currency}</strong> • التوفير للعميل:{' '}
          <strong>{profitSafety.discountAmount} {currency}</strong> ({profitSafety.discountPercentage}%)
        </div>
        {!profitSafety.isSafe && profitSafety.suggestedMinPrice > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-bold">{stripUiEmojis(profitSafety.warning || '')}</span>
            <button
              type="button"
              onClick={() => setPromoPrice(profitSafety.suggestedMinPrice)}
              className="bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] px-3 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer transition shrink-0"
            >
              تطبيق السعر الآمن ({profitSafety.suggestedMinPrice} {currency})
            </button>
          </div>
        )}
      </div>

      {/* Image & Flags */}
      <div className="bg-white rounded-xl border border-[#E8E0D5] p-3 space-y-2.5">
        <ImageUploadDropzone currentImage={image} onImageSelected={setImage} label="صورة العرض / الباقة" />
        <div className="flex flex-wrap gap-1.5">
          {LOCAL_PRODUCT_IMAGES.slice(0, 6).map((img) => (
            <button
              key={img.url}
              type="button"
              onClick={() => setImage(img.url)}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                image === img.url ? 'bg-[#231710] text-white border-[#231710]' : 'bg-slate-50 text-slate-800 border-slate-200'
              }`}
            >
              <img src={getSafeImageUrl(img.url)} alt={img.label} className="w-4 h-4 rounded object-cover" />
              <span>{img.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span>العرض مفعّل وظاهر للعملاء</span>
          </label>
          <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
            <input type="checkbox" checked={isVipOnly} onChange={(e) => setIsVipOnly(e.target.checked)} />
            <span>خاص بأعضاء نادي VIP فقط</span>
          </label>
        </div>

        {canMutate && (
          <button
            type="submit"
            disabled={!profitSafety.isSafe}
            className={`min-h-[40px] px-5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
              profitSafety.isSafe
                ? 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710]'
                : 'bg-slate-200 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>{editingPromo ? 'حفظ تعديلات العرض' : '+ اعتماد ونشر العرض'}</span>
          </button>
        )}
      </div>
    </form>
  );
}
