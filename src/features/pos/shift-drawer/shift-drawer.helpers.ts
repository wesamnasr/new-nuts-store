import type { PosExpense, PosShift } from '@/types/store';

export type ShiftWorkspaceTab =
  | 'drawer_ops'
  | 'close_shift'
  | 'handover'
  | 'open_shift'
  | 'history';

export type ShiftPeriodLabel = 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل';

export const SHIFT_PERIOD_OPTIONS: ShiftPeriodLabel[] = [
  'الوردية الصباحية',
  'الوردية المسائية',
  'وردية اليوم الكامل',
];

export const BANKNOTE_DENOMINATIONS = [200, 100, 50, 20, 10, 5, 1, 0.5] as const;

export const FLOAT_QUICK_PRESETS = [0, 200, 300, 500, 1000] as const;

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

export function formatElapsedShiftDuration(openedAtIso?: string): string {
  if (!openedAtIso) return '';
  const diffMs = Date.now() - new Date(openedAtIso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'أقل من دقيقة';
  const totalMins = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours === 0) return `${mins} دقيقة`;
  if (mins === 0) return `${hours} ساعة`;
  return `${hours} س و ${mins} د`;
}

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
