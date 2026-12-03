'use client';

import React, { useMemo, useState } from 'react';
import { Edit3, Filter, Search, Trash2 } from 'lucide-react';
import type { Coupon } from '@/types/store';
import { stripUiEmojis } from '@/lib/defaults';
import { preventEnterFormSubmit } from '@/lib/form-guards';

interface AdminCouponsTabProps {
  coupons: Coupon[];
  isFullAdmin: boolean;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
}

export default function AdminCouponsTab({
  coupons,
  isFullAdmin,
  updateStorePayload,
}: AdminCouponsTabProps) {
  const [couponSearch, setCouponSearch] = useState('');
  const [couponStatusFilter, setCouponStatusFilter] = useState<'all' | 'active' | 'inactive' | 'expired'>('all');
  const [couponTypeFilter, setCouponTypeFilter] = useState<'all' | 'percentage' | 'fixed'>('all');
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponType, setNewCouponType] = useState<'percentage' | 'fixed'>('percentage');
  const [newCouponVal, setNewCouponVal] = useState(10);
  const [newCouponMin, setNewCouponMin] = useState(300);
  const [newCouponDesc, setNewCouponDesc] = useState('');
  const [newCouponExpiresAt, setNewCouponExpiresAt] = useState('');
  const [newCouponMaxUses, setNewCouponMaxUses] = useState('');

  const filteredCoupons = useMemo(() => {
    return coupons.filter((c) => {
      const isExpiredByDate = Boolean(c.expiresAt && new Date(c.expiresAt).getTime() < Date.now());
      const isMaxedOut = Boolean(
        typeof c.maxUses === 'number' && c.maxUses > 0 && (c.usedCount || 0) >= c.maxUses
      );
      if (couponStatusFilter === 'active' && (!c.active || isExpiredByDate || isMaxedOut)) {
        return false;
      }
      if (couponStatusFilter === 'inactive' && c.active) return false;
      if (couponStatusFilter === 'expired' && !isExpiredByDate && !isMaxedOut) return false;
      if (couponTypeFilter !== 'all' && c.discountType !== couponTypeFilter) return false;
      if (couponSearch.trim()) {
        const q = couponSearch.trim().toLowerCase();
        return (
          c.code.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [coupons, couponStatusFilter, couponTypeFilter, couponSearch]);

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingCoupon) {
      const updated = coupons.map((c) => (c.id === editingCoupon.id ? editingCoupon : c));
      await updateStorePayload({ coupons: updated }, 'تم حفظ تعديلات الكوبون');
      setEditingCoupon(null);
      return;
    }

    if (!newCouponCode.trim()) return;
    const parsedMaxUses =
      newCouponMaxUses.trim() !== '' && Number(newCouponMaxUses) > 0
        ? Math.floor(Number(newCouponMaxUses))
        : undefined;
    const parsedExpiresAt = newCouponExpiresAt.trim()
      ? new Date(`${newCouponExpiresAt.trim()}T23:59:59`).toISOString()
      : undefined;

    const created: Coupon = {
      id: `coup-${Date.now()}`,
      code: newCouponCode.trim().toUpperCase(),
      discountType: newCouponType,
      value: Number(newCouponVal),
      minOrderAmount: Number(newCouponMin),
      active: true,
      description:
        newCouponDesc.trim() ||
        `خصم ${newCouponVal}${newCouponType === 'percentage' ? '%' : ' ج.م'} للطلبات فوق ${newCouponMin} ج.م`,
      expiresAt: parsedExpiresAt,
      maxUses: parsedMaxUses,
      usedCount: 0,
    };
    await updateStorePayload({ coupons: [...coupons, created] }, 'تمت إضافة كود الخصم الجديد');
    setNewCouponCode('');
    setNewCouponDesc('');
    setNewCouponExpiresAt('');
    setNewCouponMaxUses('');
  };

  return (
    <div className={`grid grid-cols-1 ${isFullAdmin ? 'lg:grid-cols-3' : ''} gap-4`}>
      {isFullAdmin && (
        <form
          onSubmit={handleSaveCoupon}
          onKeyDown={preventEnterFormSubmit}
          className="bg-white p-4 sm:p-5 rounded-2xl border border-brand-200 space-y-3 h-fit shadow-subtle"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-black text-sm text-brand-950">
              {editingCoupon ? `تعديل كوبون: ${editingCoupon.code}` : '+ إضافة كود خصم جديد'}
            </h3>
            {editingCoupon && (
              <button
                type="button"
                onClick={() => setEditingCoupon(null)}
                className="text-xs text-red-600 font-bold"
              >
                إلغاء
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold mb-1">كود الخصم *</label>
              <input
                type="text"
                required
                value={editingCoupon ? editingCoupon.code : newCouponCode}
                onChange={(e) =>
                  editingCoupon
                    ? setEditingCoupon({
                        ...editingCoupon,
                        code: e.target.value.toUpperCase(),
                      })
                    : setNewCouponCode(e.target.value)
                }
                placeholder="RAMADAN20"
                className="w-full min-h-[40px] bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1.5 text-xs font-mono uppercase font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">نوع الخصم</label>
              <select
                value={editingCoupon ? editingCoupon.discountType : newCouponType}
                onChange={(e) =>
                  editingCoupon
                    ? setEditingCoupon({
                        ...editingCoupon,
                        discountType: e.target.value as 'percentage' | 'fixed',
                      })
                    : setNewCouponType(e.target.value as 'percentage' | 'fixed')
                }
                className="w-full min-h-[40px] bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              >
                <option value="percentage">نسبة مئوية (%)</option>
                <option value="fixed">مبلغ ثابت (ج.م)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold mb-1">قيمة الخصم</label>
              <input
                type="number"
                value={editingCoupon ? editingCoupon.value : newCouponVal}
                onChange={(e) =>
                  editingCoupon
                    ? setEditingCoupon({ ...editingCoupon, value: Number(e.target.value) })
                    : setNewCouponVal(Number(e.target.value))
                }
                className="w-full min-h-[40px] bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">الحد الأدنى للطلب (ج.م)</label>
              <input
                type="number"
                value={editingCoupon ? editingCoupon.minOrderAmount : newCouponMin}
                onChange={(e) =>
                  editingCoupon
                    ? setEditingCoupon({
                        ...editingCoupon,
                        minOrderAmount: Number(e.target.value),
                      })
                    : setNewCouponMin(Number(e.target.value))
                }
                className="w-full min-h-[40px] bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold mb-1">
                تاريخ الانتهاء (اختياري)
              </label>
              <input
                type="date"
                value={
                  editingCoupon
                    ? editingCoupon.expiresAt
                      ? editingCoupon.expiresAt.slice(0, 10)
                      : ''
                    : newCouponExpiresAt
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (editingCoupon) {
                    setEditingCoupon({
                      ...editingCoupon,
                      expiresAt: val ? new Date(`${val}T23:59:59`).toISOString() : undefined,
                    });
                  } else {
                    setNewCouponExpiresAt(val);
                  }
                }}
                className="w-full min-h-[40px] bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">
                الحد الأقصى للاستخدام (اختياري)
              </label>
              <input
                type="number"
                min={1}
                placeholder="غير محدود (∞)"
                value={
                  editingCoupon
                    ? editingCoupon.maxUses !== undefined
                      ? editingCoupon.maxUses
                      : ''
                    : newCouponMaxUses
                }
                onChange={(e) => {
                  const raw = e.target.value;
                  if (editingCoupon) {
                    setEditingCoupon({
                      ...editingCoupon,
                      maxUses: raw && Number(raw) > 0 ? Math.floor(Number(raw)) : undefined,
                    });
                  } else {
                    setNewCouponMaxUses(raw);
                  }
                }}
                className="w-full min-h-[40px] bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1.5 text-xs font-bold"
              />
            </div>
          </div>

          {editingCoupon && (
            <div className="bg-brand-50 p-2.5 rounded-xl border border-brand-200 flex items-center justify-between text-xs">
              <div>
                <span className="text-brand-600 font-bold">مرات الاستخدام الفعلي: </span>
                <strong className="font-black text-brand-950">
                  {editingCoupon.usedCount || 0} مرة
                </strong>
              </div>
              {(editingCoupon.usedCount || 0) > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setEditingCoupon({
                      ...editingCoupon,
                      usedCount: 0,
                    })
                  }
                  className="min-h-[36px] text-[11px] bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 font-extrabold px-2.5 py-1 rounded-lg"
                >
                  تصفير العداد ↺
                </button>
              )}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold mb-1">وصف العرض الترويجي</label>
            <input
              type="text"
              value={editingCoupon ? editingCoupon.description : newCouponDesc}
              onChange={(e) =>
                editingCoupon
                  ? setEditingCoupon({ ...editingCoupon, description: e.target.value })
                  : setNewCouponDesc(e.target.value)
              }
              placeholder="خصم خاص لعملاء المحمصة..."
              className="w-full min-h-[40px] bg-brand-50 border border-brand-200 rounded-lg px-2.5 py-1.5 text-xs"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[42px] bg-pistachio-600 hover:bg-pistachio-700 text-white font-extrabold py-2 rounded-xl text-xs"
          >
            {editingCoupon ? 'حفظ تعديلات الكوبون' : '+ إضافة كود الخصم'}
          </button>
        </form>
      )}

      {/* Coupons Filter Bar & Data Table */}
      <div className={`${isFullAdmin ? 'lg:col-span-2' : ''} bg-white p-4 sm:p-5 rounded-2xl border border-brand-200 space-y-3 h-fit shadow-subtle`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-brand-800" />
            <h3 className="text-sm font-black text-brand-950">
              جدول الكوبونات وأكواد الخصم ({filteredCoupons.length} من {coupons.length})
            </h3>
          </div>

          {(couponSearch ||
            couponStatusFilter !== 'all' ||
            couponTypeFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setCouponSearch('');
                setCouponStatusFilter('all');
                setCouponTypeFilter('all');
              }}
              className="text-xs bg-red-50 text-red-700 font-bold px-2.5 py-1 rounded-lg"
            >
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B5A4E] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={couponSearch}
              onChange={(e) => setCouponSearch(e.target.value)}
              placeholder="ابحث بكود الخصم أو الوصف..."
              className="w-full bg-white border border-[#E8E0D5] rounded-xl pr-8 pl-3 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
            />
          </div>

          <select
            value={couponStatusFilter}
            onChange={(e) =>
              setCouponStatusFilter(
                e.target.value as 'all' | 'active' | 'inactive' | 'expired'
              )
            }
            className="bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
          >
            <option value="all">الحالة: جميع الكوبونات</option>
            <option value="active">الكوبونات الفعالة والصالحة</option>
            <option value="inactive">الكوبونات المتوقفة يدوياً</option>
            <option value="expired">منتهية الصلاحية / مكتملة الحد</option>
          </select>

          <select
            value={couponTypeFilter}
            onChange={(e) =>
              setCouponTypeFilter(e.target.value as 'all' | 'percentage' | 'fixed')
            }
            className="bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
          >
            <option value="all">النوع: كل أنواع الخصم</option>
            <option value="percentage">نسبة مئوية (%)</option>
            <option value="fixed">مبلغ ثابت (ج.م)</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E8E0D5]">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                <th className="p-2.5 whitespace-nowrap">كود الخصم</th>
                <th className="p-2.5 whitespace-nowrap">قيمة الخصم</th>
                <th className="p-2.5 whitespace-nowrap">الحد الأدنى</th>
                <th className="p-2.5 whitespace-nowrap">الاستخدام والصلاحية</th>
                <th className="p-2.5">الوصف الترويجي</th>
                <th className="p-2.5 whitespace-nowrap text-center">الحالة</th>
                {isFullAdmin && (
                  <th className="p-2.5 whitespace-nowrap text-center">إجراءات</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]">
              {filteredCoupons.map((c) => {
                const used = c.usedCount || 0;
                const max = typeof c.maxUses === 'number' && c.maxUses > 0 ? c.maxUses : null;
                const isMaxedOut = Boolean(max !== null && used >= max);
                const isExpiredByDate = Boolean(
                  c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()
                );
                const usagePct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;

                return (
                  <tr key={c.id} className="hover:bg-[#FAF6F0]/70 transition">
                    <td className="p-2.5 whitespace-nowrap">
                      <span className="font-mono font-bold text-xs text-[#231710] bg-[#FAF6F0] px-2.5 py-1 rounded-lg border border-[#E8E0D5]">
                        {c.code}
                      </span>
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <div className="font-bold text-pistachio-700">
                        {c.discountType === 'percentage' ? `${c.value}%` : `${c.value} ج.م`}
                      </div>
                      <div className="text-[11px] text-[#6B5A4E]">
                        {c.discountType === 'percentage' ? 'نسبة مئوية' : 'مبلغ ثابت'}
                      </div>
                    </td>
                    <td className="p-2.5 whitespace-nowrap font-bold text-[#231710]">
                      {c.minOrderAmount} ج.م
                    </td>
                    <td className="p-2.5 whitespace-nowrap min-w-[140px]">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className={isMaxedOut ? 'text-red-700 font-bold' : 'text-[#231710]'}>
                            الاستخدام: {used} / {max ?? 'مفتوح'}
                          </span>
                          {isMaxedOut && (
                            <span className="bg-red-100 text-red-700 px-1.5 py-0.5 rounded text-[11px] font-bold">
                              مكتمل الحد
                            </span>
                          )}
                        </div>
                        {max !== null && (
                          <div className="w-full h-1.5 bg-[#FAF6F0] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isMaxedOut ? 'bg-red-500' : 'bg-pistachio-600'
                              }`}
                              style={{ width: `${usagePct}%` }}
                            />
                          </div>
                        )}
                        <div className="text-[11px]">
                          {c.expiresAt ? (
                            isExpiredByDate ? (
                              <span className="text-red-600 font-bold">
                                منتهي ({c.expiresAt.slice(0, 10)})
                              </span>
                            ) : (
                              <span className="text-[#9A6836] font-bold">
                                ينتهي: {c.expiresAt.slice(0, 10)}
                              </span>
                            )
                          ) : (
                            <span className="text-[#6B5A4E]">مفتوح المدة</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-2.5 text-xs text-[#6B5A4E]">{stripUiEmojis(c.description || '')}</td>
                    <td className="p-2.5 whitespace-nowrap text-center">
                      <button
                        type="button"
                        disabled={!isFullAdmin}
                        onClick={() => {
                          if (!isFullAdmin) return;
                          const updated = coupons.map((item) =>
                            item.id === c.id ? { ...item, active: !item.active } : item
                          );
                          updateStorePayload(
                            { coupons: updated },
                            'تم تحديث حالة تفعيل الكوبون'
                          );
                        }}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                          c.active && !isExpiredByDate && !isMaxedOut
                            ? 'bg-pistachio-50 text-pistachio-700 border-pistachio-200'
                            : c.active && (isExpiredByDate || isMaxedOut)
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-[#FAF6F0] text-[#6B5A4E] border-[#E8E0D5]'
                        }`}
                      >
                        {!c.active
                          ? 'متوقف'
                          : isExpiredByDate
                          ? 'منتهي الصلاحية'
                          : isMaxedOut
                          ? 'مكتمل العدد'
                          : 'فعال'}
                      </button>
                    </td>
                    {isFullAdmin && (
                      <td className="p-2.5 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingCoupon(c)}
                            className="p-1.5 bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-[#231710] rounded-lg"
                            title="تعديل"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = coupons.filter((item) => item.id !== c.id);
                              updateStorePayload({ coupons: updated }, 'تم حذف الكوبون');
                            }}
                            className="text-red-500 hover:bg-red-50 p-1.5 rounded-lg"
                            title="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
