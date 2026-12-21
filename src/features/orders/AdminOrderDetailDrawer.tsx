'use client';

import React, { useState } from 'react';
import { BellRing, Check, Copy, Edit3, Forward, MessageCircle, Printer, Trash2 } from 'lucide-react';
import SlideOverDrawer from '@/components/ui/SlideOverDrawer';
import type { AdminRole, Order, StoreSettings } from '@/types/store';
import { stripUiEmojis } from '@/lib/defaults';
import {
  getOrderCreatorActor,
  getOrderReturnOrCancelActor,
  getReturnRecordActor,
} from '@/lib/actor-label';
import { formatWhatsAppPhone } from '@/lib/validation';
import { formatOrderAttributionLabel } from '@/lib/ad-attribution';
import { formatOrderPrepText } from '@/core/domain/order-notification-formatter';

interface AdminOrderDetailDrawerProps {
  order: Order | null;
  settings: StoreSettings;
  adminToken?: string;
  isFullAdmin: boolean;
  currentRole: AdminRole;
  onClose: () => void;
  onEditOrder: (order: Order) => void;
  onPrintInvoice: (order: Order) => void;
  onDeleteOrder: (orderId: string) => void;
  onSaveNotes: (orderId: string, notes: string) => Promise<void>;
  showToast?: (msg: string, type?: 'success' | 'error') => void;
}

