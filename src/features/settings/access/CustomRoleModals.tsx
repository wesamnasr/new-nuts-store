'use client';

import React from 'react';
import { Save, Sparkles, X } from 'lucide-react';
import type {
  AdminPermissionId,
  CustomRoleDefinition,
  NonAdminStaffRole,
} from '@/types/store';
import { ALL_DASHBOARD_PERMISSIONS, DASHBOARD_PERMISSION_META } from '@/lib/permissions';
import {
  CUSTOM_ROLE_COLORS,
  CUSTOM_ROLE_TEMPLATES,
  ROLE_META,
  StaffStatsSummary,
} from './access.constants';

interface CustomRoleModalsProps {
  showRoleModal: boolean;
  setShowRoleModal: (show: boolean) => void;
  editingCustomRoleId: string | null;
  roleFormName: string;
  setRoleFormName: (v: string) => void;
  roleFormDesc: string;
  setRoleFormDesc: (v: string) => void;
  roleFormBase: NonAdminStaffRole;
  setRoleFormBase: (v: NonAdminStaffRole) => void;
  roleFormColor: NonNullable<CustomRoleDefinition['color']>;
  setRoleFormColor: (v: NonNullable<CustomRoleDefinition['color']>) => void;
  roleFormPerms: AdminPermissionId[];
  setRoleFormPerms: React.Dispatch<React.SetStateAction<AdminPermissionId[]>>;
  isSavingPermissions: boolean;
  onApplyTemplate: (tpl: (typeof CUSTOM_ROLE_TEMPLATES)[number]) => void;
  onSaveCustomRoleModal: (e: React.FormEvent) => void;
  confirmDeleteRole: CustomRoleDefinition | null;
  setConfirmDeleteRole: (role: CustomRoleDefinition | null) => void;
  staffStats: StaffStatsSummary;
  onConfirmDeleteCustomRole: () => void;
}

