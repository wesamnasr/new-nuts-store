'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Banknote, Clock, Lock, Unlock } from 'lucide-react';
import type { PosExpense, PosRegisterConfig, PosShift } from '@/types/store';
import PosShiftLiveHeader from '@/features/pos/shift-drawer/PosShiftLiveHeader';
import PosDrawerOpsTab from '@/features/pos/shift-drawer/PosDrawerOpsTab';
import PosCloseShiftWizard from '@/features/pos/shift-drawer/PosCloseShiftWizard';
import PosShiftHandoverPanel from '@/features/pos/shift-drawer/PosShiftHandoverPanel';
import PosOpenShiftPanel from '@/features/pos/shift-drawer/PosOpenShiftPanel';
import PosShiftsArchiveTable from '@/features/pos/shift-drawer/PosShiftsArchiveTable';
import type {
  ShiftPeriodLabel,
  ShiftWorkspaceTab,
} from '@/features/pos/shift-drawer/shift-drawer.helpers';

interface PosShiftSummaryPageProps {
  activeShift: PosShift | null;
  openShifts?: PosShift[];
  posRegisters?: PosRegisterConfig[];
  selectedRegisterId?: string;
  onSelectRegisterId?: (regId: string) => void;
  posShifts: PosShift[];
  posExpenses: PosExpense[];
  canSeeProfits: boolean;
  enableBlindShiftClose?: boolean;
  suggestedOpeningFloat?: number;
  maxCashierExpenseWithoutPin?: number;
  expenseCategories?: Array<{ key: string; label: string }>;
  heldInvoicesCount?: number;
  unsettledRiderOrdersCount?: number;
  unsettledRiderCodAmount?: number;
  initialSubTab?: ShiftWorkspaceTab;
  posLoading: boolean;
  defaultCashierName?: string;
  defaultCashierUsername?: string;
  requireEmployeeCredentials?: boolean;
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
    }
  ) => Promise<void | { ok: boolean; error?: string }>;
  onCloseShift: (
    actualClosingCash: number,
    notes?: string,
    cupsActualRemaining?: number,
    floatCarriedForward?: number,
    packagingActualCounts?: Record<string, number>,
    managerPin?: string
  ) => Promise<boolean | void>;
  onHandoverShift?: (params: {
    actualClosingCash: number;
    floatCarriedForward: number;
    nextShiftPeriod: ShiftPeriodLabel;
    notes?: string;
    managerPin?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onAddExpense: (
    title: string,
    amount: number,
    category: string
  ) => Promise<{ ok: boolean; error?: string } | void>;
  onCashMovement?: (payload: {
    movementType: 'cash_drop' | 'cash_topup';
    amount: number;
    reason: string;
  }) => Promise<void>;
  onPrintShiftZReport: (shift: PosShift) => void;
}

export default function PosShiftSummaryPage({
  activeShift,
  posShifts,
  posExpenses,
  canSeeProfits,
  enableBlindShiftClose = true,
  suggestedOpeningFloat = 0,
  maxCashierExpenseWithoutPin = 100,
  expenseCategories = [],
  heldInvoicesCount = 0,
  unsettledRiderOrdersCount = 0,
  unsettledRiderCodAmount = 0,
  initialSubTab,
  posLoading,
  defaultCashierName,
  defaultCashierUsername,
  onOpenNewShift,
  onCloseShift,
  onHandoverShift,
  onAddExpense,
  onCashMovement,
  onPrintShiftZReport,
}: PosShiftSummaryPageProps) {
  const hasOpenShift = Boolean(activeShift && activeShift.status === 'open');
  const isBlindCloseActive = Boolean(enableBlindShiftClose && !canSeeProfits);
  const lockedCashierName = (defaultCashierName || defaultCashierUsername || 'الموظف الحالي').trim();
  const lockedCashierUsername = (defaultCashierUsername || '').trim();

  const isOtherEmployeeShift = Boolean(
    activeShift &&
      activeShift.status === 'open' &&
      activeShift.cashierId &&
      lockedCashierUsername &&
      activeShift.cashierId.trim().toLowerCase() !== lockedCashierUsername.toLowerCase()
  );

  const [activeTab, setActiveTab] = useState<ShiftWorkspaceTab>(() => {
    if (initialSubTab) return initialSubTab;
    if (!hasOpenShift) return 'open_shift';
    return isOtherEmployeeShift && !canSeeProfits ? 'handover' : 'drawer_ops';
  });

  useEffect(() => {
    if (initialSubTab) {
      setActiveTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (!hasOpenShift) {
      setActiveTab((curr) => (curr === 'history' ? 'history' : 'open_shift'));
    } else if (isOtherEmployeeShift && !canSeeProfits) {
      setActiveTab((curr) => (curr === 'close_shift' || curr === 'history' ? curr : 'handover'));
    } else {
      setActiveTab((curr) => (curr === 'open_shift' ? 'drawer_ops' : curr));
    }
  }, [hasOpenShift, isOtherEmployeeShift, canSeeProfits]);

  return (
    <div className="space-y-4">
      {/* 1. Live Shift Header Strip (Only when a shift is currently open) */}
      {hasOpenShift && activeShift && (
        <PosShiftLiveHeader
          activeShift={activeShift}
          canSeeProfits={canSeeProfits}
          isBlindCloseActive={isBlindCloseActive}
          onPrintShiftZReport={onPrintShiftZReport}
          onJumpToCloseShift={() => setActiveTab('close_shift')}
          onJumpToHandover={onHandoverShift ? () => setActiveTab('handover') : undefined}
        />
      )}

      {/* 2. Context-Aware Task Sub-Navigation Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-1.5 flex flex-wrap items-center gap-1.5 shadow-xs">
        {hasOpenShift ? (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('drawer_ops')}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-cairo font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                activeTab === 'drawer_ops'
                  ? 'bg-[#231710] text-[#FAF6F0]'
                  : 'bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710]'
              }`}
            >
              <Banknote className="w-4 h-4 text-[#D4AF37]" />
              <span>عمليات الدرج والمصروفات</span>
            </button>

            {onHandoverShift && (
              <button
                type="button"
                onClick={() => setActiveTab('handover')}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-cairo font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  activeTab === 'handover'
                    ? 'bg-[#D4AF37] text-[#231710]'
                    : 'bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710]'
                }`}
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>تسليم واستلام وردية جديدة</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('close_shift')}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-cairo font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                activeTab === 'close_shift'
                  ? 'bg-[#B91C1C] text-white'
                  : 'bg-[#FAF6F0] hover:bg-rose-50 text-[#231710]'
              }`}
            >
              <Lock className="w-4 h-4" />
              <span>تقفيل الوردية وتوريد الخزينة</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-cairo font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                activeTab === 'history'
                  ? 'bg-[#231710] text-[#FAF6F0]'
                  : 'bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710]'
              }`}
            >
              <Clock className="w-4 h-4 text-[#D4AF37]" />
              <span>سجل الورديات والتقارير ({posShifts.length})</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('open_shift')}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-cairo font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                activeTab === 'open_shift'
                  ? 'bg-[#231710] text-[#FAF6F0]'
                  : 'bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710]'
              }`}
            >
              <Unlock className="w-4 h-4 text-[#D4AF37]" />
              <span>فتح وردية جديدة</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-cairo font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                activeTab === 'history'
                  ? 'bg-[#231710] text-[#FAF6F0]'
                  : 'bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710]'
              }`}
            >
              <Clock className="w-4 h-4 text-[#D4AF37]" />
              <span>سجل الورديات والمصروفات ({posShifts.length})</span>
            </button>
          </>
        )}
      </div>

      {/* 3. Active Focused Sub-View */}
      {hasOpenShift && activeShift && activeTab === 'drawer_ops' && (
        <PosDrawerOpsTab
          activeShift={activeShift}
          posExpenses={posExpenses}
          canSeeProfits={canSeeProfits}
          maxCashierExpenseWithoutPin={maxCashierExpenseWithoutPin}
          expenseCategories={expenseCategories}
          posLoading={posLoading}
          onAddExpense={onAddExpense}
          onCashMovement={onCashMovement}
        />
      )}

      {hasOpenShift && activeShift && activeTab === 'handover' && onHandoverShift && (
        <PosShiftHandoverPanel
          activeShift={activeShift}
          incomingCashierName={lockedCashierName}
          incomingCashierUsername={lockedCashierUsername}
          canSeeProfits={canSeeProfits}
          isBlindCloseActive={isBlindCloseActive}
          posLoading={posLoading}
          onHandoverShift={onHandoverShift}
          onHandoverSuccess={() => setActiveTab('drawer_ops')}
        />
      )}

      {hasOpenShift && activeShift && activeTab === 'close_shift' && (
        <PosCloseShiftWizard
          activeShift={activeShift}
          canSeeProfits={canSeeProfits}
          isBlindCloseActive={isBlindCloseActive}
          isClosingOtherCashierShift={Boolean(isOtherEmployeeShift && !canSeeProfits)}
          heldInvoicesCount={heldInvoicesCount}
          unsettledRiderOrdersCount={unsettledRiderOrdersCount}
          unsettledRiderCodAmount={unsettledRiderCodAmount}
          posLoading={posLoading}
          onCloseShift={onCloseShift}
          onHandoverShift={onHandoverShift}
          onClosedSuccess={() => setActiveTab('open_shift')}
        />
      )}

      {!hasOpenShift && activeTab === 'open_shift' && (
        <PosOpenShiftPanel
          lockedCashierName={lockedCashierName}
          lockedCashierUsername={lockedCashierUsername}
          canSeeProfits={canSeeProfits}
          suggestedOpeningFloat={suggestedOpeningFloat}
          posLoading={posLoading}
          onOpenNewShift={onOpenNewShift}
          onOpenedSuccess={() => setActiveTab('drawer_ops')}
        />
      )}

      {activeTab === 'history' && (
        <PosShiftsArchiveTable
          posShifts={posShifts}
          posExpenses={posExpenses}
          isBlindCloseActive={isBlindCloseActive}
          onPrintShiftZReport={onPrintShiftZReport}
        />
      )}
    </div>
  );
}
