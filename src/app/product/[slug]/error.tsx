'use client';

import React from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, RotateCcw } from 'lucide-react';

export default function ProductDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div dir="rtl" className="min-h-[60vh] bg-[#FAF7F2] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-2xl border border-[#E8DFD3] p-6 text-center space-y-4 shadow-sm">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-cairo text-lg font-extrabold text-[#231710]">
            تعذر تحميل صفحة تفاصيل المنتج مؤقتاً
          </h1>
          <p className="text-xs text-[#5C493C] leading-relaxed">
            حدث خطأ غير متوقع أثناء عرض بيانات الصنف. يمكنك إعادة المحاولة الآن أو العودة لتصفح باقي الأصناف.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c49f2e] text-[#231710] font-cairo text-xs font-black flex items-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </button>
          <Link
            href="/shop"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-[#FAF6F0] font-cairo text-xs font-bold flex items-center gap-1.5 transition"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة للمتجر</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