export default function CustomRoleModals({
  showRoleModal,
  setShowRoleModal,
  editingCustomRoleId,
  roleFormName,
  setRoleFormName,
  roleFormDesc,
  setRoleFormDesc,
  roleFormBase,
  setRoleFormBase,
  roleFormColor,
  setRoleFormColor,
  roleFormPerms,
  setRoleFormPerms,
  isSavingPermissions,
  onApplyTemplate,
  onSaveCustomRoleModal,
  confirmDeleteRole,
  setConfirmDeleteRole,
  staffStats,
  onConfirmDeleteCustomRole,
}: CustomRoleModalsProps) {
  return (
    <>
      {showRoleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-[#E8E0D5] bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#FAF6F0] border-b border-[#E8E0D5] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#9A6836]" />
                <h3 className="text-sm font-black text-[#231710]">
                  {editingCustomRoleId ? 'تعديل الدور الوظيفي المخصص' : 'إنشاء دور وظيفي جديد'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="p-1 rounded-lg text-[#6B5A4E] hover:text-[#231710] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={onSaveCustomRoleModal}
              className="p-5 space-y-4 overflow-y-auto flex-1"
            >
              {!editingCustomRoleId && (
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold text-[#6B5A4E]">
                    قوالب أدوار جاهزة (اضغط للتعبئة السريعة أو اكتب دوراً مخصصاً):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {CUSTOM_ROLE_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => onApplyTemplate(tpl)}
                        className="px-2.5 py-1 rounded-lg bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-[11px] font-bold text-[#231710] transition cursor-pointer"
                      >
                        + {tpl.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    اسم الدور الوظيفي *
                  </label>
                  <input
                    type="text"
                    required
                    value={roleFormName}
                    onChange={(e) => setRoleFormName(e.target.value)}
                    placeholder="مثال: مشرف فرع / مدير مخزن / مسؤول تسويق"
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-bold text-[#231710] focus:border-[#231710] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    مستوى الوصول الأساسي بالنظام *
                  </label>
                  <select
                    value={roleFormBase}
                    onChange={(e) => setRoleFormBase(e.target.value as NonAdminStaffRole)}
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs font-bold text-[#231710] focus:border-[#231710] focus:outline-none"
                  >
                    <option value="accountant">إداري / مراجعة وتقارير (الأكثر مرونة)</option>
                    <option value="cashier">مبيعات وكاشير (نقطة البيع والطلبات)</option>
                    <option value="supplier">توريد ومخزون (المشتريات والأصناف)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-[#231710]">
                    وصف مختصر للدور (اختياري)
                  </label>
                  <input
                    type="text"
                    value={roleFormDesc}
                    onChange={(e) => setRoleFormDesc(e.target.value)}
                    placeholder="مثال: يتابع الطلبات والمخزون والورديات بدون صلاحية حذف الإعدادات"
                    className="w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-xs text-[#231710] focus:border-[#231710] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-[#231710]">لون تمييز الدور</span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    Object.keys(CUSTOM_ROLE_COLORS) as Array<
                      NonNullable<CustomRoleDefinition['color']>
                    >
                  ).map((cKey) => {
                    const c = CUSTOM_ROLE_COLORS[cKey];
                    const active = roleFormColor === cKey;
                    return (
                      <button
                        key={cKey}
                        type="button"
                        onClick={() => setRoleFormColor(cKey)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                          active
                            ? 'border-[#231710] bg-[#231710] text-white'
                            : 'border-[#E8E0D5] bg-white text-[#231710] hover:bg-[#FAF6F0]'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${c.dotClass}`} />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#231710]">
                    الصفحات والصلاحيات الممنوحة ({roleFormPerms.length}/
                    {ALL_DASHBOARD_PERMISSIONS.length})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRoleFormPerms([...ALL_DASHBOARD_PERMISSIONS])}
                      className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      تحديد الكل
                    </button>
                    <span className="text-[#E8E0D5]">|</span>
                    <button
                      type="button"
                      onClick={() => setRoleFormPerms([])}
                      className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                    >
                      إلغاء الكل
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DASHBOARD_PERMISSION_META.map((perm) => {
                    const checked = roleFormPerms.includes(perm.id);
                    return (
                      <label
                        key={perm.id}
                        className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                          checked
                            ? 'border-emerald-300 bg-emerald-50/60'
                            : 'border-[#E8E0D5] bg-white hover:bg-[#FAF6F0]/60'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setRoleFormPerms((prev) =>
                              prev.includes(perm.id)
                                ? prev.filter((id) => id !== perm.id)
                                : [...prev, perm.id]
                            )
                          }
                          className="mt-0.5 w-3.5 h-3.5 accent-[#231710] cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-[#231710]">{perm.label}</div>
                          <div className="text-[10px] text-[#6B5A4E]">{perm.badgeCategory}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E8E0D5] pt-3.5">
                <button
                  type="button"
                  onClick={() => setShowRoleModal(false)}
                  className="rounded-xl border border-[#E8E0D5] bg-white px-4 py-2 text-xs font-bold text-[#231710] hover:bg-[#FAF6F0] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingPermissions}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#231710] px-5 py-2 text-xs font-bold text-white hover:bg-[#3a261b] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    {isSavingPermissions
                      ? 'جاري الحفظ...'
                      : editingCustomRoleId
                        ? 'حفظ تعديلات الدور'
                        : 'إنشاء وتفعيل الدور'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDeleteRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#E8E0D5] bg-white shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <span className="text-sm font-black text-rose-900">تأكيد حذف الدور الوظيفي</span>
              <button
                type="button"
                onClick={() => setConfirmDeleteRole(null)}
                className="text-rose-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-[#231710]">
              <p className="font-bold">
                هل تريد حذف الدور المخصص «{confirmDeleteRole.name}» نهائياً؟
              </p>
              <p className="text-[#6B5A4E] leading-relaxed">
                {(staffStats.customCounts[confirmDeleteRole.id] || 0) > 0
                  ? `يوجد حالياً ${staffStats.customCounts[confirmDeleteRole.id]} عضو مرتبط بهذا الدور؛ سيتم تحويلهم تلقائياً إلى المستوى الأساسي (${ROLE_META[confirmDeleteRole.baseRole].label}) دون حذف حساباتهم.`
                  : 'لا يوجد أي موظفين مرتبطين بهذا الدور حالياً، وسيتم حذفه من فهرس الأدوار والمصفوفة فوراً.'}
              </p>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E0D5]">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteRole(null)}
                  className="rounded-xl border border-[#E8E0D5] bg-white px-4 py-2 text-xs font-bold text-[#231710] hover:bg-[#FAF6F0] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={isSavingPermissions}
                  onClick={onConfirmDeleteCustomRole}
                  className="rounded-xl bg-rose-700 hover:bg-rose-800 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  تأكيد الحذف
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
