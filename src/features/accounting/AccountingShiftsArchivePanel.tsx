'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Search } from 'lucide-react';
import type { PosExpense, PosShift, StoreSettings } from '@/types/store';
import PosShiftsArchiveTable from '@/features/pos/shift-drawer/PosShiftsArchiveTable';
import { formatMoneyEgp } from '@/features/pos/shift-drawer/shift-drawer.helpers';
import SupermarketReceiptModal from '@/components/SupermarketReceiptModal';

interface AccountingShiftsArchivePanelProps {
  posShifts: PosShift[];
  posExpenses: PosExpense[];
  settings: StoreSettings;
  currency: string;
  showProfit: boolean;
}

export default function AccountingShiftsArchivePanel({
  posShifts,
  posExpenses,
  settings,
  currency,
  showProfit,
}: AccountingShiftsArchivePanelProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'closed' | 'variance'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedShiftForZReport, setSelectedShiftForZReport] = useState<PosShift | null>(null);

  const stats = useMemo(() => {
    let openCount = 0;
    let closedCount = 0;
    let varianceShiftsCount = 0;
    let netVarianceSum = 0;
    for (const sh of posShifts) {
      if (sh.status === 'open') openCount += 1;
      else {
        closedCount += 1;
        const diff = Number(sh.cashDifference ?? sh.variance ?? 0);
        if (Math.abs(diff) >= 0.01) {
          varianceShiftsCount += 1;
          netVarianceSum += diff;
        }
      }
    }
    return {
      openCount,
      closedCount,
      varianceShiftsCount,
      netVarianceSum: Math.round(netVarianceSum * 100) / 100,
    };
  }, [posShifts]);

  const filteredShifts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posShifts.filter((sh) => {
      if (statusFilter === 'open' && sh.status !== 'open') return false;
      if (statusFilter === 'closed' && sh.status !== 'closed') return false;
      if (statusFilter === 'variance') {
        const diff = Math.abs(Number(sh.cashDifference ?? sh.variance ?? 0));
        if (sh.status !== 'closed' || diff < 0.01) return false;
      }
      if (!q) return true;
      return (
        (sh.shiftNumber || '').toLowerCase().includes(q) ||
        (sh.cashierName || '').toLowerCase().includes(q) ||
        (sh.cashierId || '').toLowerCase().includes(q) ||
        (sh.shiftPeriod || '').toLowerCase().includes(q)
      );
    });
  }, [posShifts, statusFilter, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Audit Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums font-cairo">
        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-xs">
          <span className="text-xs font-bold text-[#6B5B4E] block">إجمالي الورديات المسجلة</span>
          <strong className="text-lg font-black text-[#231710]">{posShifts.length}</strong>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-xs">
          <span className="text-xs font-bold text-[#6B5B4E] block">الورديات المفتوحة حالياً</span>
          <strong className="text-lg font-black text-emerald-700">{stats.openCount}</strong>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-xs">
          <span className="text-xs font-bold text-[#6B5B4E] block">ورديات بها فروق جرد</span>
          <strong className="text-lg font-black text-amber-800">
            {stats.varianceShiftsCount} من {stats.closedCount}
          </strong>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-xs">
          <span className="text-xs font-bold text-[#6B5B4E] block">صافي فروق الجرد التراكمية</span>
          <strong
            className={`text-lg font-black inline-flex items-center gap-1 ${
              Math.abs(stats.netVarianceSum) < 0.01
                ? 'text-emerald-700'
                : stats.netVarianceSum > 0
                  ? 'text-blue-700'
                  : 'text-rose-700'
            }`}
            dir="ltr"
          >
            {Math.abs(stats.netVarianceSum) < 0.01 ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertTriangle className="w-4 h-4" />
            )}
            <span>
              {stats.netVarianceSum > 0
                ? `+${formatMoneyEgp(stats.netVarianceSum)}`
                : formatMoneyEgp(stats.netVarianceSum)}{' '}
              {currency}
            </span>
          </strong>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xs font-cairo">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: `الكل (${posShifts.length})` },
            { id: 'open' as const, label: `المفتوحة (${stats.openCount})` },
            { id: 'closed' as const, label: `المغلقة (${stats.closedCount})` },
            { id: 'variance' as const, label: `فروق الجرد (${stats.varianceShiftsCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer transition border ${
                statusFilter === tab.id
                  ? 'bg-[#0F1E3A] text-white border-[#0F1E3A]'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F3ECE1]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[230px] flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#6B5B4E] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث برقم الوردية أو اسم الموظف..."
            className="w-full min-h-[36px] bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#0F1E3A] rounded-xl pr-8 pl-3 py-1.5 text-xs font-bold text-[#231710] outline-none"
          />
        </div>
      </div>

      <PosShiftsArchiveTable
        posShifts={filteredShifts}
        posExpenses={posExpenses}
        isBlindCloseActive={false}
        onPrintShiftZReport={(shift) => setSelectedShiftForZReport(shift)}
      />

      {selectedShiftForZReport && (
        <SupermarketReceiptModal
          shift={selectedShiftForZReport}
          mode="zreport"
          settings={settings}
          showProfit={showProfit}
          autoPrintOnMount={false}
          onClose={() => setSelectedShiftForZReport(null)}
        />
      )}
    </div>
  );
}
