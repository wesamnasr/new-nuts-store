'use client';

import React, { useMemo, useState } from 'react';
import { Calendar, Edit3, Eye, EyeOff, Package, Trash2 } from 'lucide-react';
import type { FlashPromotion, Product } from '@/types/store';
import { getSafeImageUrl, stripUiEmojis } from '@/lib/defaults';
import OffersBundleForm from './OffersBundleForm';

interface OffersBundlesPanelProps {
  promotions: FlashPromotion[];
  products: Product[];
  currency: string;
  canMutate: boolean;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function OffersBundlesPanel({
  promotions,
  products,
  currency,
  canMutate,
  updateStorePayload,
  showToast,
}: OffersBundlesPanelProps) {
  const [editingPromo, setEditingPromo] = useState<FlashPromotion | null>(null);
  const [formResetKey, setFormResetKey] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'expired'>('all');

  const filteredPromos = useMemo(() => {
    const now = Date.now();
    return promotions.filter((p) => {
      const isExpired = Boolean(p.endsAt && new Date(p.endsAt).getTime() < now);
      if (statusFilter === 'active') return p.active !== false && !isExpired;
      if (statusFilter === 'paused') return p.active === false;
      if (statusFilter === 'expired') return isExpired;
      return true;
    });
  }, [promotions, statusFilter]);

  const handleSavePromo = async (promo: FlashPromotion, isEdit: boolean) => {
    const nextList = isEdit
      ? promotions.map((p) => (p.id === promo.id ? promo : p))
      : [promo, ...promotions];
    const ok = await updateStorePayload(
      { promotions: nextList, flashPromotions: nextList },
      isEdit
        ? 'تم حفظ تعديلات باقة التوفير بنجاح'
        : 'تم اعتماد ونشر عرض الباقة بعد اجتياز فحص هامش الربح الآمن (١٨٪)'
    );
    if (ok) {
      setEditingPromo(null);
      setFormResetKey((k) => k + 1);
    }
  };

  const handleToggleActive = async (promo: FlashPromotion) => {
    const nextActive = promo.active === false;
    const nextList = promotions.map((p) => (p.id === promo.id ? { ...p, active: nextActive } : p));
    await updateStorePayload(
      { promotions: nextList, flashPromotions: nextList },
      nextActive ? `تم تفعيل عرض «${stripUiEmojis(promo.title)}»` : `تم إيقاف عرض «${stripUiEmojis(promo.title)}» مؤقتاً`
    );
  };

  const handleDeletePromo = async (promo: FlashPromotion) => {
    const nextList = promotions.filter((p) => p.id !== promo.id);
    if (editingPromo?.id === promo.id) setEditingPromo(null);
    await updateStorePayload(
      { promotions: nextList, flashPromotions: nextList },
      `تم حذف العرض «${stripUiEmojis(promo.title)}»`
    );
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <div className="xl:col-span-7">
        <OffersBundleForm
          key={editingPromo ? `edit-${editingPromo.id}` : `new-${formResetKey}`}
          products={products}
          currency={currency}
          canMutate={canMutate}
          editingPromo={editingPromo}
          onCancelEdit={() => setEditingPromo(null)}
          onSavePromo={handleSavePromo}
          showToast={showToast}
        />
      </div>

      <div className="xl:col-span-5 bg-white rounded-2xl border border-[#E8E0D5] p-4 space-y-3 h-fit">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <h3 className="font-cairo text-sm font-extrabold text-[#231710]">
            باقات التوفير والعروض ({filteredPromos.length} من {promotions.length})
          </h3>
          <div className="flex items-center gap-1">
            {([
              { id: 'all', label: 'الكل' },
              { id: 'active', label: 'نشط' },
              { id: 'paused', label: 'متوقف' },
              { id: 'expired', label: 'منتهي' },
            ] as const).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                  statusFilter === f.id
                    ? 'bg-[#231710] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredPromos.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 font-bold">
            لا توجد عروض مطابقة حالياً
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[640px] overflow-y-auto pl-0.5">
            {filteredPromos.map((p) => {
              const origPrice = p.originalRetailPrice ?? p.originalPrice;
              const rawCost = p.totalRawCost ?? p.costPrice;
              const isExpired = Boolean(p.endsAt && new Date(p.endsAt).getTime() < Date.now());
              const isPaused = p.active === false;
              const isEditingThis = editingPromo?.id === p.id;
              return (
                <div
                  key={p.id}
                  className={`p-3 rounded-xl border transition space-y-2 text-xs ${
                    isEditingThis
                      ? 'bg-amber-50/70 border-[#C88A4B]'
                      : isPaused || isExpired
                        ? 'bg-slate-50 border-slate-200 opacity-85'
                        : 'bg-[#FAF6F0] border-[#E8E0D5]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <img
                        src={getSafeImageUrl(p.image)}
                        alt={stripUiEmojis(p.title)}
                        className="w-12 h-12 rounded-xl object-cover border border-[#E8E0D5] shrink-0"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-extrabold text-[#231710] truncate">
                            {stripUiEmojis(p.title)}
                          </span>
                          {isPaused ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                              متوقف
                            </span>
                          ) : isExpired ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                              منتهي
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              نشط
                            </span>
                          )}
                          {p.isVipOnly && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                              VIP فقط
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-emerald-800 font-bold tabular-nums">
                          سعر العرض: {p.promoPrice} {currency}
                          {typeof origPrice === 'number' && origPrice > 0 ? ` • بدلاً من ${origPrice} ${currency}` : ''}
                        </div>
                        <div className="text-[11px] text-[#6B5644] tabular-nums flex flex-wrap items-center gap-2">
                          {typeof rawCost === 'number' && rawCost > 0 && (
                            <span>التكلفة: {rawCost} {currency}</span>
                          )}
                          {typeof p.profitMarginPercent === 'number' && (
                            <span className="font-bold text-emerald-700">الهامش: {p.profitMarginPercent}%</span>
                          )}
                          {p.endsAt && (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Calendar className="w-3 h-3" />
                              {new Date(p.endsAt).toLocaleDateString('ar-EG')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {canMutate && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingPromo(p)}
                          title="تعديل العرض"
                          className="p-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-slate-200 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(p)}
                          title={isPaused ? 'تفعيل العرض' : 'إيقاف مؤقت'}
                          className="p-1.5 rounded-lg bg-white hover:bg-amber-50 text-amber-800 border border-slate-200 cursor-pointer"
                        >
                          {isPaused ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePromo(p)}
                          title="حذف العرض"
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {Array.isArray(p.items) && p.items.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1 border-t border-[#E8E0D5]/70">
                      {p.items.map((it, idx) => (
                        <span
                          key={`${it.productId}-${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#E8E0D5] text-[10px] font-bold text-[#231710]"
                        >
                          <Package className="w-2.5 h-2.5 text-[#9A6836]" />
                          {it.quantity}× {it.productName} ({it.weightLabel})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
