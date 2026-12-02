'use client';

import React, { useMemo } from 'react';
import { BarChart3, Store, Globe, Award } from 'lucide-react';
import type { Order } from '@/types/store';

interface AdminOverviewChartsProps {
  orders: Order[];
  currencySymbol: string;
}

export default function AdminOverviewCharts({
  orders,
  currencySymbol,
}: AdminOverviewChartsProps) {
  const validOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.status !== 'cancelled' && (o.status as string) !== 'returned'
      ),
    [orders]
  );

  // 1. Last 7 Days Daily Revenue Bar Chart
  const dailySeries = useMemo(() => {
    const today = new Date();
    const buckets: Array<{
      dateKey: string;
      dayLabel: string;
      revenue: number;
      count: number;
    }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dateKey = d.toISOString().slice(0, 10);
      const dayLabel = d.toLocaleDateString('ar-EG', { weekday: 'short' });
      buckets.push({ dateKey, dayLabel, revenue: 0, count: 0 });
    }
    const map = new Map(buckets.map((b) => [b.dateKey, b]));
    for (const o of validOrders) {
      const rawDate = o.createdAt || '';
      const key = rawDate.slice(0, 10);
      const bucket = map.get(key);
      if (bucket) {
        bucket.revenue += Number(o.total) || 0;
        bucket.count += 1;
      }
    }
    return buckets;
  }, [validOrders]);

  const maxDailyRev = useMemo(
    () => Math.max(1, ...dailySeries.map((d) => d.revenue)),
    [dailySeries]
  );

  // 2. POS vs Online Revenue Split
  const channelSplit = useMemo(() => {
    let posRev = 0;
    let posCount = 0;
    let onlineRev = 0;
    let onlineCount = 0;
    for (const o of validOrders) {
      const isPos = o.orderSource === 'pos';
      if (isPos) {
        posRev += Number(o.total) || 0;
        posCount += 1;
      } else {
        onlineRev += Number(o.total) || 0;
        onlineCount += 1;
      }
    }
    const total = posRev + onlineRev;
    return {
      posRev,
      posCount,
      onlineRev,
      onlineCount,
      posPct: total > 0 ? Math.round((posRev / total) * 100) : 0,
      onlinePct: total > 0 ? Math.round((onlineRev / total) * 100) : 0,
    };
  }, [validOrders]);

  // 3. Top 5 Best-Selling Products by Revenue
  const topProducts = useMemo(() => {
    const totals = new Map<string, { name: string; revenue: number; qty: number }>();
    for (const o of validOrders) {
      for (const item of o.items || []) {
        const name = item.productName || 'صنف';
        const cur = totals.get(name) || { name, revenue: 0, qty: 0 };
        cur.revenue += (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
        cur.qty += Number(item.quantity) || 1;
        totals.set(name, cur);
      }
    }
    return Array.from(totals.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [validOrders]);

  const maxProdRev = Math.max(1, ...(topProducts.map((p) => p.revenue) || [1]));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 7-Day Revenue Bar Chart (7 cols) */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-cairo text-sm font-extrabold text-slate-900">
                مبيعات آخر ٧ أيام
              </h3>
              <p className="text-[11px] text-slate-500">
                إجمالي المبيعات المؤكدة (كاشير + أونلاين)
              </p>
            </div>
          </div>
          <span className="text-xs font-extrabold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg tabular-nums">
            {dailySeries.reduce((s, d) => s + d.revenue, 0).toLocaleString('ar-EG')}{' '}
            {currencySymbol}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2 items-end h-40 pt-4 px-1">
          {dailySeries.map((day) => {
            const pct = Math.max(6, Math.round((day.revenue / maxDailyRev) * 100));
            return (
              <div
                key={day.dateKey}
                className="flex flex-col items-center justify-end h-full gap-1.5 group"
                title={`${day.dateKey}: ${day.revenue.toLocaleString('ar-EG')} ${currencySymbol} (${day.count} فاتورة)`}
              >
                <span className="text-[10px] font-bold text-slate-600 tabular-nums truncate max-w-full">
                  {day.revenue > 0 ? Math.round(day.revenue).toLocaleString('en-US') : '0'}
                </span>
                <div className="w-full flex-1 flex items-end justify-center bg-slate-50 rounded-t-lg overflow-hidden border border-slate-100">
                  <div
                    className={`w-full rounded-t-md transition-all duration-300 ${
                      day.revenue > 0
                        ? 'bg-gradient-to-t from-blue-700 to-blue-500 group-hover:from-blue-800 group-hover:to-blue-600'
                        : 'bg-slate-200'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className="text-[11px] font-bold text-slate-700">{day.dayLabel}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Channel Split + Top 5 Products (5 cols) */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-xs">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-900">
            <span>توزيع القنوات (كاشير مقابل أونلاين)</span>
          </div>
          <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex">
            <div
              className="h-full bg-blue-700 transition-all duration-300"
              style={{ width: `${channelSplit.posPct}%` }}
              title={`كاشير الفرع: ${channelSplit.posPct}%`}
            />
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${channelSplit.onlinePct}%` }}
              title={`المتجر الأونلاين: ${channelSplit.onlinePct}%`}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-700">
                <Store className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span>كاشير ({channelSplit.posPct}%)</span>
              </div>
              <span className="font-extrabold text-slate-900">
                {channelSplit.posRev.toLocaleString('en-US')}
              </span>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-700">
                <Globe className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>أونلاين ({channelSplit.onlinePct}%)</span>
              </div>
              <span className="font-extrabold text-slate-900">
                {channelSplit.onlineRev.toLocaleString('en-US')}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
            <Award className="w-3.5 h-3.5 text-blue-700" />
            <span>أعلى ٥ أصناف مبيعاً</span>
          </div>
          {topProducts.length === 0 ? (
            <div className="text-xs text-slate-400 py-2">لا توجد مبيعات كافية في الفترة المختارة</div>
          ) : (
            <div className="space-y-2">
              {topProducts.map((item) => {
                const widthPct = Math.max(8, Math.round((item.revenue / maxProdRev) * 100));
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-800 truncate">{item.name}</span>
                      <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                        {Math.round(item.revenue).toLocaleString('en-US')} {currencySymbol}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
