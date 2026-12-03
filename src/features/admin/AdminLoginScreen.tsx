'use client';

import React from 'react';
import Link from 'next/link';
import { AlertCircle, ExternalLink, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import { getSafeImageUrl } from '@/lib/defaults';

interface AdminLoginScreenProps {
  storeName?: string;
  loginUsername: string;
  loginPassword: string;
  loginError: string;
  loginSubmitting: boolean;
  onUsernameChange: (val: string) => void;
  onPasswordChange: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function AdminLoginScreen({
  storeName,
  loginUsername,
  loginPassword,
  loginError,
  loginSubmitting,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
}: AdminLoginScreenProps) {
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-2xl p-6 sm:p-8 border border-slate-200 shadow-lg space-y-6">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 bg-slate-50 rounded-2xl mx-auto flex items-center justify-center border border-slate-200 p-1.5 shadow-xs overflow-hidden">
            <img
              src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
              alt={storeName || 'محمصة حفصة للبن والمكسرات'}
              className="w-full h-full object-contain"
            />
          </div>
          <h1 className="font-cairo text-xl font-black text-slate-900">
            تسجيل دخول الإدارة
          </h1>
          <p className="text-xs font-semibold text-slate-500">
            {storeName || 'محمصة حفصة للبن والمكسرات'}
          </p>
        </div>

        {loginError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold p-3 rounded-xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loginError}</span>
          </div>
        )}

        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1.5">
              اسم المستخدم
            </label>
            <input
              type="text"
              value={loginUsername}
              onChange={(e) => onUsernameChange(e.target.value)}
              placeholder="أدخل اسم المستخدم"
              className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-xl px-3.5 py-2.5 text-sm font-mono font-medium text-slate-900 focus:outline-none transition"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1.5">
              كلمة المرور
            </label>
            <input
              type="password"
              value={loginPassword}
              onChange={(e) => onPasswordChange(e.target.value)}
              placeholder="أدخل كلمة المرور"
              className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-xl px-3.5 py-2.5 text-sm font-mono font-medium text-slate-900 focus:outline-none transition"
            />
          </div>

          <button
            type="submit"
            disabled={loginSubmitting}
            className="w-full min-h-[46px] bg-blue-700 hover:bg-blue-800 text-white font-cairo font-extrabold text-sm py-3 rounded-xl transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shadow-xs"
          >
            {loginSubmitting ? (
              <span>جاري التحقق...</span>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                <span>تسجيل الدخول</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">العودة لواجهة المتجر:</span>
          <Link
            href="/"
            className="font-bold text-blue-700 hover:text-blue-800 flex items-center gap-1 transition"
          >
            <span>تصفح المتجر</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function AdminUnauthorizedScreen({
  message,
  returnHref,
  returnLabel,
  onLogout,
}: {
  message: string;
  returnHref: string;
  returnLabel: string;
  onLogout: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 shadow-lg p-7 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-cairo font-black text-xl text-slate-900">ليس لديك صلاحيات للوصول إلى هذه الصفحة</h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-medium">{message}</p>
        </div>
        <div className="pt-2 flex flex-col gap-2">
          <Link href={returnHref} className="w-full min-h-[44px] bg-blue-700 hover:bg-blue-800 text-white font-cairo font-extrabold text-sm rounded-xl flex items-center justify-center transition">
            {returnLabel}
          </Link>
          <button type="button" onClick={onLogout} className="w-full min-h-[40px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-cairo font-bold text-xs rounded-xl cursor-pointer transition">
            تسجيل الخروج والدخول بحساب آخر
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminSessionLoadingScreen() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] flex flex-col items-center justify-center p-8 text-center text-[#231710] gap-3">
      <div className="w-11 h-11 rounded-xl bg-white border border-[#E8E0D5] flex items-center justify-center text-[#9A6836]">
        <Lock className="w-5 h-5" />
      </div>
      <p className="text-sm font-bold text-[#6E5D4F]">جاري التحقق من الجلسة...</p>
    </div>
  );
}
