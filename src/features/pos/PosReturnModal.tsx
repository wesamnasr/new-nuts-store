'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  WifiOff,
  X,
} from 'lucide-react';
import type { Order, PosReturnItem, PosReturnRecord } from '@/types/store';

export const POS_RETURN_QUICK_REASONS = [
  'العميل غيّر رأيه',
  'استبدال بصنف آخر',
  'خطأ في الوزن أو الصنف',
  'خطأ كاشير',
  'صنف تالف / معيب',
] as const;

const REFUND_METHODS: Array<{ id: PosReturnRecord['refundMethod']; label: string }> = [
  { id: 'cash', label: 'نقداً من الدرج' },
  { id: 'original_electronic', label: 'رد إلكتروني' },
  { id: 'vip_wallet', label: 'محفظة VIP' },
  { id: 'credit_deduction', label: 'خصم آجل' },
];

interface ReturnDraftRow {
  key: string;
  cartItemId?: string;
  productId: string;
  productName: string;
  soldQty: number;
  previouslyReturnedQty: number;
  remainingQty: number;
  unitPrice: number;
  unitLabel?: string;
  weightGrams?: number;
  returnQty: number;
  condition: 'restock' | 'damaged';
}

export interface PosReturnDraftPayload {
  orderId: string;
  items: PosReturnItem[];
  refundMethod: PosReturnRecord['refundMethod'];
  reason: string;
  customerPhone?: string;
}

interface PosReturnModalProps {
  order: Order | null;
  posReturns: PosReturnRecord[];
  isOnline: boolean;
  submitting: boolean;
  currency: string;
  onClose: () => void;
  onSubmitDraft: (draft: PosReturnDraftPayload) => void;
}

function collectOrderReturns(order: Order, posReturns: PosReturnRecord[]): PosReturnRecord[] {
  const byKey = new Map<string, PosReturnRecord>();
  for (const r of order.returnRecords || []) byKey.set(r.clientIdempotencyKey || r.id, r);
  for (const r of posReturns || []) {
    if (r.orderId === order.id || (order.orderNumber && r.orderNumber === order.orderNumber)) {
      byKey.set(r.clientIdempotencyKey || r.id, r);
    }
  }
  return Array.from(byKey.values());
}

