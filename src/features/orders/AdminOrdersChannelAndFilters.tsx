'use client';

import React from 'react';
import { Download, Globe, Package, Scale, Upload } from 'lucide-react';
import FilterToolbar from '@/components/ui/FilterToolbar';
import type { Order, OrderStatus, ShippingRate } from '@/types/store';
import type { DateRangePreset } from '@/lib/financials';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { CANONICAL_ORDER_STATUSES, getOrderStatusMeta } from '@/features/admin/admin.constants';

interface AdminOrdersChannelAndFiltersProps {
  orders: Order[];
  shippingRates: ShippingRate[];
  posOrdersCount: number;
  posTotalSum: number;
  onlineOrdersCount: number;
  onlineTotalSum: number;
  orderSearch: string;
  onOrderSearchChange: (val: string) => void;
  orderChannelFilter: 'all' | 'online' | 'pos';
  onOrderChannelFilterChange: (val: 'all' | 'online' | 'pos') => void;
  orderStatusFilter: 'all' | OrderStatus;
  onOrderStatusFilterChange: (val: 'all' | OrderStatus) => void;
  orderPaymentFilter: string;
  onOrderPaymentFilterChange: (val: string) => void;
  orderGovernorateFilter: string;
  onOrderGovernorateFilterChange: (val: string) => void;
  orderSort: 'newest' | 'oldest' | 'highest' | 'lowest';
  onOrderSortChange: (val: 'newest' | 'oldest' | 'highest' | 'lowest') => void;
  overviewDatePreset: DateRangePreset;
  onDatePresetChange: (val: DateRangePreset) => void;
  onResetFilters: () => void;
  onExportCsv: () => void;
  onOpenImportExcel?: () => void;
}

