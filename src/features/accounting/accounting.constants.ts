import type React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Globe,
  Landmark,
  Layers,
  Receipt,
  RotateCcw,
  Scale,
  Store,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import type {
  AuditLogEntry,
  Category,
  Coupon,
  CustomExpenseCategory,
  InventoryAdjustment,
  Order,
  PartnerWithdrawal,
  PosExpense,
  PosReturnRecord,
  PosShift,
  Product,
  SupplyInvoice,
  SupplyReturnRecord,
  TreasuryTransaction,
  VipMember,
} from '@/types/store';
import { downloadCsvAsExcelXlsx } from '@/lib/excel-export';

export type AccountantReportSubTab =
  | 'daily_income'
  | 'executive_pnl'
  | 'pos_invoices'
  | 'online_orders'
  | 'treasury_ledgers'
  | 'suppliers_ledger'
  | 'shifts'
  | 'expenses'
  | 'margins'
  | 'supply'
  | 'audit_exceptions'
  | 'trial_balance_ledger'
  | 'returns_bestsellers'
  | 'channels';

export type AccountantReportView = 'hub' | AccountantReportSubTab;

export type AccountantDisplayMode = 'both' | 'cards' | 'table';
export type AccountantTableDensity = 'compact' | 'normal' | 'relaxed';

export interface AccountantIsolationPortalProps {
  products: Product[];
  categories?: Category[];
  orders: Order[];
  posShifts: PosShift[];
  posExpenses: PosExpense[];
  expenseCategories?: CustomExpenseCategory[];
  posReturns?: PosReturnRecord[];
  inventoryAdjustments?: InventoryAdjustment[];
  journalEntriesCount?: number;
  treasuryTransactions?: TreasuryTransaction[];
  supplyReturns?: SupplyReturnRecord[];
  coupons?: Coupon[];
  vipMembers: VipMember[];
  supplyInvoices?: SupplyInvoice[];
  partnerWithdrawals?: PartnerWithdrawal[];
  auditLogs?: AuditLogEntry[];
  adminToken?: string;
  settings?: any;
  canMutate?: boolean;
  onRefreshStore?: (opts?: { force?: boolean }) => void | Promise<void>;
  onExportCsv?: () => void;
  onExportOrdersCsv?: () => void;
  onOpenOrdersTab?: () => void;
  onOpenSupplyInvoicesTab?: () => void;
  onOpenOperationsTab?: () => void;
  onOpenProductsTab?: () => void;
}

export type ReportGroupId = 'sales' | 'treasury' | 'inventory' | 'advanced';

export interface ReportNavItem {
  id: AccountantReportSubTab;
  group: ReportGroupId;
  label: string;
  fullTitle: string;
  description: string;
  count?: number;
  liveMetricLabel?: string;
  liveMetricValue?: string;
  liveMetricTone?: 'neutral' | 'positive' | 'negative' | 'warning';
  supportsViewToggle?: boolean;
  supportsSearch?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

export const TABLE_PAGE_SIZE = 25;

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  raw_materials: 'خامات وتوريدات',
  packaging: 'أكياس وعبوات تغليف',
  utilities: 'كهرباء ومرافق وغاز',
  delivery_rider: 'طيارين وتوصيل طلبات',
  other: 'مصروفات تشغيلية أخرى',
};

export function resolveExpenseCategoryLabel(
  key: string,
  customCategories?: CustomExpenseCategory[]
): string {
  const matched = customCategories?.find((c) => c.key === key);
  if (matched?.label) return matched.label;
  return EXPENSE_CATEGORY_LABELS[key] || key;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cod: 'نقدي / كاش وعند الاستلام',
  cash: 'نقدي بالدرج',
  instapay: 'إنستا باي',
  vodafone_cash: 'فودافون كاش',
  vip_wallet: 'محفظة VIP',
  card: 'ماكينة فيزا الفرع',
  credit: 'بيع آجل (ذمم عملاء)',
  split: 'دفع مقسم متعدد',
};

