'use client';

import React from 'react';
import { Check, Copy, Image as ImageIcon, Lock, Upload, X } from 'lucide-react';
import type { PaymentMethod, StoreSettings, VipMember } from '@/types/store';
import { compressReceiptImageToDataUrl } from './checkout.helpers';

interface CheckoutPaymentStepProps {
  paymentOptions: Array<{ id: PaymentMethod; label: string }>;
  paymentMethod: PaymentMethod;
  setPaymentMethod: (m: PaymentMethod) => void;
  enableVipWallet: boolean;
  activeVipMember: VipMember | null;
  currency: string;
  useVipWallet: boolean;
  setUseVipWallet: (v: boolean) => void;
  vipPin: string;
  setVipPin: (v: string) => void;
  settings?: StoreSettings;
  copiedTransferTarget: boolean;
  setCopiedTransferTarget: (v: boolean) => void;
  paymentReference: string;
  setPaymentReference: (v: string) => void;
  paymentReceiptImage: string | null;
  setPaymentReceiptImage: (v: string | null) => void;
  compressingReceipt: boolean;
  setCompressingReceipt: (v: boolean) => void;
  setErrorMsg: (v: string | null) => void;
}

export default function CheckoutPaymentStep({
  paymentOptions,
  paymentMethod,
  setPaymentMethod,
  enableVipWallet,
  activeVipMember,
  currency,
  useVipWallet,
  setUseVipWallet,
  vipPin,
  setVipPin,
  settings,
  copiedTransferTarget,
  setCopiedTransferTarget,
  paymentReference,
  setPaymentReference,
  paymentReceiptImage,
  setPaymentReceiptImage,
  compressingReceipt,
  setCompressingReceipt,
  setErrorMsg,
}: CheckoutPaymentStepProps) {
  const transferTarget =
    paymentMethod === 'vodafone_cash'
      ? settings?.vodafoneCashNumber || '01107677672'
      : settings?.instapayAddress || 'hafsa.roastery@instapay';

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E8E0D5] space-y-4">
      <h2 className="font-cairo text-base font-bold text-[#231710] flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-[#231710] text-white text-xs flex items-center justify-center font-bold">
          2
        </span>
        <span>وسيلة الدفع ومحفظة VIP</span>
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {paymentOptions.map((pm) => (
          <button
            key={pm.id}
            type="button"
            onClick={() => setPaymentMethod(pm.id)}
            className={`min-h-[44px] p-3.5 rounded-xl border text-right text-xs font-bold transition cursor-pointer ${
              paymentMethod === pm.id
                ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
            }`}
          >
            {pm.label}
          </button>
        ))}
      </div>

      {enableVipWallet && paymentMethod === 'vip_wallet' && !activeVipMember && (
        <div className="bg-[#FAF6F0] border border-[#C88A4B]/50 rounded-xl p-3.5 text-xs text-[#231710] space-y-1">
          <p className="font-cairo font-extrabold text-[#9A6836]">
            الاستعلام عن رصيد محفظة VIP
          </p>
          <p className="text-[#5C493C] leading-relaxed">
            اكتب رقم موبايلك في الخطوة ١ أعلاه ليظهر رصيدك المتاح تلقائياً. وإذا كان هذا أول طلب لك، اختر الدفع عند الاستلام أو التحويل الإلكتروني وستحصل تلقائياً على{' '}
            <strong>كاش باك {settings?.vipCashbackPercent ?? 5}%</strong> للطلبات من{' '}
            <strong>{settings?.vipMinOrderForCashback || 150} {currency}</strong> فأكثر.
          </p>
        </div>
      )}

      {enableVipWallet && activeVipMember && (
        <div className="space-y-3 pt-1">
          <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#231710]">
              مرحباً <strong>{activeVipMember.customerName}</strong> — رصيد محفظة VIP المتاح:{' '}
              <strong className="text-[#3B6E4C]">
                {activeVipMember.pointsBalance} {currency}
              </strong>
            </span>
            {activeVipMember.pointsBalance > 0 && (
              <label className="min-h-[40px] flex items-center gap-2 text-xs font-bold text-[#231710] cursor-pointer px-2">
                <input
                  type="checkbox"
                  checked={useVipWallet}
                  onChange={(e) => setUseVipWallet(e.target.checked)}
                  className="accent-[#231710] w-4 h-4"
                />
                <span>خصم من المحفظة</span>
              </label>
            )}
          </div>

          {(useVipWallet || paymentMethod === 'vip_wallet') && activeVipMember.pointsBalance > 0 && (
            <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <label className="text-xs font-bold text-[#231710] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#9A6836]" />
                  <span>الرمز السري لمحفظة VIP (4 أرقام) *</span>
                </label>
                <span className="text-[11px] text-[#6E5D4F] block">
                  {activeVipMember.hasPin
                    ? 'أدخل رمزك السري الشخصي لتأكيد خصم الرصيد'
                    : 'عيّن رمزك السري (4 أرقام) لأول مرة لتأمين محفظتك'}
                </span>
              </div>
              <input
                type="password"
                maxLength={4}
                inputMode="numeric"
                pattern="\d{4}"
                value={vipPin}
                onChange={(e) => setVipPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-32 min-h-[44px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-center text-sm font-mono tracking-widest text-[#231710] focus:outline-none font-bold"
                required
              />
            </div>
          )}
        </div>
      )}

      {(paymentMethod === 'vodafone_cash' || paymentMethod === 'instapay') && (
        <div className="bg-[#FAF6F0] p-4 rounded-xl border border-[#E8E0D5] space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E8E0D5] rounded-xl px-3 py-2.5">
            <div className="min-w-0">
              <span className="text-[11px] text-[#5C493C] block">
                {paymentMethod === 'vodafone_cash'
                  ? 'حوّل المبلغ إلى رقم فودافون كاش:'
                  : 'حوّل المبلغ عبر InstaPay إلى عنوان:'}
              </span>
              <span dir="ltr" className="font-mono font-black text-sm text-[#231710] block">
                {transferTarget}
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(transferTarget);
                  setCopiedTransferTarget(true);
                  setTimeout(() => setCopiedTransferTarget(false), 2000);
                } catch {
                  // ignore clipboard permissions error
                }
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg font-cairo font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                copiedTransferTarget
                  ? 'bg-[#2F5D46] text-white'
                  : 'bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0]'
              }`}
            >
              {copiedTransferTarget ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#9A6836]" />
                  <span>نسخ</span>
                </>
              )}
            </button>
          </div>

          <input
            type="text"
            value={paymentReference}
            onChange={(e) => setPaymentReference(e.target.value)}
            placeholder="اكتب رقم الموبايل المحول منه أو الرقم المرجعي *"
            className="w-full min-h-[44px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2.5 text-xs font-medium focus:outline-none"
          />

          <div className="pt-1 space-y-2">
            <label className="min-h-[44px] flex items-center justify-between gap-2 bg-white hover:bg-[#FCF9F5] border border-dashed border-[#C5B8A8] rounded-xl px-3.5 py-2.5 cursor-pointer transition">
              <div className="flex items-center gap-2 text-[#231710] font-bold">
                <Upload className="w-4 h-4 text-[#9A6836]" />
                <span>
                  {compressingReceipt
                    ? 'جاري ضغط وإرفاق صورة الإيصال...'
                    : paymentReceiptImage
                      ? 'تغيير صورة إيصال التحويل المرفقة'
                      : 'إرفاق صورة إيصال التحويل (Screenshot)'}
                </span>
              </div>
              <span className="text-[11px] text-[#6E5D4F]">اختياري للتأكيد الفوري</span>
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
              <div className="bg-white p-2.5 rounded-xl border border-[#E8E0D5] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src={paymentReceiptImage}
                    alt="إيصال التحويل"
                    className="w-12 h-12 object-cover rounded-lg border border-[#E8E0D5]"
                  />
                  <div>
                    <span className="text-xs font-bold text-[#3B6E4C] flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5" />
                      تم إرفاق صورة إيصال التحويل بنجاح
                    </span>
                    <span className="text-[11px] text-[#6E5D4F] block">
                      ستظهر الصورة مباشرة لدى الكاشير والإدارة لمراجعة التحويل
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentReceiptImage(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center p-1.5 rounded-lg bg-red-50 text-[#B83B2B] hover:bg-red-100 cursor-pointer"
                  title="حذف الصورة"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
