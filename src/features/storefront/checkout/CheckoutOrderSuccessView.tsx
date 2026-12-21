'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  CheckCircle2,
  Copy,
  MessageCircle,
  PackageSearch,
  Printer,
  ShoppingBag,
} from 'lucide-react';
import type { Order, StoreSettings } from '@/types/store';
import { useStore } from '@/context/StoreContext';
import { formatWhatsAppPhone } from '@/lib/validation';
import SupermarketReceiptModal from '@/components/SupermarketReceiptModal';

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
  currency,
  enableVipWallet,
  showReceiptModal,
  setShowReceiptModal,
}: CheckoutOrderSuccessViewProps) {
  const { trackPixelEvent } = useStore();
  const [copiedOrderNum, setCopiedOrderNum] = useState(false);

  const waNumber = formatWhatsAppPhone(settings?.whatsappNumber);
  const waItemsLines = (completedOrder.items || [])
    .map(
      (it) =>
        `• ${it.productName} (${it.weightLabel}${it.roastOption ? ` - ${it.roastOption}` : ''}) × ${it.quantity}`
    )
    .join('\n');
  const waConfirmText =
    `تأكيد طلب من ${storeName}\n` +
    `رقم الطلب: #${completedOrder.orderNumber}\n` +
    `العميل: ${completedOrder.customerName}\n` +
    `الموبايل: ${completedOrder.customerPhone}\n` +
    `الأصناف:\n${waItemsLines}\n` +
    `العنوان: ${completedOrder.governorate} — ${completedOrder.address}\n` +
    `الإجمالي النهائي: ${completedOrder.total} ${currency}`;
  const waConfirmUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(waConfirmText)}`;

  const handleCopyOrderNumber = async () => {
    try {
      await navigator.clipboard.writeText(completedOrder.orderNumber);
      setCopiedOrderNum(true);
      window.setTimeout(() => setCopiedOrderNum(false), 2000);
    } catch {
      // Ignore clipboard permission denial
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#E8E0D5] text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#EEF5F0] text-[#3B6E4C] flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-bold text-[#3B6E4C]">تم تسجيل الطلب بنجاح</span>
          <h1 className="font-cairo text-xl sm:text-2xl font-bold text-[#231710] pt-0.5">
            شكراً لك يا {completedOrder.customerName}
          </h1>
          <p className="text-xs font-medium text-[#6E5D4F]">
            وصل طلبك لفريق التجهيز تلقائياً وجاري العمل عليه الآن
          </p>
          {settings?.storefrontCheckoutSuccessNote && (
            <div className="mt-2 bg-amber-50 border border-amber-200 text-amber-950 rounded-xl px-3.5 py-2 text-xs font-bold">
              {settings.storefrontCheckoutSuccessNote}
            </div>
          )}
        </div>

        <div className="bg-[#FAF6F0] p-4 rounded-xl border border-[#E8E0D5] space-y-2.5 text-right text-xs tabular-nums">
          <div className="flex items-center justify-between gap-2 border-b border-[#E8E0D5] pb-2.5">
            <span className="text-[#6E5D4F]">رقم الطلب</span>
            <div className="flex items-center gap-1.5">
              <span className="font-cairo font-bold text-sm text-[#231710] bg-white px-2.5 py-1 rounded-lg border border-[#E8E0D5]">
                {completedOrder.orderNumber}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyOrderNumber()}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white hover:bg-[#F4EFE6] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
              >
                {copiedOrderNum ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#3B6E4C]" />
                    <span className="text-[#3B6E4C]">تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ الرقم</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[#6E5D4F] shrink-0">طريقة الاستلام</span>
            <span className="font-bold text-[#231710] text-left">{completedOrder.governorate}</span>
          </div>

          <div className="flex items-center justify-between gap-2">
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
            href={waConfirmUrl}
            target="_blank"
            rel="noreferrer"
            onClick={() =>
              trackPixelEvent('Contact', {
                source: 'checkout_success_whatsapp',
                orderNumber: completedOrder.orderNumber,
                value: completedOrder.total,
                currency: 'EGP',
              })
            }
            className="w-full min-h-[46px] py-3 px-4 rounded-xl bg-[#2F5D46] hover:bg-[#274E3A] text-white font-cairo font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-subtle"
          >
            <MessageCircle className="w-4 h-4" />
            <span>تأكيد الطلب والمتابعة عبر واتساب</span>
          </a>

          <Link
            href="/shop"
            className="w-full min-h-[46px] py-3 px-4 rounded-xl bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] font-cairo font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition"
          >
            <ShoppingBag className="w-4 h-4 text-[#D4AF37]" />
            <span>متابعة التسوق</span>
          </Link>

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href={`/track?q=${encodeURIComponent(completedOrder.orderNumber)}&p=${encodeURIComponent((completedOrder.customerPhone || '').slice(-4))}`}
              className="min-h-[44px] py-2.5 px-3 rounded-xl bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <PackageSearch className="w-4 h-4" />
              <span>تتبع حالة الطلب</span>
            </Link>
            <button
              type="button"
              onClick={() => setShowReceiptModal(true)}
              className="min-h-[44px] py-2.5 px-3 rounded-xl bg-white hover:bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Printer className="w-4 h-4" />
              <span>عرض الفاتورة</span>
            </button>
          </div>

          {enableVipWallet && (
            <Link
              href="/vip"
              className="w-full min-h-[40px] py-2 px-3 rounded-xl bg-[#FAF6F0] hover:bg-[#F4EFE6] text-[#231710] border border-[#E8E0D5] font-cairo font-bold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <span>محفظة ومكافآت VIP</span>
            </Link>
          )}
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
