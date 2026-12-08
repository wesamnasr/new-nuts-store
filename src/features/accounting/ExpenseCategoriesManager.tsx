'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import type { CustomExpenseCategory, PosExpense } from '@/types/store';

interface ExpenseCategoriesManagerProps {
  categories: CustomExpenseCategory[];
  expenses: PosExpense[];
  currency: string;
  canMutate: boolean;
  canDelete?: boolean;
  saving: boolean;
  onSaveCategories: (next: CustomExpenseCategory[], successMsg: string) => Promise<boolean>;
  showToast: (title: string, subtitle?: string) => void;
}

export default function ExpenseCategoriesManager({
  categories,
  expenses,
  currency,
  canMutate,
  canDelete = canMutate,
  saving,
  onSaveCategories,
  showToast,
}: ExpenseCategoriesManagerProps) {
  const [label, setLabel] = useState('');
  const [monthlyBudget, setMonthlyBudget] = useState('0');
  const [search, setSearch] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editBudget, setEditBudget] = useState('0');

  const spentByCategory = useMemo(() => {
    const totals: Record<string, { total: number; count: number }> = {};
    for (const exp of expenses) {
      const key = exp.category || 'other';
      if (!totals[key]) totals[key] = { total: 0, count: 0 };
      totals[key].total += Number(exp.amount) || 0;
      totals[key].count += 1;
    }
    return totals;
  }, [expenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.key.toLowerCase().includes(q)
    );
  }, [categories, search]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = label.trim();
    if (!cleanLabel) return;
    if (categories.some((c) => c.label.trim().toLowerCase() === cleanLabel.toLowerCase())) {
      showToast('بند المصروف هذا مسجل بالفعل');
      return;
    }
    const budget = Math.max(0, Number(monthlyBudget) || 0);
    const key = `custom_${Date.now()}`;
    const next: CustomExpenseCategory[] = [
      ...categories,
      {
        id: `ec-${Date.now()}`,
        key,
        label: cleanLabel,
        monthlyBudget: budget,
        active: true,
      },
    ];
    const ok = await onSaveCategories(
      next,
      'تمت إضافة بند المصروف وتفعيله في الكاشير والمحاسبة'
    );
    if (ok) {
      setLabel('');
      setMonthlyBudget('0');
    }
  };

  const handleSaveEdit = async (id: string) => {
    const cleanLabel = editLabel.trim();
    if (!cleanLabel) return;
    const budget = Math.max(0, Number(editBudget) || 0);
    const next = categories.map((c) =>
      c.id === id ? { ...c, label: cleanLabel, monthlyBudget: budget } : c
    );
    const ok = await onSaveCategories(next, 'تم تحديث بند المصروف والميزانية');
    if (ok) setEditingId(null);
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E8E0D5] pb-2.5">
        <h3 className="font-cairo font-bold text-sm sm:text-base text-[#231710] flex items-center gap-1.5">
          <Wallet className="w-4 h-4 text-[#0F1E3A]" /> تكويد بنود المصروفات والميزانيات ({categories.length})
        </h3>
        <div className="relative sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#6B5644] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث في بنود المصروفات..."
            className="w-full min-h-[36px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg pr-8 pl-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      {canMutate && (
        <form
          onSubmit={handleAdd}
          className="bg-[#FAF6F0] rounded-xl p-3.5 border border-[#E8E0D5] grid grid-cols-1 sm:grid-cols-12 gap-2.5"
        >
          <div className="sm:col-span-6">
            <label className="text-[11px] font-bold text-[#231710] block mb-1">
              اسم بند المصروف الجديد *
            </label>
            <input
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="مثال: إيجار المحل، إعلانات ممولة، صيانة محمصة، نظافة..."
              className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="text-[11px] font-bold text-[#231710] block mb-1">
              الميزانية الشهرية ({currency} — اختياري)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(e.target.value)}
              placeholder="0"
              className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
            />
          </div>
          <div className="sm:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={saving || !label.trim()}
              className="w-full min-h-[38px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-45 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? 'جاري الحفظ...' : 'إضافة بند مصروف'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {filtered.length === 0 ? (
          <div className="col-span-full text-center text-xs text-[#6B5644] py-4">
            لا توجد بنود مصروفات مطابقة للبحث
          </div>
        ) : (
          filtered.map((ec) => {
            const isCustom = ec.key.startsWith('custom_');
            const isActive = ec.active !== false;
            const isEditing = editingId === ec.id;
            const spent = spentByCategory[ec.key] || { total: 0, count: 0 };
            const budget = Number(ec.monthlyBudget || 0);
            const overBudget = budget > 0 && spent.total > budget;

            return (
              <div
                key={ec.id}
                className={`rounded-xl border p-3 flex flex-col justify-between gap-2 text-xs ${
                  isActive ? 'bg-[#FAF6F0]/60 border-[#E8E0D5]' : 'bg-slate-50 border-dashed border-slate-300 opacity-65'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      className="w-full bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1.5 text-xs font-bold"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={editBudget}
                        onChange={(e) => setEditBudget(e.target.value)}
                        placeholder="الميزانية الشهرية"
                        className="flex-1 bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveEdit(ec.id)}
                        className="p-1.5 bg-emerald-600 text-white rounded-lg cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-[#231710] flex items-center gap-1.5 flex-wrap">
                          <span>{ec.label}</span>
                          {!isCustom && (
                            <span className="bg-white border border-[#E8E0D5] text-[#6B5644] px-1.5 py-0.5 rounded text-[10px] font-bold">
                              أساسي
                            </span>
                          )}
                          {!isActive && (
                            <span className="bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-bold">
                              موقوف
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#6B5644] mt-1 tabular-nums">
                          المنصرف: <strong className="text-rose-700">{spent.total.toLocaleString('ar-EG')} {currency}</strong> ({spent.count} حركة)
                          {budget > 0 && (
                            <span className={`mr-1.5 font-bold ${overBudget ? 'text-red-700' : 'text-emerald-700'}`}>
                              • الميزانية: {budget.toLocaleString('ar-EG')} {currency}
                            </span>
                          )}
                        </div>
                      </div>
                      {canMutate && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => {
                              setEditingId(ec.id);
                              setEditLabel(ec.label);
                              setEditBudget(String(ec.monthlyBudget || 0));
                            }}
                            className="p-1 text-slate-600 hover:bg-white rounded-lg cursor-pointer"
                            title="تعديل البند أو الميزانية"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {isCustom && (
                            <>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  onSaveCategories(
                                    categories.map((x) =>
                                      x.id === ec.id ? { ...x, active: !isActive } : x
                                    ),
                                    isActive ? 'تم إيقاف البند' : 'تم تفعيل البند'
                                  )
                                }
                                className="px-1.5 py-0.5 rounded bg-white border border-[#E8E0D5] text-[10px] font-bold text-[#231710] cursor-pointer"
                              >
                                {isActive ? 'إيقاف' : 'تفعيل'}
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    onSaveCategories(
                                      categories.filter((x) => x.id !== ec.id),
                                      'تم حذف بند المصروف'
                                    )
                                  }
                                  className="p-1 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                                  title="حذف البند"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
