'use client';

import React from 'react';
import type { PosExpense, PosShift } from '@/types/store';
import { Code128BarcodeSvg } from '@/lib/barcode-svg';

const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  packaging: 'أكياس وعلب وتغليف',
  hospitality: 'ضيافة ومشروبات للمحل',
  cleaning: 'نظافة ومستلزمات فرع',
  transport: 'نقل ومشال وتوصيل',
  maintenance: 'صيانة سريعة وأدوات',
  utilities: 'كهرباء ومياه وغاز وإنترنت',
  wages: 'يوميات وعمالة مؤقتة',
  other: 'نثريات تشغيلية أخرى',
};

export function formatExpenseVoucherCode(expense: PosExpense): string {
  const raw = String(expense.id || '')
    .replace(/^exp-off-/i, '')
    .replace(/^exp-/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const tail = raw.length > 8 ? raw.slice(-8) : raw || '0001';
  return `EXP-${tail}`;
}

export function getExpenseCategoryLabelAr(
  categoryKey: string,
  configuredCategories?: Array<{ key: string; label: string }>
): string {
  const found = (configuredCategories || []).find((c) => c.key === categoryKey);
  if (found?.label) return found.label;
  return EXPENSE_CATEGORY_LABELS[categoryKey] || categoryKey || 'نثريات تشغيلية';
}

interface ThermalExpenseVoucherContentProps {
  expense: PosExpense;
  storeName: string;
  storePhone: string;
  currency: string;
  shift?: PosShift | null;
  configuredCategories?: Array<{ key: string; label: string }>;
}

export default function ThermalExpenseVoucherContent({
  expense,
  storeName,
  storePhone,
  currency,
  shift,
  configuredCategories,
}: ThermalExpenseVoucherContentProps) {
  const voucherCode = formatExpenseVoucherCode(expense);
  const categoryLabel = getExpenseCategoryLabelAr(expense.category, configuredCategories);
  const shiftLabel =
    shift?.shiftNumber ||
    (expense.shiftId ? expense.shiftId.replace(/^shift-/i, 'SH-').slice(0, 12) : 'الوردية الحالية');

  return (
    <div>
      <div className="sr-center">
        <div className="sr-black text-sm">{storeName}</div>
        <div className="text-[11px] sr-black">إيصال صرف نقدي من الدرج (فاتورة مصروف)</div>
        {storePhone && <div className="text-[11px]">ت: {storePhone}</div>}
      </div>
      <hr className="sr-divider" />

      <div className="text-[11px] space-y-0.5">
        <div className="sr-row">
          <span>رقم سند الصرف:</span>
          <span className="sr-black" dir="ltr">
            {voucherCode}
          </span>
        </div>
        <div className="sr-row">
          <span>التاريخ والوقت:</span>
          <span>{new Date(expense.createdAt).toLocaleString('ar-EG')}</span>
        </div>
        <div className="sr-row">
          <span>الوردية:</span>
          <span className="sr-bold" dir="ltr">
            {shiftLabel}
          </span>
        </div>
        <div className="sr-row">
          <span>تصنيف المصروف:</span>
          <span className="sr-bold">{categoryLabel}</span>
        </div>
        <div className="sr-row">
          <span>الموظف القائم بالصرف:</span>
          <span className="sr-bold">{expense.createdBy || 'كاشير الفرع'}</span>
        </div>
      </div>

      <hr className="sr-divider" />
      <div className="text-[11px] border border-dashed border-black/50 rounded p-1.5 my-1 space-y-0.5">
        <div className="sr-bold">بيان الصرف:</div>
        <div className="sr-black text-xs">{expense.title}</div>
        {expense.notes && expense.notes !== '[مزامنة طوارئ أوفلاين]' && (
          <div className="text-[11px]">ملاحظات: {expense.notes}</div>
        )}
      </div>

      <div className="sr-total-box sr-row">
        <span>المبلغ المصروف نقداً:</span>
        <span>
          {expense.amount} {currency}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[10px] sr-bold mt-2 pt-1.5 border-t border-dashed border-black/40 text-center">
        <div className="space-y-3">
          <div>توقيع الكاشير</div>
          <div className="border-b border-black/50 mx-2" />
        </div>
        <div className="space-y-3">
          <div>توقيع المستلم</div>
          <div className="border-b border-black/50 mx-2" />
        </div>
      </div>

      <div className="sr-barcode mt-1.5">
        <Code128BarcodeSvg value={voucherCode} height={30} showText={true} />
      </div>
    </div>
  );
}
