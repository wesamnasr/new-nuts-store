import type { PosExpense, PosShift } from '@/types/store';

export type ShiftWorkspaceTab = 'drawer_ops' | 'close_shift' | 'open_shift' | 'history';

export type ShiftPeriodLabel = 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل';

export const SHIFT_PERIOD_OPTIONS: ShiftPeriodLabel[] = [
  'الوردية الصباحية',
  'الوردية المسائية',
  'وردية اليوم الكامل',
];

export const BANKNOTE_DENOMINATIONS = [200, 100, 50, 20, 10, 5, 1] as const;

export const QUICK_EXPENSE_PRESETS: Array<{ label: string; category: string }> = [
  { label: 'أكياس وتغليف', category: 'packaging' },
  { label: 'ثلج وحليب للبار', category: 'raw_materials' },
  { label: 'شاي وضيافة', category: 'other' },
  { label: 'نظافة ومستلزمات', category: 'utilities' },
];

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  packaging: 'أكياس وتغليف واستيكرات',
  raw_materials: 'خامات ومستلزمات بار القهوة',
  delivery_rider: 'حساب طيار دليفري',
  utilities: 'كهرباء / مياه / نظافة',
  other: 'مصروفات نثرية أخرى',
};

export function defaultShiftPeriodByHour(): ShiftPeriodLabel {
  const hour = new Date().getHours();
  return hour >= 15 ? 'الوردية المسائية' : 'الوردية الصباحية';
}

/**
 * Deduplicates accidental consecutive repeated words in display names
 * (e.g. "إدارة إدارة المتجر (المدير العام)" -> "إدارة المتجر (المدير العام)").
 */
export function formatCleanStaffName(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'الموظف الحالي';
  const parts = trimmed.split(/\s+/);
  const deduped: string[] = [];
  for (const word of parts) {
    if (deduped.length === 0 || deduped[deduped.length - 1] !== word) {
      deduped.push(word);
    }
  }
  return deduped.join(' ');
}

/**
 * Filters petty cash expenses belonging to the currently open shift.
 * Falls back to timestamp comparison (>= shift.openedAt) for legacy/offline entries without shiftId.
 */
export function filterCurrentShiftExpenses(
  expenses: PosExpense[],
  activeShift: PosShift | null
): PosExpense[] {
  if (!activeShift) return [];
  const openedMs = activeShift.openedAt ? new Date(activeShift.openedAt).getTime() : 0;
  return expenses.filter((exp) => {
    if (exp.shiftId) return exp.shiftId === activeShift.id;
    if (openedMs > 0 && exp.createdAt) {
      const expMs = new Date(exp.createdAt).getTime();
      if (Number.isFinite(expMs)) return expMs >= openedMs;
    }
    return false;
  });
}

export function formatMoneyEgp(amount: number | undefined | null): string {
  const val = Math.round((Number(amount) || 0) * 100) / 100;
  return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
