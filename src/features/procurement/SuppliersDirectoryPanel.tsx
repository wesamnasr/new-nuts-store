'use client';

import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Edit3,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { SupplierRecord } from '@/types/store';

interface SuppliersDirectoryPanelProps {
  suppliers: SupplierRecord[];
  canMutate: boolean;
  onSaved: (nextSuppliers: SupplierRecord[]) => void;
}

function getAdminAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  let token = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
  if (!token) {
    try {
      const raw = localStorage.getItem('nuts_admin_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.token) token = parsed.token;
      }
    } catch {}
  }
  return token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {};
}

export default function SuppliersDirectoryPanel({
  suppliers,
  canMutate,
  onSaved,
}: SuppliersDirectoryPanelProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(suppliers.length === 0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.code || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.contactPerson || '').toLowerCase().includes(q) ||
        (s.specialty || '').toLowerCase().includes(q) ||
        (s.address || '').toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setContactPerson('');
    setSpecialty('');
    setPaymentTerms('');
    setAddress('');
    setNotes('');
  };

  const startEdit = (sup: SupplierRecord) => {
    setEditingId(sup.id);
    setName(sup.name || '');
    setPhone(sup.phone || '');
    setContactPerson(sup.contactPerson || '');
    setSpecialty(sup.specialty || '');
    setPaymentTerms(sup.paymentTerms || '');
    setAddress(sup.address || '');
    setNotes(sup.notes || '');
    setShowForm(true);
    setFeedback(null);
  };

  const persistSuppliers = async (nextList: SupplierRecord[], successText: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/erp-modules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({
          action: 'save_collection',
          collection: 'suppliers',
          items: nextList,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || 'تعذر حفظ بيانات جدول الموردين' });
        return false;
      }
      setFeedback({ type: 'success', text: successText });
      onSaved(nextList);
      return true;
    } catch {
      setFeedback({ type: 'error', text: 'تعذر الاتصال بالخادم أثناء حفظ الموردين' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canMutate) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setFeedback({ type: 'error', text: 'يرجى إدخال اسم المورد' });
      return;
    }
    const duplicate = suppliers.find(
      (s) => s.id !== editingId && s.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      setFeedback({ type: 'error', text: `المورد «${cleanName}» مسجّل بالفعل في جدول الموردين` });
      return;
    }

    let nextList: SupplierRecord[];
    if (editingId) {
      nextList = suppliers.map((s) =>
        s.id === editingId
          ? {
              ...s,
              name: cleanName,
              phone: phone.trim() || undefined,
              contactPerson: contactPerson.trim() || undefined,
              specialty: specialty.trim() || undefined,
              paymentTerms: paymentTerms.trim() || undefined,
              address: address.trim() || undefined,
              notes: notes.trim() || undefined,
            }
          : s
      );
    } else {
      const nextNum = suppliers.length + 1;
      const newRec: SupplierRecord = {
        id: `sup-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        code: `SUP-${String(nextNum).padStart(3, '0')}`,
        name: cleanName,
        phone: phone.trim() || undefined,
        contactPerson: contactPerson.trim() || undefined,
        specialty: specialty.trim() || undefined,
        paymentTerms: paymentTerms.trim() || undefined,
        address: address.trim() || undefined,
        notes: notes.trim() || undefined,
        active: true,
        createdAt: new Date().toISOString(),
      };
      nextList = [newRec, ...suppliers];
    }

    const ok = await persistSuppliers(
      nextList,
      editingId ? `تم تحديث بيانات المورد «${cleanName}»` : `تمت إضافة المورد «${cleanName}» لجدول الموردين`
    );
    if (ok) {
      resetForm();
      setShowForm(false);
    }
  };

  const handleToggleActive = async (sup: SupplierRecord) => {
    if (!canMutate) return;
    const nextList = suppliers.map((s) => (s.id === sup.id ? { ...s, active: !s.active } : s));
    await persistSuppliers(
      nextList,
      sup.active ? `تم إيقاف المورد «${sup.name}» مؤقتاً` : `تم إعادة تفعيل المورد «${sup.name}»`
    );
  };

  const handleDelete = async (sup: SupplierRecord) => {
    if (!canMutate) return;
    if (!window.confirm(`هل تريد حذف المورد «${sup.name}» من جدول الموردين؟`)) return;
    const nextList = suppliers.filter((s) => s.id !== sup.id);
    await persistSuppliers(nextList, `تم حذف المورد «${sup.name}» من جدول الموردين`);
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E0D5] pb-3">
        <div>
          <h3 className="font-cairo font-bold text-sm sm:text-base text-[#231710] flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#9A6836]" />
            <span>جدول الموردين المعتمدين ({suppliers.length})</span>
          </h3>
          <p className="text-[11px] text-[#6B5B4E]">
            المصدر الموحد والديناميكي لبيانات الموردين في فواتير التوريد وأوامر الشراء وكشوف الحسابات
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8C7A6B] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في الموردين..."
              className="min-h-[34px] w-44 bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-lg pr-8 pl-2.5 py-1 text-xs outline-none"
            />
          </div>

          {canMutate && (
            <button
              type="button"
              onClick={() => {
                if (showForm && editingId) resetForm();
                else setShowForm((v) => !v);
              }}
              className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-cairo font-bold flex items-center gap-1 cursor-pointer transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showForm && !editingId ? 'إغلاق النموذج' : 'إضافة مورد جديد'}</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-3.5 py-2 text-xs font-bold border flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#166534]'
              : 'bg-rose-50 border-rose-200 text-[#B91C1C]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showForm && canMutate && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-[#231710]">
              {editingId ? 'تعديل بيانات المورد' : 'تسجيل مورد جديد في الجدول'}
            </span>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowForm(false);
                }}
                className="text-[11px] font-bold text-[#6B5B4E] hover:text-[#231710] cursor-pointer"
              >
                إلغاء التعديل
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اسم المورد / الشركة *"
              className="bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="رقم الهاتف / الموبايل"
              className="bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2.5 py-1.5 text-xs outline-none tabular-nums"
            />
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="اسم المسؤول / المندوب"
              className="bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2.5 py-1.5 text-xs outline-none"
            />
            <input
              type="text"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder="التخصص (مكسرات، بن أخضر، تغليف...)"
              className="bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2.5 py-1.5 text-xs outline-none"
            />
            <input
              type="text"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              placeholder="شروط السداد (نقدي / آجل 15 يوم...)"
              className="bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2.5 py-1.5 text-xs outline-none"
            />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="العنوان / المحافظة"
              className="bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2.5 py-1.5 text-xs outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات إضافية عن المورد (اختياري)..."
              className="flex-1 min-w-[200px] bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-lg px-2.5 py-1.5 text-xs outline-none"
            />
            <button
              type="submit"
              disabled={saving}
              className="min-h-[34px] px-4 py-1.5 rounded-lg bg-[#166534] hover:bg-[#14532d] disabled:opacity-50 text-white text-xs font-cairo font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saving ? 'جارٍ الحفظ...' : editingId ? 'حفظ التعديلات' : 'حفظ المورد'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#E8E0D5]">
        <table className="w-full text-right text-xs">
          <thead className="bg-[#FAF6F0] border-b border-[#E8E0D5] font-bold text-[#231710]">
            <tr>
              <th>الكود</th>
              <th>اسم المورد</th>
              <th>التواصل</th>
              <th>التخصص</th>
              <th>شروط السداد</th>
              <th>الحالة</th>
              {canMutate && <th className="text-center">إجراءات</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0E9DF] bg-white">
            {filteredSuppliers.length === 0 ? (
              <tr>
                <td colSpan={canMutate ? 7 : 6} className="text-center py-6 text-xs font-bold text-[#6B5B4E]">
                  {suppliers.length === 0
                    ? 'جدول الموردين فارغ حالياً — اضغط «إضافة مورد جديد» لتسجيل مورديك الفعليين.'
                    : 'لا توجد نتائج مطابقة للبحث.'}
                </td>
              </tr>
            ) : (
              filteredSuppliers.map((sup) => (
                <tr key={sup.id} className={sup.active === false ? 'opacity-60 bg-slate-50/70' : ''}>
                  <td className="font-mono font-bold text-[#6B5B4E]">{sup.code || '—'}</td>
                  <td>
                    <div className="font-extrabold text-[#231710]">{sup.name}</div>
                    {sup.address && (
                      <div className="text-[10px] text-[#6B5B4E] flex items-center gap-1 mt-0.5">
                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                        <span>{sup.address}</span>
                      </div>
                    )}
                  </td>
                  <td>
                    {sup.phone && (
                      <div className="font-mono font-bold text-[#231710] flex items-center gap-1">
                        <Phone className="w-3 h-3 text-[#9A6836] shrink-0" />
                        <span>{sup.phone}</span>
                      </div>
                    )}
                    {sup.contactPerson && (
                      <div className="text-[10px] text-[#6B5B4E] flex items-center gap-1">
                        <User className="w-2.5 h-2.5 shrink-0" />
                        <span>{sup.contactPerson}</span>
                      </div>
                    )}
                    {!sup.phone && !sup.contactPerson && <span className="text-[#8C7A6B]">—</span>}
                  </td>
                  <td className="font-medium text-[#231710]">{sup.specialty || '—'}</td>
                  <td className="font-medium text-[#6B5B4E]">{sup.paymentTerms || '—'}</td>
                  <td>
                    <button
                      type="button"
                      disabled={!canMutate || saving}
                      onClick={() => void handleToggleActive(sup)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer disabled:cursor-default ${
                        sup.active !== false
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-300'
                      }`}
                    >
                      {sup.active !== false ? 'نشط' : 'موقوف'}
                    </button>
                  </td>
                  {canMutate && (
                    <td className="text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(sup)}
                          title="تعديل بيانات المورد"
                          className="p-1.5 rounded-lg bg-[#FAF6F0] hover:bg-[#EFE6D8] text-[#231710] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(sup)}
                          title="حذف المورد"
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
