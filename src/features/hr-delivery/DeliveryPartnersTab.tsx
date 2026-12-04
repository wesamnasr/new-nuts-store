'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Phone, Plus, Search, Trash2, Truck, X } from 'lucide-react';
import type { DeliveryCompany } from '@/types/store';

interface DeliveryPartnersTabProps {
  deliveryCompanies: DeliveryCompany[];
  canMutate: boolean;
  saving: boolean;
  onSaveCompanies: (next: DeliveryCompany[], successMsg: string) => Promise<boolean>;
  showToast: (title: string, subtitle?: string) => void;
}

export default function DeliveryPartnersTab({
  deliveryCompanies,
  canMutate,
  saving,
  onSaveCompanies,
  showToast,
}: DeliveryPartnersTabProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [commission, setCommission] = useState('0');
  const [search, setSearch] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCommission, setEditCommission] = useState('0');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return deliveryCompanies;
    return deliveryCompanies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
    );
  }, [deliveryCompanies, search]);

  const activeCount = useMemo(
    () => deliveryCompanies.filter((c) => c.active !== false).length,
    [deliveryCompanies]
  );

  const avgCommission = useMemo(() => {
    if (deliveryCompanies.length === 0) return 0;
    const sum = deliveryCompanies.reduce((acc, c) => acc + (Number(c.commissionPercent) || 0), 0);
    return Math.round((sum / deliveryCompanies.length) * 10) / 10;
  }, [deliveryCompanies]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    if (deliveryCompanies.some((c) => c.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      showToast('شريك التوصيل هذا مسجل بالفعل');
      return;
    }
    const comm = Math.min(100, Math.max(0, Number(commission) || 0));
    const next: DeliveryCompany[] = [
      ...deliveryCompanies,
      {
        id: `dc-${Date.now()}`,
        name: cleanName,
        phone: phone.trim() || undefined,
        commissionPercent: comm,
        active: true,
      },
    ];
    const ok = await onSaveCompanies(next, 'تمت إضافة شريك التوصيل بنجاح');
    if (ok) {
      setName('');
      setPhone('');
      setCommission('0');
    }
  };

  const handleSaveEdit = async (id: string) => {
    const cleanName = editName.trim();
    if (!cleanName) return;
    const comm = Math.min(100, Math.max(0, Number(editCommission) || 0));
    const next = deliveryCompanies.map((c) =>
      c.id === id
        ? {
            ...c,
            name: cleanName,
            phone: editPhone.trim() || undefined,
            commissionPercent: comm,
          }
        : c
    );
    const ok = await onSaveCompanies(next, 'تم تحديث بيانات شريك التوصيل');
    if (ok) setEditingId(null);
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-[#6B5644]">إجمالي شركاء التوصيل</div>
          <div className="text-xl font-black text-[#231710] tabular-nums mt-0.5">
            {deliveryCompanies.length}
          </div>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-emerald-800">الشركاء النشطون</div>
          <div className="text-xl font-black text-emerald-900 tabular-nums mt-0.5">
            {activeCount}
          </div>
        </div>
        <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-[#6B5644]">متوسط نسبة العمولة</div>
          <div className="text-xl font-black text-[#9A6836] tabular-nums mt-0.5">
            {avgCommission}%
          </div>
        </div>
      </div>

      {/* Add Form */}
      {canMutate && (
        <form
          onSubmit={handleAdd}
          className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] space-y-3"
        >
          <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-[#9A6836]" /> إضافة شريك أو شركة توصيل جديدة
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-5">
              <label className="text-[11px] font-bold text-[#231710] block mb-1">
                اسم الشركة / مكتب التوصيل *
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: توصيل الفرع المباشر، طلبات، مكتب شحن..."
                className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="text-[11px] font-bold text-[#231710] block mb-1">
                رقم الهاتف للتواصل
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-[#231710] block mb-1">
                نسبة العمولة (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
              />
            </div>
            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="w-full min-h-[38px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-45 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{saving ? 'جاري الحفظ...' : 'إضافة شريك'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search + Directory Table */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#231710]">
          دليل شركاء التوصيل المسجلين ({filtered.length})
        </span>
        <div className="relative sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#6B5644] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم الشريك أو رقم الهاتف..."
            className="w-full min-h-[36px] bg-white border border-[#E8E0D5] rounded-lg pr-8 pl-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E8E0D5] bg-white">
        <table className="w-full text-right text-xs border-collapse">
          <thead className="bg-[#FAF6F0] border-b border-[#E8E0D5] font-bold text-[#231710]">
            <tr>
              <th className="p-3">شريك التوصيل</th>
              <th className="p-3">رقم الهاتف</th>
              <th className="p-3">نسبة العمولة</th>
              <th className="p-3">الحالة</th>
              {canMutate && <th className="p-3">إجراءات</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2ECE2]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canMutate ? 5 : 4} className="p-6 text-center text-[#6B5644]">
                  لا توجد شركات توصيل مسجلة مطابقة للبحث
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const isEditing = editingId === c.id;
                const isActive = c.active !== false;
                return (
                  <tr key={c.id} className={!isActive ? 'opacity-60 bg-slate-50/50' : 'hover:bg-[#FAF6F0]/50'}>
                    <td className="p-3 font-bold text-[#231710]">
                      {isEditing ? (
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs font-bold"
                        />
                      ) : (
                        c.name
                      )}
                    </td>
                    <td className="p-3 tabular-nums text-[#5C493C]">
                      {isEditing ? (
                        <input
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="01xxxxxxxxx"
                          className="w-36 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs"
                        />
                      ) : c.phone ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-[#9A6836]" />
                          {c.phone}
                        </span>
                      ) : (
                        <span className="text-slate-400">غير مسجل</span>
                      )}
                    </td>
                    <td className="p-3 font-bold tabular-nums text-[#9A6836]">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          value={editCommission}
                          onChange={(e) => setEditCommission(e.target.value)}
                          className="w-20 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs font-bold"
                        />
                      ) : (
                        `${c.commissionPercent}%`
                      )}
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {isActive ? 'نشط' : 'متوقف'}
                      </span>
                    </td>
                    {canMutate && (
                      <td className="p-3">
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleSaveEdit(c.id)}
                              className="p-1.5 bg-emerald-600 text-white rounded-lg cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                onSaveCompanies(
                                  deliveryCompanies.map((x) =>
                                    x.id === c.id ? { ...x, active: !isActive } : x
                                  ),
                                  isActive ? 'تم إيقاف شريك التوصيل' : 'تم تفعيل شريك التوصيل'
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-[#FAF6F0] hover:bg-[#F2ECE2] text-[11px] font-bold text-[#231710] cursor-pointer"
                            >
                              {isActive ? 'إيقاف' : 'تفعيل'}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                setEditingId(c.id);
                                setEditName(c.name);
                                setEditPhone(c.phone || '');
                                setEditCommission(String(c.commissionPercent || 0));
                              }}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                onSaveCompanies(
                                  deliveryCompanies.filter((x) => x.id !== c.id),
                                  'تم حذف شريك التوصيل'
                                )
                              }
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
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
  );
}
