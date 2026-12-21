'use client';

import type { PosRegisterConfig, PosShift } from '@/types/store';
import { broadcastLiveSync } from '@/lib/live-sync';
import { getPosOfflineQueue, syncPosOfflineQueue } from '@/lib/pos-offline';
import { getPosOfflineOpsQueue } from '@/lib/pos-offline-ops';
import {
  getPosOfflineReturnsQueue,
  verifyOfflineManagerPinLocally,
  type OfflineManagerPinVerifier,
} from '@/lib/pos-offline-returns';
import {
  executeCloseShiftOffline,
  executeOpenShiftOffline,
} from './pos-offline-ops.helpers';

export interface CreatePosShiftHandlersParams {
  posToken: string;
  selectedRegisterId: string;
  posRegisters: PosRegisterConfig[];
  activeShift: PosShift | null;
  canSeeProfits: boolean;
  posStaffDisplayName: string;
  posStaffUsername: string;
  offlinePinVerifier: OfflineManagerPinVerifier | null;
  isCurrentlyOffline: () => boolean;
  onMarkOffline: () => void;
  getPosAuthHeaders: () => Record<string, string>;
  fetchPosData: (overrideToken?: string, overrideRegisterId?: string) => Promise<void>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (title: string, sub?: string) => void;
  setPosLoading: (v: boolean) => void;
  setOfflineQueueCount: (n: number) => void;
  onShiftClosedZReport: (shift: PosShift) => void;
}

