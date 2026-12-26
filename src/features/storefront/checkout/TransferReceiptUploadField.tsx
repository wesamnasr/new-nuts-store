'use client';

import React from 'react';
import { Image as ImageIcon, Upload, X } from 'lucide-react';
import { compressReceiptImageToDataUrl } from './checkout.helpers';

interface TransferReceiptUploadFieldProps {
  paymentReceiptImage: string | null;
  setPaymentReceiptImage: (v: string | null) => void;
  compressingReceipt: boolean;
  setCompressingReceipt: (v: boolean) => void;
  setErrorMsg: (v: string | null) => void;
}

/**
 * Mandatory transfer receipt screenshot uploader shared by /checkout and /product/[slug]
 * so InstaPay & Vodafone Cash orders always arrive with visual payment proof.
 */
export default function TransferReceiptUploadField({
  paymentReceiptImage,
  setPaymentReceiptImage,
  compressingReceipt,
  setCompressingReceipt,
  setErrorMsg,
}: TransferReceiptUploadFieldProps) {
  return (
    <div className="pt-1 space-y-2">
      <label
        className={`min-h-[46px] flex items-center justify-between gap-2 bg-white hover:bg-[#FCF9F5] border-2 border-dashed rounded-xl px-3.5 py-2.5 cursor-pointer transition ${
          paymentReceiptImage
            ? 'border-[#2F5D46]/60'
            : 'border-[#C88A4B]'
        }`}
      >
        <div className="flex items-center gap-2 text-[#231710] font-bold min-w-0">
          <Upload className="w-4 h-4 text-[#9A6836] shrink-0" />
          <span className="truncate">
            {compressingReceipt
              ? 'جاري ضغط وإرفاق صورة الإيصال...'
              : paymentReceiptImage
                ? 'تغيير صورة إيصال التحويل المرفقة'
                : 'إرفاق صورة إيصال التحويل (Screenshot) *'}
          </span>
        </div>
        <span
          className={`text-[11px] font-cairo font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
            paymentReceiptImage
              ? 'bg-[#EEF5F0] text-[#2F5D46]'
              : 'bg-[#FDF2F0] text-[#B91C1C]'
          }`}
        >
          {paymentReceiptImage ? 'تم الإرفاق ✓' : 'إجباري *'}
        </span>
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setCompressingReceipt(true);
            setErrorMsg(null);
            try {
              const compressed = await compressReceiptImageToDataUrl(file);
              setPaymentReceiptImage(compressed);
            } catch (err: any) {
              setErrorMsg(err?.message || 'تعذر معالجة صورة الإيصال');
            } finally {
              setCompressingReceipt(false);
              e.target.value = '';
            }
          }}
        />
      </label>

      {paymentReceiptImage && (
        <div className="bg-white p-2.5 rounded-xl border border-[#D4E8DA] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={paymentReceiptImage}
              alt="إيصال التحويل"
              className="w-12 h-12 object-cover rounded-lg border border-[#E8E0D5] shrink-0"
            />
            <div className="min-w-0">
              <span className="text-xs font-bold text-[#2F5D46] flex items-center gap-1">
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>تم إرفاق صورة إيصال التحويل بنجاح</span>
              </span>
              <span className="text-[11px] text-[#6E5D4F] block">
                ستصل الصورة تلقائياً مع الطلب لمراجعة التحويل فوراً
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPaymentReceiptImage(null)}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center p-1.5 rounded-lg bg-red-50 text-[#B83B2B] hover:bg-red-100 cursor-pointer shrink-0"
            title="حذف الصورة"
            aria-label="حذف صورة إيصال التحويل"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
