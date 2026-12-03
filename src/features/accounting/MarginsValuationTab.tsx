'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import { TABLE_PAGE_SIZE } from './accounting.constants';
import type { InventoryValuation, ProductMarginItem } from './accounting.metrics';

interface MarginsValuationTabProps {
  inventoryValuation: InventoryValuation;
  productsCount: number;
  productMarginAnalytics: ProductMarginItem[];
  paginatedProductMargins: ProductMarginItem[];
  marginsSafePage: number;
  setMarginsPage: (page: number) => void;
  marginStockFilter: 'all' | 'low' | 'out';
  setMarginStockFilter: (val: 'all' | 'low' | 'out') => void;
  marginTierFilter: 'all' | 'high' | 'low';
  setMarginTierFilter: (val: 'all' | 'high' | 'low') => void;
  resetPagination: () => void;
  showTables: boolean;
  showCards: boolean;
}

export default function MarginsValuationTab({
  inventoryValuation,
  productsCount,
  productMarginAnalytics,
  paginatedProductMargins,
  marginsSafePage,
  setMarginsPage,
  marginStockFilter,
  setMarginStockFilter,
  marginTierFilter,
  setMarginTierFilter,
  resetPagination,
  showTables,
  showCards,
}: MarginsValuationTabProps) {
  return (
    <div className="space-y-4">
      {/* 4 Inventory Valuation & Low-Stock Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 bg-white border border-brand-200 rounded-2xl shadow-sm">
          <span className="text-[11px] font-bold text-brand-600 block">
            إجمالي رصيد المخزون الفعلي
          </span>
          <span className="text-xl font-black text-brand-950 mt-0.5 block">
            {inventoryValuation.totalStockKg.toLocaleString('en-US')} كجم
          </span>
          <span className="text-[11px] text-brand-600 font-bold block mt-0.5">
            موزعة على {productsCount} صنف بالكتالوج
          </span>
        </div>

        <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl shadow-sm">
          <span className="text-[11px] font-bold text-amber-800 block">
            قيمة المخزون بتكلفة الجملة
          </span>
          <span className="text-xl font-black text-amber-950 mt-0.5 block">
            {inventoryValuation.totalWholesaleValue.toLocaleString('en-US')} ج.م
          </span>
          <span className="text-[11px] text-amber-800 font-bold block mt-0.5">
            رأس المال العامل في البضاعة الحالية
          </span>
        </div>

        <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl shadow-sm">
          <span className="text-[11px] font-bold text-emerald-800 block">
            القيمة البيعية المتوقعة للمخزون
          </span>
          <span className="text-xl font-black text-emerald-950 mt-0.5 block">
            {inventoryValuation.totalRetailValue.toLocaleString('en-US')} ج.م
          </span>
          <span className="text-[11px] text-emerald-800 font-bold block mt-0.5">
            ربح متوقع: +{inventoryValuation.expectedInventoryProfit.toLocaleString('en-US')} ج.م
          </span>
        </div>

        <div className="p-4 bg-rose-50/70 border border-rose-200 rounded-2xl shadow-sm">
          <span className="text-[11px] font-bold text-rose-800 block">
            تنبيهات نواقص المخزون الحرجة
          </span>
          <span className="text-xl font-black text-rose-900 mt-0.5 block">
            {inventoryValuation.lowStockCount} نواقص • {inventoryValuation.outOfStockCount} نافد
          </span>
          <div className="flex items-center gap-2 mt-1">
            <button
              type="button"
              onClick={() => {
                setMarginStockFilter(marginStockFilter === 'low' ? 'all' : 'low');
                resetPagination();
              }}
              className="text-[11px] font-black text-rose-700 underline cursor-pointer"
            >
              {marginStockFilter === 'low'
                ? 'عرض كل الأصناف'
                : 'فلترة النواقص الحرجة (≤ 5 كجم)'}
            </button>
          </div>
        </div>
      </div>

      {/* Stock & Margin Quick Filter Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-brand-200 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-black text-brand-950">
          تدقيق هوامش ربحية أصناف الكتالوج ({productMarginAnalytics.length} من {productsCount})
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={marginStockFilter}
            onChange={(e) => {
              setMarginStockFilter(e.target.value as 'all' | 'low' | 'out');
              resetPagination();
            }}
            className="min-h-[40px] bg-brand-50 border border-brand-200 rounded-xl px-3 py-1.5 text-xs font-bold"
          >
            <option value="all">المخزون: كل الأصناف</option>
            <option value="low">نواقص حرجة (≤ 5 كجم)</option>
            <option value="out">أصناف نافدة (0 كجم)</option>
          </select>

          <select
            value={marginTierFilter}
            onChange={(e) => {
              setMarginTierFilter(e.target.value as 'all' | 'high' | 'low');
              resetPagination();
            }}
            className="min-h-[40px] bg-brand-50 border border-brand-200 rounded-xl px-3 py-1.5 text-xs font-bold"
          >
            <option value="all">الهامش: كل المستويات</option>
            <option value="high">هامش مرتفع (≥ 20%)</option>
            <option value="low">هامش منخفض (&lt; 15%)</option>
          </select>
        </div>
      </div>

      {/* Full Catalog Margin Audit Table */}
      {showTables && (
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-brand-200 shadow-sm">
          <DataTableShell
            totalItems={productMarginAnalytics.length}
            currentPage={marginsSafePage}
            pageSize={TABLE_PAGE_SIZE}
            onPageChange={setMarginsPage}
          >
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                  <th className="p-3">اسم المنتج</th>
                  <th className="p-3">المنشأ / التصنيف</th>
                  <th className="p-3">رصيد المخزون</th>
                  <th className="p-3">تكلفة الجملة / كجم</th>
                  <th className="p-3">التغليف</th>
                  <th className="p-3">سعر البيع / كجم</th>
                  <th className="p-3">صافي ربح الكيلو</th>
                  <th className="p-3">نسبة الهامش %</th>
                  <th className="p-3">قنوات العرض</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100 bg-white">
                {paginatedProductMargins.map((p) => (
                  <tr key={p.id} className="hover:bg-brand-50/70 transition">
                    <td className="p-3 font-black text-brand-950">{p.name}</td>
                    <td className="p-3 text-brand-600 font-bold">{p.origin || p.categoryId}</td>
                    <td className="p-3">
                      <span
                        className={`font-mono font-black px-2 py-0.5 rounded-lg border ${
                          (p.stockKg ?? 0) <= 5
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-brand-50 text-brand-900 border-brand-200'
                        }`}
                      >
                        {p.stockKg ?? 0} كجم
                      </span>
                    </td>
                    <td className="p-3 font-bold text-amber-800">{p.wholesaleCost} ج.م</td>
                    <td className="p-3 text-brand-600">{p.packagingCost || 0} ج.م</td>
                    <td className="p-3 font-black text-brand-950">{p.retailKg} ج.م</td>
                    <td className="p-3 font-black text-emerald-700">+{p.netPerKg} ج.م</td>
                    <td className="p-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                          p.marginPct >= 20
                            ? 'bg-emerald-100 text-emerald-800'
                            : p.marginPct >= 15
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {p.marginPct}%
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex gap-1">
                        {p.showOnline !== false && (
                          <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] px-1.5 py-0.5 rounded font-bold">
                            أونلاين
                          </span>
                        )}
                        {p.showInPos !== false && (
                          <span className="bg-amber-50 text-amber-900 border border-amber-200 text-[11px] px-1.5 py-0.5 rounded font-bold">
                            كاشير
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </div>
      )}

      {/* Product Profitability Cards */}
      {showCards && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
          {productMarginAnalytics.map((p) => (
            <div
              key={p.id}
              className="bg-white rounded-3xl p-4 sm:p-5 border border-brand-200 shadow-sm hover:shadow-md transition space-y-3"
            >
              <div className="flex items-center justify-between border-b border-brand-100 pb-2.5">
                <div className="min-w-0">
                  <h4 className="font-black text-brand-950 text-xs sm:text-sm truncate">
                    {p.name}
                  </h4>
                  <span className="text-[11px] text-brand-600">
                    {p.origin} • المخزون: {p.stockKg ?? 0} كجم
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
                    p.marginPct >= 20
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {p.marginPct >= 20 ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  هامش {p.marginPct}%
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-amber-50/70">
                  <span className="text-[11px] text-amber-800 font-bold block">
                    التكلفة + التغليف
                  </span>
                  <span className="text-xs font-black text-amber-900">{p.totalUnitCost} ج.م</span>
                </div>
                <div className="p-2 rounded-xl bg-brand-50">
                  <span className="text-[11px] text-brand-600 font-bold block">
                    سعر البيع / كجم
                  </span>
                  <span className="text-xs font-black text-brand-950">{p.retailKg} ج.م</span>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50">
                  <span className="text-[11px] text-emerald-800 font-bold block">
                    صافي ربح الكيلو
                  </span>
                  <span className="text-xs font-black text-emerald-700">+{p.netPerKg} ج.م</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