export default function AdminOrdersChannelAndFilters({
  orders,
  shippingRates,
  posOrdersCount,
  posTotalSum,
  onlineOrdersCount,
  onlineTotalSum,
  orderSearch,
  onOrderSearchChange,
  orderChannelFilter,
  onOrderChannelFilterChange,
  orderStatusFilter,
  onOrderStatusFilterChange,
  orderPaymentFilter,
  onOrderPaymentFilterChange,
  orderGovernorateFilter,
  onOrderGovernorateFilterChange,
  orderSort,
  onOrderSortChange,
  overviewDatePreset,
  onDatePresetChange,
  onResetFilters,
  onExportCsv,
  onOpenImportExcel,
}: AdminOrdersChannelAndFiltersProps) {
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => onOrderChannelFilterChange('pos')}
          className={`p-3.5 rounded-2xl border-2 text-right transition cursor-pointer flex items-center justify-between gap-2 ${
            orderChannelFilter === 'pos' ? 'bg-blue-50 border-blue-700 shadow-xs' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div>
            <div className="text-xs font-extrabold text-slate-900">فواتير الكاشير (الفرع)</div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {posOrdersCount} فاتورة • {posTotalSum.toLocaleString('en-US')} ج.م
            </div>
          </div>
          <Scale className={`w-5 h-5 shrink-0 ${orderChannelFilter === 'pos' ? 'text-blue-700' : 'text-slate-400'}`} />
        </button>

        <button
          type="button"
          onClick={() => onOrderChannelFilterChange('online')}
          className={`p-3.5 rounded-2xl border-2 text-right transition cursor-pointer flex items-center justify-between gap-2 ${
            orderChannelFilter === 'online' ? 'bg-emerald-50 border-emerald-700 shadow-xs' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div>
            <div className="text-xs font-extrabold text-slate-900">فواتير وطلبات الأونلاين</div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {onlineOrdersCount} طلب • {onlineTotalSum.toLocaleString('en-US')} ج.م
            </div>
          </div>
          <Globe className={`w-5 h-5 shrink-0 ${orderChannelFilter === 'online' ? 'text-emerald-700' : 'text-slate-400'}`} />
        </button>

        <button
          type="button"
          onClick={() => onOrderChannelFilterChange('all')}
          className={`p-3.5 rounded-2xl border-2 text-right transition cursor-pointer flex items-center justify-between gap-2 ${
            orderChannelFilter === 'all' ? 'bg-slate-900 text-white border-slate-900 shadow-xs' : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
          }`}
        >
          <div>
            <div className="text-xs font-extrabold">جميع الفواتير والطلبات</div>
            <div className={`text-[11px] mt-0.5 tabular-nums ${orderChannelFilter === 'all' ? 'text-slate-300' : 'text-slate-500'}`}>
              {orders.length} إجمالي • متاح ارتجاع بالسبب لكل فاتورة
            </div>
          </div>
          <Package className="w-5 h-5 shrink-0 opacity-75" />
        </button>
      </div>

      <FilterToolbar
        searchValue={orderSearch}
        onSearchChange={onOrderSearchChange}
        searchPlaceholder="ابحث برقم الطلب، العميل، الهاتف، أو اسم المستخدم..."
        activeFiltersCount={
          (orderChannelFilter !== 'all' ? 1 : 0) +
          (orderStatusFilter !== 'all' ? 1 : 0) +
          (orderPaymentFilter !== 'all' ? 1 : 0) +
          (orderGovernorateFilter !== 'all' ? 1 : 0) +
          (overviewDatePreset !== 'all' ? 1 : 0) +
          (orderSort !== 'newest' ? 1 : 0)
        }
        onResetFilters={onResetFilters}
        primarySlot={
          <>
            <select
              value={orderStatusFilter}
              onChange={(e) => {
                const nextSt = e.target.value as 'all' | OrderStatus;
                onOrderStatusFilterChange(nextSt);
                updateUrlQueryParams({ status: nextSt === 'all' ? null : nextSt });
              }}
              className="min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
            >
              <option value="all">كل الحالات ({orders.length})</option>
              {CANONICAL_ORDER_STATUSES.map((stKey) => (
                <option key={stKey} value={stKey}>
                  {getOrderStatusMeta(stKey).label}
                </option>
              ))}
            </select>
            <select
              value={orderChannelFilter}
              onChange={(e) => onOrderChannelFilterChange(e.target.value as 'all' | 'online' | 'pos')}
              className="min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
            >
              <option value="all">كل القنوات</option>
              <option value="online">المتجر الأونلاين</option>
              <option value="pos">كاشير الفرع POS</option>
            </select>
          </>
        }
        actionsSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onExportCsv}
              className="min-h-[40px] bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>نسخة فواتير إكسيل (.xlsx)</span>
            </button>
            {onOpenImportExcel && (
              <button
                type="button"
                onClick={onOpenImportExcel}
                className="min-h-[40px] bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] text-xs font-cairo font-extrabold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>استيراد فواتير إكسيل</span>
              </button>
            )}
          </div>
        }
        advancedChildren={
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <select
                value={overviewDatePreset}
                onChange={(e) => onDatePresetChange(e.target.value as DateRangePreset)}
                className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              >
                <option value="all">الفترة: كل الفترات</option>
                <option value="today">الفترة: طلبات اليوم</option>
                <option value="this_week">الفترة: آخر 7 أيام</option>
                <option value="this_month">الفترة: هذا الشهر</option>
                <option value="custom">الفترة: تاريخ مخصص</option>
              </select>

              <select
                value={orderGovernorateFilter}
                onChange={(e) => onOrderGovernorateFilterChange(e.target.value)}
                className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              >
                <option value="all">كل المحافظات والمناطق</option>
                {Array.from(new Set([...shippingRates.map((r) => r.governorate), ...orders.map((o) => o.governorate)])).map((gov) => (
                  <option key={gov} value={gov}>
                    {gov}
                  </option>
                ))}
              </select>

              <select
                value={orderPaymentFilter}
                onChange={(e) => onOrderPaymentFilterChange(e.target.value)}
                className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              >
                <option value="all">كل طرق الدفع</option>
                <option value="cod">الدفع عند الاستلام (COD)</option>
                <option value="cash">نقدي بالكاشير (POS)</option>
                <option value="instapay">تحويل إنستا باي (InstaPay)</option>
                <option value="vodafone_cash">محفظة فودافون كاش</option>
                <option value="vip_wallet">محفظة كاش باك VIP</option>
              </select>

              <select
                value={orderSort}
                onChange={(e) => onOrderSortChange(e.target.value as 'newest' | 'oldest' | 'highest' | 'lowest')}
                className="min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              >
                <option value="newest">الترتيب: الأحدث أولاً</option>
                <option value="oldest">الترتيب: الأقدم أولاً</option>
                <option value="highest">الترتيب: الأعلى قيمة</option>
                <option value="lowest">الترتيب: الأقل قيمة</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#E8E0D5]">
              <button
                type="button"
                onClick={() => {
                  onOrderStatusFilterChange('all');
                  updateUrlQueryParams({ status: null });
                }}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  orderStatusFilter === 'all' ? 'bg-[#231710] text-white' : 'bg-white text-[#4A3728] border border-[#E8E0D5] hover:bg-[#FAF6F0]'
                }`}
              >
                الكل ({orders.length})
              </button>
              {CANONICAL_ORDER_STATUSES.map((stKey) => {
                const count = orders.filter((o) => o.status === stKey || (stKey === 'roasting_packing' && (o.status as string) === 'preparing')).length;
                return (
                  <button
                    key={stKey}
                    type="button"
                    onClick={() => {
                      onOrderStatusFilterChange(stKey);
                      updateUrlQueryParams({ status: stKey });
                    }}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      orderStatusFilter === stKey ? 'bg-[#231710] text-white' : 'bg-white text-[#4A3728] border border-[#E8E0D5] hover:bg-[#FAF6F0]'
                    }`}
                  >
                    {getOrderStatusMeta(stKey).label} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        }
      />
    </>
  );
}
