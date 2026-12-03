'use client';

import React from 'react';
import { CheckCircle2, Printer } from 'lucide-react';
import type { AdminRole, Order, OrderStatus, Product } from '@/types/store';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { getOrderStatusMeta, type AdminTab } from '@/features/admin/admin.constants';

interface AdminOverviewControlCenterProps {
  orders: Order[];
  latestFilteredOrders: Order[];
  products: Product[];
  outOfStockProducts: Product[];
  lowStockProducts: Product[];
  isFullAdmin: boolean;
  currentRole: AdminRole;
  orderStatusFilter: 'all' | OrderStatus;
  onOrderStatusFilterChange: (status: 'all' | OrderStatus) => void;
  onOrderStatusChange: (orderId: string, status: OrderStatus) => void;
  onSelectTab: (tab: AdminTab, extraParams?: Record<string, string | null>) => void;
  onOpenProductsStockFilter: (filter: 'low' | 'out') => void;
  onToggleProductStock: (productId: string) => void;
  onPrintInvoice: (order: Order) => void;
}

export default function AdminOverviewControlCenter({
  orders,
  latestFilteredOrders,
  products,
  outOfStockProducts,
  lowStockProducts,
  isFullAdmin,
  currentRole,
  orderStatusFilter,
  onOrderStatusFilterChange,
  onOrderStatusChange,
  onSelectTab,
  onOpenProductsStockFilter,
  onToggleProductStock,
  onPrintInvoice,
}: AdminOverviewControlCenterProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
      <div className="lg:col-span-2 bg-white p-3.5 rounded-2xl border border-brand-200 shadow-subtle space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-black text-brand-950">جدول أحدث الطلبات الواردة</h3>
          <div className="flex items-center gap-2">
            <select
              value={orderStatusFilter}
              onChange={(e) => {
                const nextSt = e.target.value as 'all' | OrderStatus;
                onOrderStatusFilterChange(nextSt);
                updateUrlQueryParams({ status: nextSt === 'all' ? null : nextSt });
              }}
              className="bg-brand-50 border border-brand-200 rounded-lg px-2 py-1 text-[11px] font-bold"
            >
              <option value="all">كل الحالات ({orders.length})</option>
              <option value="pending">قيد المراجعة</option>
              <option value="confirmed">تم التأكيد</option>
              <option value="roasting_packing">جاري التحميص</option>
              <option value="shipped">خرج للتوصيل</option>
              <option value="delivered">تم التسليم</option>
              <option value="cancelled">ملغي</option>
            </select>
            <button
              onClick={() => onSelectTab('orders')}
              className="text-[11px] font-bold text-pistachio-700 hover:underline"
            >
              الجدول الكامل ←
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-brand-200">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                <th className="p-2.5 whitespace-nowrap">رقم الطلب</th>
                <th className="p-2.5 whitespace-nowrap">العميل</th>
                <th className="p-2.5 whitespace-nowrap">المحافظة</th>
                <th className="p-2.5 whitespace-nowrap">الإجمالي</th>
                <th className="p-2.5 whitespace-nowrap">الحالة</th>
                <th className="p-2.5 text-center whitespace-nowrap">فاتورة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {latestFilteredOrders.map((ord) => (
                <tr key={ord.id} className="hover:bg-brand-50/70 transition">
                  <td className="p-2.5 whitespace-nowrap">
                    <span className="font-mono font-bold bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] px-2 py-0.5 rounded-lg text-[11px]">
                      {ord.orderNumber}
                    </span>
                  </td>
                  <td className="p-2.5">
                    <div className="font-extrabold text-brand-950">{ord.customerName}</div>
                    <div className="text-[11px] text-brand-700 font-mono">{ord.customerPhone}</div>
                  </td>
                  <td className="p-2.5 text-[11px] text-brand-700 whitespace-nowrap">{ord.governorate}</td>
                  <td className="p-2.5 font-black text-pistachio-700 whitespace-nowrap">{ord.total} ج.م</td>
                  <td className="p-2.5 whitespace-nowrap">
                    {currentRole !== 'accountant' ? (
                      <select
                        value={ord.status}
                        onChange={(e) => onOrderStatusChange(ord.id, e.target.value as OrderStatus)}
                        className="bg-brand-50 border border-brand-200 rounded-lg px-2 py-1 text-[11px] font-bold"
                      >
                        <option value="pending">قيد المراجعة</option>
                        <option value="confirmed">تم التأكيد</option>
                        <option value="roasting_packing">جاري التحميص</option>
                        <option value="shipped">خرج للتوصيل</option>
                        <option value="delivered">تم التسليم</option>
                        <option value="cancelled">ملغي</option>
                      </select>
                    ) : (
                      <span
                        className={`inline-block text-[11px] font-extrabold px-2 py-0.5 rounded-full border ${
                          getOrderStatusMeta(ord.status).badgeClass
                        }`}
                      >
                        {getOrderStatusMeta(ord.status).label}
                      </span>
                    )}
                  </td>
                  <td className="p-2.5 text-center whitespace-nowrap">
                    <button
                      onClick={() => onPrintInvoice(ord)}
                      className="p-1.5 bg-[#231710] text-white rounded-lg hover:bg-[#3A271C] inline-flex"
                      title="طباعة الفاتورة"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Alerts Card */}
      <div className="space-y-4">
        <div className="bg-white p-4 rounded-2xl border border-brand-200 shadow-subtle space-y-2.5">
          <h3 className="text-xs sm:text-sm font-black text-brand-950 flex items-center justify-between">
            <span>حالة توفر المخزون وتنبيهات النواقص</span>
            <span className="text-[11px] bg-pistachio-100 text-pistachio-700 px-2 py-0.5 rounded-full font-bold">
              {products.length - outOfStockProducts.length} متاح
            </span>
          </h3>

          {outOfStockProducts.length === 0 && lowStockProducts.length === 0 ? (
            <div className="p-3 rounded-xl bg-pistachio-50 border border-pistachio-200 text-pistachio-700 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>جميع أصناف المتجر متوفرة بكميات آمنة في المخزون!</span>
            </div>
          ) : (
            <div className="space-y-2">
              {outOfStockProducts.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-red-700 flex items-center justify-between">
                    <span>أصناف نافدة ({outOfStockProducts.length})</span>
                    <button
                      type="button"
                      onClick={() => onOpenProductsStockFilter('out')}
                      className="underline text-[11px] hover:text-red-900"
                    >
                      عرض الكل
                    </button>
                  </div>
                  {outOfStockProducts.slice(0, 4).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-2 rounded-xl bg-red-50 border border-red-200 text-xs"
                    >
                      <span className="font-bold text-red-900 truncate">{p.name}</span>
                      {isFullAdmin ? (
                        <button
                          onClick={() => onToggleProductStock(p.id)}
                          className="bg-white text-pistachio-700 border border-pistachio-300 px-2 py-0.5 rounded-lg text-[11px] font-extrabold shrink-0"
                        >
                          إعادة التوفير
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold text-red-700 shrink-0">0 كجم</span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {lowStockProducts.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-amber-800 flex items-center justify-between">
                    <span>نواقص حرجة ≤ 5 كجم ({lowStockProducts.length})</span>
                    <button
                      type="button"
                      onClick={() => onOpenProductsStockFilter('low')}
                      className="underline text-[11px] hover:text-amber-950"
                    >
                      فلترة النواقص
                    </button>
                  </div>
                  {lowStockProducts.slice(0, 5).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-2 rounded-xl bg-amber-50 border border-amber-200 text-xs"
                    >
                      <span className="font-bold text-amber-950 truncate">{p.name}</span>
                      <span className="font-mono font-bold text-[11px] bg-white text-amber-800 border border-amber-300 px-2 py-0.5 rounded-lg shrink-0">
                        {p.stockKg} كجم متبقي
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
