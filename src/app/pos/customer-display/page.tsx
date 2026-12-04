'use client';

import React, { useEffect, useState } from 'react';
import { Crown, ShoppingBag, CheckCircle2, Sparkles } from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { getCurrencySymbol, getSafeImageUrl } from '@/lib/defaults';
import ScannableQrCode from '@/components/ui/ScannableQrCode';
import {
  CUSTOMER_DISPLAY_CHANNEL,
  CUSTOMER_DISPLAY_STORAGE_KEY,
  type CustomerDisplaySnapshot,
} from '@/lib/customer-display';

const EMPTY_SNAPSHOT: CustomerDisplaySnapshot = {
  status: 'idle',
  items: [],
  subtotal: 0,
  discount: 0,
  vipRedeemed: 0,
  shipping: 0,
  taxAmount: 0,
  netTotal: 0,
  vipCashbackEarned: 0,
  updatedAt: 0,
};

export default function PosCustomerDisplayPage() {
  const { storeData } = useStore();
  const [snapshot, setSnapshot] = useState<CustomerDisplaySnapshot>(EMPTY_SNAPSHOT);
  const [nowClock, setNowClock] = useState<string>('');

  const storeName =
    snapshot.storeName || storeData?.settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const currency = snapshot.currency || getCurrencySymbol(storeData?.settings);
  const cashbackPct =
    storeData?.settings?.vipCashbackPercent ?? storeData?.settings?.vipCashbackPercentage ?? 5;
  const minCashbackOrder = storeData?.settings?.vipMinOrderForCashback ?? 150;

  useEffect(() => {
    const tick = () => {
      setNowClock(
        new Date().toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    };
    tick();
    const timer = setInterval(tick, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CUSTOMER_DISPLAY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CustomerDisplaySnapshot;
        if (parsed && Array.isArray(parsed.items)) {
          setSnapshot(parsed);
        }
      }
    } catch {}

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
        channel.onmessage = (event) => {
          const next = event.data as CustomerDisplaySnapshot;
          if (next && typeof next === 'object' && Array.isArray(next.items)) {
            setSnapshot(next);
          }
        };
      }
    } catch {}

    const onStorage = (e: StorageEvent) => {
      if (e.key !== CUSTOMER_DISPLAY_STORAGE_KEY || !e.newValue) return;
      try {
        const next = JSON.parse(e.newValue) as CustomerDisplaySnapshot;
        if (next && Array.isArray(next.items)) {
          setSnapshot(next);
        }
      } catch {}
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      try {
        channel?.close();
      } catch {}
    };
  }, []);

  // Automatically return to welcome screen 8 seconds after completed banner
  useEffect(() => {
    if (snapshot.status !== 'completed') return;
    const t = setTimeout(() => {
      setSnapshot((prev) =>
        prev.status === 'completed' ? { ...EMPTY_SNAPSHOT, storeName: prev.storeName, currency: prev.currency } : prev
      );
    }, 8000);
    return () => clearTimeout(t);
  }, [snapshot.status, snapshot.updatedAt]);

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#1B120C] text-[#FAF6F0] flex flex-col justify-between p-6 sm:p-8 select-none"
    >
      {/* Top Header with Official Hafsa Brand Logo */}
      <header className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-[#231710] border-2 border-[#D4AF37]/70 p-1 flex items-center justify-center shadow-lg overflow-hidden shrink-0">
            <img
              src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
              alt={storeName}
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="font-cairo font-black text-xl sm:text-2xl text-[#FAF6F0]">
              {storeName}
            </h1>
            <p className="text-xs sm:text-sm text-[#D4AF37] font-bold">
              تحميص يومي طازج • شفافية كاملة في الوزن والسعر
            </p>
          </div>
        </div>
        <div className="text-left tabular-nums">
          <div className="text-lg sm:text-xl font-cairo font-black text-[#D4AF37]">{nowClock}</div>
          <div className="text-xs text-[#D7C7B7]">شاشة عرض العميل اللحظية</div>
        </div>
      </header>

      {/* Main Dynamic Body */}
      <main className="flex-1 py-6 flex flex-col justify-center">
        {snapshot.status === 'completed' ? (
          <div className="max-w-2xl mx-auto w-full bg-emerald-950/70 border-2 border-emerald-400/60 rounded-3xl p-8 text-center space-y-5 shadow-2xl">
            <div className="w-20 h-20 rounded-full bg-emerald-500 text-white mx-auto flex items-center justify-center shadow-lg">
              <CheckCircle2 className="w-11 h-11" />
            </div>
            <div className="space-y-2">
              <h2 className="font-cairo font-black text-3xl sm:text-4xl text-white">
                شكراً لزيارتكم — بالهناء والشفاء!
              </h2>
              {snapshot.lastCompletedOrderNumber && (
                <p className="text-base text-emerald-200 font-bold tabular-nums">
                  رقم الفاتورة: #{snapshot.lastCompletedOrderNumber}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 tabular-nums">
              <div className="bg-[#231710]/90 border border-[#D4AF37]/40 rounded-2xl p-4">
                <span className="text-xs text-[#D7C7B7] block mb-1">الإجمالي المدفوع</span>
                <span className="font-cairo font-black text-3xl text-[#D4AF37]">
                  {snapshot.lastCompletedTotal ?? snapshot.netTotal} {currency}
                </span>
              </div>
              <div className="bg-[#231710]/90 border border-emerald-400/40 rounded-2xl p-4">
                <span className="text-xs text-emerald-200 block mb-1">الباقي للعميل</span>
                <span className="font-cairo font-black text-3xl text-emerald-300">
                  {snapshot.lastChangeDue ?? 0} {currency}
                </span>
              </div>
            </div>

            {(snapshot.vipCashbackEarned || 0) > 0 && (
              <div className="bg-[#D4AF37] text-[#231710] rounded-2xl px-5 py-3 font-cairo font-black text-base inline-flex items-center gap-2">
                <Sparkles className="w-5 h-5" />
                <span>
                  تمت إضافة +{snapshot.vipCashbackEarned} {currency} كاش باك في محفظة الولاء!
                </span>
              </div>
            )}
          </div>
        ) : snapshot.items.length === 0 ? (
          <div className="max-w-3xl mx-auto w-full text-center space-y-6">
            <div className="inline-flex items-center gap-2 bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#D4AF37] px-5 py-2 rounded-full text-sm font-cairo font-bold">
              <Sparkles className="w-4 h-4" />
              <span>أهلاً ومرحباً بكم في {storeName}</span>
            </div>
            <h2 className="font-cairo font-black text-4xl sm:text-5xl text-white leading-tight">
              بن طازج ومكسرات محمصة يومياً بأعلى جودة
            </h2>
            <div className="bg-[#2B1D14] border-2 border-[#D4AF37]/50 rounded-3xl p-6 max-w-2xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-5 shadow-xl text-right">
              <div className="space-y-2 flex-1">
                <div className="flex items-center gap-2 text-[#D4AF37] font-cairo font-black text-xl">
                  <Crown className="w-6 h-6 shrink-0" />
                  <span>انضم لنادي الولاء واسترد {cashbackPct}% كاش باك فوري!</span>
                </div>
                <p className="text-sm text-[#E8DDD0] leading-relaxed">
                  اذكر رقم موبايلك للكاشير مع أي فاتورة تبدأ من {minCashbackOrder} {currency} ليضاف
                  الكاش باك تلقائياً لمحفظتك، أو امسح الكود بكاميرا هاتفك لفتح محفظة VIP والمتجر.
                </p>
              </div>
              <div className="bg-white p-2.5 rounded-2xl border-2 border-[#D4AF37] text-center shrink-0 shadow-lg">
                <ScannableQrCode
                  value="https://hafsahnuts.com/vip"
                  size={96}
                  fgColor="#231710"
                  bgColor="#FFFFFF"
                  className="mx-auto rounded"
                  ariaLabel="امسح لفتح محفظة VIP محمصة حفصة"
                />
                <span className="text-[11px] font-cairo font-black text-[#231710] block mt-1">
                  امسح لمحفظة VIP
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch max-w-6xl mx-auto w-full">
            {/* Items List */}
            <div className="lg:col-span-8 bg-[#251811] border border-[#D4AF37]/25 rounded-3xl p-5 flex flex-col">
              <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-3 mb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-[#D4AF37]" />
                  <h2 className="font-cairo font-black text-lg text-white">
                    أصناف فاتورتك الحالية ({snapshot.items.length})
                  </h2>
                </div>
                {snapshot.customerName && (
                  <span className="text-xs font-bold bg-[#D4AF37]/20 text-[#D4AF37] px-3 py-1 rounded-full">
                    أهلاً بك، {snapshot.customerName}
                  </span>
                )}
              </div>

              <div className="space-y-2.5 overflow-y-auto max-h-[55vh] pl-1">
                {snapshot.items.map((item, idx) => {
                  const matchedProd = storeData?.products?.find(
                    (p) => p.name === item.name
                  );
                  const thumbSrc = matchedProd?.image
                    ? getSafeImageUrl(matchedProd.image)
                    : null;
                  return (
                    <div
                      key={idx}
                      className="bg-[#1B120C] border border-[#3B2A1E] rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {thumbSrc && (
                          <img
                            src={thumbSrc}
                            alt={item.name}
                            className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/35 bg-[#2B1D14] shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-cairo font-bold text-base sm:text-lg text-white truncate">
                            {item.name}
                          </div>
                          <div className="text-xs sm:text-sm text-[#D7C7B7] truncate" title={item.roastOption || undefined}>
                            {item.weightLabel ? `${item.weightLabel} • ` : ''}
                            الكمية: {item.quantity}
                            {item.roastOption && item.roastOption.length <= 28 ? ` • ${item.roastOption}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-left shrink-0 tabular-nums">
                        <div className="font-cairo font-black text-lg sm:text-xl text-[#D4AF37]">
                          {item.lineTotal} {currency}
                        </div>
                        {item.quantity > 1 && (
                          <div className="text-xs text-[#A99888]">
                            {item.unitPrice} × {item.quantity}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Grand Total Column */}
            <div className="lg:col-span-4 bg-[#251811] border-2 border-[#D4AF37] rounded-3xl p-6 flex flex-col justify-between space-y-5 shadow-2xl tabular-nums">
              <div className="space-y-3 text-sm sm:text-base">
                <div className="flex justify-between text-[#D7C7B7]">
                  <span>المجموع الفرعي:</span>
                  <span className="font-bold text-white">
                    {snapshot.subtotal} {currency}
                  </span>
                </div>
                {snapshot.discount > 0 && (
                  <div className="flex justify-between text-emerald-300 font-bold">
                    <span>الخصم:</span>
                    <span>
                      -{snapshot.discount} {currency}
                    </span>
                  </div>
                )}
                {snapshot.vipRedeemed > 0 && (
                  <div className="flex justify-between text-[#D4AF37] font-bold">
                    <span>خصم محفظة الولاء:</span>
                    <span>
                      -{snapshot.vipRedeemed} {currency}
                    </span>
                  </div>
                )}
                {snapshot.shipping > 0 && (
                  <div className="flex justify-between text-[#D7C7B7]">
                    <span>التوصيل:</span>
                    <span>
                      +{snapshot.shipping} {currency}
                    </span>
                  </div>
                )}
                {snapshot.taxAmount > 0 && (
                  <div className="flex justify-between text-[#D7C7B7]">
                    <span>الضريبة:</span>
                    <span>
                      {snapshot.taxAmount} {currency}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="bg-[#D4AF37] text-[#231710] rounded-2xl p-5 text-center shadow-lg">
                  <span className="block text-sm font-cairo font-extrabold opacity-85">
                    الإجمالي المطلوب للدفع
                  </span>
                  <span className="block font-cairo font-black text-4xl sm:text-5xl mt-1">
                    {snapshot.netTotal} {currency}
                  </span>
                </div>

                {snapshot.vipCashbackEarned > 0 && (
                  <div className="bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 rounded-2xl px-4 py-3 text-center text-xs sm:text-sm font-cairo font-bold">
                    ستكسب +{snapshot.vipCashbackEarned} {currency} كاش باك في محفظتك مع هذه الفاتورة!
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer Strip */}
      <footer className="border-t border-[#D4AF37]/20 pt-3 flex items-center justify-between text-xs text-[#A99888]">
        <span>جميع الأسعار والأوزان محدثة لحظياً من الميزان والكاشير</span>
        <span className="text-[#D4AF37] font-bold">{storeName}</span>
      </footer>
    </div>
  );
}
