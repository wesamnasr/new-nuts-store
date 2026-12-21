'use client';

import React from 'react';
import { MapPin } from 'lucide-react';
import type { DeliveryMethodType } from '@/types/store';

interface CheckoutAddressFieldsProps {
  deliveryMethod: DeliveryMethodType;
  selectedGovernorate: string;
  cityName: string;
  addressArea: string;
  setAddressArea: (v: string) => void;
  addressStreet: string;
  setAddressStreet: (v: string) => void;
  addressDetails: string;
  setAddressDetails: (v: string) => void;
  address: string;
  setAddress: (v: string) => void;
  customerAltPhone: string;
  setCustomerAltPhone: (v: string) => void;
  notes: string;
  setNotes: (v: string) => void;
}

export default function CheckoutAddressFields({
  deliveryMethod,
  selectedGovernorate,
  cityName,
  addressArea,
  setAddressArea,
  addressStreet,
  setAddressStreet,
  addressDetails,
  setAddressDetails,
  address,
  setAddress,
  customerAltPhone,
  setCustomerAltPhone,
  notes,
  setNotes,
}: CheckoutAddressFieldsProps) {
  if (deliveryMethod === 'store_pickup') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#F0EAE0]">
        <div>
          <label className="text-xs font-bold text-[#231710] block mb-1.5">
            موعد الاستلام المفضل (اختياري):
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="مثال: الساعة 9 مساءً"
            className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none transition"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-[#231710] block mb-1.5">
            ملاحظات إضافية (اختياري):
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="مثال: تحضير سريع قبل الوصول..."
            className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs focus:outline-none transition"
          />
        </div>
      </div>
    );
  }

  const isGovernorates = deliveryMethod === 'governorate_shipping';

  return (
    <div className="pt-3 border-t border-[#F0EAE0] space-y-3.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-bold text-[#231710] inline-flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-[#9A6836]" />
          <span>
            {isGovernorates
              ? `العنوان التفصيلي داخل محافظة ${selectedGovernorate}`
              : `العنوان التفصيلي داخل ${cityName}`}
          </span>
        </span>
        <span className="text-[11px] font-medium text-[#6E5D4F]">
          {isGovernorates ? 'المحافظة ← المنطقة / الحي ← الشارع ← العمارة' : 'المنطقة ← الشارع ← العمارة'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {isGovernorates && (
          <div>
            <label className="text-xs font-bold text-[#231710] block mb-1.5">
              المنطقة / المركز / الحي *
            </label>
            <input
              type="text"
              required
              value={addressArea}
              onChange={(e) => setAddressArea(e.target.value)}
              placeholder="مثال: مدينة نصر، ٦ أكتوبر، المعادي، سمالوط، المنصورة..."
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none transition"
            />
          </div>
        )}

        <div className={isGovernorates ? '' : 'sm:col-span-2'}>
          <label className="text-xs font-bold text-[#231710] block mb-1.5">
            اسم الشارع *
          </label>
          <input
            type="text"
            required
            value={addressStreet}
            onChange={(e) => setAddressStreet(e.target.value)}
            placeholder="مثال: شارع الجمهورية، شارع عباس العقاد، شارع المحطة..."
            className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none transition"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="text-xs font-bold text-[#231710] block mb-1.5">
            رقم العمارة / الدور / الشقة وأقرب علامة مميزة (اختياري)
          </label>
          <input
            type="text"
            value={addressDetails}
            onChange={(e) => setAddressDetails(e.target.value)}
            placeholder="مثال: عمارة ١٢، الدور الثالث، شقة ٦ — بجوار مسجد أو صيدلية..."
            className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none transition"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-[#231710] block mb-1.5">
            رقم موبايل بديل للمندوب (اختياري)
          </label>
          <input
            type="tel"
            dir="ltr"
            value={customerAltPhone}
            onChange={(e) => setCustomerAltPhone(e.target.value)}
            placeholder="01112345678"
            className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-medium text-right tabular-nums focus:outline-none transition"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-[#231710] block mb-1.5">
            ملاحظات إضافية (اختياري)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="مثال: الاتصال قبل الوصول بنصف ساعة..."
            className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-xs focus:outline-none transition"
          />
        </div>
      </div>
    </div>
  );
}
