'use client';

import React, { useState } from 'react';
import { Lock, UserCheck, X } from 'lucide-react';
import ManagerPinModal from '@/components/pos/ManagerPinModal';
import { verifyOfflineStaffCredentialsLocally } from '@/lib/pos-offline-ops';
import {
  verifyOfflineManagerPinLocally,
  type OfflineManagerPinVerifier,
} from '@/lib/pos-offline-returns';
import type { AdminRole } from '@/types/store';
import type { PosPinChallenge } from './pos.types';
import { notifyAdminSessionUpdated } from '@/features/admin/admin-offline.helpers';
import { isBrowserNetworkOffline } from '@/lib/offline-data-cache';

interface PosSecurityModalsProps {
  currency: string;
  canSeeProfits: boolean;
  posSubtotal: number;
  posItemsCount: number;
  posRole: AdminRole;
  posStaffDisplayName?: string;
  posStaffUsername: string;
  posLoginUsername: string;
  isOnline?: boolean;
  offlinePinVerifier?: OfflineManagerPinVerifier | null;
  getPosAuthHeaders: () => Record<string, string>;
  showToast: (title: string, sub?: string) => void;
  // Manual Discount Modal
  showManualDiscountModal: boolean;
  draftManualDiscount: string;
  draftManualDiscountReason: string;
  onDraftManualDiscountChange: (v: string) => void;
  onDraftManualDiscountReasonChange: (v: string) => void;
  onCloseManualDiscountModal: () => void;
  onApplyManualDiscount: (amount: number, reason: string, approvedPin: string) => void;
  // Manual Drawer Reason Modal
  showManualDrawerReasonModal: boolean;
  manualDrawerReason: string;
  onManualDrawerReasonChange: (v: string) => void;
  onCloseManualDrawerReasonModal: () => void;
  executeManualDrawerOpen: (reason: string, pin?: string) => Promise<{ ok: boolean; error?: string }>;
  // Screen Lock Overlay
  posScreenLocked: boolean;
  onUnlockScreen: () => void;
  // Unified Manager PIN Challenge
  posPinChallenge: PosPinChallenge | null;
  posPinError: string | null;
  posPinLoading: boolean;
  setPosPinChallenge: (c: PosPinChallenge | null) => void;
  setPosPinError: (e: string | null) => void;
  setPosPinLoading: (v: boolean) => void;
}

