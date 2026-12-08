'use client';

import React from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import type { AdminRole, Order } from '@/types/store';
import PosOpenShiftPanel from '@/features/pos/shift-drawer/PosOpenShiftPanel';
import type { ShiftPeriodLabel } from '@/features/pos/shift-drawer/shift-drawer.helpers';

export function computeUnsettledRiderStats(orders: Order[]): { count: number; amount: number } {
  const seen = new Set<string>();
  let count = 0;
  let amount = 0;
  for (const ord of orders) {
    if (!ord?.id || seen.has(ord.id)) continue;
    seen.add(ord.id);
    const isDeliveryCodOrder =
      ord.orderSource !== 'pos' ||
      !ord.orderNumber?.startsWith('POS-') ||
      ord.posOrderType === 'phone_delivery';
    const paidElecAtDoor =
      ord.riderPaymentMethod === 'instapay' || ord.riderPaymentMethod === 'vodafone_cash';
    if (
      isDeliveryCodOrder &&
      ord.riderId &&
      !ord.riderCodSettled &&
      !paidElecAtDoor &&
      ord.paymentMethod === 'cod' &&
      (ord.status === 'shipped' || ord.status === 'delivered')
    ) {
      count += 1;
      amount += Number(ord.total) || 0;
    }
  }
  return { count, amount: Math.round(amount * 100) / 100 };
}

interface PosOfflineBannerProps {
  isOnline: boolean;
  offlineQueueCount: number;
  isSyncingOffline: boolean;
  syncProgressText?: string;
  onSyncNow: () => void;
  onDismiss: () => void;
}

export function PosOfflineBanner({
  isOnline,
  offlineQueueCount,
  isSyncingOffline,
  syncProgressText,
  onSyncNow,
  onDismiss,
}: PosOfflineBannerProps) {
  return (
    <div className="bg-amber-50/95 text-amber-950 rounded-xl px-3 py-1.5 border border-amber-200 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span className="font-cairo font-bold text-[11px] sm:text-xs text-amber-950 truncate">
          {!isOnline
            ? `وضع أوفلاين نشط — الورديات والبيع والمصروفات والمرتجعات والطباعة تعمل بالكامل محلياً${
                offlineQueueCount > 0 ? ` (${offlineQueueCount} عملية محفوظة للمزامنة التلقائية)` : ''
              }`
            : `طابور المزامنة السحابية: ${offlineQueueCount} عملية محلية بانتظار الرفع`}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {offlineQueueCount > 0 && (
          <button
            type="button"
            disabled={isSyncingOffline}
            onClick={onSyncNow}
            className="min-h-[28px] bg-[#231710] text-white hover:bg-[#3A271C] font-cairo font-bold text-[11px] px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3 h-3 ${isSyncingOffline ? 'animate-spin' : ''}`} />
            <span>
              {isSyncingOffline
                ? syncProgressText || 'جارٍ المزامنة...'
                : `مزامنة الآن (${offlineQueueCount})`}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          title="إخفاء شريط وضع الأوفلاين لتوسيع مساحة الشاشة"
          className="p-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 cursor-pointer transition"
          aria-label="إغلاق تنبيه الأوفلاين"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

const ROLE_LABELS_AR: Record<string, string> = {
  super_admin: 'مدير عام وأدمن',
  admin: 'مدير عام',
  accountant: 'المحاسب المالي',
  cashier: 'كاشير فقط (نقطة البيع)',
  supplier: 'المشتريات والتوريد',
  delivery_rider: 'مندوب التوصيل',
};

interface PosShiftGateCardProps {
  posStaffDisplayName: string;
  posStaffUsername: string;
  posRole: AdminRole;
  canSeeProfits: boolean;
  suggestedOpeningFloat: number;
  posLoading: boolean;
  onOpenNewShift: (
    cashierName: string,
    shiftPeriod: ShiftPeriodLabel,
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
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function PosShiftGateCard({
  posStaffDisplayName,
  posStaffUsername,
  posRole,
  canSeeProfits,
  suggestedOpeningFloat,
  posLoading,
  onOpenNewShift,
}: PosShiftGateCardProps) {
  const resolvedName = (posStaffDisplayName || posStaffUsername || 'الموظف الحالي').trim();
  const resolvedUsername = (posStaffUsername || '').trim();
  const roleLabel = ROLE_LABELS_AR[posRole] || 'موظف النظام';

  return (
    <div className="py-4 sm:py-8 px-2">
      <PosOpenShiftPanel
        lockedCashierName={resolvedName}
        lockedCashierUsername={resolvedUsername}
        roleLabel={roleLabel}
        canSeeProfits={canSeeProfits}
        suggestedOpeningFloat={suggestedOpeningFloat}
        posLoading={posLoading}
        compact
        onOpenNewShift={onOpenNewShift}
      />
    </div>
  );
}
