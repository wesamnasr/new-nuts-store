'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Phone, Plus, Search, Trash2, Users, X } from 'lucide-react';
import type { EmployeeRecord } from '@/types/store';

interface EmployeesPayrollTabProps {
  employees: EmployeeRecord[];
  currency: string;
  canMutate: boolean;
  saving: boolean;
  onSaveEmployees: (next: EmployeeRecord[], successMsg: string) => Promise<boolean>;
  showToast: (title: string, subtitle?: string) => void;
}

function nextEmployeeCode(employees: EmployeeRecord[]): string {
  let maxNum = 0;
  for (const emp of employees) {
    const match = String(emp.code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `EMP-${String(maxNum + 1).padStart(3, '0')}`;
}

export default function EmployeesPayrollTab({
  employees,
  currency,
  canMutate,
  saving,
  onSaveEmployees,
  showToast,
}: EmployeesPayrollTabProps) {
  const [empName, setEmpName] = useState('');
  const [empJob, setEmpJob] = useState('كاشير / باريستا');
  const [empPhone, setEmpPhone] = useState('');
  const [empSalary, setEmpSalary] = useState('4500');
  const [search, setSearch] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editJob, setEditJob] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editSalary, setEditSalary] = useState('0');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        (e.jobTitle || '').toLowerCase().includes(q) ||
        (e.code || '').toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q)
    );
  }, [employees, search]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.active !== false),
    [employees]
  );

  const totalActivePayroll = useMemo(
    () => activeEmployees.reduce((sum, e) => sum + Math.max(0, Number(e.monthlySalary) || 0), 0),
    [activeEmployees]
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = empName.trim();
    if (!cleanName) return;
    if (employees.some((em) => em.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      showToast('يوجد موظف مسجل بهذا الاسم بالفعل');
      return;
    }
    const salary = Math.max(0, Number(empSalary) || 0);
    const next: EmployeeRecord[] = [
      ...employees,
      {
        id: `emp-${Date.now()}`,
        code: nextEmployeeCode(employees),
        name: cleanName,
        jobTitle: empJob.trim() || 'موظف فرع',
        phone: empPhone.trim() || undefined,
        monthlySalary: salary,
        active: true,
      },
    ];
    const ok = await onSaveEmployees(next, 'تمت إضافة الموظف بنجاح');
    if (ok) {
      setEmpName('');
      setEmpPhone('');
      setEmpSalary('4500');
    }
  };

  const handleSaveEdit = async (id: string) => {
    const cleanName = editName.trim();
    if (!cleanName) return;
    const salary = Math.max(0, Number(editSalary) || 0);
    const next = employees.map((em) =>
      em.id === id
        ? {
            ...em,
            name: cleanName,
            jobTitle: editJob.trim() || 'موظف فرع',
            phone: editPhone.trim() || undefined,
            monthlySalary: salary,
          }
        : em
    );
    const ok = await onSaveEmployees(next, 'تم تحديث بيانات الموظف والراتب');
    if (ok) setEditingId(null);
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-[#6B5644]">إجمالي الموظفين المسجلين</div>
          <div className="text-xl font-black text-[#231710] tabular-nums mt-0.5">
            {employees.length}
          </div>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-emerald-800">الموظفون على رأس العمل</div>
          <div className="text-xl font-black text-emerald-900 tabular-nums mt-0.5">
            {activeEmployees.length}
          </div>
        </div>
        <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-[#6B5644]">إجمالي الرواتب الشهرية (النشطين)</div>
          <div className="text-xl font-black text-emerald-700 tabular-nums mt-0.5">
            {totalActivePayroll.toLocaleString('ar-EG')} {currency}
          </div>
        </div>
      </div>

      {/* Add Employee Form */}
      {canMutate && (
        <form
          onSubmit={handleAdd}
          className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] space-y-3"
        >
          <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#9A6836]" /> تكويد موظف جديد وتحديد الراتب
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-3">
              <label className="text-[11px] font-bold text-[#231710] block mb-1">اسم الموظف *</label>
              <input
                required
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="الاسم الثلاثي للموظف"
                className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="text-[11px] font-bold text-[#231710] block mb-1">المسمى الوظيفي</label>
              <input
                value={empJob}
                onChange={(e) => setEmpJob(e.target.value)}
                placeholder="كاشير / باريستا / عامل تحميص"
                className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-[#231710] block mb-1">رقم الهاتف</label>
              <input
                value={empPhone}
                onChange={(e) => setEmpPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-[#231710] block mb-1">
                الراتب الشهري ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={empSalary}
                onChange={(e) => setEmpSalary(e.target.value)}
                className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
              />
            </div>
            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={saving || !empName.trim()}
                className="w-full min-h-[38px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-45 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{saving ? 'جاري الحفظ...' : 'حفظ موظف'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search + Employees Table */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#231710]">
          كشف الموظفين والرواتب ({filtered.length})
        </span>
        <div className="relative sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#6B5644] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم، الكود، الوظيفة أو الهاتف..."
            className="w-full min-h-[36px] bg-white border border-[#E8E0D5] rounded-lg pr-8 pl-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E8E0D5] bg-white">
        <table className="w-full text-right text-xs border-collapse">
          <thead className="bg-[#FAF6F0] border-b border-[#E8E0D5] font-bold text-[#231710]">
            <tr>
              <th className="p-3">الكود</th>
              <th className="p-3">اسم الموظف</th>
              <th className="p-3">الوظيفة</th>
              <th className="p-3">الهاتف</th>
              <th className="p-3">الراتب الشهري</th>
              <th className="p-3">الحالة</th>
              {canMutate && <th className="p-3">إجراءات</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2ECE2]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canMutate ? 7 : 6} className="p-6 text-center text-[#6B5644]">
                  لا يوجد موظفون مسجلون مطابقون للبحث
                </td>
              </tr>
            ) : (
              filtered.map((em) => {
                const isEditing = editingId === em.id;
                const isActive = em.active !== false;
                return (
                  <tr key={em.id} className={!isActive ? 'opacity-60 bg-slate-50/50' : 'hover:bg-[#FAF6F0]/50'}>
                    <td className="p-3 font-mono text-[11px] font-bold text-[#6B5644]">{em.code}</td>
                    <td className="p-3 font-bold text-[#231710]">
                      {isEditing ? (
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs font-bold"
                        />
                      ) : (
                        em.name
                      )}
                    </td>
                    <td className="p-3 text-[#5C493C]">
                      {isEditing ? (
                        <input
                          value={editJob}
                          onChange={(e) => setEditJob(e.target.value)}
                          className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs"
                        />
                      ) : (
                        em.jobTitle
                      )}
                    </td>
                    <td className="p-3 tabular-nums text-[#5C493C]">
                      {isEditing ? (
                        <input
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="01xxxxxxxxx"
                          className="w-32 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs"
                        />
                      ) : em.phone ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-[#9A6836]" />
                          {em.phone}
                        </span>
                      ) : (
                        <span className="text-slate-400">غير مسجل</span>
                      )}
                    </td>
                    <td className="p-3 font-bold text-emerald-700 tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={editSalary}
                          onChange={(e) => setEditSalary(e.target.value)}
                          className="w-24 bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1 text-xs font-bold"
                        />
                      ) : (
                        `${Number(em.monthlySalary || 0).toLocaleString('ar-EG')} ${currency}`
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
                        {isActive ? 'نشط' : 'موقوف'}
                      </span>
                    </td>
                    {canMutate && (
                      <td className="p-3">
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleSaveEdit(em.id)}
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
                                onSaveEmployees(
                                  employees.map((x) =>
                                    x.id === em.id ? { ...x, active: !isActive } : x
                                  ),
                                  isActive ? 'تم إيقاف الموظف' : 'تم إعادة تفعيل الموظف'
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
                                setEditingId(em.id);
                                setEditName(em.name);
                                setEditJob(em.jobTitle || '');
                                setEditPhone(em.phone || '');
                                setEditSalary(String(em.monthlySalary || 0));
                              }}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                onSaveEmployees(
                                  employees.filter((x) => x.id !== em.id),
                                  'تم حذف سجل الموظف'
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
