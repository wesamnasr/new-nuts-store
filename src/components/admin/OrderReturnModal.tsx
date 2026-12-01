'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { Order, PosReturnItem } from '@/types/store';

interface OrderReturnModalProps {
  order: Order | null;
  adminToken?: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const QUICK_REASONS = [
  'العميل غيّر رأيه',
  'استبدال بصنف آخر',
  'خطأ في الوزن أو الصنف',
  'مشكلة جودة أو تغليف',
  'إلغاء طلب أونلاين بعد الاستلام',
];

export default function OrderReturnModal({
  order,
  adminToken,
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
  const [refundMethod, setRefundMethod] = useState<'cash' | 'original_electronic' | 'vip_wallet'>(
    'cash'
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!order) return;
    setRows(
      (order.items || [])
        .map((it) => {
          const prevReturned = (order.returnRecords || []).reduce((sum, rec) => {
            const matchedPrev = (rec.items || []).find(
              (pi) =>
                (it.cartItemId && pi.cartItemId === it.cartItemId) ||
                pi.productId === it.productId
            );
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
    setRefundMethod(order.paymentMethod === 'cod' ? 'cash' : 'original_electronic');
    setErrorMsg('');
  }, [order]);

  if (!order) return null;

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      setErrorMsg('يرجى إدخال سبب الارتجاع أولاً (إلزامي)');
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
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers['Authorization'] = `Bearer ${adminToken}`;
        headers['x-admin-token'] = adminToken;
      }
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'create_return',
          orderId: order.id,
          items: selectedItems,
          refundMethod,
          reason: cleanReason,
          allowNoShiftRefund: true,
          customerPhone: order.customerPhone || undefined,
        }),
      });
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
      setErrorMsg('تعذر الاتصال بالخادم أثناء تنفيذ الارتجاع');
    } finally {
      setSubmitting(false);
    }
  };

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
            <p className="text-[11px] text-slate-500 mt-0.5">
              العميل: {order.customerName} • المتاح للاسترداد: {maxRefundable} ج.م
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Items to return */}
        <div className="space-y-2 max-h-56 overflow-y-auto">
          {rows.map((row, idx) => (
            <div
              key={idx}
              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="font-bold text-slate-900 truncate">{row.productName}</div>
                <div className="text-[11px] text-slate-500">
                  {row.weightLabel} • سعر الوحدة: {row.unitPrice} ج.م
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={row.condition}
                  onChange={(e) => {
                    const cond = e.target.value as 'restock' | 'damaged';
                    setRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, condition: cond } : r))
                    );
                  }}
                  className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-bold"
                >
                  <option value="restock">إرجاع للمخزن</option>
                  <option value="damaged">تالف (لا يرجع)</option>
                </select>
                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-500">كمية:</span>
                  <input
                    type="number"
                    min={0}
                    max={row.maxQty}
                    value={row.returnQty}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(row.maxQty, Number(e.target.value) || 0));
                      setRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, returnQty: val } : r))
                      );
                    }}
                    className="w-16 bg-white border border-slate-300 rounded-lg px-2 py-1 text-center text-xs font-bold tabular-nums"
                  />
                  <span className="text-[11px] text-slate-400">/ {row.maxQty}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Refund Method */}
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1.5">طريقة رد المبلغ</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'cash' as const, label: 'نقدي (كاش)' },
              { id: 'original_electronic' as const, label: 'تحويل إلكتروني' },
              { id: 'vip_wallet' as const, label: 'رصيد محفظة' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setRefundMethod(m.id)}
                className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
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

        {/* Mandatory Return Reason */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-900">
            سبب الارتجاع <span className="text-rose-600">* (إلزامي)</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                  reason === preset
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            type="text"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="اكتب سبب الارتجاع بالتفصيل..."
            className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-medium outline-none"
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
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting || computedRefund <= 0 || reason.trim().length < 2}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-40 transition"
            >
              {submitting ? 'جاري التنفيذ...' : 'تأكيد الارتجاع الآن'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
