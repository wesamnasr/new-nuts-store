'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { CHART_OF_ACCOUNTS } from '@/lib/accounting-coa';

const fmt = (n: number) =>
  (Number.isFinite(n) ? n : 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

interface ManualJournalModalProps {
  currency: string;
  authHeaders: () => Record<string, string>;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export default function ManualJournalModal({
  currency,
  authHeaders,
  onClose,
  onSuccess,
  onError,
}: ManualJournalModalProps) {
  const [manualDesc, setManualDesc] = useState('');
  const [manualLines, setManualLines] = useState<
    Array<{ accountCode: string; debit: string; credit: string; memo: string }>
  >([
    { accountCode: '1120', debit: '', credit: '', memo: '' },
    { accountCode: '3100', debit: '', credit: '', memo: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);

  const totalDebit =
    Math.round(manualLines.reduce((s, l) => s + Math.max(0, Number(l.debit) || 0), 0) * 100) / 100;
  const totalCredit =
    Math.round(manualLines.reduce((s, l) => s + Math.max(0, Number(l.credit) || 0), 0) * 100) / 100;
  const balanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) <= 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!balanced || !manualDesc.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/accounting', {
        method: 'POST',
        credentials: 'include',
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
        onError(data.error || 'تعذر ترحيل القيد اليدوي');
      } else {
        onSuccess(data.message || 'تم ترحيل القيد المحاسبي بنجاح');
      }
    } catch {
      onError('تعذر الاتصال بالخادم أثناء ترحيل القيد اليدوي');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-[#E8E0D5] shadow-2xl w-full max-w-2xl p-4 space-y-3 text-right max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2.5">
          <h3 className="font-cairo font-black text-sm text-[#0F1E3A]">إنشاء قيد يومية يدوي</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#FAF6F0] hover:bg-[#EFE7DC] text-[#231710] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#6B5A4E] mb-1">بيان القيد</label>
          <input
            type="text"
            required
            value={manualDesc}
            onChange={(e) => setManualDesc(e.target.value)}
            placeholder="مثال: رصيد افتتاحي أو تسوية حسابية..."
            className="w-full rounded-lg border border-[#E8E0D5] px-3 py-2 text-xs font-bold text-[#231710] outline-none focus:border-[#0F1E3A]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#231710]">أطراف القيد</span>
            <button
              type="button"
              onClick={() =>
                setManualLines((prev) => [
                  ...prev,
                  { accountCode: '5210', debit: '', credit: '', memo: '' },
                ])
              }
              className="text-[11px] font-extrabold text-[#0F1E3A] hover:underline cursor-pointer"
            >
              + إضافة سطر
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
                className="col-span-5 rounded-lg border border-[#E8E0D5] px-2 py-1.5 text-xs font-bold text-[#231710]"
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
            balanced
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>المدين: {fmt(totalDebit)} {currency}</span>
          <span>الدائن: {fmt(totalCredit)} {currency}</span>
          <span>{balanced ? 'متوازن' : `فرق: ${fmt(Math.abs(totalDebit - totalCredit))}`}</span>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-[#E8E0D5] text-xs font-bold text-[#231710] cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={!balanced || !manualDesc.trim() || submitting}
            className="px-5 py-1.5 rounded-xl bg-[#0F1E3A] hover:bg-[#172E54] disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
          >
            {submitting ? 'جارٍ الترحيل...' : 'ترحيل القيد'}
          </button>
        </div>
      </form>
    </div>
  );
}
