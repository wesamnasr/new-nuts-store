'use client';

import React from 'react';
import {
  AlertCircle,
  Bike,
  CheckCircle2,
  Clock,
  DollarSign,
  LogOut,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { useRiderPortal } from '@/features/rider/useRiderPortal';
import {
  RiderLoginScreen,
  RiderSessionLoadingScreen,
} from '@/features/rider/RiderAuthScreens';
import RiderOrderCard from '@/features/rider/RiderOrderCard';

export default function DeliveryRiderPage() {
  const { storeData } = useStore();
  const storeName = storeData?.settings?.storeName || 'محمصة حفصة للبن والمكسرات';
  const cityName = storeData?.settings?.cityName || 'الفرع الرئيسي';
  const currency = storeData?.settings?.currencySymbol || 'ج.م';

  const r = useRiderPortal();

  if (r.isAuthenticated === null) {
    return <RiderSessionLoadingScreen cityName={cityName} />;
  }

  if (!r.isAuthenticated) {
    return (
      <RiderLoginScreen
        storeName={storeName}
        cityName={cityName}
        loginError={r.loginError}
        usernameInput={r.usernameInput}
        setUsernameInput={r.setUsernameInput}
        passwordInput={r.passwordInput}
        setPasswordInput={r.setPasswordInput}
        loginLoading={r.loginLoading}
        onLogin={r.handleLogin}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-20" dir="rtl">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-white text-[#231710] border-b border-[#E8E0D5] px-4 py-3">
        <div className="w-full max-w-none flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] flex items-center justify-center shrink-0">
              <Bike className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-bold text-sm text-[#231710] truncate">
                  {storeName} — بوابة مندوب التوصيل
                </span>
                <span className="text-[11px] bg-[#FAF6F0] text-[#6E5D4F] border border-[#E8E0D5] px-2 py-0.5 rounded-lg font-medium shrink-0">
                  {cityName}
                </span>
              </div>
              <p className="text-xs text-[#6E5D4F] truncate">
                المندوب: {r.riderInfo?.displayName || r.riderInfo?.username || 'المندوب'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={r.handleToggleAudio}
              title={r.isAudioMutedState ? 'تفعيل جرس التنبيهات الصوتية' : 'كتم جرس التنبيهات الصوتية'}
              aria-label={r.isAudioMutedState ? 'تفعيل التنبيه الصوتي' : 'كتم التنبيه الصوتي'}
              className={`min-h-[44px] min-w-[44px] p-2 rounded-xl border transition cursor-pointer flex items-center justify-center ${
                r.isAudioMutedState
                  ? 'bg-red-50 text-[#B83B2B] border-red-200'
                  : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#EFE8DF]'
              }`}
            >
              {r.isAudioMutedState ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => r.fetchRiderOrders()}
              disabled={r.loading}
              title="تحديث لحظي"
              aria-label="تحديث الطلبات"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 bg-[#FAF6F0] hover:bg-[#EFE8DF] text-[#231710] border border-[#E8E0D5] rounded-xl transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${r.loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={r.handleLogout}
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 bg-[#FAF6F0] hover:bg-red-50 text-[#B83B2B] border border-[#E8E0D5] rounded-xl transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="w-full max-w-none p-3 sm:p-4 lg:px-5 space-y-4">
        {r.feedback && (
          <div
            className={`p-3.5 rounded-xl text-xs font-bold border flex items-center gap-2 ${
              r.feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-[#3B6E4C]'
                : 'bg-red-50 border-red-200 text-[#B83B2B]'
            }`}
          >
            {r.feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{r.feedback.text}</span>
          </div>
        )}

        {/* Scannable KPIs + COD Custody Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5] space-y-1">
            <span className="text-xs font-medium text-[#6E5D4F] flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>بانتظار التوصيل</span>
            </span>
            <div className="text-xl font-bold text-amber-700 tabular-nums">
              {r.stats.pendingDelivery}
            </div>
            <span className="block text-[11px] text-[#6E5D4F] tabular-nums">
              من إجمالي {r.stats.totalAssigned} طلب
            </span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5] space-y-1">
            <span className="text-xs font-medium text-[#6E5D4F] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#3B6E4C] shrink-0" />
              <span>تم التسليم اليوم</span>
            </span>
            <div className="text-xl font-bold text-[#3B6E4C] tabular-nums">
              {r.stats.deliveredToday}
            </div>
            <span className="block text-[11px] text-[#6E5D4F]">طلبات مكتملة</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5] space-y-1">
            <span className="text-xs font-medium text-[#6E5D4F] flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-[#9A6836] shrink-0" />
              <span>تحصيل بالطريق</span>
            </span>
            <div className="text-xl font-bold text-[#231710] tabular-nums">
              {r.stats.totalCodToCollect} <span className="text-xs font-medium">ج.م</span>
            </div>
            <span className="block text-[11px] text-[#6E5D4F]">نقدي عند التسليم</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5] space-y-1">
            <span className="text-xs font-medium text-[#6E5D4F] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#9A6836] shrink-0" />
              <span>عهدة للفرع</span>
            </span>
            <div
              className={`text-xl font-bold tabular-nums ${
                (r.stats.unsettledCodBalance || 0) > 0 ? 'text-[#B83B2B]' : 'text-[#3B6E4C]'
              }`}
            >
              {r.stats.unsettledCodBalance || 0} <span className="text-xs font-medium">ج.م</span>
            </div>
            <span className="block text-[11px] text-[#6E5D4F] tabular-nums">
              تم توريد {r.stats.settledCodTotal || 0} ج.م
            </span>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5] space-y-3">
          <div className="relative">
            <input
              type="text"
              value={r.searchQuery}
              onChange={(e) => r.setSearchQuery(e.target.value)}
              placeholder="ابحث برقم الهاتف، اسم العميل، القرية، أو رقم الطلب..."
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl py-2.5 pr-9 pl-3 text-xs text-[#231710] placeholder-[#6E5D4F]/70 focus:outline-none"
            />
            <Search className="w-4 h-4 text-[#6E5D4F] absolute right-3 top-3.5" />
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => r.setActiveTab('all')}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                r.activeTab === 'all'
                  ? 'bg-[#231710] text-white'
                  : 'bg-[#FAF6F0] text-[#6E5D4F] border border-[#E8E0D5] hover:text-[#231710]'
              }`}
            >
              الكل ({r.stats.totalAssigned})
            </button>

            <button
              type="button"
              onClick={() => r.setActiveTab('bandar_fast')}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                r.activeTab === 'bandar_fast'
                  ? 'bg-[#231710] text-white'
                  : 'bg-[#FAF6F0] text-[#6E5D4F] border border-[#E8E0D5] hover:text-[#231710]'
              }`}
            >
              توصيل {cityName} (فوري)
            </button>

            <button
              type="button"
              onClick={() => r.setActiveTab('villages_scheduled')}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                r.activeTab === 'villages_scheduled'
                  ? 'bg-[#231710] text-white'
                  : 'bg-[#FAF6F0] text-[#6E5D4F] border border-[#E8E0D5] hover:text-[#231710]'
              }`}
            >
              دورات قرى المركز
            </button>

            <button
              type="button"
              onClick={() => r.setActiveTab('delivered')}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                r.activeTab === 'delivered'
                  ? 'bg-[#231710] text-white'
                  : 'bg-[#FAF6F0] text-[#6E5D4F] border border-[#E8E0D5] hover:text-[#231710]'
              }`}
            >
              المسلمة ({r.stats.deliveredToday})
            </button>

            <button
              type="button"
              onClick={() => r.setActiveTab('failed')}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer ${
                r.activeTab === 'failed'
                  ? 'bg-[#B83B2B] text-white'
                  : 'bg-[#FAF6F0] text-[#B83B2B] border border-red-200 hover:bg-red-50'
              }`}
            >
              تعذر التسليم ({r.stats.failedDeliveries || 0})
            </button>
          </div>
        </div>

        {/* Orders List */}
        {r.orders.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 border border-[#E8E0D5] text-center space-y-2.5">
            <div className="w-11 h-11 rounded-xl bg-[#FAF6F0] text-[#9A6836] border border-[#E8E0D5] flex items-center justify-center mx-auto">
              <Package className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-base text-[#231710]">
              لا توجد طلبات توصيل في هذا التبويب حالياً
            </h3>
            <p className="text-xs text-[#6E5D4F]">
              سيتم إظهار طلبات البندر الفورية ودورات القرى فور إسنادها أو وصولها من الكاشير
              والإدارة.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {r.orders.map((order) => (
              <RiderOrderCard
                key={order.id}
                order={order}
                storeName={storeName}
                cityName={cityName}
                currency={currency}
                isExpanded={r.expandedOrderId === order.id}
                onToggleExpand={() =>
                  r.setExpandedOrderId(r.expandedOrderId === order.id ? null : order.id)
                }
                actionLoadingId={r.actionLoadingId}
                deliveringOrderId={r.deliveringOrderId}
                setDeliveringOrderId={r.setDeliveringOrderId}
                doorPaymentMethod={r.doorPaymentMethod}
                setDoorPaymentMethod={r.setDoorPaymentMethod}
                doorCashInput={r.doorCashInput}
                setDoorCashInput={r.setDoorCashInput}
                doorPaymentRef={r.doorPaymentRef}
                setDoorPaymentRef={r.setDoorPaymentRef}
                doorNotes={r.doorNotes}
                setDoorNotes={r.setDoorNotes}
                failingOrderId={r.failingOrderId}
                setFailingOrderId={r.setFailingOrderId}
                failureReason={r.failureReason}
                setFailureReason={r.setFailureReason}
                failureCustomNote={r.failureCustomNote}
                setFailureCustomNote={r.setFailureCustomNote}
                onUpdateStatus={r.handleUpdateStatus}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
