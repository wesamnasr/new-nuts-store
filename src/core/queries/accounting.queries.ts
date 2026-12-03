/**
 * Full-History SQL Accounting, Trial Balance, General Ledger & Treasury Queries (`src/core/queries/accounting.queries.ts`)
 *
 * Eliminates the 2,000-row hydration cap on `journal_entries` (`AGENTS.md` §1):
 * - Aggregates `journal_lines JOIN journal_entries` directly in PostgreSQL across unlimited history.
 * - Computes exact `TrialBalance`, `IncomeStatement`, and `BalanceSheet` with 100% penny parity.
 */

import { neon } from '@neondatabase/serverless';
import type {
  JournalEntry,
  StoreSettings,
  SupplierPaymentRecord,
  SupplyInvoice,
  TreasuryTransaction,
} from '@/core/domain/types';
import { getDbAsync, getPostgresUrl, withPostgresRetry } from '@/infra/db';
import { CHART_OF_ACCOUNTS, COA_BY_CODE, getAccountNameAr } from '@/lib/accounting-coa';
import { isTimestampInCairoDateRange } from '@/lib/cairo-time';
import type { FinancialDateRangeFilter } from '@/lib/financials';
import type {
  AccountingStatementsReport,
  TrialBalanceReport,
  TrialBalanceRow,
} from '@/lib/journal-engine';
import {
  ensureConfigRowExists,
  mapPayloadRows,
  resolveCairoDateRangeBounds,
} from './shared';

function r2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export interface AggregatedAccountTotal {
  accountCode: string;
  debit: number;
  credit: number;
}

/**
 * Pure deterministic builder for Trial Balance, Income Statement, and Balance Sheet
 * from pre-aggregated per-account debit/credit totals across unlimited historical rows.
 */
export function buildStatementsFromAccountTotals(
  totalsList: AggregatedAccountTotal[],
  entriesCount: number
): AccountingStatementsReport {
  const map = new Map<string, { debit: number; credit: number }>();
  for (const acc of CHART_OF_ACCOUNTS) {
    map.set(acc.code, { debit: 0, credit: 0 });
  }

  for (const item of totalsList) {
    const curr = map.get(item.accountCode) || { debit: 0, credit: 0 };
    curr.debit = r2(curr.debit + (Number(item.debit) || 0));
    curr.credit = r2(curr.credit + (Number(item.credit) || 0));
    map.set(item.accountCode, curr);
  }

  const rows: TrialBalanceRow[] = [];
  let sumDebit = 0;
  let sumCredit = 0;
  let sumClosingDebit = 0;
  let sumClosingCredit = 0;

  for (const [code, totals] of map.entries()) {
    if (totals.debit === 0 && totals.credit === 0) continue;
    const def = COA_BY_CODE[code];
    const net = r2(totals.debit - totals.credit);
    const netDebitBalance = net > 0 ? net : 0;
    const netCreditBalance = net < 0 ? Math.abs(net) : 0;

    sumDebit = r2(sumDebit + totals.debit);
    sumCredit = r2(sumCredit + totals.credit);
    sumClosingDebit = r2(sumClosingDebit + netDebitBalance);
    sumClosingCredit = r2(sumClosingCredit + netCreditBalance);

    rows.push({
      accountCode: code,
      accountName: def?.nameAr || getAccountNameAr(code),
      accountType: def?.type || 'asset',
      normalBalance: def?.normalBalance || 'debit',
      totalDebit: totals.debit,
      totalCredit: totals.credit,
      netDebitBalance,
      netCreditBalance,
    });
  }

  rows.sort((a, b) => a.accountCode.localeCompare(b.accountCode));

  const trialBalance: TrialBalanceReport = {
    rows,
    totalDebit: sumDebit,
    totalCredit: sumCredit,
    totalClosingDebit: sumClosingDebit,
    totalClosingCredit: sumClosingCredit,
    isBalanced:
      Math.abs(sumDebit - sumCredit) <= 0.02 &&
      Math.abs(sumClosingDebit - sumClosingCredit) <= 0.02,
    entriesCount,
  };

  let revenues = 0;
  let contraRevenues = 0;
  let cogs = 0;
  let operatingExpenses = 0;
  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquity = 0;

  for (const row of rows) {
    const netDebit = r2(row.totalDebit - row.totalCredit);
    const netCredit = r2(row.totalCredit - row.totalDebit);

    if (row.accountType === 'asset') {
      totalAssets = r2(totalAssets + netDebit);
    } else if (row.accountType === 'liability') {
      totalLiabilities = r2(totalLiabilities + netCredit);
    } else if (row.accountType === 'equity') {
      totalEquity = r2(totalEquity + netCredit);
    } else if (row.accountType === 'revenue') {
      if (row.normalBalance === 'debit') {
        contraRevenues = r2(contraRevenues + netDebit);
      } else {
        revenues = r2(revenues + netCredit);
      }
    } else if (row.accountType === 'cogs') {
      cogs = r2(cogs + netDebit);
    } else if (row.accountType === 'expense') {
      operatingExpenses = r2(operatingExpenses + netDebit);
    }
  }

  const netRevenue = r2(revenues - contraRevenues);
  const grossProfit = r2(netRevenue - cogs);
  const netIncome = r2(grossProfit - operatingExpenses);
  const totalLiabilitiesAndEquity = r2(totalLiabilities + totalEquity + netIncome);

  return {
    incomeStatement: {
      revenues,
      contraRevenues,
      netRevenue,
      cogs,
      grossProfit,
      operatingExpenses,
      netIncome,
    },
    balanceSheet: {
      totalAssets,
      totalLiabilities,
      totalEquity,
      currentPeriodNetIncome: netIncome,
      totalLiabilitiesAndEquity,
      isBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) <= 0.05,
    },
    trialBalance,
  };
}

