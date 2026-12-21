'use client';

import React from 'react';
import { Barcode, Edit3, Eye, ShoppingBag, Trash2 } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { Category, Product } from '@/types/store';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import {
  getCalculatedPiecePrice,
  getProductExtraBarcodesCount,
  getProductStockUnitLabel,
  hasDualPieceSale,
  isUnitProduct,
  normalizeBarcodeScanInput,
} from '@/lib/pricing';

interface AdminProductsTableProps {
  filteredCount: number;
  paginatedProducts: Product[];
  productsPage: number;
  onPageChange: (page: number) => void;
  categories: Category[];
  currencySymbol: string;
  isFullAdmin: boolean;
  selectedProductIds: string[];
  onSelectedIdsChange: React.Dispatch<React.SetStateAction<string[]>>;
  onBulkUpdate: (patch: Partial<Pick<Product, 'showInPos' | 'inStock'>>, msg: string) => void;
  onResetFilters: () => void;
  onOpenDetail: (productId: string) => void;
  onEdit: (prod: Product) => void;
  onDelete: (prodId: string) => void;
  onToggleStock: (prodId: string) => void;
  onPrintBarcode: (prod: Product) => void;
  onBulkPrintSelectedBarcodes?: () => void;
}

export default function AdminProductsTable({
  filteredCount,
  paginatedProducts,
  productsPage,
  onPageChange,
  categories,
  currencySymbol,
  isFullAdmin,
  selectedProductIds,
  onSelectedIdsChange,
  onBulkUpdate,
  onResetFilters,
  onOpenDetail,
  onEdit,
  onDelete,
  onToggleStock,
  onPrintBarcode,
  onBulkPrintSelectedBarcodes,
}: AdminProductsTableProps) {
  return (
    <DataTableShell
      totalItems={filteredCount}
      currentPage={productsPage}
      pageSize={25}
      onPageChange={onPageChange}
      selectedCount={isFullAdmin ? selectedProductIds.length : 0}
      onClearSelection={() => onSelectedIdsChange([])}
      bulkActionsSlot={
        isFullAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onBulkUpdate({ showInPos: true }, 'تم إتاحة المنتجات المحددة في الكاشير (POS)')}
              className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 transition"
            >
              إتاحة بالكاشير
            </button>
            <button
              type="button"
              onClick={() => onBulkUpdate({ showInPos: false }, 'تم تعطيل المنتجات المحددة في الكاشير (POS)')}
              className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-zinc-300 text-zinc-700 hover:bg-zinc-100 transition"
            >
              تعطيل بالكاشير
            </button>
            <button
              type="button"
              onClick={() => onBulkUpdate({ inStock: true }, 'تم تحديد المنتجات المحددة كمتوفرة بالمخزون')}
              className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold bg-pistachio-50 border border-pistachio-200 text-pistachio-800 hover:bg-pistachio-100 transition"
            >
              تحديد كمتوفر
            </button>
            <button
              type="button"
              onClick={() => onBulkUpdate({ inStock: false }, 'تم تحديد المنتجات المحددة كنافدة')}
              className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 transition"
            >
              تحديد كنافد
            </button>
            {onBulkPrintSelectedBarcodes && (
              <button
                type="button"
                onClick={onBulkPrintSelectedBarcodes}
                className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-extrabold bg-[#D4AF37] hover:bg-[#c5a028] text-[#231710] flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <Barcode className="w-3.5 h-3.5 text-[#231710]" />
                <span>طباعة باركود المحدد ({selectedProductIds.length})</span>
              </button>
            )}
          </div>
        ) : undefined
      }
      emptyState={
        <div className="p-8 text-center space-y-2">
          <ShoppingBag className="w-8 h-8 text-brand-400 mx-auto" />
          <h3 className="text-sm font-extrabold text-brand-950">
            لا توجد منتجات مطابقة للفلاتر المحددة
          </h3>
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-[40px] px-3 text-xs font-bold text-brand-700 underline"
          >
            إعادة ضبط الفلاتر
          </button>
        </div>
      }
    >
      <table className="w-full text-right border-collapse text-xs">
        <thead>
          <tr className="bg-slate-50 text-slate-800 font-bold border-b border-slate-200">
            {isFullAdmin && (
              <th className="p-3 w-10 text-center">
                <input
                  type="checkbox"
                  aria-label="تحديد كل المنتجات في هذه الصفحة"
                  checked={
                    paginatedProducts.length > 0 &&
                    paginatedProducts.every((p) => selectedProductIds.includes(p.id))
                  }
                  onChange={(e) => {
                    const pageIds = paginatedProducts.map((p) => p.id);
                    if (e.target.checked) {
                      onSelectedIdsChange((prev) => Array.from(new Set([...prev, ...pageIds])));
                    } else {
                      onSelectedIdsChange((prev) => prev.filter((id) => !pageIds.includes(id)));
                    }
                  }}
                  className="w-4 h-4 accent-blue-700 cursor-pointer rounded"
                />
              </th>
            )}
            <th className="px-2.5 py-2.5 whitespace-nowrap">الصنف والباركود</th>
            <th className="px-2.5 py-2.5 whitespace-nowrap">القسم</th>
            <th className="px-2.5 py-2.5 whitespace-nowrap">السعر الأساسي</th>
            <th className="px-2.5 py-2.5 whitespace-nowrap text-center">المخزون والحالة</th>
            <th className="px-2.5 py-2.5 whitespace-nowrap text-center">إجراءات</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 align-middle">
          {paginatedProducts.map((prod) => {
            const catName = formatCategoryName(
              categories.find((c) => c.id === prod.categoryId)?.name || prod.categoryId
            );
            const isSelected = selectedProductIds.includes(prod.id);
            const cleanBc = normalizeBarcodeScanInput(prod.barcode || '');
            const extraBarcodesCount = getProductExtraBarcodesCount(prod);
            const unitMode = isUnitProduct(prod);
            const safeWeights = Array.isArray(prod.weights) ? prod.weights : [];
            const w1000 = safeWeights.find((w) => w.weightGrams === 1000 || w.grams === 1000);
            const basePrice =
              typeof prod.pricePerKg === 'number' && prod.pricePerKg > 0
                ? prod.pricePerKg
                : w1000?.price || safeWeights[0]?.price || 0;
            const stockQty = prod.stockKg ?? 0;
            const stockUnit = getProductStockUnitLabel(prod);
            const isOut = !prod.inStock || stockQty <= 0;

            return (
              <tr
                key={prod.id}
                className={`transition ${isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'}`}
              >
                {isFullAdmin && (
                  <td className="p-3 text-center">
                    <input
                      type="checkbox"
                      aria-label={`تحديد ${prod.name}`}
                      checked={isSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          onSelectedIdsChange((prev) =>
                            prev.includes(prod.id) ? prev : [...prev, prod.id]
                          );
                        } else {
                          onSelectedIdsChange((prev) => prev.filter((id) => id !== prod.id));
                        }
                      }}
                      className="w-4 h-4 accent-blue-700 cursor-pointer rounded"
                    />
                  </td>
                )}

                <td className="px-2.5 py-2.5 min-w-[175px] max-w-[235px]">
                  <button
                    type="button"
                    onClick={() => onOpenDetail(prod.id)}
                    className="flex items-center gap-2.5 text-right w-full group cursor-pointer"
                  >
                    <img
                      src={getSafeImageUrl(prod.image)}
                      alt={prod.name}
                      className="w-10 h-10 rounded-xl object-cover shrink-0 bg-slate-100 border border-slate-200"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="font-bold text-slate-900 group-hover:text-blue-700 text-sm leading-snug truncate transition">
                        {prod.name}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {unitMode ? `قطعة (${stockUnit})` : hasDualPieceSale(prod) ? 'وزن + بالقطعة' : 'بالوزن'}
                        </span>
                        {hasDualPieceSale(prod) && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-50 text-amber-950 border border-amber-300 tabular-nums">
                            القطعة {getCalculatedPiecePrice(prod)} {currencySymbol} ({prod.piecesPerKg}/كجم)
                          </span>
                        )}
                        {cleanBc && (
                          <span
                            dir="ltr"
                            className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200"
                          >
                            <Barcode className="w-3 h-3" />
                            <span>{cleanBc}</span>
                          </span>
                        )}
                        {extraBarcodesCount > 0 && (
                          <span className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 tabular-nums">
                            +{extraBarcodesCount} باركود
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </td>

                <td className="p-3 whitespace-nowrap">
                  <span className="inline-block text-xs font-bold bg-slate-100 border border-slate-200 text-slate-800 px-2.5 py-1 rounded-lg">
                    {catName}
                  </span>
                </td>

                <td className="p-3 whitespace-nowrap tabular-nums">
                  <div className="font-black text-sm text-slate-900">
                    {basePrice} {currencySymbol}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {unitMode ? `للـ ${stockUnit}` : `للكيلو (${safeWeights.length} أوزان)`}
                  </div>
                </td>

                <td className="p-3 whitespace-nowrap text-center">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!isFullAdmin}
                      onClick={() => isFullAdmin && onToggleStock(prod.id)}
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                        !isOut
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                      }`}
                    >
                      {!isOut ? 'متوفر' : 'نافد'}
                    </button>
                    <span
                      className={`text-[11px] font-mono font-bold px-2 py-1 rounded-lg border tabular-nums ${
                        stockQty <= 5
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-slate-50 text-slate-800 border-slate-200'
                      }`}
                    >
                      {stockQty} {stockUnit}
                    </span>
                  </div>
                </td>

                <td className="p-3 whitespace-nowrap text-center">
                  <div className="flex items-center justify-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenDetail(prod.id)}
                      className="min-h-[36px] bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-bold px-3 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>التفاصيل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrintBarcode(prod)}
                      className="min-h-[36px] bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-bold px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition"
                      title="طباعة أو تحميل باركود المنتج PDF"
                    >
                      <Barcode className="w-3.5 h-3.5" />
                      <span>باركود</span>
                    </button>
                    {isFullAdmin && (
                      <button
                        type="button"
                        onClick={() => onEdit(prod)}
                        className="min-h-[36px] bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition"
                        title="تحرير المنتج"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                    )}
                    {isFullAdmin && (
                      <button
                        type="button"
                        onClick={() => onDelete(prod.id)}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="حذف المنتج"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DataTableShell>
  );
}
