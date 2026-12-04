'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Search, X } from 'lucide-react';
import type { SupplierRecord } from '@/types/store';
import { productMatchesBarcodeQuery } from '@/lib/pricing';
import {
  exportShortagePoExcel,
  exportShortagePoPdf,
  type SelectedPoItem,
  type TrafficProductRow,
} from './shortage-po-export';
import ShortageChecklistTable from './ShortageChecklistTable';

interface ShortagePurchaseOrderPanelProps {
  trafficRows: TrafficProductRow[];
  suppliers?: SupplierRecord[];
  storeName: string;
  currency: string;
  defaultSupplierId?: string;
}

type ChecklistFilter = 'all' | 'shortages' | 'selected';

function parsePositiveNumber(raw: string): number {
  const normalized = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,]/g, '.')
    .trim();
  if (!normalized) return NaN;
  return Number(normalized);
}

export default function ShortagePurchaseOrderPanel({
  trafficRows,
  suppliers = [],
  storeName,
  currency,
  defaultSupplierId = '',
}: ShortagePurchaseOrderPanelProps) {
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.active !== false),
    [suppliers]
  );

  // Pre-select shortage products (critical + warning) by default so user can immediately export or tweak
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const r of trafficRows) {
      if (r.stockStatus !== 'safe') initial[r.prod.id] = true;
    }
    return initial;
  });

  // Free-typing string inputs for requested quantities per product (zero forced clamping on keystroke)
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const r of trafficRows) {
      initial[r.prod.id] = String(r.suggestedOrderQty);
    }
    return initial;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<ChecklistFilter>('all');
  const [selectedSupplierId, setSelectedSupplierId] = useState(
    defaultSupplierId || activeSuppliers[0]?.id || ''
  );
  const [poNotes, setPoNotes] = useState('');
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Ensure any newly loaded product gets a default quantity entry without overwriting user edits
  useEffect(() => {
    setQtyInputs((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const r of trafficRows) {
        if (next[r.prod.id] === undefined) {
          next[r.prod.id] = String(r.suggestedOrderQty);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [trafficRows]);

  useEffect(() => {
    if (!statusFeedback) return;
    const t = setTimeout(() => setStatusFeedback(null), 6000);
    return () => clearTimeout(t);
  }, [statusFeedback]);

  const sortedRows = useMemo(
    () => [...trafficRows].sort((a, b) => a.daysRemaining - b.daysRemaining),
    [trafficRows]
  );

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedRows.filter((r) => {
      if (filterMode === 'shortages' && r.stockStatus === 'safe') return false;
      if (filterMode === 'selected' && !selectedIds[r.prod.id]) return false;
      if (q) {
        return (
          r.prod.name.toLowerCase().includes(q) ||
          (r.prod.subCategoryName || '').toLowerCase().includes(q) ||
          productMatchesBarcodeQuery(r.prod, searchQuery)
        );
      }
      return true;
    });
  }, [sortedRows, searchQuery, filterMode, selectedIds]);

  const selectedItems = useMemo<SelectedPoItem[]>(() => {
    const list: SelectedPoItem[] = [];
    for (const r of sortedRows) {
      if (!selectedIds[r.prod.id]) continue;
      const raw = qtyInputs[r.prod.id] ?? String(r.suggestedOrderQty);
      const parsed = parsePositiveNumber(raw);
      const qty = Number.isFinite(parsed) && parsed > 0 ? parsed : r.suggestedOrderQty;
      list.push({ row: r, requestedQty: qty });
    }
    return list;
  }, [sortedRows, selectedIds, qtyInputs]);

  const invalidSelectedCount = useMemo(() => {
    let count = 0;
    for (const r of sortedRows) {
      if (!selectedIds[r.prod.id]) continue;
      const parsed = parsePositiveNumber(qtyInputs[r.prod.id] ?? '');
      if (!Number.isFinite(parsed) || parsed <= 0) count += 1;
    }
    return count;
  }, [sortedRows, selectedIds, qtyInputs]);

  const estimatedTotalEgp = useMemo(
    () =>
      selectedItems.reduce(
        (sum, it) => sum + Math.round(it.requestedQty * it.row.lastCost * 100) / 100,
        0
      ),
    [selectedItems]
  );

  const toggleProduct = (productId: string) => {
    setSelectedIds((prev) => ({ ...prev, [productId]: !prev[productId] }));
  };

  const selectOnlyShortages = () => {
    const next: Record<string, boolean> = {};
    for (const r of trafficRows) {
      if (r.stockStatus !== 'safe') next[r.prod.id] = true;
    }
    setSelectedIds(next);
  };

  const selectOnlyCritical = () => {
    const next: Record<string, boolean> = {};
    for (const r of trafficRows) {
      if (r.stockStatus === 'critical') next[r.prod.id] = true;
    }
    setSelectedIds(next);
  };

  const selectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = { ...prev };
      for (const r of visibleRows) next[r.prod.id] = true;
      return next;
    });
  };

  const clearAllSelection = () => {
    setSelectedIds({});
  };

  const handleExportPdf = async () => {
    if (selectedItems.length === 0) {
      setStatusFeedback({
        type: 'error',
        text: 'يرجى تحديد منتج واحد على الأقل من قائمة الاختيار قبل حفظ PDF',
      });
      return;
    }
    if (invalidSelectedCount > 0) {
      setStatusFeedback({
        type: 'error',
        text: `يوجد ${invalidSelectedCount} صنف محدد بكمية غير صحيحة (فارغة أو صفر) — يرجى إدخال كمية أكبر من صفر`,
      });
      return;
    }
    setExporting('pdf');
    setStatusFeedback(null);
    const chosenSup = suppliers.find((s) => s.id === selectedSupplierId);
    try {
      const res = await exportShortagePoPdf({
        storeName,
        currency,
        items: selectedItems,
        supplierName: chosenSup?.name,
        supplierPhone: chosenSup?.phone,
        supplierContact: chosenSup?.contactPerson,
        supplierAddress: chosenSup?.address,
        supplierPaymentTerms: chosenSup?.paymentTerms,
        notes: poNotes,
      });
      if (!res.canceled) {
        setStatusFeedback({
          type: res.ok ? 'success' : 'error',
          text: res.message || (res.ok ? 'تم حفظ ملف PDF بنجاح' : 'تعذر حفظ ملف PDF'),
        });
      }
    } finally {
      setExporting(null);
    }
  };

  const handleExportExcel = async () => {
    if (selectedItems.length === 0) {
      setStatusFeedback({
        type: 'error',
        text: 'يرجى تحديد منتج واحد على الأقل من قائمة الاختيار قبل حفظ ملف إكسل',
      });
      return;
    }
    if (invalidSelectedCount > 0) {
      setStatusFeedback({
        type: 'error',
        text: `يوجد ${invalidSelectedCount} صنف محدد بكمية غير صحيحة (فارغة أو صفر) — يرجى إدخال كمية أكبر من صفر`,
      });
      return;
    }
    setExporting('excel');
    setStatusFeedback(null);
    try {
      const res = await exportShortagePoExcel({
        currency,
        items: selectedItems,
      });
      if (!res.canceled) {
        setStatusFeedback({
          type: res.ok ? 'success' : 'error',
          text: res.message || (res.ok ? 'تم حفظ ملف الإكسل بنجاح' : 'تعذر حفظ ملف الإكسل'),
        });
      }
    } finally {
      setExporting(null);
    }
  };

  const allVisibleSelected =
    visibleRows.length > 0 && visibleRows.every((r) => Boolean(selectedIds[r.prod.id]));

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 sm:p-5 space-y-3.5">
      {/* Header + Export PDF & Excel Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E0D5] pb-3">
        <div>
          <h3 className="font-cairo font-bold text-sm sm:text-base text-[#231710]">
            نظام إشارات المخزون وتجهيز أمر التوريد (قائمة اختيار + PDF / إكسل)
          </h3>
          <p className="text-[11px] text-[#6B5B4E]">
            حدّد الأصناف التي تحتاج توريدها وعدّل الكمية المطلوبة لكل صنف، ثم احفظ أمر التوريد كملف PDF أو إكسل على الجهاز
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={selectedItems.length === 0 || exporting !== null}
            onClick={() => void handleExportPdf()}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 text-white text-xs font-cairo font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <FileDown className="w-4 h-4 text-[#D4AF37]" />
            <span>
              {exporting === 'pdf'
                ? 'جارٍ حفظ PDF...'
                : `حفظ أمر التوريد PDF (${selectedItems.length})`}
            </span>
          </button>

          <button
            type="button"
            disabled={selectedItems.length === 0 || exporting !== null}
            onClick={() => void handleExportExcel()}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#166534] hover:bg-[#14532d] disabled:opacity-40 text-white text-xs font-cairo font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>
              {exporting === 'excel'
                ? 'جارٍ حفظ إكسل...'
                : `حفظ ملف إكسل (${selectedItems.length})`}
            </span>
          </button>
        </div>
      </div>

      {statusFeedback && (
        <div
          className={`rounded-xl px-3.5 py-2 text-xs font-bold border flex items-center justify-between gap-2 ${
            statusFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#166534]'
              : 'bg-rose-50 border-rose-200 text-[#B91C1C]'
          }`}
        >
          <span>{statusFeedback.text}</span>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            className="p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Optional Supplier & Notes for PDF Header + Search & Quick Checklist Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8C7A6B] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم أو الباركود في القائمة..."
            className="w-full min-h-[36px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl pr-8 pl-3 py-1.5 text-xs font-bold outline-none"
          />
        </div>

        <select
          value={selectedSupplierId}
          onChange={(e) => setSelectedSupplierId(e.target.value)}
          className="w-full min-h-[36px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
        >
          <option value="">
            {activeSuppliers.length > 0
              ? '— اختيار المورد لملف PDF (اختياري) —'
              : '— لا يوجد موردون مسجلون بعد —'}
          </option>
          {activeSuppliers.map((sup) => (
            <option key={sup.id} value={sup.id}>
              {sup.name}
              {sup.specialty ? ` — ${sup.specialty}` : ''}
              {sup.phone ? ` (${sup.phone})` : ''}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={poNotes}
          onChange={(e) => setPoNotes(e.target.value)}
          placeholder="ملاحظة أسفل أمر التوريد (اختياري)..."
          className="w-full min-h-[36px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-xs outline-none"
        />
      </div>

      {/* Checklist Toolbar: Filter Pills + Bulk Select Controls + Selected Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `كل المنتجات (${trafficRows.length})` },
              {
                id: 'shortages',
                label: `النواقص فقط (${trafficRows.filter((r) => r.stockStatus !== 'safe').length})`,
              },
              { id: 'selected', label: `المحددة للطلب (${selectedItems.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                filterMode === tab.id
                  ? 'bg-[#231710] text-white border-[#231710]'
                  : 'bg-white text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={selectOnlyShortages}
            className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold cursor-pointer"
          >
            تحديد النواقص
          </button>
          <button
            type="button"
            onClick={selectOnlyCritical}
            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-300 font-bold cursor-pointer"
          >
            الحرجة فقط
          </button>
          <button
            type="button"
            onClick={selectAllVisible}
            className="px-2 py-1 rounded-lg bg-white hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] font-bold cursor-pointer"
          >
            تحديد الكل
          </button>
          <button
            type="button"
            onClick={clearAllSelection}
            className="px-2 py-1 rounded-lg bg-white hover:bg-rose-50 text-[#B91C1C] border border-[#E8E0D5] font-bold cursor-pointer"
          >
            إلغاء التحديد
          </button>
          <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E0D5] font-extrabold text-[#231710] tabular-nums">
            المحدد: {selectedItems.length} • تقديري: {estimatedTotalEgp.toLocaleString('ar-EG')}{' '}
            {currency}
          </span>
        </div>
      </div>

      {/* Interactive Checklist Table of ALL Products */}
      <ShortageChecklistTable
        rows={visibleRows}
        selectedIds={selectedIds}
        qtyInputs={qtyInputs}
        allVisibleSelected={allVisibleSelected}
        onToggleAllVisible={() => (allVisibleSelected ? clearAllSelection() : selectAllVisible())}
        onToggleProduct={toggleProduct}
        onChangeQtyInput={(productId, cleaned) => {
          setQtyInputs((prev) => ({ ...prev, [productId]: cleaned }));
          if (!selectedIds[productId] && cleaned.trim() !== '') {
            setSelectedIds((prev) => ({ ...prev, [productId]: true }));
          }
        }}
        parsePositiveNumber={parsePositiveNumber}
      />
    </div>
  );
}
