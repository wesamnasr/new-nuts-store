'use client';

import React, { useRef } from 'react';
import { Printer, X } from 'lucide-react';
import type { StoreSettings, SupplierPaymentRecord } from '@/types/store';
import { TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { getResolvedReceiptConfig } from '@/lib/defaults';
import { buildThermalReceiptPrintHtml } from '@/components/receipt/ThermalReceiptDocument';
import { Code128BarcodeSvg } from '@/lib/barcode-svg';

interface SupplierPaymentVoucherModalProps {
  payment: SupplierPaymentRecord | null;
  remainingSupplierBalance?: number;
  currency: string;
  settings?: StoreSettings;
  onClose: () => void;
}

export function formatSupplierPaymentCode(payment: SupplierPaymentRecord): string {
  const clean = String(payment.id || '')
    .replace(/^sup-pay-/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const tail = clean.length > 8 ? clean.slice(-8) : clean || '0001';
  return `SPY-${tail}`;
}

export default function SupplierPaymentVoucherModal({
  payment,
  remainingSupplierBalance,
  currency,
  settings,
  onClose,
}: SupplierPaymentVoucherModalProps) {
  const printRef = useRef<HTMLDivElement | null>(null);
  if (!payment) return null;

  const receiptConfig = getResolvedReceiptConfig(settings);
  const storeName =
    receiptConfig.customStoreName.trim() || settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const storePhone = settings?.supportPhone || settings?.whatsappNumber || '';
  const voucherCode = formatSupplierPaymentCode(payment);
  const accountLabel = TREASURY_ACCOUNT_META[payment.accountId]?.label || payment.accountId;

  const handlePrint = async () => {
    if (!printRef.current) return;
    const html = buildThermalReceiptPrintHtml({
      receiptHtml: printRef.current.innerHTML,
      title: `إيصال سداد مورد ${voucherCode}`,
      config: receiptConfig,
      isSticker: false,
      baseUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
    });

    const desktopBridge =
      typeof window !== 'undefined'
        ? (
            window as unknown as {
              mizanDesktop?: {
                isDesktop?: boolean;
                printSilent?: (p: {
                  html: string;
                  paperWidthMm?: number;
                  openDrawer?: boolean;
                  mode?: string;
                }) => Promise<{ ok: boolean }>;
              };
            }
          ).mizanDesktop
        : undefined;

    if (desktopBridge?.isDesktop && desktopBridge.printSilent) {
      const res = await desktopBridge.printSilent({
        html,
        paperWidthMm: 80,
        openDrawer: false,
        mode: 'supplier_payment',
      });
      if (res?.ok) return;
    }

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.width = '80mm';
    iframe.style.height = '1800px';
    iframe.style.opacity = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      window.print();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 2000);
    }, 180);
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[330px] flex flex-col items-center">
        <div className="w-full bg-[#231710] text-white rounded-t-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="font-cairo font-extrabold text-xs">إيصال سداد دفعة لمورد</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handlePrint()}
              className="px-2.5 py-1 rounded-lg bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] font-cairo font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="w-full bg-white text-black px-3.5 py-3 border-x border-b border-slate-300 rounded-b-xl shadow-2xl">
          <div ref={printRef}>
            <div className="sr-center">
              <div className="sr-black text-sm">{storeName}</div>
              <div className="text-[11px] sr-black">سند صرف — دفعة سداد لمورد</div>
              {storePhone && <div className="text-[11px]">ت: {storePhone}</div>}
            </div>
            <hr className="sr-divider" />

            <div className="text-[11px] space-y-0.5 tabular-nums">
              <div className="sr-row">
                <span>رقم سند السداد:</span>
                <span className="sr-black" dir="ltr">
                  {voucherCode}
                </span>
              </div>
              <div className="sr-row">
                <span>التاريخ والوقت:</span>
                <span>{new Date(payment.createdAt).toLocaleString('ar-EG')}</span>
              </div>
              <div className="sr-row">
                <span>اسم المورد:</span>
                <span className="sr-black">{payment.supplierName}</span>
              </div>
              {payment.invoiceNumber && (
                <div className="sr-row">
                  <span>رقم فاتورة التوريد:</span>
                  <span className="sr-bold" dir="ltr">
                    #{payment.invoiceNumber}
                  </span>
                </div>
              )}
              <div className="sr-row">
                <span>حساب السداد:</span>
                <span className="sr-bold">{accountLabel}</span>
              </div>
              {payment.reference && (
                <div className="sr-row">
                  <span>مرجع التحويل:</span>
                  <span dir="ltr">{payment.reference}</span>
                </div>
              )}
              <div className="sr-row">
                <span>المسؤول:</span>
                <span>{payment.recordedBy || 'الإدارة المالية'}</span>
              </div>
            </div>

            {payment.notes && (
              <div className="text-[11px] border border-dashed border-black/40 rounded p-1.5 my-1.5">
                ملاحظات: {payment.notes}
              </div>
            )}

            <div className="sr-total-box sr-row my-1.5 tabular-nums">
              <span>المبلغ المسدد للمورد:</span>
              <span>
                {payment.amount.toLocaleString('ar-EG')} {currency}
              </span>
            </div>

            {typeof remainingSupplierBalance === 'number' && (
              <div className="sr-row text-[11px] sr-bold tabular-nums">
                <span>الرصيد المتبقي للمورد بعد السداد:</span>
                <span>
                  {remainingSupplierBalance.toLocaleString('ar-EG')} {currency}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 text-[10px] sr-bold mt-3 pt-1.5 border-t border-dashed border-black/40 text-center">
              <div className="space-y-3">
                <div>توقيع المحاسب / الإدارة</div>
                <div className="border-b border-black/50 mx-2" />
              </div>
              <div className="space-y-3">
                <div>توقيع المستلم (المورد)</div>
                <div className="border-b border-black/50 mx-2" />
              </div>
            </div>

            <div className="sr-barcode mt-1.5">
              <Code128BarcodeSvg value={voucherCode} height={30} showText={true} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
