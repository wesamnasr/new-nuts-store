import type { Order, OrderStatus, PaymentMethod, PosReturnItem, PosReturnRecord } from '@/types/store';
import {
  buildOfflineReturnRecord,
  enqueuePosOfflineReturn,
  verifyOfflineManagerPinLocally,
  type OfflineManagerPinVerifier,
} from '@/lib/pos-offline-returns';
import type { PosPinChallenge } from './pos.types';
import { broadcastLiveSync } from '@/lib/live-sync';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

export interface PosOnlineAndRiderDeps {
  isOnline: boolean;
  selectedRegisterId: string;
  activeShiftId?: string;
  canSeeProfits: boolean;
  posStaffDisplayName: string;
  posStaffUsername?: string;
  offlinePinVerifier: OfflineManagerPinVerifier | null;
  recentPosOrders: Order[];
  onlineQueueOrders: Order[];
  onMarkOffline: () => void;
  getPosAuthHeaders: () => Record<string, string>;
  fetchPosData: () => Promise<void>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (title: string, sub?: string) => void;
  playCashierBeep: (freq?: number, duration?: number) => void;
  setPosLoading: (v: boolean) => void;
  setPosPinChallenge: (c: PosPinChallenge | null) => void;
  setPosPinError: (e: string | null) => void;
}

const ORDER_STATUS_AR: Record<string, string> = {
  pending: 'قيد المراجعة',
  confirmed: 'مؤكد',
  roasting_packing: 'جاري التحضير والطحن والتعبئة',
  shipped: 'خرج مع الدليفري',
  delivered: 'تم التسليم والتحصيل',
  cancelled: 'ملغي',
};

