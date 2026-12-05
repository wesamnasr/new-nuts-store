'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, PackageMinus, RotateCcw, Undo2, Wallet } from 'lucide-react';
import type { Product, SupplyInvoice, SupplyReturnRecord, TreasuryAccountId } from '@/types/store';
import { computeSupplyInvoiceTotals } from '@/core/domain/supply-pricing';

export interface PartialSupplyReturnSubmitPayload {
  items: Array<{ productId: string; returnQty: number }>;
  reason: string;
  refundAccountId: TreasuryAccountId;
}

interface SupplyPartialReturnPanelProps {
  invoice: SupplyInvoice;
  products: Product[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (payload: PartialSupplyReturnSubmitPayload) => Promise<void>;
}

const REASON_PRESETS = [
  'تالف / رطوبة بالشحنة',
  'فرق جودة / فرز غير مطابق',
  'زيادة عن الحاجة',
  'تسوية جزئية مع المورد',
] as const;

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

export default function SupplyPartialReturnPanel({
  invoice,
  products,
  submitting,
  onCancel,
  onSubmit,
}: SupplyPartialReturnPanelProps) {
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [refundAccountId, setRefundAccountId] = useState<TreasuryAccountId>('main_safe');
  const [localError, setLocalError] = useState<string | null>(null);

  const priorReturns: SupplyReturnRecord[] = useMemo(() => invoice.supplyReturns || invoice.returns || [], [invoice.supplyReturns, invoice.returns]);

  const landedCostFactor = useMemo(() => {
    const rawSub = r2((invoice.items || []).reduce((s, it) => {
      if (it.isGift) return s;
      const isU = it.sellingMode === 'unit';
      const q = Number(it.actualScaleQty ?? (isU ? it.unitsCount ?? it.quantityUnits ?? it.quantityKg : it.quantityKg)) || 0;
      const c = Number(isU ? it.unitCost ?? it.costPerKg : it.costPerKg) || 0;
      return s + q * c;
    }, 0));
    return computeSupplyInvoiceTotals({
      subtotalAmount: invoice.subtotalAmount ?? rawSub,
      discountType: invoice.discountType,
      discountValue: invoice.discountValue ?? invoice.discountAmount,
      taxRatePercent: invoice.taxRatePercent,
    }).landedCostFactor;
  }, [invoice]);

  const rows = useMemo(() => {
    const map = new Map<
      string,
      { productId: string; productName: string; isUnit: boolean; unitLabel: string; receivedQty: number; totalCostSum: number; hasGift: boolean }
    >();

    for (const it of invoice.items || []) {
      const prod = products.find((p) => p.id === it.productId);
      const isUnit = it.sellingMode === 'unit' || prod?.sellingMode === 'unit';
      const unitLabel = isUnit ? it.unitLabel || prod?.unitLabel || 'قطعة' : 'كجم';
      const qty = Number(it.actualScaleQty ?? (isUnit ? it.unitsCount ?? it.quantityUnits ?? it.quantityKg : it.quantityKg)) || 0;
      const rawCost = it.isGift ? 0 : Number(isUnit ? it.unitCost ?? it.costPerKg : it.costPerKg) || 0;
      const netCost = it.isGift ? 0 : r2(qty * rawCost * landedCostFactor);
      const existing = map.get(it.productId);
      if (existing) {
        existing.receivedQty = r3(existing.receivedQty + qty);
        existing.totalCostSum = r2(existing.totalCostSum + netCost);
        existing.hasGift = existing.hasGift || Boolean(it.isGift);
      } else {
        map.set(it.productId, {
          productId: it.productId,
          productName: it.productName || prod?.name || 'صنف',
          isUnit,
          unitLabel,
          receivedQty: r3(qty),
          totalCostSum: netCost,
          hasGift: Boolean(it.isGift),
        });
      }
    }

    return Array.from(map.values()).map((entry) => {
      const prod = products.find((p) => p.id === entry.productId);
      const prevReturnedQty = r3(
        priorReturns.reduce(
          (sum, sr) =>
            sum +
            (sr.items || [])
              .filter((x) => x.productId === entry.productId)
              .reduce((s, x) => s + (Number(x.returnQty ?? x.quantity) || 0), 0),
          0
        )
      );
      const remainingOnInvoice = Math.max(0, r3(entry.receivedQty - prevReturnedQty));
      const currentStock = typeof prod?.stockKg === 'number' ? Math.max(0, r3(prod.stockKg)) : 0;
      const maxReturnableNow = prod ? Math.max(0, r3(Math.min(remainingOnInvoice, currentStock))) : remainingOnInvoice;
      const unitCost = entry.receivedQty > 0 ? r2(entry.totalCostSum / entry.receivedQty) : 0;
      const currentWac = prod ? Number(entry.isUnit ? prod.unitCost ?? prod.costPerKg : prod.costPerKg) || unitCost : unitCost;
      const rawVal = returnQuantities[entry.productId] ?? '';
      const parsedQty = rawVal.trim() === '' ? 0 : Math.max(0, Number(rawVal) || 0);
      const cleanQty = entry.isUnit ? Math.round(parsedQty) : r3(parsedQty);
      const exceedsLimit = cleanQty > maxReturnableNow + 0.001;
      const lineReturnAmount = r2(cleanQty * unitCost);
      const stockAfter = Math.max(0, r3(currentStock - cleanQty));
      const stockValueBefore = r2(currentStock * currentWac);
      const stockValueAfter = Math.max(0, r2(stockValueBefore - lineReturnAmount));

      return {
        ...entry, hasProduct: Boolean(prod), prevReturnedQty, remainingOnInvoice, currentStock,
        maxReturnableNow, unitCost, rawVal, cleanQty, exceedsLimit, lineReturnAmount,
        stockAfter, stockValueBefore, stockValueAfter,
      };
    });
  }, [invoice.items, products, priorReturns, returnQuantities, landedCostFactor]);

  const totalReturnAmount = useMemo(() => r2(rows.reduce((s, r) => s + r.lineReturnAmount, 0)), [rows]);
  const selectedLinesCount = useMemo(() => rows.filter((r) => r.cleanQty > 0).length, [rows]);
  const hasAnyExceeded = useMemo(() => rows.some((r) => r.exceedsLimit), [rows]);
  const hasAnyReturnable = useMemo(() => rows.some((r) => r.maxReturnableNow > 0), [rows]);

  const paidAmt = r2(invoice.paidAmount || 0);
  const prevReturnedAmt = r2(invoice.returnedAmount || 0);
  const currentRemainingPayable = Math.max(0, r2((invoice.totalAmount || 0) - prevReturnedAmt - paidAmt));
  const netAfterThisReturn = Math.max(0, r2((invoice.totalAmount || 0) - prevReturnedAmt - totalReturnAmount));
  const expectedCashRefund = totalReturnAmount > 0 && paidAmt > netAfterThisReturn ? r2(paidAmt - netAfterThisReturn) : 0;
  const expectedPayableReduction = r2(Math.max(0, totalReturnAmount - expectedCashRefund));
  const nextRemainingPayable = Math.max(0, r2(currentRemainingPayable - expectedPayableReduction));

  const setLineQty = (productId: string, qty: number, isUnit: boolean) => {
    const val = isUnit ? Math.max(0, Math.round(qty)) : Math.max(0, r3(qty));
    setLocalError(null);
    setReturnQuantities((prev) => ({
      ...prev,
      [productId]: val > 0 ? String(val) : '',
    }));
  };

  const handleFillAllAvailable = () => {
    const next: Record<string, string> = {};
    for (const r of rows) {
      if (r.maxReturnableNow > 0) {
        next[r.productId] = String(r.isUnit ? Math.floor(r.maxReturnableNow) : r.maxReturnableNow);
      }
    }
    setLocalError(null);
    setReturnQuantities(next);
  };

  const handleClearAll = () => {
    setLocalError(null);
    setReturnQuantities({});
  };

  const handleConfirm = async () => {
    if (hasAnyExceeded) {
      setLocalError('يوجد صنف تتجاوز كميته المرتجعة المتاح للإرجاع أو رصيد المخزن الحالي');
      return;
    }
    const items = rows
      .filter((r) => r.cleanQty > 0)
      .map((r) => ({ productId: r.productId, returnQty: r.cleanQty }));
    if (items.length === 0) {
      setLocalError('يرجى إدخال كمية مرتجعة أكبر من صفر لصنف واحد على الأقل');
      return;
    }
    setLocalError(null);
    await onSubmit({ items, reason: reason.trim(), refundAccountId });
  };

  return (
    <div className="p-4 rounded-2xl bg-amber-50/80 border-2 border-amber-300/90 space-y-3.5">
      {/* Header + Quick Fill Helpers */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-amber-200/80 text-amber-950 flex items-center justify-center shrink-0">
            <PackageMinus className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-black text-amber-950">
              مرتجع جزئي / كلي من فاتورة المشتريات #{invoice.invoiceNumber}
            </div>
            <div className="text-[11px] font-medium text-amber-900/85">
              حدد الكمية المرتجعة لأي صنف — ينقص المبلغ المرتجع فورًا من قيمة المخزون ورصيد الصنف وحساب المورد
            </div>
          </div>
        </div>

        {hasAnyReturnable && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleFillAllAvailable}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold cursor-pointer"
            >
              تحديد المتاح بالكامل
            </button>
            {selectedLinesCount > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 border border-gray-200 text-gray-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>تصفير</span>
              </button>
            )}
          </div>
        )}
      </div>

