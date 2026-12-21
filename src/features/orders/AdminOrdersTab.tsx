'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Package, Tag, TrendingUp } from 'lucide-react';
import StatCard from '@/components/ui/StatCard';
import OrderReturnModal from '@/components/admin/OrderReturnModal';
import SalesInvoiceEditModal from '@/components/admin/SalesInvoiceEditModal';
import type {
  AdminRole,
  Order,
  OrderStatus,
  Product,
  ShippingRate,
  StaffAccount,
  StoreSettings,
} from '@/types/store';
import {
  calculateOrderCogs,
  filterItemsByDateRange,
  isOnlineOrder,
  isPosOrder,
  type DateRangePreset,
  type FinancialDateRangeFilter,
} from '@/lib/financials';
import { downloadSalesInvoicesBackupWorkbook } from '@/modules/orders/orders-excel-backup';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { broadcastLiveSync } from '@/lib/live-sync';
import AdminOrdersChannelAndFilters from './AdminOrdersChannelAndFilters';
import AdminOrdersTable from './AdminOrdersTable';
import AdminOrderDetailDrawer from './AdminOrderDetailDrawer';
import SalesInvoicesExcelImportModal from './SalesInvoicesExcelImportModal';

interface AdminOrdersTabProps {
  orders: Order[];
  products: Product[];
  shippingRates: ShippingRate[];
  staffAccounts: StaffAccount[];
  settings: StoreSettings;
  adminToken: string;
  currentUsername?: string;
  isFullAdmin: boolean;
  currentRole: AdminRole;
  orderSearch: string;
  onOrderSearchChange: (val: string) => void;
  orderStatusFilter: 'all' | OrderStatus;
  onOrderStatusFilterChange: (val: 'all' | OrderStatus) => void;
  overviewDatePreset: DateRangePreset;
  overviewCustomStart: string;
  overviewCustomEnd: string;
  onDatePresetChange: (val: DateRangePreset) => void;
  onOrderStatusChange: (orderId: string, status: OrderStatus) => Promise<void>;
  onPrintInvoice: (order: Order) => void;
  onPreviewReceipt: (order: Order) => void;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function AdminOrdersTab({
  orders,
  products,
  shippingRates,
  staffAccounts,
  settings,
  adminToken,
  currentUsername,
  isFullAdmin,
  currentRole,
  orderSearch,
  onOrderSearchChange,
  orderStatusFilter,
  onOrderStatusFilterChange,
  overviewDatePreset,
  overviewCustomStart,
  overviewCustomEnd,
  onDatePresetChange,
  onOrderStatusChange,
  onPrintInvoice,
  onPreviewReceipt,
  refreshStore,
  showToast,
}: AdminOrdersTabProps) {
  const [orderChannelFilter, setOrderChannelFilter] = useState<'all' | 'online' | 'pos'>('all');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState<string>('all');
  const [orderGovernorateFilter, setOrderGovernorateFilter] = useState<string>('all');
  const [orderSort, setOrderSort] = useState<'newest' | 'oldest' | 'highest' | 'lowest'>('newest');
  const [ordersPage, setOrdersPage] = useState<number>(1);
  const [selectedOrderDetailId, setSelectedOrderDetailId] = useState<string | null>(null);
  const [editingSalesOrder, setEditingSalesOrder] = useState<Order | null>(null);
  const [returningOrder, setReturningOrder] = useState<Order | null>(null);
  const [settlingCodOrderId, setSettlingCodOrderId] = useState<string | null>(null);
  const [importExcelModalOpen, setImportExcelModalOpen] = useState<boolean>(false);

  const dateFilter = useMemo<FinancialDateRangeFilter>(
    () => ({
      preset: overviewDatePreset,
      startDate: overviewDatePreset === 'custom' ? overviewCustomStart : undefined,
      endDate: overviewDatePreset === 'custom' ? overviewCustomEnd : undefined,
    }),
    [overviewDatePreset, overviewCustomStart, overviewCustomEnd]
  );

  const dateFilteredOrders = useMemo(
    () => filterItemsByDateRange(orders, dateFilter),
    [orders, dateFilter]
  );

  const filteredOrders = useMemo(() => {
    const list = dateFilteredOrders.filter((o) => {
      if (orderChannelFilter === 'online' && !isOnlineOrder(o)) return false;
      if (orderChannelFilter === 'pos' && !isPosOrder(o)) return false;
      if (orderStatusFilter !== 'all') {
        const normStatus = (o.status as string) === 'preparing' ? 'roasting_packing' : o.status;
        if (normStatus !== orderStatusFilter) return false;
      }
      if (orderPaymentFilter !== 'all' && o.paymentMethod !== orderPaymentFilter) return false;
      if (orderGovernorateFilter !== 'all' && o.governorate !== orderGovernorateFilter) return false;
      if (orderSearch.trim()) {
        const q = orderSearch.trim().toLowerCase();
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.includes(q) ||
          o.governorate.toLowerCase().includes(q) ||
          o.address.toLowerCase().includes(q) ||
          (o.notes || '').toLowerCase().includes(q) ||
          (o.createdByUsername || '').toLowerCase().includes(q) ||
          (o.createdByDisplayName || '').toLowerCase().includes(q) ||
          (o.cashierId || '').toLowerCase().includes(q) ||
          (o.cashierName || '').toLowerCase().includes(q) ||
          (o.lastReturnedByUsername || '').toLowerCase().includes(q) ||
          (o.lastReturnedByDisplayName || '').toLowerCase().includes(q) ||
          (o.cancelledByUsername || '').toLowerCase().includes(q) ||
          (o.cancelledByDisplayName || '').toLowerCase().includes(q) ||
          (o.returnRecords || []).some(
            (r) =>
              (r.processedBy || '').toLowerCase().includes(q) ||
              (r.processedByUsername || '').toLowerCase().includes(q) ||
              (r.returnNumber || '').toLowerCase().includes(q)
          )
        );
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (orderSort === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (orderSort === 'highest') return b.total - a.total;
      if (orderSort === 'lowest') return a.total - b.total;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    dateFilteredOrders,
    orderChannelFilter,
    orderStatusFilter,
    orderPaymentFilter,
    orderGovernorateFilter,
    orderSearch,
    orderSort,
  ]);

  useEffect(() => {
    setOrdersPage(1);
  }, [
    orderSearch,
    orderStatusFilter,
    orderChannelFilter,
    orderPaymentFilter,
    orderGovernorateFilter,
    overviewDatePreset,
    orderSort,
  ]);

  const paginatedOrders = useMemo(() => {
    const start = (ordersPage - 1) * 25;
    return filteredOrders.slice(start, start + 25);
  }, [filteredOrders, ordersPage]);

  const filteredOrdersFinancials = useMemo(() => {
    const valid = filteredOrders.filter((o) => o.status !== 'cancelled');
    const revenue = Math.round(valid.reduce((s, o) => s + (o.total || 0), 0) * 100) / 100;
    const cogs = Math.round(valid.reduce((s, o) => s + calculateOrderCogs(o, products), 0) * 100) / 100;
    const discounts = Math.round(valid.reduce((s, o) => s + (o.discountAmount || 0), 0) * 100) / 100;
    const shipping = Math.round(valid.reduce((s, o) => s + (o.shippingCost || 0), 0) * 100) / 100;
    const netProfit = Math.round((revenue - cogs) * 100) / 100;
    const marginPercent = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0;
    return {
      validCount: valid.length,
      cancelledCount: filteredOrders.length - valid.length,
      onlineCount: valid.filter((o) => isOnlineOrder(o)).length,
      posCount: valid.filter((o) => isPosOrder(o)).length,
      revenue,
      cogs,
      discounts,
      shipping,
      netProfit,
      marginPercent,
    };
  }, [filteredOrders, products]);

  const selectedOrderDetail = useMemo(
    () => (selectedOrderDetailId ? orders.find((o) => o.id === selectedOrderDetailId) || null : null),
    [orders, selectedOrderDetailId]
  );

  const authHeaders = (json = false): Record<string, string> => {
    const h: Record<string, string> = json ? { 'Content-Type': 'application/json' } : {};
    if (adminToken) {
      h['Authorization'] = `Bearer ${adminToken}`;
      h['x-admin-token'] = adminToken;
    }
    return h;
  };

  const handleExportCsv = () => {
    const targetOrders = filteredOrders.length > 0 ? filteredOrders : orders;
    if (!targetOrders.length) {
      showToast('لا توجد فواتير مبيعات للتصدير حالياً');
      return;
    }
    downloadSalesInvoicesBackupWorkbook(
      targetOrders,
      products,
      `hafsa-sales-invoices-backup-${overviewDatePreset}-${new Date().toISOString().split('T')[0]}.xlsx`
    );
    showToast(`تم تحميل نسخة احتياطية كاملة لعدد ${targetOrders.length} فاتورة مبيعات بصيغة Excel (.xlsx) قابلة للاستعادة`);
  };

  const handleAssignOrderRider = async (orderId: string, riderId: string, riderName: string) => {
    try {
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: authHeaders(true),
        body: JSON.stringify({ orderId, riderId: riderId || null, riderName: riderName || null }),
      });
      if (res.ok) {
        await refreshStore();
        showToast('تم إسناد الطلب لمندوب التوصيل بنجاح');
      } else {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || 'فشل إسناد المندوب', 'error');
      }
    } catch {
      showToast('حدث خطأ أثناء إسناد المندوب', 'error');
    }
  };

  const handleSaveOrderNotes = async (orderId: string, notes: string) => {
    const res = await fetch('/api/orders', {
      method: 'PATCH',
      headers: authHeaders(true),
      body: JSON.stringify({ orderId, notes }),
    });
    if (res.ok) {
      await refreshStore();
      showToast('تم حفظ ملاحظات الطلب');
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    const res = await fetch(`/api/orders?orderId=${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
      headers: authHeaders(false),
    });
    if (res.ok) {
      await refreshStore({ force: true });
      broadcastLiveSync('sale');
      showToast('تم حذف الطلب من السجل');
    }
  };

  const handleAdminSettleRiderCod = async (orderId: string) => {
    setSettlingCodOrderId(orderId);
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ action: 'settle_rider_cod', orderId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await refreshStore({ force: true });
        broadcastLiveSync('treasury');
        const shortage = Number(data.shortageAmount) || 0;
        showToast(
          shortage > 0
            ? `تم توريد ${data.settledAmount} ج.م مع تسوية عجز تحصيل ${shortage} ج.م على حساب 5230`
            : data.message || 'تم توريد نقدية المندوب إلى الدرج بنجاح'
        );
      } else {
        showToast(data.error || 'تعذر توريد عهدة المندوب', 'error');
      }
    } finally {
      setSettlingCodOrderId(null);
    }
  };

  const resetAllFilters = () => {
    onOrderSearchChange('');
    setOrderChannelFilter('all');
    onOrderStatusFilterChange('all');
    setOrderPaymentFilter('all');
    setOrderGovernorateFilter('all');
    onDatePresetChange('all');
    setOrderSort('newest');
    updateUrlQueryParams({ status: null });
  };

  const posOrdersList = orders.filter((o) => o.orderSource === 'pos' || o.orderNumber?.startsWith('POS-'));
  const onlineOrdersList = orders.filter((o) => o.orderSource !== 'pos' && !o.orderNumber?.startsWith('POS-'));
  const posTotalSum = Math.round(posOrdersList.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0)), 0));
  const onlineTotalSum = Math.round(onlineOrdersList.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + Math.max(0, (o.total || 0) - (o.returnedAmountTotal || 0)), 0));

  return (
    <div className="space-y-4">
      <AdminOrdersChannelAndFilters
        orders={orders}
        shippingRates={shippingRates}
        posOrdersCount={posOrdersList.length}
        posTotalSum={posTotalSum}
        onlineOrdersCount={onlineOrdersList.length}
        onlineTotalSum={onlineTotalSum}
        orderSearch={orderSearch}
        onOrderSearchChange={onOrderSearchChange}
        orderChannelFilter={orderChannelFilter}
        onOrderChannelFilterChange={setOrderChannelFilter}
        orderStatusFilter={orderStatusFilter}
        onOrderStatusFilterChange={onOrderStatusFilterChange}
        orderPaymentFilter={orderPaymentFilter}
        onOrderPaymentFilterChange={setOrderPaymentFilter}
        orderGovernorateFilter={orderGovernorateFilter}
        onOrderGovernorateFilterChange={setOrderGovernorateFilter}
        orderSort={orderSort}
        onOrderSortChange={setOrderSort}
        overviewDatePreset={overviewDatePreset}
        onDatePresetChange={onDatePresetChange}
        onResetFilters={resetAllFilters}
        onExportCsv={handleExportCsv}
        onOpenImportExcel={isFullAdmin ? () => setImportExcelModalOpen(true) : undefined}
      />

      {(isFullAdmin || currentRole === 'accountant') && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard title={`مبيعات الفواتير (${filteredOrdersFinancials.validCount})`} value={`${filteredOrdersFinancials.revenue.toLocaleString('ar-EG')} ج.م`} subtitle={`${filteredOrdersFinancials.onlineCount} أونلاين • ${filteredOrdersFinancials.posCount} كاشير`} tone="blue" icon={<TrendingUp className="w-5 h-5" />} />
          <StatCard title="تكلفة البضاعة (COGS)" value={`${filteredOrdersFinancials.cogs.toLocaleString('ar-EG')} ج.م`} subtitle="خامات الجملة وتكاليف التغليف" tone="amber" icon={<Package className="w-5 h-5" />} />
          <StatCard title="الخصومات والشحن المحصل" value={`-${filteredOrdersFinancials.discounts.toLocaleString('ar-EG')} ج.م`} subtitle={`شحن محصل: ${filteredOrdersFinancials.shipping.toLocaleString('ar-EG')} ج.م`} tone="rose" icon={<Tag className="w-5 h-5" />} />
          <StatCard
            title="صافي ربح الفواتير"
            value={`+${filteredOrdersFinancials.netProfit.toLocaleString('ar-EG')} ج.م`}
            subtitle="بعد خصم تكلفة البضاعة والخصومات"
            tone={filteredOrdersFinancials.netProfit >= 0 ? 'emerald' : 'rose'}
            icon={<CheckCircle2 className="w-5 h-5" />}
            trend={{ label: `${filteredOrdersFinancials.marginPercent}%`, tone: filteredOrdersFinancials.netProfit >= 0 ? 'positive' : 'negative' }}
          />
        </div>
      )}

      <AdminOrdersTable
        filteredCount={filteredOrders.length}
        paginatedOrders={paginatedOrders}
        ordersPage={ordersPage}
        onPageChange={setOrdersPage}
        onResetFilters={resetAllFilters}
        financials={filteredOrdersFinancials}
        products={products}
        staffAccounts={staffAccounts}
        isFullAdmin={isFullAdmin}
        currentRole={currentRole}
        settlingCodOrderId={settlingCodOrderId}
        onOpenDetail={setSelectedOrderDetailId}
        onOpenEdit={setEditingSalesOrder}
        onOpenReturn={setReturningOrder}
        onPrintInvoice={onPrintInvoice}
        onPreviewReceipt={onPreviewReceipt}
        onStatusChange={onOrderStatusChange}
        onAssignRider={handleAssignOrderRider}
        onSettleRiderCod={handleAdminSettleRiderCod}
      />

      <OrderReturnModal
        order={returningOrder}
        adminToken={adminToken}
        actorUsername={currentUsername}
        onClose={() => setReturningOrder(null)}
        onSuccess={(msg) => {
          void refreshStore({ force: true });
          broadcastLiveSync('return');
          showToast(msg);
        }}
      />

      <SalesInvoiceEditModal
        order={editingSalesOrder}
        products={products}
        onClose={() => setEditingSalesOrder(null)}
        onSaved={(_updatedOrder, msg) => {
          setEditingSalesOrder(null);
          void refreshStore({ force: true });
          broadcastLiveSync('sale');
          showToast(msg);
        }}
      />

      <SalesInvoicesExcelImportModal
        isOpen={importExcelModalOpen}
        orders={orders}
        products={products}
        adminToken={adminToken}
        onClose={() => setImportExcelModalOpen(false)}
        onImported={(msg) => {
          void refreshStore({ force: true });
          showToast(msg);
        }}
      />

      <AdminOrderDetailDrawer
        order={selectedOrderDetail}
        settings={settings}
        adminToken={adminToken}
        isFullAdmin={isFullAdmin}
        currentRole={currentRole}
        onClose={() => setSelectedOrderDetailId(null)}
        onEditOrder={setEditingSalesOrder}
        onPrintInvoice={onPrintInvoice}
        onDeleteOrder={handleDeleteOrder}
        onSaveNotes={handleSaveOrderNotes}
        showToast={showToast}
      />
    </div>
  );
}
