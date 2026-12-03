'use client';

import React from 'react';
import Link from 'next/link';
import { AlertCircle, Lock, RefreshCw } from 'lucide-react';

export function RiderSessionLoadingScreen({ cityName }: { cityName: string }) {
  return (
    <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-4" dir="rtl">
      <div className="text-center space-y-3">
        <RefreshCw className="w-7 h-7 text-[#9A6836] animate-spin mx-auto" />
        <p className="font-bold text-sm text-[#231710]">
          جاري تهيئة بوابة مندوب التوصيل — {cityName}...
        </p>
      </div>
    </div>
  );
}

interface RiderLoginScreenProps {
  storeName: string;
  cityName: string;
  loginError: string;
  usernameInput: string;
  setUsernameInput: (v: string) => void;
  passwordInput: string;
  setPasswordInput: (v: string) => void;
  loginLoading: boolean;
  onLogin: (e: React.FormEvent) => void;
}

export function RiderLoginScreen({
  storeName,
  cityName,
  loginError,
  usernameInput,
  setUsernameInput,
  passwordInput,
  setPasswordInput,
  loginLoading,
  onLogin,
}: RiderLoginScreenProps) {
  return (
    <div
      className="min-h-screen bg-[#FAF6F0] flex flex-col justify-center items-center p-4"
      dir="rtl"
    >
      <div className="w-full max-w-md bg-white rounded-2xl p-6 sm:p-8 shadow-sm border border-[#E8E0D5] space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 p-1.5 mb-1 overflow-hidden shadow-xs">
            <img
              src="/images/brand/hafsa-sticker-gold.png"
              alt={storeName}
              className="w-full h-full object-contain"
            />
          </div>
          <h1 className="font-bold text-xl text-slate-900">{storeName}</h1>
          <p className="text-xs text-slate-500 font-semibold">
            بوابة مندوب التوصيل — {cityName}
          </p>
        </div>

        {loginError && (
          <div className="bg-red-50 border border-red-200 text-[#B83B2B] p-3 rounded-xl text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loginError}</span>
          </div>
        )}

        <form onSubmit={onLogin} noValidate className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">اسم المستخدم</label>
            <input
              type="text"
              autoComplete="username"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              placeholder="أدخل اسم المستخدم"
              className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2.5 text-sm text-[#231710] focus:outline-none transition"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">كلمة المرور</label>
            <div className="relative">
              <input
                type="password"
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="أدخل كلمة المرور"
                className="w-full min-h-[44px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3.5 py-2.5 text-sm text-[#231710] focus:outline-none transition"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loginLoading}
            className="w-full min-h-[48px] bg-[#231710] hover:bg-[#3A271C] text-white font-bold py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer text-sm disabled:opacity-50"
          >
            {loginLoading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>جاري تسجيل الدخول...</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>دخول بوابة المندوب</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-3 border-t border-[#E8E0D5] text-center">
          <Link
            href="/"
            className="text-xs text-[#6E5D4F] hover:text-[#231710] font-medium transition"
          >
            العودة للمتجر الرئيسي
          </Link>
        </div>
      </div>
    </div>
  );
}
