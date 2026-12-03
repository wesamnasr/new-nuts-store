'use client';

import React from 'react';
import Link from 'next/link';
import { Copy, Edit3, ExternalLink, Star } from 'lucide-react';
import SlideOverDrawer from '@/components/ui/SlideOverDrawer';
import type { AdminRole, Category, Product } from '@/types/store';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import {
  getAllProductBarcodes,
  getProductStockUnitLabel,
  isUnitProduct,
  normalizeBarcodeScanInput,
} from '@/lib/pricing';

interface AdminProductDetailDrawerProps {
  detailProd: Product | null;
  categories: Category[];
  currencySymbol: string;
  isFullAdmin: boolean;
  currentRole: AdminRole;
  onClose: () => void;
  onEdit: (prod: Product) => void;
  onDuplicate: (prod: Product) => void;
  onToggleStock: (prodId: string) => void;
  onToggleShowOnline: (prodId: string) => void;
  onToggleShowInPos: (prodId: string) => void;
  onToggleFeatured: (prodId: string) => void;
}

export default function AdminProductDetailDrawer({
  detailProd,
  categories,
  currencySymbol,
  isFullAdmin,
  currentRole,
  onClose,
  onEdit,
  onDuplicate,
  onToggleStock,
  onToggleShowOnline,
  onToggleShowInPos,
  onToggleFeatured,
}: AdminProductDetailDrawerProps) {
  if (!detailProd) return null;

  const dCat = formatCategoryName(
    categories.find((c) => c.id === detailProd.categoryId)?.name || detailProd.categoryId
  );
  const dUnit = isUnitProduct(detailProd);
  const dStockUnit = getProductStockUnitLabel(detailProd);
  const dRetail = dUnit
    ? detailProd.unitPrice ?? detailProd.weights[0]?.price ?? detailProd.pricePerKg ?? 0
    : typeof detailProd.pricePerKg === 'number' && detailProd.pricePerKg > 0
      ? detailProd.pricePerKg
      : detailProd.weights[0]?.price || 0;
  const storedRawCost = dUnit
    ? detailProd.unitCost ?? detailProd.costPerKg
    : detailProd.costPerKg;
  const dRawCost =
    typeof storedRawCost === 'number' && Number.isFinite(storedRawCost) && storedRawCost >= 0
      ? storedRawCost
      : Math.round(dRetail * 0.78 * 100) / 100;
  const dPack = typeof detailProd.packagingCost === 'number' ? detailProd.packagingCost : 0;
  const dProfit = Math.round((dRetail - (dRawCost + dPack)) * 100) / 100;
  const dMargin = dRetail > 0 ? Math.round((dProfit / dRetail) * 1000) / 10 : 0;

  return (
    <SlideOverDrawer
      open={Boolean(detailProd)}
      onClose={onClose}
      title={detailProd.name}
      subtitle={`${dCat} • ${detailProd.origin || 'محمصة حفصة'}`}
    >
      <div className="space-y-4 text-xs">
        <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
          <img
            src={getSafeImageUrl(detailProd.image)}
            alt={detailProd.name}
            className="w-20 h-20 rounded-xl object-cover border border-slate-200 shrink-0"
          />
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="font-extrabold text-sm text-slate-900">{detailProd.name}</div>
            <div className="flex flex-wrap gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-bold text-slate-700">
                {dUnit ? `بيع بالقطعة (${dStockUnit})` : 'بيع بالوزن'}
              </span>
              {detailProd.barcode && (
                <span dir="ltr" className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-mono font-bold text-emerald-800">
                  {detailProd.barcode}
                </span>
              )}
              {getAllProductBarcodes(detailProd)
                .filter((bc) => bc !== normalizeBarcodeScanInput(detailProd.barcode || '').trim())
                .map((extraBc) => (
                  <span
                    key={extraBc}
                    dir="ltr"
                    className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 font-mono font-bold text-blue-800"
                    title="باركود إضافي لنفس الصنف"
                  >
                    {extraBc}
                  </span>
                ))}
              {typeof detailProd.pluCode === 'number' && (
                <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 font-mono font-bold text-amber-900">
                  PLU #{detailProd.pluCode}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Stock & Channels Quick Controls */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
          <div className="font-bold text-slate-900">المخزون وقنوات الظهور</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">المخزون المتاح</div>
              <div className="font-black text-base text-slate-900 tabular-nums mt-0.5">
                {detailProd.stockKg ?? 0} {dStockUnit}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-slate-500">التقييم والسعرات</div>
              <div className="font-bold text-slate-900 mt-0.5 flex items-center gap-1">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>{detailProd.rating || 5} ({detailProd.reviewsCount || 0})</span>
                <span>• {detailProd.caloriesPer100g || 0} سعرة</span>
              </div>
            </div>
          </div>

          {isFullAdmin && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => onToggleStock(detailProd.id)}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-pointer"
              >
                {detailProd.inStock && (detailProd.stockKg ?? 0) > 0
                  ? 'تعيين كنافد'
                  : 'إعادة التوفير (إضافة كمية)'}
              </button>
              <button
                type="button"
                onClick={() => onToggleShowOnline(detailProd.id)}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200 cursor-pointer"
              >
                أونلاين: {detailProd.showOnline !== false ? 'مفعّل' : 'مخفي'}
              </button>
              <button
                type="button"
                onClick={() => onToggleShowInPos(detailProd.id)}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200 cursor-pointer"
              >
                الكاشير: {detailProd.showInPos !== false ? 'مفعّل' : 'مخفي'}
              </button>
              <button
                type="button"
                onClick={() => onToggleFeatured(detailProd.id)}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200 cursor-pointer"
              >
                {detailProd.featured ? 'مميز بالرئيسية ✓' : 'تمييز بالرئيسية'}
              </button>
            </div>
          )}
        </div>

        {/* Weights & Prices */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
          <div className="font-bold text-slate-900">الأوزان والأسعار</div>
          <div className="grid grid-cols-2 gap-1.5">
            {detailProd.weights.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200"
              >
                <span className="font-bold text-slate-800">{w.label}</span>
                <span className="font-black text-emerald-700 tabular-nums">
                  {w.price} {currencySymbol}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Cost & Profit Margin */}
        {(isFullAdmin || currentRole === 'accountant') && (
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-1.5">
            <div className="font-bold text-slate-900">التكلفة وهامش الربح</div>
            <div className="flex justify-between">
              <span className="text-slate-600">تكلفة الجملة + التغليف:</span>
              <span className="font-bold tabular-nums">
                {dRawCost} {dPack > 0 ? `+ ${dPack}` : ''} {currencySymbol}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">سعر البيع الأساسي:</span>
              <span className="font-bold tabular-nums">
                {dRetail} {currencySymbol}
              </span>
            </div>
            <div className="flex justify-between pt-1 border-t border-slate-100">
              <span className="font-bold text-slate-900">صافي الربح والهامش:</span>
              <span className={`font-black tabular-nums ${dMargin < 15 ? 'text-rose-700' : 'text-emerald-700'}`}>
                +{dProfit} {currencySymbol} ({dMargin}%)
              </span>
            </div>
          </div>
        )}

        {/* Roast Options */}
        {detailProd.roastOptions.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
            <div className="font-bold text-slate-900">خيارات التحميص / التحضير</div>
            <div className="flex flex-wrap gap-1.5">
              {detailProd.roastOptions.map((r) => (
                <span key={r} className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 font-bold text-slate-700">
                  {r}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center gap-2 pt-2">
          {isFullAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(detailProd);
                }}
                className="flex-1 min-h-[40px] bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
                <span>تحرير كامل للمنتج</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onDuplicate(detailProd);
                  onClose();
                }}
                className="min-h-[40px] px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>نسخ</span>
              </button>
            </>
          )}
          <Link
            href={`/product/${detailProd.slug}`}
            target="_blank"
            className="min-h-[40px] px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl font-bold flex items-center gap-1"
          >
            <ExternalLink className="w-4 h-4" />
            <span>معاينة</span>
          </Link>
        </div>
      </div>
    </SlideOverDrawer>
  );
}
