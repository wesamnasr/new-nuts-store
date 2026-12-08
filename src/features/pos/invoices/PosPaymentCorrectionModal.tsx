'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import type { Order, PaymentMethod } from '@/types/store';

interface PosPaymentCorrectionModalProps {
  order: Order | null;
  currency: string;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    orderId: string;
    newPaymentMethod: PaymentMethod;
    paymentReference?: string;
  }) => Promise<boolean>;
}

const CORRECTION_METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: 'cod', label: 'نقداً (كاش بالدرج)' },
  { id: 'card', label: 'بطاقة بنكية (فيزا)' },
  { id: 'instapay', label: 'إنستاباي (InstaPay)' },
  { id: 'vodafone_cash', label: 'فودافون كاش' },
];

export default function PosPaymentCorrectionModal({
  order,
  currency,
  submitting,
  onClose,
  onConfirm,
}: PosPaymentCorrectionModalProps) {
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('cod');
  const [paymentReference, setPaymentReference] = useState('');

  useEffect(() => {
    if (!order) return;
    const current = order.paymentMethod === 'split' ? 'cod' : order.paymentMethod;
    setSelectedMethod(
      CORRECTION_METHODS.some((m) => m.id === current) ? current : 'cod'
    );
    setPaymentReference(order.paymentReference || '');
  }, [order]);

  if (!order) return null;

  const needsRef = selectedMethod === 'instapay' || selectedMethod === 'vodafone_cash';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onConfirm({
      orderId: order.id,
      newPaymentMethod: selectedMethod,
      paymentReference: paymentReference.trim() || undefined,
    });
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full border border-[#E8E0D5] shadow-2xl overflow-hidden"
      >
        <div className="bg-[#231710] text-[#FAF6F0] px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="font-cairo font-extrabold text-sm text-white">
              تصحيح وسيلة دفع الفاتورة #{order.orderNumber}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 font-cairo">
          <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs text-[#231710] flex items-center justify-between tabular-nums">
            <span>قيمة الفاتورة:</span>
            <strong className="font-extrabold">
              {order.total} {currency}
            </strong>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {CORRECTION_METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMethod(m.id)}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                  selectedMethod === m.id
                    ? 'bg-[#D4AF37] text-[#231710] border-[#C88A4B]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {needsRef && (
            <div className="space-y-1">
              <label className="text-xs font-bold text-[#231710] block">
                رقم العملية المرجعي للتحويل:
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="أدخل رقم المرجع / آخر ٤ أرقام..."
                className="w-full min-h-[40px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710] outline-none"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting || (needsRef && !paymentReference.trim())}
              className="min-h-[40px] px-5 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'جارٍ الحفظ...' : 'حفظ وتحديث الدرج'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
