'use client';

import React from 'react';
import { KeyRound, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { CustomRoleDefinition, StaffAccountPublic } from '@/types/store';

interface StaffAccountModalsProps {
  localCustomRoles: CustomRoleDefinition[];
  submitting: boolean;
  showCreateModal: boolean;
  setShowCreateModal: (show: boolean) => void;
  newDisplayName: string;
  setNewDisplayName: (v: string) => void;
  newRoleChoice: string;
  setNewRoleChoice: (v: string) => void;
  newUsername: string;
  setNewUsername: (v: string) => void;
  newEmail?: string;
  setNewEmail?: (v: string) => void;
  newPassword: string;
  setNewPassword: (v: string) => void;
  newPhone: string;
  setNewPhone: (v: string) => void;
  newNotes: string;
  setNewNotes: (v: string) => void;
  onCreateStaff: (e: React.FormEvent) => void;
  editingAccount: StaffAccountPublic | null;
  setEditingAccount: (acc: StaffAccountPublic | null) => void;
  editDisplayName: string;
  setEditDisplayName: (v: string) => void;
  editUsername: string;
  setEditUsername: (v: string) => void;
  editEmail?: string;
  setEditEmail?: (v: string) => void;
  editRoleChoice: string;
  setEditRoleChoice: (v: string) => void;
  editPassword: string;
  setEditPassword: (v: string) => void;
  editPhone: string;
  setEditPhone: (v: string) => void;
  editNotes: string;
  setEditNotes: (v: string) => void;
  onSaveEdit: (e: React.FormEvent) => void;
}

export default function StaffAccountModals({
  localCustomRoles,
  submitting,
  showCreateModal,
  setShowCreateModal,
  newDisplayName,
  setNewDisplayName,
  newRoleChoice,
  setNewRoleChoice,
  newUsername,
  setNewUsername,
  newEmail = '',
  setNewEmail,
  newPassword,
  setNewPassword,
  newPhone,
  setNewPhone,
  newNotes,
  setNewNotes,
  onCreateStaff,
  editingAccount,
  setEditingAccount,
  editDisplayName,
  setEditDisplayName,
  editUsername,
  setEditUsername,
  editEmail = '',
  setEditEmail,
  editRoleChoice,
  setEditRoleChoice,
  editPassword,
  setEditPassword,
  editPhone,
  setEditPhone,
  editNotes,
  setEditNotes,
  onSaveEdit,
}: StaffAccountModalsProps) {
  return (
    <>
      {/* CREATE NEW STAFF ACCOUNT MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-[#E8E0D5] bg-white shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#9A6836]" />
                <h3 className="text-sm font-black text-[#231710]">تسجيل حساب موظف جديد</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-[#6B5A4E] hover:text-[#231710] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={onCreateStaff} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    الاسم التعريفي للموظف *
                  </label>
                  <input
                    type="text"
                    required
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="الاسم كما يظهر في الورديات"
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs text-[#231710] focus:border-[#231710] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    الدور الوظيفي *
                  </label>
                  <select
                    value={newRoleChoice}
                    onChange={(e) => setNewRoleChoice(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-bold text-[#231710] focus:border-[#231710] focus:outline-none"
                  >
                    <optgroup label="الأدوار الأساسية للنظام">
                      <option value="cashier">كاشير فقط (نقطة البيع والورديات)</option>
                      <option value="admin">مدير عام (كامل الإدارة بدون التحكم في الحسابات)</option>
                      <option value="super_admin">مدير عام وأدمن (صلاحية كاملة + إدارة الحسابات)</option>
                      <option value="accountant">المحاسب المالي والتدقيق</option>
                      <option value="supplier">مسؤول التوريد والمخزون</option>
                      <option value="delivery_rider">مندوب التوصيل</option>
                    </optgroup>
                    {localCustomRoles.length > 0 && (
                      <optgroup label="الأدوار المخصصة المضافة">
                        {localCustomRoles.map((cr) => (
                          <option key={cr.id} value={`custom:${cr.id}`}>
                            ★ {cr.name} ({cr.permissions.length} صلاحية)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    اسم المستخدم للدخول *
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="staff2"
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-mono text-[#231710] focus:border-[#231710] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    كلمة المرور (8 أحرف أو أرقام فأكثر) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    dir="ltr"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-mono text-[#231710] focus:border-[#231710] focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] text-[#6B5A4E]">
                    يستخدمها الموظف لتسجيل الدخول وفتح ورديته الخاصة في الكاشير
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    البريد الإلكتروني (اختياري)
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    value={newEmail}
                    onChange={(e) => setNewEmail?.(e.target.value)}
                    placeholder="user@hafsahnuts.com"
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-mono text-[#231710] focus:border-[#231710] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    رقم الهاتف (اختياري)
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs text-[#231710] focus:border-[#231710] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    ملاحظات الوردية / الفرع (اختياري)
                  </label>
                  <input
                    type="text"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="مثال: الوردية المسائية"
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs text-[#231710] focus:border-[#231710] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E8E0D5] pt-3.5">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-[#E8E0D5] bg-white px-4 py-2 text-xs font-bold text-[#231710] hover:bg-[#FAF6F0] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#231710] px-5 py-2 text-xs font-bold text-white hover:bg-[#3a261b] disabled:opacity-50 cursor-pointer"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>{submitting ? 'جاري الحفظ...' : 'حفظ وتفعيل الحساب'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT STAFF / ROLE / PASSWORD ROTATION MODAL */}
      {editingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[#E8E0D5] bg-white shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#9A6836]" />
                <h3 className="text-sm font-black text-[#231710]">
                  تعديل بيانات الموظف / الدور / كلمة المرور
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="p-1 rounded-lg text-[#6B5A4E] hover:text-[#231710] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={onSaveEdit} className="p-5 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#231710]">
                  الاسم التعريفي للموظف
                </label>
                <input
                  type="text"
                  required
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    اسم المستخدم
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-mono text-[#231710] outline-none focus:border-[#231710]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    الدور الوظيفي
                  </label>
                  <select
                    value={editRoleChoice}
                    onChange={(e) => setEditRoleChoice(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
                  >
                    <optgroup label="الأدوار الأساسية للنظام">
                      <option value="cashier">كاشير فقط (نقطة البيع والورديات)</option>
                      <option value="admin">مدير عام (كامل الإدارة بدون التحكم في الحسابات)</option>
                      <option value="super_admin">مدير عام وأدمن (صلاحية كاملة + إدارة الحسابات)</option>
                      <option value="accountant">المحاسب المالي</option>
                      <option value="supplier">مسؤول التوريد والمخزون</option>
                      <option value="delivery_rider">مندوب التوصيل</option>
                    </optgroup>
                    {localCustomRoles.length > 0 && (
                      <optgroup label="الأدوار المخصصة المضافة">
                        {localCustomRoles.map((cr) => (
                          <option key={cr.id} value={`custom:${cr.id}`}>
                            ★ {cr.name} ({cr.permissions.length} صلاحية)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#231710]">
                  البريد الإلكتروني (اختياري)
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={editEmail}
                  onChange={(e) => setEditEmail?.(e.target.value)}
                  placeholder="user@hafsahnuts.com"
                  className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-mono text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#231710]">
                  كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)
                </label>
                <input
                  type="password"
                  dir="ltr"
                  minLength={8}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="أدخل كلمة مرور جديدة لتغييرها وإبطال الجلسات القديمة"
                  className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-mono text-[#231710] outline-none focus:border-[#231710]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">رقم الهاتف</label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs text-[#231710] outline-none focus:border-[#231710]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">ملاحظات</label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs text-[#231710] outline-none focus:border-[#231710]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E8E0D5] pt-3.5">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="rounded-xl border border-[#E8E0D5] bg-white px-4 py-2 text-xs font-bold text-[#231710] hover:bg-[#FAF6F0] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#231710] px-5 py-2 text-xs font-bold text-white hover:bg-[#3a261b] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
