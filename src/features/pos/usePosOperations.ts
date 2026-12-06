'use client';

import { useCallback } from 'react';
import type { Order, PaymentMethod, PosRegisterConfig, PosReturnItem, PosReturnRecord, PosShift } from '@/types/store';
import { openCashDrawerDirect } from '@/lib/escpos-printer';
import { broadcastLiveSync } from '@/lib/live-sync';
import { getPosOfflineQueue, syncPosOfflineQueue } from '@/lib/pos-offline';
import { getPosOfflineOpsQueue } from '@/lib/pos-offline-ops';
import { getPosOfflineReturnsQueue, type OfflineManagerPinVerifier } from '@/lib/pos-offline-returns';
import type { PosPinChallenge } from './pos.types';
import { createPosOnlineAndRiderHandlers } from './pos-online-rider.helpers';
import { executeAddExpenseOffline, executeCashMovementOffline, executeCloseShiftOffline, executeOpenShiftOffline } from './pos-offline-ops.helpers';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

interface UsePosOperationsParams {
  posAuthenticated: boolean;
  isOnline: boolean;
  posToken: string;
  selectedRegisterId: string;
  posRegisters: PosRegisterConfig[];
  activeShift: PosShift | null;
  currency: string;
  canSeeProfits: boolean;
  posStaffDisplayName: string;
  posStaffUsername: string;
  offlinePinVerifier: OfflineManagerPinVerifier | null;
  recentPosOrders: Order[];
  onlineQueueOrders: Order[];
  onMarkOffline: () => void;
  maxCashierExpenseWithoutPin: number;
  getPosAuthHeaders: () => Record<string, string>;
  fetchPosData: (overrideToken?: string, overrideRegisterId?: string) => Promise<void>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (title: string, sub?: string) => void;
  playCashierBeep: (freq?: number, duration?: number) => void;
  setPosLoading: (v: boolean) => void;
  setOfflineQueueCount: (n: number) => void;
  setPosPinChallenge: (c: PosPinChallenge | null) => void;
  setPosPinError: (e: string | null) => void;
  onShiftClosedZReport: (shift: PosShift) => void;
}

