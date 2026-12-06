'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  X,
} from 'lucide-react';
import type { JournalEntry, Product, StockMovementRecord } from '@/types/store';
import type { FinancialDateRangeFilter } from '@/lib/financials';
import { getCairoTodaySlug, shiftDateSlugDays, toCairoDateSlug } from '@/lib/cairo-time';
import { broadcastLiveSync, subscribeLiveSync } from '@/lib/live-sync';
import ManualJournalModal from '@/features/accounting/ManualJournalModal';
import { useStore } from '@/context/StoreContext';
import {
  notifyAdminSessionUnauthorized,
  readStoredAdminToken,
} from '@/features/admin/admin-offline.helpers';
import {
  buildOfflineStockCardFallback,
  isAppOfflineNow,
  isLikelyOfflineError,
  markNetworkConnectivityState,
  OFFLINE_MIRROR_KEYS,
  readOfflineCache,
  writeOfflineCache,
} from '@/lib/offline-data-cache';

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
  const { storeData } = useStore();
  const [subView, setSubView] = useState<'trial_balance' | 'journal' | 'stock_card'>('trial_balance');
  const [loading, setLoading] = useState(false);
  const [accounting, setAccounting] = useState<AccountingApiPayload | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [stockCard, setStockCard] = useState<StockCardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showManualModal, setShowManualModal] = useState(false);
  const [reversingId, setReversingId] = useState<string | null>(null);

  const productsRef = useRef(products);
  productsRef.current = products;
  const stockMovementsRef = useRef(storeData?.stockMovements);
  stockMovementsRef.current = storeData?.stockMovements;

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {};
    const tok = adminToken || readStoredAdminToken();
    if (tok) {
      h['Authorization'] = `Bearer ${tok}`;
      h['x-admin-token'] = tok;
    }
    return h;
  }, [adminToken]);

  const loadAccounting = useCallback(async () => {
    setLoading(true);
    setError(null);
    const cacheKey = OFFLINE_MIRROR_KEYS.accounting(
      dateFilter.preset || 'all',
      dateFilter.startDate || '',
      dateFilter.endDate || ''
    );
    const applyCachedAccounting = async () => {
      const cached =
        (await readOfflineCache<AccountingApiPayload>(cacheKey)) ||
        (await readOfflineCache<AccountingApiPayload>(OFFLINE_MIRROR_KEYS.accounting('all')));
      if (cached) setAccounting(cached);
    };
    if (isAppOfflineNow()) {
      await applyCachedAccounting();
      setLoading(false);
      return;
    }
    try {
      const qs = new URLSearchParams();
      if (dateFilter.preset) qs.set('preset', dateFilter.preset);
      if (dateFilter.startDate) qs.set('startDate', dateFilter.startDate);
      if (dateFilter.endDate) qs.set('endDate', dateFilter.endDate);
      const res = await fetch(`/api/admin/accounting?${qs.toString()}`, {
        credentials: 'same-origin',
        headers: authHeaders(),
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (res.status === 401) notifyAdminSessionUnauthorized();
        setError(data.error || 'تعذر تحميل ميزان المراجعة');
      }
      else {
        markNetworkConnectivityState(true);
        setAccounting(data);
        void writeOfflineCache(cacheKey, data);
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        await applyCachedAccounting();
      } else {
        setError('تعذر تحميل دفتر اليومية');
      }
    } finally {
      setLoading(false);
    }
  }, [authHeaders, dateFilter.endDate, dateFilter.preset, dateFilter.startDate]);

  const loadStockCard = useCallback(
    async (pid: string) => {
      setLoading(true);
      setError(null);
      const cacheKey = OFFLINE_MIRROR_KEYS.stockCard(pid, dateFilter.preset || 'all');
      const applyCachedStockCard = async () => {
        const cached = await readOfflineCache<StockCardPayload>(cacheKey);
        if (cached) {
          setStockCard(cached);
          return;
        }
        const fallback = buildOfflineStockCardFallback(
          productsRef.current,
          stockMovementsRef.current || [],
          pid
        );
        setStockCard(fallback as StockCardPayload);
      };
      if (isAppOfflineNow()) {
        await applyCachedStockCard();
        setLoading(false);
        return;
      }
      try {
        const qs = new URLSearchParams();
        if (pid) qs.set('productId', pid);
        const todaySlug = getCairoTodaySlug();
        if (dateFilter.preset === 'today') {
          qs.set('fromDate', todaySlug);
          qs.set('toDate', todaySlug);
        } else if (dateFilter.preset === 'this_week') {
          qs.set('fromDate', shiftDateSlugDays(todaySlug, -6));
          qs.set('toDate', todaySlug);
        } else if (dateFilter.preset === 'this_month') {
          qs.set('fromDate', `${todaySlug.slice(0, 7)}-01`);
          qs.set('toDate', todaySlug);
        } else if (dateFilter.preset === 'custom') {
          const fromSlug = dateFilter.startDate ? toCairoDateSlug(dateFilter.startDate) : null;
          const toSlug = dateFilter.endDate ? toCairoDateSlug(dateFilter.endDate) : null;
          if (fromSlug) qs.set('fromDate', fromSlug);
          if (toSlug) qs.set('toDate', toSlug);
        }
        const res = await fetch(`/api/admin/stock-card?${qs.toString()}`, {
          credentials: 'same-origin',
          headers: authHeaders(),
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          if (res.status === 401) notifyAdminSessionUnauthorized();
          setError(data.error || 'تعذر تحميل كارت الصنف');
        }
        else {
          markNetworkConnectivityState(true);
          setStockCard(data);
          void writeOfflineCache(cacheKey, data);
        }
      } catch (err) {
        if (isLikelyOfflineError(err)) {
          markNetworkConnectivityState(false);
          await applyCachedStockCard();
        } else {
          setError('تعذر تحميل كارت الصنف');
        }
      } finally {
        setLoading(false);
      }
    },
    [authHeaders, dateFilter.endDate, dateFilter.preset, dateFilter.startDate]
  );

  useEffect(() => {
    if (!selectedProductId && products.length > 0) setSelectedProductId(products[0].id);
  }, [products, selectedProductId]);

  useEffect(() => {
    if (subView === 'stock_card') void loadStockCard(selectedProductId);
    else void loadAccounting();
  }, [subView, selectedProductId, loadAccounting, loadStockCard]);

  useEffect(() => {
    return subscribeLiveSync(() => {
      if (subView === 'stock_card') void loadStockCard(selectedProductId);
      else void loadAccounting();
    });
  }, [subView, selectedProductId, loadAccounting, loadStockCard]);

  const handleReverseEntry = async (entry: JournalEntry) => {
    setReversingId(entry.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/accounting', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          action: 'reverse_entry',
          entryId: entry.id,
          reason: `عكس قيد ${entry.entryNumber} من دفتر اليومية`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        if (res.status === 401) notifyAdminSessionUnauthorized();
        setError(data.error || 'تعذر عكس القيد');
      } else {
        setNotice(data.message || 'تم إنشاء القيد العكسي بنجاح');
        await loadAccounting();
        broadcastLiveSync('treasury');
      }
    } catch {
      setError('تعذر الاتصال بالخادم أثناء عكس القيد');
    } finally {
      setReversingId(null);
    }
  };

  return (
    <div className="space-y-3 tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-[#E8E0D5] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'trial_balance' as const, label: 'ميزان المراجعة', icon: Scale },
            { id: 'journal' as const, label: `اليومية (${accounting?.trialBalance.entriesCount || 0})`, icon: BookOpen },
            { id: 'stock_card' as const, label: 'كارت الصنف', icon: FileSpreadsheet },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubView(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 ${
                  subView === t.id
                    ? 'bg-[#0F1E3A] text-white'
                    : 'bg-[#FAF6F0] text-[#231710] hover:bg-[#EFE7DC]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {canMutate && subView !== 'stock_card' && (
            <button
              type="button"
              onClick={() => setShowManualModal(true)}
              className="px-2.5 py-1.5 rounded-lg bg-[#0F1E3A] hover:bg-[#172E54] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>قيد يدوي</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => (subView === 'stock_card' ? loadStockCard(selectedProductId) : loadAccounting())}
            className="px-2.5 py-1.5 rounded-lg border border-[#E8E0D5] bg-white text-xs font-bold text-[#0F1E3A] hover:bg-[#FAF6F0] cursor-pointer inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <a
            href={
              subView === 'stock_card'
                ? `/api/admin/stock-card?productId=${encodeURIComponent(selectedProductId)}&format=xlsx`
                : `/api/admin/accounting?preset=${encodeURIComponent(dateFilter.preset || 'all')}&format=xlsx`
            }
            className="px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </a>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800">
          {error}
        </div>
      )}

      {subView === 'trial_balance' && accounting && (
        <div className="space-y-3">
          {/* Single-Row Accounting Balance Summary */}
          <div className="px-4 py-2.5 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs">
            <span className="text-[#6B5A4E]">الأصول: <strong className="text-[#231710]">{fmt(accounting.balanceSheet.totalAssets)} {currency}</strong></span>
            <span className="text-[#6B5A4E]">الالتزامات: <strong className="text-rose-700">{fmt(accounting.balanceSheet.totalLiabilities)} {currency}</strong></span>
            <span className="text-[#6B5A4E]">صافي الدخل الدفتري: <strong className="text-emerald-700">{fmt(accounting.incomeStatement.netIncome)} {currency}</strong></span>
            <span className={`inline-flex items-center gap-1 font-black ${accounting.trialBalance.isBalanced ? 'text-emerald-700' : 'text-rose-700'}`}>
              {accounting.trialBalance.isBalanced ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              <span>{accounting.trialBalance.isBalanced ? 'متوازن ١٠٠٪' : 'فرق توازن'}</span>
            </span>
          </div>

          <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                    <th className="p-2.5">الكود</th>
                    <th className="p-2.5">الحساب</th>
                    <th className="p-2.5">إجمالي مدين</th>
                    <th className="p-2.5">إجمالي دائن</th>
                    <th className="p-2.5">رصيد مدين</th>
                    <th className="p-2.5">رصيد دائن</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DC]">
                  {accounting.trialBalance.rows.length === 0 ? (
                    <tr><td colSpan={6} className="p-6 text-center text-[#6B5A4E] font-bold">لا توجد قيود يومية في الفترة المحددة</td></tr>
                  ) : (
                    accounting.trialBalance.rows.map((row) => (
                      <tr key={row.accountCode} className="hover:bg-[#FAF6F0]/60">
                        <td className="p-2.5 font-mono font-bold text-[#231710]">{row.accountCode}</td>
                        <td className="p-2.5 font-bold text-[#231710]">{row.accountName}</td>
                        <td className="p-2.5 text-[#6B5A4E]">{fmt(row.totalDebit)}</td>
                        <td className="p-2.5 text-[#6B5A4E]">{fmt(row.totalCredit)}</td>
                        <td className="p-2.5 font-bold text-emerald-700">{row.netDebitBalance > 0 ? fmt(row.netDebitBalance) : '—'}</td>
                        <td className="p-2.5 font-bold text-blue-700">{row.netCreditBalance > 0 ? fmt(row.netCreditBalance) : '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {accounting.trialBalance.rows.length > 0 && (
                  <tfoot>
                    <tr className="bg-[#0F1E3A] text-white font-black">
                      <td colSpan={2} className="p-2.5">الإجمالي العام</td>
                      <td className="p-2.5">{fmt(accounting.trialBalance.totalDebit)}</td>
                      <td className="p-2.5">{fmt(accounting.trialBalance.totalCredit)}</td>
                      <td className="p-2.5 text-[#D4AF37]">{fmt(accounting.trialBalance.totalClosingDebit)}</td>
                      <td className="p-2.5 text-[#D4AF37]">{fmt(accounting.trialBalance.totalClosingCredit)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {subView === 'journal' && accounting && (
        <div className="space-y-2.5">
          {accounting.entries.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E8E0D5] p-6 text-center text-xs font-bold text-[#6B5A4E]">
              لا توجد قيود يومية في الفترة المحددة
            </div>
          ) : (
            accounting.entries.slice(0, 50).map((entry) => (
              <div key={entry.id} className="bg-white rounded-xl border border-[#E8E0D5] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#FAF6F0]/70 border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-black text-[#231710]">
                    <span className="font-mono text-[#0F1E3A] ml-2">{entry.entryNumber}</span>
                    <span>{entry.description}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] text-[#6B5A4E]">{entry.entryDate} • {entry.referenceId} • {entry.postedBy}</span>
                    {entry.reversed ? (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">معكوس</span>
                    ) : canMutate && entry.referenceType !== 'reversal' ? (
                      <button
                        type="button"
                        disabled={reversingId === entry.id}
                        onClick={() => handleReverseEntry(entry)}
                        className="px-2 py-0.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{reversingId === entry.id ? '...' : 'عكس'}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
                <table className="w-full text-right text-xs">
                  <tbody className="divide-y divide-[#EFE7DC]">
                    {entry.lines.map((line, i) => (
                      <tr key={`${entry.id}-${i}`}>
                        <td className="px-3.5 py-1.5 font-mono text-[#6B5A4E] w-20">{line.accountCode}</td>
                        <td className="px-3.5 py-1.5 font-bold text-[#231710]">{line.accountName}</td>
                        <td className="px-3.5 py-1.5 text-emerald-700 font-bold w-32">{line.debit > 0 ? `مدين ${fmt(line.debit)}` : ''}</td>
                        <td className="px-3.5 py-1.5 text-blue-700 font-bold w-32">{line.credit > 0 ? `دائن ${fmt(line.credit)}` : ''}</td>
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
        <div className="space-y-3">
          <div className="px-4 py-2 rounded-xl bg-[#FAF6F0]/80 border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2 text-xs">
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="rounded-lg border border-[#E8E0D5] bg-white px-3 py-1 text-xs font-bold text-[#231710] min-w-[230px]"
            >
              <option value="">كل الأصناف (أحدث ٥٠٠ حركة)</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.stockKg ?? 0} {p.sellingMode === 'unit' ? p.unitLabel || 'قطعة' : 'كجم'}
                </option>
              ))}
            </select>
            {stockCard && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-[#6B5A4E]">الحركات: <strong className="text-[#231710]">{stockCard.summary.movementsCount}</strong></span>
                <span className="text-[#6B5A4E]">وارد: <strong className="text-emerald-700">+{stockCard.summary.totalIn}</strong></span>
                <span className="text-[#6B5A4E]">منصرف: <strong className="text-rose-700">-{stockCard.summary.totalOut}</strong></span>
                <span className={`font-black ${stockCard.parity.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {stockCard.parity.ok ? `تطابق ١٠٠٪ (${stockCard.parity.checkedProducts})` : `فروق: ${stockCard.parity.mismatches.length}`}
                </span>
              </div>
            )}
          </div>

          {stockCard && (
            <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAF6F0] text-[#0F1E3A] font-black border-b border-[#E8E0D5]">
                      <th className="p-2.5">رقم الحركة</th>
                      <th className="p-2.5">الصنف</th>
                      <th className="p-2.5">النوع</th>
                      <th className="p-2.5">المرجع</th>
                      <th className="p-2.5">التغير</th>
                      <th className="p-2.5">قبل</th>
                      <th className="p-2.5">بعد</th>
                      <th className="p-2.5">متوسط التكلفة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE7DC]">
                    {stockCard.movements.length === 0 ? (
                      <tr><td colSpan={8} className="p-6 text-center text-[#6B5A4E] font-bold">لا توجد حركات مسجلة</td></tr>
                    ) : (
                      stockCard.movements.slice(0, 150).map((m) => (
                        <tr key={m.id} className="hover:bg-[#FAF6F0]/60">
                          <td className="p-2.5 font-mono font-bold text-[#231710]">{m.movementNumber}</td>
                          <td className="p-2.5 font-bold text-[#231710]">{m.productName}</td>
                          <td className="p-2.5 text-[#6B5A4E]">{stockCard.movementTypeLabels[m.movementType] || m.movementType}</td>
                          <td className="p-2.5 font-mono text-[#6B5A4E]">{m.referenceId}</td>
                          <td className={`p-2.5 font-black ${m.qtyDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                          </td>
                          <td className="p-2.5 text-[#6B5A4E]">{m.balanceBefore}</td>
                          <td className={`p-2.5 font-black ${m.balanceAfter < 0 ? 'text-rose-700' : 'text-[#231710]'}`}>{m.balanceAfter}</td>
                          <td className="p-2.5 text-[#6B5A4E]">{fmt(m.unitCostWac)}</td>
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
        <ManualJournalModal
          currency={currency}
          authHeaders={authHeaders}
          onClose={() => setShowManualModal(false)}
          onError={(msg) => setError(msg)}
          onSuccess={(msg) => {
            setShowManualModal(false);
            setNotice(msg);
            void loadAccounting();
            broadcastLiveSync('treasury');
          }}
        />
      )}
    </div>
  );
}
