'use client';

import React, { useMemo } from 'react';
import { Globe, RotateCcw, Scale, TrendingUp, Truck } from 'lucide-react';
import { Order, Product, SupplyInvoice } from '@/types/store';

const fmt = (n: number) => Math.round(Number(n) || 0).toLocaleString('en-US');

export function PosInvoicesReportPanel({
  orders,
  currency = 'ج.م',
  onPrintOrder,
}: {
  orders: Order[];
  currency?: string;
  onPrintOrder?: (order: Order) => void;
}) {
  const posOrders = useMemo(
    () => orders.filter((o) => o.orderSource === 'pos' || o.orderNumber?.startsWith('POS-')),
    [orders]
  );

  const stats = useMemo(() => {
    const valid = posOrders.filter(
      (o) => o.status !== 'cancelled' && o.status !== 'delivery_failed'
    );
    const gross = valid.reduce((s, o) => s + (o.subtotal || o.total || 0), 0);
    const discounts = valid.reduce(
      (s, o) => s + (o.discountAmount || 0) + (o.vipWalletRedeemed || 0),
      0
    );
    const returns = valid.reduce((s, o) => s + (o.returnedAmountTotal || 0), 0);
    const net = valid.reduce(
      (s, o) => s + Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0) - (o.taxAmount || 0)),
      0
    );
    let cash = 0;
    let electronic = 0;
    for (const o of valid) {
      if (o.paymentMethod === 'split' && Array.isArray(o.paymentSplits) && o.paymentSplits.length > 0) {
        for (const sp of o.paymentSplits) {
          if (sp.method === 'cod') cash += Number(sp.amount) || 0;
          else if (['card', 'instapay', 'vodafone_cash'].includes(sp.method)) {
            electronic += Number(sp.amount) || 0;
          }
        }
      } else if (o.paymentMethod === 'cod') {
        cash += Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0));
      } else if (['card', 'instapay', 'vodafone_cash'].includes(o.paymentMethod)) {
        electronic += Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0));
      }
    }
    return { count: valid.length, gross, discounts, returns, net, cash, electronic };
  }, [posOrders]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[11px] font-bold text-slate-500">عدد فواتير الكاشير</div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">{stats.count}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[11px] font-bold text-slate-500">صافي مبيعات الكاشير</div>
          <div className="text-xl font-black text-emerald-700 mt-1 tabular-nums">
            {fmt(stats.net)} {currency}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[11px] font-bold text-slate-500">مبيعات نقدي (كاش)</div>
          <div className="text-lg font-black text-slate-900 mt-1 tabular-nums">
            {fmt(stats.cash)} {currency}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[11px] font-bold text-slate-500">فيزا وتحويلات إلكترونية</div>
          <div className="text-lg font-black text-blue-700 mt-1 tabular-nums">
            {fmt(stats.electronic)} {currency}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[11px] font-bold text-slate-500">الخصومات والمرتجعات</div>
          <div className="text-lg font-black text-rose-700 mt-1 tabular-nums">
            {fmt(stats.discounts + stats.returns)} {currency}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="font-cairo font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <Scale className="w-4 h-4 text-blue-700" />
            <span>سجل فواتير الكاشير ({posOrders.length})</span>
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <th className="p-3">رقم الفاتورة</th>
                <th className="p-3">التاريخ والوقت</th>
                <th className="p-3">الكاشير / العميل</th>
                <th className="p-3">الدفع</th>
                <th className="p-3">الأصناف</th>
                <th className="p-3">الإجمالي</th>
                <th className="p-3">مرتجع</th>
                {onPrintOrder && <th className="p-3 text-center">بون</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {posOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500 font-bold">
                    لا توجد فواتير كاشير في الفترة المحددة.
                  </td>
                </tr>
              ) : (
                posOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-slate-900">#{ord.orderNumber}</td>
                    <td className="p-3 text-slate-600 tabular-nums">
                      {new Date(ord.createdAt).toLocaleString('ar-EG', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="p-3 font-bold text-slate-800">
                      {ord.cashierName || ord.customerName || 'عميل كاشير'}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-[11px]">
                        {ord.paymentMethod === 'cod'
                          ? 'كاش'
                          : ord.paymentMethod === 'card'
                            ? 'فيزا'
                            : ord.paymentMethod === 'instapay'
                              ? 'إنستاباي'
                              : ord.paymentMethod === 'vodafone_cash'
                                ? 'فودافون كاش'
                                : ord.paymentMethod}
                      </span>
                    </td>
                    <td className="p-3 text-slate-700">{ord.items.length} صنف</td>
                    <td className="p-3 font-black text-emerald-700 tabular-nums">
                      {fmt(ord.total)} {currency}
                    </td>
                    <td className="p-3 font-bold text-rose-700 tabular-nums">
                      {(ord.returnedAmountTotal || 0) > 0
                        ? `${fmt(ord.returnedAmountTotal || 0)} ${currency}`
                        : '—'}
                    </td>
                    {onPrintOrder && (
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => onPrintOrder(ord)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
                        >
                          عرض
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function OnlineOrdersReportPanel({
  orders,
  currency = 'ج.م',
  onPrintOrder,
}: {
  orders: Order[];
  currency?: string;
  onPrintOrder?: (order: Order) => void;
}) {
  const onlineOrders = useMemo(
    () => orders.filter((o) => o.orderSource !== 'pos' && !o.orderNumber?.startsWith('POS-')),
    [orders]
  );

  const stats = useMemo(() => {
    const delivered = onlineOrders.filter((o) => o.status === 'delivered');
    const cancelled = onlineOrders.filter((o) => o.status === 'cancelled');
    const failed = onlineOrders.filter((o) => o.status === 'delivery_failed');
    const active = onlineOrders.filter(
      (o) =>
        o.status !== 'delivered' &&
        o.status !== 'cancelled' &&
        o.status !== 'delivery_failed'
    );
    // Certified accounting rule: realized online revenue counts ONLY delivered orders (excl. VAT)
    const realizedSales = delivered.reduce(
      (s, o) => s + Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0) - (o.taxAmount || 0)),
      0
    );
    const pendingSales = active.reduce((s, o) => s + (o.total || 0), 0);
    const totalShipping = delivered.reduce((s, o) => s + (o.shippingCost || 0), 0);
    return {
      total: onlineOrders.length,
      delivered: delivered.length,
      active: active.length,
      cancelled: cancelled.length,
      failed: failed.length,
      realizedSales,
      pendingSales,
      totalShipping,
    };
  }, [onlineOrders]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[11px] font-bold text-slate-500">إجمالي الطلبات الأونلاين</div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 p-3.5">
          <div className="text-[11px] font-bold text-emerald-700">الإيراد المحقق (تم التسليم فقط)</div>
          <div className="text-xl font-black text-emerald-700 mt-1 tabular-nums">
            {fmt(stats.realizedSales)} {currency}
          </div>
          <div className="text-[10px] font-bold text-slate-500 mt-0.5">{stats.delivered} طلب مسلّم</div>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-3.5">
          <div className="text-[11px] font-bold text-amber-800">طلبات قيد التجهيز / الشحن</div>
          <div className="text-xl font-black text-amber-700 mt-1 tabular-nums">
            {fmt(stats.pendingSales)} {currency}
          </div>
          <div className="text-[10px] font-bold text-slate-500 mt-0.5">{stats.active} طلب (غير داخل بالأرباح بعد)</div>
        </div>
        <div className="bg-white rounded-xl border border-rose-200 p-3.5">
          <div className="text-[11px] font-bold text-rose-700">ملغي وفاشل التسليم</div>
          <div className="text-sm font-black text-rose-800 mt-1 tabular-nums">
            {stats.cancelled} ملغي • {stats.failed} فشل تسليم
          </div>
          <div className="text-[10px] font-bold text-slate-500 mt-0.5">مستبعد بالكامل من الإيراد</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[11px] font-bold text-slate-500">إيراد الشحن (للمسلّم)</div>
          <div className="text-lg font-black text-blue-700 mt-1 tabular-nums">
            {fmt(stats.totalShipping)} {currency}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
          <h3 className="font-cairo font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-700" />
            <span>سجل الطلبات الأونلاين ({onlineOrders.length})</span>
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <th className="p-3">رقم الطلب</th>
                <th className="p-3">العميل والهاتف</th>
                <th className="p-3">المنطقة</th>
                <th className="p-3">الحالة</th>
                <th className="p-3">الشحن</th>
                <th className="p-3">الإجمالي</th>
                <th className="p-3">مرتجع</th>
                {onPrintOrder && <th className="p-3 text-center">فاتورة</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {onlineOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500 font-bold">
                    لا توجد طلبات أونلاين في الفترة المحددة.
                  </td>
                </tr>
              ) : (
                onlineOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-slate-900">#{ord.orderNumber}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{ord.customerName}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">{ord.customerPhone}</div>
                    </td>
                    <td className="p-3 text-slate-700">{ord.governorate || '—'}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-[11px]">
                        {ord.status === 'delivered'
                          ? 'تم التسليم'
                          : ord.status === 'cancelled'
                            ? 'ملغي'
                            : ord.status === 'shipped'
                              ? 'خرج للشحن'
                              : ord.status === 'confirmed'
                                ? 'مؤكد'
                                : 'قيد المراجعة'}
                      </span>
                    </td>
                    <td className="p-3 tabular-nums">{fmt(ord.shippingCost)} {currency}</td>
                    <td className="p-3 font-black text-emerald-700 tabular-nums">
                      {fmt(ord.total)} {currency}
                    </td>
                    <td className="p-3 font-bold text-rose-700 tabular-nums">
                      {(ord.returnedAmountTotal || 0) > 0
                        ? `${fmt(ord.returnedAmountTotal || 0)} ${currency}`
                        : '—'}
                    </td>
                    {onPrintOrder && (
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => onPrintOrder(ord)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
                        >
                          عرض
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SuppliersReportPanel({
  supplyInvoices,
  currency = 'ج.م',
}: {
  supplyInvoices: SupplyInvoice[];
  currency?: string;
}) {
  const suppliersSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        invoicesCount: number;
        totalPurchased: number;
        totalPaid: number;
        totalReturned: number;
        remaining: number;
        lastDate: string;
      }
    >();

    for (const inv of supplyInvoices) {
      if (inv.status === 'rejected') continue;
      const key = (inv.supplierName || inv.supplierId || 'مورد غير محدد').trim();
      const prev = map.get(key) || {
        name: key,
        invoicesCount: 0,
        totalPurchased: 0,
        totalPaid: 0,
        totalReturned: 0,
        remaining: 0,
        lastDate: inv.createdAt,
      };
      const total = Number(inv.totalAmount) || 0;
      const paid = Number(inv.paidAmount) || 0;
      const ret = Number(inv.returnedAmount) || 0;
      const rem =
        typeof inv.remainingAmount === 'number'
          ? inv.remainingAmount
          : Math.max(0, total - paid - ret);
      prev.invoicesCount += 1;
      prev.totalPurchased += total;
      prev.totalPaid += paid;
      prev.totalReturned += ret;
      prev.remaining += rem;
      if (inv.createdAt > prev.lastDate) prev.lastDate = inv.createdAt;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.remaining - a.remaining);
  }, [supplyInvoices]);

  const totals = useMemo(
    () =>
      suppliersSummary.reduce(
        (acc, s) => ({
          purchased: acc.purchased + s.totalPurchased,
          paid: acc.paid + s.totalPaid,
          remaining: acc.remaining + s.remaining,
        }),
        { purchased: 0, paid: 0, remaining: 0 }
      ),
    [suppliersSummary]
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold text-slate-500">إجمالي المشتريات من الموردين</div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
            {fmt(totals.purchased)} {currency}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold text-slate-500">إجمالي المدفوع للموردين</div>
          <div className="text-xl font-black text-emerald-700 mt-1 tabular-nums">
            {fmt(totals.paid)} {currency}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold text-slate-500">الرصيد المتبقي (مستحقات الموردين)</div>
          <div className="text-xl font-black text-rose-700 mt-1 tabular-nums">
            {fmt(totals.remaining)} {currency}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
          <h3 className="font-cairo font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <Truck className="w-4 h-4 text-blue-700" />
            <span>كشف أرصدة الموردين ({suppliersSummary.length} مورد)</span>
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <th className="p-3">اسم المورد</th>
                <th className="p-3">عدد الفواتير</th>
                <th className="p-3">إجمالي التوريد</th>
                <th className="p-3">المدفوع</th>
                <th className="p-3">مرتجعات توريد</th>
                <th className="p-3">المتبقي للمورد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliersSummary.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500 font-bold">
                    لا توجد معاملات موردين في الفترة المحددة.
                  </td>
                </tr>
              ) : (
                suppliersSummary.map((sup) => (
                  <tr key={sup.name} className="hover:bg-slate-50">
                    <td className="p-3 font-extrabold text-slate-900">{sup.name}</td>
                    <td className="p-3 tabular-nums">{sup.invoicesCount}</td>
                    <td className="p-3 font-bold tabular-nums">{fmt(sup.totalPurchased)} {currency}</td>
                    <td className="p-3 font-bold text-emerald-700 tabular-nums">
                      {fmt(sup.totalPaid)} {currency}
                    </td>
                    <td className="p-3 tabular-nums">{fmt(sup.totalReturned)} {currency}</td>
                    <td className="p-3 font-black text-rose-700 tabular-nums">
                      {fmt(sup.remaining)} {currency}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ReturnsAndBestSellersReportPanel({
  orders,
  products,
  currency = 'ج.م',
}: {
  orders: Order[];
  products: Product[];
  currency?: string;
}) {
  const bestSellers = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      if ((o.returnedAmountTotal || 0) >= (o.total || 0) && (o.total || 0) > 0) continue;
      for (const it of o.items || []) {
        const returnedQty = (o.returnRecords || []).reduce((sum, rr) => {
          const m = (rr.items || []).find(
            (ri) =>
              (it.cartItemId && ri.cartItemId === it.cartItemId) || ri.productId === it.productId
          );
          return sum + (Number(m?.returnQty) || 0);
        }, 0);
        const netQty = Math.max(0, (Number(it.quantity) || 1) - returnedQty);
        if (netQty <= 0) continue;
        const prev = map.get(it.productId || it.productName) || {
          name: it.productName,
          qty: 0,
          revenue: 0,
        };
        prev.qty += netQty;
        prev.revenue += (Number(it.unitPrice) || 0) * netQty;
        map.set(it.productId || it.productName, prev);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 15);
  }, [orders]);

  const returnedOrders = useMemo(
    () => orders.filter((o) => (o.returnedAmountTotal || 0) > 0 || (o.returnRecords?.length || 0) > 0),
    [orders]
  );

  const lowStockCount = products.filter((p) => !p.inStock || (p.stockKg ?? 0) <= 5).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Best Sellers */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="font-cairo font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-700" />
            <span>الأصناف الأكثر مبيعاً ({bestSellers.length})</span>
          </h3>
          <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
            نواقص المخزون: {lowStockCount}
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {bestSellers.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 font-bold">
              لا توجد مبيعات في الفترة المحددة.
            </div>
          ) : (
            bestSellers.map((item, idx) => (
              <div key={item.name} className="px-4 py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 font-black flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-slate-900 truncate">{item.name}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-slate-500">{item.qty} وحدة</span>
                  <span className="font-black text-emerald-700">
                    {fmt(item.revenue)} {currency}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Returns with Reasons */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
          <h3 className="font-cairo font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-rose-600" />
            <span>سجل المرتجعات وأسبابها ({returnedOrders.length})</span>
          </h3>
        </div>
        <div className="divide-y divide-slate-100">
          {returnedOrders.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 font-bold">
              لا توجد مرتجعات مسجلة في الفترة المحددة.
            </div>
          ) : (
            returnedOrders.map((o) => (
              <div key={o.id} className="px-4 py-2.5 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-slate-900">
                    #{o.orderNumber} ({o.orderSource === 'pos' ? 'كاشير' : 'أونلاين'})
                  </span>
                  <span className="font-black text-rose-700 tabular-nums">
                    -{fmt(o.returnedAmountTotal || 0)} {currency}
                  </span>
                </div>
                {(o.returnRecords || []).map((rr) => (
                  <div key={rr.id} className="text-[11px] text-slate-600">
                    السبب: <strong className="text-slate-800">{rr.reason || 'غير محدد'}</strong> •
                    بواسطة {rr.processedBy}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
