'use client';

import React from 'react';
import { Database } from 'lucide-react';
import type { DbHealthInfo } from './access.constants';

interface SystemHealthViewProps {
  dbHealth: DbHealthInfo | null;
  staffCount: number;
}

export default function SystemHealthView({ dbHealth, staffCount }: SystemHealthViewProps) {
  return (
    <div className="space-y-4 tabular-nums">
      <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden bg-white">
        <div className="px-4 py-3 bg-[#FAF6F0] border-b border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#9A6836]" />
            <span className="text-xs sm:text-sm font-black text-[#231710]">
              محرك قاعدة البيانات والمزامنة
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
              dbHealth?.connected !== false
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                dbHealth?.connected !== false ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            />
            {dbHealth?.engine === 'supabase_postgres'
              ? 'قاعدة بيانات سحابية متصلة (Supabase)'
              : dbHealth?.engine === 'standard_postgres'
                ? 'قاعدة بيانات بوستجريس متصلة'
                : dbHealth?.engine === 'neon_postgres'
                  ? 'قاعدة بيانات سحابية متصلة (Neon)'
                  : dbHealth?.engine === 'sqlite_local_wal'
                    ? 'قاعدة بيانات محلية مؤمّنة (SQLite WAL)'
                    : 'تخزين محلي مؤمّن'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#E8E0D5]">
          {[
            {
              key: 'staff_accounts',
              label: 'حسابات الطاقم',
              val: dbHealth?.counts?.staff_accounts ?? staffCount,
            },
            {
              key: 'products',
              label: 'الأصناف',
              val: dbHealth?.counts?.products ?? 0,
            },
            {
              key: 'orders',
              label: 'الطلبات والفواتير',
              val: dbHealth?.counts?.orders ?? 0,
            },
            {
              key: 'pos_shifts',
              label: 'ورديات الكاشير',
              val: dbHealth?.counts?.pos_shifts ?? 0,
            },
            {
              key: 'supply_invoices',
              label: 'فواتير التوريد',
              val: dbHealth?.counts?.supply_invoices ?? 0,
            },
            {
              key: 'vip_members',
              label: 'أعضاء VIP',
              val: dbHealth?.counts?.vip_members ?? 0,
            },
          ].map((stat) => (
            <div key={stat.key} className="p-3.5 text-center space-y-0.5">
              <div className="text-lg font-black text-[#231710]">
                {(stat.val ?? 0).toLocaleString('en-US')}
              </div>
              <div className="text-[11px] font-bold text-[#6B5A4E]">{stat.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[#E8E0D5] p-4 bg-[#FAF6F0]/40 space-y-2 text-xs">
        <div className="font-black text-[#231710]">بروتوكولات الأمان النشطة</div>
        <ul className="space-y-1.5 text-[#6B5A4E]">
          <li>• تشفير كلمات المرور بتشفير غير قابل للعكس مع مقارنة زمنية ثابتة لمنع التخمين.</li>
          <li>
            • دعم كامل للأدوار الديناميكية المخصصة مع تطبيق لحظي على قوائم وجلسات المستخدمين.
          </li>
          <li>• حماية الحسابات التأسيسية ومنع تعطيل آخر مدير عام نشط في النظام.</li>
        </ul>
      </div>
    </div>
  );
}
