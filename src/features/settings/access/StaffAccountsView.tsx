'use client';

import React from 'react';
import {
  BadgeCheck,
  Edit3,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
} from 'lucide-react';
import type { CustomRoleDefinition, StaffAccountPublic } from '@/types/store';
import {
  CUSTOM_ROLE_COLORS,
  PermissionsWorkspaceTab,
  ROLE_META,
  StaffStatsSummary,
} from './access.constants';

interface StaffAccountsViewProps {
  staffCount: number;
  staffStats: StaffStatsSummary;
  localCustomRolesCount: number;
  loading: boolean;
  submitting: boolean;
  filteredStaff: StaffAccountPublic[];
  customRolesMap: Map<string, CustomRoleDefinition>;
  selectWorkspaceTab: (tabId: PermissionsWorkspaceTab) => void;
  onOpenEditModal: (acc: StaffAccountPublic) => void;
  onToggleActive: (acc: StaffAccountPublic) => void;
  onDeleteStaff: (acc: StaffAccountPublic) => void;
}

export default function StaffAccountsView({
  staffCount,
  staffStats,
  localCustomRolesCount,
  loading,
  submitting,
  filteredStaff,
  customRolesMap,
  selectWorkspaceTab,
  onOpenEditModal,
  onToggleActive,
  onDeleteStaff,
}: StaffAccountsViewProps) {
  return (
    <div className="space-y-4">
      {/* Compact Hairline 4-Cell Summary Ribbon */}
      <div className="rounded-2xl border border-[#E8E0D5] overflow-hidden bg-white">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[#E8E0D5] tabular-nums">
          <div className="p-3 space-y-0.5">
            <span className="text-[11px] font-bold text-[#6B5A4E] block">إجمالي الحسابات</span>
            <span className="text-lg font-black text-[#231710]">{staffCount} عضو</span>
          </div>
          <div className="p-3 space-y-0.5">
            <span className="text-[11px] font-bold text-[#6B5A4E] block">الحسابات النشطة</span>
            <span className="text-lg font-black text-emerald-700">
              {staffStats.activeCount} نشط
            </span>
          </div>
          <div className="p-3 space-y-0.5">
            <span className="text-[11px] font-bold text-[#6B5A4E] block">الحسابات الموقوفة</span>
            <span className="text-lg font-black text-rose-700">
              {staffStats.inactiveCount} موقوف
            </span>
          </div>
          <div className="p-3 space-y-0.5">
            <span className="text-[11px] font-bold text-[#6B5A4E] block">
              الأدوار المخصصة المضافة
            </span>
            <span className="text-lg font-black text-[#9A6836]">
              {localCustomRolesCount} دور مخصص
            </span>
          </div>
        </div>
      </div>

      {/* Clean Accounting-Style Staff Table */}
      <div className="ds-table-wrap">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr>
                <th>الموظف والملاحظات</th>
                <th>اسم المستخدم</th>
                <th>الدور الوظيفي ونطاق الدخول</th>
                <th>الحالة</th>
                <th>آخر تسجيل دخول</th>
                <th className="!text-left">إجراءات التحكم والأمان</th>
              </tr>
            </thead>
            <tbody>
              {loading && staffCount === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-[#6B5A4E] font-bold">
                    جاري تحميل حسابات الموظفين...
                  </td>
                </tr>
              ) : filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-[#6B5A4E] font-bold">
                    لا توجد حسابات مطابقة للبحث أو الفلتر المحدد
                  </td>
                </tr>
              ) : (
                filteredStaff.map((acc) => {
                  const customRoleObj = acc.customRoleId
                    ? customRolesMap.get(acc.customRoleId)
                    : undefined;
                  const meta = ROLE_META[acc.role] || ROLE_META.cashier;
                  const customStyle = customRoleObj
                    ? CUSTOM_ROLE_COLORS[customRoleObj.color || 'purple']
                    : null;
                  return (
                    <tr key={acc.id}>
                      <td>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-[#231710]">{acc.displayName}</span>
                          {(acc.isImmutableSuperAdmin || acc.id === 'staff-immutable-wesam') && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-extrabold text-blue-800">
                              <ShieldCheck className="w-3 h-3" />
                              أدمن مطلق محصّن
                            </span>
                          )}
                          {acc.isPrimary && (
                            <span className="rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[11px] font-bold text-[#9A6836]">
                              تأسيسي
                            </span>
                          )}
                          {acc.requiresPasswordChange && (
                            <span className="rounded-md bg-rose-50 border border-rose-300 px-2 py-0.5 text-[11px] font-extrabold text-rose-800">
                              كلمة مرور ضعيفة — يلزم التغيير
                            </span>
                          )}
                        </div>
                        {(acc.phone || acc.notes) && (
                          <div className="mt-0.5 text-[11px] text-[#6B5A4E]">
                            {[acc.phone, acc.notes].filter(Boolean).join(' • ')}
                          </div>
                        )}
                      </td>

                      <td className="font-mono font-bold text-[#231710]" dir="ltr">
                        @{acc.username}
                      </td>

                      <td>
                        {customRoleObj && customStyle ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => selectWorkspaceTab(`custom:${customRoleObj.id}`)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold cursor-pointer hover:opacity-85 ${customStyle.badgeClass}`}
                              title="عرض وتعديل صلاحيات هذا الدور المخصص"
                            >
                              <BadgeCheck className="w-3 h-3" />
                              <span>{customRoleObj.name}</span>
                            </button>
                            <span className="text-[11px] text-[#8A735E]">
                              ({customRoleObj.permissions.length} صلاحية مخصصة)
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[11px] text-[#8A735E]">{meta.portalLabel}</span>
                          </div>
                        )}
                      </td>

                      <td>
                        {acc.active !== false ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                            نشط
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
                            موقوف
                          </span>
                        )}
                      </td>

                      <td className="text-[#6B5A4E] tabular-nums">
                        {acc.lastLoginAt
                          ? new Date(acc.lastLoginAt).toLocaleString('ar-EG', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })
                          : 'لم يسجل دخول بعد'}
                      </td>

                      <td>
                        {acc.isImmutableSuperAdmin || acc.id === 'staff-immutable-wesam' ? (
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-extrabold text-blue-900">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>محصّن ضد الحذف أو الإيقاف</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenEditModal(acc)}
                              className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-[#E8E0D5] bg-white hover:bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-bold text-[#231710] transition cursor-pointer"
                              title="تغيير كلمة المرور (متاح لصاحب الحساب فقط)"
                            >
                              <Edit3 className="h-3 w-3 text-[#9A6836]" />
                              <span>كلمة المرور</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenEditModal(acc)}
                              className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-[#E8E0D5] bg-white hover:bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-bold text-[#231710] transition cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3 text-[#9A6836]" />
                              <span>تعديل / الدور</span>
                            </button>

                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => onToggleActive(acc)}
                              className={`min-h-[30px] inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                                acc.active !== false
                                  ? 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                              }`}
                            >
                              {acc.active !== false ? (
                                <>
                                  <UserMinus className="h-3 w-3" />
                                  <span>إيقاف</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3 w-3" />
                                  <span>تفعيل</span>
                                </>
                              )}
                            </button>

                            {!acc.isPrimary && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => onDeleteStaff(acc)}
                                className="min-h-[30px] inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                                title="حذف الحساب نهائياً"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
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
