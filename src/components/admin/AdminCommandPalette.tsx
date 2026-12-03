'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  ArrowLeft,
  Package,
  ShoppingBag,
  Calculator,
  LayoutDashboard,
  Command,
} from 'lucide-react';
import type { Order, Product } from '@/types/store';
import { productMatchesBarcodeQuery } from '@/lib/pricing';

export interface CommandPaletteNavItem {
  id: string;
  label: string;
  groupLabel?: string;
}

interface AdminCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  navItems: CommandPaletteNavItem[];
  orders: Order[];
  products: Product[];
  currencySymbol: string;
  canAccessAccounting: boolean;
  onSelectTab: (tabId: string, extra?: Record<string, string | null>) => void;
  onSelectOrder: (order: Order) => void;
  onSelectProduct: (product: Product) => void;
}

const ACCOUNTING_SHORTCUTS: Array<{ subtab: string; label: string; keywords: string }> = [
  { subtab: 'trial_balance_ledger', label: 'ميزان المراجعة والقيود وكارت الصنف', keywords: 'ميزان مراجعة قيد يومية قيود يدوي ميزانية كارت صنف ledger' },
  { subtab: 'treasury_ledgers', label: 'تقرير الخزينة والمطابقة المالية', keywords: 'خزينة نقدية انستاباي فودافون كاش بنك سحب ايداع treasury' },
  { subtab: 'executive_pnl', label: 'قائمة الدخل والأرباح (P&L)', keywords: 'ارباح دخل صافي مالي pnl' },
  { subtab: 'daily_income', label: 'تقرير الدخل اليومي', keywords: 'يومي مبيعات اليوم دخل' },
  { subtab: 'shifts', label: 'تدقيق الورديات وعجز الدرج', keywords: 'ورديات درج كاشير عجز فائض' },
  { subtab: 'expenses', label: 'دفتر المصروفات اليومية', keywords: 'مصروفات نثريات ايجار كهرباء' },
  { subtab: 'supply', label: 'فواتير التوريد والذمم', keywords: 'توريد موردين مشتريات ذمم' },
  { subtab: 'margins', label: 'هوامش الربح ونواقص المخزون', keywords: 'هامش ربح نواقص مخزون تكلفة' },
  { subtab: 'audit_exceptions', label: 'سجل المراجعة والرقابة', keywords: 'مراجعة رقابة سجل audit' },
];

