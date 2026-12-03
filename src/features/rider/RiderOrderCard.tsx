'use client';

import React from 'react';
import {
  Bike,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import type { Order, OrderStatus } from '@/types/store';
import { formatWhatsAppPhone } from '@/lib/validation';
import type { RiderStatusExtraPayload } from './useRiderPortal';

interface RiderOrderCardProps {
  order: Order;
  storeName: string;
  cityName: string;
  currency: string;
  isExpanded: boolean;
  onToggleExpand: () => void;
  actionLoadingId: string | null;
  deliveringOrderId: string | null;
  setDeliveringOrderId: (id: string | null) => void;
  doorPaymentMethod: 'cod' | 'instapay' | 'vodafone_cash';
  setDoorPaymentMethod: (m: 'cod' | 'instapay' | 'vodafone_cash') => void;
  doorCashInput: number;
  setDoorCashInput: (v: number) => void;
  doorPaymentRef: string;
  setDoorPaymentRef: (v: string) => void;
  doorNotes: string;
  setDoorNotes: (v: string) => void;
  failingOrderId: string | null;
  setFailingOrderId: (id: string | null) => void;
  failureReason: string;
  setFailureReason: (v: string) => void;
  failureCustomNote: string;
  setFailureCustomNote: (v: string) => void;
  onUpdateStatus: (
    order: Order,
    newStatus: OrderStatus,
    extraPayload?: RiderStatusExtraPayload
  ) => void;
}

export default function RiderOrderCard({
  order,
  storeName,
  cityName,
  currency,
  isExpanded,
  onToggleExpand,
  actionLoadingId,
  deliveringOrderId,
  setDeliveringOrderId,
  doorPaymentMethod,
  setDoorPaymentMethod,
  doorCashInput,
  setDoorCashInput,
  doorPaymentRef,
  setDoorPaymentRef,
  doorNotes,
  setDoorNotes,
  failingOrderId,
  setFailingOrderId,
  failureReason,
  setFailureReason,
  failureCustomNote,
  setFailureCustomNote,
  onUpdateStatus,
}: RiderOrderCardProps) {
  const isDelivered = order.status === 'delivered';
  const isShipped = order.status === 'shipped';
  const isCod = order.paymentMethod === 'cod';
  const isVillage =
    order.deliveryMethod === 'villages_scheduled' ||
    Boolean(order.villageName) ||
    Boolean(order.deliverySlot);

  return (
    <div
      className={`bg-white rounded-2xl border overflow-hidden transition ${
        isDelivered ? 'border-emerald-200' : 'border-[#E8E0D5] hover:border-[#C5B8A8]'
      }`}
    >
      <div className="p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-bold text-base text-[#231710] tabular-nums">
              #{order.orderNumber}
            </span>
            {isVillage ? (
              <span className="bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] px-2.5 py-0.5 rounded-lg text-[11px] font-medium flex items-center gap-1">
                <Compass className="w-3 h-3 text-[#3B6E4C]" />
                <span>
                  {order.villageName
                    ? order.villageName.startsWith('قرية')
                      ? order.villageName
                      : `منطقة ${order.villageName}`
                    : 'دورة المناطق المجدولة'}
                </span>
              </span>
            ) : (
              <span className="bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] px-2.5 py-0.5 rounded-lg text-[11px] font-medium flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#9A6836]" />
                <span>{cityName} (فوري)</span>
              </span>
            )}
          </div>

          <span
            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
              isDelivered
                ? 'bg-emerald-50 text-[#3B6E4C] border-emerald-200'
                : isShipped
                  ? 'bg-blue-50 text-blue-800 border-blue-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {isDelivered ? 'تم التسليم' : isShipped ? 'جاري التوصيل' : 'جاهز للتحرك'}
          </span>
        </div>

        {order.deliverySlot && (
          <div className="bg-[#FAF6F0] rounded-xl px-3 py-1.5 border border-[#E8E0D5] text-xs text-[#6E5D4F] flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#9A6836]" />
            <span>
              موعد الدورة: <strong className="text-[#231710]">{order.deliverySlot}</strong>
            </span>
          </div>
        )}

        {/* Customer Info & Direct Contacts */}
        <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#E8E0D5] space-y-2.5">
          <div>
            <h4 className="font-bold text-sm text-[#231710]">{order.customerName}</h4>
            <p className="text-xs text-[#6E5D4F] flex items-center gap-1 mt-0.5">
              <MapPin className="w-3 h-3 text-[#9A6836] shrink-0" />
              <span>{order.address}</span>
            </p>
          </div>

          {/* High-Contrast Outdoor Mobile Action Buttons (>= 52px Touch Targets) */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200">
            <a
              href={`tel:${order.customerPhone}`}
              className="min-h-[52px] bg-blue-700 hover:bg-blue-800 text-white py-2.5 px-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition shadow-xs"
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span>اتصال</span>
            </a>

            <a
              href={`https://wa.me/${formatWhatsAppPhone(
                order.customerPhone
              )}?text=${encodeURIComponent(
                `السلام عليكم ورحمة الله يا ${order.customerName}\nمع حضرتك مندوب ${storeName} بخصوص طلبك رقم #${order.orderNumber}.\nأنا في طريقي لحضرتك الآن إلى العنوان: ${order.address}.\nالمبلغ المطلوب: ${
                  isCod ? `${order.total} ${currency} نقداً` : 'تم الدفع مسبقاً'
                }`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[52px] bg-emerald-700 hover:bg-emerald-800 text-white py-2.5 px-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition shadow-xs"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>واتساب</span>
            </a>

            <a
              href={`https://maps.google.com/?q=${encodeURIComponent(
                `${order.address} ${order.governorate || cityName}`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[52px] bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 py-2.5 px-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              <Compass className="w-4 h-4 text-blue-700 shrink-0" />
              <span>الخريطة</span>
            </a>
          </div>
        </div>

        {/* Order Items Collapsible */}
        <div>
          <button
            type="button"
            onClick={onToggleExpand}
            className="w-full min-h-[44px] flex items-center justify-between text-xs font-medium text-[#6E5D4F] hover:text-[#231710] py-2 cursor-pointer"
          >
            <span>أصناف الطلب ({order.items?.length || 0} صنف)</span>
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {isExpanded && (
            <div className="mt-2 bg-[#FAF6F0] rounded-xl p-2.5 text-xs space-y-1.5 border border-[#E8E0D5]">
              {order.items?.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs">
                  <span className="text-[#231710] font-medium">
                    {item.quantity}× {item.productName} (
                    {item.weightLabel || `${item.unitPrice} ج.م`})
                  </span>
                  <span className="text-[#231710] font-bold tabular-nums">
                    {item.unitPrice * item.quantity} ج.م
                  </span>
                </div>
              ))}
              {order.notes && (
                <div className="pt-1.5 border-t border-[#E8E0D5] text-[11px] text-[#B83B2B] font-medium">
                  ملاحظات العميل: {order.notes}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Payment Status & COD Amount */}
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
            isCod
              ? 'bg-amber-50/70 border-amber-200 text-[#231710]'
              : 'bg-emerald-50/70 border-emerald-200 text-[#231710]'
          }`}
        >
          <div>
            <span className="font-bold">
              {isCod ? 'الدفع عند الاستلام (COD)' : 'طريقة الدفع'}
            </span>
            <span className="block text-[11px] text-[#6E5D4F] mt-0.5">
              {isCod
                ? 'يجب تحصيل المبلغ نقداً بالكامل'
                : 'مدفوع إلكترونياً — لا تُحصّل أي مبالغ'}
            </span>
          </div>
          <div className="text-base font-bold tabular-nums">{order.total} ج.م</div>
        </div>

        {/* Action Execution Buttons */}
        {order.status === 'delivery_failed' ? (
          <div className="bg-red-50 border border-red-200 text-[#B83B2B] py-2.5 px-3.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2">
            <span>
              تعذر التسليم — السبب:{' '}
              {order.deliveryFailureReason || order.riderNotes || 'مرتجع للفرع'}
            </span>
            <button
              type="button"
              disabled={actionLoadingId === order.id}
              onClick={() => onUpdateStatus(order, 'shipped')}
              className="bg-white border border-red-300 text-[#231710] px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer shrink-0"
            >
              إعادة محاولة
            </button>
          </div>
        ) : !isDelivered ? (
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              {!isShipped && (
                <button
                  type="button"
                  disabled={actionLoadingId === order.id}
                  onClick={() => onUpdateStatus(order, 'shipped')}
                  className="flex-1 min-h-[44px] bg-[#231710] hover:bg-[#3A271C] text-white py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Bike className="w-4 h-4" />
                  <span>خرج للتوصيل</span>
                </button>
              )}

              <button
                type="button"
                disabled={actionLoadingId === order.id}
                onClick={() => {
                  if (isCod) {
                    setFailingOrderId(null);
                    setDeliveringOrderId(deliveringOrderId === order.id ? null : order.id);
                    setDoorPaymentMethod('cod');
                    setDoorCashInput(order.total);
                    setDoorPaymentRef('');
                    setDoorNotes('');
                  } else {
                    void onUpdateStatus(order, 'delivered');
                  }
                }}
                className="flex-1 min-h-[44px] bg-[#3B6E4C] hover:bg-[#2F5A3D] text-white py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isCod ? `تم التسليم وتحصيل (${order.total} ج.م)` : 'تم التسليم للعميل'}
                </span>
              </button>

              <button
                type="button"
                disabled={actionLoadingId === order.id}
                onClick={() => {
                  setDeliveringOrderId(null);
                  setFailingOrderId(failingOrderId === order.id ? null : order.id);
                  setFailureReason('العميل لا يرد على الهاتف');
                  setFailureCustomNote('');
                }}
                className="min-h-[44px] bg-red-50 hover:bg-red-100 text-[#B83B2B] border border-red-200 py-2.5 px-3.5 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                تعذر التسليم
              </button>
            </div>

            {deliveringOrderId === order.id && (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2.5">
                <div className="text-xs font-bold text-[#231710]">
                  كيف دفع العميل عند الاستلام؟
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'cod', label: 'نقدي كاش' },
                      { id: 'instapay', label: 'إنستاباي' },
                      { id: 'vodafone_cash', label: 'فودافون كاش' },
                    ] as const
                  ).map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setDoorPaymentMethod(pm.id)}
                      className={`min-h-[40px] rounded-xl text-xs font-bold border cursor-pointer transition ${
                        doorPaymentMethod === pm.id
                          ? 'bg-[#231710] text-white border-[#231710]'
                          : 'bg-white text-[#231710] border-[#E8E0D5]'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>

                {doorPaymentMethod === 'cod' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-[#231710] block mb-1">
                        المبلغ المحصل نقداً (ج.م):
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={doorCashInput}
                        onChange={(e) => setDoorCashInput(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold tabular-nums outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-[#231710] block mb-1">
                        ملاحظة (إلزامي لو المبلغ ناقص):
                      </label>
                      <input
                        type="text"
                        value={doorNotes}
                        onChange={(e) => setDoorNotes(e.target.value)}
                        placeholder="اختياري..."
                        className="w-full min-h-[40px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="text-[11px] font-bold text-[#231710] block mb-1">
                      رقم العملية المرجعي للتحويل (إلزامي):
                    </label>
                    <input
                      type="text"
                      value={doorPaymentRef}
                      onChange={(e) => setDoorPaymentRef(e.target.value)}
                      placeholder="أدخل رقم العملية أو آخر 4 أرقام من التحويل..."
                      className="w-full min-h-[40px] bg-white border border-amber-400 rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={actionLoadingId === order.id}
                  onClick={() =>
                    onUpdateStatus(order, 'delivered', {
                      riderPaymentMethod: doorPaymentMethod,
                      riderPaymentRef: doorPaymentRef.trim() || undefined,
                      cashCollected: doorPaymentMethod === 'cod' ? doorCashInput : 0,
                      riderNotes: doorNotes.trim() || undefined,
                    })
                  }
                  className="w-full min-h-[44px] bg-[#3B6E4C] hover:bg-[#2F5A3D] text-white font-bold text-xs rounded-xl cursor-pointer transition"
                >
                  تأكيد التسليم النهائي
                </button>
              </div>
            )}

            {failingOrderId === order.id && (
              <div className="bg-red-50/80 border border-red-200 rounded-xl p-3 space-y-2.5">
                <div className="text-xs font-bold text-[#B83B2B]">اختر سبب تعذر التسليم:</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'العميل لا يرد على الهاتف',
                    'رفض العميل الاستلام',
                    'العنوان غير واضح',
                    'العميل طلب التأجيل',
                  ].map((reasonOpt) => (
                    <button
                      key={reasonOpt}
                      type="button"
                      onClick={() => setFailureReason(reasonOpt)}
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold border cursor-pointer transition ${
                        failureReason === reasonOpt
                          ? 'bg-[#B83B2B] text-white border-[#B83B2B]'
                          : 'bg-white text-[#231710] border-red-200'
                      }`}
                    >
                      {reasonOpt}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={failureCustomNote}
                  onChange={(e) => setFailureCustomNote(e.target.value)}
                  placeholder="تفاصيل إضافية للكاشير (اختياري)..."
                  className="w-full min-h-[40px] bg-white border border-red-200 rounded-xl px-3 py-1.5 text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={actionLoadingId === order.id}
                  onClick={() =>
                    onUpdateStatus(order, 'delivery_failed', {
                      deliveryFailureReason: failureCustomNote.trim()
                        ? `${failureReason} — ${failureCustomNote.trim()}`
                        : failureReason,
                      riderNotes: failureCustomNote.trim() || failureReason,
                    })
                  }
                  className="w-full min-h-[44px] bg-[#B83B2B] hover:bg-[#9e3123] text-white font-bold text-xs rounded-xl cursor-pointer transition"
                >
                  تسجيل تعذر التسليم وإرجاع الطلب للفرع
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="min-h-[44px] bg-emerald-50 border border-emerald-200 text-[#3B6E4C] py-2.5 px-3.5 rounded-xl text-xs font-bold flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#3B6E4C]" />
                <span>تم تسليم هذا الطلب بنجاح</span>
              </div>
              {order.deliveredAt && (
                <span className="text-[11px] font-medium tabular-nums">
                  {new Date(order.deliveredAt).toLocaleTimeString('ar-EG', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>
            {isCod && (
              <div
                className={`min-h-[44px] py-2 px-3.5 rounded-xl text-xs font-bold flex items-center justify-between border ${
                  order.riderCodSettled
                    ? 'bg-emerald-50/60 border-emerald-200 text-[#3B6E4C]'
                    : 'bg-amber-50/70 border-amber-200 text-amber-900'
                }`}
              >
                <span>
                  {order.riderPaymentMethod === 'instapay' ||
                  order.riderPaymentMethod === 'vodafone_cash'
                    ? `تم التحويل الإلكتروني على الباب (${order.riderPaymentMethod === 'instapay' ? 'إنستاباي' : 'فودافون كاش'} — مرجع ${order.riderPaymentRef || '-'})`
                    : order.riderCodSettled
                      ? `تم توريد العهدة لدرج الفرع (${order.riderCodSettledBy || 'الكاشير'})`
                      : 'عهدة محصلة بطرفك — سلمها لكاشير الفرع'}
                </span>
                <span className="tabular-nums">
                  {order.riderPaymentMethod === 'instapay' ||
                  order.riderPaymentMethod === 'vodafone_cash'
                    ? `${order.total} ج.م`
                    : `${order.cashCollected ?? order.total} ج.م`}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
