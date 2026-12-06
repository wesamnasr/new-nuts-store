'use client';

import React, { useState } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Lock,
  Package,
  Layers,
  Users,
  Clock,
  Eye,
  EyeOff,
  RotateCcw,
  X,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import {
  clearPosOfflineQueue,
  loadPosOfflineSnapshot,
  savePosOfflineSnapshot,
} from '@/lib/pos-offline';
import { clearPosOfflineReturns } from '@/lib/pos-offline-returns';

interface PreLaunchResetSafeguardProps {
  adminToken: string | null;
  onResetComplete?: () => void;
  isSuperAdmin?: boolean;
}

const REQUIRED_PHRASE = 'تصفير البرنامج للبدء من جديد';

export default function PreLaunchResetSafeguard({
  adminToken,
  onResetComplete,
  isSuperAdmin = true,
}: PreLaunchResetSafeguardProps) {
  const { storeData, refreshStore, showToast } = useStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmationInput, setConfirmationInput] = useState('');
  const [clearOrders, setClearOrders] = useState(true);
  const [clearShifts, setClearShifts] = useState(true);
  const [clearExpenses, setClearExpenses] = useState(true);
  const [clearSupplyInvoices, setClearSupplyInvoices] = useState(true);
  const [clearVipMembers, setClearVipMembers] = useState(true);
  const [clearTreasury, setClearTreasury] = useState(true);
  const [resetStockToZero, setResetStockToZero] = useState(false);
  const [clearCatalog, setClearCatalog] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [resultMessage, setResultMessage] = useState<{
    success: boolean;
    text: string;
    purged?: Record<string, number>;
  } | null>(null);

  const ordersCount = Array.isArray(storeData?.orders) ? storeData.orders.length : 0;
  const returnsCount = Array.isArray(storeData?.posReturns) ? storeData.posReturns.length : 0;
  const shiftsCount = Array.isArray(storeData?.posShifts) ? storeData.posShifts.length : 0;
  const expensesCount = Array.isArray(storeData?.posExpenses) ? storeData.posExpenses.length : 0;
  const supplyCount = Array.isArray(storeData?.supplyInvoices) ? storeData.supplyInvoices.length : 0;
  const vipCount = Array.isArray(storeData?.vipMembers) ? storeData.vipMembers.length : 0;

  const productsCount = Array.isArray(storeData?.products) ? storeData.products.length : 0;
  const categoriesCount = Array.isArray(storeData?.categories) ? storeData.categories.length : 0;
  const staffCount = Array.isArray(storeData?.staffAccounts) ? storeData.staffAccounts.length : 0;

  const isPhraseMatching = confirmationInput.trim() === REQUIRED_PHRASE;
  const canConfirm = isPhraseMatching && adminPassword.trim().length > 0 && !isSubmitting;

  const openModal = () => {
    setAdminPassword('');
    setShowPassword(false);
    setConfirmationInput('');
    setModalError('');
    setModalOpen(true);
  };

  const handleExecuteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      setModalError('هذه العملية مقصورة حصرياً على المدير العام فقط');
      return;
    }
    if (!adminPassword.trim()) {
      setModalError('يرجى إدخال كلمة سر المدير العام للمتابعة');
      return;
    }
    if (!isPhraseMatching) {
      setModalError(`يرجى كتابة عبارة التأكيد بدقة: ${REQUIRED_PHRASE}`);
      return;
    }

    setIsSubmitting(true);
    setModalError('');
    setResultMessage(null);

    try {
      const res = await fetch('/api/admin/reset-transactions', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { Authorization: `Bearer ${adminToken}`, 'x-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({
          password: adminPassword,
          confirmationText: confirmationInput.trim(),
          clearOrders,
          clearShifts,
          clearExpenses,
          clearSupplyInvoices,
          clearVipMembers,
          clearTreasury,
          resetStockToZero,
          clearCatalog,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data.error || 'فشل تنفيذ عملية التصفير — تأكد من كلمة السر');
        return;
      }

      // Clear local Desktop SQLite & Browser offline queues + cached orders snapshot so zero old invoices linger
      clearPosOfflineQueue();
      await clearPosOfflineReturns();
      try {
        const snap = await loadPosOfflineSnapshot();
        if (snap) {
          await savePosOfflineSnapshot({
            ...snap,
            recentPosOrders: [],
            posReturns: [],
            activeShift: null,
          });
        }
      } catch {}

      setModalOpen(false);
      setAdminPassword('');
      setConfirmationInput('');
      setResultMessage({
        success: true,
        text:
          data.message ||
          'تم تصفير البرنامج ومسح جميع الفواتير والمرتجعات والبدء من الصفر بنجاح مع الحفاظ الكامل على المنتجات والإعدادات وحسابات الموظفين.',
        purged: data.purged,
      });

      showToast('تم تصفير البرنامج للبدء من جديد بنجاح');
      await refreshStore({ force: true });
      if (onResetComplete) onResetComplete();
    } catch (err: any) {
      setModalError(err?.message || 'تعذر الاتصال بالخادم لإجراء التصفير');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border-2 border-rose-200 overflow-hidden text-[#231710]">
      {/* Header Banner + Direct Trigger Button */}
      <div className="bg-rose-50/70 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-rose-200">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white border border-rose-200 flex items-center justify-center text-rose-700 shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-[#231710] flex items-center flex-wrap gap-2">
              <span>تصفير البرنامج للبدء من جديد (تصفير كامل الفواتير من الصفر)</span>
              <span className="text-[11px] bg-white text-rose-800 border border-rose-200 font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>محمي بكلمة سر المدير العام</span>
              </span>
            </h3>
            <p className="text-xs text-[#6B5644] mt-0.5">
              يمسح جميع فواتير المبيعات (الكاشير والأونلاين)، فواتير المرتجعات، فواتير التوريد، الورديات، المصروفات، القيود، ويعيد ترقيم الفواتير من الصفر.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openModal}
          disabled={!isSuperAdmin}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-40 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition shadow-sm shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
          <span>تصفير البرنامج للبدء من جديد</span>
        </button>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {/* Protected Entities Notice */}
        <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h4 className="text-xs font-bold text-[#231710] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>البيانات المحمية 100% التي لن تُحذف أبداً عند التصفير:</span>
            </h4>
            <p className="text-[11px] text-[#6B5644] leading-relaxed">
              المنتجات والأقسام والأسعار والتكاليف، حسابات الموظفين وكلمات مرورهم، إعدادات الفرع وتصميم الفاتورة، وإعدادات التوصيل والكوبونات.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#231710] tabular-nums shrink-0">
            <span className="px-2.5 py-1 bg-white rounded-lg border border-[#E8E0D5] flex items-center gap-1">
              <Package className="w-3.5 h-3.5 text-[#9A6836]" /> {productsCount} منتج
            </span>
            <span className="px-2.5 py-1 bg-white rounded-lg border border-[#E8E0D5] flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-[#9A6836]" /> {categoriesCount} قسم
            </span>
            <span className="px-2.5 py-1 bg-white rounded-lg border border-[#E8E0D5] flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#9A6836]" /> {staffCount} موظف
            </span>
          </div>
        </div>

        {/* Current Snapshot Metrics */}
        <div>
          <h4 className="text-xs font-black text-[#231710] mb-2 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#C88A4B]" />
            <span>السجلات والفواتير الحالية التي سيتم تصفيرها:</span>
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-center tabular-nums">
            <div className="bg-[#F3ECE1]/60 border border-[#E6DFD3] rounded-xl p-2.5">
              <span className="block text-[11px] font-bold text-[#6E5D4F]">فواتير المبيعات</span>
              <span className="text-lg font-black text-[#231710]">{ordersCount}</span>
            </div>
            <div className="bg-[#F3ECE1]/60 border border-[#E6DFD3] rounded-xl p-2.5">
              <span className="block text-[11px] font-bold text-[#6E5D4F]">فواتير المرتجعات</span>
              <span className="text-lg font-black text-[#231710]">{returnsCount}</span>
            </div>
            <div className="bg-[#F3ECE1]/60 border border-[#E6DFD3] rounded-xl p-2.5">
              <span className="block text-[11px] font-bold text-[#6E5D4F]">فواتير التوريد</span>
              <span className="text-lg font-black text-[#231710]">{supplyCount}</span>
            </div>
            <div className="bg-[#F3ECE1]/60 border border-[#E6DFD3] rounded-xl p-2.5">
              <span className="block text-[11px] font-bold text-[#6E5D4F]">الورديات</span>
              <span className="text-lg font-black text-[#231710]">{shiftsCount}</span>
            </div>
            <div className="bg-[#F3ECE1]/60 border border-[#E6DFD3] rounded-xl p-2.5">
              <span className="block text-[11px] font-bold text-[#6E5D4F]">المصروفات</span>
              <span className="text-lg font-black text-[#231710]">{expensesCount}</span>
            </div>
            <div className="bg-[#F3ECE1]/60 border border-[#E6DFD3] rounded-xl p-2.5">
              <span className="block text-[11px] font-bold text-[#6E5D4F]">عملاء VIP</span>
              <span className="text-lg font-black text-[#231710]">{vipCount}</span>
            </div>
          </div>
        </div>

        {/* Success / Error Banner */}
        {resultMessage && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-bold flex items-start gap-2.5 ${
              resultMessage.success
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-900 border-rose-200'
            }`}
          >
            {resultMessage.success ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p>{resultMessage.text}</p>
              {resultMessage.purged && (
                <div className="text-[11px] text-emerald-800 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                  <span>فواتير مبيعات: {resultMessage.purged.orders || 0}</span>
                  <span>مرتجعات: {resultMessage.purged.posReturns || 0}</span>
                  <span>فواتير توريد: {resultMessage.purged.supplyInvoices || 0}</span>
                  <span>ورديات: {resultMessage.purged.posShifts || 0}</span>
                  <span>مصروفات: {resultMessage.purged.posExpenses || 0}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Password-Protected Reset Confirmation Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleExecuteReset}
            className="bg-white rounded-2xl max-w-xl w-full p-5 border border-rose-200 shadow-2xl space-y-4 my-auto"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    تأكيد تصفير البرنامج للبدء من جديد
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    سيتم مسح كامل الفواتير المحددة وتصفير عدادات الترقيم وطابور الأوفلاين نهائياً
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scope Checkboxes */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-900 block">
                ١. حدد البيانات والفواتير المراد مسحها:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold text-slate-800">
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
                  <input type="checkbox" checked={clearOrders} onChange={(e) => setClearOrders(e.target.checked)} />
                  <span>جميع فواتير المبيعات والمرتجعات</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
                  <input type="checkbox" checked={clearSupplyInvoices} onChange={(e) => setClearSupplyInvoices(e.target.checked)} />
                  <span>جميع فواتير التوريد ومرتجعاتها</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
                  <input type="checkbox" checked={clearShifts} onChange={(e) => setClearShifts(e.target.checked)} />
                  <span>جميع الورديات وتقارير الإقفال</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
                  <input type="checkbox" checked={clearExpenses} onChange={(e) => setClearExpenses(e.target.checked)} />
                  <span>جميع المصروفات النثرية</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
                  <input type="checkbox" checked={clearTreasury} onChange={(e) => setClearTreasury(e.target.checked)} />
                  <span>سندات الخزينة والقيود المحاسبية</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
                  <input type="checkbox" checked={clearVipMembers} onChange={(e) => setClearVipMembers(e.target.checked)} />
                  <span>سجل عملاء كاش باك VIP التجريبيين</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-amber-50/70 rounded-xl border border-amber-200 cursor-pointer">
                  <input type="checkbox" checked={resetStockToZero} onChange={(e) => setResetStockToZero(e.target.checked)} />
                  <span>تصفير أرصدة كميات المخزون الحالية إلى صفر (اختياري)</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-rose-50/70 rounded-xl border border-rose-200 cursor-pointer">
                  <input type="checkbox" checked={clearCatalog} onChange={(e) => setClearCatalog(e.target.checked)} />
                  <span>حذف جميع المنتجات والأقسام للبدء بكتالوج فارغ (اختياري)</span>
                </label>
              </div>
            </div>

            {/* Mandatory Super Admin Password */}
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-rose-700" />
                <span>٢. كلمة سر المدير العام (إلزامي للتحقق):</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoFocus
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="أدخل كلمة سر حساب المدير العام الحالية..."
                  className="w-full min-h-[42px] bg-slate-50 border border-slate-300 focus:border-rose-600 rounded-xl px-3.5 pl-10 py-2 text-xs font-bold outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 p-1 cursor-pointer"
                  aria-label="إظهار أو إخفاء كلمة السر"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirmation Phrase */}
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-amber-950">
                  ٣. اكتب عبارة التأكيد التالية بالضبط:
                </label>
                <button
                  type="button"
                  onClick={() => setConfirmationInput(REQUIRED_PHRASE)}
                  className="text-[11px] text-amber-800 hover:text-amber-950 underline font-extrabold cursor-pointer"
                >
                  ملء العبارة تلقائياً
                </button>
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={confirmationInput}
                  onChange={(e) => setConfirmationInput(e.target.value)}
                  placeholder={`اكتب هنا: ${REQUIRED_PHRASE}`}
                  className={`w-full min-h-[42px] bg-white border rounded-xl px-3.5 py-2 text-xs font-extrabold outline-none transition ${
                    isPhraseMatching
                      ? 'border-emerald-500 ring-2 ring-emerald-200 text-emerald-950'
                      : 'border-amber-300 focus:border-slate-900'
                  }`}
                />
                {isPhraseMatching && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                )}
              </div>
            </div>

            {modalError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2.5 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={!canConfirm}
                className={`min-h-[42px] px-5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 transition ${
                  canConfirm
                    ? 'bg-rose-700 hover:bg-rose-800 text-white cursor-pointer shadow-md'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                <span>{isSubmitting ? 'جارٍ التصفير الذري...' : 'تأكيد التصفير والبدء من الصفر'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
