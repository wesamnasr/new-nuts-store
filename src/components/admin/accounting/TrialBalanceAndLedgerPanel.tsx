'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  AlertTriangle,
  X,
} from 'lucide-react';
import type { JournalEntry, Product, StockMovementRecord } from '@/types/store';
import type { FinancialDateRangeFilter } from '@/lib/financials';
import { CHART_OF_ACCOUNTS } from '@/lib/accounting-coa';

interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  accountType: string;
  totalDebit: number;
  totalCredit: number;
  netDebitBalance: number;
  netCreditBalance: number;
}

interface AccountingApiPayload {
  trialBalance: {
    rows: TrialBalanceRow[];
    totalDebit: number;
    totalCredit: number;
    totalClosingDebit: number;
    totalClosingCredit: number;
    isBalanced: boolean;
    entriesCount: number;
  };
  incomeStatement: {
    revenues: number;
    contraRevenues: number;
    netRevenue: number;
    cogs: number;
    grossProfit: number;
    operatingExpenses: number;
    netIncome: number;
  };
  balanceSheet: {
    totalAssets: number;
    totalLiabilities: number;
    totalEquity: number;
    currentPeriodNetIncome: number;
    totalLiabilitiesAndEquity: number;
    isBalanced: boolean;
  };
  entries: JournalEntry[];
}

interface StockCardPayload {
  product: { id: string; name: string; stockKg: number; costPerKg: number; unitLabel: string } | null;
  summary: { movementsCount: number; totalIn: number; totalOut: number; netDelta: number };
  movements: StockMovementRecord[];
  parity: { ok: boolean; checkedProducts: number; mismatches: Array<{ productName: string; diff: number }> };
  movementTypeLabels: Record<string, string>;
}