export const VALID_SUBTABS: AccountantReportSubTab[] = [
  'daily_income',
  'executive_pnl',
  'pos_invoices',
  'online_orders',
  'treasury_ledgers',
  'suppliers_ledger',
  'shifts',
  'expenses',
  'margins',
  'supply',
  'audit_exceptions',
  'trial_balance_ledger',
  'returns_bestsellers',
  'channels',
];

export const REPORT_GROUPS: Array<{ id: ReportGroupId; title: string; subtitle: string }> = [
  {
    id: 'sales',
    title: 'المبيعات والدخل والأرباح',
    subtitle: 'الدخل اليومي، فواتير الكاشير والأونلاين، وقائمة الأرباح الصافية',
  },
  {
    id: 'treasury',
    title: 'الخزينة والقيود والورديات',
    subtitle: 'الأرصدة النقدية والإلكترونية، ميزان المراجعة وكارت الصنف، الورديات والمصروفات',
  },
  {
    id: 'inventory',
    title: 'المخزون والمشتريات والموردين',
    subtitle: 'تقييم المخزون والهوامش، فواتير ومرتجعات التوريد، ومستحقات الموردين',
  },
  {
    id: 'advanced',
    title: 'الرقابة والمرتجعات والأداء',
    subtitle: 'سجل التدقيق الأمني، استثناءات الكاشير، المرتجعات والأصناف الأكثر مبيعاً',
  },
];

export function getAdminAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  let token = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
  if (!token) {
    try {
      const parsed = JSON.parse(localStorage.getItem('nuts_admin_session') || '{}');
      if (parsed?.token) token = parsed.token;
    } catch {}
  }
  return token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {};
}

export function downloadBlobCsv(csvContent: string, filenamePrefix: string): void {
  downloadCsvAsExcelXlsx(
    csvContent,
    `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    'تقرير المحاسبة'
  );
}

export function printAccountantReportHtml(params: {
  storeName: string;
  fullTitle: string;
  periodScopeLabel: string;
  contentHtml: string;
}): void {
  if (typeof window === 'undefined') return;
  const printWin = window.open('', '_blank', 'width=1024,height=780');
  if (!printWin) return;
  const printedAt = new Date().toLocaleString('ar-EG');
  printWin.document.open();
  printWin.document.write(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${params.fullTitle} — ${params.storeName}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
      color: #231710;
      background: #fff;
      margin: 0;
      font-size: 11px;
      line-height: 1.5;
    }
    .print-header {
      border-bottom: 2px solid #231710;
      padding-bottom: 10px;
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .print-header h1 { margin: 0 0 3px 0; font-size: 16px; }
    .print-header p { margin: 0; color: #6B5A4E; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 10.5px; }
    th, td { border: 1px solid #DDD2C3; padding: 6px 8px; text-align: right; }
    th { background: #FAF6F0; font-weight: 700; }
    button, select, input, .no-print { display: none !important; }
    .grid { display: block !important; }
    .grid > * { margin-bottom: 10px; page-break-inside: avoid; }
  </style>
</head>
<body>
  <div class="print-header">
    <div>
      <h1>${params.storeName} — ${params.fullTitle}</h1>
      <p>نطاق الفترة: ${params.periodScopeLabel}</p>
    </div>
    <div style="text-align:left; font-size:10px; color:#6B5A4E;">
      تاريخ الطباعة: ${printedAt}
    </div>
  </div>
  ${params.contentHtml}
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };</script>
</body>
</html>`);
  printWin.document.close();
}

