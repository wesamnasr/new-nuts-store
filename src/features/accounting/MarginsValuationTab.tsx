'use client';

import React from 'react';
import { History, Scale } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { InventoryAdjustment } from '@/types/store';
import { getProductStockUnitLabel } from '@/lib/pricing';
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
  recentAdjustments?: InventoryAdjustment[];
  canMutate?: boolean;
  onOpenInventoryModal?: () => void;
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
  recentAdjustments = [],
  canMutate = false,
  onOpenInventoryModal,
}: MarginsValuationTabProps) {
  return (
    <div className="space-y-3.5 tabular-nums">
      {/* Single-Row Valuation Summary & Inline Filters */}
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-[#6B5A4E]">
            الأصناف: <strong className="text-[#231710]">{productMarginAnalytics.length}/{productsCount}</strong>
          </span>
          <span className="text-[#6B5A4E]">
            الرصيد: <strong className="text-[#231710]">{inventoryValuation.totalStockKg.toLocaleString('en-US')} كجم{inventoryValuation.totalUnitStockCount > 0 ? ` + ${inventoryValuation.totalUnitStockCount.toLocaleString('en-US')} قطعة` : ''}</strong>
          </span>
          <span className="text-[#6B5A4E]">
            بالتكلفة: <strong className="text-amber-800">{inventoryValuation.totalWholesaleValue.toLocaleString('en-US')} ج.م</strong>
          </span>
          <span className="text-[#6B5A4E]">
            بالبيع: <strong className="text-emerald-700">{inventoryValuation.totalRetailValue.toLocaleString('en-US')} ج.م</strong>
          </span>
          <span className="text-[#6B5A4E]">
            ربح متوقع: <strong className="text-emerald-700">+{inventoryValuation.expectedInventoryProfit.toLocaleString('en-US')} ج.م</strong>
          </span>
          <span className="text-rose-700 font-bold">
            نواقص: {inventoryValuation.lowStockCount} • نافد: {inventoryValuation.outOfStockCount}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={marginStockFilter}
            onChange={(e) => {
              setMarginStockFilter(e.target.value as 'all' | 'low' | 'out');
              resetPagination();
            }}
            className="min-h-[32px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-[11px] font-bold"
          >
            <option value="all">كل الأصناف</option>
            <option value="low">نواقص (≤ 5)</option>
            <option value="out">نافد (0)</option>
          </select>

          <select
            value={marginTierFilter}
            onChange={(e) => {
              setMarginTierFilter(e.target.value as 'all' | 'high' | 'low');
              resetPagination();
            }}
            className="min-h-[32px] bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-[11px] font-bold"
          >
            <option value="all">كل الهوامش</option>
            <option value="high">مرتفع (≥ 20%)</option>
            <option value="low">منخفض (&lt; 15%)</option>
          </select>

          {onOpenInventoryModal && (
            <button
              type="button"
              onClick={onOpenInventoryModal}
              className="min-h-[32px] inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02f] text-[#231710] font-cairo font-extrabold text-[11px] cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>{canMutate ? 'الجرد والتسوية' : 'دفتر الجرد'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inventory & Margins Table */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <DataTableShell
          totalItems={productMarginAnalytics.length}
          currentPage={marginsSafePage}
          pageSize={TABLE_PAGE_SIZE}
          onPageChange={setMarginsPage}
        >
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5">المنتج</th>
                <th className="p-2.5">التصنيف</th>
                <th className="p-2.5">الرصيد</th>
                <th className="p-2.5">التكلفة</th>
                <th className="p-2.5">التغليف</th>
                <th className="p-2.5">سعر البيع</th>
                <th className="p-2.5">صافي الربح</th>
                <th className="p-2.5">الهامش %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC] bg-white">
              {paginatedProductMargins.map((p) => (
                <tr key={p.id} className="hover:bg-[#FAF6F0]/60 transition">
                  <td className="p-2.5 font-black text-[#231710]">{p.name}</td>
                  <td className="p-2.5 text-[#6B5A4E]">{p.origin || p.categoryId}</td>
                  <td className="p-2.5">
                    <span
                      className={`font-mono font-black px-2 py-0.5 rounded border ${
                        (p.stockKg ?? 0) <= 5
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                      }`}
                    >
                      {p.stockKg ?? 0} {getProductStockUnitLabel(p)}
                    </span>
                  </td>
                  <td className="p-2.5 font-bold text-amber-800">{p.wholesaleCost} ج.م</td>
                  <td className="p-2.5 text-[#6B5A4E]">{p.packagingCost || 0} ج.م</td>
                  <td className="p-2.5 font-black text-[#231710]">{p.retailKg} ج.م</td>
                  <td className="p-2.5 font-black text-emerald-700">+{p.netPerKg} ج.م</td>
                  <td className="p-2.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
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
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#0F1E3A] text-white font-black">
                <td className="p-2.5" colSpan={2}>الإجمالي ({productsCount} صنف)</td>
                <td className="p-2.5">{inventoryValuation.totalStockKg.toLocaleString('en-US')} كجم{inventoryValuation.totalUnitStockCount > 0 ? ` + ${inventoryValuation.totalUnitStockCount.toLocaleString('en-US')} قطعة` : ''}</td>
                <td className="p-2.5" colSpan={2}>{inventoryValuation.totalWholesaleValue.toLocaleString('en-US')} ج.م</td>
                <td className="p-2.5">{inventoryValuation.totalRetailValue.toLocaleString('en-US')} ج.م</td>
                <td className="p-2.5 text-[#D4AF37]">+{inventoryValuation.expectedInventoryProfit.toLocaleString('en-US')} ج.م</td>
                <td className="p-2.5">{inventoryValuation.avgMarginPercent}%</td>
              </tr>
            </tfoot>
          </table>
        </DataTableShell>
      </div>

      {/* Stocktake & Manual Adjustments Ledger Table */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <History className="w-4 h-4 text-[#0F1E3A]" />
            <h3 className="font-cairo font-black text-xs text-[#0F1E3A]">
              سجل حركات الجرد والتسوية ({recentAdjustments.length})
            </h3>
          </div>
        </div>
        {recentAdjustments.length === 0 ? (
          <div className="p-5 text-center text-xs font-bold text-[#8A735E]">
            لا توجد تسويات جرد في الفترة المحددة
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF6F0]/60 text-[#6B5A4E] border-b border-[#E8E0D5]">
                  <th className="p-2.5">رقم التسوية</th>
                  <th className="p-2.5">التاريخ</th>
                  <th className="p-2.5">الصنف</th>
                  <th className="p-2.5">قبل ← بعد</th>
                  <th className="p-2.5">الفرق</th>
                  <th className="p-2.5">الأثر المالي</th>
                  <th className="p-2.5">السبب</th>
                  <th className="p-2.5">بواسطة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7DC]">
                {recentAdjustments.slice(0, 30).map((adj) => (
                  <tr key={adj.id} className="hover:bg-[#FAF6F0]/50">
                    <td className="p-2.5 font-mono font-bold text-[#231710]">{adj.adjustmentNumber}</td>
                    <td className="p-2.5 text-[#6B5A4E]">
                      {new Date(adj.createdAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="p-2.5 font-bold text-[#231710]">{adj.productName}</td>
                    <td className="p-2.5 text-[#6B5A4E]">
                      {adj.previousStockKg} ← <strong className="text-[#231710]">{adj.newStockKg}</strong>
                    </td>
                    <td className={`p-2.5 font-black ${adj.differenceKg >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {adj.differenceKg > 0 ? `+${adj.differenceKg}` : adj.differenceKg}
                    </td>
                    <td className={`p-2.5 font-black ${adj.totalCostImpact >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {adj.totalCostImpact > 0 ? '+' : ''}{Math.round(adj.totalCostImpact).toLocaleString('en-US')} ج.م
                    </td>
                    <td className="p-2.5 text-[#231710]">
                      <span className="font-bold">{adj.reasonLabel}</span>
                      {adj.notes && <span className="text-[10px] text-[#6B5A4E] mr-1">({adj.notes})</span>}
                    </td>
                    <td className="p-2.5 text-[#6B5A4E] font-bold">{adj.adjustedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
