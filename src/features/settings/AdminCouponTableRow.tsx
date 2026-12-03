'use client';

import React from 'react';
import { Edit3, Trash2 } from 'lucide-react';
import type { Coupon } from '@/types/store';
import { stripUiEmojis } from '@/lib/defaults';

interface AdminCouponTableRowProps {
  coupon: Coupon;
  isFullAdmin: boolean;
  onToggleActive: (couponId: string) => void;
  onEdit: (coupon: Coupon) => void;
  onDelete: (couponId: string) => void;
}

export default function AdminCouponTableRow({
  coupon: c,
  isFullAdmin,
  onToggleActive,
  onEdit,
  onDelete,
}: AdminCouponTableRowProps) {
  const used = c.usedCount || 0;
  const max = typeof c.maxUses === 'number' && c.maxUses > 0 ? c.maxUses : null;
  const isMaxedOut = Boolean(max !== null && used >= max);
  const isExpiredByDate = Boolean(c.expiresAt && new Date(c.expiresAt).getTime() < Date.now());
  const usagePct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;

  return (
    <tr className="hover:bg-[#FAF6F0]/70 transition">
      <td className="p-2.5 whitespace-nowrap">
        <span className="font-mono font-bold text-xs text-[#231710] bg-[#FAF6F0] px-2.5 py-1 rounded-lg border border-[#E8E0D5]">
          {c.code}
        </span>
      </td>
      <td className="p-2.5 whitespace-nowrap">
        <div className="font-bold text-pistachio-700">
          {c.discountType === 'percentage' ? `${c.value}%` : `${c.value} ج.م`}
        </div>
        <div className="text-[11px] text-[#6B5A4E]">
          {c.discountType === 'percentage' ? 'نسبة مئوية' : 'مبلغ ثابت'}
        </div>
      </td>
      <td className="p-2.5 whitespace-nowrap font-bold text-[#231710]">
        {c.minOrderAmount} ج.م
      </td>
      <td className="p-2.5 whitespace-nowrap min-w-[140px]">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className={isMaxedOut ? 'text-red-700 font-bold' : 'text-[#231710]'}>
              الاستخدام: {used} / {max ?? 'مفتوح'}
            </span>
            {isMaxedOut && (
              <span className="bg-red-100 text-red-700 px-1.5 py-0.5 rounded text-[11px] font-bold">
                مكتمل الحد
              </span>
            )}
          </div>
          {max !== null && (
            <div className="w-full h-1.5 bg-[#FAF6F0] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${isMaxedOut ? 'bg-red-500' : 'bg-pistachio-600'}`}
                style={{ width: `${usagePct}%` }}
              />
            </div>
          )}
          <div className="text-[11px]">
            {c.expiresAt ? (
              isExpiredByDate ? (
                <span className="text-red-600 font-bold">منتهي ({c.expiresAt.slice(0, 10)})</span>
              ) : (
                <span className="text-[#9A6836] font-bold">ينتهي: {c.expiresAt.slice(0, 10)}</span>
              )
            ) : (
              <span className="text-[#6B5A4E]">مفتوح المدة</span>
            )}
          </div>
        </div>
      </td>
      <td className="p-2.5 text-xs text-[#6B5A4E]">{stripUiEmojis(c.description || '')}</td>
      <td className="p-2.5 whitespace-nowrap text-center">
        <button
          type="button"
          disabled={!isFullAdmin}
          onClick={() => onToggleActive(c.id)}
          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
            c.active && !isExpiredByDate && !isMaxedOut
              ? 'bg-pistachio-50 text-pistachio-700 border-pistachio-200'
              : c.active && (isExpiredByDate || isMaxedOut)
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-[#FAF6F0] text-[#6B5A4E] border-[#E8E0D5]'
          }`}
        >
          {!c.active
            ? 'متوقف'
            : isExpiredByDate
              ? 'منتهي الصلاحية'
              : isMaxedOut
                ? 'مكتمل العدد'
                : 'فعال'}
        </button>
      </td>
      {isFullAdmin && (
        <td className="p-2.5 whitespace-nowrap text-center">
          <div className="flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(c)}
              className="p-1.5 bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-[#231710] rounded-lg"
              title="تعديل"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(c.id)}
              className="text-red-500 hover:bg-red-50 p-1.5 rounded-lg"
              title="حذف"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      )}
    </tr>
  );
}