export function usePosOperations({
  posAuthenticated,
  isOnline,
  posToken,
  selectedRegisterId,
  posRegisters,
  activeShift,
  currency,
  canSeeProfits,
  posStaffDisplayName,
  posStaffUsername,
  offlinePinVerifier,
  recentPosOrders,
  onlineQueueOrders,
  onMarkOffline,
  maxCashierExpenseWithoutPin,
  getPosAuthHeaders,
  fetchPosData,
  refreshStore,
  showToast,
  playCashierBeep,
  setPosLoading,
  setOfflineQueueCount,
  setPosPinChallenge,
  setPosPinError,
  onShiftClosedZReport,
}: UsePosOperationsParams) {
  const logPosException = useCallback(
    (exceptionType: 'cart_item_removed' | 'held_invoice_deleted', details: string, amount?: number) => {
      if (!posAuthenticated || !isOnline) return;
      void fetch('/api/pos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(posToken ? { Authorization: `Bearer ${posToken}` } : {}),
        },
        body: JSON.stringify({
          action: 'log_pos_exception',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          exceptionType,
          details,
          amount,
        }),
      }).catch(() => {});
    },
    [posAuthenticated, isOnline, posToken, selectedRegisterId, activeShift?.id]
  );

  const isCurrentlyOffline = () => !isOnline || isBrowserNetworkOffline();

  const handleOpenNewShift = async (
    cashierName: string,
    shiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل',
    openingCash: number,
    cupsOpeningCount?: number,
    packagingOpeningCounts?: Record<string, number>,
    credentials?: {
      employeeUsername?: string; employeePassword?: string;
      managerPin?: string; floatDifferenceReason?: 'returned_to_safe' | 'opening_shortage';
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    setPosLoading(true);
    const selectedRegObj = posRegisters.find((r) => r.id === selectedRegisterId);
    const runOfflineOpen = async () => {
      const offRes = await executeOpenShiftOffline({
        selectedRegisterId, selectedRegObj, cashierName,
        actorUsername: posStaffUsername, actorDisplayName: posStaffDisplayName,
        shiftPeriod, openingCash, cupsOpeningCount, packagingOpeningCounts, credentials,
      });
      if (offRes.ok) {
        setOfflineQueueCount(getPosOfflineQueue().length + getPosOfflineReturnsQueue().length + getPosOfflineOpsQueue().length);
        showToast('تم فتح وردية الكاشير أوفلاين بنجاح', 'ستُرفع تلقائياً إلى السحابة فور عودة الإنترنت');
      } else {
        showToast('تعذر فتح الوردية أوفلاين', offRes.error);
      }
      return offRes;
    };
    try {
      if (isCurrentlyOffline()) return await runOfflineOpen();
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'open_shift',
          registerId: selectedRegisterId,
          registerName: selectedRegObj?.name,
          cashierName, shiftPeriod, openingCash, cupsOpeningCount, packagingOpeningCounts,
          employeeUsername: credentials?.employeeUsername,
          employeePassword: credentials?.employeePassword,
          managerPin: credentials?.managerPin,
          floatDifferenceReason: credentials?.floatDifferenceReason,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchPosData();
        void refreshStore({ force: true });
        broadcastLiveSync('shift');
        showToast('تم فتح وردية الكاشير الجديدة بنجاح');
        return { ok: true };
      }
      showToast('تعذر فتح الوردية', data.error);
      return { ok: false, error: data.error || 'تعذر فتح الوردية' };
    } catch {
      onMarkOffline();
      return await runOfflineOpen();
    } finally {
      setPosLoading(false);
    }
  };

  const handleCloseShift = async (
    actualClosingCash: number,
    notes?: string,
    cupsActualRemaining?: number,
    floatCarriedForward?: number,
    packagingActualCounts?: Record<string, number>,
    managerPin?: string
  ): Promise<boolean> => {
    if (!activeShift) return false;
    setPosLoading(true);
    const runOfflineClose = () => {
      const closedOffline = executeCloseShiftOffline({
        activeShift, selectedRegisterId,
        actorUsername: posStaffUsername, actorDisplayName: posStaffDisplayName,
        actualClosingCash, notes, cupsActualRemaining, floatCarriedForward, packagingActualCounts,
      });
      setOfflineQueueCount(getPosOfflineQueue().length + getPosOfflineReturnsQueue().length + getPosOfflineOpsQueue().length);
      onShiftClosedZReport(closedOffline);
      showToast('تم تقفيل الوردية أوفلاين وإصدار تقرير الإقفال', 'يمكنك فتح الوردية التالية فوراً وستتم المزامنة تلقائياً عند عودة الإنترنت');
    };
    try {
      if (isCurrentlyOffline()) {
        runOfflineClose();
        return true;
      }
      const pendingCount = getPosOfflineQueue().length + getPosOfflineReturnsQueue().length + getPosOfflineOpsQueue().length;
      if (pendingCount > 0) {
        const syncRes = await syncPosOfflineQueue(posToken, { registerId: selectedRegisterId, shiftId: activeShift.id });
        setOfflineQueueCount(syncRes.remainingCount);
        if (!syncRes.success || syncRes.remainingCount > 0) {
          if (syncRes.networkError) {
            onMarkOffline();
            runOfflineClose();
            return true;
          }
          showToast(
            `يوجد ${syncRes.remainingCount || pendingCount} عمليات أوفلاين لم تتم مزامنتها بعد`,
            syncRes.error || 'يرجى التأكد من المزامنة أولاً قبل تقفيل الوردية أونلاين'
          );
          return false;
        }
      }
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'close_shift',
          registerId: selectedRegisterId,
          shiftId: activeShift.id,
          actualClosingCash, notes, cupsActualRemaining, floatCarriedForward, packagingActualCounts,
          ...(managerPin ? { managerPin } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchPosData();
        void refreshStore({ force: true });
        broadcastLiveSync('shift');
        onShiftClosedZReport(data.closedShift || activeShift);
        showToast('تم تقفيل الوردية وتوريد الحصيلة للخزينة وإصدار تقرير الإقفال');
        return true;
      } else {
        showToast('تعذر تقفيل الوردية', data.error);
        return false;
      }
    } catch {
      onMarkOffline();
      runOfflineClose();
      return true;
    } finally {
      setPosLoading(false);
    }
  };

  const handleAddExpense = async (
    title: string,
    amount: number,
    category: string,
    managerPin?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!managerPin && !canSeeProfits && amount > maxCashierExpenseWithoutPin) {
      setPosPinError(null);
      setPosPinChallenge({
        title: 'اعتماد مصروف يتجاوز سقف الكاشير',
        subtitle: `المصروف بقيمة ${amount} ${currency} يتجاوز حد الصرف المباشر (${maxCashierExpenseWithoutPin} ${currency}) ويتطلب كود المدير السري.`,
        actionLabel: 'اعتماد وتسجيل المصروف',
        onVerify: async (pin) => await handleAddExpense(title, amount, category, pin),
      });
      return { ok: false };
    }

    setPosLoading(true);
    const runOfflineExpense = async () => {
      const offRes = await executeAddExpenseOffline({
        activeShift, selectedRegisterId,
        actorUsername: posStaffUsername, actorDisplayName: posStaffDisplayName,
        canSeeProfits, maxCashierExpenseWithoutPin, offlinePinVerifier,
        title, amount, category, managerPin,
      });
      if (offRes.ok) {
        setOfflineQueueCount(getPosOfflineQueue().length + getPosOfflineReturnsQueue().length + getPosOfflineOpsQueue().length);
        showToast('تم تسجيل المصروف أوفلاين وخصمه من عهدة الدرج', 'ستتم المزامنة تلقائياً فور عودة الإنترنت');
      } else {
        showToast('تعذر تسجيل المصروف أوفلاين', offRes.error);
      }
      return offRes;
    };
    try {
      if (isCurrentlyOffline()) return await runOfflineExpense();
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'add_expense',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          title, amount, category, managerPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchPosData();
        void refreshStore({ force: true });
        broadcastLiveSync('expense');
        showToast('تم تسجيل المصروف وخصمه من النقدية المتوقعة بالدرج');
        return { ok: true };
      }
      if (data.requiresManagerPin && !managerPin) {
        setPosPinError(null);
        setPosPinChallenge({
          title: 'اعتماد مصروف يتجاوز سقف الكاشير',
          subtitle: data.error || `المصروف بقيمة ${amount} ${currency} يتجاوز حد الصرف المباشر (${maxCashierExpenseWithoutPin} ${currency}) ويتطلب كود المدير السري.`,
          actionLabel: 'اعتماد وتسجيل المصروف',
          onVerify: async (pin) => await handleAddExpense(title, amount, category, pin),
        });
        return { ok: false, error: data.error };
      }
      showToast('تعذر تسجيل المصروف', data.error || 'تأكد من وجود وردية مفتوحة');
      return { ok: false, error: data.error || 'تعذر تسجيل المصروف' };
    } catch {
      onMarkOffline();
      return await runOfflineExpense();
    } finally {
      setPosLoading(false);
    }
  };

  const executeCashMovement = async (
    payload: { movementType: 'cash_drop' | 'cash_topup'; amount: number; reason: string },
    managerPin?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    setPosLoading(true);
    const runOfflineMovement = async () => {
      const offRes = await executeCashMovementOffline({
        activeShift, selectedRegisterId,
        actorUsername: posStaffUsername, actorDisplayName: posStaffDisplayName,
        canSeeProfits, offlinePinVerifier,
        movementType: payload.movementType, amount: payload.amount, reason: payload.reason, managerPin,
      });
      if (offRes.ok) {
        playCashierBeep(900, 0.16);
        setOfflineQueueCount(getPosOfflineQueue().length + getPosOfflineReturnsQueue().length + getPosOfflineOpsQueue().length);
        showToast(
          payload.movementType === 'cash_drop'
            ? `تم تسجيل توريد ${payload.amount} ${currency} أوفلاين`
            : `تم تسجيل تغذية الدرج بمبلغ ${payload.amount} ${currency} أوفلاين`,
          'ستتم المزامنة تلقائياً فور عودة الإنترنت'
        );
      } else {
        showToast('تعذر تنفيذ حركة النقدية أوفلاين', offRes.error);
      }
      return offRes;
    };
    try {
      if (isCurrentlyOffline()) return await runOfflineMovement();
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'cash_movement',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          ...payload,
          managerPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('تعذر تنفيذ حركة النقدية', data.error || 'تحقق من الصلاحية وكود المدير');
        return { ok: false, error: data.error || 'تعذر تنفيذ حركة النقدية' };
      }
      playCashierBeep(900, 0.16);
      await fetchPosData();
      void refreshStore({ force: true });
      broadcastLiveSync('treasury');
      showToast(
        payload.movementType === 'cash_drop'
          ? `تم توريد ${payload.amount} ${currency} للخزينة الرئيسية`
          : `تم استلام وتغذية الدرج بمبلغ ${payload.amount} ${currency}`,
        payload.reason
      );
      return { ok: true };
    } catch {
      onMarkOffline();
      return await runOfflineMovement();
    } finally {
      setPosLoading(false);
    }
  };

  const handleCashMovement = async (payload: {
    movementType: 'cash_drop' | 'cash_topup';
    amount: number;
    reason: string;
  }) => {
    if (!canSeeProfits) {
      setPosPinError(null);
      setPosPinChallenge({
        title:
          payload.movementType === 'cash_drop'
            ? 'اعتماد توريد نقدية للخزينة (سحب فائض)'
            : 'اعتماد تغذية درج الكاشير بفكة',
        subtitle: `المبلغ: ${payload.amount} ${currency} • السبب: ${payload.reason}`,
        actionLabel: 'اعتماد الحركة الآن',
        onVerify: async (pin) => await executeCashMovement(payload, pin),
      });
      return;
    }
    await executeCashMovement(payload);
  };

  const handleCorrectPaymentMethod = async (payload: {
    orderId: string;
    newPaymentMethod: PaymentMethod;
    paymentReference?: string;
    managerPin?: string;
  }): Promise<boolean> => {
    setPosLoading(true);
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({ action: 'correct_payment_method', ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('تعذر تعديل طريقة الدفع', data.error || 'تحقق من كود المدير وحالة الوردية');
        return false;
      }
      playCashierBeep(920, 0.15);
      await fetchPosData();
      await refreshStore({ force: true });
      broadcastLiveSync('sale');
      showToast('تم تعديل طريقة الدفع وتحديث عهدة الوردية بنجاح');
      return true;
    } catch {
      showToast('خطأ في الاتصال أثناء تعديل طريقة الدفع');
      return false;
    } finally {
      setPosLoading(false);
    }
  };

  const executeManualDrawerOpen = async (
    reason: string,
    managerPin?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'authorize_manual_drawer_open',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          reason,
          managerPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'تعذر اعتماد فتح الدرج اليدوي' };
      const desk = typeof window !== 'undefined'
        ? (window as unknown as { mizanDesktop?: { openCashDrawer?: (p?: string, id?: string) => Promise<{ ok: boolean; error?: string }> } }).mizanDesktop
        : undefined;
      if (desk?.openCashDrawer) {
        const drawerRes = await desk.openCashDrawer();
        if (drawerRes && !drawerRes.ok) {
          showToast('تم توثيق السبب لكن تعذر إرسال نبضة الدرج', drawerRes.error || 'افحص توصيل الطابعة');
          return { ok: true };
        }
      } else {
        await openCashDrawerDirect().catch(() => {});
      }
      showToast('تم فتح الدرج اليدوي وتوثيق السبب في سجل الرقابة', reason);
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم لتوثيق فتح الدرج' };
    }
  };

  const onlineAndRider = createPosOnlineAndRiderHandlers({
    isOnline,
    selectedRegisterId,
    activeShiftId: activeShift?.id,
    canSeeProfits,
    posStaffDisplayName,
    posStaffUsername,
    offlinePinVerifier,
    recentPosOrders,
    onlineQueueOrders,
    onMarkOffline,
    getPosAuthHeaders,
    fetchPosData,
    refreshStore,
    showToast,
    playCashierBeep,
    setPosLoading,
    setPosPinChallenge,
    setPosPinError,
  });

  return {
    logPosException,
    handleOpenNewShift,
    handleCloseShift,
    handleAddExpense,
    handleCashMovement,
    handleCorrectPaymentMethod,
    executeManualDrawerOpen,
    ...onlineAndRider,
  };
}