      {!hasAnyReturnable && (
        <div className="p-3 rounded-xl bg-white border border-amber-200 text-xs font-bold text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            لا توجد كميات متاحة للإرجاع حاليًا على هذه الفاتورة (إما تم إرجاع جميع الكميات سابقًا أو رصيد المخزن الحالي صفر).
          </span>
        </div>
      )}

      {/* Per-Item Partial Return Rows */}
      <div className="space-y-2">
        {rows.map((r) => {
          const disabled = r.maxReturnableNow <= 0;
          const quarterQty = r.isUnit
            ? Math.max(1, Math.floor(r.maxReturnableNow * 0.25))
            : r3(r.maxReturnableNow * 0.25);
          const halfQty = r.isUnit
            ? Math.max(1, Math.floor(r.maxReturnableNow * 0.5))
            : r3(r.maxReturnableNow * 0.5);

          return (
            <div
              key={r.productId}
              className={`bg-white p-3 rounded-xl border transition space-y-2 ${
                r.exceedsLimit
                  ? 'border-rose-400 ring-1 ring-rose-200'
                  : r.cleanQty > 0
                    ? 'border-emerald-400 ring-1 ring-emerald-100'
                    : 'border-amber-200/90'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="font-black text-[#231710] flex flex-wrap items-center gap-1.5">
                    <span>{r.productName}</span>
                    {r.unitCost <= 0 && r.hasGift ? (
                      <span className="text-[10px] font-black text-emerald-900 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-md">
                        هدية مجانية (تكلفة 0)
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-[#9A6836] bg-[#FAF6F0] border border-[#E8E0D5] px-2 py-0.5 rounded-md tabular-nums">
                        {r.unitCost.toLocaleString('en-US')} ج.م / {r.unitLabel}
                        {Math.abs(landedCostFactor - 1) > 0.001 ? ' (صافي)' : ''}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#6B5644] flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                    <span>المورد: <strong>{r.receivedQty}</strong> {r.unitLabel}</span>
                    {r.prevReturnedQty > 0 && (
                      <span className="text-rose-700 font-bold">
                        • مرتجع سابقًا: -{r.prevReturnedQty} {r.unitLabel}
                      </span>
                    )}
                    <span className="text-emerald-800 font-bold">
                      • المتاح للإرجاع: {r.maxReturnableNow} {r.unitLabel}
                    </span>
                    {r.hasProduct && (
                      <span>
                        • بالمخزن الآن: <strong>{r.currentStock}</strong> {r.unitLabel}
                        {r.cleanQty > 0 && !r.exceedsLimit && (
                          <span className="text-rose-700 font-black">
                            {' '}← {r.stockAfter} {r.unitLabel}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                {/* Quantity Input + Quick Partial Chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {!disabled && (
                    <div className="flex items-center gap-1">
                      {(!r.isUnit || r.maxReturnableNow >= 4) && (
                        <button
                          type="button"
                          onClick={() => setLineQty(r.productId, quarterQty, r.isUnit)}
                          className="px-2 py-1 rounded-lg bg-[#FAF6F0] hover:bg-amber-100 border border-[#E8E0D5] text-[10px] font-bold text-[#231710] cursor-pointer"
                        >
                          ربع
                        </button>
                      )}
                      {(!r.isUnit || r.maxReturnableNow >= 2) && (
                        <button
                          type="button"
                          onClick={() => setLineQty(r.productId, halfQty, r.isUnit)}
                          className="px-2 py-1 rounded-lg bg-[#FAF6F0] hover:bg-amber-100 border border-[#E8E0D5] text-[10px] font-bold text-[#231710] cursor-pointer"
                        >
                          نصف
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setLineQty(r.productId, r.maxReturnableNow, r.isUnit)}
                        className="px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-[10px] font-black text-amber-950 cursor-pointer"
                      >
                        الكل
                      </button>
                    </div>
                  )}

                  <input
                    type="number"
                    min={0}
                    max={r.maxReturnableNow}
                    step={r.isUnit ? '1' : 'any'}
                    disabled={disabled}
                    value={r.rawVal}
                    onChange={(e) => {
                      setLocalError(null);
                      setReturnQuantities((prev) => ({
                        ...prev,
                        [r.productId]: e.target.value,
                      }));
                    }}
                    placeholder="0"
                    className="w-24 bg-[#FAF6F0] border border-amber-300 focus:border-[#231710] disabled:opacity-40 rounded-lg px-2.5 py-1.5 text-xs font-black text-center tabular-nums outline-none"
                  />
                  <span className="text-[11px] font-bold text-[#231710] min-w-[28px]">
                    {r.unitLabel}
                  </span>
                </div>
              </div>

              {/* Line Financial Impact Preview */}
              {r.cleanQty > 0 && (
                <div className="pt-1.5 border-t border-[#F3ECE1] flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                  {r.exceedsLimit ? (
                    <span className="text-rose-700 font-black flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>
                        الكمية المدخلة ({r.cleanQty}) تتجاوز الحد المتاح للإرجاع ({r.maxReturnableNow} {r.unitLabel})
                      </span>
                    </span>
                  ) : (
                    <>
                      <span className="text-[#6B5644] font-bold">
                        قيمة مخزون الصنف: {r.stockValueBefore.toLocaleString('en-US')} ج.م ←{' '}
                        <strong className="text-[#231710]">
                          {r.stockValueAfter.toLocaleString('en-US')} ج.م
                        </strong>
                      </span>
                      <span className="font-black text-rose-700">
                        مبلغ المرتجع المخصوم من المخزون: -{r.lineReturnAmount.toLocaleString('en-US')} ج.م
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Live Financial & Inventory Impact Box */}
      {totalReturnAmount > 0 && !hasAnyExceeded && (
        <div className="p-3.5 rounded-xl bg-white border border-amber-300 space-y-2.5 text-xs tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-black text-rose-700 text-sm">
                إجمالي المبلغ المرتجع المخصوم من المخزون: -{totalReturnAmount.toLocaleString('en-US')} ج.م
              </span>
              {expectedPayableReduction > 0 && (
                <span className="font-bold text-amber-900">
                  تخفيض مديونية المورد: -{expectedPayableReduction.toLocaleString('en-US')} ج.م (المتبقي:{' '}
                  {nextRemainingPayable.toLocaleString('en-US')} ج.م)
                </span>
              )}
            </div>
            <span className="text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>قيد محاسبي مزدوج متوازن تلقائيًا</span>
            </span>
          </div>

          {expectedCashRefund > 0 && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-emerald-950 font-bold text-[11px]">
                <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  الفاتورة مسددة جزئيًا/كليًا — سيتم استرداد{' '}
                  <strong className="text-emerald-800">
                    +{expectedCashRefund.toLocaleString('en-US')} ج.م
                  </strong>{' '}
                  إلى حساب:
                </span>
              </div>
              <select
                value={refundAccountId}
                onChange={(e) => setRefundAccountId(e.target.value as TreasuryAccountId)}
                className="bg-white border border-emerald-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none"
              >
                <option value="main_safe">الخزينة النقدية الرئيسية</option>
                <option value="instapay_bank">حساب إنستاباي / البنك</option>
                <option value="vodafone_wallet">محفظة فودافون كاش</option>
                <option value="card_bank">حساب ماكينة الفيزا</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* Reason Presets + Text Input */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {REASON_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setReason(preset)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border transition ${
                reason === preset
                  ? 'bg-[#231710] text-white border-[#231710]'
                  : 'bg-white text-[#6B5644] border-amber-200 hover:bg-amber-100/60'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="سبب المرتجع الجزئي للمورد (اختياري)..."
          className="w-full bg-white border border-amber-300 focus:border-[#231710] rounded-xl px-3 py-2 text-xs text-[#231710] outline-none"
        />
      </div>

      {localError && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E8E0D5] text-xs font-bold text-[#231710] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          disabled={submitting || selectedLinesCount === 0 || hasAnyExceeded}
          onClick={handleConfirm}
          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] disabled:opacity-50 text-[#231710] font-cairo font-black text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition"
        >
          <Undo2 className="w-3.5 h-3.5" />
          <span>
            {submitting
              ? 'جارٍ تنفيذ المرتجع...'
              : totalReturnAmount > 0
                ? `تأكيد المرتجع الجزئي وخصم ${totalReturnAmount.toLocaleString('en-US')} ج.م من المخزون`
                : 'تأكيد مرتجع المشتريات وخصم المخزون'}
          </span>
        </button>
      </div>
    </div>
  );
}
