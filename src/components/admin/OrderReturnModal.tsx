'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Minus, Pencil, Plus, RotateCcw, WifiOff, X } from 'lucide-react';
import { Order, PosReturnItem, PosReturnRecord } from '@/types/store';
import {
  buildOfflineReturnRecord,
  enqueuePosOfflineReturn,
} from '@/lib/pos-offline-returns';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

interface OrderReturnModalProps {
  order: Order | null;
  adminToken?: string | null;
  actorUsername?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const QUICK_REASONS = [
  'العميل غيّر رأيه',
  'استبدال بصنف آخر',
  'خطأ في الوزن أو الصنف',
  'مشكلة جودة أو تغليف',
  'إلغاء طلب أونلاين بعد الاستلام',
] as const;

export default function OrderReturnModal({
  order,
  adminToken,
  actorUsername,
  onClose,
  onSuccess,
}: OrderReturnModalProps) {
  const [rows, setRows] = useState<
    Array<{
      cartItemId?: string;
      productId: string;
      productName: string;
      weightLabel: string;
      maxQty: number;
      returnQty: number;
      unitPrice: number;
      weightGrams?: number;
      condition: 'restock' | 'damaged';
    }>
  >([]);
  const [reason, setReason] = useState('');
  const [manualReasonMode, setManualReasonMode] = useState(false);
  const [refundMethod, setRefundMethod] = useState<PosReturnRecord['refundMethod']>('cash');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const reasonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!order) return;
    const multiLineIds = new Set<string>();
    const counts = new Map<string, number>();
    for (const oi of order.items || []) {
      counts.set(oi.productId, (counts.get(oi.productId) || 0) + 1);
    }
    counts.forEach((cnt, pid) => {
      if (cnt > 1) multiLineIds.add(pid);
    });
    setRows(
      (order.items || [])
        .map((it) => {
          const prevReturned = (order.returnRecords || []).reduce((sum, rec) => {
            const matchedPrev = (rec.items || []).find((pi) => {
              if (it.cartItemId && pi.cartItemId) {
                return pi.cartItemId === it.cartItemId;
              }
              if (pi.productId !== it.productId) return false;
              if (!multiLineIds.has(it.productId)) return true;
              if (pi.weightGrams && it.customWeightGrams) {
                return Math.abs(pi.weightGrams - it.customWeightGrams) < 0.5;
              }
              return !it.weightLabel || !pi.unitLabel || pi.unitLabel === it.weightLabel;
            });
            return sum + (matchedPrev?.returnQty || 0);
          }, 0);
          const remainingQty = Math.max(0, (Number(it.quantity) || 1) - prevReturned);
          return {
            cartItemId: it.cartItemId,
            productId: it.productId,
            productName: it.productName,
            weightLabel: it.weightLabel || '',
            maxQty: remainingQty,
            returnQty: remainingQty,
            unitPrice: Number(it.unitPrice) || 0,
            weightGrams: it.customWeightGrams,
            condition: 'restock' as const,
          };
        })
        .filter((r) => r.maxQty > 0)
    );
    setReason('');
    setManualReasonMode(false);
    if (order.paymentMethod === 'credit' || (order.creditDueAmount || 0) > 0) {
      setRefundMethod('credit_deduction');
    } else if (order.paymentMethod === 'cod') {
      setRefundMethod('cash');
    } else {
      setRefundMethod('original_electronic');
    }
    setErrorMsg('');
  }, [order]);

  if (!order) return null;

  const isOfflineOrder =
    Boolean(order.offlinePendingSync) || isBrowserNetworkOffline();
  const netOrderGoods = Math.max(0, (order.total || 0) - (order.shippingCost || 0));
  const prorationRatio =
    order.subtotal > 0 ? Math.min(1, Math.max(0, netOrderGoods / order.subtotal)) : 1;
  const alreadyReturned = Number(order.returnedAmountTotal || 0);
  const maxRefundable = Math.max(0, Math.round((order.total - alreadyReturned) * 100) / 100);

  const computedRefund = Math.min(
    maxRefundable,
    Math.round(
      rows.reduce((sum, r) => sum + r.returnQty * r.unitPrice * prorationRatio, 0) * 100
    ) / 100
  );

  const updateQty = (idx: number, next: number) => {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, returnQty: Math.max(0, Math.min(r.maxQty, next)) } : r))
    );
  };

  const queueReturnLocally = async (selectedItems: PosReturnItem[], cleanReason: string) => {
    const localRec = buildOfflineReturnRecord({
      orderId: order.id,
      orderNumber: order.orderNumber,
      items: selectedItems,
      refundMethod,
      reason: cleanReason,
      customerPhone: order.customerPhone || undefined,
      processedBy: actorUsername || 'الإدارة (أوفلاين)',
      processedByUsername: actorUsername || undefined,
      shiftId: order.shiftId,
      registerId: order.registerId,
      allowNoShiftRefund: true,
    });
    enqueuePosOfflineReturn(localRec);
    onSuccess(
      `تم تسجيل المرتجع محلياً (أوفلاين) للفاتورة #${order.orderNumber} بقيمة ${localRec.totalRefundAmount} ج.م (${cleanReason}) — سيُزامن تلقائياً عند عودة الإنترنت`
    );
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      setErrorMsg('يرجى اختيار سبب أو إدخال سبب الارتجاع اليدوي أولاً (إلزامي)');
      return;
    }

    const selectedItems: PosReturnItem[] = rows
      .filter((r) => r.returnQty > 0)
      .map((r) => ({
        cartItemId: r.cartItemId,
        productId: r.productId,
        productName: r.productName,
        returnQty: r.returnQty,
        weightGrams: r.weightGrams,
        unitLabel: r.weightLabel,
        refundAmount: Math.round(r.returnQty * r.unitPrice * prorationRatio * 100) / 100,
        condition: r.condition,
      }));

    if (selectedItems.length === 0) {
      setErrorMsg('يرجى تحديد كمية للاسترجاع في صنف واحد على الأقل');
      return;
    }

    setSubmitting(true);
    try {
      if (isOfflineOrder) {
        await queueReturnLocally(selectedItems, cleanReason);
        return;
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers['Authorization'] = `Bearer ${adminToken}`;
        headers['x-admin-token'] = adminToken;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          action: 'create_return',
          orderId: order.id,
          items: selectedItems,
          refundMethod,
          reason: cleanReason,
          allowNoShiftRefund: true,
          customerPhone: order.customerPhone || undefined,
        }),
      }).finally(() => clearTimeout(timeoutId));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || 'تعذر تنفيذ عملية الارتجاع');
        return;
      }
      onSuccess(
        `تم تسجيل مرتجع للفاتورة #${order.orderNumber} بقيمة ${computedRefund} ج.م (${cleanReason})`
      );
      onClose();
    } catch {
      await queueReturnLocally(selectedItems, cleanReason);
    } finally {
      setSubmitting(false);
    }
  };

  const isPresetReason = (QUICK_REASONS as readonly string[]).includes(reason);

  return (
    <div className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-xl w-full p-5 border border-slate-200 shadow-2xl space-y-4 my-auto"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h3 className="font-cairo font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4 text-rose-600" />
              <span>
                ارتجاع فاتورة {order.orderSource === 'pos' ? 'كاشير' : 'أونلاين'} #{order.orderNumber}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              العميل: {order.customerName} • المتاح للاسترداد: {maxRefundable} ج.م
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isOfflineOrder && (
          <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-xl px-3 py-2 text-[11px] font-bold flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
            <span>وضع أوفلاين: سيُحفظ المرتجع محلياً ويظهر فوراً في التقارير، ويُزامن تلقائياً عند عودة الإنترنت.</span>
          </div>
        )}

        {/* Quick Select All / Reset */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-800">١. الأصناف والكميات:</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRows((prev) => prev.map((r) => ({ ...r, returnQty: r.maxQty })))}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02f] text-[#231710] font-cairo font-extrabold text-[11px] cursor-pointer"
            >
              استرجاع الكل
            </button>
            <button
              type="button"
              onClick={() => setRows((prev) => prev.map((r) => ({ ...r, returnQty: 0 })))}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
            >
              تصفير
            </button>
          </div>
        </div>

        {/* Items to return */}
        <div className="space-y-2 max-h-56 overflow-y-auto">
          {rows.map((row, idx) => (
            <div
              key={idx}
              className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                row.returnQty > 0 ? 'bg-rose-50/50 border-rose-200' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="font-bold text-slate-900 truncate">{row.productName}</div>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  {row.weightLabel} • سعر الوحدة: {row.unitPrice} ج.م • المتاح: {row.maxQty}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center bg-white border border-slate-300 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, condition: 'restock' } : r)))
                    }
                    className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      row.condition === 'restock' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    سليم
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, condition: 'damaged' } : r)))
                    }
                    className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      row.condition === 'damaged' ? 'bg-rose-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    تالف
                  </button>
                </div>

                <div className="flex items-center bg-white border border-slate-300 rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => updateQty(idx, row.returnQty - 1)}
                    disabled={row.returnQty <= 0}
                    className="min-h-[36px] min-w-[34px] flex items-center justify-center hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={row.maxQty}
                    value={row.returnQty}
                    onChange={(e) => updateQty(idx, Number(e.target.value) || 0)}
                    className="w-11 py-1 text-center text-xs font-bold tabular-nums outline-none border-x border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => updateQty(idx, row.returnQty + 1)}
                    disabled={row.returnQty >= row.maxQty}
                    className="min-h-[36px] min-w-[34px] flex items-center justify-center hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Refund Method */}
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1.5">٢. طريقة رد المبلغ</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: 'cash' as const, label: 'نقدي (كاش)' },
              { id: 'original_electronic' as const, label: 'تحويل إلكتروني' },
              { id: 'vip_wallet' as const, label: 'رصيد محفظة' },
              { id: 'credit_deduction' as const, label: 'خصم آجل' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setRefundMethod(m.id)}
                className={`min-h-[38px] py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                  refundMethod === m.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mandatory Return Reason (Quick Presets + Manual Mode) */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-900">
            ٣. سبب الارتجاع <span className="text-rose-600">* (اختر جاهزاً أو اكتب يدوياً)</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  setManualReasonMode(false);
                }}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                  reason === preset && !manualReasonMode
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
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
                setTimeout(() => reasonInputRef.current?.focus(), 20);
              }}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition flex items-center gap-1 ${
                manualReasonMode || (reason.trim().length > 0 && !isPresetReason)
                  ? 'bg-[#D4AF37] text-[#231710] border-[#b89222]'
                  : 'bg-white text-slate-800 border-dashed border-slate-400 hover:bg-amber-50'
              }`}
            >
              <Pencil className="w-3 h-3" />
              <span>+ سبب يدوي آخر</span>
            </button>
          </div>
          <input
            ref={reasonInputRef}
            type="text"
            required
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (!(QUICK_REASONS as readonly string[]).includes(e.target.value)) {
                setManualReasonMode(true);
              }
            }}
            placeholder="اكتب سبب الارتجاع اليدوي بالتفصيل..."
            className="w-full min-h-[42px] bg-white border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold outline-none"
          />
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
          <div>
            <span className="text-[11px] text-slate-500 block">إجمالي المبلغ المسترد</span>
            <span className="font-cairo font-black text-lg text-rose-700 tabular-nums">
              {computedRefund} ج.م
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting || computedRefund <= 0 || reason.trim().length < 2}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-40 transition"
            >
              {submitting ? 'جاري التنفيذ...' : 'تأكيد الارتجاع الآن'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
