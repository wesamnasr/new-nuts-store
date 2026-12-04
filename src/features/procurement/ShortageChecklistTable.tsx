'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, CheckSquare, Clock, Square } from 'lucide-react';
import type { TrafficProductRow } from './shortage-po-export';

interface ShortageChecklistTableProps {
  rows: TrafficProductRow[];
  selectedIds: Record<string, boolean>;
  qtyInputs: Record<string, string>;
  allVisibleSelected: boolean;
  onToggleAllVisible: () => void;
  onToggleProduct: (productId: string) => void;
  onChangeQtyInput: (productId: string, rawValue: string) => void;
  parsePositiveNumber: (raw: string) => number;
}

export default function ShortageChecklistTable({
  rows,
  selectedIds,
  qtyInputs,
  allVisibleSelected,
  onToggleAllVisible,
  onToggleProduct,
  onChangeQtyInput,
  parsePositiveNumber,
}: ShortageChecklistTableProps) {
  return (
    <div className="overflow-x-auto max-h-[420px] rounded-xl border border-[#E8E0D5]">
      <table className="w-full text-right text-xs tabular-nums">
        <thead className="sticky top-0 z-10 bg-[#FAF6F0] border-b border-[#E8E0D5] font-bold text-[#231710]">
          <tr>
            <th className="w-10 text-center">
              <button
                type="button"
                onClick={onToggleAllVisible}
                title={allVisibleSelected ? 'إلغاء تحديد المعروض' : 'تحديد كل المعروض'}
                className="inline-flex items-center justify-center text-[#231710] cursor-pointer"
              >
                {allVisibleSelected ? (
                  <CheckSquare className="w-4 h-4 text-[#166534]" />
                ) : (
                  <Square className="w-4 h-4 text-[#8C7A6B]" />
                )}
              </button>
            </th>
            <th>الصنف</th>
            <th>الرصيد الحالي</th>
            <th>حالة الكمية (إشارة المرور)</th>
            <th>حالة الطزاجة (10 أيام)</th>
            <th>الكمية المطلوبة للتوريد</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F0E9DF] bg-white">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="text-center py-6 text-xs text-[#6B5B4E] font-bold">
                لا توجد أصناف مطابقة للفلتر أو البحث الحالي.
              </td>
            </tr>
          ) : (
            rows.map((r) => {
              const isChecked = Boolean(selectedIds[r.prod.id]);
              const rawQty = qtyInputs[r.prod.id] ?? String(r.suggestedOrderQty);
              const parsedQty = parsePositiveNumber(rawQty);
              const isQtyInvalid = isChecked && (!Number.isFinite(parsedQty) || parsedQty <= 0);

              return (
                <tr
                  key={r.prod.id}
                  className={
                    isChecked
                      ? 'bg-emerald-50/45 hover:bg-emerald-50/75'
                      : 'hover:bg-[#FAF6F0]/60'
                  }
                >
                  <td className="text-center">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => onToggleProduct(r.prod.id)}
                      aria-label={`تحديد ${r.prod.name} في أمر التوريد`}
                      className="w-4 h-4 accent-[#166534] cursor-pointer"
                    />
                  </td>
                  <td
                    onClick={() => onToggleProduct(r.prod.id)}
                    className="font-bold text-[#231710] cursor-pointer"
                  >
                    {r.prod.name}
                  </td>
                  <td className="font-bold">
                    {r.stock} {r.unitLabel}
                  </td>
                  <td>
                    {r.stockStatus === 'critical' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#B91C1C] text-white text-[11px] font-bold">
                        <AlertTriangle className="w-3 h-3" />
                        <span>ينفد خلال أقل من 4 أيام</span>
                      </span>
                    ) : r.stockStatus === 'warning' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#B45309] text-white text-[11px] font-bold">
                        <Clock className="w-3 h-3" />
                        <span>قرب حد الطلب</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#166534] text-white text-[11px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>رصيد آمن</span>
                      </span>
                    )}
                  </td>
                  <td>
                    {r.freshnessStatus === 'rotate' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#B45309] text-white text-[11px] font-bold">
                        <Clock className="w-3 h-3" />
                        <span>مر {r.daysSinceRestock} أيام — تدوير</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#166534] border border-emerald-200 text-[11px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>
                          طازج{r.daysSinceRestock !== null ? ` (${r.daysSinceRestock} يوم)` : ''}
                        </span>
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={rawQty}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9٠-٩.,٫]/g, '');
                          onChangeQtyInput(r.prod.id, cleaned);
                        }}
                        className={`w-20 px-2 py-1 rounded-lg border text-center text-xs font-extrabold tabular-nums outline-none ${
                          isQtyInvalid
                            ? 'bg-rose-50 border-rose-400 text-rose-800'
                            : isChecked
                              ? 'bg-white border-[#166534] text-[#231710]'
                              : 'bg-[#FAF6F0] border-[#E8E0D5] text-[#6B5B4E]'
                        }`}
                      />
                      <span className="text-[11px] font-bold text-[#6B5B4E]">{r.unitLabel}</span>
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
