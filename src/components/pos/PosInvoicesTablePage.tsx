'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type {
  Order,
  PaymentMethod,
  PosReturnItem,
  PosReturnRecord,
  PosShift,
} from '@/types/store';
import { useStore } from '@/context/StoreContext';
import { getCurrencySymbol } from '@/lib/defaults';
import {
  getOrderCreatorActor,
  getOrderReturnOrCancelActor,
  getReturnRecordActor,
} from '@/lib/actor-label';
import PosReturnModal, { type PosReturnDraftPayload } from '@/features/pos/PosReturnModal';
import PosPaymentCorrectionModal from '@/features/pos/invoices/PosPaymentCorrectionModal';
import type { PosInvoiceSourceFilter } from '@/features/pos/pos.types';

interface PosInvoicesTablePageProps {
  recentPosOrders: Order[];
  onlineQueueOrders: Order[];
  activeShift: PosShift | null;
  posReturns?: PosReturnRecord[];
  isOnline?: boolean;
  getPosAuthHeaders?: () => Record<string, string>;
  onReprintOrder: (order: Order) => void;
  onPrintReturnReceipt?: (ret: PosReturnRecord) => void;
  onCreateReturn?: (payload: {
    orderId: string;
    items: PosReturnItem[];
    refundMethod: PosReturnRecord['refundMethod'];
    reason?: string;
    customerPhone?: string;
  }) => Promise<PosReturnRecord | null>;
  onCorrectPaymentMethod?: (payload: {
    orderId: string;
    newPaymentMethod: PaymentMethod;
    paymentReference?: string;
  }) => Promise<boolean>;
  initialReturnOrder?: Order | null;
  onClearInitialReturnOrder?: () => void;
  onRefresh?: () => Promise<void> | void;
  sourceFilter?: PosInvoiceSourceFilter;
  onChangeSourceFilter?: (f: PosInvoiceSourceFilter) => void;
}

const PAYMENT_LABELS_AR: Record<string, string> = {
  cod: 'نقدي (كاش)',
  cash: 'نقدي (كاش)',
  card: 'فيزا بنكية',
  instapay: 'إنستاباي',
  vodafone_cash: 'فودافون كاش',
  credit: 'آجل (ذمم)',
  vip_wallet: 'محفظة VIP',
  split: 'دفع مجزّأ',
};

