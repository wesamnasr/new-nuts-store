'use client';

import React, { useState } from 'react';
import {
  Printer,
  Lock,
  Unlock,
  Banknote,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Monitor,
} from 'lucide-react';
import { PosExpense, PosRegisterConfig, PosShift } from '@/types/store';
import { PACKAGING_CATEGORY_SPECS } from '@/lib/packaging-custody';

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
  posLoading: boolean;
  defaultCashierName?: string;
  defaultCashierUsername?: string;
  requireEmployeeCredentials?: boolean;
  onOpenNewShift: (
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

function defaultShiftPeriodByHour(): 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل' {
  const hour = new Date().getHours();
  return hour >= 15 ? 'الوردية المسائية' : 'الوردية الصباحية';
}

export default function PosShiftSummaryPage({
  activeShift,
  openShifts = [],
  posRegisters = [],
  selectedRegisterId = 'reg-1',
  onSelectRegisterId,
  posShifts,
  posExpenses,
  canSeeProfits,
  enableBlindShiftClose = true,
  suggestedOpeningFloat = 0,
  maxCashierExpenseWithoutPin = 100,
  expenseCategories = [],
  posLoading,
  defaultCashierName,
  defaultCashierUsername,
  requireEmployeeCredentials = true,
  onOpenNewShift,
  onCloseShift,
  onAddExpense,
  onCashMovement,
  onPrintShiftZReport,
}: PosShiftSummaryPageProps) {
  const isBlindCloseActive = Boolean(enableBlindShiftClose && !canSeeProfits);
  const lockedCashierName = (defaultCashierName || defaultCashierUsername || 'الموظف الحالي').trim();
  const lockedCashierUsername = (defaultCashierUsername || '').trim();
  const [newShiftEmpPassword, setNewShiftEmpPassword] = useState<string>('');
  const [openManagerPin, setOpenManagerPin] = useState<string>('');
  const [openFloatDiffReason, setOpenFloatDiffReason] = useState<'returned_to_safe' | 'opening_shortage'>('returned_to_safe');
  const [closeManagerPin, setCloseManagerPin] = useState<string>('');
  const [openShiftError, setOpenShiftError] = useState<string>('');
  const [newShiftPeriod, setNewShiftPeriod] = useState<
    'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل'
  >(defaultShiftPeriodByHour);
  const [newShiftOpeningCash, setNewShiftOpeningCash] = useState<number>(
    suggestedOpeningFloat > 0 ? suggestedOpeningFloat : 1000
  );
  React.useEffect(() => {
    if (suggestedOpeningFloat > 0 && (!activeShift || activeShift.status === 'closed')) {
      setNewShiftOpeningCash(suggestedOpeningFloat);
    }
  }, [suggestedOpeningFloat, activeShift]);
  const [newShiftCupsOpening, setNewShiftCupsOpening] = useState<number>(0);
  const [newShiftPkgOpening, setNewShiftPkgOpening] = useState<Record<string, number>>({
    turkish_cup: 0,
    espresso_cold_cup: 0,
    snacks_cup: 0,
    gift_box: 0,
  });
  const [closingPkgActual, setClosingPkgActual] = useState<Record<string, string>>({
    turkish_cup: '',
    espresso_cold_cup: '',
    snacks_cup: '',
    gift_box: '',
  });

  const [closingActualCashInput, setClosingActualCashInput] = useState<string>(
    isBlindCloseActive ? '' : String(activeShift?.expectedCashInDrawer ?? 1000)
  );
  const closingActualCash =
    closingActualCashInput.trim() === '' ? 0 : Math.max(0, Number(closingActualCashInput) || 0);
  const setClosingActualCash = (val: number) => {
    setClosingActualCashInput(val === 0 && isBlindCloseActive ? '' : String(val));
  };
  const [closingFloatCarryForward, setClosingFloatCarryForward] = useState<number>(0);
  const [movementType, setMovementType] = useState<'cash_drop' | 'cash_topup'>('cash_drop');
  const [movementAmount, setMovementAmount] = useState<number>(500);
  const [movementReason, setMovementReason] = useState<string>('');
  const [closingActualCups, setClosingActualCups] = useState<number | ''>(() =>
    !isBlindCloseActive && activeShift && ((activeShift.cupsOpeningCount || 0) > 0 || (activeShift.cupsSoldCount || 0) > 0)
      ? Math.max(0, (activeShift.cupsOpeningCount || 0) - (activeShift.cupsSoldCount || 0))
      : ''
  );
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [showDenomHelper, setShowDenomHelper] = useState<boolean>(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({
    200: 0,
    100: 0,
    50: 0,
    20: 0,
    10: 0,
    5: 0,
    1: 0,
  });

  const updateDenomCount = (bill: number, nextCount: number) => {
    const safeCount = Math.max(0, Math.round(nextCount) || 0);
    setDenomCounts((prev) => {
      const updated = { ...prev, [bill]: safeCount };
      const sum = Object.entries(updated).reduce(
        (acc, [k, v]) => acc + Number(k) * Number(v || 0),
        0
      );
      setClosingActualCash(sum);
      return updated;
    });
  };

  const [expenseTitle, setExpenseTitle] = useState<string>('');
  const [expenseAmount, setExpenseAmount] = useState<number>(50);
  const [expenseCategory, setExpenseCategory] = useState<string>('packaging');
  const prevExpensesCountRef = React.useRef<number>(posExpenses.length);
  React.useEffect(() => {
    if (posExpenses.length > prevExpensesCountRef.current) {
      setExpenseTitle('');
      setExpenseAmount(50);
    }
    prevExpensesCountRef.current = posExpenses.length;
  }, [posExpenses.length]);

  React.useEffect(() => {
    if (activeShift) {
      setClosingActualCash(isBlindCloseActive ? 0 : activeShift.expectedCashInDrawer);
      if (!isBlindCloseActive && ((activeShift.cupsOpeningCount || 0) > 0 || (activeShift.cupsSoldCount || 0) > 0)) {
        setClosingActualCups(
          Math.max(0, (activeShift.cupsOpeningCount || 0) - (activeShift.cupsSoldCount || 0))
        );
      } else {
        setClosingActualCups('');
      }
    } else {
      setClosingActualCups('');
    }
  }, [activeShift, isBlindCloseActive]);

  const isCupsTracked = Boolean(
    activeShift && ((activeShift.cupsOpeningCount || 0) > 0 || (activeShift.cupsSoldCount || 0) > 0)
  );
  const expectedClosingCups = activeShift
    ? Math.max(0, (activeShift.cupsOpeningCount || 0) - (activeShift.cupsSoldCount || 0))
    : 0;

  const categoryLabelMap: Record<PosExpense['category'], string> = {
    packaging: 'أكياس وتغليف واستيكرات',
    raw_materials: 'خامات ومستلزمات بار القهوة',
    delivery_rider: 'حساب طيار دليفري',
    utilities: 'كهرباء / مياه / نظافة',
    other: 'مصروفات نثرية أخرى',
  };

  const cashDiff = activeShift
    ? Math.round(closingActualCash - activeShift.expectedCashInDrawer)
    : 0;
  const hasOpenFloatShortfall =
    suggestedOpeningFloat > 0 &&
    Number.isFinite(newShiftOpeningCash) &&
    newShiftOpeningCash >= 0 &&
    newShiftOpeningCash < suggestedOpeningFloat;
  const openFloatShortfallAmt = hasOpenFloatShortfall
    ? Math.round((suggestedOpeningFloat - newShiftOpeningCash) * 100) / 100
    : 0;
  const isClosingOtherCashierShift = Boolean(
    activeShift &&
      activeShift.status === 'open' &&
      !canSeeProfits &&
      activeShift.cashierId &&
      lockedCashierUsername &&
      activeShift.cashierId.trim().toLowerCase() !== lockedCashierUsername.trim().toLowerCase()
  );

  const selectedRegObj = posRegisters.find((r) => r.id === selectedRegisterId);
  void selectedRegObj;
  void onSelectRegisterId;
  void openShifts;

  return (
    <div className="space-y-5">
      {/* Single-Register System: Multi-register switcher intentionally hidden */}

      {/* 1. Active Shift Live Summary Card & Cash Drawer Equation */}
      {activeShift ? (
        <div className="bg-white text-[#231710] rounded-2xl p-6 border border-[#E8E0D5] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                  <span>وردية نشطة الآن</span>
                </span>
                {activeShift.registerName && (
                  <span className="inline-flex items-center gap-1 bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                    <Monitor className="w-3 h-3 text-[#9A6836]" />
                    <span>{activeShift.registerName}</span>
                  </span>
                )}
                <span className="text-xs font-medium text-[#6B5B4E]">
                  {canSeeProfits
                    ? 'تقرير درج الكاشير الحي وصافي الربح الفعلي (Z-Report Live)'
                    : 'تقرير درج الكاشير الحي وجرد النقدية الفعلي (Z-Report Live)'}
                </span>
              </div>
              <h2 className="font-cairo font-bold text-xl text-[#231710] mt-1">
                {activeShift.shiftNumber} — {activeShift.shiftPeriod} ({activeShift.cashierName})
              </h2>
            </div>

            {!(isBlindCloseActive && activeShift.status === 'open') && (
              <button
                type="button"
                onClick={() => onPrintShiftZReport(activeShift)}
                className="min-h-[42px] bg-[#231710] hover:bg-[#3A271C] text-white font-cairo font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 cursor-pointer transition"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة تقرير الـ Z-Report الحراري (80mm)</span>
              </button>
            )}
          </div>

          {isBlindCloseActive && activeShift.status === 'open' ? (
            <div className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-[#9A6836]" />
                  <span>وضع الجرد الأعمى مفعّل لحماية عهدة الدرج</span>
                </p>
                <p className="text-xs text-[#6B5B4E]">
                  إجمالي المبيعات والرصيد المتوقع بالدرج مخفيان أثناء الوردية المفتوحة — عدّ النقدية الفعلية وأدخلها بالأسفل عند التقفيل لإصدار تقرير المطابقة.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                <div className="bg-white rounded-xl px-3 py-2 border border-[#E8E0D5]">
                  <span className="text-[11px] text-[#6B5B4E] block">عهدة بداية الدرج</span>
                  <strong className="font-cairo font-bold text-sm text-[#231710]">
                    {activeShift.openingCash} ج.م
                  </strong>
                </div>
                <div className="bg-white rounded-xl px-3 py-2 border border-[#E8E0D5]">
                  <span className="text-[11px] text-[#6B5B4E] block">عدد الفواتير</span>
                  <strong className="font-cairo font-bold text-sm text-[#231710]">
                    {activeShift.ordersCount} فاتورة
                  </strong>
                </div>
                <div className="bg-white rounded-xl px-3 py-2 border border-[#E8E0D5]">
                  <span className="text-[11px] text-[#6B5B4E] block">وقت الفتح</span>
                  <strong className="font-cairo font-bold text-xs text-[#231710]">
                    {new Date(activeShift.openedAt).toLocaleTimeString('ar-EG', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </strong>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* 6 KPI Cards for Cash Drawer Equation */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
                <div className="bg-[#FAF6F0] rounded-2xl p-3.5 border border-[#E8E0D5]">
                  <span className="text-[11px] text-[#6B5B4E] block">
                    1. عهدة بداية الدرج
                  </span>
                  <span className="font-cairo font-bold text-lg text-[#231710]">
                    {activeShift.openingCash} ج.م
                  </span>
                </div>

                <div className="bg-[#FAF6F0] rounded-2xl p-3.5 border border-[#E8E0D5]">
                  <span className="text-[11px] text-[#6B5B4E] block">
                    2. مبيعات الكاش النقدية
                  </span>
                  <span className="font-cairo font-bold text-lg text-[#9A6836]">
                    +{activeShift.cashSalesTotal} ج.م
                  </span>
                </div>

                <div className="bg-[#FAF6F0] rounded-2xl p-3.5 border border-[#E8E0D5]">
                  <span className="text-[11px] text-[#6B5B4E] block">
                    3. فيزا الفرع + محافظ إلكترونية
                  </span>
                  <span className="font-cairo font-bold text-lg text-[#231710]">
                    {(activeShift.cardSales || activeShift.cardSalesTotal || 0) + activeShift.vodafoneCashTotal + activeShift.instapayTotal} ج.م
                  </span>
                  <span className="text-[11px] text-[#6B5B4E] block">
                    فيزا: {activeShift.cardSales || activeShift.cardSalesTotal || 0}ج • فودافون: {activeShift.vodafoneCashTotal}ج • إنستا: {activeShift.instapayTotal}ج
                  </span>
                </div>

                <div className="bg-[#FAF6F0] rounded-2xl p-3.5 border border-[#E8E0D5]">
                  <span className="text-[11px] text-[#6B5B4E] block">
                    4. مصروفات ومرتجعات الدرج
                  </span>
                  <span className="font-cairo font-bold text-lg text-[#B83B2B]">
                    -{activeShift.expensesTotal + (activeShift.cashReturnsTotal || 0)} ج.م
                  </span>
                  <span className="text-[11px] text-[#6B5B4E] block">
                    مصروفات: {activeShift.expensesTotal}ج • مرتجعات نقدية: {activeShift.cashReturnsTotal || 0}ج
                  </span>
                </div>

                <div className="bg-[#FAF6F0] rounded-2xl p-3.5 border border-[#C5B8A8]">
                  <span className="text-[11px] text-[#231710] font-bold block">
                    5. النقدية المتوقعة بالدرج
                  </span>
                  <span className="font-cairo font-bold text-xl text-[#231710]">
                    {activeShift.expectedCashInDrawer} ج.م
                  </span>
                  <span className="text-[11px] text-[#6B5B4E] block">
                    {(activeShift.riderCodSettledTotal || 0) > 0
                      ? `(العهدة + الكاش + توريد المناديب ${activeShift.riderCodSettledTotal}ج - المصروفات والمرتجعات)`
                      : '(العهدة + الكاش + تحصيل الآجل - المصروفات والمرتجعات)'}
                  </span>
                </div>

                {canSeeProfits && typeof activeShift.totalNetProfit === 'number' ? (
                  <div className="bg-emerald-50/70 rounded-2xl p-3.5 border border-emerald-200">
                    <span className="text-[11px] text-emerald-900 font-bold block">
                      6. صافي الربح الفعلي
                    </span>
                    <span className="font-cairo font-bold text-xl text-[#3B6E4C]">
                      +{activeShift.totalNetProfit} ج.م
                    </span>
                    <span className="text-[11px] text-[#6B5B4E] block">
                      إجمالي المبيعات: {activeShift.totalRevenue} ج
                    </span>
                  </div>
                ) : (
                  <div className="bg-[#FAF6F0] rounded-2xl p-3.5 border border-[#E8E0D5]">
                    <span className="text-[11px] text-[#6B5B4E] block">
                      6. فواتير ومبيعات الوردية
                    </span>
                    <span className="font-cairo font-bold text-xl text-[#231710]">
                      {activeShift.ordersCount} فاتورة
                    </span>
                    <span className="text-[11px] text-[#9A6836] block">
                      إجمالي التحصيل: {activeShift.totalRevenue} ج.م
                    </span>
                  </div>
                )}
              </div>

              {/* Secondary Bar: Rider COD Handover, Credit/Returns, Cash Drops, VIP Wallet Activity & Shift Timestamps */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E8E0D5] text-xs text-[#6B5B4E] tabular-nums">
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    توريدات عهدة المناديب (COD) بالدرج:{' '}
                    <strong className="text-[#231710]">
                      +{activeShift.riderCodSettledTotal || 0} ج.م
                    </strong>
                  </span>
                  {(activeShift.cashDropTotal || 0) > 0 && (
                    <span>
                      سحب فائض للخزينة:{' '}
                      <strong className="text-[#B83B2B]">-{activeShift.cashDropTotal} ج.م</strong>
                    </span>
                  )}
                  {(activeShift.cashTopupTotal || 0) > 0 && (
                    <span>
                      تغذية فكّة للدرج:{' '}
                      <strong className="text-[#3B6E4C]">+{activeShift.cashTopupTotal} ج.م</strong>
                    </span>
                  )}
                  {(activeShift.debtCollectionsCashTotal || 0) > 0 && (
                    <span>
                      تحصيل مديونيات آجلة نقداً:{' '}
                      <strong className="text-[#3B6E4C]">
                        +{activeShift.debtCollectionsCashTotal} ج.م
                      </strong>
                    </span>
                  )}
                  {(activeShift.creditSalesTotal || 0) > 0 && (
                    <span>
                      مبيعات آجلة بالوردية:{' '}
                      <strong className="text-[#9A6836]">
                        {activeShift.creditSalesTotal} ج.م
                      </strong>
                    </span>
                  )}
                  {(activeShift.cashReturnsTotal || 0) > 0 && (
                    <span>
                      مرتجعات نقدية من الدرج:{' '}
                      <strong className="text-[#B83B2B]">
                        -{activeShift.cashReturnsTotal} ج.م
                      </strong>
                    </span>
                  )}
                  <span>
                    رصيد VIP المسترد في الوردية:{' '}
                    <strong className="text-[#231710]">
                      {activeShift.vipRedeemedTotal || 0} ج.م
                    </strong>
                  </span>
                  <span>
                    كاش باك VIP الصادر للعملاء (5%):{' '}
                    <strong className="text-[#3B6E4C]">
                      +{activeShift.vipCashbackIssuedTotal || 0} ج.م
                    </strong>
                  </span>
                  {isCupsTracked && (
                    <span>
                      عدّاد الأكواب:{' '}
                      <strong className="text-[#231710]">
                        بداية {activeShift.cupsOpeningCount || 0} • مباع {activeShift.cupsSoldCount || 0} • متبقي متوقع {expectedClosingCups}
                      </strong>
                    </span>
                  )}
                </div>
                <span className="text-[#6B5B4E]">
                  وقت فتح الوردية: {new Date(activeShift.openedAt).toLocaleString('ar-EG')}
                </span>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="bg-amber-50 rounded-2xl p-5 border border-amber-200 text-center space-y-2">
          <p className="font-cairo font-bold text-sm text-amber-900 flex items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              لا توجد وردية مفتوحة حالياً على «{selectedRegObj?.name || 'الماكينة المختارة'}» — يرجى فتح وردية جديدة بالأسفل لاستلام الدرج
            </span>
          </p>
        </div>
      )}

      {/* 2. Three Action Cards: Reconcile/Close Shift, Open New Shift, Petty Cash Expense */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card A: Close Current Shift & Reconcile Cash Drawer */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const parsedPkgActual: Record<string, number> = {};
            let hasAnyPkgActual = false;
            for (const spec of PACKAGING_CATEGORY_SPECS) {
              const rawVal = closingPkgActual[spec.key];
              if (rawVal !== undefined && rawVal !== '') {
                parsedPkgActual[spec.key] = Math.max(0, Math.round(Number(rawVal) || 0));
                hasAnyPkgActual = true;
              }
            }
            const derivedActualCups =
              closingActualCups !== ''
                ? Number(closingActualCups)
                : hasAnyPkgActual
                  ? (parsedPkgActual.turkish_cup || 0) +
                    (parsedPkgActual.espresso_cold_cup || 0) +
                    (parsedPkgActual.snacks_cup || 0)
                  : undefined;

            const closedOk = await onCloseShift(
              closingActualCash,
              closingNotes,
              derivedActualCups,
              Math.max(0, Math.min(closingActualCash, closingFloatCarryForward)),
              hasAnyPkgActual ? parsedPkgActual : undefined,
              isClosingOtherCashierShift ? closeManagerPin.trim() || undefined : undefined
            );
            if (closedOk !== false) {
              setClosingNotes('');
              setClosingActualCashInput('');
              setClosingActualCups('');
              setClosingFloatCarryForward(0);
              setCloseManagerPin('');
              setDenomCounts({ 200: 0, 100: 0, 50: 0, 20: 0, 10: 0, 5: 0, 1: 0 });
              setClosingPkgActual({
                turkish_cup: '',
                espresso_cold_cup: '',
                snacks_cup: '',
                gift_box: '',
              });
            }
          }}
          className="bg-white rounded-2xl p-5 border border-[#E8E0D5] flex flex-col justify-between space-y-3"
        >
          <div className="space-y-2.5">
            <h3 className="font-cairo font-bold text-sm sm:text-base text-[#231710] flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-[#B83B2B]" />
              <span>تقفيل الوردية الحالية وجرد النقدية بالدرج</span>
            </h3>
            <p className="text-xs text-[#6B5B4E]">
              {isBlindCloseActive ? (
                'وضع التقفيل الأعمى مفعّل: عدّ النقدية الفعلية في الدرج وأدخلها أولاً ثم اضغط تقفيل الوردية لإصدار تقرير المطابقة.'
              ) : (
                <>
                  عدّ النقدية الفعلية الموجودة في درج الكاشير الآن لمطابقتها مع الرصيد المتوقع وتوريد الحصيلة للخزينة (
                  <strong className="text-[#231710] tabular-nums">
                    {activeShift?.expectedCashInDrawer || 0} ج.م
                  </strong>
                  )
                </>
              )}
            </p>

            {/* Step 1: Empty Cups & Containers Count (Bar Audit) */}
            <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#E8E0D5] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-cairo font-bold text-[#231710]">
                  1. جرد الأكواب والعلب الفارغة المتبقية على البار:
                </span>
                {!isBlindCloseActive && isCupsTracked && (
                  <span className="text-[11px] font-bold text-[#6B5B4E] tabular-nums">
                    متوقع: {expectedClosingCups}
                  </span>
                )}
              </div>
              {!isBlindCloseActive && isCupsTracked && (
                <div className="flex items-center justify-between text-[11px] text-[#6B5B4E] tabular-nums">
                  <span>بداية: {activeShift?.cupsOpeningCount || 0}</span>
                  <span>مباع: {activeShift?.cupsSoldCount || 0}</span>
                  <span className="font-bold text-[#231710]">المتوقع: {expectedClosingCups}</span>
                </div>
              )}
              <input
                type="number"
                min={0}
                value={closingActualCups}
                onChange={(e) =>
                  setClosingActualCups(
                    e.target.value === ''
                      ? ''
                      : Math.max(0, Math.round(Number(e.target.value) || 0))
                  )
                }
                placeholder="إجمالي الأكواب الفارغة (أو أدخل كل نوع بالأسفل)"
                className="w-full min-h-[40px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-xs font-bold tabular-nums outline-none"
              />
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {PACKAGING_CATEGORY_SPECS.map((spec) => {
                  const pkgState = activeShift?.packagingCounts?.[spec.key];
                  return (
                    <div
                      key={spec.key}
                      className="bg-white border border-[#E8E0D5] rounded-xl p-2 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold text-[#6B5B4E]">
                        <span>{spec.shortLabel}</span>
                        {!isBlindCloseActive && pkgState && (pkgState.opening > 0 || pkgState.sold > 0) && (
                          <span className="text-[#231710] tabular-nums">متوقع: {pkgState.expected}</span>
                        )}
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={closingPkgActual[spec.key] ?? ''}
                        onChange={(e) =>
                          setClosingPkgActual((prev) => ({
                            ...prev,
                            [spec.key]: e.target.value,
                          }))
                        }
                        placeholder="الفعلي المتبقي"
                        className="w-full min-h-[34px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2 py-1 text-xs font-bold tabular-nums outline-none"
                      />
                    </div>
                  );
                })}
              </div>
              {!isBlindCloseActive && isCupsTracked && closingActualCups !== '' && (
                <div
                  className={`p-2 rounded-lg text-[11px] font-bold flex items-center justify-between tabular-nums border ${
                    Number(closingActualCups) - expectedClosingCups === 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : Number(closingActualCups) - expectedClosingCups > 0
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-red-50 border-red-200 text-[#B83B2B]'
                  }`}
                >
                  <span>
                    {Number(closingActualCups) - expectedClosingCups === 0
                      ? 'عدّاد الأكواب مطابق 100%'
                      : Number(closingActualCups) - expectedClosingCups > 0
                        ? 'زيادة في عدّاد الأكواب:'
                        : 'عجز أكواب فارغة:'}
                  </span>
                  <span className="font-cairo font-bold">
                    {Number(closingActualCups) - expectedClosingCups > 0
                      ? `+${Number(closingActualCups) - expectedClosingCups}`
                      : Number(closingActualCups) - expectedClosingCups}{' '}
                    كوب
                  </span>
                </div>
              )}
            </div>

            {/* Step 2: Actual Cash Count + Egyptian Banknote Denomination Counter */}
            <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#E8E0D5] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-cairo font-bold text-[#231710]">
                  2. النقدية الفعلية المعدودة في الدرج (ج.م):
                </label>
                <button
                  type="button"
                  onClick={() => setShowDenomHelper((v) => !v)}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white hover:bg-[#231710] hover:text-white text-[#231710] border border-[#E8E0D5] cursor-pointer transition"
                >
                  {showDenomHelper ? 'إخفاء آلة الفئات' : 'آلة عدّ الفئات الورقية'}
                </button>
              </div>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={closingActualCashInput}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                  setClosingActualCashInput(cleaned);
                }}
                placeholder={isBlindCloseActive ? 'عدّ الدرج وأدخل المبلغ الفعلي...' : '0'}
                className="w-full min-h-[44px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-base font-black tabular-nums text-right outline-none"
              />

              {showDenomHelper && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 tabular-nums">
                  {[200, 100, 50, 20, 10, 5, 1].map((bill) => (
                    <div
                      key={bill}
                      className="bg-white border border-[#E8E0D5] rounded-xl p-1.5 flex items-center justify-between gap-1"
                    >
                      <span className="text-[11px] font-extrabold text-[#9A6836]">{bill}ج</span>
                      <input
                        type="number"
                        min={0}
                        value={denomCounts[bill] || ''}
                        placeholder="0"
                        onChange={(e) => updateDenomCount(bill, Number(e.target.value))}
                        className="w-12 bg-[#FAF6F0] border border-[#E8E0D5] rounded-md px-1 py-0.5 text-center text-xs font-bold outline-none"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setDenomCounts({ 200: 0, 100: 0, 50: 0, 20: 0, 10: 0, 5: 0, 1: 0 });
                      setClosingActualCash(0);
                    }}
                    className="bg-red-50 hover:bg-red-100 text-[#B91C1C] border border-red-200 rounded-xl text-[11px] font-bold cursor-pointer"
                  >
                    تصفير العدّ
                  </button>
                </div>
              )}
            </div>

            {activeShift && !isBlindCloseActive && (
              <div
                className={`p-2.5 rounded-xl text-xs font-bold flex items-center justify-between tabular-nums border ${
                  cashDiff === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : cashDiff > 0
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-red-50 border-red-200 text-[#B83B2B]'
                }`}
              >
                <span className="flex items-center gap-1">
                  {cashDiff === 0 ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                  <span>
                    {cashDiff === 0
                      ? 'الدرج مطابق تماماً 100%'
                      : cashDiff > 0
                        ? 'فائض / زيادة في الدرج:'
                        : 'عجز في الدرج:'}
                  </span>
                </span>
                <span className="font-cairo font-bold text-sm">
                  {cashDiff > 0 ? `+${cashDiff}` : cashDiff} ج.م
                </span>
              </div>
            )}

            <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#E8E0D5] space-y-1.5">
              <label className="text-xs font-cairo font-bold text-[#231710] block">
                3. الفكّة المرحّلة بالدرج للوردية القادمة (ج.م):
              </label>
              <input
                type="number"
                min={0}
                max={Math.max(0, closingActualCash)}
                value={closingFloatCarryForward || ''}
                onChange={(e) =>
                  setClosingFloatCarryForward(Math.max(0, Number(e.target.value) || 0))
                }
                placeholder="مثال: 1000 ج.م (تُترك في الدرج ولا تُورّد للخزينة)"
                className="w-full min-h-[40px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-xs font-bold tabular-nums outline-none"
              />
              {closingActualCash > 0 && (
                <p className="text-[11px] text-[#6B5B4E] tabular-nums">
                  الصافي المورّد للخزينة الرئيسية:{' '}
                  <strong className="text-[#231710]">
                    {Math.max(0, Math.round((closingActualCash - Math.min(closingActualCash, closingFloatCarryForward)) * 100) / 100)} ج.م
                  </strong>
                </p>
              )}
            </div>

            <input
              type="text"
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder="ملاحظات تقفيل الوردية (اختياري)..."
              className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-1.5 text-xs font-medium outline-none"
            />

            {isClosingOtherCashierShift && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold text-amber-900">
                  هذه الوردية مفتوحة باسم «{activeShift?.cashierName || activeShift?.cashierId}» — إقفالها من حسابك يتطلب كود المدير السري:
                </div>
                <input
                  type="password"
                  inputMode="numeric"
                  dir="ltr"
                  required
                  value={closeManagerPin}
                  onChange={(e) => setCloseManagerPin(e.target.value)}
                  placeholder="كود المدير السري للاعتماد..."
                  className="w-full bg-white border border-amber-400 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold outline-none"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={posLoading || !activeShift || activeShift.status === 'closed'}
            className="w-full min-h-[44px] bg-[#B83B2B] hover:bg-[#9e3123] disabled:opacity-40 text-white font-cairo font-bold text-xs py-3 rounded-xl cursor-pointer transition"
          >
            اعتماد تقفيل الوردية وتوريد الخزينة (Z-Report)
          </button>
        </form>

        {/* Card B: Open New Cashier Shift */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setOpenShiftError('');
            const hasPkgOpening = Object.values(newShiftPkgOpening).some((v) => v > 0);
            const sumPkgCups =
              (newShiftPkgOpening.turkish_cup || 0) +
              (newShiftPkgOpening.espresso_cold_cup || 0) +
              (newShiftPkgOpening.snacks_cup || 0);
            const effectiveCups = Math.max(newShiftCupsOpening, sumPkgCups);
            const openRes = await onOpenNewShift(
              lockedCashierName,
              newShiftPeriod,
              newShiftOpeningCash,
              effectiveCups > 0 ? effectiveCups : undefined,
              hasPkgOpening ? newShiftPkgOpening : undefined,
              {
                employeeUsername: lockedCashierUsername || undefined,
                employeePassword: newShiftEmpPassword,
                ...(hasOpenFloatShortfall
                  ? {
                      floatDifferenceReason: openFloatDiffReason,
                      ...(canSeeProfits ? {} : { managerPin: openManagerPin.trim() }),
                    }
                  : {}),
              }
            );
            if (openRes && openRes.ok === false) {
              setOpenShiftError(openRes.error || 'تعذر فتح الوردية — تحقق من كلمة المرور والمبلغ الافتتاحي');
              return;
            }
            setOpenShiftError('');
            setNewShiftEmpPassword('');
            setOpenManagerPin('');
            setOpenFloatDiffReason('returned_to_safe');
            setNewShiftCupsOpening(0);
            setNewShiftPkgOpening({
              turkish_cup: 0,
              espresso_cold_cup: 0,
              snacks_cup: 0,
              gift_box: 0,
            });
          }}
          className="bg-white rounded-2xl p-5 border border-[#E8E0D5] flex flex-col justify-between space-y-3"
        >
          <div className="space-y-2.5">
            <h3 className="font-cairo font-bold text-sm sm:text-base text-[#231710] flex items-center gap-1.5">
              <Unlock className="w-4 h-4 text-[#3B6E4C]" />
              <span>فتح وردية جديدة ({selectedRegObj?.name || 'الماكينة المختارة'})</span>
            </h3>
            <p className="text-xs text-[#6B5B4E]">
              تُفتح الوردية باسم الحساب المسجّل دخوله حالياً فقط بعد إدخال المبلغ الافتتاحي وكلمة السر الخاصة بك
            </p>

            <div className="bg-[#FAF6F0] border border-[#DEC9AF] rounded-xl px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-[#6B5B4E]">الموظف المستلم للوردية (الحساب الحالي):</div>
                <div className="text-xs font-extrabold text-[#231710] truncate">{lockedCashierName}</div>
              </div>
              {lockedCashierUsername && (
                <span dir="ltr" className="text-[10px] font-mono font-bold bg-white border border-[#E8E0D5] text-[#231710] px-2 py-0.5 rounded-lg shrink-0">
                  @{lockedCashierUsername}
                </span>
              )}
            </div>

            {requireEmployeeCredentials && (
              <div>
                <label className="text-xs font-bold block mb-1 text-[#231710]">
                  كلمة سر حسابك لتأكيد فتح الوردية *:
                </label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  autoComplete="current-password"
                  value={newShiftEmpPassword}
                  onChange={(e) => setNewShiftEmpPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور الخاصة بك..."
                  className="w-full bg-[#FAF6F0] focus:bg-white border-2 border-[#9A6836]/50 focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-mono font-bold outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold block mb-1 text-[#231710]">الفترة:</label>
                <select
                  value={newShiftPeriod}
                  onChange={(e) => setNewShiftPeriod(e.target.value as any)}
                  className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs font-bold outline-none"
                >
                  <option value="الوردية الصباحية">الوردية الصباحية</option>
                  <option value="الوردية المسائية">الوردية المسائية</option>
                  <option value="وردية اليوم الكامل">وردية اليوم الكامل</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold block mb-1 text-[#231710]">
                  عهدة الفكة بالدرج (ج.م):
                </label>
                <input
                  type="number"
                  value={newShiftOpeningCash}
                  onChange={(e) => setNewShiftOpeningCash(Number(e.target.value))}
                  className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
                />
              </div>
            </div>

            {hasOpenFloatShortfall && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold text-amber-900">
                  المبلغ الافتتاحي أقل من الفكة المرحّلة بمقدار{' '}
                  <span className="tabular-nums">{openFloatShortfallAmt} ج.م</span> (المرحّل: {suggestedOpeningFloat} ج.م)
                </div>
                <select
                  value={openFloatDiffReason}
                  onChange={(e) => setOpenFloatDiffReason(e.target.value as 'returned_to_safe' | 'opening_shortage')}
                  className="w-full bg-white border border-amber-300 rounded-lg px-2 py-1.5 text-xs font-bold text-[#231710] outline-none"
                >
                  <option value="returned_to_safe">رد الفرق للخزينة الرئيسية (1120)</option>
                  <option value="opening_shortage">عجز تسليم بين الورديتين (5230)</option>
                </select>
                {!canSeeProfits && (
                  <input
                    type="password"
                    inputMode="numeric"
                    dir="ltr"
                    required
                    value={openManagerPin}
                    onChange={(e) => setOpenManagerPin(e.target.value)}
                    placeholder="كود المدير السري لفتح الوردية بأقل من المرحّل..."
                    className="w-full bg-white border border-amber-400 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold outline-none"
                  />
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold block text-[#231710]">
                عهدة الأكواب والعلب الفارغة أول الوردية حسب النوع (اختياري):
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {PACKAGING_CATEGORY_SPECS.map((spec) => (
                  <div
                    key={spec.key}
                    className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-2 space-y-1"
                  >
                    <span className="text-[10px] font-bold text-[#6B5B4E] block">
                      {spec.shortLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={newShiftPkgOpening[spec.key] || ''}
                      onChange={(e) =>
                        setNewShiftPkgOpening((prev) => ({
                          ...prev,
                          [spec.key]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                        }))
                      }
                      placeholder="0"
                      className="w-full min-h-[34px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2 py-1 text-xs font-bold tabular-nums outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {openShiftError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 text-[11px] font-bold">
              {openShiftError}
            </div>
          )}

          {activeShift?.status === 'open' && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 text-[11px] font-bold">
              الوردية {activeShift.shiftNumber} مفتوحة حالياً — يجب تقفيلها وجرد الدرج أولاً قبل فتح وردية جديدة.
            </div>
          )}

          <button
            type="submit"
            disabled={posLoading || activeShift?.status === 'open'}
            className="w-full min-h-[44px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-40 disabled:cursor-not-allowed text-white font-cairo font-bold text-xs py-3 rounded-xl cursor-pointer transition"
          >
            فتح وردية جديدة الآن
          </button>
        </form>

        {/* Card C: Petty Cash Drawer Expense Form */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!expenseTitle.trim()) return;
            const expRes = await onAddExpense(expenseTitle, expenseAmount, expenseCategory);
            if (!expRes || expRes.ok) {
              setExpenseTitle('');
              setExpenseAmount(50);
            }
          }}
          className="bg-white rounded-2xl p-5 border border-[#E8E0D5] flex flex-col justify-between space-y-3"
        >
          <div className="space-y-2.5">
            <h3 className="font-cairo font-bold text-sm sm:text-base text-[#231710] flex items-center gap-1.5">
              <Banknote className="w-4 h-4 text-[#9A6836]" />
              <span>تسجيل مصروف نثري من درج الكاشير</span>
            </h3>
            <p className="text-xs text-[#6B5B4E]">
              يُخصم المصروف فوراً من عهدة الدرج ويُسجل في جدول المصروفات بالأسفل
              {!canSeeProfits && (
                <span className="block text-[11px] text-[#9A6836] font-bold mt-0.5">
                  المصروفات فوق {maxCashierExpenseWithoutPin} ج.م تتطلب اعتماد كود المدير السري
                </span>
              )}
            </p>

            <div>
              <label className="text-xs font-bold block mb-1 text-[#231710]">بيان المصروف:</label>
              <input
                type="text"
                value={expenseTitle}
                onChange={(e) => setExpenseTitle(e.target.value)}
                placeholder="مثلاً: ثلج وحليب لبار الإسبريسو / أكياس..."
                className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-medium outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold block mb-1 text-[#231710]">المبلغ (ج.م):</label>
                <input
                  type="number"
                  min={1}
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(Number(e.target.value))}
                  className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1 text-[#231710]">التصنيف:</label>
                <select
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value)}
                  className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs font-bold outline-none"
                >
                  {expenseCategories.length > 0 ? (
                    expenseCategories.map((ec) => (
                      <option key={ec.key} value={ec.key}>
                        {ec.label}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="packaging">أكياس وتغليف واستيكرات</option>
                      <option value="raw_materials">خامات ومستلزمات بار القهوة</option>
                      <option value="delivery_rider">حساب طيار دليفري</option>
                      <option value="utilities">كهرباء / مياه / نظافة</option>
                      <option value="other">مصروفات أخرى</option>
                    </>
                  )}
                </select>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={posLoading || !expenseTitle.trim()}
            className="w-full min-h-[44px] bg-[#FAF6F0] hover:bg-[#231710] text-[#231710] hover:text-white border border-[#E8E0D5] hover:border-[#231710] disabled:opacity-40 font-cairo font-bold text-xs py-3 rounded-xl cursor-pointer transition"
          >
            خصم المصروف من الدرج
          </button>
        </form>
      </div>

      {/* 2.5 Mid-Shift Cash Movement (Cash Drop / Cash Top-up) */}
      {activeShift?.status === 'open' && onCashMovement && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!movementReason.trim() || movementAmount <= 0) return;
            await onCashMovement({
              movementType,
              amount: movementAmount,
              reason: movementReason.trim(),
            });
            setMovementReason('');
            setMovementAmount(500);
          }}
          className="bg-white rounded-2xl p-4 border border-[#E8E0D5] flex flex-wrap items-end gap-3"
        >
          <div className="space-y-1">
            <span className="text-xs font-cairo font-bold text-[#231710] block">
              حركة نقدية منتصف الوردية (سحب فائض / تغذية فكّة)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMovementType('cash_drop')}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
                  movementType === 'cash_drop'
                    ? 'bg-[#231710] text-white border-[#231710]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                }`}
              >
                سحب فائض للخزينة
              </button>
              <button
                type="button"
                onClick={() => setMovementType('cash_topup')}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
                  movementType === 'cash_topup'
                    ? 'bg-[#3B6E4C] text-white border-[#3B6E4C]'
                    : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                }`}
              >
                تغذية فكّة للدرج
              </button>
            </div>
          </div>

          <div className="w-32">
            <label className="text-[11px] font-bold block mb-1 text-[#231710]">المبلغ (ج.م)</label>
            <input
              type="number"
              min={1}
              value={movementAmount || ''}
              onChange={(e) => setMovementAmount(Math.max(0, Number(e.target.value) || 0))}
              className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold tabular-nums outline-none"
            />
          </div>

          <div className="flex-1 min-w-[200px]">
            <label className="text-[11px] font-bold block mb-1 text-[#231710]">
              البيان / السبب {!canSeeProfits && '(يتطلب كود المدير)'}
            </label>
            <input
              type="text"
              value={movementReason}
              onChange={(e) => setMovementReason(e.target.value)}
              placeholder={
                movementType === 'cash_drop'
                  ? 'مثال: توريد فائض الدرج للخزينة الرئيسية'
                  : 'مثال: تغذية فكّة فئة 10 و20 جنيه للدرج'
              }
              className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={posLoading || !movementReason.trim() || movementAmount <= 0}
            className="min-h-[38px] bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white font-cairo font-bold text-xs px-4 py-2 rounded-lg cursor-pointer transition"
          >
            تنفيذ وتوثيق الحركة
          </button>
        </form>
      )}

      {/* 3. Two Audit Tables Side-by-Side: Expenses Log Table & Shifts History Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Table A: Petty Cash Expenses Log (5 cols) */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
          <div className="p-4 border-b border-[#E8E0D5] flex items-center justify-between">
            <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
              <Banknote className="w-4 h-4 text-[#9A6836]" />
              <span>سجل المصروفات النثرية المسحوبة من الدرج ({posExpenses.length})</span>
            </h3>
          </div>
          {posExpenses.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B5B4E]">
              لا توجد مصروفات نثرية مسجلة حتى الآن
            </div>
          ) : (
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF6F0] text-[#231710] font-cairo font-bold border-b border-[#E8E0D5]">
                    <th className="py-2.5 px-3">البيان</th>
                    <th className="py-2.5 px-3">التصنيف</th>
                    <th className="py-2.5 px-3">الوقت</th>
                    <th className="py-2.5 px-3 text-left">المبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E0D5] tabular-nums">
                  {posExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[#FAF6F0]">
                      <td className="py-2.5 px-3 font-bold text-[#231710]">
                        {exp.title}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-[#6B5B4E]">
                        {categoryLabelMap[exp.category] || exp.category}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-[#6B5B4E]">
                        {new Date(exp.createdAt).toLocaleTimeString('ar-EG', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-left font-cairo font-bold text-[#B83B2B]">
                        -{exp.amount} ج.م
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Table B: Shifts History & Z-Report Archive (7 cols) */}
        <div className="xl:col-span-7 bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
          <div className="p-4 border-b border-[#E8E0D5] flex items-center justify-between">
            <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#9A6836]" />
              <span>سجل الورديات وتقارير الـ Z-Report ({posShifts.length})</span>
            </h3>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF6F0] text-[#231710] font-cairo font-bold border-b border-[#E8E0D5]">
                  <th className="py-3 px-3">الوردية</th>
                  <th className="py-3 px-3">الكاشير / الفترة</th>
                  <th className="py-3 px-3">الفواتير</th>
                  <th className="py-3 px-3">إجمالي المبيعات</th>
                  <th className="py-3 px-3">المتوقع بالدرج</th>
                  <th className="py-3 px-3">الفعلي / الفرق</th>
                  <th className="py-3 px-3 text-center">التقرير</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D5] tabular-nums">
                {posShifts.map((sh) => (
                  <tr key={sh.id} className="hover:bg-[#FAF6F0]">
                    <td className="py-2.5 px-3 font-cairo font-bold">
                      <span className="block text-[#231710]">{sh.shiftNumber}</span>
                      <span
                        className={`inline-block text-[11px] px-2 py-0.5 rounded-full font-bold ${
                          sh.status === 'open'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-[#FAF6F0] text-[#6B5B4E] border border-[#E8E0D5]'
                        }`}
                      >
                        {sh.status === 'open' ? 'مفتوحة الآن' : 'مغلقة'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#231710]">{sh.cashierName}</div>
                      <div className="text-[11px] text-[#6B5B4E]">{sh.shiftPeriod}</div>
                    </td>
                    <td className="py-2.5 px-3 font-bold">{sh.ordersCount}</td>
                    <td className="py-2.5 px-3 font-cairo font-bold text-[#231710]">
                      {isBlindCloseActive && sh.status === 'open' ? 'مخفي (جرد أعمى)' : `${sh.totalRevenue} ج.م`}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#231710]">
                      {isBlindCloseActive && sh.status === 'open' ? 'مخفي' : `${sh.expectedCashInDrawer} ج.م`}
                    </td>
                    <td className="py-2.5 px-3">
                      {sh.status === 'closed' && sh.actualClosingCash !== undefined ? (
                        <div>
                          <span className="font-bold block">
                            {sh.actualClosingCash} ج.م
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              (sh.cashDifference || 0) === 0
                                ? 'text-[#3B6E4C]'
                                : 'text-[#B83B2B]'
                            }`}
                          >
                            الفرق: {sh.cashDifference || 0} ج
                          </span>
                          {sh.cupsActualRemaining !== undefined && (
                            <span className="block text-[11px] text-[#6B5B4E]">
                              أكواب: {sh.cupsActualRemaining} (فرق {sh.cupsDifference || 0})
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#6B5B4E]">قيد العمل</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {isBlindCloseActive && sh.status === 'open' ? (
                        <span className="text-[11px] text-[#6B5B4E]">بعد التقفيل</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onPrintShiftZReport(sh)}
                          className="min-h-[36px] bg-[#231710] hover:bg-[#3A271C] text-white px-3 py-1.5 rounded-lg text-[11px] font-cairo font-bold inline-flex items-center gap-1 cursor-pointer transition"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Z-Report</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
