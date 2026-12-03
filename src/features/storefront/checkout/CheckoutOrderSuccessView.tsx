'use client';

import React from 'react';
import Link from 'next/link';
import { CheckCircle2, MessageCircle, PackageSearch, Printer } from 'lucide-react';
import type { Order, StoreSettings } from '@/types/store';
import { formatWhatsAppPhone } from '@/lib/validation';
import SupermarketReceiptModal from '@/components/SupermarketReceiptModal';
import { buildOrderWhatsAppMessage } from './checkout.helpers';

interface CheckoutOrderSuccessViewProps {
  completedOrder: Order;
  settings?: StoreSettings;
  storeName: string;
  storeAddress: string;
  currency: string;
  enableVipWallet: boolean;
  showReceiptModal: boolean;
  setShowReceiptModal: (show: boolean) => void;
}

export default function CheckoutOrderSuccessView({
  completedOrder,
  settings,
  storeName,
  storeAddress,
  currency,
  enableVipWallet,
  showReceiptModal,
  setShowReceiptModal,
}: CheckoutOrderSuccessViewProps) {
  const whatsappNumber = formatWhatsAppPhone(settings?.whatsappNumber);
  const whatsappMessage = buildOrderWhatsAppMessage({
    order: completedOrder,
    storeName,
    storeAddress,
    currency,
    enableVipWallet,
  });
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`;

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#E8E0D5] text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#EEF5F0] text-[#3B6E4C] flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>

        <div className="space-y-1">
          <span className="text-xs font-bold text-[#3B6E4C]">تم تسجيل الطلب بنجاح</span>
          <h1 className="font-cairo text-xl sm:text-2xl font-bold text-[#231710] pt-1">
            شكراً لك يا {completedOrder.customerName}
          </h1>
          <p className="text-xs text-[#6E5D4F]">
            وصل طلبك لشاشة التجهيز في {storeName} ({storeAddress})
          </p>
          {settings?.storefrontCheckoutSuccessNote && (
            <div className="mt-2 bg-amber-50 border border-amber-200 text-amber-950 rounded-xl px-3.5 py-2 text-xs font-bold">
              {settings.storefrontCheckoutSuccessNote}
            </div>
          )}
        </div>

        <div className="bg-[#FAF6F0] p-4 rounded-xl border border-[#E8E0D5] space-y-2.5 text-right text-xs tabular-nums">
          <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2">
            <span className="text-[#6E5D4F]">رقم الطلب</span>
            <span className="font-cairo font-bold text-sm text-[#231710] bg-white px-2.5 py-0.5 rounded-lg border border-[#E8E0D5]">
              {completedOrder.orderNumber}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#6E5D4F]">طريقة الاستلام</span>
            <span className="font-bold text-[#231710]">{completedOrder.governorate}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#6E5D4F]">الإجمالي النهائي</span>
            <span className="font-cairo font-bold text-base text-[#231710]">
              {completedOrder.total} {currency}
            </span>
          </div>
          {enableVipWallet && (completedOrder.vipCashbackEarned || 0) > 0 && (
            <div className="bg-[#EEF5F0] p-2.5 rounded-xl border border-[#D4E8DA] space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#2F5A3D]">كاش باك مضاف لمحفظة VIP:</span>
                <span className="font-bold text-[#2F5A3D]">
                  +{completedOrder.vipCashbackEarned} {currency}
                </span>
              </div>
              <p className="text-[11px] text-[#2F5A3D]/90">
                الرصيد محفوظ برقم موبايلك فقط ومش بيتشارك مع أي جهة تانية.
              </p>
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-1">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="w-full py-3 px-4 rounded-xl bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] font-cairo font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition"
          >
            <MessageCircle className="w-4 h-4 text-emerald-400" />
            <span>إرسال تفاصيل الطلب عبر واتساب</span>
          </a>

          <button
            type="button"
            onClick={() => setShowReceiptModal(true)}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <Printer className="w-4 h-4" />
            <span>عرض وطباعة الفاتورة</span>
          </button>

          <div className={`grid ${enableVipWallet ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5`}>
            <Link
              href={`/track?q=${encodeURIComponent(completedOrder.orderNumber)}&p=${encodeURIComponent((completedOrder.customerPhone || '').slice(-4))}`}
              className="py-2.5 px-3 rounded-xl bg-[#FAF6F0] hover:bg-[#F4EFE6] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <PackageSearch className="w-3.5 h-3.5" />
              <span>تتبع حالة الطلب</span>
            </Link>
            {enableVipWallet && (
              <Link
                href="/vip"
                className="py-2.5 px-3 rounded-xl bg-[#FAF6F0] hover:bg-[#F4EFE6] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <span>محفظة VIP</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {showReceiptModal && (
        <SupermarketReceiptModal
          order={completedOrder}
          mode="receipt"
          settings={settings}
          onClose={() => setShowReceiptModal(false)}
        />
      )}
    </div>
  );
}
