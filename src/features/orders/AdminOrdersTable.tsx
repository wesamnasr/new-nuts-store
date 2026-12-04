'use client';

import React from 'react';
import { Edit3, Package, Printer, RotateCcw } from 'lucide-react';
import DataTableShell from '@/components/ui/DataTableShell';
import type { AdminRole, Order, OrderStatus, Product, StaffAccount } from '@/types/store';
import { calculateOrderCogs, isPosOrder } from '@/lib/financials';
import { getOrderCreatorActor, getOrderReturnOrCancelActor } from '@/lib/actor-label';
import { stripUiEmojis } from '@/lib/defaults';
import { getOrderStatusMeta } from '@/features/admin/admin.constants';

export interface FilteredOrdersFinancials {
  validCount: number;
  cancelledCount: number;
  onlineCount: number;
  posCount: number;
  revenue: number;
  cogs: number;
  discounts: number;
  shipping: number;
  netProfit: number;
  marginPercent: number;
}

interface AdminOrdersTableProps {
  filteredCount: number;
  paginatedOrders: Order[];
  ordersPage: number;
  onPageChange: (page: number) => void;
  onResetFilters: () => void;
  financials: FilteredOrdersFinancials;
  products: Product[];
  staffAccounts: StaffAccount[];
  isFullAdmin: boolean;
  currentRole: AdminRole;
  settlingCodOrderId: string | null;
  onOpenDetail: (orderId: string) => void;
  onOpenEdit: (order: Order) => void;
  onOpenReturn: (order: Order) => void;
  onPrintInvoice: (order: Order) => void;
  onPreviewReceipt: (order: Order) => void;
  onStatusChange: (orderId: string, status: OrderStatus) => void;
  onAssignRider: (orderId: string, riderId: string, riderName: string) => void;
  onSettleRiderCod: (orderId: string) => void;
}