export default function PosReturnModal({
  order,
  posReturns,
  isOnline,
  submitting,
  currency,
  onClose,
  onSubmitDraft,
}: PosReturnModalProps) {
  const [rows, setRows] = useState<ReturnDraftRow[]>([]);
  const [refundMethod, setRefundMethod] = useState<PosReturnRecord['refundMethod']>('cash');
  const [reason, setReason] = useState<string>('');
  const [manualReasonMode, setManualReasonMode] = useState<boolean>(false);
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const manualInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!order) return;
    const matchedReturns = collectOrderReturns(order, posReturns);
    const builtRows: ReturnDraftRow[] = (order.items || []).map((it, idx) => {
      const soldQty = Number(it.quantity) || 1;
      const previouslyReturnedQty = matchedReturns.reduce((sum, rec) => {
        const hit = (rec.items || []).find(
          (ri) =>
            (it.cartItemId && ri.cartItemId === it.cartItemId) ||
            (!it.cartItemId && ri.productId === it.productId && (!it.weightLabel || ri.unitLabel === it.weightLabel)) ||
            ri.productId === it.productId
        );
        return sum + (Number(hit?.returnQty) || 0);
      }, 0);
      const remainingQty = Math.max(0, soldQty - previouslyReturnedQty);
      return {
        key: it.cartItemId || `${it.productId}-${idx}`,
        cartItemId: it.cartItemId,
        productId: it.productId,
        productName: it.productName,
        soldQty,
        previouslyReturnedQty,
        remainingQty,
        unitPrice: Number(it.unitPrice) || 0,
        unitLabel: it.weightLabel,
        weightGrams: it.customWeightGrams,
        returnQty: 0,
        condition: 'restock',
      };
    });

    const autoSelectSingle = builtRows.filter((r) => r.remainingQty > 0).length === 1;
    setRows(builtRows.map((r) => ({ ...r, returnQty: autoSelectSingle && r.remainingQty > 0 ? r.remainingQty : 0 })));

    if (order.paymentMethod === 'credit' || (order.creditDueAmount || 0) > 0) {
      setRefundMethod('credit_deduction');
    } else if (
      order.paymentMethod === 'card' ||
      order.paymentMethod === 'instapay' ||
      order.paymentMethod === 'vodafone_cash'
    ) {
      setRefundMethod('original_electronic');
    } else {
      setRefundMethod('cash');
    }
    setReason('');
    setManualReasonMode(false);
    setCustomerPhone(order.customerPhone && order.customerPhone !== '01000000000' ? order.customerPhone : '');
  }, [order, posReturns]);

  const totals = useMemo(() => {
    if (!order) return { maxOrderRefund: 0, prorationRatio: 1, effectiveRefund: 0 };
    const maxOrderRefund = Math.max(0, Math.round((order.total - (order.returnedAmountTotal || 0)) * 100) / 100);
    const netOrderGoods = Math.max(0, (order.total || 0) - (order.shippingCost || 0));
    const prorationRatio = order.subtotal > 0 ? Math.min(1, Math.max(0, netOrderGoods / order.subtotal)) : 1;
    const rawDraftRefund =
      Math.round(rows.reduce((sum, r) => sum + r.returnQty * r.unitPrice * prorationRatio, 0) * 100) / 100;
    return { maxOrderRefund, prorationRatio, effectiveRefund: Math.min(maxOrderRefund, rawDraftRefund) };
  }, [order, rows]);

  if (!order) return null;

  const isOfflineFlow = !isOnline || Boolean(order.offlinePendingSync);
  const cleanReason = reason.trim();
  const isPresetReason = (POS_RETURN_QUICK_REASONS as readonly string[]).includes(reason);
  const canSubmit = !submitting && totals.effectiveRefund > 0 && cleanReason.length >= 2;

  const updateRowQty = (idx: number, nextQty: number) =>
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, returnQty: Math.min(r.remainingQty, Math.max(0, nextQty)) } : r))
    );

  const updateRowCondition = (idx: number, condition: 'restock' | 'damaged') =>
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, condition } : r)));

  const handleConfirm = () => {
    if (!canSubmit) return;
    const selectedItems: PosReturnItem[] = rows
      .filter((r) => r.returnQty > 0)
      .map((r) => ({
        cartItemId: r.cartItemId,
        productId: r.productId,
        productName: r.productName,
        returnQty: r.returnQty,
        weightGrams: r.weightGrams,
        unitLabel: r.unitLabel,
        refundAmount: Math.round(r.returnQty * r.unitPrice * totals.prorationRatio * 100) / 100,
        condition: r.condition,
      }));
    if (selectedItems.length === 0) return;
    onSubmitDraft({
      orderId: order.id,
      items: selectedItems,
      refundMethod,
      reason: cleanReason,
      customerPhone: customerPhone.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-4 sm:p-5 border border-[#E8E0D5] shadow-2xl space-y-4 max-h-[93vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2 border-b border-[#E8E0D5] pb-3">
          <div>
            <h3 className="font-cairo font-extrabold text-base text-[#231710] flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4 text-[#B83B2B]" />
              <span>مرتجع فاتورة #{order.orderNumber}</span>
            </h3>
            <p className="text-xs text-[#6B5B4E] tabular-nums mt-0.5">
              العميل: {order.customerName} • إجمالي الفاتورة: {order.total} {currency} • المتاح للاسترداد:{' '}
              <strong className="text-[#231710]">{totals.maxOrderRefund} {currency}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة المرتجع"
            className="w-10 h-10 rounded-xl bg-[#FAF6F0] hover:bg-rose-50 text-[#231710] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isOfflineFlow && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-950 font-cairo font-bold flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              وضع أوفلاين نشط: سيتم حفظ المرتجع محلياً فوراً وتحديث السجل والتقارير والدرج وطباعة بون الاسترداد، ثم الترحيل تلقائياً عند عودة الإنترنت.
            </span>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-cairo font-bold text-[#231710]">١. حدد الأصناف المرتجعة وحالتها:</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRows((prev) => prev.map((r) => ({ ...r, returnQty: r.remainingQty })))}
                className="min-h-[38px] bg-[#D4AF37] hover:bg-[#c5a02f] text-[#231710] px-3 py-1.5 rounded-xl font-cairo font-extrabold text-xs cursor-pointer transition"
              >
                استرجاع الفاتورة بالكامل
              </button>
              <button
                type="button"
                onClick={() => setRows((prev) => prev.map((r) => ({ ...r, returnQty: 0 })))}
                className="min-h-[38px] bg-[#FAF6F0] hover:bg-[#F3ECE1] border border-[#E8E0D5] px-3 py-1.5 rounded-xl text-xs text-[#6B5B4E] hover:text-[#231710] font-bold cursor-pointer"
              >
                تصفير
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pl-0.5">
            {rows.map((row, idx) => {
              const fullyReturned = row.remainingQty <= 0;
              return (
                <div
                  key={row.key}
                  className={`rounded-xl p-3 border transition ${
                    fullyReturned
                      ? 'bg-slate-50 border-slate-200 opacity-60'
                      : row.returnQty > 0
                        ? 'bg-rose-50/50 border-rose-300'
                        : 'bg-[#FAF6F0] border-[#E8E0D5]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="font-cairo font-bold text-xs text-[#231710] truncate">
                        {row.productName}{' '}
                        {row.unitLabel ? <span className="text-[#6B5B4E] font-medium">({row.unitLabel})</span> : null}
                      </div>
                      <div className="text-[11px] text-[#6B5B4E] tabular-nums">
                        المباع: {row.soldQty}
                        {row.previouslyReturnedQty > 0 ? ` • استُرجع سابقاً: ${row.previouslyReturnedQty}` : ''} • المتاح:{' '}
                        <strong className="text-[#231710]">{row.remainingQty}</strong> • سعر الوحدة: {row.unitPrice} {currency}
                      </div>
                    </div>

                    {fullyReturned ? (
                      <span className="text-[11px] font-bold text-slate-500 bg-slate-200 px-2.5 py-1 rounded-lg">
                        مسترجع بالكامل
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center bg-white border border-[#E8E0D5] rounded-xl overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateRowQty(idx, row.returnQty - 1)}
                            disabled={row.returnQty <= 0}
                            aria-label="تقليل الكمية"
                            className="min-h-[42px] min-w-[40px] flex items-center justify-center text-[#231710] hover:bg-[#FAF6F0] disabled:opacity-35 cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={row.remainingQty}
                            step="1"
                            value={row.returnQty}
                            onChange={(e) => updateRowQty(idx, Number(e.target.value) || 0)}
                            className="w-12 text-center font-cairo font-extrabold text-sm tabular-nums outline-none border-x border-[#E8E0D5] py-2"
                          />
                          <button
                            type="button"
                            onClick={() => updateRowQty(idx, row.returnQty + 1)}
                            disabled={row.returnQty >= row.remainingQty}
                            aria-label="زيادة الكمية"
                            className="min-h-[42px] min-w-[40px] flex items-center justify-center text-[#231710] hover:bg-[#FAF6F0] disabled:opacity-35 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>

                        {row.remainingQty > 1 && row.returnQty < row.remainingQty && (
                          <button
                            type="button"
                            onClick={() => updateRowQty(idx, row.remainingQty)}
                            className="min-h-[42px] px-2.5 rounded-xl bg-white hover:bg-[#231710] hover:text-white border border-[#E8E0D5] text-[11px] font-cairo font-bold cursor-pointer transition"
                          >
                            الكل ({row.remainingQty})
                          </button>
                        )}

                        <div className="flex items-center bg-white border border-[#E8E0D5] rounded-xl p-0.5">
                          <button
                            type="button"
                            onClick={() => updateRowCondition(idx, 'restock')}
                            className={`min-h-[38px] px-2.5 rounded-lg text-[11px] font-cairo font-bold transition cursor-pointer ${
                              row.condition === 'restock' ? 'bg-emerald-600 text-white' : 'text-[#6B5B4E] hover:text-[#231710]'
                            }`}
                          >
                            سليم (مخزن)
                          </button>
                          <button
                            type="button"
                            onClick={() => updateRowCondition(idx, 'damaged')}
                            className={`min-h-[38px] px-2.5 rounded-lg text-[11px] font-cairo font-bold transition cursor-pointer ${
                              row.condition === 'damaged' ? 'bg-[#B83B2B] text-white' : 'text-[#6B5B4E] hover:text-[#231710]'
                            }`}
                          >
                            تالف / هالك
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-cairo font-bold text-[#231710]">٢. طريقة رد المبلغ للعميل:</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {REFUND_METHODS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRefundMethod(opt.id)}
                className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-cairo font-bold border transition cursor-pointer ${
                  refundMethod === opt.id
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {refundMethod === 'vip_wallet' && (
          <div>
            <label className="block text-xs font-cairo font-bold text-[#231710] mb-1">
              رقم موبايل العميل لإضافة رصيد المرتجع بالمحفظة:
            </label>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="w-full min-h-[42px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
            />
          </div>
        )}

        <div className="space-y-2">
          <label className="block text-xs font-cairo font-bold text-[#231710]">
            ٣. سبب الاسترجاع <span className="text-[#B83B2B]">*</span> (اختر سبباً سريعاً أو اكتب سبباً يدوياً):
          </label>
          <div className="flex flex-wrap gap-1.5">
            {POS_RETURN_QUICK_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  setManualReasonMode(false);
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-cairo font-bold border transition cursor-pointer ${
                  reason === preset && !manualReasonMode
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                }`}
              >
                {preset}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setManualReasonMode(true);
                if (isPresetReason) setReason('');
                setTimeout(() => manualInputRef.current?.focus(), 20);
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-cairo font-bold border transition cursor-pointer flex items-center gap-1 ${
                manualReasonMode || (cleanReason.length > 0 && !isPresetReason)
                  ? 'bg-[#D4AF37] text-[#231710] border-[#b89222]'
                  : 'bg-white text-[#9A6836] border-dashed border-[#9A6836] hover:bg-amber-50'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>+ سبب يدوي آخر</span>
            </button>
          </div>
          <input
            ref={manualInputRef}
            type="text"
            required
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (!(POS_RETURN_QUICK_REASONS as readonly string[]).includes(e.target.value)) {
                setManualReasonMode(true);
              }
            }}
            placeholder="اكتب سبب الاسترجاع اليدوي أو أضف تفاصيل إضافية..."
            className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2 text-xs font-bold text-[#231710] outline-none"
          />
        </div>

        <div className="bg-[#FAF6F0] rounded-2xl p-3.5 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-[#6B5B4E]">
            {totals.effectiveRefund <= 0 ? (
              <span className="flex items-center gap-1 font-bold text-amber-800">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>اختر كمية صنف واحد على الأقل أو اضغط &quot;استرجاع الفاتورة بالكامل&quot;</span>
              </span>
            ) : cleanReason.length < 2 ? (
              <span className="flex items-center gap-1 font-bold text-amber-800">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>اختر سبباً سريعاً أو اكتب السبب اليدوي أعلاه لإتمام المرتجع</span>
              </span>
            ) : (
              <span className="flex items-center gap-1 font-bold text-[#231710]">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>جاهز للاعتماد • سيتم تحديث المخزن والدرج وطباعة بون المرتجع فوراً</span>
              </span>
            )}
          </div>
          <div className="text-left tabular-nums">
            <span className="text-[11px] text-[#6B5B4E] block">إجمالي المبلغ المسترد</span>
            <span className="font-cairo font-extrabold text-xl text-[#B83B2B]">
              {totals.effectiveRefund} {currency}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={!canSubmit}
          onClick={handleConfirm}
          className="w-full min-h-[48px] bg-[#B83B2B] hover:bg-[#9e3123] disabled:opacity-40 text-white font-cairo font-extrabold text-sm py-3 rounded-2xl flex items-center justify-center gap-2 cursor-pointer transition"
        >
          <CheckCircle2 className="w-5 h-5" />
          <span>
            {submitting
              ? 'جارٍ اعتماد المرتجع...'
              : `تأكيد المرتجع وطباعة إيصال الاسترداد (${totals.effectiveRefund} ${currency})`}
          </span>
        </button>
      </div>
    </div>
  );
}
