'use client';

import React from 'react';
import { Lock, Plus, ShieldCheck, Unlock } from 'lucide-react';
import type { Order, TreasuryAccountId, VipMember } from '@/types/store';
import { TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { ACCOUNT_ORDER } from './treasury.constants';

interface CreditReceivablesTabProps {
  readOnly: boolean;
  enableCreditSales: boolean;
  creditSalesRequireApproval: boolean;
  togglingCreditLock: boolean;
  onToggleMasterCredit: (nextEnable: boolean, nextRequireApproval?: boolean) => void;
  custPhone: string;
  setCustPhone: (v: string) => void;
  custName: string;
  setCustName: (v: string) => void;
  custLimit: string;
  setCustLimit: (v: string) => void;
  custAllow: boolean;
  setCustAllow: (v: boolean) => void;
  savingCustomerCredit: boolean;
  onSaveCustomerCredit: (e: React.FormEvent) => void;
  collectingCustomer: VipMember | null;
  setCollectingCustomer: (m: VipMember | null) => void;
  collectAmount: string;
  setCollectAmount: (v: string) => void;
  collectAccount: TreasuryAccountId;
  setCollectAccount: (a: TreasuryAccountId) => void;
  collectNotes: string;
  setCollectNotes: (v: string) => void;
  submittingCollect: boolean;
  onCollectDebtSubmit: (e: React.FormEvent) => void;
  creditCustomers: VipMember[];
  creditOrders: Order[];
}

export default function CreditReceivablesTab({
  readOnly,
  enableCreditSales,
  creditSalesRequireApproval,
  togglingCreditLock,
  onToggleMasterCredit,
  custPhone,
  setCustPhone,
  custName,
  setCustName,
  custLimit,
  setCustLimit,
  custAllow,
  setCustAllow,
  savingCustomerCredit,
  onSaveCustomerCredit,
  collectingCustomer,
  setCollectingCustomer,
  collectAmount,
  setCollectAmount,
  collectAccount,
  setCollectAccount,
  collectNotes,
  setCollectNotes,
  submittingCollect,
  onCollectDebtSubmit,
  creditCustomers,
  creditOrders,
}: CreditReceivablesTabProps) {
  return (
    <div className="space-y-4">
      {/* Master Lock Banner */}
      <div
        className={`p-4 sm:p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-4 ${
          enableCreditSales
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-amber-50/70 border-amber-200'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              enableCreditSales ? 'bg-emerald-600 text-white' : 'bg-amber-600 text-white'
            }`}
          >
            {enableCreditSales ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <div className="text-sm font-black text-[#231710]">
              مفتاح التحكم الرئيسي في البيع الآجل بالكاشير:{' '}
              <span className={enableCreditSales ? 'text-emerald-800' : 'text-amber-900'}>
                {enableCreditSales ? 'مفعل ومسموح حالياً' : 'مقفل وموقوف تماماً'}
              </span>
            </div>
            <p className="text-xs text-[#6B5A4E] mt-0.5">
              عند إيقاف هذا المفتاح يختفي ويرفض خيار البيع الآجل من جميع شاشات الكاشير فوراً، وعند
              تفعيله يلتزم بالسقف الائتماني المحدد لكل عميل.
            </p>
          </div>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-bold text-[#231710] bg-white px-3 py-2 rounded-xl border border-[#E8E0D5] cursor-pointer">
              <input
                type="checkbox"
                checked={creditSalesRequireApproval}
                onChange={(e) => onToggleMasterCredit(enableCreditSales, e.target.checked)}
              />
              <span>للعملاء المعتمدين مسبقاً فقط</span>
            </label>

            <button
              type="button"
              disabled={togglingCreditLock}
              onClick={() => onToggleMasterCredit(!enableCreditSales)}
              className={`px-4 py-2 rounded-xl text-xs font-black text-white transition cursor-pointer disabled:opacity-50 ${
                enableCreditSales
                  ? 'bg-rose-700 hover:bg-rose-600'
                  : 'bg-emerald-700 hover:bg-emerald-600'
              }`}
            >
              {enableCreditSales ? 'قفل وإيقاف البيع الآجل فوراً' : 'تفعيل البيع الآجل بالكاشير'}
            </button>
          </div>
        )}
      </div>

      {/* Admin Form: Approve / Set Credit Limit for Customer */}
      {!readOnly && (
        <form
          onSubmit={onSaveCustomerCredit}
          className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E8E0D5] space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-black text-[#231710]">
            <ShieldCheck className="w-4 h-4 text-[#9A6836]" />
            <span>اعتماد عميل للبيع الآجل أو تعديل سقف المديونية المسموح</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">
                رقم موبايل العميل (مصري)
              </label>
              <input
                type="tel"
                required
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                placeholder="010XXXXXXXX"
                className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">
                اسم العميل / التاجر
              </label>
              <input
                type="text"
                required
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                placeholder="مثال: كافيه النيل / أ. محمود"
                className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5A4E] mb-1">
                الحد الائتماني الأقصى (ج.م)
              </label>
              <input
                type="number"
                min="0"
                step="50"
                required
                value={custLimit}
                onChange={(e) => setCustLimit(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs font-black"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#231710]">
                <input
                  type="checkbox"
                  checked={custAllow}
                  onChange={(e) => setCustAllow(e.target.checked)}
                />
                <span>معتمد</span>
              </label>
              <button
                type="submit"
                disabled={savingCustomerCredit}
                className="flex-1 px-4 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>حفظ الاعتماد</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Collect Debt Inline Form */}
      {!readOnly && collectingCustomer && (
        <form
          onSubmit={onCollectDebtSubmit}
          className="bg-emerald-50/70 rounded-2xl p-4 border border-emerald-200 space-y-3"
        >
          <div className="text-xs font-black text-emerald-950">
            تحصيل سداد مديونية من العميل:{' '}
            {collectingCustomer.customerName || collectingCustomer.name} ({collectingCustomer.phone}
            ) — المديونية الحالية:{' '}
            {(
              collectingCustomer.creditBalanceDue ??
              collectingCustomer.creditBalance ??
              0
            ).toLocaleString('ar-EG')}{' '}
            ج.م
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="number"
              min="1"
              max={
                collectingCustomer.creditBalanceDue ??
                collectingCustomer.creditBalance ??
                undefined
              }
              step="0.5"
              required
              value={collectAmount}
              onChange={(e) => setCollectAmount(e.target.value)}
              placeholder="المبلغ المحصل (ج.م)"
              className="bg-white px-3 py-2 rounded-xl border border-emerald-300 text-xs font-black"
            />
            <select
              value={collectAccount}
              onChange={(e) => setCollectAccount(e.target.value as TreasuryAccountId)}
              className="bg-white px-3 py-2 rounded-xl border border-emerald-300 text-xs font-bold"
            >
              {ACCOUNT_ORDER.map((k) => (
                <option key={k} value={k}>
                  إيداع في: {TREASURY_ACCOUNT_META[k].label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={collectNotes}
              onChange={(e) => setCollectNotes(e.target.value)}
              placeholder="ملاحظات التحصيل..."
              className="bg-white px-3 py-2 rounded-xl border border-emerald-300 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCollectingCustomer(null)}
              className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-bold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submittingCollect}
              className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold"
            >
              {submittingCollect ? 'جاري التحصيل...' : 'تأكيد التحصيل وإيداع الخزينة'}
            </button>
          </div>
        </form>
      )}

      {/* Customers Credit Table */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
        <div className="p-4 border-b border-[#E8E0D5] flex items-center justify-between">
          <span className="text-xs font-black text-[#231710]">
            سجل العملاء المعتمدين والذمم المدينة ({creditCustomers.length} عميل) — فواتير آجلة (
            {creditOrders.length})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#FAF6F0] text-[#6B5A4E] font-bold border-b border-[#E8E0D5]">
              <tr>
                <th className="p-3">العميل</th>
                <th className="p-3">الهاتف</th>
                <th className="p-3">حالة الاعتماد</th>
                <th className="p-3">الحد الائتماني</th>
                <th className="p-3">المديونية القائمة</th>
                {!readOnly && <th className="p-3">إجراء</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2ECE2]">
              {creditCustomers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-[#6B5A4E] font-bold">
                    لا يوجد عملاء مسجلون بعد
                  </td>
                </tr>
              ) : (
                creditCustomers.map((m) => {
                  const debt = m.creditBalanceDue ?? m.creditBalance ?? 0;
                  return (
                    <tr key={m.phone} className="hover:bg-[#FAF6F0]/50">
                      <td className="p-3 font-bold text-[#231710]">
                        {m.customerName || m.name || 'عميل'}
                      </td>
                      <td className="p-3 font-mono font-bold">{m.phone}</td>
                      <td className="p-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            m.allowCredit
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {m.allowCredit ? 'معتمد للآجل ✓' : 'نقدي فقط'}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-bold">
                        {(m.creditLimit || 0).toLocaleString('ar-EG')} ج.م
                      </td>
                      <td
                        className={`p-3 font-mono font-black ${
                          debt > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {debt.toLocaleString('ar-EG')} ج.م
                      </td>
                      {!readOnly && (
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            {debt > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCollectingCustomer(m);
                                  setCollectAmount(String(debt));
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                تحصيل سداد
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCustPhone(m.phone);
                                setCustName(m.customerName || m.name || '');
                                setCustLimit(String(m.creditLimit || 2000));
                                setCustAllow(Boolean(m.allowCredit));
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] text-[11px] font-bold cursor-pointer"
                            >
                              تعديل الحد
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