export function buildReportNavItems(counts: {
  dailyIncomeCount: number;
  posOrdersCount: number;
  onlineOrdersCount: number;
  shiftAuditsCount: number;
  expensesCount: number;
  marginsCount: number;
  supplyCount: number;
  returnsCount?: number;
  suppliersCount?: number;
  auditLogsCount?: number;
  adjustmentsCount?: number;
  journalEntriesCount?: number;
  metrics?: {
    todayRevenue?: string;
    posNetSales?: string;
    onlineRealizedSales?: string;
    netProfit?: string;
    netProfitPositive?: boolean;
    treasuryLiquidity?: string;
    expensesTotal?: string;
    inventoryCostValue?: string;
    netSupplyTotal?: string;
    supplierPayables?: string;
    returnsTotal?: string;
  };
}): ReportNavItem[] {
  const m = counts.metrics || {};
  // Clean, Simple, Automatic Core Reports (25% Partner Distribution Report permanently removed)
  return [
    {
      id: 'daily_income',
      group: 'sales',
      label: 'تقرير الدخل اليومي',
      fullTitle: 'تقرير الدخل اليومي والسيولة',
      description: 'رصد المبيعات والتكاليف والمصروفات وتسويات الجرد وصافي الدخل يوماً بيوم تلقائياً',
      count: counts.dailyIncomeCount,
      liveMetricLabel: 'مبيعات اليوم',
      liveMetricValue: m.todayRevenue,
      liveMetricTone: 'positive',
      supportsViewToggle: true,
      supportsSearch: true,
      icon: Calendar,
    },
    {
      id: 'pos_invoices',
      group: 'sales',
      label: 'تقرير فواتير الكاشير',
      fullTitle: 'تقرير فواتير الكاشير (مبيعات الفرع)',
      description: 'ملخص وسجل جميع فواتير الكاشير مقسمة حسب الدفع والخصومات والمرتجعات',
      count: counts.posOrdersCount,
      liveMetricLabel: 'صافي الكاشير',
      liveMetricValue: m.posNetSales,
      liveMetricTone: 'neutral',
      icon: Scale,
    },
    {
      id: 'online_orders',
      group: 'sales',
      label: 'تقرير الطلبات الأونلاين',
      fullTitle: 'تقرير الطلبات والفواتير الأونلاين',
      description: 'متابعة طلبات المتجر الإلكتروني حسب الحالة والشحن والإيرادات المحققة بالتسليم',
      count: counts.onlineOrdersCount,
      liveMetricLabel: 'المسلّم فعلياً',
      liveMetricValue: m.onlineRealizedSales,
      liveMetricTone: 'neutral',
      icon: Globe,
    },
    {
      id: 'executive_pnl',
      group: 'sales',
      label: 'تقرير الأرباح',
      fullTitle: 'تقرير الأرباح وقائمة الدخل',
      description: 'إجمالي المبيعات ناقص تكلفة البضاعة والمصروفات وفروق الجرد لحساب صافي الربح بدقة',
      liveMetricLabel: 'صافي الربح',
      liveMetricValue: m.netProfit,
      liveMetricTone: m.netProfitPositive === false ? 'negative' : 'positive',
      icon: TrendingUp,
    },
    {
      id: 'treasury_ledgers',
      group: 'treasury',
      label: 'تقرير الخزينة',
      fullTitle: 'تقرير الخزينة والحسابات النقدية',
      description: 'حركة الوارد والمنصرف والأرصدة المتاحة بالخزينة والمحافظ الإلكترونية والذمم',
      liveMetricLabel: 'السيولة المتاحة',
      liveMetricValue: m.treasuryLiquidity,
      liveMetricTone: 'positive',
      icon: Landmark,
    },
    {
      id: 'trial_balance_ledger',
      group: 'treasury',
      label: 'ميزان المراجعة وكارت الصنف',
      fullTitle: 'ميزان المراجعة وكارت الصنف',
      description: '',
      count: counts.journalEntriesCount,
      liveMetricLabel: 'تحديث SQL مباشر',
      liveMetricValue: 'متوازن ١٠٠٪',
      liveMetricTone: 'positive',
      icon: BookOpen,
    },
    {
      id: 'shifts',
      group: 'treasury',
      label: 'تقرير الورديات',
      fullTitle: 'تقرير الورديات ومطابقة الدرج',
      description: 'مراجعة إغلاق الورديات، المتوقع مقابل الفعلي، وأي عجز أو فائض',
      count: counts.shiftAuditsCount,
      liveMetricLabel: 'الورديات المسجلة',
      liveMetricValue: `${counts.shiftAuditsCount} وردية`,
      liveMetricTone: 'neutral',
      supportsViewToggle: true,
      supportsSearch: true,
      icon: Store,
    },
    {
      id: 'expenses',
      group: 'treasury',
      label: 'تقرير المصروفات',
      fullTitle: 'تقرير المصروفات التشغيلية',
      description: 'متابعة جميع المصروفات اليومية والشهرية مصنفة حسب البند',
      count: counts.expensesCount,
      liveMetricLabel: 'إجمالي المصروفات',
      liveMetricValue: m.expensesTotal,
      liveMetricTone: 'warning',
      supportsViewToggle: true,
      supportsSearch: true,
      icon: Wallet,
    },
    {
      id: 'margins',
      group: 'inventory',
      label: 'تقرير المخزون',
      fullTitle: 'تقرير المخزون وتقييم وربحية الأصناف',
      description: 'الكميات المتوفرة وقيمة المخزون بالتكلفة وسعر البيع وهامش الربح وحركات الجرد',
      count: counts.marginsCount,
      liveMetricLabel: 'رأس مال المخزون',
      liveMetricValue: m.inventoryCostValue,
      liveMetricTone: 'neutral',
      supportsViewToggle: true,
      supportsSearch: true,
      icon: Layers,
    },
    {
      id: 'supply',
      group: 'inventory',
      label: 'تقرير المشتريات',
      fullTitle: 'تقرير المشتريات وفواتير ومرتجعات التوريد',
      description: 'سجل فواتير الشراء والتوريد ومرتجعات الموردين وصافي المشتريات وحالة السداد',
      count: counts.supplyCount,
      liveMetricLabel: 'صافي المشتريات',
      liveMetricValue: m.netSupplyTotal,
      liveMetricTone: 'neutral',
      supportsViewToggle: true,
      supportsSearch: true,
      icon: Truck,
    },
    {
      id: 'suppliers_ledger',
      group: 'inventory',
      label: 'تقرير الموردين',
      fullTitle: 'تقرير الموردين والأرصدة المستحقة',
      description: 'إجمالي المشتريات والمدفوعات والمرتجعات والرصيد المتبقي لكل مورد تلقائياً',
      count: counts.suppliersCount,
      liveMetricLabel: 'مستحق للموردين',
      liveMetricValue: m.supplierPayables,
      liveMetricTone: 'warning',
      icon: Receipt,
    },
    {
      id: 'audit_exceptions',
      group: 'advanced',
      label: 'سجل الرقابة',
      fullTitle: 'سجل الرقابة الأمني واستثناءات الكاشير',
      description: 'توثيق فوري لعمليات الفواتير والجرد والتوريد والمرتجعات وتعديلات المخزون والأسعار',
      count: counts.auditLogsCount,
      liveMetricLabel: 'حركات موثّقة',
      liveMetricValue: counts.auditLogsCount !== undefined ? `${counts.auditLogsCount} حركة` : 'مباشر',
      liveMetricTone: 'neutral',
      icon: AlertTriangle,
    },
    {
      id: 'returns_bestsellers',
      group: 'advanced',
      label: 'المرتجعات والأكثر مبيعاً',
      fullTitle: 'تقرير المرتجعات والأصناف الأكثر مبيعاً',
      description: 'أعلى الأصناف مبيعاً وسجل مرتجعات المبيعات والتوريد بأسبابها لسرعة اتخاذ القرار',
      count: counts.returnsCount,
      liveMetricLabel: 'إجمالي المرتجعات',
      liveMetricValue: m.returnsTotal,
      liveMetricTone: 'negative',
      icon: RotateCcw,
    },
  ];
}