export interface AccountLedgerLineRow {
  entryNumber: string;
  entryDate: string;
  createdAt: string;
  referenceType: string;
  referenceId: string;
  description: string;
  debit: number;
  credit: number;
  memo?: string;
}

export interface AccountingReportResult {
  settings: StoreSettings;
  statements: AccountingStatementsReport;
  entries: JournalEntry[];
  accountLedger?: {
    accountCode: string;
    accountName: string;
    lines: AccountLedgerLineRow[];
  };
}

/**
 * Full-History Accounting Statements, Journal Feed & General Ledger Query (ZERO 2,000-row cap!).
 */
export async function queryAccountingReportDirect(params: {
  dateFilter?: FinancialDateRangeFilter;
  accountCode?: string;
  entriesLimit?: number;
}): Promise<AccountingReportResult> {
  const entriesLimit = Math.min(1000, Math.max(1, Math.floor(Number(params.entriesLimit) || 200)));
  const accountCode = (params.accountCode || '').trim();
  const pgUrl = getPostgresUrl();

  if (!pgUrl) {
    const db = await getDbAsync();
    const allEntries = Array.isArray(db.journalEntries) ? db.journalEntries : [];
    const filtered = allEntries.filter((e) =>
      isTimestampInCairoDateRange(e.createdAt || e.entryDate, params.dateFilter)
    );
    const aggMap = new Map<string, { debit: number; credit: number }>();
    for (const entry of filtered) {
      for (const ln of entry.lines || []) {
        const cur = aggMap.get(ln.accountCode) || { debit: 0, credit: 0 };
        cur.debit = r2(cur.debit + (Number(ln.debit) || 0));
        cur.credit = r2(cur.credit + (Number(ln.credit) || 0));
        aggMap.set(ln.accountCode, cur);
      }
    }
    const totals: AggregatedAccountTotal[] = Array.from(aggMap.entries()).map(([code, v]) => ({
      accountCode: code,
      debit: v.debit,
      credit: v.credit,
    }));
    const statements = buildStatementsFromAccountTotals(totals, filtered.length);

    const ledgerLines: AccountLedgerLineRow[] = accountCode
      ? filtered
          .slice()
          .reverse()
          .flatMap((entry) =>
            (entry.lines || [])
              .filter((l) => l.accountCode === accountCode)
              .map((l) => ({
                entryNumber: entry.entryNumber,
                entryDate: entry.entryDate,
                createdAt: entry.createdAt,
                referenceType: entry.referenceType,
                referenceId: entry.referenceId,
                description: entry.description,
                debit: l.debit,
                credit: l.credit,
                memo: l.memo,
              }))
          )
      : [];

    return {
      settings: db.settings,
      statements,
      entries: filtered.slice(0, entriesLimit),
      ...(accountCode
        ? {
            accountLedger: {
              accountCode,
              accountName: getAccountNameAr(accountCode),
              lines: ledgerLines,
            },
          }
        : {}),
    };
  }

  return withPostgresRetry('queryAccountingReportDirect', async () => {
    const configSlice = await ensureConfigRowExists(pgUrl);
    const sql = neon(pgUrl);
    const bounds = resolveCairoDateRangeBounds(params.dateFilter);

    const conditions: string[] = [];
    const queryParams: unknown[] = [];

    if (bounds.fromSlug) {
      queryParams.push(bounds.fromSlug);
      conditions.push(`je.entry_date >= ($${queryParams.length}::date)`);
    }
    if (bounds.toSlug) {
      queryParams.push(bounds.toSlug);
      conditions.push(`je.entry_date <= ($${queryParams.length}::date)`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitParamIdx = queryParams.length + 1;

    const txResults = await sql.transaction((txn) => {
      const queries = [
        txn.query(
          `SELECT jl.account_code,
                  ROUND(COALESCE(SUM(jl.debit), 0)::numeric, 2) AS total_debit,
                  ROUND(COALESCE(SUM(jl.credit), 0)::numeric, 2) AS total_credit
           FROM journal_lines jl
           INNER JOIN journal_entries je ON je.id = jl.entry_id
           ${whereClause}
           GROUP BY jl.account_code`,
          queryParams
        ),
        txn.query(`SELECT COUNT(*)::int AS cnt FROM journal_entries je ${whereClause}`, queryParams),
        txn.query(
          `SELECT je.payload
           FROM journal_entries je
           ${whereClause}
           ORDER BY je.entry_date DESC, je.created_at DESC
           LIMIT $${limitParamIdx}`,
          [...queryParams, entriesLimit]
        ),
      ];

      if (accountCode) {
        const ledgerParams = [...queryParams, accountCode];
        const accCondition = `jl.account_code = $${ledgerParams.length}`;
        const ledgerWhere =
          conditions.length > 0
            ? `WHERE ${conditions.join(' AND ')} AND ${accCondition}`
            : `WHERE ${accCondition}`;
        queries.push(
          txn.query(
            `SELECT je.entry_number,
                    je.entry_date::text AS entry_date,
                    je.created_at,
                    je.reference_type,
                    je.reference_id,
                    je.description,
                    jl.debit,
                    jl.credit,
                    jl.memo
             FROM journal_lines jl
             INNER JOIN journal_entries je ON je.id = jl.entry_id
             ${ledgerWhere}
             ORDER BY je.entry_date ASC, je.created_at ASC, jl.id ASC`,
            ledgerParams
          )
        );
      }

      return queries;
    });

    const aggRows = Array.isArray(txResults[0]) ? (txResults[0] as any[]) : [];
    const entriesCount = Number((txResults[1] as any)?.[0]?.cnt) || 0;
    const recentEntries = mapPayloadRows<JournalEntry>(txResults[2]);

    const totals: AggregatedAccountTotal[] = aggRows.map((r) => ({
      accountCode: String(r.account_code || ''),
      debit: Number(r.total_debit) || 0,
      credit: Number(r.total_credit) || 0,
    }));

    const statements = buildStatementsFromAccountTotals(totals, entriesCount);

    let accountLedger: AccountingReportResult['accountLedger'];
    if (accountCode) {
      const rawLedgerRows = Array.isArray(txResults[3]) ? (txResults[3] as any[]) : [];
      accountLedger = {
        accountCode,
        accountName: getAccountNameAr(accountCode),
        lines: rawLedgerRows.map((r) => ({
          entryNumber: String(r.entry_number || ''),
          entryDate: String(r.entry_date || '').slice(0, 10),
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
          referenceType: String(r.reference_type || ''),
          referenceId: String(r.reference_id || ''),
          description: String(r.description || ''),
          debit: r2(Number(r.debit) || 0),
          credit: r2(Number(r.credit) || 0),
          ...(r.memo ? { memo: String(r.memo) } : {}),
        })),
      };
    }

    return {
      settings: configSlice.settings,
      statements,
      entries: recentEntries,
      ...(accountLedger ? { accountLedger } : {}),
    };
  });
}

/**
 * Direct Treasury + Full Supplier Payables Query (removed legacy LIMIT 500 cap on supplier_payments).
 */
export async function queryTreasuryDirect(): Promise<{
  transactions: TreasuryTransaction[];
  supplierPayments: SupplierPaymentRecord[];
  supplyInvoices: SupplyInvoice[];
  settings: StoreSettings;
}> {
  const pgUrl = getPostgresUrl();
  if (!pgUrl) {
    const db = await getDbAsync();
    return {
      transactions: db.treasuryTransactions || [],
      supplierPayments: db.supplierPayments || [],
      supplyInvoices: db.supplyInvoices || [],
      settings: db.settings,
    };
  }

  return withPostgresRetry('queryTreasuryDirect', async () => {
    const configSlice = await ensureConfigRowExists(pgUrl);
    const sql = neon(pgUrl);
    const [txRows, spRows, supRows] = await sql.transaction((txn) => [
      txn.query(`SELECT payload FROM treasury_transactions ORDER BY created_at DESC`),
      txn.query(`SELECT payload FROM supplier_payments ORDER BY created_at DESC`),
      txn.query(
        `SELECT payload FROM supply_invoices WHERE status = 'approved' ORDER BY created_at DESC`
      ),
    ]);

    return {
      transactions: mapPayloadRows<TreasuryTransaction>(txRows),
      supplierPayments: mapPayloadRows<SupplierPaymentRecord>(spRows),
      supplyInvoices: mapPayloadRows<SupplyInvoice>(supRows),
      settings: configSlice.settings,
    };
  });
}