const fmt = (n: number) =>
  (Number.isFinite(n) ? n : 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function TrialBalanceAndLedgerPanel({
  products,
  dateFilter,
  adminToken,
  currency = 'ج.م',
  canMutate = false,
}: {
  products: Product[];
  dateFilter: FinancialDateRangeFilter;
  adminToken?: string;
  currency?: string;
  canMutate?: boolean;
}) {
  const [subView, setSubView] = useState<'trial_balance' | 'journal' | 'stock_card'>('trial_balance');
  const [loading, setLoading] = useState(false);
  const [accounting, setAccounting] = useState<AccountingApiPayload | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [stockCard, setStockCard] = useState<StockCardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Manual Journal Entry modal state
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualDesc, setManualDesc] = useState('');
  const [manualLines, setManualLines] = useState<
    Array<{ accountCode: string; debit: string; credit: string; memo: string }>
  >([
    { accountCode: '1120', debit: '', credit: '', memo: '' },
    { accountCode: '3100', debit: '', credit: '', memo: '' },
  ]);
  const [submittingManual, setSubmittingManual] = useState(false);
  const [reversingId, setReversingId] = useState<string | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {};
    if (adminToken) {
      h['Authorization'] = `Bearer ${adminToken}`;
      h['x-admin-token'] = adminToken;
    }
    return h;
  }, [adminToken]);

  const loadAccounting = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (dateFilter.preset) qs.set('preset', dateFilter.preset);
      if (dateFilter.startDate) qs.set('startDate', dateFilter.startDate);
      if (dateFilter.endDate) qs.set('endDate', dateFilter.endDate);
      const res = await fetch(`/api/admin/accounting?${qs.toString()}`, {
        headers: authHeaders(),
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'تعذر تحميل ميزان المراجعة');
      } else {
        setAccounting(data);
      }
    } catch {
      setError('خطأ في الاتصال بالخادم أثناء تحميل دفتر اليومية');
    } finally {
      setLoading(false);
    }
  }, [authHeaders, dateFilter.endDate, dateFilter.preset, dateFilter.startDate]);

  const loadStockCard = useCallback(
    async (pid: string) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (pid) qs.set('productId', pid);
        const res = await fetch(`/api/admin/stock-card?${qs.toString()}`, {
          headers: authHeaders(),
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setError(data.error || 'تعذر تحميل كارت الصنف');
        } else {
          setStockCard(data);
        }
      } catch {
        setError('خطأ في الاتصال بالخادم أثناء تحميل كارت الصنف');
      } finally {
        setLoading(false);
      }
    },
    [authHeaders]
  );

  useEffect(() => {
    if (subView === 'stock_card') {
      void loadStockCard(selectedProductId);
    } else {
      void loadAccounting();
    }
  }, [subView, selectedProductId, loadAccounting, loadStockCard]);

  const manualTotalDebit = Math.round(
    manualLines.reduce((s, l) => s + (Math.max(0, Number(l.debit) || 0)), 0) * 100
  ) / 100;
  const manualTotalCredit = Math.round(
    manualLines.reduce((s, l) => s + (Math.max(0, Number(l.credit) || 0)), 0) * 100
  ) / 100;
  const manualBalanced =
    manualTotalDebit > 0 && Math.abs(manualTotalDebit - manualTotalCredit) <= 0.01;

  const handleCreateManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBalanced || !manualDesc.trim()) return;
    setSubmittingManual(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/accounting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          action: 'manual_entry',
          description: manualDesc.trim(),
          lines: manualLines
            .map((l) => ({
              accountCode: l.accountCode,
              debit: Math.max(0, Number(l.debit) || 0),
              credit: Math.max(0, Number(l.credit) || 0),
              memo: l.memo.trim() || undefined,
            }))
            .filter((l) => l.debit > 0 || l.credit > 0),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || 'تعذر ترحيل القيد اليدوي');
      } else {
        setShowManualModal(false);
        setManualDesc('');
        setManualLines([
          { accountCode: '1120', debit: '', credit: '', memo: '' },
          { accountCode: '3100', debit: '', credit: '', memo: '' },
        ]);
        setNotice(data.message || 'تم ترحيل القيد المحاسبي المتوازن بنجاح');
        await loadAccounting();
      }
    } catch {
      setError('تعذر الاتصال بالخادم أثناء ترحيل القيد اليدوي');
    } finally {
      setSubmittingManual(false);
    }
  };

  const handleReverseEntry = async (entry: JournalEntry) => {
    setReversingId(entry.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/accounting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          action: 'reverse_entry',
          entryId: entry.id,
          reason: `عكس قيد ${entry.entryNumber} من دفتر اليومية`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || 'تعذر عكس القيد');
      } else {
        setNotice(data.message || 'تم إنشاء القيد العكسي بنجاح');
        await loadAccounting();
      }
    } catch {
      setError('تعذر الاتصال بالخادم أثناء عكس القيد');
    } finally {
      setReversingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('trial_balance')}
            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer flex items-center gap-1.5 ${
              subView === 'trial_balance'
                ? 'bg-[#231710] text-[#D4AF37]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>ميزان المراجعة والميزانية</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('journal')}
            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer flex items-center gap-1.5 ${
              subView === 'journal'
                ? 'bg-[#231710] text-[#D4AF37]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>دفتر قيود اليومية ({accounting?.trialBalance.entriesCount || 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('stock_card')}
            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer flex items-center gap-1.5 ${
              subView === 'stock_card'
                ? 'bg-[#231710] text-[#D4AF37]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>كارت الصنف الثابت</span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canMutate && subView !== 'stock_card' && (
            <button
              type="button"
              onClick={() => setShowManualModal(true)}
              className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>قيد يومية يدوي</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => (subView === 'stock_card' ? loadStockCard(selectedProductId) : loadAccounting())}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
          <a
            href={
              subView === 'stock_card'
                ? `/api/admin/stock-card?productId=${encodeURIComponent(selectedProductId)}&format=csv`
                : `/api/admin/accounting?preset=${encodeURIComponent(dateFilter.preset || 'all')}&format=csv`
            }
            className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير CSV</span>
          </a>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
          {error}
        </div>
      )}

      {subView === 'trial_balance' && accounting && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] font-bold text-slate-500">إجمالي الأصول</div>
              <div className="text-lg font-black text-slate-900 mt-1">
                {fmt(accounting.balanceSheet.totalAssets)} {currency}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] font-bold text-slate-500">الالتزامات (موردين + VIP + ضريبة)</div>
              <div className="text-lg font-black text-rose-700 mt-1">
                {fmt(accounting.balanceSheet.totalLiabilities)} {currency}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] font-bold text-slate-500">صافي ربح القيود الدفترية</div>
              <div className="text-lg font-black text-emerald-700 mt-1">
                {fmt(accounting.incomeStatement.netIncome)} {currency}
              </div>
            </div>
            <div
              className={`rounded-xl border p-3.5 ${
                accounting.trialBalance.isBalanced
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-rose-300 bg-rose-50'
              }`}
            >
              <div className="text-[11px] font-bold text-slate-700">حالة توازن القيد المزدوج</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-black">
                {accounting.trialBalance.isBalanced ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span className="text-emerald-800">متوازن ١٠٠٪ (مدين = دائن)</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-rose-700" />
                    <span className="text-rose-800">يوجد فرق توازن — راجع القيود</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="p-3">الكود</th>
                    <th className="p-3">اسم الحساب</th>
                    <th className="p-3">إجمالي المدين</th>
                    <th className="p-3">إجمالي الدائن</th>
                    <th className="p-3">رصيد مدين</th>
                    <th className="p-3">رصيد دائن</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {accounting.trialBalance.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500 font-bold">
                        لا توجد قيود يومية مسجلة في الفترة المحددة بعد — ستُسجّل تلقائياً مع كل فاتورة وتوريد.
                      </td>
                    </tr>
                  ) : (
                    accounting.trialBalance.rows.map((row) => (
                      <tr key={row.accountCode} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-bold text-slate-800">{row.accountCode}</td>
                        <td className="p-3 font-bold text-slate-900">{row.accountName}</td>
                        <td className="p-3 text-slate-700">{fmt(row.totalDebit)}</td>
                        <td className="p-3 text-slate-700">{fmt(row.totalCredit)}</td>
                        <td className="p-3 font-bold text-emerald-700">
                          {row.netDebitBalance > 0 ? fmt(row.netDebitBalance) : '—'}
                        </td>
                        <td className="p-3 font-bold text-blue-700">
                          {row.netCreditBalance > 0 ? fmt(row.netCreditBalance) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {accounting.trialBalance.rows.length > 0 && (
                  <tfoot>
                    <tr className="bg-[#231710] text-white font-black">
                      <td colSpan={2} className="p-3">الإجمالي العام لميزان المراجعة</td>
                      <td className="p-3">{fmt(accounting.trialBalance.totalDebit)}</td>
                      <td className="p-3">{fmt(accounting.trialBalance.totalCredit)}</td>
                      <td className="p-3">{fmt(accounting.trialBalance.totalClosingDebit)}</td>
                      <td className="p-3">{fmt(accounting.trialBalance.totalClosingCredit)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {subView === 'journal' && accounting && (
        <div className="space-y-3">
          {accounting.entries.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
              لا توجد قيود يومية في الفترة المحددة.
            </div>
          ) : (
            accounting.entries.slice(0, 50).map((entry) => (
              <div key={entry.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-black text-slate-900">
                    <span className="font-mono text-blue-700 ml-2">{entry.entryNumber}</span>
                    <span>{entry.description}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {entry.entryDate} • المرجع: {entry.referenceId} • {entry.postedBy}
                    </div>
                    {entry.reversed ? (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                        معكوس
                      </span>
                    ) : canMutate && entry.referenceType !== 'reversal' ? (
                      <button
                        type="button"
                        disabled={reversingId === entry.id}
                        onClick={() => handleReverseEntry(entry)}
                        className="px-2 py-0.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{reversingId === entry.id ? 'جارٍ العكس...' : 'قيد عكسي'}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
                <table className="w-full text-right text-xs tabular-nums">
                  <tbody className="divide-y divide-slate-100">
                    {entry.lines.map((line, i) => (
                      <tr key={`${entry.id}-${i}`}>
                        <td className="px-4 py-2 font-mono text-slate-500 w-20">{line.accountCode}</td>
                        <td className="px-4 py-2 font-bold text-slate-800">{line.accountName}</td>
                        <td className="px-4 py-2 text-emerald-700 font-bold w-32">
                          {line.debit > 0 ? `مدين ${fmt(line.debit)}` : ''}
                        </td>
                        <td className="px-4 py-2 text-blue-700 font-bold w-32">
                          {line.credit > 0 ? `دائن ${fmt(line.credit)}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
        </div>
      )}

      {subView === 'stock_card' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center gap-2 flex-wrap">
              <label className="text-xs font-extrabold text-slate-700">اختر الصنف:</label>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 min-w-[240px]"
              >
                <option value="">كل الأصناف (أحدث ٥٠٠ حركة)</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — الرصيد: {p.stockKg ?? 0} {p.sellingMode === 'unit' ? p.unitLabel || 'قطعة' : 'كجم'}
                  </option>
                ))}
              </select>
            </div>
            {stockCard && (
              <div
                className={`px-3 py-1 rounded-lg text-xs font-extrabold border ${
                  stockCard.parity.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-300 text-rose-800'
                }`}
              >
                {stockCard.parity.ok
                  ? `تطابق كارت الصنف ١٠٠٪ (${stockCard.parity.checkedProducts} صنف)`
                  : `تنبيه: يوجد ${stockCard.parity.mismatches.length} صنف يحتاج مطابقة`}
              </div>
            )}
          </div>

          {stockCard && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <th className="p-3">رقم الحركة</th>
                      <th className="p-3">الصنف</th>
                      <th className="p-3">النوع</th>
                      <th className="p-3">المرجع</th>
                      <th className="p-3">الحركة (+/-)</th>
                      <th className="p-3">قبل</th>
                      <th className="p-3">بعد</th>
                      <th className="p-3">تكلفة WAC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stockCard.movements.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-500 font-bold">
                          لا توجد حركات مسجلة لهذا الصنف بعد.
                        </td>
                      </tr>
                    ) : (
                      stockCard.movements.slice(0, 150).map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-bold text-slate-700">{m.movementNumber}</td>
                          <td className="p-3 font-bold text-slate-900">{m.productName}</td>
                          <td className="p-3 text-slate-700">
                            {stockCard.movementTypeLabels[m.movementType] || m.movementType}
                          </td>
                          <td className="p-3 font-mono text-slate-600">{m.referenceId}</td>
                          <td
                            className={`p-3 font-black ${
                              m.qtyDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                          </td>
                          <td className="p-3 text-slate-600">{m.balanceBefore}</td>
                          <td
                            className={`p-3 font-black ${
                              m.balanceAfter < 0 ? 'text-rose-700' : 'text-slate-900'
                            }`}
                          >
                            {m.balanceAfter}
                          </td>
                          <td className="p-3 text-slate-700">{fmt(m.unitCostWac)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {showManualModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setShowManualModal(false)}
        >
          <form
            onSubmit={handleCreateManualEntry}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl p-4 space-y-3 text-right max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div>
                <h3 className="font-cairo font-black text-sm text-slate-900">
                  إنشاء قيد يومية يدوي (قيد مزدوج متوازن)
                </h3>
                <p className="text-[11px] text-slate-500">
                  يُشترط تساوي إجمالي المدين مع إجمالي الدائن لاعتماد وترحيل القيد في دفتر الأستاذ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">بيان القيد المحاسبي</label>
              <input
                type="text"
                required
                value={manualDesc}
                onChange={(e) => setManualDesc(e.target.value)}
                placeholder="مثال: إثبات رصيد افتتاحي للخزينة أو تسوية حسابية..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-700">أطراف القيد (الحسابات)</span>
                <button
                  type="button"
                  onClick={() =>
                    setManualLines((prev) => [
                      ...prev,
                      { accountCode: '5210', debit: '', credit: '', memo: '' },
                    ])
                  }
                  className="text-[11px] font-extrabold text-blue-700 hover:underline cursor-pointer"
                >
                  + إضافة سطر حساب
                </button>
              </div>
              {manualLines.map((ln, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <select
                    value={ln.accountCode}
                    onChange={(e) =>
                      setManualLines((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, accountCode: e.target.value } : row))
                      )
                    }
                    className="col-span-5 rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-bold text-slate-900"
                  >
                    {CHART_OF_ACCOUNTS.map((acc) => (
                      <option key={acc.code} value={acc.code}>
                        {acc.code} — {acc.nameAr}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="مدين"
                    value={ln.debit}
                    onChange={(e) =>
                      setManualLines((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, debit: e.target.value, credit: e.target.value ? '' : row.credit } : row
                        )
                      )
                    }
                    className="col-span-3 rounded-lg border border-emerald-300 bg-emerald-50/40 px-2 py-1.5 text-xs font-bold tabular-nums text-center"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="دائن"
                    value={ln.credit}
                    onChange={(e) =>
                      setManualLines((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, credit: e.target.value, debit: e.target.value ? '' : row.debit } : row
                        )
                      )
                    }
                    className="col-span-3 rounded-lg border border-blue-300 bg-blue-50/40 px-2 py-1.5 text-xs font-bold tabular-nums text-center"
                  />
                  <div className="col-span-1 flex justify-center">
                    {manualLines.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setManualLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div
              className={`rounded-xl px-3 py-2 text-xs font-extrabold flex items-center justify-between tabular-nums border ${
                manualBalanced
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <span>إجمالي المدين: {fmt(manualTotalDebit)} {currency}</span>
              <span>إجمالي الدائن: {fmt(manualTotalCredit)} {currency}</span>
              <span>
                {manualBalanced
                  ? 'متوازن وجاهز للترحيل'
                  : `فرق: ${fmt(Math.abs(manualTotalDebit - manualTotalCredit))}`}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={!manualBalanced || !manualDesc.trim() || submittingManual}
                className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
              >
                {submittingManual ? 'جارٍ الترحيل...' : 'اعتماد وترحيل القيد'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