export function createPosOnlineAndRiderHandlers(deps: PosOnlineAndRiderDeps) {
  const handleReprintPrinted = (order: Order) => {
    void fetch('/api/pos', {
      method: 'POST',
      headers: deps.getPosAuthHeaders(),
      body: JSON.stringify({ action: 'log_receipt_reprint', orderId: order.id }),
    }).catch(() => {});
  };

  const executeUpdateOnlineOrderStatus = async (
    orderId: string,
    status: OrderStatus,
    managerPin?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: deps.getPosAuthHeaders(),
        body: JSON.stringify({ action: 'update_order_status', orderId, status, managerPin }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await deps.fetchPosData();
        await deps.refreshStore({ force: true });
        broadcastLiveSync('sale');
        deps.showToast(`تم تحديث حالة الطلب إلى «${ORDER_STATUS_AR[status] || status}»`);
        return { ok: true };
      }
      deps.showToast('تعذر تحديث حالة الطلب', data.error);
      return { ok: false, error: data.error || 'تعذر تحديث حالة الطلب' };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم' };
    }
  };

  const handleUpdateOnlineOrderStatus = async (orderId: string, status: OrderStatus) => {
    if (status === 'cancelled' && !deps.canSeeProfits) {
      deps.setPosPinError(null);
      deps.setPosPinChallenge({
        title: 'اعتماد إلغاء الطلب بكود المدير السري',
        subtitle: 'إلغاء الطلب ورد مخزونه ومستحقاته يتطلب إدخال كود المدير السري.',
        actionLabel: 'اعتماد الإلغاء الآن',
        onVerify: async (pin) => await executeUpdateOnlineOrderStatus(orderId, status, pin),
      });
      return;
    }
    await executeUpdateOnlineOrderStatus(orderId, status);
  };

  const handleAssignOnlineOrderRider = async (
    orderId: string,
    riderId: string,
    riderName: string
  ) => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: deps.getPosAuthHeaders(),
        body: JSON.stringify({ action: 'assign_rider', orderId, riderId, riderName }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await deps.fetchPosData();
        await deps.refreshStore({ force: true });
        broadcastLiveSync('sale');
        deps.showToast(
          riderId ? `تم إسناد الطلب للمندوب (${riderName})` : 'تم إلغاء إسناد المندوب من الطلب'
        );
      } else {
        deps.showToast('تعذر إسناد المندوب', data?.error || 'يرجى المحاولة مرة أخرى');
      }
    } catch {
      deps.showToast('خطأ في الاتصال أثناء إسناد المندوب');
    }
  };

  const handleSettleRiderCod = async (payload: { orderId?: string; settleAll?: boolean }) => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: deps.getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'settle_rider_cod',
          registerId: deps.selectedRegisterId,
          shiftId: deps.activeShiftId,
          ...payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        deps.showToast('تعذر توريد عهدة المندوب بالدرج', data?.error || 'تأكد من وجود وردية مفتوحة');
        return;
      }
      deps.playCashierBeep(1040, 0.2);
      await deps.fetchPosData();
      await deps.refreshStore({ force: true });
      broadcastLiveSync('treasury');
      const shortage = Number(data.shortageAmount) || 0;
      deps.showToast(
        `تم استلام وتوريد ${data.settledAmount} ج.م (${data.settledCount} طلب) في درج الكاشير`,
        shortage > 0
          ? `تم تحديث الدرج وتسوية عجز تحصيل (${shortage} ج.م) على حساب فروقات الصندوق 5230`
          : 'تم تحديث النقدية المتوقعة بالدرج وتصفية عهدة المندوب'
      );
    } catch {
      deps.showToast('خطأ في الاتصال أثناء توريد عهدة المندوب');
    }
  };

  const handleCreatePosReturn = async (payload: {
    orderId: string;
    items: PosReturnItem[];
    refundMethod: PosReturnRecord['refundMethod'];
    reason?: string;
    customerPhone?: string;
    managerPin?: string;
  }): Promise<PosReturnRecord | null> => {
    const cleanReason = String(payload.reason || '').trim();
    if (cleanReason.length < 2) {
      deps.showToast('يرجى تحديد أو كتابة سبب المرتجع أولاً');
      return null;
    }

    const matchedOrder = [...deps.recentPosOrders, ...deps.onlineQueueOrders].find(
      (o) => o.id === payload.orderId || o.orderNumber === payload.orderId
    );
    const isOrderPendingOffline = Boolean(matchedOrder?.offlinePendingSync);
    const currentlyOffline =
      !deps.isOnline || isBrowserNetworkOffline();

    const saveOfflineReturnFallback = async (): Promise<PosReturnRecord | null> => {
      let offlinePinDigest: string | undefined;
      if (!deps.canSeeProfits) {
        const check = await verifyOfflineManagerPinLocally(
          payload.managerPin || '',
          deps.offlinePinVerifier
        );
        if (!check.ok) {
          deps.showToast('تعذر اعتماد المرتجع أوفلاين', check.error);
          return null;
        }
        offlinePinDigest = check.digest;
      }

      const offlineRet = buildOfflineReturnRecord({
        orderId: matchedOrder?.id || payload.orderId,
        orderNumber: matchedOrder?.orderNumber || payload.orderId,
        items: payload.items,
        refundMethod: payload.refundMethod,
        reason: cleanReason,
        processedBy: deps.posStaffDisplayName || 'كاشير الفرع',
        processedByUsername: deps.posStaffUsername || undefined,
        shiftId: deps.activeShiftId,
        registerId: deps.selectedRegisterId,
        customerPhone: payload.customerPhone || matchedOrder?.customerPhone,
        allowNoShiftRefund: true,
        offlinePinDigest,
      });
      enqueuePosOfflineReturn(offlineRet);
      deps.playCashierBeep(660, 0.2);
      deps.showToast(
        `تم اعتماد المرتجع ${offlineRet.returnNumber} بنجاح`,
        `محفوظ محلياً وظاهر في السجل والدرج — المسترد: ${offlineRet.totalRefundAmount} ج.م`
      );
      return offlineRet;
    };

    deps.setPosLoading(true);
    try {
      if (currentlyOffline || isOrderPendingOffline) {
        return await saveOfflineReturnFallback();
      }

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const res = await fetch('/api/pos', {
          method: 'POST',
          headers: deps.getPosAuthHeaders(),
          signal: ctrl.signal,
          body: JSON.stringify({
            action: 'create_return',
            registerId: deps.selectedRegisterId,
            shiftId: deps.activeShiftId,
            ...payload,
            reason: cleanReason,
          }),
        });
        clearTimeout(timer);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          deps.showToast('تعذر اعتماد المرتجع', data.error || 'تحقق من البيانات والوردية المفتوحة');
          return null;
        }
        deps.playCashierBeep(660, 0.2);
        await deps.fetchPosData();
        await deps.refreshStore({ force: true });
        broadcastLiveSync('return');
        deps.showToast(
          `تم اعتماد المرتجع ${data.returnRecord.returnNumber} بنجاح`,
          `إجمالي المسترد للعميل: ${data.returnRecord.totalRefundAmount} ج.م`
        );
        return data.returnRecord as PosReturnRecord;
      } catch {
        clearTimeout(timer);
        deps.onMarkOffline();
        return await saveOfflineReturnFallback();
      }
    } finally {
      deps.setPosLoading(false);
    }
  };

  const handleCollectCustomerDebt = async (
    phone: string,
    amount: number,
    method: PaymentMethod
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: deps.getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'collect_customer_debt',
          registerId: deps.selectedRegisterId,
          shiftId: deps.activeShiftId,
          phone,
          amount,
          paymentMethod: method,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        deps.showToast('تعذر تحصيل المديونية', data.error);
        return false;
      }
      deps.playCashierBeep(1040, 0.2);
      await deps.fetchPosData();
      await deps.refreshStore({ force: true });
      broadcastLiveSync('treasury');
      deps.showToast(
        `تم تحصيل ${data.paidAmount} ج.م من مديونية العميل بنجاح`,
        `المتبقي على العميل: ${data.remainingDebt} ج.م`
      );
      return true;
    } catch {
      deps.showToast('خطأ في الاتصال أثناء تحصيل المديونية');
      return false;
    }
  };

  return {
    handleReprintPrinted,
    handleCreatePosReturn,
    handleCollectCustomerDebt,
    handleUpdateOnlineOrderStatus,
    handleAssignOnlineOrderRider,
    handleSettleRiderCod,
  };
}