export default function AdminCommandPalette({
  open,
  onClose,
  navItems,
  orders,
  products,
  currencySymbol,
  canAccessAccounting,
  onSelectTab,
  onSelectOrder,
  onSelectProduct,
}: AdminCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const q = query.trim().toLowerCase();

  const matchingTabs = useMemo(() => {
    if (!q) return navItems.slice(0, 6);
    return navItems.filter((n) => n.label.toLowerCase().includes(q)).slice(0, 6);
  }, [navItems, q]);

  const matchingReports = useMemo(() => {
    if (!canAccessAccounting) return [];
    if (!q) return ACCOUNTING_SHORTCUTS.slice(0, 4);
    return ACCOUNTING_SHORTCUTS.filter(
      (r) => r.label.toLowerCase().includes(q) || r.keywords.toLowerCase().includes(q)
    ).slice(0, 5);
  }, [canAccessAccounting, q]);

  const matchingOrders = useMemo(() => {
    if (!q) return orders.slice(0, 4);
    return orders
      .filter((o) => {
        const hay = `${o.orderNumber} ${o.customerName} ${o.customerPhone || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 5);
  }, [orders, q]);

  const matchingProducts = useMemo(() => {
    if (!q) return [];
    return products
      .filter((p) => {
        const hay = `${p.name} ${p.slug || ''}`.toLowerCase();
        return hay.includes(q) || productMatchesBarcodeQuery(p, q);
      })
      .slice(0, 5);
  }, [products, q]);

  if (!open) return null;

  const hasResults =
    matchingTabs.length > 0 ||
    matchingReports.length > 0 ||
    matchingOrders.length > 0 ||
    matchingProducts.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="البحث والأوامر السريعة"
      className="fixed inset-0 z-[80] bg-slate-900/50 backdrop-blur-[2px] flex items-start justify-center pt-[10vh] px-3 sm:px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 bg-slate-50">
          <Search className="w-4 h-4 text-blue-700 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (matchingTabs.length > 0) {
                onSelectTab(matchingTabs[0].id);
                onClose();
              } else if (matchingReports.length > 0) {
                onSelectTab('accounting_portal', { subtab: matchingReports[0].subtab });
                onClose();
              } else if (matchingOrders.length > 0) {
                onSelectOrder(matchingOrders[0]);
                onClose();
              } else if (matchingProducts.length > 0) {
                onSelectProduct(matchingProducts[0]);
                onClose();
              }
            }}
            placeholder="ابحث عن شاشة، رقم فاتورة، عميل، منتج، أو تقرير مالي..."
            className="flex-1 bg-transparent border-0 text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none !border-none !shadow-none"
          />
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono font-bold text-slate-500 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
            ESC
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto divide-y divide-slate-100">
          {!hasResults && (
            <div className="p-8 text-center text-xs font-bold text-slate-500">
              لا توجد نتائج مطابقة لـ «{query}»
            </div>
          )}

          {matchingTabs.length > 0 && (
            <div className="p-2.5 space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-extrabold text-slate-400 flex items-center gap-1.5">
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>الشاشات والأقسام</span>
              </div>
              {matchingTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-blue-50 text-slate-800 hover:text-blue-700 text-xs font-bold transition cursor-pointer text-right"
                >
                  <span>{item.label}</span>
                  <ArrowLeft className="w-3.5 h-3.5 opacity-60 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {matchingReports.length > 0 && (
            <div className="p-2.5 space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-extrabold text-slate-400 flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5" />
                <span>التقارير المالية والمحاسبية</span>
              </div>
              {matchingReports.map((rep) => (
                <button
                  key={rep.subtab}
                  type="button"
                  onClick={() => {
                    onSelectTab('accounting_portal', { subtab: rep.subtab });
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-blue-50 text-slate-800 hover:text-blue-700 text-xs font-bold transition cursor-pointer text-right"
                >
                  <span>{rep.label}</span>
                  <ArrowLeft className="w-3.5 h-3.5 opacity-60 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {matchingOrders.length > 0 && (
            <div className="p-2.5 space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-extrabold text-slate-400 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" />
                <span>الطلبات والفواتير</span>
              </div>
              {matchingOrders.map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => {
                    onSelectOrder(ord);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-blue-50 text-slate-800 hover:text-blue-700 text-xs font-bold transition cursor-pointer text-right"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-blue-700">#{ord.orderNumber}</span>
                    <span className="truncate">{ord.customerName}</span>
                  </div>
                  <span className="tabular-nums text-slate-600 shrink-0">
                    {ord.total} {currencySymbol}
                  </span>
                </button>
              ))}
            </div>
          )}

          {matchingProducts.length > 0 && (
            <div className="p-2.5 space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-extrabold text-slate-400 flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>المنتجات والأصناف</span>
              </div>
              {matchingProducts.map((prod) => (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => {
                    onSelectProduct(prod);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-blue-50 text-slate-800 hover:text-blue-700 text-xs font-bold transition cursor-pointer text-right"
                >
                  <span className="truncate">{prod.name}</span>
                  <span className="text-[11px] tabular-nums text-slate-500 shrink-0">
                    رصيد: {prod.stockKg ?? 0}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <Command className="w-3.5 h-3.5" />
            <span>اختصار سريع من أي مكان: Ctrl + K</span>
          </span>
          <span>تنقل فوري بدون مغادرة العمل</span>
        </div>
      </div>
    </div>
  );
}
