'use client';

import React, { useMemo, useState } from 'react';
import { Check, Coffee, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { PrepMethodOption, ProductAddonOption } from '@/types/store';
import PaidAddonsCard from './PaidAddonsCard';

interface PrepModifiersSectionProps {
  prepMethods: PrepMethodOption[];
  productAddons: ProductAddonOption[];
  currency: string;
  canMutate: boolean;
  saving: boolean;
  onSavePrepMethods: (next: PrepMethodOption[], successMsg: string) => Promise<boolean>;
  onSaveProductAddons: (next: ProductAddonOption[], successMsg: string) => Promise<boolean>;
  showToast: (title: string, subtitle?: string) => void;
}

export default function PrepModifiersSection({
  prepMethods,
  productAddons,
  currency,
  canMutate,
  saving,
  onSavePrepMethods,
  onSaveProductAddons,
  showToast,
}: PrepModifiersSectionProps) {
  const [pmName, setPmName] = useState('');
  const [pmGroup, setPmGroup] = useState('التحويج والطحن');
  const [pmPrice, setPmPrice] = useState('0');
  const [pmSearch, setPmSearch] = useState('');
  const [editingPmId, setEditingPmId] = useState<string | null>(null);
  const [editPmName, setEditPmName] = useState('');
  const [editPmGroup, setEditPmGroup] = useState('');
  const [editPmPrice, setEditPmPrice] = useState('0');

  const filteredPrepMethods = useMemo(() => {
    const q = pmSearch.trim().toLowerCase();
    if (!q) return prepMethods;
    return prepMethods.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.groupName || '').toLowerCase().includes(q)
    );
  }, [prepMethods, pmSearch]);

  const handleAddPrepMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = pmName.trim();
    const price = Math.max(0, Number(pmPrice) || 0);
    if (!cleanName) return;
    if (prepMethods.some((m) => m.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      showToast('طريقة التجهيز هذه مسجلة بالفعل');
      return;
    }
    const next: PrepMethodOption[] = [
      ...prepMethods,
      {
        id: `pm-${Date.now()}`,
        name: cleanName,
        groupName: pmGroup.trim() || 'التحويج والطحن',
        extraPrice: price,
        active: true,
      },
    ];
    const ok = await onSavePrepMethods(next, 'تمت إضافة طريقة التجهيز وتفعيلها على الكاشير');
    if (ok) {
      setPmName('');
      setPmPrice('0');
    }
  };

  const handleSaveEditPrep = async (id: string) => {
    const cleanName = editPmName.trim();
    if (!cleanName) return;
    const price = Math.max(0, Number(editPmPrice) || 0);
    const next = prepMethods.map((m) =>
      m.id === id
        ? { ...m, name: cleanName, groupName: editPmGroup.trim() || 'التحويج والطحن', extraPrice: price }
        : m
    );
    const ok = await onSavePrepMethods(next, 'تم تحديث طريقة التجهيز بنجاح');
    if (ok) setEditingPmId(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-xs text-emerald-900 font-bold">
        كل طرق التجهيز والإضافات المفعّلة هنا تظهر تلقائياً في شاشة الكاشير والميزان (POS)، ويُضاف السعر الإضافي تلقائياً على الفاتورة عند اختيارها.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] space-y-3">
          <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
            <Coffee className="w-4 h-4 text-[#9A6836]" /> تكويد طرق التجهيز والتحويج والطحن ({prepMethods.length})
          </h3>

          {canMutate && (
            <form onSubmit={handleAddPrepMethod} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                required
                value={pmName}
                onChange={(e) => setPmName(e.target.value)}
                placeholder="اسم الطريقة (مثلاً: محوج ملكي)"
                className="sm:col-span-5 bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs font-bold"
              />
              <input
                value={pmGroup}
                onChange={(e) => setPmGroup(e.target.value)}
                placeholder="التصنيف (تحويج / طحن)"
                className="sm:col-span-3 bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                min="0"
                step="any"
                value={pmPrice}
                onChange={(e) => setPmPrice(e.target.value)}
                placeholder="+سعر"
                className="sm:col-span-2 bg-white border border-[#E8E0D5] rounded-xl px-2 py-2 text-xs font-bold tabular-nums"
              />
              <button
                type="submit"
                disabled={saving || !pmName.trim()}
                className="sm:col-span-2 min-h-[36px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-45 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة</span>
              </button>
            </form>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B5644] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={pmSearch}
              onChange={(e) => setPmSearch(e.target.value)}
              placeholder="بحث في طرق التجهيز..."
              className="w-full bg-white border border-[#E8E0D5] rounded-lg pr-8 pl-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="space-y-1.5 max-h-80 overflow-y-auto">
            {filteredPrepMethods.length === 0 ? (
              <div className="text-center text-xs text-[#6B5644] py-4">لا توجد طرق تجهيز مطابقة</div>
            ) : (
              filteredPrepMethods.map((m) => {
                const isEditing = editingPmId === m.id;
                const isActive = m.active !== false;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border text-xs ${
                      isActive ? 'border-[#E8E0D5]' : 'border-dashed border-slate-300 opacity-65'
                    }`}
                  >
                    {isEditing ? (
                      <div className="flex flex-wrap items-center gap-1.5 flex-1">
                        <input
                          value={editPmName}
                          onChange={(e) => setEditPmName(e.target.value)}
                          className="flex-1 min-w-[120px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs font-bold"
                        />
                        <input
                          value={editPmGroup}
                          onChange={(e) => setEditPmGroup(e.target.value)}
                          className="w-28 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs"
                        />
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={editPmPrice}
                          onChange={(e) => setEditPmPrice(e.target.value)}
                          className="w-16 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs font-bold tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleSaveEditPrep(m.id)}
                          className="p-1.5 bg-emerald-600 text-white rounded-lg cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPmId(null)}
                          className="p-1.5 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-[#231710]">{m.name}</span>
                          <span className="text-[#6B5644]">({m.groupName})</span>
                          {m.extraPrice > 0 && (
                            <span className="font-bold text-[#9A6836] tabular-nums">
                              +{m.extraPrice} {currency}
                            </span>
                          )}
                          {!isActive && (
                            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-[10px] font-bold">
                              متوقف
                            </span>
                          )}
                        </div>
                        {canMutate && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                onSavePrepMethods(
                                  prepMethods.map((x) =>
                                    x.id === m.id ? { ...x, active: !isActive } : x
                                  ),
                                  isActive ? 'تم إيقاف طريقة التجهيز' : 'تم تفعيل طريقة التجهيز'
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-[#FAF6F0] hover:bg-[#F2ECE2] text-[10px] font-bold text-[#231710] cursor-pointer"
                            >
                              {isActive ? 'إيقاف' : 'تفعيل'}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                setEditingPmId(m.id);
                                setEditPmName(m.name);
                                setEditPmGroup(m.groupName || '');
                                setEditPmPrice(String(m.extraPrice || 0));
                              }}
                              className="p-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                onSavePrepMethods(
                                  prepMethods.filter((x) => x.id !== m.id),
                                  'تم حذف طريقة التجهيز'
                                )
                              }
                              className="p-1 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <PaidAddonsCard
          productAddons={productAddons}
          currency={currency}
          canMutate={canMutate}
          saving={saving}
          onSaveProductAddons={onSaveProductAddons}
          showToast={showToast}
        />
      </div>
    </div>
  );
}
