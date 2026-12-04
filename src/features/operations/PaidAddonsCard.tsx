'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import type { ProductAddonOption } from '@/types/store';

interface PaidAddonsCardProps {
  productAddons: ProductAddonOption[];
  currency: string;
  canMutate: boolean;
  saving: boolean;
  onSaveProductAddons: (next: ProductAddonOption[], successMsg: string) => Promise<boolean>;
  showToast: (title: string, subtitle?: string) => void;
}

export default function PaidAddonsCard({
  productAddons,
  currency,
  canMutate,
  saving,
  onSaveProductAddons,
  showToast,
}: PaidAddonsCardProps) {
  const [adName, setAdName] = useState('');
  const [adPrice, setAdPrice] = useState('10');
  const [adCost, setAdCost] = useState('');
  const [adSearch, setAdSearch] = useState('');
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [editAdName, setEditAdName] = useState('');
  const [editAdPrice, setEditAdPrice] = useState('0');
  const [editAdCost, setEditAdCost] = useState('');

  const filteredAddons = useMemo(() => {
    const q = adSearch.trim().toLowerCase();
    if (!q) return productAddons;
    return productAddons.filter((a) => a.name.toLowerCase().includes(q));
  }, [productAddons, adSearch]);

  const handleAddAddon = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = adName.trim();
    const price = Math.max(0, Number(adPrice) || 0);
    const cost = adCost.trim() === '' ? undefined : Math.max(0, Number(adCost) || 0);
    if (!cleanName) return;
    if (productAddons.some((a) => a.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      showToast('هذه الإضافة مسجلة بالفعل');
      return;
    }
    const next: ProductAddonOption[] = [
      ...productAddons,
      {
        id: `ad-${Date.now()}`,
        name: cleanName,
        extraPrice: price,
        ...(cost !== undefined ? { extraCost: cost } : {}),
        active: true,
      },
    ];
    const ok = await onSaveProductAddons(next, 'تمت إضافة الإضافة المدفوعة وتفعيلها على الكاشير');
    if (ok) {
      setAdName('');
      setAdPrice('10');
      setAdCost('');
    }
  };

  const handleSaveEditAddon = async (id: string) => {
    const cleanName = editAdName.trim();
    if (!cleanName) return;
    const price = Math.max(0, Number(editAdPrice) || 0);
    const cost = editAdCost.trim() === '' ? undefined : Math.max(0, Number(editAdCost) || 0);
    const next = productAddons.map((a) =>
      a.id === id ? { ...a, name: cleanName, extraPrice: price, extraCost: cost } : a
    );
    const ok = await onSaveProductAddons(next, 'تم تحديث الإضافة المدفوعة بنجاح');
    if (ok) setEditingAdId(null);
  };

  return (
    <div className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] space-y-3">
      <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
        <Sparkles className="w-4 h-4 text-[#9A6836]" /> تكويد الإضافات المدفوعة للكاشير ({productAddons.length})
      </h3>

      {canMutate && (
        <form onSubmit={handleAddAddon} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            required
            value={adName}
            onChange={(e) => setAdName(e.target.value)}
            placeholder="اسم الإضافة (حبهان، تغليف هدايا...)"
            className="sm:col-span-6 bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
          />
          <input
            type="number"
            min="0"
            step="any"
            value={adPrice}
            onChange={(e) => setAdPrice(e.target.value)}
            placeholder="السعر"
            className="sm:col-span-2 bg-white border border-[#E8E0D5] rounded-xl px-2 py-2 text-xs font-bold tabular-nums"
          />
          <input
            type="number"
            min="0"
            step="any"
            value={adCost}
            onChange={(e) => setAdCost(e.target.value)}
            placeholder="تكلفة"
            className="sm:col-span-2 bg-white border border-[#E8E0D5] rounded-xl px-2 py-2 text-xs tabular-nums"
          />
          <button
            type="submit"
            disabled={saving || !adName.trim()}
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
          value={adSearch}
          onChange={(e) => setAdSearch(e.target.value)}
          placeholder="بحث في الإضافات المدفوعة..."
          className="w-full bg-white border border-[#E8E0D5] rounded-lg pr-8 pl-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="space-y-1.5 max-h-80 overflow-y-auto">
        {filteredAddons.length === 0 ? (
          <div className="text-center text-xs text-[#6B5644] py-4">لا توجد إضافات مطابقة</div>
        ) : (
          filteredAddons.map((a) => {
            const isEditing = editingAdId === a.id;
            const isActive = a.active !== false;
            return (
              <div
                key={a.id}
                className={`flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border text-xs ${
                  isActive ? 'border-[#E8E0D5]' : 'border-dashed border-slate-300 opacity-65'
                }`}
              >
                {isEditing ? (
                  <div className="flex flex-wrap items-center gap-1.5 flex-1">
                    <input
                      value={editAdName}
                      onChange={(e) => setEditAdName(e.target.value)}
                      className="flex-1 min-w-[120px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs font-bold"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={editAdPrice}
                      onChange={(e) => setEditAdPrice(e.target.value)}
                      className="w-16 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs font-bold tabular-nums"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={editAdCost}
                      onChange={(e) => setEditAdCost(e.target.value)}
                      placeholder="تكلفة"
                      className="w-16 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveEditAddon(a.id)}
                      className="p-1.5 bg-emerald-600 text-white rounded-lg cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingAdId(null)}
                      className="p-1.5 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#231710]">{a.name}</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        +{a.extraPrice} {currency}
                      </span>
                      {typeof a.extraCost === 'number' && a.extraCost > 0 && (
                        <span className="text-[11px] text-[#6B5644] tabular-nums">
                          (التكلفة: {a.extraCost} {currency})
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
                            onSaveProductAddons(
                              productAddons.map((x) =>
                                x.id === a.id ? { ...x, active: !isActive } : x
                              ),
                              isActive ? 'تم إيقاف الإضافة' : 'تم تفعيل الإضافة'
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
                            setEditingAdId(a.id);
                            setEditAdName(a.name);
                            setEditAdPrice(String(a.extraPrice || 0));
                            setEditAdCost(a.extraCost !== undefined ? String(a.extraCost) : '');
                          }}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            onSaveProductAddons(
                              productAddons.filter((x) => x.id !== a.id),
                              'تم حذف الإضافة'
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
  );
}