export default function AdminOrderDetailDrawer({
  order,
  settings,
  adminToken,
  isFullAdmin,
  currentRole,
  onClose,
  onEditOrder,
  onPrintInvoice,
  onDeleteOrder,
  onSaveNotes,
  showToast,
}: AdminOrderDetailDrawerProps) {
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [copiedPrep, setCopiedPrep] = useState(false);
  const [dispatchingNotify, setDispatchingNotify] = useState(false);

  const handleCopyPrepCard = async (targetOrder: Order) => {
    const text = formatOrderPrepText(targetOrder, settings);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrep(true);
      showToast?.('تم نسخ رسالة التجهيز الكاملة — الصقها مباشرة في جروب الفريق');
      window.setTimeout(() => setCopiedPrep(false), 2000);
    } catch {
      showToast?.('تعذر النسخ التلقائي للحافظة', 'error');
    }
  };

  const handleResendNotification = async (targetOrder: Order) => {
    setDispatchingNotify(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers['Authorization'] = `Bearer ${adminToken}`;
        headers['x-admin-token'] = adminToken;
      }
      const res = await fetch('/api/admin/orders/notify', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ orderId: targetOrder.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast?.(data.message || 'تم إرسال إشعار الطلب بنجاح');
      } else {
        showToast?.(data.message || data.error || 'تعذر إرسال إشعار الطلب', 'error');
      }
    } catch {
      showToast?.('حدث خطأ في الاتصال أثناء إرسال الإشعار', 'error');
    } finally {
      setDispatchingNotify(false);
    }
  };

  return (
    <SlideOverDrawer
      id="admin-order-detail"
      open={Boolean(order)}
      onClose={() => {
        setEditingNotes(false);
        onClose();
      }}
      title={order ? `تفاصيل الطلب #${order.orderNumber}` : ''}
      subtitle={order ? `${order.customerName} • ${order.customerPhone}` : undefined}
      footer={
        order && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {isFullAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onEditOrder(order);
                    onClose();
                  }}
                  className="min-h-[40px] px-3.5 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل الفاتورة</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onPrintInvoice(order)}
                className="min-h-[40px] px-3.5 py-2 bg-[#231710] hover:bg-[#3A271C] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة الفاتورة</span>
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  formatOrderPrepText(order, settings)
                )}`}
                target="_blank"
                rel="noreferrer"
                title="فتح واتساب لاختيار جروب الفريق أو زميل وتحويل كامل تفاصيل التجهيز"
                className="min-h-[40px] px-3.5 py-2 bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] rounded-xl text-xs font-extrabold flex items-center gap-1.5"
              >
                <Forward className="w-3.5 h-3.5" />
                <span>تحويل لجروب التجهيز (واتساب)</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyPrepCard(order)}
                className="min-h-[40px] px-3.5 py-2 bg-[#FAF6F0] hover:bg-[#F3ECE1] border border-[#E8E0D5] text-[#231710] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedPrep ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedPrep ? 'تم النسخ' : 'نسخ التجهيز'}</span>
              </button>
              {currentRole !== 'accountant' && (
                <button
                  type="button"
                  disabled={dispatchingNotify}
                  onClick={() => void handleResendNotification(order)}
                  title="إرسال أو إعادة إرسال إشعار الطلب الآن عبر تلجرام وواتساب المربوطين"
                  className="min-h-[40px] px-3.5 py-2 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-950 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>{dispatchingNotify ? 'جاري الإرسال...' : 'إرسال إشعار فوري'}</span>
                </button>
              )}
              <a
                href={`https://wa.me/${formatWhatsAppPhone(order.customerPhone)}?text=${encodeURIComponent(
                  `مرحباً أ/ ${order.customerName}، بخصوص طلبك رقم ${order.orderNumber} من ${settings.storeName}...`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="min-h-[40px] px-3.5 py-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>واتساب العميل</span>
              </a>
            </div>
            {isFullAdmin && (
              <button
                type="button"
                onClick={() => {
                  onDeleteOrder(order.id);
                  onClose();
                }}
                className="min-h-[40px] px-3 py-2 text-red-600 hover:bg-red-50 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف الطلب</span>
              </button>
            )}
          </div>
        )
      }
    >
      {order && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF6F0] p-3.5 rounded-xl border border-[#E8E0D5] text-xs">
            <div className="sm:col-span-2 pb-2.5 border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[#6B5A4E] block text-[11px]">المستخدم القائم بإصدار الفاتورة</span>
                <strong className="text-[#231710] block mt-0.5">
                  {getOrderCreatorActor(order).formatted}
                </strong>
                {(() => {
                  const attrLabel = formatOrderAttributionLabel(order.adAttribution);
                  if (!attrLabel) return null;
                  return (
                    <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-900 text-[10px] font-bold">
                      مصدر الطلب: {attrLabel}
                    </span>
                  );
                })()}
              </div>
              {(() => {
                const retOrCancel = getOrderReturnOrCancelActor(order);
                if (!retOrCancel) return null;
                return (
                  <div className="bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg text-rose-900">
                    <span className="text-[10px] font-bold block">
                      {retOrCancel.kind === 'cancel' ? 'المستخدم القائم بالإلغاء' : 'آخر مستخدم قام بالاسترجاع'}
                    </span>
                    <strong className="text-xs block">{retOrCancel.formatted}</strong>
                  </div>
                );
              })()}
            </div>
            <div>
              <span className="text-[#6B5A4E] block text-[11px]">العنوان والمحافظة</span>
              <strong className="text-[#231710] block mt-0.5">
                {order.governorate} — {order.address}
              </strong>
              {order.customerAltPhone && (
                <span className="text-[11px] font-mono text-[#6B5A4E] block mt-1">
                  هاتف بديل: {order.customerAltPhone}
                </span>
              )}
            </div>
            <div>
              <span className="text-[#6B5A4E] block text-[11px]">الدفع والمرجع</span>
              <strong className="text-[#231710] block mt-0.5">
                {order.paymentMethod === 'split'
                  ? 'دفع مقسم متعدد'
                  : order.paymentMethod === 'cod'
                    ? order.orderSource === 'pos'
                      ? 'نقدي بالدرج'
                      : 'الدفع عند الاستلام'
                    : order.paymentMethod === 'instapay'
                      ? 'إنستا باي'
                      : order.paymentMethod === 'vodafone_cash'
                        ? 'فودافون كاش'
                        : order.paymentMethod === 'card'
                          ? 'فيزا / بطاقة'
                          : order.paymentMethod === 'credit'
                            ? 'بيع آجل'
                            : order.paymentMethod === 'vip_wallet'
                              ? 'محفظة VIP'
                              : order.paymentMethod}{' '}
                • الإجمالي: {order.total} ج.م
              </strong>
              {order.paymentMethod === 'split' &&
                Array.isArray(order.paymentSplits) &&
                order.paymentSplits.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {order.paymentSplits.map((sp, i) => (
                      <span
                        key={i}
                        className="px-1.5 py-0.5 rounded bg-white border border-[#E8E0D5] text-[10px] font-bold text-[#231710]"
                      >
                        {sp.method === 'cod'
                          ? 'نقدي'
                          : sp.method === 'instapay'
                            ? 'إنستا باي'
                            : sp.method === 'vodafone_cash'
                              ? 'فودافون كاش'
                              : sp.method === 'card'
                                ? 'فيزا'
                                : sp.method === 'credit'
                                  ? 'آجل'
                                  : 'محفظة VIP'}
                        : {sp.amount} ج.م
                      </span>
                    ))}
                  </div>
                )}
              {order.paymentReference && (
                <span className="text-[11px] font-mono text-[#6B5A4E] block mt-1">
                  مرجع: {order.paymentReference}
                </span>
              )}
              {order.paymentReceiptImage && (
                <div className="mt-2">
                  <span className="text-[10px] font-bold text-emerald-800 block mb-1">
                    إيصال التحويل المرفق:
                  </span>
                  <img
                    src={order.paymentReceiptImage}
                    alt="إيصال التحويل"
                    className="max-h-36 rounded-lg border border-[#E8E0D5] object-contain bg-white"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Editable Order Notes */}
          <div className="p-3.5 rounded-xl border border-[#E8E0D5] bg-white space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#231710]">ملاحظات الطلب</span>
              {currentRole !== 'accountant' && !editingNotes && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingNotes(true);
                    setNotesDraft(order.notes || '');
                  }}
                  className="text-xs font-bold text-[#9A6836] hover:underline cursor-pointer"
                >
                  تعديل الملاحظات
                </button>
              )}
            </div>
            {editingNotes ? (
              <div className="space-y-2">
                <input
                  type="text"
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="ملاحظات الطلب..."
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onSaveNotes(order.id, notesDraft);
                      setEditingNotes(false);
                    }}
                    className="min-h-[38px] bg-[#231710] text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    حفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingNotes(false)}
                    className="min-h-[38px] text-xs text-[#6B5A4E] px-2.5 py-1.5 cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#6B5A4E]">{order.notes || 'بدون ملاحظات'}</p>
            )}
          </div>

          {/* Returns History Section */}
          {Array.isArray(order.returnRecords) && order.returnRecords.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-rose-800">
                سجل المرتجعات والاسترداد ({order.returnRecords.length})
              </h4>
              {order.returnRecords.map((ret) => {
                const retActor = getReturnRecordActor(ret);
                return (
                  <div
                    key={ret.id}
                    className="bg-rose-50/70 p-3 rounded-xl border border-rose-200 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-rose-900">{ret.returnNumber}</span>
                      <span className="font-black text-rose-800 tabular-nums">
                        -{ret.totalRefundAmount} ج.م
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-rose-900">
                      القائم بالاسترجاع: {retActor.formatted}
                    </div>
                    {ret.reason && (
                      <div className="text-[11px] text-rose-800">السبب: {ret.reason}</div>
                    )}
                    <div className="text-[10px] text-rose-700">
                      {new Date(ret.createdAt).toLocaleString('ar-EG')} •{' '}
                      {(ret.items || [])
                        .map((ri) => `${ri.returnQty}× ${stripUiEmojis(ri.productName)}`)
                        .join('، ')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Ordered Items List */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-[#231710]">
              الأصناف المطلوبة ({order.items.length})
            </h4>
            {order.items.map((item, idx) => (
              <div
                key={item.cartItemId || `${order.id}-item-${idx}`}
                className="bg-[#FAF6F0] p-3 rounded-xl border border-[#E8E0D5] text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#231710]">
                    {stripUiEmojis(item.productName)} × {item.quantity}
                  </span>
                  <span className="font-bold text-[#231710]">
                    {item.unitPrice * item.quantity} ج.م
                  </span>
                </div>
                {item.isPartitionedBox && (item.partitionedSlots || item.boxSlots) ? (
                  <div className="text-[11px] text-[#6B5A4E] mt-1.5 pr-2 border-r-2 border-[#9A6836] space-y-0.5">
                    {(item.partitionedSlots || item.boxSlots || []).map((slot, sIdx) => (
                      <div key={sIdx}>
                        • خانة {slot.slotNumber || slot.slotIndex || sIdx + 1}: {stripUiEmojis(slot.productName)} ({slot.roastOption}) — {slot.slotGrams || slot.weightGrams}جم
                      </div>
                    ))}
                  </div>
                ) : item.isCustomMix && item.customBreakdown ? (
                  <div className="text-[11px] text-[#6B5A4E] mt-1.5 pr-2 border-r-2 border-[#9A6836] space-y-0.5">
                    {item.customBreakdown.map((b, bIdx) => (
                      <div key={b.productId ? `${b.productId}-${bIdx}` : bIdx}>
                        • {stripUiEmojis(b.productName)} ({b.roastOption}) — {b.weightGrams}جم ({b.percentage}%)
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-[#6B5A4E] mt-0.5">
                    {item.weightLabel} • {item.roastOption}
                  </div>
                )}
                {item.isCoffeeBlend && item.coffeeBlendSpec?.baristaLabel && (
                  <div className="text-[11px] text-[#9A6836] font-bold mt-1">
                    أوردر المطحنة: {item.coffeeBlendSpec.baristaLabel}
                  </div>
                )}
                {item.workerNotes && (
                  <div className="text-[11px] text-rose-700 font-bold mt-0.5">
                    ملاحظة للعامل: {item.workerNotes}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </SlideOverDrawer>
  );
}