export default function PosSecurityModals({
  currency,
  canSeeProfits,
  posSubtotal,
  posItemsCount,
  posRole,
  posStaffDisplayName,
  posStaffUsername,
  posLoginUsername,
  isOnline = true,
  offlinePinVerifier = null,
  getPosAuthHeaders,
  showToast,
  showManualDiscountModal,
  draftManualDiscount,
  draftManualDiscountReason,
  onDraftManualDiscountChange,
  onDraftManualDiscountReasonChange,
  onCloseManualDiscountModal,
  onApplyManualDiscount,
  showManualDrawerReasonModal,
  manualDrawerReason,
  onManualDrawerReasonChange,
  onCloseManualDrawerReasonModal,
  executeManualDrawerOpen,
  posScreenLocked,
  onUnlockScreen,
  posPinChallenge,
  posPinError,
  posPinLoading,
  setPosPinChallenge,
  setPosPinError,
  setPosPinLoading,
}: PosSecurityModalsProps) {
  void posRole;
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlockLoading, setUnlockLoading] = useState(false);

  const lockedStaffUsername = (posStaffUsername || posLoginUsername || '').trim();
  const lockedStaffName = (posStaffDisplayName || lockedStaffUsername || 'الموظف الحالي').trim();

  return (
    <>
      {/* MANUAL CASHIER DISCOUNT MODAL (REQUIRES MANAGER PIN FOR CASHIERS) */}
      {showManualDiscountModal && (
        <div className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const val = Math.max(0, Math.min(posSubtotal, Number(draftManualDiscount) || 0));
              const reason = draftManualDiscountReason.trim() || 'خصم استثنائي معتمد من المدير';
              if (val <= 0) {
                onApplyManualDiscount(0, '', '');
                onCloseManualDiscountModal();
                return;
              }
              onCloseManualDiscountModal();
              if (canSeeProfits) {
                onApplyManualDiscount(val, reason, '');
                showToast(`تم تطبيق خصم ${val} ${currency} على الفاتورة`);
                return;
              }
              setPosPinError(null);
              setPosPinChallenge({
                title: `اعتماد خصم يدوي (${val} ${currency})`,
                subtitle: `السبب: ${reason} — أدخل كود المدير السري لاعتماد الخصم على هذه الفاتورة.`,
                actionLabel: 'اعتماد الخصم',
                onVerify: async (pin) => {
                  const currentlyOffline =
                    !isOnline || isBrowserNetworkOffline();
                  const verifyOffline = async () => {
                    const offCheck = await verifyOfflineManagerPinLocally(pin, offlinePinVerifier);
                    if (!offCheck.ok) {
                      return { ok: false, error: offCheck.error || 'كود المدير غير صحيح' };
                    }
                    onApplyManualDiscount(val, reason, pin);
                    showToast(`تم اعتماد خصم ${val} ${currency} بكود المدير (أوفلاين)`);
                    return { ok: true };
                  };
                  if (currentlyOffline) return await verifyOffline();
                  try {
                    const res = await fetch('/api/pos', {
                      method: 'POST',
                      headers: getPosAuthHeaders(),
                      body: JSON.stringify({ action: 'verify_manager_pin', pin }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || !data.valid) {
                      return { ok: false, error: data.error || 'كود المدير غير صحيح' };
                    }
                    onApplyManualDiscount(val, reason, pin);
                    showToast(`تم اعتماد خصم ${val} ${currency} بكود المدير`);
                    return { ok: true };
                  } catch {
                    return await verifyOffline();
                  }
                },
              });
            }}
            className="bg-white rounded-2xl max-w-sm w-full p-5 border border-[#E8E0D5] shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2.5">
              <h3 className="font-cairo font-bold text-sm text-[#231710]">
                طلب خصم يدوي استثنائي على الفاتورة
              </h3>
              <button
                type="button"
                onClick={onCloseManualDiscountModal}
                className="w-8 h-8 rounded-lg bg-[#FAF6F0] hover:bg-red-50 text-[#231710] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                قيمة الخصم ({currency}) — الحد الأقصى {posSubtotal} {currency}
              </label>
              <input
                type="number"
                min={0}
                max={posSubtotal}
                step="0.5"
                autoFocus
                value={draftManualDiscount}
                onChange={(e) => onDraftManualDiscountChange(e.target.value)}
                placeholder="0"
                className="w-full min-h-[42px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-sm font-bold tabular-nums outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                سبب الخصم (يُوثق في سجل الرقابة)
              </label>
              <input
                type="text"
                value={draftManualDiscountReason}
                onChange={(e) => onDraftManualDiscountReasonChange(e.target.value)}
                placeholder="مثال: عميل دائم / تعويض فرق وزن..."
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-medium outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] bg-[#D4AF37] hover:bg-[#C69F2C] text-[#231710] font-cairo font-bold text-xs rounded-xl cursor-pointer transition"
            >
              {canSeeProfits ? 'تطبيق الخصم مباشرة' : 'المتابعة لإدخال كود المدير'}
            </button>
          </form>
        </div>
      )}

      {/* MANUAL CASH DRAWER OPEN REASON MODAL */}
      {showManualDrawerReasonModal && (
        <div className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const reason = manualDrawerReason.trim();
              if (!reason) {
                showToast('يرجى تحديد سبب فتح الدرج يدوياً');
                return;
              }
              onCloseManualDrawerReasonModal();
              if (canSeeProfits) {
                const res = await executeManualDrawerOpen(reason);
                if (!res.ok) showToast('تعذر فتح الدرج', res.error);
                return;
              }
              setPosPinError(null);
              setPosPinChallenge({
                title: 'اعتماد فتح درج الكاشير يدوياً (No-Sale)',
                subtitle: `السبب المسجل: ${reason} — يُوثق فوراً في سجل الرقابة.`,
                actionLabel: 'فتح الدرج الآن',
                onVerify: async (pin) => await executeManualDrawerOpen(reason, pin),
              });
            }}
            className="bg-white rounded-2xl max-w-sm w-full p-5 border border-[#E8E0D5] shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2.5">
              <h3 className="font-cairo font-bold text-sm text-[#231710]">
                فتح درج الكاشير يدوياً بدون بيع (موثق)
              </h3>
              <button
                type="button"
                onClick={onCloseManualDrawerReasonModal}
                className="w-8 h-8 rounded-lg bg-[#FAF6F0] hover:bg-red-50 text-[#231710] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['فك عملة لعميل', 'مراجعة عهدة الدرج', 'تسليم فكة للمندوب'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onManualDrawerReasonChange(preset)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    manualDrawerReason === preset
                      ? 'bg-[#231710] text-white border-[#231710]'
                      : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={manualDrawerReason}
              onChange={(e) => onManualDrawerReasonChange(e.target.value)}
              placeholder="اكتب سبب فتح الدرج يدوياً..."
              className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-medium outline-none"
            />
            <button
              type="submit"
              className="w-full min-h-[42px] bg-[#231710] hover:bg-[#3A271C] text-white font-cairo font-bold text-xs rounded-xl cursor-pointer transition"
            >
              {canSeeProfits ? 'فتح الدرج وتوثيق العملية' : 'المتابعة لإدخال كود المدير'}
            </button>
          </form>
        </div>
      )}

      {/* QUICK CASHIER SCREEN LOCK OVERLAY (Ctrl+L) */}
      {posScreenLocked && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[120] bg-[#160E09]/95 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const pwd = unlockPassword.trim();
              if (!pwd) {
                setUnlockError('يرجى إدخال كلمة المرور لفتح شاشة الكاشير');
                return;
              }
              if (!lockedStaffUsername) {
                setUnlockError('تعذر تحديد الحساب النشط — يرجى إعادة تسجيل الدخول');
                return;
              }
              setUnlockLoading(true);
              setUnlockError('');
              const tryOfflineUnlock = async () => {
                const offRes = await verifyOfflineStaffCredentialsLocally(lockedStaffUsername, pwd);
                if (offRes.ok) {
                  setUnlockPassword('');
                  setUnlockError('');
                  onUnlockScreen();
                  return true;
                }
                setUnlockError(offRes.error || 'كلمة المرور غير صحيحة');
                return false;
              };
              const currentlyOffline =
                !isOnline || isBrowserNetworkOffline();
              try {
                if (currentlyOffline) {
                  await tryOfflineUnlock();
                  return;
                }
                const res = await fetch('/api/admin/login', {
                  method: 'POST',
                  credentials: 'same-origin',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ username: lockedStaffUsername, password: pwd }),
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && (data.success || data.authenticated)) {
                  if (data.token) {
                    notifyAdminSessionUpdated({
                      token: data.token,
                      role: data.role || 'cashier',
                      username: data.username || lockedStaffUsername,
                      displayName: data.displayName,
                      expiresAt: data.expiresAt,
                    });
                  }
                  setUnlockPassword('');
                  setUnlockError('');
                  onUnlockScreen();
                } else {
                  setUnlockError(data.error || 'كلمة المرور غير صحيحة');
                }
              } catch {
                await tryOfflineUnlock();
              } finally {
                setUnlockLoading(false);
              }
            }}
            className="w-full max-w-sm bg-white rounded-3xl border border-[#E8E0D5] shadow-2xl p-6 space-y-4 text-right"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#231710] text-amber-400 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-cairo font-black text-base text-[#231710]">
                  شاشة الكاشير مقفلة مؤقتاً
                </h3>
                <p className="text-xs text-[#6B5B4F]">
                  الفاتورة الحالية ({posItemsCount} صنف) والوردية محفوظة بأمان
                </p>
              </div>
            </div>

            <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#231710] text-[#D4AF37] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-[#6B5B4F]">الحساب المقفل حالياً:</div>
                <div className="text-xs font-extrabold text-[#231710] truncate">
                  {lockedStaffName}
                </div>
              </div>
            </div>

            {unlockError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                {unlockError}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-[#6B5B4F] mb-1">
                كلمة مرور حسابك لفتح الشاشة
              </label>
              <input
                type="password"
                dir="ltr"
                autoFocus
                autoComplete="current-password"
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[42px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-sm font-bold outline-none focus:border-[#231710]"
              />
            </div>

            <button
              type="submit"
              disabled={unlockLoading}
              className="w-full min-h-[44px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-60 text-white font-cairo font-black text-sm rounded-xl cursor-pointer transition"
            >
              {unlockLoading ? 'جارٍ التحقق...' : 'فتح شاشة الكاشير'}
            </button>
          </form>
        </div>
      )}

      {/* UNIFIED MANAGER PIN MODAL FOR SENSITIVE POS OVERRIDES */}
      <ManagerPinModal
        isOpen={Boolean(posPinChallenge)}
        title={posPinChallenge?.title}
        subtitle={posPinChallenge?.subtitle}
        actionLabel={posPinChallenge?.actionLabel}
        errorMessage={posPinError}
        loading={posPinLoading}
        onClose={() => {
          setPosPinChallenge(null);
          setPosPinError(null);
        }}
        onConfirm={async (pin) => {
          if (!posPinChallenge) return;
          setPosPinLoading(true);
          setPosPinError(null);
          const result = await posPinChallenge.onVerify(pin);
          setPosPinLoading(false);
          if (result.ok) {
            setPosPinChallenge(null);
            setPosPinError(null);
          } else {
            setPosPinError(result.error || 'كود المدير غير صحيح — يرجى المحاولة مرة أخرى');
          }
        }}
      />
    </>
  );
}