export function createPosShiftHandlers(p: CreatePosShiftHandlersParams) {
  const countAllOfflineQueues = () =>
    getPosOfflineQueue().length +
    getPosOfflineReturnsQueue().length +
    getPosOfflineOpsQueue().length;

  const handleOpenNewShift = async (
    cashierName: string,
    shiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل',
    openingCash: number,
    cupsOpeningCount?: number,
    packagingOpeningCounts?: Record<string, number>,
    credentials?: {
      employeeUsername?: string;
      employeePassword?: string;
      managerPin?: string;
      floatDifferenceReason?: 'returned_to_safe' | 'opening_shortage';
      notes?: string;
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    p.setPosLoading(true);
    const selectedRegObj = p.posRegisters.find((r) => r.id === p.selectedRegisterId);
    const runOfflineOpen = async () => {
      const offRes = await executeOpenShiftOffline({
        selectedRegisterId: p.selectedRegisterId,
        selectedRegObj,
        cashierName,
        actorUsername: p.posStaffUsername,
        actorDisplayName: p.posStaffDisplayName,
        shiftPeriod,
        openingCash,
        cupsOpeningCount,
        packagingOpeningCounts,
        credentials,
      });
      if (offRes.ok) {
        p.setOfflineQueueCount(countAllOfflineQueues());
        p.showToast('تم فتح الوردية بنجاح', 'محفوظة محلياً وستُرفع تلقائياً فور عودة الإنترنت');
      } else {
        p.showToast('تعذر فتح الوردية', offRes.error);
      }
      return offRes;
    };
    try {
      if (p.isCurrentlyOffline()) return await runOfflineOpen();
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: p.getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'open_shift',
          registerId: p.selectedRegisterId,
          registerName: selectedRegObj?.name,
          cashierName,
          shiftPeriod,
          openingCash,
          cupsOpeningCount,
          packagingOpeningCounts,
          employeeUsername: credentials?.employeeUsername,
          employeePassword: credentials?.employeePassword,
          managerPin: credentials?.managerPin,
          floatDifferenceReason: credentials?.floatDifferenceReason,
          notes: credentials?.notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await p.fetchPosData();
        void p.refreshStore({ force: true });
        broadcastLiveSync('shift');
        p.showToast('تم فتح الوردية الجديدة بنجاح');
        return { ok: true };
      }
      p.showToast('تعذر فتح الوردية', data.error);
      return { ok: false, error: data.error || 'تعذر فتح الوردية' };
    } catch {
      p.onMarkOffline();
      return await runOfflineOpen();
    } finally {
      p.setPosLoading(false);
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
    if (!p.activeShift) return false;
    const targetShift = p.activeShift;
    p.setPosLoading(true);
    const runOfflineClose = () => {
      const closedOffline = executeCloseShiftOffline({
        activeShift: targetShift,
        selectedRegisterId: p.selectedRegisterId,
        actorUsername: p.posStaffUsername,
        actorDisplayName: p.posStaffDisplayName,
        actualClosingCash,
        notes,
        cupsActualRemaining,
        floatCarriedForward,
        packagingActualCounts,
      });
      p.setOfflineQueueCount(countAllOfflineQueues());
      p.onShiftClosedZReport(closedOffline);
      p.showToast(
        'تم تقفيل الوردية وإصدار تقرير الإقفال',
        'يمكنك فتح الوردية التالية فوراً وستتم المزامنة تلقائياً عند عودة الإنترنت'
      );
    };
    try {
      if (p.isCurrentlyOffline()) {
        runOfflineClose();
        return true;
      }
      const pendingCount = countAllOfflineQueues();
      if (pendingCount > 0) {
        const syncRes = await syncPosOfflineQueue(p.posToken, {
          registerId: p.selectedRegisterId,
          shiftId: targetShift.id,
        });
        p.setOfflineQueueCount(syncRes.remainingCount);
        if (!syncRes.success || syncRes.remainingCount > 0) {
          if (syncRes.networkError) {
            p.onMarkOffline();
            runOfflineClose();
            return true;
          }
          p.showToast(
            `يوجد ${syncRes.remainingCount || pendingCount} عمليات أوفلاين لم تتم مزامنتها بعد`,
            syncRes.error || 'يرجى التأكد من المزامنة أولاً قبل تقفيل الوردية'
          );
          return false;
        }
      }
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: p.getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'close_shift',
          registerId: p.selectedRegisterId,
          shiftId: targetShift.id,
          actualClosingCash,
          notes,
          cupsActualRemaining,
          floatCarriedForward,
          packagingActualCounts,
          ...(managerPin ? { managerPin } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await p.fetchPosData();
        void p.refreshStore({ force: true });
        broadcastLiveSync('shift');
        if (typeof window !== 'undefined') {
          const bridge = (window as unknown as { mizanDesktop?: { runBackupNow?: (reason?: string) => Promise<unknown> } }).mizanDesktop;
          void bridge?.runBackupNow?.('shift_close')?.finally(() => {
            window.dispatchEvent(new CustomEvent('hafsa:desktop-backup-updated'));
          });
        }
        p.onShiftClosedZReport(data.closedShift || targetShift);
        p.showToast('تم تقفيل الوردية وتوريد الحصيلة للخزينة وحفظ نسخة احتياطية كاملة');
        return true;
      }
      p.showToast('تعذر تقفيل الوردية', data.error);
      return false;
    } catch {
      p.onMarkOffline();
      runOfflineClose();
      return true;
    } finally {
      p.setPosLoading(false);
    }
  };

  const handleHandoverShift = async (params: {
    actualClosingCash: number;
    floatCarriedForward: number;
    nextShiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل';
    notes?: string;
    managerPin?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!p.activeShift) {
      return await handleOpenNewShift(
        p.posStaffDisplayName || p.posStaffUsername || 'الموظف الحالي',
        params.nextShiftPeriod,
        params.floatCarriedForward
      );
    }
    const targetShift = p.activeShift;
    p.setPosLoading(true);
    const selectedRegObj = p.posRegisters.find((r) => r.id === p.selectedRegisterId);
    const runOfflineHandover = async (): Promise<{ ok: boolean; error?: string }> => {
      const isOtherOwner =
        Boolean(targetShift.cashierId) &&
        Boolean(p.posStaffUsername) &&
        (targetShift.cashierId || '').trim().toLowerCase() !== p.posStaffUsername.trim().toLowerCase();
      if (isOtherOwner && !p.canSeeProfits) {
        const pinCheck = await verifyOfflineManagerPinLocally(
          params.managerPin || '',
          p.offlinePinVerifier
        );
        if (!pinCheck.ok) {
          p.showToast('تعذر اعتماد تسليم الوردية', pinCheck.error);
          return { ok: false, error: pinCheck.error || 'كود المدير السري غير صحيح' };
        }
      }
      const closedOffline = executeCloseShiftOffline({
        activeShift: targetShift,
        selectedRegisterId: p.selectedRegisterId,
        actorUsername: p.posStaffUsername,
        actorDisplayName: p.posStaffDisplayName,
        actualClosingCash: params.actualClosingCash,
        notes: params.notes,
        floatCarriedForward: params.floatCarriedForward,
      });
      const openOffRes = await executeOpenShiftOffline({
        selectedRegisterId: p.selectedRegisterId,
        selectedRegObj,
        cashierName: p.posStaffDisplayName || p.posStaffUsername || 'الموظف الحالي',
        actorUsername: p.posStaffUsername,
        actorDisplayName: p.posStaffDisplayName,
        shiftPeriod: params.nextShiftPeriod,
        openingCash: params.floatCarriedForward,
      });
      if (!openOffRes.ok) {
        return { ok: false, error: openOffRes.error };
      }
      p.setOfflineQueueCount(countAllOfflineQueues());
      p.onShiftClosedZReport(closedOffline);
      p.showToast('تم تقفيل الوردية السابقة واستلام ورديتك الجديدة بنجاح');
      return { ok: true };
    };

    try {
      if (p.isCurrentlyOffline()) return await runOfflineHandover();
      const pendingCount = countAllOfflineQueues();
      if (pendingCount > 0) {
        const syncRes = await syncPosOfflineQueue(p.posToken, {
          registerId: p.selectedRegisterId,
          shiftId: targetShift.id,
        });
        p.setOfflineQueueCount(syncRes.remainingCount);
        if (!syncRes.success || syncRes.remainingCount > 0) {
          if (syncRes.networkError) {
            p.onMarkOffline();
            return await runOfflineHandover();
          }
          const msg = syncRes.error || 'يرجى مزامنة العمليات المعلقة قبل تسليم الوردية';
          p.showToast('تعذر تسليم الوردية', msg);
          return { ok: false, error: msg };
        }
      }
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: p.getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'handover_shift',
          registerId: p.selectedRegisterId,
          registerName: selectedRegObj?.name,
          shiftId: targetShift.id,
          actualClosingCash: params.actualClosingCash,
          floatCarriedForward: params.floatCarriedForward,
          nextOpeningCash: params.floatCarriedForward,
          nextShiftPeriod: params.nextShiftPeriod,
          notes: params.notes,
          ...(params.managerPin ? { managerPin: params.managerPin } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        p.showToast('تعذر تسليم واستلام الوردية', data.error);
        return { ok: false, error: data.error || 'تعذر تسليم واستلام الوردية' };
      }
      await p.fetchPosData();
      void p.refreshStore({ force: true });
      broadcastLiveSync('shift');
      if (typeof window !== 'undefined') {
        const bridge = (window as unknown as { mizanDesktop?: { runBackupNow?: (reason?: string) => Promise<unknown> } }).mizanDesktop;
        void bridge?.runBackupNow?.('shift_close')?.finally(() => {
          window.dispatchEvent(new CustomEvent('hafsa:desktop-backup-updated'));
        });
      }
      if (data.closedShift) p.onShiftClosedZReport(data.closedShift);
      p.showToast('تم تقفيل الوردية السابقة وتوريد الخزينة وحفظ نسخة احتياطية وفتح ورديتك الجديدة');
      return { ok: true };
    } catch {
      p.onMarkOffline();
      return await runOfflineHandover();
    } finally {
      p.setPosLoading(false);
    }
  };

  return {
    handleOpenNewShift,
    handleCloseShift,
    handleHandoverShift,
  };
}
