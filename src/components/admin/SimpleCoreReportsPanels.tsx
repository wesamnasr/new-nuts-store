'use client';

import React, { useMemo } from 'react';
import { Order, Product, SupplyInvoice, SupplyReturnRecord } from '@/types/store';
import { useStore } from '@/context/StoreContext';
import {
  calculateNetOrderTax,
  getOrderGrossSettlementTotal,
  isRealizedRevenueOrder,
} from '@/lib/financials';
import {
  getOrderCreatorActor,
  getOrderReturnOrCancelActor,
  getReturnRecordActor,
  getSupplyReturnActor,
} from '@/lib/actor-label';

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
    const valid = posOrders.filter((o) => o.status !== 'cancelled' && o.status !== 'delivery_failed');
    const discounts = valid.reduce((s, o) => s + (o.discountAmount || 0) + (o.vipWalletRedeemed || 0), 0);
    const returns = valid.reduce((s, o) => s + (o.returnedAmountTotal || 0), 0);
    const net = valid.reduce(
      (s, o) => s + Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0) - calculateNetOrderTax(o)),
      0
    );
    let cash = 0;
    let electronic = 0;
    for (const o of valid) {
      const grossAmt = o.total || 0;
      const netAmt = Math.max(0, grossAmt - (o.returnedAmountTotal || 0));
      if (o.paymentMethod === 'split' && Array.isArray(o.paymentSplits) && o.paymentSplits.length > 0) {
        const ratio = grossAmt > 0 ? netAmt / grossAmt : 1;
        for (const sp of o.paymentSplits) {
          const spAmt = (Number(sp.amount) || 0) * ratio;
          if (sp.method === 'cod') cash += spAmt;
          else if (['card', 'instapay', 'vodafone_cash'].includes(sp.method)) electronic += spAmt;
        }
      } else if (o.paymentMethod === 'cod') cash += netAmt;
      else if (['card', 'instapay', 'vodafone_cash'].includes(o.paymentMethod)) electronic += netAmt;
    }
    return { count: valid.length, discounts, returns, net, cash, electronic };
  }, [posOrders]);

  return (
    <div className="space-y-3 tabular-nums">
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs">
        <span className="text-[#6B5A4E]">الفواتير: <strong className="text-[#231710]">{stats.count}</strong></span>
        <span className="text-[#6B5A4E]">صافي الكاشير: <strong className="text-emerald-700">{fmt(stats.net)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">نقدي: <strong className="text-[#231710]">{fmt(stats.cash)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">إلكتروني: <strong className="text-blue-700">{fmt(stats.electronic)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">خصومات ومرتجعات: <strong className="text-rose-700">{fmt(stats.discounts + stats.returns)} {currency}</strong></span>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5">رقم الفاتورة</th>
                <th className="p-2.5">التاريخ</th>
                <th className="p-2.5">الكاشير / العميل</th>
                <th className="p-2.5">الدفع</th>
                <th className="p-2.5">الأصناف</th>
                <th className="p-2.5">الإجمالي</th>
                <th className="p-2.5">مرتجع</th>
                {onPrintOrder && <th className="p-2.5 text-center">بون</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              {posOrders.length === 0 ? (
                <tr>
                  <td colSpan={onPrintOrder ? 8 : 7} className="p-6 text-center text-[#6B5A4E] font-bold">
                    لا توجد فواتير كاشير في الفترة المحددة
                  </td>
                </tr>
              ) : (
                posOrders.map((ord) => {
                  const creator = getOrderCreatorActor(ord);
                  const retOrCancel = getOrderReturnOrCancelActor(ord);
                  return (
                    <tr key={ord.id} className="hover:bg-[#FAF6F0]/60">
                      <td className="p-2.5 font-mono font-bold text-[#231710]">#{ord.orderNumber}</td>
                      <td className="p-2.5 text-[#6B5A4E]">
                        {new Date(ord.createdAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                      <td className="p-2.5">
                        <div className="font-bold text-[#231710]">{creator.formatted}</div>
                        {ord.customerName && <div className="text-[10px] text-[#6B5A4E]">{ord.customerName}</div>}
                      </td>
                      <td className="p-2.5 text-[11px] font-bold text-[#6B5A4E]">
                        {ord.paymentMethod === 'cod'
                          ? 'كاش'
                          : ord.paymentMethod === 'card'
                            ? 'فيزا'
                            : ord.paymentMethod === 'instapay'
                              ? 'إنستاباي'
                              : ord.paymentMethod === 'vodafone_cash'
                                ? 'فودافون كاش'
                                : ord.paymentMethod}
                      </td>
                      <td className="p-2.5">{ord.items.length}</td>
                      <td className="p-2.5 font-black text-emerald-700">{fmt(ord.total)} {currency}</td>
                      <td className="p-2.5 font-bold text-rose-700">
                        {(ord.returnedAmountTotal || 0) > 0 ? `${fmt(ord.returnedAmountTotal || 0)} ${currency}` : '—'}
                        {retOrCancel && <div className="text-[10px] text-rose-800">{retOrCancel.formatted}</div>}
                      </td>
                      {onPrintOrder && (
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => onPrintOrder(ord)}
                            className="px-2.5 py-1 rounded bg-[#0F1E3A] hover:bg-[#172E54] text-white text-[11px] font-bold cursor-pointer"
                          >
                            عرض
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
            {posOrders.length > 0 && (
              <tfoot>
                <tr className="bg-[#0F1E3A] text-white font-black">
                  <td className="p-2.5" colSpan={5}>الإجمالي ({stats.count} فاتورة)</td>
                  <td className="p-2.5 text-[#D4AF37]">{fmt(stats.net)} {currency}</td>
                  <td className="p-2.5" colSpan={onPrintOrder ? 2 : 1}>{fmt(stats.returns)} {currency}</td>
                </tr>
              </tfoot>
            )}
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
      (o) => o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'delivery_failed'
    );
    const realizedSales = delivered.reduce(
      (s, o) => s + Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0) - calculateNetOrderTax(o)),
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
    <div className="space-y-3 tabular-nums">
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs">
        <span className="text-[#6B5A4E]">الطلبات: <strong className="text-[#231710]">{stats.total}</strong></span>
        <span className="text-[#6B5A4E]">المسلّم ({stats.delivered}): <strong className="text-emerald-700">{fmt(stats.realizedSales)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">قيد التوصيل ({stats.active}): <strong className="text-amber-700">{fmt(stats.pendingSales)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">ملغي/فاشل: <strong className="text-rose-700">{stats.cancelled} / {stats.failed}</strong></span>
        <span className="text-[#6B5A4E]">الشحن: <strong className="text-blue-700">{fmt(stats.totalShipping)} {currency}</strong></span>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5">رقم الطلب</th>
                <th className="p-2.5">العميل</th>
                <th className="p-2.5">المنطقة</th>
                <th className="p-2.5">الحالة</th>
                <th className="p-2.5">الشحن</th>
                <th className="p-2.5">الإجمالي</th>
                <th className="p-2.5">مرتجع</th>
                {onPrintOrder && <th className="p-2.5 text-center">فاتورة</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              {onlineOrders.length === 0 ? (
                <tr>
                  <td colSpan={onPrintOrder ? 8 : 7} className="p-6 text-center text-[#6B5A4E] font-bold">
                    لا توجد طلبات أونلاين في الفترة المحددة
                  </td>
                </tr>
              ) : (
                onlineOrders.map((ord) => {
                  const creator = getOrderCreatorActor(ord);
                  const retOrCancel = getOrderReturnOrCancelActor(ord);
                  return (
                    <tr key={ord.id} className="hover:bg-[#FAF6F0]/60">
                      <td className="p-2.5 font-mono font-bold text-[#231710]">#{ord.orderNumber}</td>
                      <td className="p-2.5">
                        <div className="font-bold text-[#231710]">{ord.customerName}</div>
                        <div className="text-[10px] text-[#6B5A4E]">
                          {ord.customerPhone}{creator.username ? ` • ${creator.formatted}` : ''}
                        </div>
                      </td>
                      <td className="p-2.5 text-[#6B5A4E]">{ord.governorate || '—'}</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded bg-[#FAF6F0] text-[#231710] font-bold text-[10px]">
                          {ord.status === 'delivered'
                            ? 'تم التسليم'
                            : ord.status === 'cancelled'
                              ? 'ملغي'
                              : ord.status === 'shipped'
                                ? 'للشحن'
                                : ord.status === 'confirmed'
                                  ? 'مؤكد'
                                  : 'مراجعة'}
                        </span>
                        {retOrCancel && retOrCancel.kind === 'cancel' && (
                          <div className="text-[10px] text-rose-800">{retOrCancel.formatted}</div>
                        )}
                      </td>
                      <td className="p-2.5">{fmt(ord.shippingCost)} {currency}</td>
                      <td className="p-2.5 font-black text-emerald-700">{fmt(ord.total)} {currency}</td>
                      <td className="p-2.5 font-bold text-rose-700">
                        {(ord.returnedAmountTotal || 0) > 0 ? `${fmt(ord.returnedAmountTotal || 0)} ${currency}` : '—'}
                        {retOrCancel && retOrCancel.kind === 'return' && (
                          <div className="text-[10px] text-rose-800">{retOrCancel.formatted}</div>
                        )}
                      </td>
                      {onPrintOrder && (
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => onPrintOrder(ord)}
                            className="px-2.5 py-1 rounded bg-[#0F1E3A] hover:bg-[#172E54] text-white text-[11px] font-bold cursor-pointer"
                          >
                            عرض
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
            {onlineOrders.length > 0 && (
              <tfoot>
                <tr className="bg-[#0F1E3A] text-white font-black">
                  <td className="p-2.5" colSpan={4}>الإجمالي ({stats.total} طلب — {stats.delivered} مسلّم)</td>
                  <td className="p-2.5">{fmt(stats.totalShipping)} {currency}</td>
                  <td className="p-2.5 text-[#D4AF37]" colSpan={onPrintOrder ? 3 : 2}>{fmt(stats.realizedSales)} {currency}</td>
                </tr>
              </tfoot>
            )}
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
  const { storeData } = useStore();
  const suppliers = storeData?.suppliers || [];

  const suppliersSummary = useMemo(() => {
    const byId = new Map(suppliers.map((s) => [s.id, s]));
    const byName = new Map(suppliers.map((s) => [s.name.trim().toLowerCase(), s]));
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        phone?: string;
        specialty?: string;
        paymentTerms?: string;
        invoicesCount: number;
        totalPurchased: number;
        totalPaid: number;
        totalReturned: number;
        remaining: number;
        lastDate: string;
      }
    >();

    for (const sup of suppliers) {
      map.set(sup.id, {
        id: sup.id,
        name: sup.name,
        phone: sup.phone,
        specialty: sup.specialty,
        paymentTerms: sup.paymentTerms,
        invoicesCount: 0,
        totalPurchased: 0,
        totalPaid: 0,
        totalReturned: 0,
        remaining: 0,
        lastDate: sup.createdAt || '',
      });
    }

    for (const inv of supplyInvoices) {
      if (inv.status !== 'approved') continue;
      const matchedSup =
        (inv.supplierId && byId.get(inv.supplierId)) ||
        (inv.supplierName && byName.get(inv.supplierName.trim().toLowerCase())) ||
        undefined;
      const key = matchedSup?.id || (inv.supplierId || inv.supplierName || 'unknown').trim();
      const prev = map.get(key) || {
        id: key,
        name: matchedSup?.name || (inv.supplierName || inv.supplierId || '—').trim(),
        phone: matchedSup?.phone,
        specialty: matchedSup?.specialty,
        paymentTerms: matchedSup?.paymentTerms,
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
      const rem = typeof inv.remainingAmount === 'number' ? inv.remainingAmount : Math.max(0, total - paid - ret);
      prev.invoicesCount += 1;
      prev.totalPurchased += total;
      prev.totalPaid += paid;
      prev.totalReturned += ret;
      prev.remaining += rem;
      if (inv.createdAt > prev.lastDate) prev.lastDate = inv.createdAt;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.remaining - a.remaining || b.totalPurchased - a.totalPurchased
    );
  }, [supplyInvoices, suppliers]);

  const totals = useMemo(
    () =>
      suppliersSummary.reduce(
        (acc, s) => ({
          purchased: acc.purchased + s.totalPurchased,
          returned: acc.returned + s.totalReturned,
          netPurchased: acc.netPurchased + Math.max(0, s.totalPurchased - s.totalReturned),
          paid: acc.paid + s.totalPaid,
          remaining: acc.remaining + s.remaining,
        }),
        { purchased: 0, returned: 0, netPurchased: 0, paid: 0, remaining: 0 }
      ),
    [suppliersSummary]
  );

  return (
    <div className="space-y-3 tabular-nums">
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs">
        <span className="text-[#6B5A4E]">الموردون: <strong className="text-[#231710]">{suppliersSummary.length}</strong></span>
        <span className="text-[#6B5A4E]">صافي المشتريات: <strong className="text-[#231710]">{fmt(totals.netPurchased)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">المرتجع: <strong className="text-rose-700">{fmt(totals.returned)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">المدفوع: <strong className="text-emerald-700">{fmt(totals.paid)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">المتبقي للموردين: <strong className="text-amber-800">{fmt(totals.remaining)} {currency}</strong></span>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5">المورد</th>
                <th className="p-2.5">الفواتير</th>
                <th className="p-2.5">إجمالي التوريد</th>
                <th className="p-2.5">المدفوع</th>
                <th className="p-2.5">المرتجع</th>
                <th className="p-2.5">المتبقي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              {suppliersSummary.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-[#6B5A4E] font-bold">
                    لا توجد معاملات موردين في الفترة المحددة
                  </td>
                </tr>
              ) : (
                suppliersSummary.map((sup) => (
                  <tr key={sup.id} className="hover:bg-[#FAF6F0]/60">
                    <td className="p-2.5">
                      <div className="font-black text-[#231710]">{sup.name}</div>
                      {(sup.phone || sup.specialty) && (
                        <div className="text-[10px] text-[#6B5A4E]">
                          {[sup.phone, sup.specialty].filter(Boolean).join(' • ')}
                        </div>
                      )}
                    </td>
                    <td className="p-2.5">{sup.invoicesCount}</td>
                    <td className="p-2.5 font-bold">{fmt(sup.totalPurchased)} {currency}</td>
                    <td className="p-2.5 font-bold text-emerald-700">{fmt(sup.totalPaid)} {currency}</td>
                    <td className="p-2.5 text-rose-700">{fmt(sup.totalReturned)} {currency}</td>
                    <td className="p-2.5 font-black text-amber-800">{fmt(sup.remaining)} {currency}</td>
                  </tr>
                ))
              )}
            </tbody>
            {suppliersSummary.length > 0 && (
              <tfoot>
                <tr className="bg-[#0F1E3A] text-white font-black">
                  <td className="p-2.5" colSpan={2}>الإجمالي ({suppliersSummary.length} مورد)</td>
                  <td className="p-2.5">{fmt(totals.purchased)} {currency}</td>
                  <td className="p-2.5">{fmt(totals.paid)} {currency}</td>
                  <td className="p-2.5">{fmt(totals.returned)} {currency}</td>
                  <td className="p-2.5 text-[#D4AF37]">{fmt(totals.remaining)} {currency}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

export function ReturnsAndBestSellersReportPanel({
  orders,
  products,
  supplyReturns = [],
  currency = 'ج.م',
}: {
  orders: Order[];
  products: Product[];
  supplyReturns?: SupplyReturnRecord[];
  currency?: string;
}) {
  const bestSellers = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const o of orders) {
      if (!isRealizedRevenueOrder(o)) continue;
      const grossOrder = getOrderGrossSettlementTotal(o);
      if ((o.returnedAmountTotal || 0) >= grossOrder && grossOrder > 0) continue;
      const multiProdIds = new Set<string>();
      const counts = new Map<string, number>();
      for (const line of o.items || []) counts.set(line.productId, (counts.get(line.productId) || 0) + 1);
      counts.forEach((cnt, pid) => { if (cnt > 1) multiProdIds.add(pid); });
      for (const it of o.items || []) {
        const returnedQty = (o.returnRecords || []).reduce((sum, rr) => {
          const m = (rr.items || []).find((ri) => {
            if (it.cartItemId && ri.cartItemId) return ri.cartItemId === it.cartItemId;
            if (ri.productId !== it.productId) return false;
            if (!multiProdIds.has(it.productId)) return true;
            if (ri.weightGrams && it.customWeightGrams) {
              return Math.abs(ri.weightGrams - it.customWeightGrams) < 0.5;
            }
            return !it.weightLabel || !ri.unitLabel || ri.unitLabel === it.weightLabel;
          });
          return sum + (Number(m?.returnQty) || 0);
        }, 0);
        const netQty = Math.max(0, (Number(it.quantity) || 1) - returnedQty);
        if (netQty <= 0) continue;
        const prev = map.get(it.productId || it.productName) || { name: it.productName, qty: 0, revenue: 0 };
        prev.qty += netQty;
        prev.revenue += (Number(it.unitPrice) || 0) * netQty;
        map.set(it.productId || it.productName, prev);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 15);
  }, [orders]);

  const returnedOrders = useMemo(
    () => orders.filter((o) => (o.returnedAmountTotal || 0) > 0 || (o.returnRecords?.length || 0) > 0),
    [orders]
  );

  const lowStockCount = products.filter((p) => !p.inStock || (p.stockKg ?? 0) <= 5).length;
  const totalSalesReturns = returnedOrders.reduce((s, o) => s + (o.returnedAmountTotal || 0), 0);
  const totalSupplyReturns = supplyReturns.reduce((s, sr) => s + (sr.totalReturnAmount || 0), 0);

  return (
    <div className="space-y-3.5 tabular-nums">
      <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs">
        <span className="text-[#6B5A4E]">الأكثر مبيعاً: <strong className="text-[#231710]">{bestSellers.length} صنف</strong></span>
        <span className="text-[#6B5A4E]">مرتجعات المبيعات ({returnedOrders.length}): <strong className="text-rose-700">-{fmt(totalSalesReturns)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">مرتجعات التوريد ({supplyReturns.length}): <strong className="text-amber-800">-{fmt(totalSupplyReturns)} {currency}</strong></span>
        <span className="text-[#6B5A4E]">نواقص المخزون: <strong className="text-rose-700">{lowStockCount}</strong></span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5">#</th>
                <th className="p-2.5">الأصناف الأكثر مبيعاً</th>
                <th className="p-2.5">الكمية</th>
                <th className="p-2.5 text-left">الإيراد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              {bestSellers.length === 0 ? (
                <tr><td colSpan={4} className="p-5 text-center text-[#6B5A4E] font-bold">لا توجد مبيعات محققة</td></tr>
              ) : (
                bestSellers.map((item, idx) => (
                  <tr key={item.name} className="hover:bg-[#FAF6F0]/60">
                    <td className="p-2.5 font-mono text-[#6B5A4E]">{idx + 1}</td>
                    <td className="p-2.5 font-bold text-[#231710]">{item.name}</td>
                    <td className="p-2.5 text-[#6B5A4E]">{item.qty}</td>
                    <td className="p-2.5 font-black text-emerald-700 text-left">{fmt(item.revenue)} {currency}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                <th className="p-2.5">مرتجعات المبيعات</th>
                <th className="p-2.5">السبب والمنفذ</th>
                <th className="p-2.5 text-left">القيمة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC]">
              {returnedOrders.length === 0 ? (
                <tr><td colSpan={3} className="p-5 text-center text-[#6B5A4E] font-bold">لا توجد مرتجعات مبيعات</td></tr>
              ) : (
                returnedOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-[#FAF6F0]/60">
                    <td className="p-2.5">
                      <div className="font-mono font-bold text-[#231710]">#{o.orderNumber}</div>
                      <div className="text-[10px] text-[#6B5A4E]">{getOrderCreatorActor(o).formatted}</div>
                    </td>
                    <td className="p-2.5 text-[11px] text-[#6B5A4E]">
                      {(o.returnRecords || []).map((rr) => (
                        <div key={rr.id}>
                          {rr.reason || '—'} • <strong className="text-rose-800">{getReturnRecordActor(rr).formatted}</strong>
                        </div>
                      ))}
                    </td>
                    <td className="p-2.5 font-black text-rose-700 text-left">-{fmt(o.returnedAmountTotal || 0)} {currency}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <table className="w-full text-right text-xs border-collapse">
          <thead>
            <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
              <th className="p-2.5">رقم المرتجع</th>
              <th className="p-2.5">الفاتورة والمورد</th>
              <th className="p-2.5">الأصناف والمنفذ</th>
              <th className="p-2.5 text-left">القيمة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFE7DC]">
            {supplyReturns.length === 0 ? (
              <tr><td colSpan={4} className="p-5 text-center text-[#6B5A4E] font-bold">لا توجد مرتجعات توريد</td></tr>
            ) : (
              supplyReturns.map((sr) => (
                <tr key={sr.id} className="hover:bg-[#FAF6F0]/60">
                  <td className="p-2.5 font-mono font-bold text-amber-800">#{sr.returnNumber}</td>
                  <td className="p-2.5 font-bold text-[#231710]">#{sr.invoiceNumber} — {sr.supplierName}</td>
                  <td className="p-2.5 text-[11px] text-[#6B5A4E]">
                    {(sr.items || []).map((it) => `${it.productName} (${it.returnQty ?? it.quantity})`).join('، ')}
                    {sr.reason ? ` • ${sr.reason}` : ''} • <strong className="text-[#231710]">{getSupplyReturnActor(sr).formatted}</strong>
                  </td>
                  <td className="p-2.5 font-black text-rose-700 text-left">-{fmt(sr.totalReturnAmount)} {currency}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