export default function PosInvoicesTablePage({
  recentPosOrders,
  onlineQueueOrders,
  activeShift,
  posReturns = [],
  isOnline = true,
  getPosAuthHeaders,
  onReprintOrder,
  onPrintReturnReceipt,
  onCreateReturn,
  onCorrectPaymentMethod,
  initialReturnOrder,
  onClearInitialReturnOrder,
  onRefresh,
}: PosInvoicesTablePageProps) {
  const { storeData } = useStore();
  const currency = getCurrencySymbol(storeData?.settings);

  const [subView, setSubView] = useState<'invoices' | 'returns'>('invoices');
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteLookupOrders, setRemoteLookupOrders] = useState<Order[]>([]);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [activeReturnOrder, setActiveReturnOrder] = useState<Order | null>(null);
  const [returnSubmitting, setReturnSubmitting] = useState(false);
  const [correctionOrder, setCorrectionOrder] = useState<Order | null>(null);
  const [correctionSubmitting, setCorrectionSubmitting] = useState(false);

  useEffect(() => {
    if (initialReturnOrder) {
      setActiveReturnOrder(initialReturnOrder);
      onClearInitialReturnOrder?.();
    }
  }, [initialReturnOrder, onClearInitialReturnOrder]);

  // Remote lookup ONLY when cashier explicitly searches by invoice # or customer phone (e.g. for an older return)
  useEffect(() => {
    const clean = searchQuery.trim();
    if (clean.length < 3 || !isOnline) {
      setRemoteLookupOrders([]);
      setLookupBusy(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLookupBusy(true);
      try {
        const res = await fetch(`/api/pos?lookupOrder=${encodeURIComponent(clean)}`, {
          headers: getPosAuthHeaders ? getPosAuthHeaders() : undefined,
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data.lookupOrders)) {
          setRemoteLookupOrders(data.lookupOrders);
        }
      } catch {
      } finally {
        setLookupBusy(false);
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchQuery, isOnline, getPosAuthHeaders]);

  const activeShiftId = activeShift?.id || '';
  const activeShiftOpenedMs = activeShift?.openedAt ? new Date(activeShift.openedAt).getTime() : 0;

  const isOrderInActiveShift = (ord: Order): boolean => {
    if (!activeShiftId) return false;
    if (ord.shiftId) return ord.shiftId === activeShiftId;
    if (ord.offlinePendingSync && activeShiftOpenedMs > 0 && ord.createdAt) {
      return new Date(ord.createdAt).getTime() >= activeShiftOpenedMs;
    }
    return false;
  };

  const activeShiftInvoices = useMemo(
    () => recentPosOrders.filter(isOrderInActiveShift),
    [recentPosOrders, activeShiftId, activeShiftOpenedMs]
  );

  const activeShiftReturns = useMemo(() => {
    if (!activeShiftId) return [];
    return posReturns.filter((ret) => {
      if (ret.shiftId) return ret.shiftId === activeShiftId;
      if (activeShiftOpenedMs > 0 && ret.createdAt) {
        return new Date(ret.createdAt).getTime() >= activeShiftOpenedMs;
      }
      return false;
    });
  }, [posReturns, activeShiftId, activeShiftOpenedMs]);

  const displayedOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeShiftInvoices;

    const qDigits = q.replace(/\D/g, '');
    const poolMap = new Map<string, Order>();
    for (const o of [...activeShiftInvoices, ...recentPosOrders, ...onlineQueueOrders, ...remoteLookupOrders]) {
      if (o?.id && !poolMap.has(o.id)) poolMap.set(o.id, o);
    }
    return Array.from(poolMap.values()).filter((o) => {
      const num = (o.orderNumber || '').toLowerCase();
      const phone = (o.customerPhone || '').toLowerCase();
      const phoneDigits = phone.replace(/\D/g, '');
      const name = (o.customerName || '').toLowerCase();
      const creatorText = getOrderCreatorActor(o).formatted.toLowerCase();
      return (
        num.includes(q) ||
        o.id.toLowerCase() === q ||
        phone.includes(q) ||
        (qDigits.length >= 4 && phoneDigits.includes(qDigits)) ||
        name.includes(q) ||
        creatorText.includes(q)
      );
    });
  }, [searchQuery, activeShiftInvoices, recentPosOrders, onlineQueueOrders, remoteLookupOrders]);

  const latestReturnableInShift = useMemo(
    () =>
      activeShiftInvoices.find(
        (o) =>
          o.status !== 'cancelled' &&
          Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0)) > 0
      ) || null,
    [activeShiftInvoices]
  );

  const handleSubmitReturnDraft = async (draft: PosReturnDraftPayload) => {
    if (!onCreateReturn) return;
    setReturnSubmitting(true);
    try {
      const created = await onCreateReturn({
        orderId: draft.orderId,
        items: draft.items,
        refundMethod: draft.refundMethod,
        reason: draft.reason,
        customerPhone: draft.customerPhone,
      });
      if (created) {
        setActiveReturnOrder(null);
        onPrintReturnReceipt?.(created);
      }
    } finally {
      setReturnSubmitting(false);
    }
  };

  const handleConfirmPaymentCorrection = async (payload: {
    orderId: string;
    newPaymentMethod: PaymentMethod;
    paymentReference?: string;
  }): Promise<boolean> => {
    if (!onCorrectPaymentMethod) return false;
    setCorrectionSubmitting(true);
    try {
      return await onCorrectPaymentMethod(payload);
    } finally {
      setCorrectionSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Header, Sub-tabs, Search for Older Returns & 1-Tap Last Invoice Return */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubView('invoices')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-cairo font-extrabold flex items-center gap-1.5 cursor-pointer transition border ${
                subView === 'invoices'
                  ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" />
              <span>فواتير الوردية الحالية ({activeShiftInvoices.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('returns')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-cairo font-extrabold flex items-center gap-1.5 cursor-pointer transition border ${
                subView === 'returns'
                  ? 'bg-[#231710] text-[#FAF6F0] border-[#231710]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>مرتجعات الوردية الحالية ({activeShiftReturns.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {latestReturnableInShift && onCreateReturn && (
              <button
                type="button"
                onClick={() => setActiveReturnOrder(latestReturnableInShift)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] text-[#231710] border border-[#C88A4B] text-xs font-cairo font-extrabold flex items-center gap-1.5 cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>مرتجع آخر فاتورة</span>
              </button>
            )}

            {onRefresh && (
              <button
                type="button"
                onClick={() => void onRefresh()}
                title="تحديث السجل"
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-cairo font-bold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">تحديث</span>
              </button>
            )}
          </div>
        </div>

        {subView === 'invoices' && (
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B5B4E] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث برقم الفاتورة أو هاتف العميل أو امسح باركود البون (يدعم استدعاء فاتورة قديمة لعمل مرتجع)..."
              className="w-full min-h-[42px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl pr-10 pl-9 py-2 text-xs font-cairo font-bold text-[#231710] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="مسح البحث"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Content: Current Shift Invoices (or Searched Invoice) vs Current Shift Returns */}
      {subView === 'invoices' ? (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] shadow-xs overflow-hidden">
          {lookupBusy && (
            <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] font-cairo font-bold text-amber-900">
              جارٍ البحث في أرشيف الفواتير...
            </div>
          )}

          {displayedOrders.length === 0 ? (
            <div className="p-10 text-center space-y-1.5 font-cairo">
              <Receipt className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-xs font-extrabold text-slate-700">
                {searchQuery.trim()
                  ? 'لا توجد فاتورة مطابقة لرقم البحث أو هاتف العميل'
                  : 'لم تصدر أي فواتير في الوردية الحالية بعد'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs font-cairo">
                <thead className="bg-[#FAF6F0] border-b border-[#E8E0D5] text-[#6B5B4E]">
                  <tr>
                    <th className="px-3 py-2.5 font-extrabold">رقم الفاتورة</th>
                    <th className="px-3 py-2.5 font-extrabold">الوقت</th>
                    <th className="px-3 py-2.5 font-extrabold">العميل</th>
                    <th className="px-3 py-2.5 font-extrabold">الدفع</th>
                    <th className="px-3 py-2.5 font-extrabold">الموظف القائم بالعملية</th>
                    <th className="px-3 py-2.5 font-extrabold">الإجمالي</th>
                    <th className="px-3 py-2.5 font-extrabold text-left">إجراءات الكاشير</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedOrders.map((ord) => {
                    const inCurrentShift = isOrderInActiveShift(ord);
                    const isExpanded = expandedOrderId === ord.id;
                    const creatorActor = getOrderCreatorActor(ord);
                    const returnOrCancelActor = getOrderReturnOrCancelActor(ord);
                    const returnedAmt = Number(ord.returnedAmountTotal || 0);
                    const maxRefundable = Math.max(
                      0,
                      Math.round(((ord.total || 0) - returnedAmt) * 100) / 100
                    );
                    const canReturn = ord.status !== 'cancelled' && maxRefundable > 0;

                    return (
                      <React.Fragment key={ord.id}>
                        <tr className="hover:bg-[#FAF6F0]/60 transition">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedOrderId(isExpanded ? null : ord.id)
                                }
                                className="font-mono font-extrabold text-[#231710] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                dir="ltr"
                              >
                                <span>#{ord.orderNumber}</span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {!inCurrentShift && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-extrabold">
                                  وردية سابقة
                                </span>
                              )}
                              {ord.offlinePendingSync && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-bold">
                                  محلي
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                            {inCurrentShift
                              ? new Date(ord.createdAt).toLocaleTimeString('ar-EG', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : new Date(ord.createdAt).toLocaleString('ar-EG', {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-[#231710]">
                              {ord.customerName || 'عميل نقدي سريع'}
                            </div>
                            {ord.customerPhone && ord.customerPhone !== '01000000000' && (
                              <div className="text-[11px] text-[#6B5B4E] tabular-nums" dir="ltr">
                                {ord.customerPhone}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-bold text-[11px] whitespace-nowrap">
                              {PAYMENT_LABELS_AR[ord.paymentMethod] || ord.paymentMethod}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-800">{creatorActor.formatted}</div>
                            {returnOrCancelActor && (
                              <div className="text-[10px] text-rose-700 font-bold">
                                مرتجع: {returnOrCancelActor.formatted}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums whitespace-nowrap">
                            <div className="font-black text-[#231710]">
                              {ord.total} {currency}
                            </div>
                            {returnedAmt > 0 && (
                              <div className="text-[10px] font-extrabold text-rose-700">
                                مسترد: -{returnedAmt} {currency}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-left">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => onReprintOrder(ord)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>طباعة</span>
                              </button>

                              {inCurrentShift &&
                                ord.status !== 'cancelled' &&
                                onCorrectPaymentMethod && (
                                  <button
                                    type="button"
                                    onClick={() => setCorrectionOrder(ord)}
                                    title="تصحيح وسيلة الدفع (كاش / فيزا / إنستاباي / فودافون كاش)"
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <ArrowLeftRight className="w-3.5 h-3.5" />
                                    <span>تصحيح الدفع</span>
                                  </button>
                                )}

                              {canReturn && onCreateReturn && (
                                <button
                                  type="button"
                                  onClick={() => setActiveReturnOrder(ord)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>مرتجع</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-[#FAF6F0]/70">
                            <td colSpan={7} className="px-4 py-2.5">
                              <div className="flex flex-wrap gap-2">
                                {(ord.items || []).map((item, idx) => (
                                  <span
                                    key={item.cartItemId || idx}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E0D5] text-[11px] font-bold text-[#231710] tabular-nums"
                                  >
                                    {item.productName}
                                    {item.weightLabel ? ` (${item.weightLabel})` : ''} ×{' '}
                                    {item.quantity} = {Math.round(item.unitPrice * item.quantity * 100) / 100}{' '}
                                    {currency}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] shadow-xs overflow-hidden">
          {activeShiftReturns.length === 0 ? (
            <div className="p-10 text-center space-y-1.5 font-cairo">
              <RotateCcw className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-xs font-extrabold text-slate-700">
                لا توجد عمليات مرتجع مسجلة في الوردية الحالية
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs font-cairo">
                <thead className="bg-[#FAF6F0] border-b border-[#E8E0D5] text-[#6B5B4E]">
                  <tr>
                    <th className="px-3 py-2.5 font-extrabold">رقم المرتجع</th>
                    <th className="px-3 py-2.5 font-extrabold">الفاتورة الأصلية</th>
                    <th className="px-3 py-2.5 font-extrabold">الوقت</th>
                    <th className="px-3 py-2.5 font-extrabold">السبب والأصناف</th>
                    <th className="px-3 py-2.5 font-extrabold">الموظف القائم بالمرتجع</th>
                    <th className="px-3 py-2.5 font-extrabold">المبلغ المسترد</th>
                    <th className="px-3 py-2.5 font-extrabold text-left">إيصال المرتجع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeShiftReturns.map((ret) => {
                    const returnActor = getReturnRecordActor(ret);
                    return (
                      <tr key={ret.id} className="hover:bg-[#FAF6F0]/60 transition">
                        <td className="px-3 py-2.5 font-mono font-extrabold text-rose-800" dir="ltr">
                          {ret.returnNumber}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-[#231710]" dir="ltr">
                          #{ret.orderNumber}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                          {new Date(ret.createdAt).toLocaleTimeString('ar-EG', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-[#231710]">
                            {(ret.items || [])
                              .map((i) => `${i.productName} (×${i.returnQty})`)
                              .join('، ')}
                          </div>
                          {ret.reason && (
                            <div className="text-[11px] text-[#6B5B4E]">السبب: {ret.reason}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-slate-800">
                          {returnActor.formatted}
                        </td>
                        <td className="px-3 py-2.5 font-black text-rose-700 tabular-nums whitespace-nowrap">
                          -{ret.totalRefundAmount} {currency}
                        </td>
                        <td className="px-3 py-2.5 text-left">
                          {onPrintReturnReceipt && (
                            <button
                              type="button"
                              onClick={() => onPrintReturnReceipt(ret)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#FAF6F0] hover:bg-[#D4AF37] text-[#231710] border border-[#E8E0D5] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>طباعة بون</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <PosReturnModal
        order={activeReturnOrder}
        posReturns={posReturns}
        isOnline={isOnline}
        submitting={returnSubmitting}
        currency={currency}
        onClose={() => setActiveReturnOrder(null)}
        onSubmitDraft={(draft) => void handleSubmitReturnDraft(draft)}
      />

      <PosPaymentCorrectionModal
        order={correctionOrder}
        currency={currency}
        submitting={correctionSubmitting}
        onClose={() => setCorrectionOrder(null)}
        onConfirm={handleConfirmPaymentCorrection}
      />
    </div>
  );
}