export default function AdminOrdersTable({
  filteredCount,
  paginatedOrders,
  ordersPage,
  onPageChange,
  onResetFilters,
  financials,
  products,
  staffAccounts,
  isFullAdmin,
  currentRole,
  settlingCodOrderId,
  onOpenDetail,
  onOpenEdit,
  onOpenReturn,
  onPrintInvoice,
  onPreviewReceipt,
  onStatusChange,
  onAssignRider,
  onSettleRiderCod,
}: AdminOrdersTableProps) {
  return (
    <DataTableShell
      totalItems={filteredCount}
      currentPage={ordersPage}
      pageSize={25}
      onPageChange={onPageChange}
      emptyState={
        <div className="p-8 text-center space-y-2">
          <Package className="w-8 h-8 text-[#8A735E] mx-auto" />
          <h3 className="text-sm font-bold text-[#231710]">
            لا توجد طلبات مطابقة للفلاتر المحددة
          </h3>
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-[40px] px-3 text-xs font-bold text-[#6B5644] underline cursor-pointer"
          >
            إعادة ضبط جميع الفلاتر
          </button>
        </div>
      }
      footerSlot={
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-[#231710]">
          <span>
            إجمالي الفواتير المفلترة: {filteredCount} طلب ({financials.validCount} مؤكدة)
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-pistachio-700">
              المبيعات: {financials.revenue.toLocaleString('ar-EG')} ج.م
            </span>
            {(isFullAdmin || currentRole === 'accountant') && (
              <>
                <span className="text-[#9A6836]">
                  التكلفة: {financials.cogs.toLocaleString('ar-EG')} ج.م
                </span>
                <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-lg">
                  صافي الربح: +{financials.netProfit.toLocaleString('ar-EG')} ج.م ({financials.marginPercent}%)
                </span>
              </>
            )}
          </div>
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-right border-collapse text-xs">
          <thead>
            <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
              <th className="p-3 whitespace-nowrap">رقم الطلب والتاريخ</th>
              <th className="p-3 whitespace-nowrap">المستخدم القائم بالعملية</th>
              <th className="p-3 whitespace-nowrap">العميل والمنطقة</th>
              <th className="p-3 whitespace-nowrap">الأصناف والدفع</th>
              <th className="p-3 whitespace-nowrap">المبلغ الإجمالي</th>
              <th className="p-3 whitespace-nowrap">الحالة والمندوب</th>
              <th className="p-3 text-center whitespace-nowrap">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2ECE2] align-top">
            {paginatedOrders.map((order) => {
              const st = getOrderStatusMeta(order.status);
              const creatorActor = getOrderCreatorActor(order);
              const returnOrCancelActor = getOrderReturnOrCancelActor(order);
              return (
                <tr key={order.id} className="hover:bg-[#FAF6F0]/60 transition">
                  <td className="p-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(order.id)}
                        className="font-mono font-bold text-xs bg-[#FAF6F0] hover:bg-[#EFE6D8] text-[#231710] border border-[#E8E0D5] px-2.5 py-1 rounded-lg cursor-pointer transition"
                      >
                        {order.orderNumber}
                      </button>
                      <span
                        className={`text-[11px] font-bold px-1.5 py-0.5 rounded border ${
                          isPosOrder(order)
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-[#FAF6F0] text-[#4A3728] border-[#E8E0D5]'
                        }`}
                      >
                        {isPosOrder(order) ? 'كاشير' : 'أونلاين'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6B5644] mt-1">
                      {new Date(order.createdAt).toLocaleDateString('ar-EG', { dateStyle: 'medium' })}{' '}
                      •{' '}
                      {new Date(order.createdAt).toLocaleTimeString('ar-EG', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </td>

                  <td className="p-3 min-w-[155px] max-w-[215px]">
                    <div className="font-bold text-[#231710] text-xs leading-snug">
                      {creatorActor.displayName}
                    </div>
                    {creatorActor.username && (
                      <div className="text-[11px] font-mono text-[#6B5644] mt-0.5" dir="ltr">
                        @{creatorActor.username}
                      </div>
                    )}
                    {returnOrCancelActor && (
                      <div className="mt-1.5 inline-flex flex-col gap-0.5 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-900">
                        <span className="text-[10px] font-extrabold">
                          {returnOrCancelActor.kind === 'cancel' ? 'إلغاء بواسطة:' : 'استرجاع بواسطة:'}{' '}
                          {returnOrCancelActor.displayName}
                        </span>
                        {returnOrCancelActor.username && (
                          <span className="text-[10px] font-mono text-rose-700" dir="ltr">
                            @{returnOrCancelActor.username}
                          </span>
                        )}
                      </div>
                    )}
                    {!returnOrCancelActor && (order.returnedAmountTotal || 0) > 0 && (
                      <div className="mt-1 text-[10px] font-bold text-rose-700">
                        مرتجع: -{order.returnedAmountTotal} ج.م
                      </div>
                    )}
                  </td>

                  <td className="p-3 min-w-[180px] max-w-[230px]">
                    <div className="font-bold text-[#231710]">{order.customerName}</div>
                    <div className="text-[11px] font-mono text-[#6B5644] mt-0.5">{order.customerPhone}</div>
                    <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                      <span className="inline-block text-[11px] font-bold bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] px-2 py-0.5 rounded-md">
                        {order.governorate}
                      </span>
                      <span className="text-[11px] text-[#6B5A4E] truncate max-w-[160px]">
                        {order.address}
                      </span>
                    </div>
                  </td>

                  <td className="p-3 min-w-[180px] max-w-[240px]">
                    <div className="text-xs font-bold text-[#231710] truncate">
                      {order.items.length} صنف —{' '}
                      {order.items[0] ? stripUiEmojis(order.items[0].productName) : ''}
                      {order.items.length > 1 ? ` (+${order.items.length - 1})` : ''}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710]">
                        {order.paymentMethod === 'split'
                          ? 'دفع مقسم'
                          : order.paymentMethod === 'cod'
                            ? order.orderSource === 'pos'
                              ? 'نقدي بالدرج'
                              : 'عند الاستلام'
                            : (order.paymentMethod as string) === 'cash'
                              ? 'نقدي'
                              : order.paymentMethod === 'instapay'
                                ? 'إنستا باي'
                                : order.paymentMethod === 'card'
                                  ? 'فيزا / بطاقة'
                                  : order.paymentMethod === 'credit'
                                    ? 'بيع آجل'
                                    : (order.paymentMethod as string) === 'vip_wallet'
                                      ? 'محفظة VIP'
                                      : 'فودافون كاش'}
                      </span>
                      {order.paymentMethod === 'split' &&
                        Array.isArray(order.paymentSplits) &&
                        order.paymentSplits.length > 0 && (
                          <span className="inline-block text-[10px] font-bold text-[#6B5A4E]">
                            (
                            {order.paymentSplits
                              .map((sp) => {
                                const lbl =
                                  sp.method === 'cod'
                                    ? 'نقدي'
                                    : sp.method === 'instapay'
                                      ? 'إنستاباي'
                                      : sp.method === 'vodafone_cash'
                                        ? 'فودافون'
                                        : sp.method === 'card'
                                          ? 'فيزا'
                                          : sp.method === 'credit'
                                            ? 'آجل'
                                            : 'محفظة';
                                return `${lbl} ${sp.amount}`;
                              })
                              .join(' + ')}
                            )
                          </span>
                        )}
                      {order.paymentReceiptImage && (
                        <button
                          type="button"
                          onClick={() => onPreviewReceipt(order)}
                          className="text-[11px] font-bold text-[#9A6836] underline cursor-pointer"
                        >
                          إيصال التحويل
                        </button>
                      )}
                    </div>
                    {order.orderSource !== 'pos' &&
                      order.paymentMethod === 'cod' &&
                      order.status === 'delivered' && (
                        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                              order.riderCodSettled
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            {order.riderCodSettled
                              ? 'مورد بالدرج'
                              : `عهدة ${order.cashCollected ?? order.total} ج`}
                          </span>
                          {!order.riderCodSettled && currentRole !== 'accountant' && (
                            <button
                              type="button"
                              disabled={settlingCodOrderId === order.id}
                              onClick={() => onSettleRiderCod(order.id)}
                              className="bg-[#231710] hover:bg-[#3A271C] text-white text-[11px] font-bold px-2 py-0.5 rounded-lg transition cursor-pointer disabled:opacity-50"
                            >
                              {settlingCodOrderId === order.id ? 'جاري...' : 'توريد'}
                            </button>
                          )}
                        </div>
                      )}
                  </td>

                  <td className="p-3 whitespace-nowrap tabular-nums">
                    <div className="text-sm font-black text-pistachio-700">{order.total} ج.م</div>
                    <div className="text-[11px] text-[#6B5A4E]">
                      شحن: {order.shippingCost === 0 ? 'مجاني' : `${order.shippingCost} ج.م`}
                    </div>
                    {(isFullAdmin || currentRole === 'accountant') && (
                      <div className="text-[11px] text-pistachio-700 font-bold mt-0.5">
                        ربح: +{Math.round((order.total - calculateOrderCogs(order, products)) * 100) / 100} ج.م
                      </div>
                    )}
                  </td>

                  <td className="p-3 whitespace-nowrap space-y-1.5 min-w-[165px]">
                    <span
                      className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border ${st?.badgeClass || 'bg-amber-100 text-amber-800 border-amber-200'}`}
                    >
                      {st?.label || order.status || 'قيد المراجعة'}
                    </span>
                    {currentRole !== 'accountant' && (
                      <>
                        <select
                          value={(order.status as string) === 'preparing' ? 'roasting_packing' : order.status}
                          onChange={(e) => onStatusChange(order.id, e.target.value as OrderStatus)}
                          className="block w-full min-h-[36px] bg-white border border-[#E8E0D5] text-[#231710] text-xs font-bold rounded-lg px-2 py-1 focus:outline-none focus:border-[#231710]"
                        >
                          <option value="pending">قيد المراجعة</option>
                          <option value="confirmed">تم التأكيد</option>
                          <option value="roasting_packing">جاري التحميص والتغليف</option>
                          <option value="shipped">خرج مع المندوب</option>
                          <option value="delivered">تم التسليم</option>
                          <option value="cancelled">ملغي</option>
                        </select>
                        <select
                          value={order.riderId || ''}
                          onChange={(e) => {
                            const selectedRiderId = e.target.value;
                            const matchedRider = staffAccounts
                              .filter((s) => s.role === 'delivery_rider')
                              .find((s) => s.id === selectedRiderId);
                            onAssignRider(
                              order.id,
                              selectedRiderId,
                              matchedRider?.displayName || matchedRider?.username || (selectedRiderId ? 'مندوب التوصيل' : '')
                            );
                          }}
                          className="block w-full min-h-[36px] bg-white border border-[#E8E0D5] text-[#231710] text-xs font-bold rounded-lg px-2 py-1 focus:outline-none focus:border-[#231710]"
                        >
                          <option value="">{order.riderName ? `المندوب: ${order.riderName}` : 'إسناد مندوب...'}</option>
                          {staffAccounts
                            .filter((s) => s.role === 'delivery_rider' && s.active !== false)
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.displayName || r.username}
                              </option>
                            ))}
                          {!staffAccounts.some((s) => s.role === 'delivery_rider') && (
                            <option value="staff-primary-delivery_rider">مندوب التوصيل الرئيسي</option>
                          )}
                        </select>
                      </>
                    )}
                  </td>

                  <td className="p-3 whitespace-nowrap text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(order.id)}
                        className="min-h-[38px] px-2.5 py-1.5 bg-[#FAF6F0] hover:bg-[#EFE6D8] border border-[#E8E0D5] text-[#231710] rounded-lg text-[11px] font-bold transition cursor-pointer"
                      >
                        التفاصيل
                      </button>
                      {isFullAdmin && (
                        <button
                          type="button"
                          onClick={() => onOpenEdit(order)}
                          className="min-h-[38px] px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                          title="تعديل أصناف وبيانات الفاتورة"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>تعديل</span>
                        </button>
                      )}
                      {order.status !== 'cancelled' &&
                        (order.returnedAmountTotal || 0) < (order.total || 0) && (
                          <button
                            type="button"
                            onClick={() => onOpenReturn(order)}
                            className="min-h-[38px] px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                            title="عمل ارتجاع للفاتورة مع إدخال السبب"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>ارتجاع</span>
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => onPrintInvoice(order)}
                        className="min-h-[38px] min-w-[38px] p-2 bg-[#231710] hover:bg-[#3A271C] text-white rounded-lg transition inline-flex items-center justify-center cursor-pointer"
                        title="معاينة وطباعة الفاتورة"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </DataTableShell>
  );
}
