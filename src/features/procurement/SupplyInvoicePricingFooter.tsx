'use client';

import React from 'react';
import { Gift, Percent, ReceiptText } from 'lucide-react';
import { computeSupplyInvoiceTotals } from '@/core/domain/supply-pricing';

interface SupplyInvoicePricingFooterProps {
  subtotalAmount: number;
  discountType: 'amount' | 'percent';
  discountValue: number;
  taxRatePercent: number;
  giftItemsCount: number;
  currency?: string;
  onChangeDiscountType: (type: 'amount' | 'percent') => void;
  onChangeDiscountValue: (value: number) => void;
  onChangeTaxRatePercent: (rate: number) => void;
}

export default function SupplyInvoicePricingFooter({
  subtotalAmount,
  discountType,
  discountValue,
  taxRatePercent,
  giftItemsCount,
  currency = 'ج.م',
  onChangeDiscountType,
  onChangeDiscountValue,
  onChangeTaxRatePercent,
}: SupplyInvoicePricingFooterProps) {
  const summary = computeSupplyInvoiceTotals({
    subtotalAmount,
    discountType,
    discountValue,
    taxRatePercent,
  });

  return (
    <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl p-3.5 space-y-3 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Invoice Discount */}
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-bold text-[#231710] flex items-center gap-1">
              <Percent className="w-3.5 h-3.5 text-[#9A6836]" />
              <span>خصم الفاتورة (اختياري):</span>
            </label>
            <div className="inline-flex rounded-lg border border-[#E8E0D5] overflow-hidden text-[11px] font-bold">
              <button
                type="button"
                onClick={() => onChangeDiscountType('amount')}
                className={`px-2.5 py-1 cursor-pointer transition ${
                  discountType === 'amount'
                    ? 'bg-[#D4AF37] text-[#231710] font-black'
                    : 'bg-[#FAF6F0] text-[#6B5644] hover:bg-[#EFE7DC]'
                }`}
              >
                {currency}
              </button>
              <button
                type="button"
                onClick={() => onChangeDiscountType('percent')}
                className={`px-2.5 py-1 cursor-pointer transition ${
                  discountType === 'percent'
                    ? 'bg-[#D4AF37] text-[#231710] font-black'
                    : 'bg-[#FAF6F0] text-[#6B5644] hover:bg-[#EFE7DC]'
                }`}
              >
                %
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0"
              max={discountType === 'percent' ? 100 : undefined}
              step="any"
              value={discountValue || ''}
              placeholder="0"
              onChange={(e) => onChangeDiscountValue(Math.max(0, Number(e.target.value) || 0))}
              className="w-full min-h-[36px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] tabular-nums outline-none"
            />
            {summary.discountAmount > 0 && (
              <span className="text-[11px] font-black text-rose-700 whitespace-nowrap tabular-nums">
                -{summary.discountAmount.toFixed(2)} {currency}
              </span>
            )}
          </div>
        </div>

        {/* VAT / Tax */}
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-bold text-[#231710] flex items-center gap-1">
              <ReceiptText className="w-3.5 h-3.5 text-[#9A6836]" />
              <span>ضريبة القيمة المضافة (%):</span>
            </label>
            <div className="inline-flex items-center gap-1 text-[11px] font-bold">
              {[0, 14].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeTaxRatePercent(preset)}
                  className={`px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                    Math.abs((taxRatePercent || 0) - preset) < 0.01
                      ? 'bg-[#D4AF37] border-[#B89226] text-[#231710] font-black'
                      : 'bg-[#FAF6F0] border-[#E8E0D5] text-[#6B5644] hover:bg-[#EFE7DC]'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0"
              max="100"
              step="any"
              value={taxRatePercent || ''}
              placeholder="0"
              onChange={(e) =>
                onChangeTaxRatePercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
              }
              className="w-full min-h-[36px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2.5 py-1 text-xs font-bold text-[#231710] tabular-nums outline-none"
            />
            {summary.taxAmount > 0 && (
              <span className="text-[11px] font-black text-amber-800 whitespace-nowrap tabular-nums">
                +{summary.taxAmount.toFixed(2)} {currency}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Live Totals Breakdown */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E8E0D5] tabular-nums">
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-[#6B5644]">
          <span>
            الإجمالي الفرعي:{' '}
            <strong className="text-[#231710]">
              {summary.subtotalAmount.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} {currency}
            </strong>
          </span>
          {summary.discountAmount > 0 && (
            <span className="text-rose-700">
              الخصم: -{summary.discountAmount.toLocaleString('ar-EG', { maximumFractionDigits: 2 })}{' '}
              {currency}
            </span>
          )}
          {summary.taxAmount > 0 && (
            <span className="text-amber-800">
              ضريبة ({summary.taxRatePercent}%): +
              {summary.taxAmount.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} {currency}
            </span>
          )}
          {giftItemsCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 font-black">
              <Gift className="w-3 h-3" />
              <span>يشمل {giftItemsCount} بند هدية مجانية</span>
            </span>
          )}
        </div>

        <div className="text-xs font-black text-[#231710]">
          صافي المستحق للمورد:{' '}
          <span className="text-emerald-700 text-sm">
            {summary.totalAmount.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} {currency}
          </span>
        </div>
      </div>
    </div>
  );
}
